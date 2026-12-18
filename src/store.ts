import { Pool, PoolClient, QueryResultRow } from "pg";
import { randomUUID } from "node:crypto";
import type { Submission, SubmissionMode, SubmissionStatus } from "./types";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is required. Install PostgreSQL, create a database, and configure DATABASE_URL.");
}

const pool = new Pool({
  connectionString,
  ssl: process.env.PGSSL === "true" ? { rejectUnauthorized: true } : undefined,
  max: Number(process.env.PG_POOL_SIZE || 10)
});

export interface ParticipantAccount {
  id: string;
  email: string;
  displayName: string;
  teamName: string;
  passwordSalt: string | null;
  passwordHash: string;
  status: "active" | "locked";
  role: "PARTICIPANT" | "ORGANIZER";
  createdAt: string;
}

export type PublicParticipant = Pick<ParticipantAccount, "id" | "email" | "displayName" | "teamName" | "status">;
export interface ParticipantSummary extends PublicParticipant {
  submissionCount: number;
}

function mapParticipant(row: QueryResultRow): ParticipantAccount {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    teamName: row.team_name,
    passwordSalt: row.password_salt,
    passwordHash: row.password_hash,
    status: row.status,
    role: row.role,
    createdAt: new Date(row.created_at).toISOString()
  };
}

function mapSubmission(row: QueryResultRow): Submission {
  return {
    id: row.id,
    ownerId: row.owner_id,
    teamName: row.team_name,
    levelId: row.level_id,
    mode: row.mode,
    targetUrl: row.target_url || undefined,
    sourceFileName: row.source_file_name || undefined,
    storedFileName: row.stored_file_name || undefined,
    status: row.status,
    submittedAt: new Date(row.submitted_at).toISOString(),
    score: row.score === null ? undefined : row.score,
    evaluation: row.evaluation || undefined,
    adminNote: row.admin_note || undefined,
    evalStatus: row.eval_status || undefined
  };
}

function submissionValues(row: Submission) {
  return [
    row.id, row.ownerId, row.teamName, row.levelId, row.mode, row.targetUrl || null,
    row.sourceFileName || null, row.storedFileName || null, row.status,
    row.submittedAt, row.score ?? null, JSON.stringify(row.evaluation ?? null),
    row.adminNote ?? null, row.artifactData ?? null
  ];
}

export async function initializeStore(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS participants (
      id UUID PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      team_name TEXT NOT NULL,
      password_salt TEXT,
      password_hash TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'locked')),
      role TEXT NOT NULL DEFAULT 'PARTICIPANT' CHECK (role IN ('PARTICIPANT', 'ORGANIZER')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS submissions (
      id UUID PRIMARY KEY,
      owner_id UUID NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
      team_name TEXT NOT NULL,
      level_id INTEGER NOT NULL CHECK (level_id BETWEEN 1 AND 5),
      mode TEXT NOT NULL CHECK (mode IN ('url', 'json', 'sql', 'code', 'integrated')),
      target_url TEXT,
      source_file_name TEXT,
      stored_file_name TEXT,
      artifact_data BYTEA,
      status TEXT NOT NULL CHECK (status IN ('received', 'evaluated', 'needs_review', 'rejected')),
      submitted_at TIMESTAMPTZ NOT NULL,
      score INTEGER CHECK (score BETWEEN 0 AND 100),
      evaluation JSONB,
      admin_note TEXT
    )
  `);
  await pool.query("CREATE INDEX IF NOT EXISTS submissions_owner_date_idx ON submissions(owner_id, submitted_at DESC)");
  await pool.query("CREATE INDEX IF NOT EXISTS submissions_leaderboard_idx ON submissions(status, score DESC)");
  await pool.query(`
    CREATE TABLE IF NOT EXISTS arena_settings (
      setting_key TEXT PRIMARY KEY,
      setting_value JSONB NOT NULL
    )
  `);
  await pool.query(`
    INSERT INTO arena_settings (setting_key, setting_value)
    VALUES ('unlocked_levels', '[1]'::jsonb)
    ON CONFLICT (setting_key) DO NOTHING
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS event_controls (
      singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
      submissions_frozen BOOLEAN NOT NULL DEFAULT FALSE,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query("INSERT INTO event_controls (singleton) VALUES (TRUE) ON CONFLICT (singleton) DO NOTHING");
  await pool.query("ALTER TABLE participants ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active'");
  await pool.query("ALTER TABLE participants ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'PARTICIPANT'");
  await pool.query("ALTER TABLE participants ADD COLUMN IF NOT EXISTS password_salt TEXT");
  await pool.query("ALTER TABLE participants ALTER COLUMN password_salt DROP NOT NULL");
  await pool.query("ALTER TABLE participants DROP CONSTRAINT IF EXISTS participants_role_check");
  await pool.query("ALTER TABLE participants ADD CONSTRAINT participants_role_check CHECK (role IN ('PARTICIPANT', 'ORGANIZER'))");
  await pool.query("ALTER TABLE submissions ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES participants(id) ON DELETE CASCADE");
  await pool.query("ALTER TABLE submissions ADD COLUMN IF NOT EXISTS artifact_data BYTEA");
  await pool.query("ALTER TABLE submissions ADD COLUMN IF NOT EXISTS eval_status TEXT");
  await pool.query("CREATE INDEX IF NOT EXISTS submissions_eval_queue_idx ON submissions(eval_status, submitted_at ASC) WHERE eval_status = 'queued'");
  await pool.query("UPDATE submissions SET eval_status = 'queued' WHERE eval_status = 'running'");
  await pool.query(`
    UPDATE submissions
    SET eval_status = 'queued',
        evaluation = '{"passed":false,"method":"cpp-runner","summary":"Queued for automatic C++ evaluation."}'::jsonb
    WHERE mode = 'code'
      AND lower(COALESCE(source_file_name, '')) LIKE '%.cpp'
      AND status = 'needs_review'
      AND eval_status IS NULL
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS organizer_audit_logs (
      id BIGSERIAL PRIMARY KEY,
      actor_id UUID REFERENCES participants(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      resource TEXT NOT NULL,
      client_ip INET,
      response_status INTEGER,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query("ALTER TABLE organizer_audit_logs ADD COLUMN IF NOT EXISTS response_status INTEGER");
  await pool.query("CREATE INDEX IF NOT EXISTS organizer_audit_logs_created_at_idx ON organizer_audit_logs(created_at DESC)");
}

async function transaction<T>(callback: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await callback(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function listSubmissions(): Promise<Submission[]> {
  const result = await pool.query(
    `SELECT id, owner_id, team_name, level_id, mode, target_url, source_file_name,
            stored_file_name, status, submitted_at, score, evaluation, admin_note, eval_status
     FROM submissions ORDER BY submitted_at DESC`
  );
  return result.rows.map(mapSubmission);
}

export async function createSubmission(input: {
  ownerId: string; teamName: string; levelId: number; mode: SubmissionMode; targetUrl?: string;
  sourceFileName?: string; storedFileName?: string;
  artifactData?: Buffer;
  status?: SubmissionStatus; score?: number;
  evalStatus?: "queued" | "running" | "done" | "failed";
  evaluation?: Submission["evaluation"];
}): Promise<Submission> {
  const record: Submission = {
    ...input,
    id: randomUUID(),
    status: input.status || "received",
    submittedAt: new Date().toISOString()
  };
  await transaction(async client => {
    const controls = await client.query("SELECT submissions_frozen FROM event_controls WHERE singleton = TRUE FOR UPDATE");
    if (controls.rows[0]?.submissions_frozen) {
      throw Object.assign(new Error("Submissions are currently frozen by the organizers."), { code: "SUBMISSIONS_FROZEN" });
    }
    const participant = await client.query("SELECT status FROM participants WHERE id = $1 FOR SHARE", [input.ownerId]);
    if (participant.rows[0]?.status !== "active") {
      throw Object.assign(new Error("This participant account is locked."), { code: "PARTICIPANT_LOCKED" });
    }
    await client.query(
      `INSERT INTO submissions
        (id, owner_id, team_name, level_id, mode, target_url, source_file_name, stored_file_name,
         status, submitted_at, score, evaluation, admin_note, artifact_data, eval_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14,$15)`,
      [...submissionValues(record), input.evalStatus ?? null]
    );
  });
  const { artifactData: _artifactData, ...safeRecord } = record;
  return safeRecord;
}

export async function getSubmissionArtifact(id: string): Promise<{ sourceFileName: string; data: Buffer } | null> {
  const result = await pool.query(
    "SELECT source_file_name, artifact_data FROM submissions WHERE id = $1",
    [id]
  );
  const row = result.rows[0];
  if (!row?.artifact_data) return null;
  return { sourceFileName: row.source_file_name || "submission-artifact", data: row.artifact_data };
}

export async function updateSubmission(
  id: string,
  patch: Partial<Pick<Submission, "status" | "score" | "adminNote">>
): Promise<Submission | null> {
  const result = await pool.query(
    `UPDATE submissions
     SET status = COALESCE($2, status),
         score = CASE WHEN $3::boolean THEN $4 ELSE score END,
         admin_note = CASE WHEN $5::boolean THEN $6 ELSE admin_note END
     WHERE id = $1
     RETURNING id, owner_id, team_name, level_id, mode, target_url, source_file_name,
               stored_file_name, status, submitted_at, score, evaluation, admin_note, eval_status`,
    [id, patch.status ?? null, patch.score !== undefined, patch.score ?? null,
      patch.adminNote !== undefined, patch.adminNote ?? null]
  );
  return result.rows[0] ? mapSubmission(result.rows[0]) : null;
}

export interface LevelTestCase {
  input: string;
  expectedOutput: string;
}

export async function getLevelTestCases(levelId: number): Promise<LevelTestCase[]> {
  const result = await pool.query("SELECT setting_value FROM arena_settings WHERE setting_key = 'level_test_cases'");
  const all = (result.rows[0]?.setting_value as Record<string, LevelTestCase[]>) || {};
  return Array.isArray(all[String(levelId)]) ? all[String(levelId)] : [];
}

export async function setLevelTestCases(levelId: number, testCases: LevelTestCase[]): Promise<LevelTestCase[]> {
  return transaction(async client => {
    const result = await client.query(
      "SELECT setting_value FROM arena_settings WHERE setting_key = 'level_test_cases' FOR UPDATE"
    );
    const current = (result.rows[0]?.setting_value as Record<string, LevelTestCase[]>) || {};
    const next = { ...current, [String(levelId)]: testCases };
    await client.query(
      `INSERT INTO arena_settings (setting_key, setting_value)
       VALUES ('level_test_cases', $1::jsonb)
       ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value`,
      [JSON.stringify(next)]
    );
    return testCases;
  });
}

export async function claimNextEvalJob(): Promise<{ id: string; levelId: number; sourceFileName: string; artifactData: Buffer } | null> {
  const result = await pool.query(
    `UPDATE submissions
     SET eval_status = 'running'
     WHERE id = (
       SELECT id FROM submissions
       WHERE eval_status = 'queued'
       ORDER BY submitted_at ASC
       FOR UPDATE SKIP LOCKED
       LIMIT 1
     )
     RETURNING id, level_id, source_file_name, artifact_data`
  );
  const row = result.rows[0];
  if (!row || !row.artifact_data) return null;
  return {
    id: row.id,
    levelId: row.level_id,
    sourceFileName: row.source_file_name || "solution.cpp",
    artifactData: row.artifact_data
  };
}

export async function completeEvalJob(
  id: string,
  evaluation: NonNullable<Submission["evaluation"]>,
  evalStatus: "done" | "failed"
): Promise<void> {
  await pool.query(
    "UPDATE submissions SET evaluation = $2::jsonb, eval_status = $3 WHERE id = $1",
    [id, JSON.stringify(evaluation), evalStatus]
  );
}

export async function getPlatformConfig(): Promise<{ unlockedLevels: number[] }> {
  const result = await pool.query("SELECT setting_value FROM arena_settings WHERE setting_key = 'unlocked_levels'");
  return { unlockedLevels: result.rows[0]?.setting_value || [1] };
}

export interface LevelOverride {
  title?: string;
  difficulty?: string;
  type?: "api" | "sql" | "json" | "code" | "integrated";
  description?: string;
  briefing?: string;
  deliverable?: string;
  dataset?: string;
  unlockScore?: number;
}

export async function getLevelOverrides(): Promise<Record<string, LevelOverride>> {
  const result = await pool.query("SELECT setting_value FROM arena_settings WHERE setting_key = 'level_overrides'");
  const overrides = (result.rows[0]?.setting_value as Record<string, LevelOverride>) || {};
  if (!overrides["3"]) {
    const legacy = await pool.query("SELECT setting_value FROM arena_settings WHERE setting_key = 'level_3_prompt'");
    if (legacy.rows[0]?.setting_value) {
      overrides["3"] = legacy.rows[0].setting_value as LevelOverride;
    }
  }
  return overrides;
}

export async function setLevelOverride(levelId: number, patch: LevelOverride): Promise<LevelOverride> {
  return transaction(async client => {
    const result = await client.query(
      "SELECT setting_value FROM arena_settings WHERE setting_key = 'level_overrides' FOR UPDATE"
    );
    const current = ((result.rows[0]?.setting_value as Record<string, LevelOverride>) || {});
    const cleaned: LevelOverride = {
      ...(patch.title?.trim() ? { title: patch.title.trim() } : {}),
      ...(patch.difficulty?.trim() ? { difficulty: patch.difficulty.trim() } : {}),
      ...(patch.type ? { type: patch.type } : {}),
      ...(patch.description?.trim() ? { description: patch.description.trim() } : {}),
      ...(patch.briefing?.trim() ? { briefing: patch.briefing.trim() } : {}),
      ...(patch.deliverable?.trim() ? { deliverable: patch.deliverable.trim() } : {}),
      ...(patch.dataset?.trim() ? { dataset: patch.dataset.trim() } : {}),
      ...(patch.unlockScore !== undefined ? { unlockScore: patch.unlockScore } : {})
    };
    const next = { ...current, [String(levelId)]: cleaned };
    await client.query(
      `INSERT INTO arena_settings (setting_key, setting_value)
       VALUES ('level_overrides', $1::jsonb)
       ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value`,
      [JSON.stringify(next)]
    );
    return cleaned;
  });
}

export async function setLevelUnlocked(levelId: number, unlocked: boolean): Promise<{ unlockedLevels: number[] }> {
  return transaction(async client => {
    const result = await client.query(
      "SELECT setting_value FROM arena_settings WHERE setting_key = 'unlocked_levels' FOR UPDATE"
    );
    const values: number[] = result.rows[0]?.setting_value || [1];
    const updated = new Set(values);
    if (unlocked) updated.add(levelId);
    else if (levelId !== 1) updated.delete(levelId);
    const unlockedLevels = [...updated].sort((a, b) => a - b);
    await client.query(
      "UPDATE arena_settings SET setting_value = $1::jsonb WHERE setting_key = 'unlocked_levels'",
      [JSON.stringify(unlockedLevels)]
    );
    return { unlockedLevels };
  });
}

export async function getSubmissionFreeze(): Promise<{ frozen: boolean; updatedAt: string }> {
  const result = await pool.query("SELECT submissions_frozen, updated_at FROM event_controls WHERE singleton = TRUE");
  return { frozen: Boolean(result.rows[0]?.submissions_frozen), updatedAt: new Date(result.rows[0].updated_at).toISOString() };
}

export async function setSubmissionFreeze(frozen: boolean): Promise<{ frozen: boolean; updatedAt: string }> {
  const result = await pool.query(
    "UPDATE event_controls SET submissions_frozen = $1, updated_at = NOW() WHERE singleton = TRUE RETURNING submissions_frozen, updated_at",
    [frozen]
  );
  return { frozen: result.rows[0].submissions_frozen, updatedAt: new Date(result.rows[0].updated_at).toISOString() };
}

export async function listParticipants(): Promise<ParticipantSummary[]> {
  const result = await pool.query(
    `SELECT p.id, p.email, p.display_name, p.team_name, p.status, COUNT(s.id)::INTEGER AS submission_count
     FROM participants p LEFT JOIN submissions s ON s.owner_id = p.id
     WHERE p.role = 'PARTICIPANT'
     GROUP BY p.id ORDER BY p.created_at DESC`
  );
  return result.rows.map(row => ({
    id: row.id, email: row.email, displayName: row.display_name,
    teamName: row.team_name, status: row.status, submissionCount: row.submission_count
  }));
}

export async function updateParticipantStatus(id: string, status: "active" | "locked"): Promise<PublicParticipant | null> {
  const result = await pool.query(
    `UPDATE participants SET status = $2
     WHERE id = $1 AND role = 'PARTICIPANT'
     RETURNING id, email, display_name, team_name, status`,
    [id, status]
  );
  const row = result.rows[0];
  return row ? {
    id: row.id, email: row.email, displayName: row.display_name,
    teamName: row.team_name, status: row.status
  } : null;
}

export async function findAccountByEmail(email: string): Promise<ParticipantAccount | null> {
  const result = await pool.query("SELECT * FROM participants WHERE email = $1", [email.toLowerCase()]);
  return result.rows[0] ? mapParticipant(result.rows[0]) : null;
}

export async function findAccountById(id: string): Promise<ParticipantAccount | null> {
  const result = await pool.query("SELECT * FROM participants WHERE id = $1", [id]);
  return result.rows[0] ? mapParticipant(result.rows[0]) : null;
}

export async function createParticipant(input: Pick<ParticipantAccount, "email" | "displayName" | "teamName" | "passwordHash">): Promise<ParticipantAccount> {
  const id = randomUUID();
  const result = await pool.query(
    `INSERT INTO participants (id, email, display_name, team_name, password_hash, role)
     VALUES ($1,$2,$3,$4,$5,'PARTICIPANT') RETURNING *`,
    [id, input.email, input.displayName, input.teamName, input.passwordHash]
  );
  return mapParticipant(result.rows[0]);
}

export async function updateAccountPasswordHash(id: string, passwordHash: string): Promise<void> {
  await pool.query("UPDATE participants SET password_hash = $2, password_salt = NULL WHERE id = $1", [id, passwordHash]);
}

export async function recordOrganizerAudit(actorId: string | null, action: string, resource: string, clientIp: string | null): Promise<number> {
  const result = await pool.query(
    "INSERT INTO organizer_audit_logs (actor_id, action, resource, client_ip) VALUES ($1, $2, $3, $4) RETURNING id",
    [actorId, action, resource, clientIp]
  );
  return Number(result.rows[0].id);
}

export async function completeOrganizerAudit(id: number, responseStatus: number): Promise<void> {
  await pool.query("UPDATE organizer_audit_logs SET response_status = $2 WHERE id = $1", [id, responseStatus]);
}

export function publicParticipant(participant: ParticipantAccount): PublicParticipant {
  const { id, email, displayName, teamName, status } = participant;
  return { id, email, displayName, teamName, status };
}

export async function getLeaderboard() {
  const result = await pool.query(`
    WITH best_per_level AS (
      SELECT s.team_name, s.level_id, MAX(s.score) AS score
      FROM submissions s JOIN participants p ON p.id = s.owner_id AND p.status = 'active'
      WHERE s.status = 'evaluated' AND s.score IS NOT NULL
      GROUP BY s.team_name, s.level_id
    ), team_scores AS (
      SELECT team_name, SUM(score)::INTEGER AS score, MAX(level_id)::INTEGER AS level
      FROM best_per_level
      GROUP BY team_name
    )
    SELECT DENSE_RANK() OVER (ORDER BY score DESC)::INTEGER AS rank,
           team_name AS team, score, level, 'Active' AS status
    FROM team_scores
    ORDER BY score DESC, team_name ASC
  `);
  return result.rows;
}

export async function closeStore(): Promise<void> {
  await pool.end();
}

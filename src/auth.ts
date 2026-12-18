import argon2 from "argon2";
import { createHmac, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt);
const sessionSecret = process.env.SESSION_SECRET || (process.env.NODE_ENV === "production" ? "" : "local-development-session-secret-change-me");
export const sessionCookieName = "api_arena_session";
export const sessionDurationSeconds = 12 * 60 * 60;

if (process.env.NODE_ENV === "production" && sessionSecret.length < 32) {
  throw new Error("Set a SESSION_SECRET of at least 32 characters before production deployment.");
}

export interface SessionPayload {
  role: "PARTICIPANT" | "ORGANIZER";
  sub: string;
  exp: number;
}

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1
  });
}

export async function verifyPassword(password: string, expectedHash: string, legacySalt?: string | null): Promise<boolean> {
  if (expectedHash.startsWith("$argon2id$")) return argon2.verify(expectedHash, password);
  if (!legacySalt || !/^[a-f0-9]{128}$/i.test(expectedHash)) return false;
  const derived = await scryptAsync(password, legacySalt, 64) as Buffer;
  return constantTimeEqual(derived.toString("hex"), expectedHash);
}

export function constantTimeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

export function createSession(payload: Omit<SessionPayload, "exp">): string {
  const encoded = Buffer.from(JSON.stringify({
    ...payload,
    exp: Math.floor(Date.now() / 1000) + sessionDurationSeconds
  })).toString("base64url");
  const signature = createHmac("sha256", sessionSecret).update(encoded).digest("base64url");
  return `${encoded}.${signature}`;
}

export function verifySession(token: string | undefined): SessionPayload | null {
  if (!token) return null;
  const [encoded, suppliedSignature, extra] = token.split(".");
  if (!encoded || !suppliedSignature || extra) return null;
  const expectedSignature = createHmac("sha256", sessionSecret).update(encoded).digest("base64url");
  if (!constantTimeEqual(suppliedSignature, expectedSignature)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as SessionPayload;
    if (!["PARTICIPANT", "ORGANIZER"].includes(payload.role) || typeof payload.sub !== "string" ||
        typeof payload.exp !== "number" || payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

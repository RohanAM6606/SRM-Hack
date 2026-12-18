export type SubmissionMode = "url" | "json" | "sql" | "code" | "integrated";
export type SubmissionStatus = "received" | "evaluated" | "needs_review" | "rejected";

export interface Submission {
  id: string;
  ownerId?: string;
  teamName: string;
  levelId: number;
  mode: SubmissionMode;
  targetUrl?: string;
  sourceFileName?: string;
  storedFileName?: string;
  artifactData?: Buffer;
  status: SubmissionStatus;
  submittedAt: string;
  score?: number;
  evaluation?: {
    passed: boolean;
    method: "deterministic-json" | "cpp-runner" | "intake-only";
    summary: string;
    suggestedScore?: number;
    checks?: { name: string; passed: boolean; detail: string }[];
  };
  adminNote?: string;
  evalStatus?: "queued" | "running" | "done" | "failed";
}

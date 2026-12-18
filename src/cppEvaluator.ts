import { execFile, spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { LevelTestCase } from "./store";
import type { Submission } from "./types";

const execFileAsync = promisify(execFile);
const COMPILE_TIMEOUT_MS = 10_000;
const RUN_TIMEOUT_MS = 2_000;
const MAX_OUTPUT_BYTES = 128 * 1024;

function normalizeOutput(value: string): string {
  return value.replace(/\r\n/g, "\n").trimEnd();
}

async function resolveGppCommand(): Promise<string> {
  if (process.env.GPP_PATH) return process.env.GPP_PATH;
  if (process.platform === "win32") {
    const mingw = "C:\\mingw64\\bin\\g++.exe";
    try {
      await fs.access(mingw);
      return mingw;
    } catch {
      return "g++";
    }
  }
  return "g++";
}

function runBinary(
  binaryPath: string,
  stdinText: string
): Promise<{ stdout: string; stderr: string; exitCode: number | null; timedOut: boolean }> {
  return new Promise(resolve => {
    const child = spawn(binaryPath, [], {
      stdio: ["pipe", "pipe", "pipe"],
      env: {}
    });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let settled = false;

    const finish = (exitCode: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ stdout, stderr, exitCode, timedOut });
    };

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
      finish(null);
    }, RUN_TIMEOUT_MS);

    child.stdout.on("data", (chunk: Buffer) => {
      if (stdout.length < MAX_OUTPUT_BYTES) {
        stdout += chunk.toString("utf8").slice(0, MAX_OUTPUT_BYTES - stdout.length);
      }
    });
    child.stderr.on("data", (chunk: Buffer) => {
      if (stderr.length < MAX_OUTPUT_BYTES) {
        stderr += chunk.toString("utf8").slice(0, MAX_OUTPUT_BYTES - stderr.length);
      }
    });
    child.on("error", err => {
      stderr += err.message;
      finish(1);
    });
    child.on("close", code => finish(code));

    child.stdin.end(stdinText);
  });
}

export async function evaluateCppSubmission(
  sourceBuffer: Buffer,
  testCases: LevelTestCase[]
): Promise<NonNullable<Submission["evaluation"]>> {
  if (!testCases.length) {
    return {
      passed: false,
      method: "cpp-runner",
      suggestedScore: 0,
      summary: "No test cases configured for this level yet.",
      checks: []
    };
  }

  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), "srm-eval-"));
  const sourcePath = path.join(workDir, "solution.cpp");
  const binaryPath = path.join(workDir, process.platform === "win32" ? "solution.exe" : "solution");

  try {
    await fs.writeFile(sourcePath, sourceBuffer);
    const gpp = await resolveGppCommand();

    try {
      await execFileAsync(gpp, ["-O2", "-std=c++17", sourcePath, "-o", binaryPath], {
        timeout: COMPILE_TIMEOUT_MS,
        maxBuffer: MAX_OUTPUT_BYTES
      });
    } catch (err) {
      const e = err as { stderr?: string; message?: string };
      const detail = (e.stderr || e.message || "Compilation error").trim().slice(0, 500);
      return {
        passed: false,
        method: "cpp-runner",
        suggestedScore: 0,
        summary: "C++ compilation failed.",
        checks: [{ name: "Compile", passed: false, detail }]
      };
    }

    const checks: { name: string; passed: boolean; detail: string }[] = [];
    let passedCount = 0;

    for (let i = 0; i < testCases.length; i++) {
      const tc = testCases[i];
      const run = await runBinary(binaryPath, tc.input);
      if (run.timedOut) {
        checks.push({ name: `Test ${i + 1}`, passed: false, detail: `Timed out (>${RUN_TIMEOUT_MS}ms).` });
        continue;
      }
      if (run.exitCode !== 0) {
        checks.push({
          name: `Test ${i + 1}`,
          passed: false,
          detail: `Runtime error (exit code ${run.exitCode}): ${run.stderr.trim().slice(0, 200)}`
        });
        continue;
      }
      const actual = normalizeOutput(run.stdout);
      const expected = normalizeOutput(tc.expectedOutput);
      const matched = actual === expected;
      if (matched) passedCount++;
      checks.push({
        name: `Test ${i + 1}`,
        passed: matched,
        detail: matched ? "Matched expected output." : "Output differed from expected."
      });
    }

    const suggestedScore = Math.round((passedCount / testCases.length) * 100);
    const allPassed = passedCount === testCases.length;
    return {
      passed: allPassed,
      method: "cpp-runner",
      suggestedScore,
      summary: `Passed ${passedCount}/${testCases.length} test cases.`,
      checks
    };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

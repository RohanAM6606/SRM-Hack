import "dotenv/config";
import { evaluateCppSubmission } from "./cppEvaluator";
import { claimNextEvalJob, completeEvalJob, getLevelTestCases, initializeStore } from "./store";

let running = false;

async function processOneJob(): Promise<boolean> {
  const job = await claimNextEvalJob();
  if (!job) return false;
  try {
    const testCases = await getLevelTestCases(job.levelId);
    const evaluation = await evaluateCppSubmission(job.artifactData, testCases);
    await completeEvalJob(job.id, evaluation, "done");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Evaluation worker error.";
    await completeEvalJob(
      job.id,
      { passed: false, method: "cpp-runner", suggestedScore: 0, summary: `Evaluation failed: ${message}` },
      "failed"
    );
  }
  return true;
}

export function startEvalWorkerLoop(pollMs = 1500): () => void {
  if (running) return () => {};
  running = true;
  let timer: NodeJS.Timeout | null = null;

  const tick = async () => {
    if (!running) return;
    try {
      while (running && (await processOneJob())) {
        // Drain queued jobs sequentially before sleeping.
      }
    } catch (error) {
      console.error("Eval worker poll error:", error);
    }
    if (running) {
      timer = setTimeout(tick, pollMs);
    }
  };

  void tick();
  return () => {
    running = false;
    if (timer) clearTimeout(timer);
  };
}

if (require.main === module) {
  initializeStore()
    .then(() => {
      console.log("SRM Hackathon Eval Worker started.");
      startEvalWorkerLoop();
    })
    .catch(error => {
      console.error("Could not start eval worker:", error);
      process.exit(1);
    });
}

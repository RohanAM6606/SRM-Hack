import app, { initializeStore } from "./server";
import { closeStore } from "./store";
import { startEvalWorkerLoop } from "./evalWorker";

const port = Number(process.env.PORT || 3000);

void initializeStore().then(() => {
  const stopWorker = process.env.ENABLE_INLINE_EVAL === "false" ? () => {} : startEvalWorkerLoop();
  const server = app.listen(port, () => {
    console.log(`SRM Hackathon API Arena running at http://localhost:${port}`);
  });

  const shutdown = (signal: string) => {
    console.log(`${signal} received; closing HTTP server.`);
    stopWorker();
    server.close(() => {
      void closeStore().then(() => process.exit(0)).catch(error => {
        console.error("Could not close PostgreSQL pool.", error);
        process.exit(1);
      });
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}).catch(async error => {
  console.error("Could not initialize PostgreSQL storage.", error);
  try {
    await closeStore();
  } catch (closeError) {
    console.error("Could not close PostgreSQL pool after initialization failure.", closeError);
  }
  process.exitCode = 1;
});

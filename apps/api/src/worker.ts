import { UnrecoverableError, Worker } from "bullmq";
import { env } from "./env.js";
import { logger } from "./logger.js";
import { QUEUE, redis, scheduleJobs, type JobMap } from "./services/queue.js";
import { ingestDocument, markFailed } from "./services/ingest.js";
import { assignmentCreated, dueReminders, weeklySummaries } from "./services/notify.js";
import { ensureBucket } from "./services/storage.js";

/** Runs background jobs from Redis (Phase 2.4): `npm run worker -w apps/api`. Needs REDIS_URL. */
const handlers: { [K in keyof JobMap]: (data: JobMap[K]) => Promise<void> } = {
  "ingest-document": ({ documentId }) => ingestDocument(documentId),
  "assignment-created": ({ assignmentId }) => assignmentCreated(assignmentId),
  "due-reminders": async () => logger.info(await dueReminders(), "due reminders"),
  "weekly-summaries": async () => logger.info(await weeklySummaries(), "weekly summaries"),
};

if (!env.REDIS_URL) {
  logger.info("REDIS_URL is not set, so jobs run inside the API and no worker is needed");
  process.exit(0);
}

await ensureBucket();
await scheduleJobs();
const worker = new Worker(
  QUEUE,
  async (job) => {
    const handler = handlers[job.name as keyof JobMap];
    if (!handler) throw new UnrecoverableError(`Unknown job ${job.name}`);
    await handler(job.data);
  },
  // OCR and embeddings are CPU-heavy; two at a time keeps the machine responsive.
  { connection: redis(), concurrency: 2 },
);

worker.on("completed", (job) => logger.info({ job: job.name, id: job.id, ms: Date.now() - job.timestamp }, "job done"));
worker.on("failed", async (job, err) => {
  if (!job) return;
  const final = err instanceof UnrecoverableError || job.attemptsMade >= (job.opts.attempts ?? 1);
  logger.warn({ job: job.name, id: job.id, attempt: job.attemptsMade, final, err: err.message }, "job failed");
  if (final && job.name === "ingest-document") await markFailed(job.data.documentId, err);
});
logger.info(`Worker listening on queue "${QUEUE}"`);

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, async () => {
    await worker.close();
    process.exit(0);
  });
}

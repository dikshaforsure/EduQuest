import { UnrecoverableError, Worker } from "bullmq";
import { env } from "./env.js";
import { logger } from "./logger.js";
import { QUEUE, observeQueue, redis, scheduleJobs, telemetry, type JobMap } from "./services/queue.js";
import { jobDuration, jobRuns } from "./services/otel.js";
import { reportError } from "./services/sentry.js";
import { ingestDocument, markFailed } from "./services/ingest.js";
import { assignmentCreated, dueReminders, weeklySummaries } from "./services/notify.js";
import { applyRetention } from "./services/retention.js";
import { ensureBucket } from "./services/storage.js";
import { asSystem } from "./db.js";

/** Runs background jobs from Redis (Phase 2.4): `npm run worker -w apps/api`. Needs REDIS_URL. */
const handlers: { [K in keyof JobMap]: (data: JobMap[K]) => Promise<void> } = {
  "ingest-document": ({ documentId }) => ingestDocument(documentId),
  "assignment-created": ({ assignmentId }) => assignmentCreated(assignmentId),
  "due-reminders": async () => logger.info(await dueReminders(), "due reminders"),
  "weekly-summaries": async () => logger.info(await weeklySummaries(), "weekly summaries"),
  retention: async () => logger.info(await applyRetention(), "retention clean-up"),
};

if (!env.REDIS_URL) {
  logger.info("REDIS_URL is not set, so jobs run inside the API and no worker is needed");
  process.exit(0);
}

await ensureBucket();
await scheduleJobs();
observeQueue();
// Start every counter at 0. Without this a counter first appears already at 1, and
// Prometheus increase() reads that first failure as no change, so the alert never fires.
for (const name of Object.keys(handlers)) {
  for (const outcome of ["done", "retry", "failed"]) jobRuns.add(0, { job_name: name, outcome });
}
const worker = new Worker(
  QUEUE,
  async (job) => {
    const handler = handlers[job.name as keyof JobMap];
    if (!handler) throw new UnrecoverableError(`Unknown job ${job.name}`);
    // Jobs come from the queue, not a signed-in request, and the timed ones cover every school.
    await asSystem(() => handler(job.data as never));
  },
  // OCR and embeddings are CPU-heavy; two at a time keeps the machine responsive.
  { connection: redis(), concurrency: 2, telemetry: telemetry() },
);

worker.on("completed", (job) => {
  logger.info({ job_name: job.name, id: job.id, ms: Date.now() - job.timestamp }, "job done");
  jobRuns.add(1, { job_name: job.name, outcome: "done" });
  if (job.processedOn && job.finishedOn) jobDuration.record((job.finishedOn - job.processedOn) / 1000, { job_name: job.name });
});
worker.on("failed", async (job, err) => {
  if (!job) return;
  const final = err instanceof UnrecoverableError || job.attemptsMade >= (job.opts.attempts ?? 1);
  logger.warn({ job_name: job.name, id: job.id, attempt: job.attemptsMade, final, err: err.message }, "job failed");
  jobRuns.add(1, { job_name: job.name, outcome: final ? "failed" : "retry" });
  // Only the last attempt is an error worth a report; earlier ones may still succeed.
  if (final) reportError(err, { job_name: job.name, job_id: String(job.id) });
  if (final && job.name === "ingest-document") await asSystem(() => markFailed(job.data.documentId, err));
});
logger.info(`Worker listening on queue "${QUEUE}"`);

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, async () => {
    await worker.close();
    process.exit(0);
  });
}

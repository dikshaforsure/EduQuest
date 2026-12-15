import { Queue } from "bullmq";
import { Redis } from "ioredis";
import { BullMQOtel } from "bullmq-otel";
import { env } from "../env.js";
import { logger } from "../logger.js";
import { meter } from "./otel.js";

/**
 * Background jobs (Phase 2.4). With REDIS_URL set, jobs go on a BullMQ queue and `npm run worker`
 * runs them, with retries. Without it they run in the API process as before, which keeps tests and a
 * bare `npm run dev` working with no Redis.
 */
export const QUEUE = "eduquest";

export type JobMap = {
  "ingest-document": { documentId: string };
  "assignment-created": { assignmentId: string };
  "due-reminders": Record<string, never>;
  "weekly-summaries": Record<string, never>;
};

export const redis = () => new Redis(env.REDIS_URL!, { maxRetriesPerRequest: null });
/**
 * Phase 2.6: BullMQ's OpenTelemetry plugin puts the trace context into each job, so the worker's
 * span for a job continues the trace of the request that queued it. A no-op while telemetry is off.
 */
export const telemetry = () => new BullMQOtel({ tracerName: "eduquest" });
const queue = env.REDIS_URL ? new Queue(QUEUE, { connection: redis(), telemetry: telemetry() }) : null;
export const queueKind = queue ? "bullmq" : "inline";

type Runner = { [K in keyof JobMap]: (data: JobMap[K]) => Promise<void> };
const inline: Partial<Runner> = {};
/** The in-process fallback; each job module registers its own jobs, to avoid import cycles. */
export const registerInline = (r: Partial<Runner>) => Object.assign(inline, r);

export async function enqueue<K extends keyof JobMap>(name: K, data: JobMap[K]) {
  if (queue) {
    await queue.add(name, data, { attempts: 3, backoff: { type: "exponential", delay: 5_000 }, removeOnComplete: 500, removeOnFail: 500 });
    return;
  }
  // No Redis: run now, in the background, like Phase 0 did.
  const run = inline[name] as ((d: JobMap[K]) => Promise<void>) | undefined;
  void run?.(data).catch((err) => logger.error({ err, job: name }, "inline job failed"));
}

/**
 * Timed jobs, set up by the worker: reminders every hour, parent summaries on Sundays at 6 pm IST.
 * Without Redis there is no scheduler; an admin can still run either job from the API.
 */
/**
 * Queue depth as a gauge (Phase 2.6), read from Redis each time metrics are exported. Only the worker
 * calls this, so the numbers are not counted twice.
 */
export function observeQueue() {
  if (!queue) return;
  meter.createObservableGauge("eduquest.queue.jobs", { description: "Jobs in the queue by state" }).addCallback(async (result) => {
    const counts = await queue.getJobCounts("waiting", "active", "delayed", "failed");
    for (const [state, n] of Object.entries(counts)) result.observe(n, { queue: QUEUE, state });
  });
}

export async function scheduleJobs() {
  if (!queue) return;
  await queue.upsertJobScheduler("due-reminders", { every: 60 * 60 * 1000 }, { name: "due-reminders", data: {} });
  await queue.upsertJobScheduler("weekly-summaries", { pattern: "0 18 * * 0", tz: "Asia/Kolkata" }, { name: "weekly-summaries", data: {} });
}

export async function queueCounts() {
  return queue ? queue.getJobCounts("waiting", "active", "delayed", "failed", "completed") : null;
}

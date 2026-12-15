import { Queue } from "bullmq";
import { Redis } from "ioredis";
import { env } from "../env.js";
import { logger } from "../logger.js";

/**
 * Background jobs (Phase 2.4). With REDIS_URL set, jobs go on a BullMQ queue and `npm run worker`
 * runs them, with retries. Without it they run in the API process as before, which keeps tests and a
 * bare `npm run dev` working with no Redis.
 */
export const QUEUE = "eduquest";

export type JobMap = {
  "ingest-document": { documentId: string };
};

export const redis = () => new Redis(env.REDIS_URL!, { maxRetriesPerRequest: null });
const queue = env.REDIS_URL ? new Queue(QUEUE, { connection: redis() }) : null;
export const queueKind = queue ? "bullmq" : "inline";

type Runner = { [K in keyof JobMap]: (data: JobMap[K]) => Promise<void> };
let inline: Runner | null = null;
/** The in-process fallback; registered by the job module to avoid an import cycle. */
export const registerInline = (r: Runner) => {
  inline = r;
};

export async function enqueue<K extends keyof JobMap>(name: K, data: JobMap[K]) {
  if (queue) {
    await queue.add(name, data, { attempts: 3, backoff: { type: "exponential", delay: 5_000 }, removeOnComplete: 500, removeOnFail: 500 });
    return;
  }
  // No Redis: run now, in the background, like Phase 0 did.
  void inline?.[name](data).catch((err) => logger.error({ err, job: name }, "inline job failed"));
}

export async function queueCounts() {
  return queue ? queue.getJobCounts("waiting", "active", "delayed", "failed", "completed") : null;
}

import { env, isProd } from "./env.js";
import { base, rlsBypassedByRole } from "./db.js";
import { createApp } from "./app.js";
import { logger } from "./logger.js";
import { providers } from "./services/llm.js";
import { queueKind } from "./services/queue.js";
import { ensureBucket, storageKind } from "./services/storage.js";

await ensureBucket();

// Row-level security (Phase 3.3) does nothing for a superuser or a BYPASSRLS role.
// Outside production a database that isn't ready yet (the browser tests migrate it after the API
// starts) is only a warning; Prisma connects again on the first query.
const bypassed = await rlsBypassedByRole().catch((err: Error) => {
  if (isProd) throw err;
  logger.warn({ err: err.message }, "could not check the database role at startup");
  return false;
});
if (bypassed) {
  const msg = "The API's database role skips row-level security. Set APP_DATABASE_URL to the eduquest_app role (see README).";
  if (isProd) {
    logger.fatal(msg);
    process.exit(1);
  }
  logger.warn(msg);
}

const server = createApp().listen(env.PORT, () => {
  logger.info(`EduQuest API on http://localhost:${env.PORT} (AI chain: ${[...providers(), "offline"].join(" -> ")}; jobs: ${queueKind}; files: ${storageKind})`);
});
// Phase 3.4: Node closes idle keep-alive connections after 5 s. A client (or a load balancer, which
// usually waits 60 s) that reuses one just as it closes gets a dropped request: in the load test,
// quiz submissions sent after a few seconds of answering failed this way. Idle connections now stay
// open longer than any proxy in front of us would keep them.
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;

// Graceful shutdown (Phase 3.4): on a deploy or scale-down, finish the requests in flight (a quiz
// being submitted) instead of cutting them off, then close the database pool. Forced after 15 s.
for (const sig of ["SIGTERM", "SIGINT"] as const) {
  process.once(sig, () => {
    logger.info({ sig }, "shutting down: finishing requests in flight");
    setTimeout(() => process.exit(1), 15_000).unref();
    server.close(async () => {
      await base.$disconnect();
      process.exit(0);
    });
    server.closeIdleConnections();
  });
}

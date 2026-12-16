import { env, isProd } from "./env.js";
import { rlsBypassedByRole } from "./db.js";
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

createApp().listen(env.PORT, () => {
  logger.info(`EduQuest API on http://localhost:${env.PORT} (AI chain: ${[...providers(), "offline"].join(" -> ")}; jobs: ${queueKind}; files: ${storageKind})`);
});

import { env } from "./env.js";
import { createApp } from "./app.js";
import { logger } from "./logger.js";
import { providers } from "./services/llm.js";
import { queueKind } from "./services/queue.js";
import { ensureBucket, storageKind } from "./services/storage.js";

await ensureBucket();

createApp().listen(env.PORT, () => {
  logger.info(`EduQuest API on http://localhost:${env.PORT} (AI chain: ${[...providers(), "offline"].join(" -> ")}; jobs: ${queueKind}; files: ${storageKind})`);
});

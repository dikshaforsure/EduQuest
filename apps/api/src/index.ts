import { env } from "./env.js";
import { createApp } from "./app.js";
import { logger } from "./logger.js";
import { providers } from "./services/llm.js";

createApp().listen(env.PORT, () => {
  logger.info(`EduQuest API on http://localhost:${env.PORT} (AI chain: ${[...providers(), "offline"].join(" -> ")})`);
});

import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { pinoHttp } from "pino-http";
import { randomUUID } from "node:crypto";
import { context } from "@opentelemetry/api";
import { getRPCMetadata } from "@opentelemetry/core";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { logger } from "./logger.js";
import { HttpError, errorHandler, forbidden } from "./http.js";
import { env } from "./env.js";
import { base } from "./db.js";
import { queueReachable } from "./services/queue.js";
import { mlHealth } from "./services/ml.js";
import { aiHealth } from "./services/llm.js";
import { me, requireAuth } from "./auth.js";
import { compressedAssets, stripForwardedPorts } from "./web.js";
import { authRouter } from "./routes/auth.js";
import { adminRouter } from "./routes/admin.js";
import { gamesRouter } from "./routes/games.js";
import { assignmentsRouter } from "./routes/assignments.js";
import { questionsRouter } from "./routes/questions.js";
import { quizzesRouter } from "./routes/quizzes.js";
import { documentsRouter } from "./routes/documents.js";
import { aiRouter } from "./routes/ai.js";
import { masteryRouter } from "./routes/mastery.js";
import { analyticsRouter } from "./routes/analytics.js";
import { coachRouter } from "./routes/coach.js";
import { notificationsRouter } from "./routes/notifications.js";
import { feedbackRouter } from "./routes/feedback.js";
import { parentRouter } from "./routes/parent.js";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(stripForwardedPorts);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          // Games are embedded only from Wordwall; everything else stays same-origin.
          "frame-src": ["'self'", "https://wordwall.net", "https://www.wordwall.net"],
          // The browser's Sentry SDK (Phase 2.6) posts error reports to Sentry's ingest hosts.
          "connect-src": ["'self'", "https://*.ingest.sentry.io", "https://*.ingest.us.sentry.io", "https://*.ingest.de.sentry.io"],
          // Only the owner's portfolio (dikshaa.me) may show EduQuest in a frame; every other site is refused.
          "frame-ancestors": ["'self'", "https://dikshaa.me", "https://www.dikshaa.me"],
        },
      },
      // X-Frame-Options cannot list allowed sites, so frame-ancestors above replaces it.
      xFrameOptions: false,
    }),
  );
  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        // Accept a proxy's id only if it looks like one, so a client can't put anything in our logs.
        const given = req.headers["x-request-id"];
        const id = typeof given === "string" && /^[\w.-]{8,100}$/.test(given) ? given : randomUUID();
        res.setHeader("x-request-id", id);
        // Phase 2.6: the same id on the HTTP span, so Grafana can find a request from the id a user reports.
        // getRPCMetadata gives the HTTP server span itself, not the middleware span that is active here.
        getRPCMetadata(context.active())?.span?.setAttribute("http.request.id", id);
        return id;
      },
      autoLogging: { ignore: (req) => req.url === "/api/health" },
    }),
  );
  // CSRF defence in depth (Phase 3.3). The SameSite=Lax cookie already keeps other sites' forms
  // from sending it; this also refuses a cross-site request that changes data, and covers sibling
  // subdomains, which count as the same "site" for SameSite.
  const trusted = new Set([env.WEB_ORIGIN, env.APP_URL].map((u) => new URL(u).origin));
  app.use("/api", (req, _res, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    const origin = req.headers.origin;
    const self = `${req.protocol}://${req.get("host")}`;
    if (origin ? !trusted.has(origin) && origin !== self : req.headers["sec-fetch-site"] === "cross-site") {
      throw forbidden("Cross-site request refused");
    }
    next();
  });
  app.use(express.json({ limit: "200kb" }));
  app.use(cookieParser());

  // Liveness: the process is up. Cheap, touches nothing.
  app.get("/api/health", (_req, res) => res.json({ ok: true }));
  // Readiness (Phase 3.4), for a load balancer or an uptime check: 503 only when the database is
  // unreachable, since nothing works without it. Redis, the ML service and the AI providers have
  // fallbacks, so their problems show as "degraded" while the app keeps serving.
  app.get("/api/health/ready", async (_req, res) => {
    const database = await Promise.race([
      base.$queryRaw`SELECT 1`.then(() => "ok" as const),
      new Promise<"down">((r) => setTimeout(() => r("down"), 2_000)),
    ]).catch(() => "down" as const);
    const q = await queueReachable();
    const checks = {
      database,
      queue: q === null ? "inline" : q ? "ok" : "degraded",
      ml: mlHealth(),
      ai: aiHealth().status,
    };
    const status = database === "down" ? "down" : Object.values(checks).includes("degraded") ? "degraded" : "ok";
    res.status(database === "down" ? 503 : 200).json({ status, checks });
  });
  app.use("/api/auth", authRouter);

  // Everything below needs a signed-in user.
  app.use("/api", requireAuth);
  // Parents only ever see their own children's progress and their notifications. Fencing them here
  // means no other route has to remember that a non-student is not necessarily staff.
  // Nothing else until the current privacy notice is accepted (Phase 3.5). The sign-in routes above
  // stay open, so the app can show the notice and record the answer.
  app.use("/api", (req, _res, next) => {
    if (!me(req).privacyAccepted) throw new HttpError(403, "Please read and accept the privacy notice first", "PRIVACY_NOT_ACCEPTED");
    next();
  });
  app.use("/api", (req, _res, next) => {
    if (me(req).role === "PARENT" && !/^\/(parent|notifications|feedback)(\/|$)/.test(req.path)) throw forbidden("Parents can only use the parent pages");
    next();
  });
  app.use("/api/feedback", feedbackRouter);
  app.use("/api/parent", parentRouter);
  app.use("/api/notifications", notificationsRouter);
  app.use("/api", adminRouter);
  app.use("/api/games", gamesRouter);
  app.use("/api/assignments", assignmentsRouter);
  app.use("/api/questions", questionsRouter);
  app.use("/api/quizzes", quizzesRouter);
  app.use("/api/documents", documentsRouter);
  app.use("/api/ai", aiRouter);
  app.use("/api/mastery", masteryRouter);
  app.use("/api/analytics", analyticsRouter);
  app.use("/api/coach", coachRouter);

  app.use("/api", (_req, res) => res.status(404).json({ error: { code: "NOT_FOUND", message: "No such endpoint" } }));

  // In production the API also serves the built React app (one origin, so the session cookie just works).
  const webDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../web/dist");
  if (existsSync(webDist)) {
    app.use(compressedAssets(webDist));
    app.use(express.static(webDist, { index: false, maxAge: "1h" }));
    app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(webDist, "index.html")));
  }
  app.use(errorHandler);
  return app;
}

import { safetyReply, unsafeRequest } from "../services/guardrails.js";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { me, requireRole } from "../auth.js";
import { cleanText, parse } from "../http.js";
import { logger } from "../logger.js";
import { aiMode, isFallbackError, llmIntent } from "../services/llm.js";
import { coachOffline, coachWithAgent, newRunState, type CoachResult } from "../services/coach.js";
import { withTrace } from "../services/trace.js";
import { requireStudentAi } from "../scope.js";

export const coachRouter = Router();
coachRouter.use(requireRole("STUDENT"), requireStudentAi);

// A coach run is up to 5 model calls, so it gets a tighter limit than single-shot AI features.
const coachLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 10,
  keyGenerator: (req) => req.user!.id,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many coach requests. Please wait a few minutes." } },
});

type Reply = ({ outOfScope: false } & CoachResult) | { outOfScope: true; reply: string; mode: string };

coachRouter.post("/", coachLimiter, async (req, res) => {
  const { message } = parse(
    z.object({ message: z.string().max(500).transform(cleanText).pipe(z.string().min(3)) }),
    req.body,
  );
  const u = me(req);
  const { result, traceId } = await withTrace(
    { schoolId: u.schoolId, userId: u.id },
    { feature: "coach", input: message },
    async (): Promise<Reply> => {
      const unsafe = unsafeRequest(message);
      if (unsafe) return { outOfScope: true, reply: safetyReply(unsafe), mode: "guardrail" };
      const st = await newRunState(u);
      if (aiMode() !== "offline") {
        try {
          const intent = await llmIntent({ schoolId: u.schoolId, userId: u.id }, message);
          if (!intent.inScope) {
            return { outOfScope: true, reply: intent.reply || "I can help you plan revision and practise for your school subjects.", mode: aiMode() };
          }
          return { outOfScope: false, ...(await coachWithAgent(st, message)) };
        } catch (err) {
          if (!isFallbackError(err)) throw err;
          logger.warn({ code: (err as { code?: string }).code }, "coach falling back to offline planner");
        }
      }
      return { outOfScope: false, ...(await coachOffline(st, message)) };
    },
    (r) => ({ mode: r.mode, output: r.outOfScope ? r.reply : `${r.plan.summary}\n${r.plan.days.map((d) => `${d.day}: ${d.focus}`).join("\n")}` }),
  );
  res.json({ ...result, traceId });
});

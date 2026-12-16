import { redactDeep } from "./pii.js";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod/v4";
import { env } from "../env.js";
import { logger } from "../logger.js";
import { HttpError } from "../http.js";
import { badOutput, checkBudget, isFallbackError, logUsage, modelFor, providers, refused, truncated, type Ctx, type Provider } from "./llm.js";
import { currentTrace } from "./trace.js";

/**
 * A small tool-calling agent loop, written by hand rather than with a framework: the state is
 * one list of messages, and owning the loop makes the step limit, tool scoping and fallback explicit.
 *
 * The model calls tools until it calls the `finish` tool, whose validated input is the result.
 * Limits: at most `maxSteps` model calls per run. On the last step the model is told it must finish
 * (Gemini can also be forced to; Claude models that reject forced tool_choice are asked in text).
 * Each provider is tried in order; a provider failure restarts the run on the next provider.
 */

export interface AgentTool {
  name: string;
  description: string;
  schema: z.ZodObject;
  run: (args: never) => Promise<unknown>;
}

export interface Step {
  tool: string;
  args: unknown;
  ok: boolean;
}

export interface AgentRun<T> {
  result: T;
  steps: Step[];
  provider: Provider;
}

/** One model turn, normalised across providers. */
export interface ModelTurn {
  calls: { id: string; name: string; args: unknown }[];
  /** Raw provider message, appended to the history as-is (keeps thinking blocks / thought signatures). */
  raw: unknown;
}

/** Provider adapter: holds its own message history in its own format. */
export interface Adapter {
  provider: Provider;
  turn(opts: { system: string; tools: AgentTool[]; finishName: string; mustFinish: boolean }): Promise<ModelTurn>;
  addToolResults(results: { id: string; name: string; output: unknown }[], note?: string): void;
  nudge(text: string): void;
}

const jsonSchema = (s: z.ZodObject) => {
  const { $schema: _drop, ...rest } = z.toJSONSchema(s) as Record<string, unknown>;
  return rest;
};

export async function runAgent<T>(
  ctx: Ctx,
  opts: { system: string; user: string; tools: AgentTool[]; finish: { name: string; description: string; schema: z.ZodType<T> }; maxSteps: number },
  makeAdapters: (user: string) => Adapter[] = (user) => providers().map((p) => (p === "claude" ? claudeAdapter(ctx, user) : geminiAdapter(ctx, user))),
): Promise<AgentRun<T>> {
  // The student's words are redacted by the caller; tool results (passages from uploads) here.
  const adapters = makeAdapters(opts.user);
  if (!adapters.length) throw new HttpError(502, "No AI provider configured", "AI_UNAVAILABLE");
  await checkBudget(ctx.schoolId);
  const finishTool: AgentTool = { name: opts.finish.name, description: opts.finish.description, schema: opts.finish.schema as unknown as z.ZodObject, run: async () => null };
  const allTools = [...opts.tools, finishTool];
  let last: unknown;

  for (const adapter of adapters) {
    const steps: Step[] = [];
    try {
      for (let step = 1; step <= opts.maxSteps; step++) {
        const turn = await adapter.turn({ system: opts.system, tools: allTools, finishName: finishTool.name, mustFinish: step === opts.maxSteps });
        const finish = turn.calls.find((c) => c.name === finishTool.name);
        if (finish) {
          const parsed = opts.finish.schema.safeParse(finish.args);
          if (parsed.success) return { result: parsed.data, steps, provider: adapter.provider };
          logger.warn({ issues: parsed.error.issues.slice(0, 3) }, "agent finish output failed validation");
          adapter.addToolResults([{ id: finish.id, name: finish.name, output: { error: "Invalid plan. Fix these problems and call it again.", issues: parsed.error.issues.slice(0, 5) } }]);
          continue;
        }
        if (!turn.calls.length) {
          adapter.nudge(`Call ${finishTool.name} with your answer now.`);
          continue;
        }
        const results = [];
        for (const call of turn.calls) {
          const tool = opts.tools.find((t) => t.name === call.name);
          let output: unknown;
          let ok = false;
          if (!tool) output = { error: `Unknown tool ${call.name}` };
          else {
            const args = tool.schema.safeParse(call.args ?? {});
            if (!args.success) output = { error: "Invalid arguments", issues: args.error.issues.slice(0, 5) };
            else {
              try {
                output = await tool.run(args.data as never);
                ok = true;
              } catch (err) {
                // Tool errors go back to the model as data (e.g. "not your subject"); they never leak stack traces.
                output = { error: err instanceof HttpError ? err.message : "Tool failed" };
                if (!(err instanceof HttpError)) logger.error({ err: (err as Error).message, tool: call.name }, "agent tool crashed");
              }
            }
          }
          steps.push({ tool: call.name, args: call.args, ok });
          results.push({ id: call.id, name: call.name, output: redactDeep(output) });
        }
        adapter.addToolResults(results, step + 1 === opts.maxSteps ? `This is your last step: call ${finishTool.name} now.` : undefined);
      }
      throw new HttpError(502, "The coach did not finish a plan in time", "AI_BAD_OUTPUT");
    } catch (err) {
      if (!isFallbackError(err)) throw err;
      logger.warn({ provider: adapter.provider, code: (err as HttpError).code }, "agent provider failed, trying next");
      last = err;
    }
  }
  throw last;
}

// ---------------- Claude (Messages API tool use) ----------------

const claude = env.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 2, timeout: 90_000 }) : null;

function claudeAdapter(ctx: Ctx, user: string): Adapter {
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: user }];
  const model = modelFor("claude", "main");
  return {
    provider: "claude",
    async turn({ system, tools }) {
      const start = Date.now();
      let msg: Anthropic.Message;
      try {
        msg = await claude!.messages.create({
          model,
          max_tokens: 4000,
          // Tools + system prompt are identical on every step of the loop, so they are cached.
          cache_control: { type: "ephemeral" },
          output_config: { effort: "low" },
          system,
          tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: jsonSchema(t.schema) as Anthropic.Tool.InputSchema })),
          messages,
        });
      } catch (err) {
        if (err instanceof Anthropic.RateLimitError) throw new HttpError(429, "AI is busy right now, try again shortly", "AI_RATE_LIMIT");
        if (err instanceof Anthropic.APIError) {
          logger.error({ status: err.status, message: err.message }, "Claude API error (agent)");
          throw new HttpError(502, "AI service is unavailable right now", "AI_UNAVAILABLE");
        }
        throw err;
      }
      await logUsage({ ...ctx, feature: "coach", model, start, inputTokens: msg.usage.input_tokens, outputTokens: msg.usage.output_tokens });
      if (msg.stop_reason === "refusal") throw refused();
      if (msg.stop_reason === "max_tokens") throw truncated();
      messages.push({ role: "assistant", content: msg.content });
      const calls = msg.content.flatMap((b) => (b.type === "tool_use" ? [{ id: b.id, name: b.name, args: b.input }] : []));
      return { calls, raw: msg };
    },
    addToolResults(results, note) {
      messages.push({
        role: "user",
        content: [
          ...results.map((r) => ({ type: "tool_result" as const, tool_use_id: r.id, content: JSON.stringify(r.output), is_error: !!(r.output as { error?: string })?.error })),
          ...(note ? [{ type: "text" as const, text: note }] : []),
        ],
      });
    },
    nudge(text) {
      messages.push({ role: "user", content: text });
    },
  };
}

// ---------------- Gemini (function calling, REST) ----------------

type GeminiPart = { text?: string; functionCall?: { id?: string; name: string; args?: unknown }; functionResponse?: unknown; thoughtSignature?: string };
type GeminiContent = { role: "user" | "model"; parts: GeminiPart[] };

function geminiAdapter(ctx: Ctx, user: string): Adapter {
  const contents: GeminiContent[] = [{ role: "user", parts: [{ text: user }] }];
  const model = modelFor("gemini", "main");
  return {
    provider: "gemini",
    async turn({ system, tools, finishName, mustFinish }) {
      const start = Date.now();
      let res: Response;
      try {
        res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY! },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents,
            tools: [{ functionDeclarations: tools.map((t) => ({ name: t.name, description: t.description, parametersJsonSchema: jsonSchema(t.schema) })) }],
            toolConfig: { functionCallingConfig: mustFinish ? { mode: "ANY", allowedFunctionNames: [finishName] } : { mode: "AUTO" } },
            generationConfig: { maxOutputTokens: 4000 },
          }),
          signal: AbortSignal.timeout(90_000),
        });
      } catch (err) {
        logger.error({ err: (err as Error).message }, "Gemini network error (agent)");
        throw new HttpError(502, "AI service is unavailable right now", "AI_UNAVAILABLE");
      }
      if (res.status === 429) throw new HttpError(429, "AI is busy right now, try again shortly", "AI_RATE_LIMIT");
      if (!res.ok) {
        logger.error({ status: res.status, body: (await res.text()).slice(0, 500) }, "Gemini API error (agent)");
        throw new HttpError(502, "AI service is unavailable right now", "AI_UNAVAILABLE");
      }
      const data = (await res.json()) as {
        candidates?: { content?: GeminiContent; finishReason?: string }[];
        promptFeedback?: { blockReason?: string };
        usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
      };
      const u = data.usageMetadata ?? {};
      await logUsage({ ...ctx, feature: "coach", model, start, inputTokens: u.promptTokenCount ?? 0, outputTokens: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) });
      const cand = data.candidates?.[0];
      if (data.promptFeedback?.blockReason || ["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII"].includes(cand?.finishReason ?? "")) throw refused();
      if (cand?.finishReason === "MAX_TOKENS") throw truncated();
      if (!cand?.content?.parts) throw badOutput();
      contents.push({ role: "model", parts: cand.content.parts }); // as-is: keeps thought signatures
      const calls = cand.content.parts.flatMap((p, i) => (p.functionCall ? [{ id: p.functionCall.id ?? `call_${contents.length}_${i}`, name: p.functionCall.name, args: p.functionCall.args ?? {} }] : []));
      return { calls, raw: data };
    },
    addToolResults(results, note) {
      contents.push({
        role: "user",
        parts: [
          ...results.map((r) => ({ functionResponse: { ...(r.id.startsWith("call_") ? {} : { id: r.id }), name: r.name, response: { result: r.output } } })),
          ...(note ? [{ text: note }] : []),
        ],
      });
    },
    nudge(text) {
      contents.push({ role: "user", parts: [{ text }] });
    },
  };
}

/** Prompt version for the trace. */
export function tagPrompt(version: string) {
  const t = currentTrace();
  if (t) t.promptVersion = version;
}

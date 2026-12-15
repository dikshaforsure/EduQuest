import { Fragment, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, qs } from "../../api";
import { Badge, Card, Empty, Loading, PageHeader, Select } from "../../components/ui";

interface Trace {
  id: string;
  feature: string;
  mode: string;
  promptVersion: string;
  input: string;
  output: string;
  status: string;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  rating: number | null;
  feedbackComment: string | null;
  createdAt: string;
  user: { name: string; role: string } | null;
}
interface TraceDetail extends Trace {
  generations: { id: string; model: string; feature: string; inputTokens: number; outputTokens: number; costUsd: number; latencyMs: number }[];
}

/** Observability: every AI request with its prompt version, tokens, latency, cost, outcome and feedback. */
export function AdminTraces() {
  const [filter, setFilter] = useState({ feature: "", status: "", rating: "" });
  const [open, setOpen] = useState<string | null>(null);
  const list = useQuery({ queryKey: ["traces", filter], queryFn: () => api.get<Trace[]>(`/ai/traces${qs(filter)}`) });
  const detail = useQuery({ queryKey: ["trace", open], queryFn: () => api.get<TraceDetail>(`/ai/traces/${open}`), enabled: !!open });
  const set = (k: keyof typeof filter) => (e: { target: { value: string } }) => setFilter((f) => ({ ...f, [k]: e.target.value }));

  return (
    <>
      <PageHeader title="AI Traces" subtitle="Every AI request: which model and prompt version ran, tokens, latency, cost, and what users thought of it." />
      <div className="mb-4 grid max-w-2xl grid-cols-3 gap-3">
        <Select value={filter.feature} onChange={set("feature")} aria-label="Feature">
          <option value="">All features</option>
          <option value="ask">Ask the Syllabus</option>
          <option value="generate_questions">Copilot questions</option>
          <option value="coach">Study Coach</option>
        </Select>
        <Select value={filter.status} onChange={set("status")} aria-label="Status">
          <option value="">Any status</option>
          <option value="ok">OK</option>
          <option value="error">Errors</option>
        </Select>
        <Select value={filter.rating} onChange={set("rating")} aria-label="Feedback">
          <option value="">Any feedback</option>
          <option value="up">👍</option>
          <option value="down">👎</option>
        </Select>
      </div>
      <Card>
        {list.isLoading ? (
          <Loading />
        ) : !list.data?.length ? (
          <Empty>No AI requests yet.</Empty>
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="p-2">When</th>
                <th className="p-2">Feature</th>
                <th className="p-2">Input</th>
                <th className="p-2">Engine</th>
                <th className="p-2">Tokens</th>
                <th className="p-2">Latency</th>
                <th className="p-2">Status</th>
                <th className="p-2">👍/👎</th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((t) => (
                <Fragment key={t.id}>
                  <tr className="cursor-pointer border-t border-slate-100 hover:bg-slate-50" onClick={() => setOpen(open === t.id ? null : t.id)}>
                    <td className="whitespace-nowrap p-2 text-xs text-slate-500">{new Date(t.createdAt).toLocaleString()}</td>
                    <td className="p-2">{t.feature}</td>
                    <td className="max-w-xs truncate p-2" title={t.input}>
                      {t.input}
                    </td>
                    <td className="p-2">
                      <Badge tone={t.mode === "cache" ? "green" : t.mode === "offline" ? "amber" : "indigo"}>{t.mode}</Badge>
                    </td>
                    <td className="p-2 tabular-nums">{t.inputTokens + t.outputTokens}</td>
                    <td className="p-2 tabular-nums">{(t.latencyMs / 1000).toFixed(1)}s</td>
                    <td className="p-2">{t.status === "ok" ? "ok" : <Badge tone="rose">{t.status}</Badge>}</td>
                    <td className="p-2">{t.rating === 1 ? "👍" : t.rating === -1 ? "👎" : ""}</td>
                  </tr>
                  {open === t.id && (
                    <tr className="bg-slate-50">
                      <td colSpan={8} className="space-y-2 p-3 text-xs">
                        <p>
                          <b>By:</b> {t.user ? `${t.user.name} (${t.user.role.toLowerCase()})` : "unknown"} · <b>Prompt:</b> {t.promptVersion || "–"} ·{" "}
                          <b>Trace:</b> <code>{t.id}</code>
                        </p>
                        <p>
                          <b>Input:</b> {t.input}
                        </p>
                        <p className="whitespace-pre-wrap">
                          <b>Output:</b> {t.output || "–"}
                        </p>
                        {t.feedbackComment && (
                          <p>
                            <b>Feedback comment:</b> {t.feedbackComment}
                          </p>
                        )}
                        <p className="font-semibold">LLM calls</p>
                        {!detail.data?.generations.length ? (
                          <p className="text-slate-500">None (answered from cache or offline engine).</p>
                        ) : (
                          <ul className="list-inside list-disc">
                            {detail.data.generations.map((g) => (
                              <li key={g.id}>
                                {g.feature} · {g.model} · {g.inputTokens} in / {g.outputTokens} out · {(g.latencyMs / 1000).toFixed(1)}s · ${g.costUsd.toFixed(5)}
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </Card>
    </>
  );
}

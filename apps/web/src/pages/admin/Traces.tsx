import { Fragment, useState } from "react";
import { useTranslation } from "react-i18next";
import { fmtDate } from "../../i18n";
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
  const { t } = useTranslation();
  const [filter, setFilter] = useState({ feature: "", status: "", rating: "" });
  const [open, setOpen] = useState<string | null>(null);
  const list = useQuery({ queryKey: ["traces", filter], queryFn: () => api.get<Trace[]>(`/ai/traces${qs(filter)}`) });
  const detail = useQuery({ queryKey: ["trace", open], queryFn: () => api.get<TraceDetail>(`/ai/traces/${open}`), enabled: !!open });
  const set = (k: keyof typeof filter) => (e: { target: { value: string } }) => setFilter((f) => ({ ...f, [k]: e.target.value }));

  return (
    <>
      <PageHeader title={t("nav.traces")} subtitle={t("traces.subtitle")} />
      <div className="mb-4 grid max-w-2xl grid-cols-3 gap-3">
        <Select value={filter.feature} onChange={set("feature")} aria-label={t("traces.feature")}>
          <option value="">{t("traces.allFeatures")}</option>
          <option value="ask">{t("nav.ask")}</option>
          <option value="generate_questions">{t("traces.copilotQuestions")}</option>
          <option value="coach">{t("nav.coach")}</option>
        </Select>
        <Select value={filter.status} onChange={set("status")} aria-label={t("traces.status")}>
          <option value="">{t("traces.anyStatus")}</option>
          <option value="ok">OK</option>
          <option value="error">{t("traces.errors")}</option>
        </Select>
        <Select value={filter.rating} onChange={set("rating")} aria-label={t("traces.feedback")}>
          <option value="">{t("traces.anyFeedback")}</option>
          <option value="up">👍</option>
          <option value="down">👎</option>
        </Select>
      </div>
      <Card>
        {list.isLoading ? (
          <Loading />
        ) : !list.data?.length ? (
          <Empty>{t("traces.empty")}</Empty>
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="p-2">{t("traces.when")}</th>
                <th className="p-2">{t("traces.feature")}</th>
                <th className="p-2">{t("traces.input")}</th>
                <th className="p-2">{t("traces.engine")}</th>
                <th className="p-2">{t("traces.tokens")}</th>
                <th className="p-2">{t("traces.latency")}</th>
                <th className="p-2">{t("traces.status")}</th>
                <th className="p-2">👍/👎</th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((tr) => (
                <Fragment key={tr.id}>
                  <tr className="cursor-pointer border-t border-slate-100 hover:bg-slate-50" onClick={() => setOpen(open === tr.id ? null : tr.id)}>
                    <td className="whitespace-nowrap p-2 text-xs text-slate-500">{fmtDate(tr.createdAt)}</td>
                    <td className="p-2">{tr.feature}</td>
                    <td className="max-w-xs truncate p-2" title={tr.input}>
                      {tr.input}
                    </td>
                    <td className="p-2">
                      <Badge tone={tr.mode === "cache" ? "green" : tr.mode === "offline" ? "amber" : "indigo"}>{tr.mode}</Badge>
                    </td>
                    <td className="p-2 tabular-nums">{tr.inputTokens + tr.outputTokens}</td>
                    <td className="p-2 tabular-nums">{(tr.latencyMs / 1000).toFixed(1)}s</td>
                    <td className="p-2">{tr.status === "ok" ? "ok" : <Badge tone="rose">{tr.status}</Badge>}</td>
                    <td className="p-2">{tr.rating === 1 ? "👍" : tr.rating === -1 ? "👎" : ""}</td>
                  </tr>
                  {open === tr.id && (
                    <tr className="bg-slate-50">
                      <td colSpan={8} className="space-y-2 p-3 text-xs">
                        <p>
                          <b>{t("traces.by")}</b> {tr.user ? `${tr.user.name} (${t(`roles.${tr.user.role as "ADMIN" | "TEACHER" | "STUDENT" | "PARENT"}`)})` : t("traces.unknown")} · <b>{t("traces.prompt")}</b> {tr.promptVersion || "–"} ·{" "}
                          <b>{t("traces.trace")}</b> <code>{tr.id}</code>
                        </p>
                        <p>
                          <b>{t("traces.inputLabel")}</b> {tr.input}
                        </p>
                        <p className="whitespace-pre-wrap">
                          <b>{t("traces.outputLabel")}</b> {tr.output || "–"}
                        </p>
                        {tr.feedbackComment && (
                          <p>
                            <b>{t("traces.comment")}</b> {tr.feedbackComment}
                          </p>
                        )}
                        <p className="font-semibold">{t("traces.llmCalls")}</p>
                        {!detail.data?.generations.length ? (
                          <p className="text-slate-500">{t("traces.noCalls")}</p>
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

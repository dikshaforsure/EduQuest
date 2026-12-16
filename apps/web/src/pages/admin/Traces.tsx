import { Fragment, useState } from "react";
import { useTranslation } from "react-i18next";
import { fmtDate } from "../../i18n";
import { useQuery } from "@tanstack/react-query";
import { api, qs } from "../../api";
import { Badge, Button, Empty, ErrorText, Field, PageHeader, Select, Skeleton, cx } from "../../components/ui";
import { Icon } from "../../components/icons";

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

  const rating = (r: number | null) =>
    r === 1 ? (
      <span className="inline-flex items-center gap-1 text-done"><Icon name="thumbUp" size={16} />{t("traces.helpful")}</span>
    ) : r === -1 ? (
      <span className="inline-flex items-center gap-1 text-late"><Icon name="thumbDown" size={16} />{t("traces.notHelpful")}</span>
    ) : null;

  return (
    <>
      <PageHeader title={t("nav.traces")} subtitle={t("traces.subtitle")} />
      <form role="search" aria-label={t("traces.filters")} className="mb-6 grid gap-4 sm:grid-cols-3 lg:max-w-3xl" onSubmit={(e) => e.preventDefault()}>
        <Field label={t("traces.feature")}>
          <Select value={filter.feature} onChange={set("feature")}>
            <option value="">{t("traces.allFeatures")}</option>
            <option value="ask">{t("nav.ask")}</option>
            <option value="generate_questions">{t("traces.copilotQuestions")}</option>
            <option value="coach">{t("nav.coach")}</option>
          </Select>
        </Field>
        <Field label={t("traces.status")}>
          <Select value={filter.status} onChange={set("status")}>
            <option value="">{t("traces.anyStatus")}</option>
            <option value="ok">OK</option>
            <option value="error">{t("traces.errors")}</option>
          </Select>
        </Field>
        <Field label={t("traces.feedback")}>
          <Select value={filter.rating} onChange={set("rating")}>
            <option value="">{t("traces.anyFeedback")}</option>
            <option value="up">{t("traces.helpful")}</option>
            <option value="down">{t("traces.notHelpful")}</option>
          </Select>
        </Field>
      </form>
      {list.isLoading ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : list.isError ? (
        <div className="space-y-3">
          <ErrorText error={list.error ?? t("traces.error")} />
          <Button variant="secondary" onClick={() => list.refetch()}>{t("common.retry")}</Button>
        </div>
      ) : !list.data?.length ? (
        <Empty>{t("traces.empty")}</Empty>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-seam bg-surface" tabIndex={0} role="region" aria-label={t("nav.traces")}>
          <table className="w-full min-w-[52rem] text-sm">
            <thead className="border-b border-seam text-left text-ink-muted">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">{t("traces.input")}</th>
                <th scope="col" className="px-3 py-3 font-semibold">{t("traces.when")}</th>
                <th scope="col" className="px-3 py-3 font-semibold">{t("traces.feature")}</th>
                <th scope="col" className="px-3 py-3 font-semibold">{t("traces.engine")}</th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">{t("traces.tokens")}</th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">{t("traces.latency")}</th>
                <th scope="col" className="px-3 py-3 font-semibold">{t("traces.status")}</th>
                <th scope="col" className="px-4 py-3 font-semibold">{t("traces.rating")}</th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((tr) => {
                const isOpen = open === tr.id;
                const panel = `trace-${tr.id}`;
                return (
                  <Fragment key={tr.id}>
                    <tr className={cx("border-t border-seam first:border-t-0", isOpen && "bg-sunk")}>
                      <th scope="row" className="max-w-xs px-2 py-1.5 text-left font-normal">
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          aria-controls={panel}
                          onClick={() => setOpen(isOpen ? null : tr.id)}
                          className="flex min-h-11 w-full items-center gap-2 rounded-md px-2 text-left hover:bg-sunk"
                        >
                          <Icon name="chevronRight" size={16} className={cx("shrink-0 text-ink-muted transition-transform duration-150", isOpen && "rotate-90")} />
                          <span className="truncate" title={tr.input}>{tr.input}</span>
                        </button>
                      </th>
                      <td className="px-3 py-2 whitespace-nowrap text-ink-muted">{fmtDate(tr.createdAt)}</td>
                      <td className="px-3 py-2">{tr.feature}</td>
                      <td className="px-3 py-2">
                        <Badge tone={tr.mode === "cache" ? "green" : tr.mode === "offline" ? "amber" : "slate"}>{tr.mode}</Badge>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{tr.inputTokens + tr.outputTokens}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{(tr.latencyMs / 1000).toFixed(1)}s</td>
                      <td className="px-3 py-2">{tr.status === "ok" ? <span className="text-ink-muted">ok</span> : <Badge tone="rose">{tr.status}</Badge>}</td>
                      <td className="px-4 py-2 whitespace-nowrap">{rating(tr.rating)}</td>
                    </tr>
                    {isOpen && (
                      <tr id={panel} className="bg-sunk">
                        <td colSpan={8} className="px-4 pt-1 pb-4">
                          <section aria-label={t("traces.details")} className="space-y-3 rounded-lg border border-seam bg-surface p-4">
                            <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-[auto_1fr]">
                              <dt className="font-semibold">{t("traces.by")}</dt>
                              <dd>{tr.user ? `${tr.user.name} (${t(`roles.${tr.user.role as "ADMIN" | "TEACHER" | "STUDENT" | "PARENT"}`)})` : t("traces.unknown")}</dd>
                              <dt className="font-semibold">{t("traces.prompt")}</dt>
                              <dd>{tr.promptVersion || "–"}</dd>
                              <dt className="font-semibold">{t("traces.trace")}</dt>
                              <dd><code className="text-xs break-all">{tr.id}</code></dd>
                              <dt className="font-semibold">{t("traces.inputLabel")}</dt>
                              <dd className="max-w-[75ch]">{tr.input}</dd>
                              <dt className="font-semibold">{t("traces.outputLabel")}</dt>
                              <dd className="max-w-[75ch] whitespace-pre-wrap">{tr.output || "–"}</dd>
                              {tr.feedbackComment && (
                                <>
                                  <dt className="font-semibold">{t("traces.comment")}</dt>
                                  <dd className="max-w-[75ch]">{tr.feedbackComment}</dd>
                                </>
                              )}
                            </dl>
                            <div>
                              <p className="mb-1 font-semibold">{t("traces.llmCalls")}</p>
                              {detail.isLoading ? (
                                <Skeleton className="h-6 w-64" />
                              ) : !detail.data?.generations.length ? (
                                <p className="text-ink-muted">{t("traces.noCalls")}</p>
                              ) : (
                                <ul className="space-y-1">
                                  {detail.data.generations.map((g) => (
                                    <li key={g.id} className="flex flex-wrap gap-x-4 text-ink-muted">
                                      <span className="text-ink">{g.feature}</span>
                                      <span>{g.model}</span>
                                      <span className="tabular-nums">{g.inputTokens} in / {g.outputTokens} out</span>
                                      <span className="tabular-nums">{(g.latencyMs / 1000).toFixed(1)}s</span>
                                      <span className="tabular-nums">${g.costUsd.toFixed(5)}</span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          </section>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

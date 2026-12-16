import { useMutation, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../../api";
import { useMe } from "../../auth";
import { Badge, Button, ErrorText, Notice, PageHeader, Skeleton } from "../../components/ui";

interface Stats {
  classes: number;
  subjects: number;
  teachers: number;
  students: number;
  documents: number;
  questions: number;
}
interface Usage {
  mode: "claude" | "gemini" | "offline";
  last30Days: { calls: number; inputTokens: number; outputTokens: number; costUsd: number };
  byFeature: { feature: string; calls: number; inputTokens: number | null; outputTokens: number | null; costUsd: number | null }[];
  byModel: { model: string; calls: number }[];
  budget: { tokensToday: number; dailyLimit: number };
  cache: { hits: number; llmAnswers: number; hitRate: number; tokensSaved: number };
  feedback: { up: number; down: number };
}

/**
 * Admin dashboard (UI redesign, Operate). The school's counts as one row of figures, then AI usage
 * and the background jobs. Figures are plain numbers with words, not a wall of tiles.
 */
export function AdminDashboard() {
  const { t } = useTranslation();
  const { data: me } = useMe();
  const stats = useQuery({ queryKey: ["stats"], queryFn: () => api.get<Stats>("/stats") });
  const usage = useQuery({ queryKey: ["ai-usage"], queryFn: () => api.get<Usage>("/ai/usage") });
  // Phase 2.5: run the hourly reminder or Sunday summary job now (deduplicated, so safe to repeat).
  const runJob = useMutation({
    mutationFn: (name: "due-reminders" | "weekly-summaries") => api.post<Record<string, number>>(`/jobs/${name}`),
  });
  const u = usage.data;

  return (
    <>
      <PageHeader title={me?.schoolName ?? t("nav.dashboard")} subtitle={t("dashboard.subtitle")} />
      <div className="space-y-8">
        <section aria-labelledby="school-counts">
          <h2 id="school-counts" className="sr-only">{t("dashboard.school")}</h2>
          {stats.isLoading ? (
            <Skeleton className="h-24 rounded-xl" />
          ) : stats.isError ? (
            <Retry error={stats.error} onRetry={() => stats.refetch()} />
          ) : (
            stats.data && (
              <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-seam bg-seam sm:grid-cols-3 lg:grid-cols-6">
                {Object.entries(stats.data).map(([k, v]) => (
                  <div key={k} className="flex flex-col gap-1 bg-surface px-5 py-4">
                    <dt className="text-sm text-ink-muted">{t(`dashboard.stats.${k as keyof Stats}`)}</dt>
                    <dd className="order-first font-display text-3xl font-bold tabular-nums" style={{ fontStretch: "112.5%" }}>{v}</dd>
                  </div>
                ))}
              </dl>
            )
          )}
        </section>

        <section aria-labelledby="ai-usage">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 id="ai-usage" className="text-lg font-semibold">{t("dashboard.usage")}</h2>
            {u && <Badge tone={u.mode === "offline" ? "amber" : "green"}>{t(`dashboard.mode.${u.mode}`)}</Badge>}
          </div>
          {usage.isLoading ? (
            <Skeleton className="h-56 rounded-xl" />
          ) : usage.isError ? (
            <Retry error={usage.error} onRetry={() => usage.refetch()} />
          ) : (
            u && (
              <div className="rounded-xl border border-seam bg-surface">
                <Figures
                  items={[
                    [t("dashboard.calls"), u.last30Days.calls.toLocaleString()],
                    [t("dashboard.inTokens"), u.last30Days.inputTokens.toLocaleString()],
                    [t("dashboard.outTokens"), u.last30Days.outputTokens.toLocaleString()],
                    [t("dashboard.cost"), `$${u.last30Days.costUsd.toFixed(4)}`],
                  ]}
                />
                <Figures
                  className="border-t border-seam"
                  items={[
                    [t("dashboard.budget", { limit: u.budget.dailyLimit.toLocaleString() }), `${Math.round((100 * u.budget.tokensToday) / u.budget.dailyLimit)}%`],
                    [t("dashboard.cacheRate", { hits: u.cache.hits }), `${Math.round(u.cache.hitRate * 100)}%`],
                    [t("dashboard.saved"), u.cache.tokensSaved.toLocaleString()],
                    [t("dashboard.feedback"), `${u.feedback.up} / ${u.feedback.down}`],
                  ]}
                />
                <div className="space-y-3 border-t border-seam px-5 py-4 text-sm">
                  {u.byModel.length > 0 && (
                    <p className="text-ink-muted">
                      {t("dashboard.models")} {u.byModel.map((m) => `${m.model} (${m.calls})`).join(", ")}
                    </p>
                  )}
                  {u.mode === "offline" && <p className="max-w-[75ch] text-ink-muted">{t("dashboard.offlineNote")}</p>}
                  {u.byFeature.length > 0 && (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[28rem]">
                        <caption className="mb-2 text-left font-semibold">{t("dashboard.byFeature")}</caption>
                        <thead className="border-b border-seam text-left text-ink-muted">
                          <tr>
                            <th scope="col" className="py-2 pr-3 font-semibold">{t("traces.feature")}</th>
                            <th scope="col" className="py-2 pr-3 text-right font-semibold">{t("dashboard.callsCol")}</th>
                            <th scope="col" className="py-2 pr-3 text-right font-semibold">{t("dashboard.tokensCol")}</th>
                            <th scope="col" className="py-2 text-right font-semibold">{t("dashboard.costCol")}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-seam">
                          {u.byFeature.map((f) => (
                            <tr key={f.feature}>
                              <th scope="row" className="py-2 pr-3 text-left font-normal">{f.feature}</th>
                              <td className="py-2 pr-3 text-right tabular-nums">{f.calls}</td>
                              <td className="py-2 pr-3 text-right tabular-nums">
                                {f.inputTokens ?? 0} / {f.outputTokens ?? 0}
                              </td>
                              <td className="py-2 text-right tabular-nums">${(f.costUsd ?? 0).toFixed(4)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )
          )}
        </section>

        <section aria-labelledby="jobs" className="rounded-xl border border-seam bg-surface p-5">
          <h2 id="jobs" className="mb-1 text-lg font-semibold">{t("dashboard.jobs")}</h2>
          <p className="mb-4 max-w-[75ch] text-ink-muted">{t("dashboard.jobsNote")}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" busy={runJob.isPending && runJob.variables === "due-reminders"} disabled={runJob.isPending} onClick={() => runJob.mutate("due-reminders")}>
              {t("dashboard.runReminders")}
            </Button>
            <Button variant="secondary" busy={runJob.isPending && runJob.variables === "weekly-summaries"} disabled={runJob.isPending} onClick={() => runJob.mutate("weekly-summaries")}>
              {t("dashboard.runSummaries")}
            </Button>
          </div>
          <div className="mt-3 empty:hidden">
            {runJob.data && (
              <Notice>
                {"parents" in runJob.data
                  ? t("dashboard.summariesSent", { count: runJob.data.parents })
                  : t("dashboard.remindersSent", { assignments: runJob.data.assignments, count: runJob.data.parentReminders })}
              </Notice>
            )}
            <ErrorText error={runJob.error} />
          </div>
        </section>
      </div>
    </>
  );
}

function Figures({ items, className }: { items: [string, string][]; className?: string }) {
  return (
    <dl className={["grid grid-cols-2 gap-x-6 gap-y-4 px-5 py-4 md:grid-cols-4", className].join(" ")}>
      {items.map(([label, value]) => (
        <div key={label} className="flex flex-col gap-0.5">
          <dt className="text-sm text-ink-muted">{label}</dt>
          <dd className="order-first text-xl font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Retry({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-3">
      <ErrorText error={error ?? t("dashboard.error")} />
      <Button variant="secondary" onClick={onRetry}>{t("common.retry")}</Button>
    </div>
  );
}

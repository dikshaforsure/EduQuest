import { useMutation, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../../api";
import { useMe } from "../../auth";
import { Badge, Button, Card, ErrorText, Loading, PageHeader } from "../../components/ui";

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

export function AdminDashboard() {
  const { t } = useTranslation();
  const { data: me } = useMe();
  const stats = useQuery({ queryKey: ["stats"], queryFn: () => api.get<Stats>("/stats") });
  const usage = useQuery({ queryKey: ["ai-usage"], queryFn: () => api.get<Usage>("/ai/usage") });
  // Phase 2.5: run the hourly reminder or Sunday summary job now (deduplicated, so safe to repeat).
  const runJob = useMutation({
    mutationFn: (name: "due-reminders" | "weekly-summaries") => api.post<Record<string, number>>(`/jobs/${name}`),
  });

  return (
    <>
      <PageHeader title={me?.schoolName ?? t("nav.dashboard")} subtitle={t("dashboard.subtitle")} />
      {stats.isLoading ? (
        <Loading />
      ) : (
        stats.data && (
          <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
            {Object.entries(stats.data).map(([k, v]) => (
              <Card key={k}>
                <div className="text-3xl font-bold text-slate-900">{v}</div>
                <div className="text-sm text-slate-500">{t(`dashboard.stats.${k as keyof Stats}`)}</div>
              </Card>
            ))}
          </div>
        )
      )}
      <Card
        title={t("dashboard.usage")}
        action={usage.data && <Badge tone={usage.data.mode === "offline" ? "amber" : "green"}>{t(`dashboard.mode.${usage.data.mode}`)}</Badge>}
      >
        {usage.data && (
          <>
            <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">
              <Metric label={t("dashboard.calls")} value={usage.data.last30Days.calls} />
              <Metric label={t("dashboard.inTokens")} value={usage.data.last30Days.inputTokens.toLocaleString()} />
              <Metric label={t("dashboard.outTokens")} value={usage.data.last30Days.outputTokens.toLocaleString()} />
              <Metric label={t("dashboard.cost")} value={`$${usage.data.last30Days.costUsd.toFixed(4)}`} />
            </div>
            <div className="mb-4 grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 md:grid-cols-4">
              <Metric
                label={t("dashboard.budget", { limit: usage.data.budget.dailyLimit.toLocaleString() })}
                value={`${Math.round((100 * usage.data.budget.tokensToday) / usage.data.budget.dailyLimit)}%`}
              />
              <Metric label={t("dashboard.cacheRate", { hits: usage.data.cache.hits })} value={`${Math.round(usage.data.cache.hitRate * 100)}%`} />
              <Metric label={t("dashboard.saved")} value={usage.data.cache.tokensSaved.toLocaleString()} />
              <Metric label={t("dashboard.feedback")} value={`${usage.data.feedback.up} / ${usage.data.feedback.down}`} />
            </div>
            {usage.data.byModel.length > 0 && (
              <p className="mb-3 text-xs text-slate-500">
                {t("dashboard.models")} {usage.data.byModel.map((m) => `${m.model} (${m.calls})`).join(", ")}
              </p>
            )}
            {usage.data.mode === "offline" && (
              <p className="text-sm text-slate-500">
                {t("dashboard.offlineNote")}
              </p>
            )}
            {usage.data.byFeature.length > 0 && (
              <table className="mt-2 w-full text-sm">
                <thead className="text-left text-slate-500">
                  <tr>
                    <th className="py-1">{t("traces.feature")}</th>
                    <th>{t("dashboard.callsCol")}</th>
                    <th>{t("dashboard.tokensCol")}</th>
                    <th>{t("dashboard.costCol")}</th>
                  </tr>
                </thead>
                <tbody>
                  {usage.data.byFeature.map((f) => (
                    <tr key={f.feature} className="border-t border-slate-100">
                      <td className="py-1">{f.feature}</td>
                      <td>{f.calls}</td>
                      <td>
                        {f.inputTokens ?? 0} / {f.outputTokens ?? 0}
                      </td>
                      <td>${(f.costUsd ?? 0).toFixed(4)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        )}
      </Card>
      <Card title={t("dashboard.jobs")} className="mt-6">
        <p className="mb-3 text-sm text-slate-500">{t("dashboard.jobsNote")}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" disabled={runJob.isPending} onClick={() => runJob.mutate("due-reminders")}>
            {t("dashboard.runReminders")}
          </Button>
          <Button variant="secondary" disabled={runJob.isPending} onClick={() => runJob.mutate("weekly-summaries")}>
            {t("dashboard.runSummaries")}
          </Button>
          {runJob.data && (
            <span className="text-sm text-slate-600">
              {"parents" in runJob.data
                ? t("dashboard.summariesSent", { count: runJob.data.parents })
                : t("dashboard.remindersSent", { assignments: runJob.data.assignments, count: runJob.data.parentReminders })}
            </span>
          )}
        </div>
        <ErrorText error={runJob.error} />
      </Card>
    </>
  );
}

const Metric = ({ label, value }: { label: string; value: string | number }) => (
  <div>
    <div className="text-xl font-semibold">{value}</div>
    <div className="text-xs text-slate-500">{label}</div>
  </div>
);

import { useQuery } from "@tanstack/react-query";
import { api } from "../../api";
import { useMe } from "../../auth";
import { Badge, Card, Loading, PageHeader } from "../../components/ui";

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
  const { data: me } = useMe();
  const stats = useQuery({ queryKey: ["stats"], queryFn: () => api.get<Stats>("/stats") });
  const usage = useQuery({ queryKey: ["ai-usage"], queryFn: () => api.get<Usage>("/ai/usage") });

  return (
    <>
      <PageHeader title={me?.schoolName ?? "Dashboard"} subtitle="School overview" />
      {stats.isLoading ? (
        <Loading />
      ) : (
        stats.data && (
          <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
            {Object.entries(stats.data).map(([k, v]) => (
              <Card key={k}>
                <div className="text-3xl font-bold text-slate-900">{v}</div>
                <div className="text-sm capitalize text-slate-500">{k === "questions" ? "approved questions" : k}</div>
              </Card>
            ))}
          </div>
        )
      )}
      <Card
        title="AI usage (last 30 days)"
        action={usage.data && <Badge tone={usage.data.mode === "offline" ? "amber" : "green"}>{{ claude: "Claude connected", gemini: "Gemini connected", offline: "Offline mode" }[usage.data.mode]}</Badge>}
      >
        {usage.data && (
          <>
            <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">
              <Metric label="AI calls" value={usage.data.last30Days.calls} />
              <Metric label="Input tokens" value={usage.data.last30Days.inputTokens.toLocaleString()} />
              <Metric label="Output tokens" value={usage.data.last30Days.outputTokens.toLocaleString()} />
              <Metric label="Estimated cost" value={`$${usage.data.last30Days.costUsd.toFixed(4)}`} />
            </div>
            <div className="mb-4 grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 md:grid-cols-4">
              <Metric
                label={`Tokens today of ${usage.data.budget.dailyLimit.toLocaleString()} daily budget`}
                value={`${Math.round((100 * usage.data.budget.tokensToday) / usage.data.budget.dailyLimit)}%`}
              />
              <Metric label={`Answer cache hit rate (${usage.data.cache.hits} reused)`} value={`${Math.round(usage.data.cache.hitRate * 100)}%`} />
              <Metric label="Tokens saved by the cache (est.)" value={usage.data.cache.tokensSaved.toLocaleString()} />
              <Metric label="Feedback 👍 / 👎" value={`${usage.data.feedback.up} / ${usage.data.feedback.down}`} />
            </div>
            {usage.data.byModel.length > 0 && (
              <p className="mb-3 text-xs text-slate-500">
                Models used: {usage.data.byModel.map((m) => `${m.model} (${m.calls})`).join(", ")}
              </p>
            )}
            {usage.data.mode === "offline" && (
              <p className="text-sm text-slate-500">
                No AI key is set, so AI features use the built-in offline engine (extractive answers and cloze questions). Set
                ANTHROPIC_API_KEY (primary) or GEMINI_API_KEY on the server to switch on AI.
              </p>
            )}
            {usage.data.byFeature.length > 0 && (
              <table className="mt-2 w-full text-sm">
                <thead className="text-left text-slate-500">
                  <tr>
                    <th className="py-1">Feature</th>
                    <th>Calls</th>
                    <th>Tokens (in/out)</th>
                    <th>Cost</th>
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
    </>
  );
}

const Metric = ({ label, value }: { label: string; value: string | number }) => (
  <div>
    <div className="text-xl font-semibold">{value}</div>
    <div className="text-xs text-slate-500">{label}</div>
  </div>
);

import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../../api";
import type { Game } from "../../types";
import { Badge, Button, Card, ErrorText, PageHeader, Textarea } from "../../components/ui";
import { GameFrame } from "../../components/GameFrame";
import { Feedback } from "../../components/Feedback";

type Task = { kind: "game" | "quiz" | "read" | "revise"; title: string; refId?: string };
type CoachReply =
  | { outOfScope: true; reply: string; mode: string; traceId: string }
  | {
      outOfScope: false;
      plan: { summary: string; days: { day: string; focus: string; tasks: Task[] }[] };
      citations: { sourceId: number; documentTitle: string; page: number }[];
      games: Game[];
      quizzes: { quizId: string; title: string; assignmentId?: string; practice: boolean }[];
      steps: { tool: string; ok: boolean }[];
      mode: "claude" | "gemini" | "offline";
      traceId: string;
    };

const SUGGESTIONS = ["s1", "s2", "s3"] as const;
const ICON: Record<Task["kind"], string> = { game: "🎮", quiz: "📝", read: "📖", revise: "🔁" };
const TOOLS = ["get_mastery", "search_docs", "recommend_content", "make_practice_set"] as const;
const isTool = (s: string): s is (typeof TOOLS)[number] => (TOOLS as readonly string[]).includes(s);

export function StudentCoach() {
  const [message, setMessage] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const { t } = useTranslation();
  const run = useMutation({ mutationFn: (m: string) => api.post<CoachReply>("/coach", { message: m }) });
  const r = run.data;
  const send = (m: string) => {
    setMessage(m);
    setOpen(null);
    run.mutate(m);
  };

  return (
    <>
      <PageHeader title={t("nav.coach")} subtitle={t("coach.subtitle")} />
      <Card className="mb-6 max-w-3xl">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            send(message);
          }}
        >
          <Textarea rows={2} maxLength={500} placeholder={t("coach.placeholder")} value={message} onChange={(e) => setMessage(e.target.value)} required />
          <div className="flex flex-wrap items-center gap-2">
            <Button disabled={run.isPending || message.trim().length < 3}>{run.isPending ? t("coach.planning") : t("coach.makePlan")}</Button>
            {SUGGESTIONS.map((s) => (
              <button key={s} type="button" disabled={run.isPending} onClick={() => send(t(`coach.${s}`))} className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-600 hover:bg-slate-50">
                {t(`coach.${s}`)}
              </button>
            ))}
          </div>
          <ErrorText error={run.error} />
        </form>
      </Card>

      {r?.outOfScope && (
        <Card className="max-w-3xl">
          <p className="text-slate-700">{r.reply}</p>
        </Card>
      )}

      {r && !r.outOfScope && (
        <div className="max-w-3xl space-y-4">
          <Card>
            <p className="text-slate-800">{r.plan.summary}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              {r.steps.map((s, i) => (
                <Badge key={i} tone={s.ok ? "slate" : "amber"}>
                  {s.ok ? "✓" : "✗"} {isTool(s.tool) ? t(`coach.tools.${s.tool}`) : s.tool}
                </Badge>
              ))}
              <span className="ml-auto">{r.mode === "offline" ? t("coach.offline") : t("coach.plannedBy", { model: r.mode === "claude" ? "Claude" : "Gemini" })}</span>
              <Feedback traceId={r.traceId} />
            </div>
          </Card>

          {r.plan.days.map((d) => (
            <Card key={d.day} title={`${d.day} · ${d.focus}`}>
              <ul className="space-y-2">
                {d.tasks.map((task, i) => {
                  const game = task.kind === "game" ? r.games.find((g) => g.id === task.refId) : undefined;
                  const quiz = task.kind === "quiz" ? r.quizzes.find((q) => q.quizId === task.refId) : undefined;
                  const key = `${d.day}-${i}`;
                  return (
                    <li key={key} className="text-sm">
                      <div className="flex items-center gap-2">
                        <span aria-hidden>{ICON[task.kind]}</span>
                        <span className="flex-1">{task.title}</span>
                        {game && (
                          <Button variant="secondary" onClick={() => setOpen(open === key ? null : key)}>
                            {open === key ? t("common.close") : t("student.play")}
                          </Button>
                        )}
                        {quiz && (
                          <Link className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700" to={`/student/quiz/${quiz.quizId}${quiz.assignmentId ? `?assignment=${quiz.assignmentId}` : ""}`}>
                            {t("student.startQuiz")}
                          </Link>
                        )}
                      </div>
                      {game && open === key && (
                        <div className="mt-2">
                          <GameFrame game={game} />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Card>
          ))}

          {r.citations.length > 0 && (
            <Card title={t("coach.fromNotes")}>
              <div className="flex flex-wrap gap-2">
                {r.citations.map((c) => (
                  <Badge key={c.sourceId} tone="indigo">
                    📄 {t("common.cite", { title: c.documentTitle, page: c.page })}
                  </Badge>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}
    </>
  );
}

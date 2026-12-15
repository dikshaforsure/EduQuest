import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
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

const SUGGESTIONS = ["Help me prepare for my acids test", "What should I revise this week?", "I keep getting circuits wrong"];
const ICON: Record<Task["kind"], string> = { game: "🎮", quiz: "📝", read: "📖", revise: "🔁" };
const TOOL_LABEL: Record<string, string> = {
  get_mastery: "Checked your mastery",
  search_docs: "Searched your class notes",
  recommend_content: "Found games and assignments",
  make_practice_set: "Made a practice quiz",
};

export function StudentCoach() {
  const [message, setMessage] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const run = useMutation({ mutationFn: (m: string) => api.post<CoachReply>("/coach", { message: m }) });
  const r = run.data;
  const send = (m: string) => {
    setMessage(m);
    setOpen(null);
    run.mutate(m);
  };

  return (
    <>
      <PageHeader title="Study Coach" subtitle="Tell the coach what you are preparing for. It looks at your progress and your class notes, then makes a plan with games and a practice quiz." />
      <Card className="mb-6 max-w-3xl">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            send(message);
          }}
        >
          <Textarea rows={2} maxLength={500} placeholder="e.g. Help me prepare for my acids test on Friday" value={message} onChange={(e) => setMessage(e.target.value)} required />
          <div className="flex flex-wrap items-center gap-2">
            <Button disabled={run.isPending || message.trim().length < 3}>{run.isPending ? "Planning… (up to 30 s)" : "Make my plan"}</Button>
            {SUGGESTIONS.map((s) => (
              <button key={s} type="button" disabled={run.isPending} onClick={() => send(s)} className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-600 hover:bg-slate-50">
                {s}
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
                  {s.ok ? "✓" : "✗"} {TOOL_LABEL[s.tool] ?? s.tool}
                </Badge>
              ))}
              <span className="ml-auto">{r.mode === "offline" ? "Offline planner" : `Planned by ${r.mode === "claude" ? "Claude" : "Gemini"}`}</span>
              <Feedback traceId={r.traceId} />
            </div>
          </Card>

          {r.plan.days.map((d) => (
            <Card key={d.day} title={`${d.day} · ${d.focus}`}>
              <ul className="space-y-2">
                {d.tasks.map((t, i) => {
                  const game = t.kind === "game" ? r.games.find((g) => g.id === t.refId) : undefined;
                  const quiz = t.kind === "quiz" ? r.quizzes.find((q) => q.quizId === t.refId) : undefined;
                  const key = `${d.day}-${i}`;
                  return (
                    <li key={key} className="text-sm">
                      <div className="flex items-center gap-2">
                        <span aria-hidden>{ICON[t.kind]}</span>
                        <span className="flex-1">{t.title}</span>
                        {game && (
                          <Button variant="secondary" onClick={() => setOpen(open === key ? null : key)}>
                            {open === key ? "Close" : "Play"}
                          </Button>
                        )}
                        {quiz && (
                          <Link className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700" to={`/student/quiz/${quiz.quizId}${quiz.assignmentId ? `?assignment=${quiz.assignmentId}` : ""}`}>
                            Start quiz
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
            <Card title="From your class notes">
              <div className="flex flex-wrap gap-2">
                {r.citations.map((c) => (
                  <Badge key={c.sourceId} tone="indigo">
                    📄 {c.documentTitle}, p.{c.page}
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

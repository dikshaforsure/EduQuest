import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../../api";
import type { Game } from "../../types";
import { Button, ButtonLink, ErrorText, Field, PageHeader, Skeleton, Spinner, Textarea, cx } from "../../components/ui";
import { Icon, type IconName } from "../../components/icons";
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
const ICON: Record<Task["kind"], IconName> = { game: "games", quiz: "questions", read: "page", revise: "refresh" };
const TOOLS = ["get_mastery", "search_docs", "recommend_content", "make_practice_set"] as const;
const isTool = (s: string): s is (typeof TOOLS)[number] => (TOOLS as readonly string[]).includes(s);

/**
 * Study Coach (UI redesign, Operate). Ask, see it working, then a plan day by day. The plan is a
 * sequence, so the days are numbered by their own names; tasks carry drawn icons, not emoji.
 */
export function StudentCoach() {
  const [message, setMessage] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const { t } = useTranslation();
  const run = useMutation({ mutationFn: (m: string) => api.post<CoachReply>("/coach", { message: m }) });
  const r = run.isPending ? undefined : run.data;
  const send = (m: string) => {
    setMessage(m);
    setOpen(null);
    run.mutate(m);
  };

  return (
    <>
      <PageHeader title={t("nav.coach")} subtitle={t("coach.subtitle")} />
      <form
        className="max-w-2xl space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          send(message);
        }}
      >
        <Field label={t("coach.label")}>
          <Textarea rows={3} maxLength={500} placeholder={t("coach.placeholder")} value={message} onChange={(e) => setMessage(e.target.value)} required />
        </Field>
        <Button busy={run.isPending} disabled={message.trim().length < 3}>
          {run.isPending ? t("coach.planning") : t("coach.makePlan")}
        </Button>
        <div>
          <p className="mb-2 text-sm text-ink-muted">{t("coach.try")}</p>
          <ul className="flex flex-wrap gap-2">
            {SUGGESTIONS.map((s) => (
              <li key={s}>
                <button
                  type="button"
                  disabled={run.isPending}
                  onClick={() => send(t(`coach.${s}`))}
                  className="min-h-11 rounded-full border border-seam-strong bg-surface px-4 text-left text-sm text-ink transition-colors duration-150 hover:border-action hover:text-action disabled:opacity-50"
                >
                  {t(`coach.${s}`)}
                </button>
              </li>
            ))}
          </ul>
        </div>
        <ErrorText error={run.error} />
      </form>

      <div aria-live="polite" className="mt-8 max-w-2xl">
        {run.isPending && (
          <div className="space-y-3 rounded-xl border border-seam bg-surface p-5">
            <p className="flex items-center gap-2 font-semibold">
              <Spinner className="text-action" />
              {t("coach.planning")}
            </p>
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-4 w-3/5" />
          </div>
        )}

        {r?.outOfScope && <p className="rounded-xl border border-seam bg-surface p-5 text-pretty">{r.reply}</p>}

        {r && !r.outOfScope && (
          <div className="space-y-6">
            <div className="rounded-xl border-2 border-turmeric bg-turmeric-tint p-5 sm:p-6">
              <p className="text-lg text-pretty">{r.plan.summary}</p>
              <div className="mt-4">
                <p className="mb-1.5 text-sm font-semibold">{t("coach.checked")}</p>
                <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-muted">
                  {r.steps.map((s, i) => (
                    <li key={i} className={cx("inline-flex items-center gap-1.5", !s.ok && "text-turmeric-ink")}>
                      <Icon name={s.ok ? "check" : "alert"} size={16} />
                      {isTool(s.tool) ? t(`coach.tools.${s.tool}`) : s.tool}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-turmeric/40 pt-3 text-sm text-ink-muted">
                <span>{r.mode === "offline" ? t("coach.offline") : t("coach.plannedBy", { model: r.mode === "claude" ? "Claude" : "Gemini" })}</span>
                <Feedback traceId={r.traceId} />
              </div>
            </div>

            <ol className="space-y-4">
              {r.plan.days.map((d) => (
                <li key={d.day} className="rounded-xl border border-seam bg-surface">
                  <h2 className="border-b border-seam px-5 py-3 text-base font-semibold">
                    {d.day}
                    <span className="ml-2 font-sans font-normal text-ink-muted">{d.focus}</span>
                  </h2>
                  <ul className="divide-y divide-seam">
                    {d.tasks.map((task, i) => {
                      const game = task.kind === "game" ? r.games.find((g) => g.id === task.refId) : undefined;
                      const quiz = task.kind === "quiz" ? r.quizzes.find((q) => q.quizId === task.refId) : undefined;
                      const key = `${d.day}-${i}`;
                      return (
                        <li key={key} className="px-5 py-3">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                            <Icon name={ICON[task.kind]} size={20} className="shrink-0 text-ink-muted" />
                            <span className="min-w-0 flex-1">{task.title}</span>
                            {game && (
                              <Button variant="secondary" onClick={() => setOpen(open === key ? null : key)} aria-expanded={open === key}>
                                {open === key ? t("common.close") : t("student.play")}
                              </Button>
                            )}
                            {quiz && (
                              <ButtonLink variant="secondary" to={`/student/quiz/${quiz.quizId}${quiz.assignmentId ? `?assignment=${quiz.assignmentId}` : ""}`}>
                                {t("student.startQuiz")}
                              </ButtonLink>
                            )}
                          </div>
                          {game && open === key && (
                            <div className="mt-3">
                              <GameFrame game={game} />
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </li>
              ))}
            </ol>

            {r.citations.length > 0 && (
              <section aria-labelledby="coach-notes">
                <h2 id="coach-notes" className="mb-2 text-base font-semibold">{t("coach.fromNotes")}</h2>
                <ul className="space-y-1">
                  {r.citations.map((c) => (
                    <li key={c.sourceId} className="flex items-center gap-2 text-sm">
                      <Icon name="page" size={16} className="shrink-0 text-ink-muted" />
                      {t("common.cite", { title: c.documentTitle, page: c.page })}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </div>
    </>
  );
}

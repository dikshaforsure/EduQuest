import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../../api";
import { fmtDate } from "../../i18n";
import type { Game } from "../../types";
import { Button, ButtonLink, Empty, ErrorText, PageHeader, Skeleton, cx } from "../../components/ui";
import { Icon } from "../../components/icons";
import { GameFrame } from "../../components/GameFrame";

interface StudentAssignment {
  id: string;
  title: string;
  type: "GAME" | "QUIZ";
  quizId: string | null;
  dueAt: string | null;
  completed: boolean;
  game: Game | null;
  lastAttempt: { id: string; score: number; total: number } | null;
}

/** Earliest due date first; work with no due date after everything that has one. */
const byDue = (a: StudentAssignment, b: StudentAssignment) =>
  (a.dueAt ? Date.parse(a.dueAt) : Infinity) - (b.dueAt ? Date.parse(b.dueAt) : Infinity);

/**
 * Student Home (UI redesign, Operate). One thing leads: the next piece of work, in the turmeric
 * panel with the page's only primary button. The rest of the to-do list and the finished work
 * follow as plain lists.
 */
export function StudentHome() {
  const qc = useQueryClient();
  const { t } = useTranslation();
  const list = useQuery({ queryKey: ["assignments"], queryFn: () => api.get<StudentAssignment[]>("/assignments") });
  const [playing, setPlaying] = useState<string | null>(null);
  const done = useMutation({
    mutationFn: (id: string) => api.post(`/assignments/${id}/complete`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["assignments"] }),
  });
  const all = list.data ?? [];
  const pending = all.filter((a) => !a.completed).sort(byDue);
  const finished = all.filter((a) => a.completed);
  const [next, ...rest] = pending;

  const item = (a: StudentAssignment, featured = false) => (
    <Assignment
      key={a.id}
      a={a}
      featured={featured}
      playing={playing === a.id}
      onPlay={() => setPlaying(playing === a.id ? null : a.id)}
      onFinished={() => done.mutate(a.id)}
      finishing={done.isPending && done.variables === a.id}
    />
  );

  return (
    <>
      <PageHeader
        title={t("nav.myAssignments")}
        subtitle={t("student.homeSubtitle")}
        action={all.length > 0 ? <DoneDots done={finished.length} total={all.length} /> : undefined}
      />
      {list.isLoading ? (
        <div className="space-y-6">
          <span role="status" className="sr-only">{t("common.loading")}</span>
          <Skeleton className="h-36 rounded-xl" />
          <Skeleton className="h-40 rounded-xl" />
        </div>
      ) : list.isError ? (
        <div className="space-y-3">
          <ErrorText error={list.error} />
          <Button variant="secondary" onClick={() => list.refetch()}>
            <Icon name="refresh" size={18} />
            {t("common.retry")}
          </Button>
        </div>
      ) : !all.length ? (
        <Empty>{t("student.noAssignments")}</Empty>
      ) : (
        <div className="space-y-8">
          {next ? (
            <section aria-labelledby="next-up">
              <h2 id="next-up" className="mb-3 text-base font-semibold">{t("student.nextUp")}</h2>
              {item(next, true)}
            </section>
          ) : (
            <Empty action={<ButtonLink to="/student/progress" variant="secondary">{t("nav.myProgress")}</ButtonLink>}>
              {t("student.caughtUp")}
            </Empty>
          )}
          {rest.length > 0 && (
            <section aria-labelledby="to-do">
              <h2 id="to-do" className="mb-3 text-base font-semibold">{t("student.toDo", { count: rest.length })}</h2>
              <ul className="divide-y divide-seam rounded-xl border border-seam bg-surface">{rest.map((a) => item(a))}</ul>
            </section>
          )}
          {finished.length > 0 && (
            <section aria-labelledby="done">
              <h2 id="done" className="mb-3 text-base font-semibold">{t("student.completedCount", { count: finished.length })}</h2>
              <ul className="divide-y divide-seam rounded-xl border border-seam bg-surface">{finished.map((a) => item(a))}</ul>
            </section>
          )}
        </div>
      )}
    </>
  );
}

function Assignment({
  a,
  featured,
  playing,
  onPlay,
  onFinished,
  finishing,
}: {
  a: StudentAssignment;
  featured: boolean;
  playing: boolean;
  onPlay: () => void;
  onFinished: () => void;
  finishing: boolean;
}) {
  const { t } = useTranslation();
  const gameId = useId();
  const overdue = !a.completed && a.dueAt && Date.parse(a.dueAt) < Date.now();
  // The featured item carries the page's one primary button; everything else is secondary.
  const variant = featured ? "primary" : "secondary";

  const body = (
    <div className={cx("flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5", !featured && "px-4 py-4 sm:px-5")}>
      <div className="min-w-0 flex-1">
        <p className={cx("text-pretty", featured ? "font-display text-xl leading-snug font-bold" : "font-semibold")}>{a.title}</p>
        <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <Icon name={a.type === "GAME" ? "games" : "questions"} size={16} />
            {a.type === "GAME" ? t("student.game") : t("student.quiz")}
          </span>
          {overdue ? (
            <span className="font-semibold text-late">{t("student.overdue", { date: fmtDate(a.dueAt!, false) })}</span>
          ) : (
            !a.completed && <span>{a.dueAt ? t("student.due", { date: fmtDate(a.dueAt, false) }) : t("student.noDue")}</span>
          )}
          {a.lastAttempt && <span>{t("student.lastScore", { score: a.lastAttempt.score, total: a.lastAttempt.total })}</span>}
        </p>
      </div>
      <div className="flex flex-wrap gap-2 sm:shrink-0 sm:flex-nowrap">
        {a.type === "GAME" && a.game && (
          <Button
            variant={a.completed ? "secondary" : variant}
            onClick={onPlay}
            aria-expanded={playing}
            aria-controls={gameId}
            className={cx(featured && "max-sm:w-full")}
          >
            {playing ? t("common.close") : t("student.play")}
          </Button>
        )}
        {a.type === "QUIZ" && a.quizId && (
          <>
            {a.lastAttempt && (
              <ButtonLink to={`/student/results/${a.lastAttempt.id}`} variant="secondary">
                {t("student.review")}
              </ButtonLink>
            )}
            <ButtonLink
              to={`/student/quiz/${a.quizId}?assignment=${a.id}`}
              variant={a.completed ? "secondary" : variant}
              className={cx(featured && "max-sm:w-full")}
            >
              {a.completed ? t("student.retake") : t("student.startQuiz")}
            </ButtonLink>
          </>
        )}
      </div>
    </div>
  );

  const game = playing && a.game && (
    <div id={gameId} className={cx("space-y-3", featured ? "mt-5" : "px-4 pb-4 sm:px-5")}>
      <GameFrame game={a.game} />
      {!a.completed && (
        <Button onClick={onFinished} busy={finishing}>
          <Icon name="check" size={18} />
          {t("student.finishedGame")}
        </Button>
      )}
    </div>
  );

  return featured ? (
    <div className="rounded-xl border-2 border-turmeric bg-turmeric-tint p-5 sm:p-6">
      {body}
      {game}
    </div>
  ) : (
    <li>
      {body}
      {game}
    </li>
  );
}

/**
 * One pulli dot per assignment. The finished ones come first and are joined by the kolam line;
 * the rest wait as open dots. The words beside it say the same thing for everyone.
 */
function DoneDots({ done, total }: { done: number; total: number }) {
  const { t } = useTranslation();
  const shown = Math.min(total, 12);
  const filled = Math.min(done, shown);
  const step = 18;
  const x = (i: number) => 8 + i * step;
  let line = filled > 1 ? `M${x(0)} 9` : "";
  for (let i = 1; i < filled; i++) line += `Q${x(i) - step / 2} ${i % 2 ? 0 : 18} ${x(i)} 9`;
  return (
    <p className="flex items-center gap-3 text-sm font-semibold text-ink">
      {total <= 12 && (
        <svg width={x(shown - 1) + 8} height="18" viewBox={`0 0 ${x(shown - 1) + 8} 18`} aria-hidden="true" className="shrink-0">
          {line && <path d={line} fill="none" stroke="var(--color-turmeric-deep)" strokeWidth={2} strokeLinecap="round" />}
          {Array.from({ length: shown }, (_, i) =>
            i < filled ? (
              <circle key={i} cx={x(i)} cy={9} r={4} fill="var(--color-turmeric-deep)" />
            ) : (
              <circle key={i} cx={x(i)} cy={9} r={3.25} fill="none" stroke="var(--color-seam-strong)" strokeWidth={1.5} />
            ),
          )}
        </svg>
      )}
      {t("student.doneOf", { done, total })}
    </p>
  );
}

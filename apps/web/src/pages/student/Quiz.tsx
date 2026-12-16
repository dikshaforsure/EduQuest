import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../../api";
import { Button, ButtonLink, ErrorText, Skeleton, cx } from "../../components/ui";
import { Icon } from "../../components/icons";

interface TakeQuiz {
  id: string;
  title: string;
  questions: { id: string; chapter: string; prompt: string; options: string[] }[];
}

/** Answers survive a reload or a dropped connection until the quiz is submitted. */
function useSavedState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = sessionStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* private mode: keep it in memory only */
    }
  }, [key, value]);
  return [value, setValue] as const;
}

/**
 * Taking a quiz (UI redesign, Operate). One question at a time: a native radio group with the
 * question as its legend, so arrow keys and screen readers work without extra code.
 */
export function StudentQuiz() {
  const { quizId } = useParams();
  const [params] = useSearchParams();
  const assignmentId = params.get("assignment") ?? undefined;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { t } = useTranslation();
  const quiz = useQuery({ queryKey: ["take", quizId], queryFn: () => api.get<TakeQuiz>(`/quizzes/${quizId}`) });
  const store = `eq.quiz.${quizId}.${assignmentId ?? ""}`;
  const [i, setI] = useSavedState(`${store}.at`, 0);
  const [answers, setAnswers] = useSavedState<Record<string, number>>(`${store}.answers`, {});
  const legend = useRef<HTMLLegendElement>(null);
  const moved = useRef(false);

  const submit = useMutation({
    mutationFn: () =>
      api.post<{ attemptId: string }>(`/quizzes/${quizId}/attempts`, {
        assignmentId,
        answers: Object.entries(answers).map(([questionId, selectedIndex]) => ({ questionId, selectedIndex })),
      }),
    onSuccess: (r) => {
      sessionStorage.removeItem(`${store}.at`);
      sessionStorage.removeItem(`${store}.answers`);
      qc.invalidateQueries({ queryKey: ["assignments"] });
      qc.invalidateQueries({ queryKey: ["mastery"] });
      navigate(`/student/results/${r.attemptId}`);
    },
  });

  // After Back or Next, take focus to the new question so it is read out.
  useEffect(() => {
    if (moved.current) legend.current?.focus();
  }, [i]);
  const go = (to: number) => {
    moved.current = true;
    setI(to);
  };

  if (quiz.isLoading)
    return (
      <div className="max-w-2xl space-y-4">
        <span role="status" className="sr-only">{t("common.loading")}</span>
        <Skeleton className="h-9 w-2/3" />
        <Skeleton className="h-80 rounded-xl" />
      </div>
    );
  if (quiz.error || !quiz.data)
    return (
      <div className="max-w-2xl space-y-4">
        <ErrorText error={quiz.error ?? t("quiz.notFound")} />
        <ButtonLink to="/student" variant="secondary">
          <Icon name="arrowLeft" size={18} />
          {t("quiz.backToList")}
        </ButtonLink>
      </div>
    );
  const qs = quiz.data.questions;
  const at = Math.min(i, qs.length - 1);
  const q = qs[at];
  const answered = qs.filter((x) => answers[x.id] !== undefined).length;
  const last = at === qs.length - 1;

  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-bold text-pretty sm:text-3xl" style={{ fontStretch: "112.5%" }}>
        {quiz.data.title}
      </h1>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm">
        <p className="font-semibold">{t("quiz.position", { n: at + 1, total: qs.length })}</p>
        <p className="text-ink-muted">{t("quiz.answeredOf", { answered, total: qs.length })}</p>
      </div>
      {/* One segment per question: filled once answered, outlined where you are. The text above says the same. */}
      <ol className="mt-2 flex gap-1" aria-hidden="true">
        {qs.map((x, n) => (
          <li
            key={x.id}
            className={cx(
              "h-2 flex-1 rounded-sm",
              answers[x.id] !== undefined ? "bg-turmeric-deep" : "bg-sunk",
              n === at && "outline-2 outline-offset-1 outline-ink",
            )}
          />
        ))}
      </ol>

      <form
        className="mt-6 rounded-xl border border-seam bg-surface p-5 sm:p-7"
        onSubmit={(e) => {
          e.preventDefault();
          if (!last) go(at + 1);
          else if (answered === qs.length) submit.mutate();
        }}
      >
        <fieldset key={q.id}>
          <legend ref={legend} tabIndex={-1} className="mb-5 block w-full text-pretty">
            <span className="mb-2 block text-sm text-ink-muted">{q.chapter}</span>
            <span className="block text-xl leading-snug font-semibold">{q.prompt}</span>
          </legend>
          <div className="space-y-2.5">
            {q.options.map((o, j) => {
              const selected = answers[q.id] === j;
              return (
                <label
                  key={j}
                  className={cx(
                    "flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border-2 px-4 py-3 text-base transition-colors duration-150",
                    selected ? "border-action bg-action-tint" : "border-seam hover:border-seam-strong hover:bg-ground",
                  )}
                >
                  <input
                    type="radio"
                    name={`q-${q.id}`}
                    checked={selected}
                    onChange={() => setAnswers({ ...answers, [q.id]: j })}
                    className="size-5 shrink-0 accent-action"
                  />
                  <span className="font-bold text-ink-muted" aria-hidden="true">
                    {String.fromCharCode(65 + j)}
                  </span>
                  <span className={cx(selected && "font-semibold")}>{o}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="mt-7 flex flex-wrap items-center gap-3">
          <Button type="button" variant="secondary" disabled={at === 0} onClick={() => go(at - 1)}>
            <Icon name="arrowLeft" size={18} />
            {t("common.back")}
          </Button>
          {!last ? (
            <Button type="submit">{t("common.next")}</Button>
          ) : (
            <Button type="submit" disabled={answered < qs.length} busy={submit.isPending}>
              {submit.isPending ? t("quiz.submitting") : answered < qs.length ? t("quiz.answerAll", { total: qs.length }) : t("quiz.submit")}
            </Button>
          )}
        </div>
        <div className="mt-4 empty:hidden">
          <ErrorText error={submit.error} />
        </div>
      </form>
      <p className="mt-3 text-sm text-ink-muted">{t("quiz.saved")}</p>
    </div>
  );
}

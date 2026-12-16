import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../../api";
import { ButtonLink, ErrorText, Skeleton, cx } from "../../components/ui";
import { Icon } from "../../components/icons";

interface Result {
  quizTitle: string;
  score: number;
  total: number;
  answers: { questionId: string; chapter: string; prompt: string; options: string[]; correctIndex: number; selectedIndex: number | null; isCorrect: boolean; explanation: string }[];
}

/**
 * A quiz result (UI redesign, Operate). The score in words and in pulli dots, the next step, then
 * every question with its status written out: colour is never the only cue.
 */
export function StudentResult() {
  const { attemptId } = useParams();
  const { t } = useTranslation();
  const r = useQuery({ queryKey: ["attempt", attemptId], queryFn: () => api.get<Result>(`/quizzes/attempts/${attemptId}`) });
  if (r.isLoading)
    return (
      <div className="max-w-2xl space-y-4">
        <span role="status" className="sr-only">{t("common.loading")}</span>
        <Skeleton className="h-9 w-2/3" />
        <Skeleton className="h-44 rounded-xl" />
      </div>
    );
  if (!r.data)
    return (
      <div className="max-w-2xl space-y-4">
        <ErrorText error={r.error} />
        <ButtonLink to="/student" variant="secondary">{t("result.backToList")}</ButtonLink>
      </div>
    );
  const { score, total, answers } = r.data;
  const pct = Math.round((score / total) * 100);
  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-bold text-pretty sm:text-3xl" style={{ fontStretch: "112.5%" }}>
        {r.data.quizTitle}
      </h1>
      <p className="mt-1 text-sm text-ink-muted">{t("result.subtitle")}</p>

      <section className="mt-6 rounded-xl border-2 border-turmeric bg-turmeric-tint p-5 sm:p-6">
        <p className="font-display text-3xl font-bold sm:text-4xl" style={{ fontStretch: "112.5%" }}>
          {t("result.scoreOf", { score, total })}
        </p>
        <ol className="mt-3 flex flex-wrap gap-2" aria-hidden="true">
          {answers.map((a) => (
            <li
              key={a.questionId}
              className={cx("size-3.5 rounded-full", a.isCorrect ? "bg-done-fill" : "border-2 border-late bg-transparent")}
            />
          ))}
        </ol>
        <p className="mt-3 text-pretty">{pct >= 80 ? t("result.excellent") : pct >= 50 ? t("result.good") : t("result.keepGoing")}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <ButtonLink to="/student/progress" className="max-sm:w-full">{t("result.seeProgress")}</ButtonLink>
          <ButtonLink to="/student" variant="secondary" className="max-sm:w-full">{t("result.backToList")}</ButtonLink>
        </div>
      </section>

      <ol className="mt-8 space-y-4">
        {answers.map((a, n) => {
          const status = a.isCorrect ? "correct" : a.selectedIndex === null ? "skipped" : "wrong";
          return (
            <li key={a.questionId} className="rounded-xl border border-seam bg-surface p-5">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <p className="text-sm text-ink-muted">
                  {t("result.q", { n: n + 1 })}, {a.chapter}
                </p>
                <p className={cx("inline-flex items-center gap-1.5 text-sm font-semibold", status === "correct" ? "text-done" : "text-late")}>
                  <Icon name={status === "correct" ? "check" : status === "wrong" ? "cross" : "minus"} size={18} />
                  {t(`result.${status}`)}
                </p>
              </div>
              <h2 className="text-lg leading-snug font-semibold text-pretty" style={{ fontFamily: "var(--font-sans)" }}>
                {a.prompt}
              </h2>
              <ul className="mt-3 space-y-1.5">
                {a.options.map((o, j) => {
                  const right = j === a.correctIndex;
                  const picked = j === a.selectedIndex;
                  return (
                    <li
                      key={j}
                      className={cx(
                        "flex flex-wrap items-baseline gap-x-2 rounded-md px-3 py-2",
                        right ? "bg-done-tint" : picked ? "bg-late-tint" : "",
                      )}
                    >
                      <span className="font-bold text-ink-muted">{String.fromCharCode(65 + j)}</span>
                      <span className={cx("flex-1", (right || picked) && "font-semibold")}>{o}</span>
                      {right && (
                        <span className="inline-flex items-center gap-1 text-sm font-semibold text-done">
                          <Icon name="check" size={16} />
                          {t("result.correctAnswer")}
                        </span>
                      )}
                      {picked && !right && <span className="text-sm font-semibold text-late">{t("result.yourPick")}</span>}
                    </li>
                  );
                })}
              </ul>
              {a.explanation && (
                <p className="mt-3 flex gap-2 rounded-md bg-sunk px-3 py-2.5 text-ink">
                  <Icon name="info" size={18} className="mt-0.5 shrink-0 text-ink-muted" />
                  <span>{a.explanation}</span>
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../../api";
import type { Game } from "../../types";
import { Button, ButtonLink, Empty, ErrorText, MasteryBar, PageHeader, Skeleton } from "../../components/ui";
import { Icon } from "../../components/icons";
import { GameFrame } from "../../components/GameFrame";

interface MyMastery {
  engine: "ml" | "local";
  subjects: { id: string; name: string; chapters: { chapter: string; pKnown: number; attempts: number; pNextCorrect: number; mastered: boolean }[] }[];
  recommendation: { subjectName: string; chapter: string; pKnown: number; game: Game | null } | null;
}

/**
 * My Progress (UI redesign, Operate). What to practise next leads, in the same turmeric panel as
 * Home's "Next up"; the suggested game loads only when asked for, to save mobile data. Then every
 * chapter's mastery, subject by subject.
 */
export function StudentProgress() {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ["mastery"], queryFn: () => api.get<MyMastery>("/mastery/me") });
  const [playing, setPlaying] = useState(false);
  const data = q.data;
  const subjects = data?.subjects.filter((s) => s.chapters.length) ?? [];

  return (
    <>
      <PageHeader title={t("nav.myProgress")} subtitle={t("progress.subtitle")} />
      {q.isLoading ? (
        <div className="space-y-6">
          <span role="status" className="sr-only">{t("common.loading")}</span>
          <Skeleton className="h-32 rounded-xl" />
          <Skeleton className="h-56 rounded-xl" />
        </div>
      ) : q.isError ? (
        <div className="space-y-3">
          <ErrorText error={t("progress.error")} />
          <Button variant="secondary" onClick={() => q.refetch()}>
            <Icon name="refresh" size={18} />
            {t("common.retry")}
          </Button>
        </div>
      ) : !subjects.length ? (
        <Empty action={<ButtonLink to="/student" variant="secondary">{t("nav.myAssignments")}</ButtonLink>}>{t("progress.empty")}</Empty>
      ) : (
        <div className="space-y-8">
          {data?.recommendation && (
            <section aria-labelledby="practise-next">
              <h2 id="practise-next" className="mb-3 text-base font-semibold">{t("progress.practiseNext")}</h2>
              <div className="rounded-xl border-2 border-turmeric bg-turmeric-tint p-5 sm:p-6">
                <p className="font-display text-xl leading-snug font-bold">{data.recommendation.chapter}</p>
                <p className="mt-2 max-w-[65ch] text-pretty text-ink">
                  {t("progress.reason", { chapter: data.recommendation.chapter, pct: Math.round(data.recommendation.pKnown * 100) })}
                </p>
                {data.recommendation.game ? (
                  <div className="mt-4">
                    <p className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold">
                      <Icon name="games" size={18} />
                      {t("progress.suggestedGame", { title: data.recommendation.game.title })}
                    </p>
                    <div>
                      <Button onClick={() => setPlaying(!playing)} aria-expanded={playing} className="max-sm:w-full">
                        {playing ? t("common.close") : t("progress.playSuggested")}
                      </Button>
                    </div>
                    {playing && (
                      <div className="mt-4 max-w-2xl">
                        <GameFrame game={data.recommendation.game} />
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-ink-muted">{t("progress.noGame")}</p>
                )}
              </div>
            </section>
          )}

          <div className="grid gap-8 lg:grid-cols-2 lg:gap-6">
            {subjects.map((s) => (
              <section key={s.id} aria-labelledby={`subject-${s.id}`}>
                <h2 id={`subject-${s.id}`} className="mb-3 text-base font-semibold">{s.name}</h2>
                <ul className="divide-y divide-seam rounded-xl border border-seam bg-surface">
                  {s.chapters.map((c) => (
                    <li key={c.chapter} className="px-4 py-4 sm:px-5">
                      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                        <span className="font-semibold">{c.chapter}</span>
                        {c.mastered ? (
                          <span className="inline-flex items-center gap-1 text-sm font-semibold text-done">
                            <Icon name="check" size={16} />
                            {t("progress.mastered")}
                          </span>
                        ) : (
                          <span className="text-sm text-ink-muted">{t("progress.answers", { count: c.attempts })}</span>
                        )}
                      </div>
                      <MasteryBar value={c.pKnown} />
                      <p className="mt-1.5 text-sm text-ink-muted">{t("progress.nextCorrect", { pct: Math.round(c.pNextCorrect * 100) })}</p>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <p className="text-sm text-ink-muted">{data!.engine === "ml" ? t("progress.byMl") : t("progress.byLocal")}</p>
        </div>
      )}
    </>
  );
}

import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../../api";
import type { Game } from "../../types";
import { Badge, Card, Empty, Loading, MasteryBar, PageHeader } from "../../components/ui";
import { GameFrame } from "../../components/GameFrame";

interface MyMastery {
  engine: "ml" | "local";
  subjects: { id: string; name: string; chapters: { chapter: string; pKnown: number; attempts: number; pNextCorrect: number; mastered: boolean }[] }[];
  recommendation: { subjectName: string; chapter: string; pKnown: number; game: Game | null } | null;
}

export function StudentProgress() {
  const { t } = useTranslation();
  const { data, isLoading } = useQuery({ queryKey: ["mastery"], queryFn: () => api.get<MyMastery>("/mastery/me") });
  if (isLoading) return <Loading />;
  const any = data?.subjects.some((s) => s.chapters.length);
  return (
    <>
      <PageHeader title={t("nav.myProgress")} subtitle={t("progress.subtitle")} />
      {data?.recommendation && (
        <Card title={t("progress.practiseNext")} className="mb-6 border-indigo-200">
          <p className="mb-3 text-sm text-slate-700">
            {t("progress.reason", { chapter: data.recommendation.chapter, pct: Math.round(data.recommendation.pKnown * 100) })}
          </p>
          {data.recommendation.game ? (
            <>
              <p className="mb-2 text-sm font-medium">{t("progress.suggestedGame", { title: data.recommendation.game.title })}</p>
              <div className="max-w-2xl">
                <GameFrame game={data.recommendation.game} />
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-500">{t("progress.noGame")}</p>
          )}
        </Card>
      )}
      {!any ? (
        <Empty>{t("progress.empty")}</Empty>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {data!.subjects
            .filter((s) => s.chapters.length)
            .map((s) => (
              <Card key={s.id} title={s.name}>
                <div className="space-y-4">
                  {s.chapters.map((c) => (
                    <div key={c.chapter}>
                      <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                        <span className="font-medium">{c.chapter}</span>
                        {c.mastered ? <Badge tone="green">{t("progress.mastered")}</Badge> : <span className="text-xs text-slate-500">{t("progress.answers", { count: c.attempts })}</span>}
                      </div>
                      <MasteryBar value={c.pKnown} />
                      <p className="mt-1 text-xs text-slate-500">{t("progress.nextCorrect", { pct: Math.round(c.pNextCorrect * 100) })}</p>
                    </div>
                  ))}
                </div>
              </Card>
            ))}
        </div>
      )}
      {any && <p className="mt-4 text-xs text-slate-400">{data!.engine === "ml" ? t("progress.byMl") : t("progress.byLocal")}</p>}
    </>
  );
}

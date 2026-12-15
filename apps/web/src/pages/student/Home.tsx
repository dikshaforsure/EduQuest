import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../../api";
import { fmtDate } from "../../i18n";
import type { Game } from "../../types";
import { Badge, Button, Card, Empty, Loading, PageHeader } from "../../components/ui";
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

export function StudentHome() {
  const qc = useQueryClient();
  const { t } = useTranslation();
  const list = useQuery({ queryKey: ["assignments"], queryFn: () => api.get<StudentAssignment[]>("/assignments") });
  const [playing, setPlaying] = useState<string | null>(null);
  const done = useMutation({
    mutationFn: (id: string) => api.post(`/assignments/${id}/complete`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["assignments"] }),
  });
  const pending = list.data?.filter((a) => !a.completed) ?? [];
  const finished = list.data?.filter((a) => a.completed) ?? [];

  const row = (a: StudentAssignment) => (
    <Card key={a.id}>
      <div className="flex flex-wrap items-center gap-3">
        <Badge tone={a.type === "GAME" ? "indigo" : "green"}>{a.type === "GAME" ? t("student.game") : t("student.quiz")}</Badge>
        <div className="flex-1">
          <div className="font-medium">{a.title}</div>
          <div className="text-xs text-slate-500">
            {a.dueAt ? t("student.due", { date: fmtDate(a.dueAt, false) }) : t("student.noDue")}
            {a.lastAttempt && ` · ${t("student.lastScore", { score: a.lastAttempt.score, total: a.lastAttempt.total })}`}
          </div>
        </div>
        {a.completed && <Badge tone="green">{t("student.completed")}</Badge>}
        {a.type === "GAME" && a.game && (
          <Button variant={a.completed ? "secondary" : "primary"} onClick={() => setPlaying(playing === a.id ? null : a.id)}>
            {playing === a.id ? t("common.close") : t("student.play")}
          </Button>
        )}
        {a.type === "QUIZ" && a.quizId && (
          <>
            {a.lastAttempt && (
              <Link to={`/student/results/${a.lastAttempt.id}`}>
                <Button variant="secondary">{t("student.review")}</Button>
              </Link>
            )}
            <Link to={`/student/quiz/${a.quizId}?assignment=${a.id}`}>
              <Button variant={a.completed ? "secondary" : "primary"}>{a.completed ? t("student.retake") : t("student.startQuiz")}</Button>
            </Link>
          </>
        )}
      </div>
      {playing === a.id && a.game && (
        <div className="mt-4 space-y-3">
          <GameFrame game={a.game} />
          {!a.completed && (
            <Button onClick={() => done.mutate(a.id)} disabled={done.isPending}>
              {t("student.finishedGame")}
            </Button>
          )}
        </div>
      )}
    </Card>
  );

  return (
    <>
      <PageHeader title={t("nav.myAssignments")} subtitle={t("student.homeSubtitle")} />
      {list.isLoading ? (
        <Loading />
      ) : !list.data?.length ? (
        <Empty>{t("student.noAssignments")}</Empty>
      ) : (
        <div className="space-y-6">
          <section className="space-y-3">
            <h2 className="font-semibold text-slate-700">{t("student.toDo", { count: pending.length })}</h2>
            {pending.length ? pending.map(row) : <Empty>{t("student.caughtUp")}</Empty>}
          </section>
          {finished.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-semibold text-slate-700">{t("student.completedCount", { count: finished.length })}</h2>
              {finished.map(row)}
            </section>
          )}
        </div>
      )}
    </>
  );
}

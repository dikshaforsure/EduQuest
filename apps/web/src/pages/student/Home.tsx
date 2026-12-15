import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api";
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
        <Badge tone={a.type === "GAME" ? "indigo" : "green"}>{a.type === "GAME" ? "Game" : "Quiz"}</Badge>
        <div className="flex-1">
          <div className="font-medium">{a.title}</div>
          <div className="text-xs text-slate-500">
            {a.dueAt ? `Due ${new Date(a.dueAt).toLocaleDateString()}` : "No due date"}
            {a.lastAttempt && ` · Last score ${a.lastAttempt.score}/${a.lastAttempt.total}`}
          </div>
        </div>
        {a.completed && <Badge tone="green">Completed</Badge>}
        {a.type === "GAME" && a.game && (
          <Button variant={a.completed ? "secondary" : "primary"} onClick={() => setPlaying(playing === a.id ? null : a.id)}>
            {playing === a.id ? "Close" : "Play"}
          </Button>
        )}
        {a.type === "QUIZ" && a.quizId && (
          <>
            {a.lastAttempt && (
              <Link to={`/student/results/${a.lastAttempt.id}`}>
                <Button variant="secondary">Review</Button>
              </Link>
            )}
            <Link to={`/student/quiz/${a.quizId}?assignment=${a.id}`}>
              <Button variant={a.completed ? "secondary" : "primary"}>{a.completed ? "Retake" : "Start quiz"}</Button>
            </Link>
          </>
        )}
      </div>
      {playing === a.id && a.game && (
        <div className="mt-4 space-y-3">
          <GameFrame game={a.game} />
          {!a.completed && (
            <Button onClick={() => done.mutate(a.id)} disabled={done.isPending}>
              I finished this game
            </Button>
          )}
        </div>
      )}
    </Card>
  );

  return (
    <>
      <PageHeader title="My Assignments" subtitle="Games and quizzes from your teachers." />
      {list.isLoading ? (
        <Loading />
      ) : !list.data?.length ? (
        <Empty>No assignments yet. Check back later!</Empty>
      ) : (
        <div className="space-y-6">
          <section className="space-y-3">
            <h2 className="font-semibold text-slate-700">To do ({pending.length})</h2>
            {pending.length ? pending.map(row) : <Empty>All caught up 🎉</Empty>}
          </section>
          {finished.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-semibold text-slate-700">Completed ({finished.length})</h2>
              {finished.map(row)}
            </section>
          )}
        </div>
      )}
    </>
  );
}

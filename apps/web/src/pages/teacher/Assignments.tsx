import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api";
import { Badge, Button, Card, Empty, Loading, PageHeader } from "../../components/ui";

interface Row {
  id: string;
  title: string;
  type: "GAME" | "QUIZ";
  className: string;
  dueAt: string | null;
  completed: number;
  students: number;
}
interface StudentRow {
  id: string;
  name: string;
  completedAt: string | null;
  score: string | null;
}

export function TeacherAssignments() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["assignments"], queryFn: () => api.get<Row[]>("/assignments") });
  const [open, setOpen] = useState<string | null>(null);
  const detail = useQuery({
    queryKey: ["completions", open],
    queryFn: () => api.get<StudentRow[]>(`/assignments/${open}/completions`),
    enabled: !!open,
  });
  const del = useMutation({ mutationFn: (id: string) => api.del(`/assignments/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ["assignments"] }) });

  return (
    <>
      <PageHeader
        title="Assignments"
        subtitle="Games and quizzes you have assigned, and who has completed them."
        action={
          <div className="flex gap-2">
            <Link to="/teacher/games"><Button variant="secondary">Assign a game</Button></Link>
            <Link to="/teacher/questions"><Button>Assign a quiz</Button></Link>
          </div>
        }
      />
      {list.isLoading ? (
        <Loading />
      ) : !list.data?.length ? (
        <Empty>Nothing assigned yet. Pick a game from the Game Repository, or build a quiz.</Empty>
      ) : (
        <div className="space-y-3">
          {list.data.map((a) => (
            <Card key={a.id}>
              <div className="flex flex-wrap items-center gap-3">
                <Badge tone={a.type === "GAME" ? "indigo" : "green"}>{a.type === "GAME" ? "Game" : "Quiz"}</Badge>
                <div className="flex-1">
                  <div className="font-medium">{a.title}</div>
                  <div className="text-xs text-slate-500">
                    Class {a.className}
                    {a.dueAt && ` · due ${new Date(a.dueAt).toLocaleDateString()}`}
                  </div>
                </div>
                <div className="text-sm text-slate-600">
                  {a.completed}/{a.students} completed
                </div>
                <Button variant="secondary" onClick={() => setOpen(open === a.id ? null : a.id)}>
                  {open === a.id ? "Hide" : "Students"}
                </Button>
                <Button variant="ghost" onClick={() => confirm("Remove this assignment?") && del.mutate(a.id)}>
                  Remove
                </Button>
              </div>
              {open === a.id && (
                <table className="mt-4 w-full text-sm">
                  <tbody>
                    {detail.data?.map((s) => (
                      <tr key={s.id} className="border-t border-slate-100">
                        <td className="py-1.5">{s.name}</td>
                        <td>{s.completedAt ? <Badge tone="green">Done {new Date(s.completedAt).toLocaleDateString()}</Badge> : <Badge tone="amber">Pending</Badge>}</td>
                        <td className="text-right">{s.score && `Score ${s.score}`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

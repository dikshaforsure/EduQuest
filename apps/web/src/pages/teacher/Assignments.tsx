import { useState } from "react";
import { useTranslation } from "react-i18next";
import { fmtDate } from "../../i18n";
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
  const { t } = useTranslation();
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
        title={t("nav.assignments")}
        subtitle={t("assignments.subtitle")}
        action={
          <div className="flex gap-2">
            <Link to="/teacher/games"><Button variant="secondary">{t("assignments.assignGame")}</Button></Link>
            <Link to="/teacher/questions"><Button>{t("assignments.assignQuiz")}</Button></Link>
          </div>
        }
      />
      {list.isLoading ? (
        <Loading />
      ) : !list.data?.length ? (
        <Empty>{t("assignments.empty")}</Empty>
      ) : (
        <div className="space-y-3">
          {list.data.map((a) => (
            <Card key={a.id}>
              <div className="flex flex-wrap items-center gap-3">
                <Badge tone={a.type === "GAME" ? "indigo" : "green"}>{a.type === "GAME" ? t("student.game") : t("student.quiz")}</Badge>
                <div className="flex-1">
                  <div className="font-medium">{a.title}</div>
                  <div className="text-xs text-slate-500">
                    {t("common.classN", { n: a.className })}
                    {a.dueAt && ` · ${t("assignments.due", { date: fmtDate(a.dueAt, false) })}`}
                  </div>
                </div>
                <div className="text-sm text-slate-600">
                  {t("assignments.completed", { done: a.completed, total: a.students })}
                </div>
                <Button variant="secondary" onClick={() => setOpen(open === a.id ? null : a.id)}>
                  {open === a.id ? t("assignments.hide") : t("assignments.students")}
                </Button>
                <Button variant="ghost" onClick={() => confirm(t("assignments.confirmRemove")) && del.mutate(a.id)}>
                  {t("common.remove")}
                </Button>
              </div>
              {open === a.id && (
                <table className="mt-4 w-full text-sm">
                  <tbody>
                    {detail.data?.map((s) => (
                      <tr key={s.id} className="border-t border-slate-100">
                        <td className="py-1.5">{s.name}</td>
                        <td>{s.completedAt ? <Badge tone="green">{t("assignments.done", { date: fmtDate(s.completedAt, false) })}</Badge> : <Badge tone="amber">{t("assignments.pending")}</Badge>}</td>
                        <td className="text-right">{s.score && t("assignments.score", { score: s.score })}</td>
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

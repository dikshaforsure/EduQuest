import { useState } from "react";
import { useTranslation } from "react-i18next";
import { fmtDate } from "../../i18n";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api";
import { Badge, Button, ButtonLink, Empty, ErrorText, PageHeader, Skeleton, useConfirm } from "../../components/ui";
import { Icon } from "../../components/icons";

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

/** Teacher assignments (UI redesign, Operate): one list, completion at a glance, students on demand. */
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
  const [confirm, confirmDialog] = useConfirm();

  return (
    <>
      <PageHeader
        title={t("nav.assignments")}
        subtitle={t("assignments.subtitle")}
        action={
          <div className="flex flex-wrap gap-2">
            <ButtonLink to="/teacher/games" variant="secondary">{t("assignments.assignGame")}</ButtonLink>
            <ButtonLink to="/teacher/questions">{t("assignments.assignQuiz")}</ButtonLink>
          </div>
        }
      />
      {list.isLoading ? (
        <div className="space-y-2">
          <span role="status" className="sr-only">{t("common.loading")}</span>
          <Skeleton className="h-48 rounded-xl" />
        </div>
      ) : list.isError ? (
        <div className="space-y-3">
          <ErrorText error={t("assignments.error")} />
          <Button variant="secondary" onClick={() => list.refetch()}>{t("common.retry")}</Button>
        </div>
      ) : !list.data?.length ? (
        <Empty action={<ButtonLink to="/teacher/games" variant="secondary">{t("assignments.assignGame")}</ButtonLink>}>{t("assignments.empty")}</Empty>
      ) : (
        <ul className="divide-y divide-seam rounded-xl border border-seam bg-surface">
          {list.data.map((a) => {
            const pct = a.students ? Math.round((a.completed / a.students) * 100) : 0;
            const panel = `completions-${a.id}`;
            return (
              <li key={a.id} className="px-4 py-4 sm:px-5">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:gap-6">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-pretty">{a.title}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
                      <span className="inline-flex items-center gap-1.5">
                        <Icon name={a.type === "GAME" ? "games" : "questions"} size={16} />
                        {a.type === "GAME" ? t("student.game") : t("student.quiz")}
                      </span>
                      <span>{t("common.classN", { n: a.className })}</span>
                      {a.dueAt && <span>{t("assignments.due", { date: fmtDate(a.dueAt, false) })}</span>}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 lg:w-48">
                    <span className="h-2 flex-1 overflow-hidden rounded-sm bg-sunk" aria-hidden="true">
                      <span className="block h-full rounded-sm bg-done-fill" style={{ width: `${pct}%` }} />
                    </span>
                    <span className="text-sm font-semibold tabular-nums">{t("assignments.completed", { done: a.completed, total: a.students })}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" onClick={() => setOpen(open === a.id ? null : a.id)} aria-expanded={open === a.id} aria-controls={panel}>
                      {open === a.id ? t("assignments.hide") : t("assignments.students")}
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={async () => {
                        if (await confirm({ title: t("assignments.confirmRemove"), body: a.title, confirmLabel: t("common.remove") })) del.mutate(a.id);
                      }}
                    >
                      {t("common.remove")}
                    </Button>
                  </div>
                </div>
                {open === a.id && (
                  <div id={panel} className="mt-4 overflow-x-auto">
                    {detail.isLoading ? (
                      <Skeleton className="h-24" />
                    ) : (
                      <table className="w-full min-w-[22rem] text-sm">
                        <thead>
                          <tr className="border-b border-seam text-left text-ink-muted">
                            <th scope="col" className="py-2 pr-3 font-semibold">{t("assignments.colStudent")}</th>
                            <th scope="col" className="py-2 pr-3 font-semibold">{t("assignments.colStatus")}</th>
                            <th scope="col" className="py-2 text-right font-semibold">{t("assignments.colScore")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detail.data?.map((s) => (
                            <tr key={s.id} className="border-b border-seam last:border-0">
                              <th scope="row" className="py-2.5 pr-3 text-left font-normal">{s.name}</th>
                              <td className="py-2.5 pr-3">
                                {s.completedAt ? (
                                  <Badge tone="green"><Icon name="check" size={14} />{t("assignments.done", { date: fmtDate(s.completedAt, false) })}</Badge>
                                ) : (
                                  <Badge tone="amber">{t("assignments.pending")}</Badge>
                                )}
                              </td>
                              <td className="py-2.5 text-right tabular-nums">{s.score ?? "–"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {confirmDialog}
    </>
  );
}

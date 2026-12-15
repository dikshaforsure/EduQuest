import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../../api";
import { fmtDate } from "../../i18n";
import { Badge, Card, Empty, Loading, MasteryBar, PageHeader, Select } from "../../components/ui";

interface Child {
  id: string;
  name: string;
  className: string | null;
}

interface Summary {
  student: Child;
  from: string;
  to: string;
  activeDays: number;
  quizzes: { count: number; averagePct: number | null };
  completedThisWeek: number;
  overdue: { title: string; dueAt: string }[];
  upcoming: { title: string; dueAt: string }[];
  chapters: { subject: string; chapter: string; pKnown: number; mastered: boolean }[];
}

/** Parent portal (Phase 2.5): one child's week in plain numbers. No risk score and no labels. */
export function ParentHome() {
  const { t } = useTranslation();
  const children = useQuery({ queryKey: ["parent-children"], queryFn: () => api.get<Child[]>("/parent/children") });
  const [picked, setPicked] = useState<string>();
  const childId = picked ?? children.data?.[0]?.id;
  const summary = useQuery({
    queryKey: ["parent-summary", childId],
    queryFn: () => api.get<Summary>(`/parent/children/${childId}/summary`),
    enabled: !!childId,
  });

  if (children.isLoading) return <Loading />;
  if (!children.data?.length) {
    return (
      <>
        <PageHeader title={t("nav.children")} />
        <Empty>{t("parent.noChildren")}</Empty>
      </>
    );
  }

  const s = summary.data;
  return (
    <>
      <PageHeader
        title={t("nav.children")}
        subtitle={s ? t("parent.week", { from: fmtDate(s.from, false), to: fmtDate(s.to, false) }) : undefined}
        action={
          children.data.length > 1 && (
            <Select value={childId} onChange={(e) => setPicked(e.target.value)} className="w-56" aria-label={t("parent.pickChild")}>
              {children.data.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.className ? ` · ${c.className}` : ""}
                </option>
              ))}
            </Select>
          )
        }
      />
      {summary.isLoading || !s ? (
        <Loading />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat label={t("parent.activeDays")} value={`${s.activeDays}/7`} />
            <Stat
              label={t("parent.quizzes")}
              value={String(s.quizzes.count)}
              note={s.quizzes.averagePct !== null ? t("parent.average", { pct: s.quizzes.averagePct }) : undefined}
            />
            <Stat label={t("parent.completed")} value={String(s.completedThisWeek)} />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card title={t("parent.dueSoon")}>
              {s.overdue.length + s.upcoming.length === 0 ? (
                <p className="text-sm text-slate-500">{t("parent.nothingDue")}</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {s.overdue.map((a) => (
                    <li key={`o-${a.title}-${a.dueAt}`} className="flex items-center justify-between gap-2">
                      <span>{a.title}</span>
                      <Badge tone="amber">{t("parent.wasDue", { date: fmtDate(a.dueAt, false) })}</Badge>
                    </li>
                  ))}
                  {s.upcoming.map((a) => (
                    <li key={`u-${a.title}-${a.dueAt}`} className="flex items-center justify-between gap-2">
                      <span>{a.title}</span>
                      <span className="text-xs text-slate-500">{t("student.due", { date: fmtDate(a.dueAt) })}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card title={t("parent.chapters")}>
              {!s.chapters.length ? (
                <p className="text-sm text-slate-500">{t("parent.noChapters")}</p>
              ) : (
                <div className="space-y-3">
                  {s.chapters.map((c) => (
                    <div key={`${c.subject}-${c.chapter}`}>
                      <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                        <span>
                          <span className="text-slate-500">{c.subject} · </span>
                          {c.chapter}
                        </span>
                        {c.mastered && <Badge tone="green">{t("progress.mastered")}</Badge>}
                      </div>
                      <MasteryBar value={c.pKnown} />
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
          <p className="text-xs text-slate-400">{t("parent.emailNote")}</p>
        </div>
      )}
    </>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-bold text-slate-900">{value}</div>
      {note && <div className="text-xs text-slate-500">{note}</div>}
    </div>
  );
}

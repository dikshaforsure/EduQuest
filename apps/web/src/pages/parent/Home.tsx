import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../../api";
import { fmtDate } from "../../i18n";
import { Button, Empty, ErrorText, MasteryBar, PageHeader, Select, Skeleton, cx } from "../../components/ui";
import { Icon } from "../../components/icons";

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

  if (children.isLoading)
    return (
      <>
        <PageHeader title={t("nav.children")} />
        <span role="status" className="sr-only">{t("common.loading")}</span>
        <Skeleton className="h-40 rounded-xl" />
      </>
    );
  if (!children.data?.length) {
    return (
      <>
        <PageHeader title={t("nav.children")} />
        {children.isError ? <ErrorText error={children.error} /> : <Empty>{t("parent.noChildren")}</Empty>}
      </>
    );
  }

  const s = summary.data;
  const child = children.data.find((c) => c.id === childId);
  return (
    <>
      <PageHeader
        title={t("nav.children")}
        subtitle={s ? t("parent.week", { from: fmtDate(s.from, false), to: fmtDate(s.to, false) }) : undefined}
        action={
          children.data.length > 1 && (
            <label className="block w-full sm:w-64">
              <span className="mb-1.5 block text-sm font-semibold">{t("parent.pickChild")}</span>
              <Select value={childId} onChange={(e) => setPicked(e.target.value)}>
                {children.data.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.className ? `, ${c.className}` : ""}
                  </option>
                ))}
              </Select>
            </label>
          )
        }
      />
      {summary.isLoading ? (
        <div className="space-y-6">
          <span role="status" className="sr-only">{t("common.loading")}</span>
          <Skeleton className="h-44 rounded-xl" />
          <Skeleton className="h-40 rounded-xl" />
        </div>
      ) : summary.isError || !s ? (
        <div className="space-y-3">
          <ErrorText error={summary.error ?? t("parent.error")} />
          <Button variant="secondary" onClick={() => summary.refetch()}>{t("common.retry")}</Button>
        </div>
      ) : (
        <div className="space-y-8">
          <section aria-labelledby="week" className="rounded-xl border-2 border-turmeric bg-turmeric-tint p-5 sm:p-6">
            <h2 id="week" className="mb-4 font-display text-2xl font-bold" style={{ fontStretch: "112.5%" }}>
              {child?.name ?? s.student.name}
              {(child?.className ?? s.student.className) && (
                <span className="ml-2 text-base font-semibold text-ink-muted" style={{ fontStretch: "100%" }}>
                  {t("common.classN", { n: child?.className ?? s.student.className })}
                </span>
              )}
            </h2>
            <dl className="grid gap-5 sm:grid-cols-3">
              <div className="flex flex-col gap-1">
                <dt className="text-sm text-ink-muted">{t("parent.activeDays")}</dt>
                <dd className="order-first">
                  <span className="text-3xl font-bold tabular-nums">{s.activeDays}</span>{" "}
                  <span className="text-ink-muted">{t("parent.ofSeven")}</span>
                  <span aria-hidden="true" className="mt-2 flex gap-1.5">
                    {Array.from({ length: 7 }, (_, i) => (
                      <span key={i} className={cx("size-3 rounded-full", i < s.activeDays ? "bg-turmeric-deep" : "border-2 border-seam-strong")} />
                    ))}
                  </span>
                </dd>
              </div>
              <div className="flex flex-col gap-1">
                <dt className="text-sm text-ink-muted">{t("parent.quizzes")}</dt>
                <dd className="order-first">
                  <span className="text-3xl font-bold tabular-nums">{s.quizzes.count}</span>
                  {s.quizzes.averagePct !== null && <span className="mt-1 block text-ink-muted">{t("parent.average", { pct: s.quizzes.averagePct })}</span>}
                </dd>
              </div>
              <div className="flex flex-col gap-1">
                <dt className="text-sm text-ink-muted">{t("parent.completed")}</dt>
                <dd className="order-first text-3xl font-bold tabular-nums">{s.completedThisWeek}</dd>
              </div>
            </dl>
          </section>

          <div className="grid gap-8 lg:grid-cols-2 lg:gap-6">
            <section aria-labelledby="due">
              <h2 id="due" className="mb-3 text-lg font-semibold">{t("parent.dueSoon")}</h2>
              {s.overdue.length + s.upcoming.length === 0 ? (
                <p className="rounded-xl border border-seam bg-surface p-5 text-ink-muted">{t("parent.nothingDue")}</p>
              ) : (
                <ul className="divide-y divide-seam rounded-xl border border-seam bg-surface">
                  {s.overdue.map((a) => (
                    <li key={`o-${a.title}-${a.dueAt}`} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-4 py-3">
                      <span className="font-semibold">{a.title}</span>
                      <span className="inline-flex items-center gap-1 text-sm font-semibold text-late">
                        <Icon name="alert" size={16} className="self-center" />
                        {t("parent.wasDue", { date: fmtDate(a.dueAt, false) })}
                      </span>
                    </li>
                  ))}
                  {s.upcoming.map((a) => (
                    <li key={`u-${a.title}-${a.dueAt}`} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-4 py-3">
                      <span className="font-semibold">{a.title}</span>
                      <span className="text-sm text-ink-muted">{t("student.due", { date: fmtDate(a.dueAt) })}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section aria-labelledby="chapters">
              <h2 id="chapters" className="mb-3 text-lg font-semibold">{t("parent.chapters")}</h2>
              {!s.chapters.length ? (
                <p className="rounded-xl border border-seam bg-surface p-5 text-ink-muted">{t("parent.noChapters")}</p>
              ) : (
                <ul className="divide-y divide-seam rounded-xl border border-seam bg-surface">
                  {s.chapters.map((c) => (
                    <li key={`${c.subject}-${c.chapter}`} className="px-4 py-3">
                      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3">
                        <span>
                          <span className="font-semibold">{c.chapter}</span> <span className="text-sm text-ink-muted">{c.subject}</span>
                        </span>
                        {c.mastered && (
                          <span className="inline-flex items-center gap-1 text-sm font-semibold text-done">
                            <Icon name="check" size={16} className="self-center" />
                            {t("progress.mastered")}
                          </span>
                        )}
                      </div>
                      <MasteryBar value={c.pKnown} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
          <p className="max-w-[70ch] text-sm text-ink-muted">{t("parent.emailNote")}</p>
        </div>
      )}
    </>
  );
}

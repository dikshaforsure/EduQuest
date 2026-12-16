import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Trans, useTranslation } from "react-i18next";
import { api, qs } from "../../api";
import { Button, Empty, ErrorText, PageHeader, Skeleton, cx } from "../../components/ui";
import { SubjectPicker } from "../../components/SubjectPicker";

interface Attention {
  engine: "ml" | "rules";
  assignments: number;
  students: { id: string; name: string; reasons: Reason[] }[];
}

/** Risk reasons arrive as a code plus numbers (see apps/api/src/services/risk.ts) and are worded here. */
type ReasonCode = "noActivityYet" | "inactiveDays" | "lessActive" | "activeDays" | "missedWork" | "lateWork" | "latestScore" | "scoresDropping" | "dueSoon" | "activityDropped";
interface Reason {
  code: ReasonCode;
  values?: Record<string, number>;
}
// Which number decides singular or plural for each reason.
const COUNT_OF: Partial<Record<ReasonCode, string>> = { inactiveDays: "days", missedWork: "total", lateWork: "count", dueSoon: "count" };

interface Heatmap {
  subject: { name: string; className: string };
  chapters: string[];
  students: { id: string; name: string; mastery: Record<string, number> }[];
  classAverage: Record<string, number>;
}

/** Mastery bands. Every cell also prints its percentage, so colour is never the only cue. */
const BANDS = [
  { min: 0.95, cls: "bg-done-fill text-white", label: "≥ 95%" },
  { min: 0.75, cls: "bg-done-tint text-done", label: "75–94%" },
  { min: 0.5, cls: "bg-turmeric-tint text-turmeric-ink", label: "50–74%" },
  { min: 0, cls: "bg-late-tint text-late", label: "< 50%" },
] as const;
const cell = (v: number | undefined) => (v === undefined ? "bg-ground text-ink-muted" : BANDS.find((b) => v >= b.min)!.cls);

export function TeacherInsights() {
  const { t } = useTranslation();
  const word = (r: Reason) => {
    const key = COUNT_OF[r.code];
    return t(`risk.${r.code}`, { ...r.values, ...(key && { count: r.values?.[key] }) });
  };
  const [subjectId, setSubjectId] = useState("");
  const heat = useQuery({
    queryKey: ["heatmap", subjectId],
    queryFn: () => api.get<Heatmap>(`/mastery/class${qs({ subjectId })}`),
    enabled: !!subjectId,
  });
  const att = useQuery({
    queryKey: ["attention", subjectId],
    queryFn: () => api.get<Attention>(`/mastery/attention${qs({ subjectId })}`),
    enabled: !!subjectId,
  });
  const data = heat.data;
  const attention = att.data;
  const weakest = data && Object.entries(data.classAverage).sort((a, b) => a[1] - b[1])[0];

  return (
    <>
      <PageHeader title={t("nav.insights")} subtitle={t("insights.subtitle")} action={<SubjectPicker value={subjectId} onChange={setSubjectId} />} />
      {(heat.isError || att.isError) && (
        <div className="mb-6 space-y-3">
          <ErrorText error={heat.error ?? att.error} />
          <Button variant="secondary" onClick={() => { void heat.refetch(); void att.refetch(); }}>{t("common.retry")}</Button>
        </div>
      )}
      {heat.isLoading || att.isLoading ? (
        <div className="space-y-6">
          <span role="status" className="sr-only">{t("common.loading")}</span>
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
      ) : (
        <div className="space-y-8">
          {weakest && (
            <p className="rounded-xl border-2 border-turmeric bg-turmeric-tint p-5 text-pretty">
              <Trans i18nKey="insights.gap" values={{ chapter: weakest[0], pct: Math.round(weakest[1] * 100) }} components={{ b: <b className="font-semibold" /> }} />
            </p>
          )}
          {attention && attention.assignments > 0 && (
            <section aria-labelledby="check-in">
              <h2 id="check-in" className="mb-3 text-lg font-semibold">{t("insights.checkIn")}</h2>
              {attention.students.length === 0 ? (
                <p className="rounded-xl border border-seam bg-surface p-5 text-ink-muted">{t("insights.nobody")}</p>
              ) : (
                <ul className="divide-y divide-seam rounded-xl border border-seam bg-surface">
                  {attention.students.map((s) => (
                    <li key={s.id} className="px-4 py-3 sm:px-5">
                      <p className="font-semibold">{s.name}</p>
                      <ul className="mt-1 space-y-0.5 text-sm text-ink-muted">
                        {s.reasons.map((r, i) => (
                          <li key={i} className="flex gap-2">
                            <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-turmeric-deep" />
                            {word(r)}
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 max-w-[70ch] text-sm text-ink-muted">
                {attention.engine === "ml" ? t("insights.byModel") : t("insights.byRules")} {t("insights.notJudgement")}
              </p>
            </section>
          )}
          <section aria-labelledby="heatmap">
            <h2 id="heatmap" className="mb-3 text-lg font-semibold">
              {data ? `${data.subject.name}, ${t("common.classN", { n: data.subject.className })}` : t("insights.heatmap")}
            </h2>
            {!data?.chapters.length ? (
              <Empty>{t("insights.empty")}</Empty>
            ) : (
              <>
                <div className="overflow-x-auto rounded-xl border border-seam bg-surface" tabIndex={0} role="region" aria-labelledby="heatmap">
                  <table className="w-full border-separate border-spacing-1 text-sm">
                    <thead>
                      <tr>
                        <th scope="col" className="sticky left-0 z-10 bg-surface px-3 py-2 text-left font-semibold">{t("insights.student")}</th>
                        {data.chapters.map((c) => (
                          <th key={c} scope="col" className="min-w-28 px-2 py-2 text-left align-bottom text-sm font-semibold text-ink-muted">
                            {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {data.students.map((s) => (
                        <tr key={s.id}>
                          <th scope="row" className="sticky left-0 z-10 bg-surface px-3 py-1 text-left font-normal whitespace-nowrap">{s.name}</th>
                          {data.chapters.map((c) => (
                            <td key={c} className={cx("rounded-sm px-2 py-2 text-center tabular-nums", cell(s.mastery[c]))}>
                              {s.mastery[c] === undefined ? "–" : `${Math.round(s.mastery[c] * 100)}%`}
                            </td>
                          ))}
                        </tr>
                      ))}
                      <tr>
                        <th scope="row" className="sticky left-0 z-10 border-t-2 border-seam bg-surface px-3 py-2 text-left font-semibold">{t("insights.classAverage")}</th>
                        {data.chapters.map((c) => (
                          <td key={c} className={cx("rounded-sm px-2 py-2 text-center font-semibold tabular-nums", cell(data.classAverage[c]))}>
                            {Math.round(data.classAverage[c] * 100)}%
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-ink-muted">
                  <ul className="flex flex-wrap gap-2" aria-hidden="true">
                    {BANDS.map((b) => (
                      <li key={b.label} className={cx("rounded-sm px-2 py-0.5 font-semibold tabular-nums", b.cls)}>{b.label}</li>
                    ))}
                  </ul>
                  <p>{t("insights.legend")}</p>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
}

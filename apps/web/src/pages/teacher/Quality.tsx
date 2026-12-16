import { useState } from "react";
import { useTranslation } from "react-i18next";
import { fmtDate } from "../../i18n";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, qs } from "../../api";
import { Badge, Button, Empty, ErrorText, PageHeader, Skeleton } from "../../components/ui";
import { Icon } from "../../components/icons";
import { SubjectPicker } from "../../components/SubjectPicker";

type Flag = "INSUFFICIENT_DATA" | "NEGATIVE_DISCRIMINATION" | "LOW_DISCRIMINATION" | "TOO_EASY" | "TOO_HARD";

interface Quality {
  students: number;
  responses: number;
  calibratedAt: string | null;
  questions: {
    id: string;
    chapter: string;
    prompt: string;
    status: string;
    n: number;
    pValue: number | null;
    a: number | null;
    b: number | null;
    band: "easy" | "medium" | "hard" | null;
    flags: Flag[];
  }[];
}

// Labels and advice live in the translation files under quality.flags.
const FLAG_TONE: Record<Flag, "amber" | "rose" | "slate"> = {
  NEGATIVE_DISCRIMINATION: "rose",
  LOW_DISCRIMINATION: "amber",
  TOO_EASY: "amber",
  TOO_HARD: "amber",
  INSUFFICIENT_DATA: "slate",
};
const BAND_TONE = { easy: "green", medium: "slate", hard: "amber" } as const;
const fmt = (v: number | null, d = 2) => (v === null ? "–" : v.toFixed(d));

export function TeacherQuality() {
  const { t } = useTranslation();
  const [subjectId, setSubjectId] = useState("");
  const qc = useQueryClient();
  const quality = useQuery({
    queryKey: ["quality", subjectId],
    queryFn: () => api.get<Quality>(`/analytics/questions${qs({ subjectId })}`),
    enabled: !!subjectId,
  });
  const data = quality.data;
  const calibrate = useMutation({
    mutationFn: () => api.post<{ calibrated: number; flagged: number }>("/analytics/calibrate", { subjectId }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["quality", subjectId] }),
  });
  const flagged = data?.questions.filter((q) => q.flags.some((f) => f !== "INSUFFICIENT_DATA")) ?? [];

  return (
    <>
      <PageHeader title={t("nav.quality")} subtitle={t("quality.subtitle")} action={<SubjectPicker value={subjectId} onChange={setSubjectId} />} />
      {quality.isLoading ? (
        <div className="space-y-6">
          <span role="status" className="sr-only">{t("common.loading")}</span>
          <Skeleton className="h-20 rounded-xl" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
      ) : quality.isError ? (
        <div className="space-y-3">
          <ErrorText error={quality.error} />
          <Button variant="secondary" onClick={() => quality.refetch()}>{t("common.retry")}</Button>
        </div>
      ) : (
        <div className="space-y-8">
          {data && (
            <div className="flex flex-col gap-3 rounded-xl border border-seam bg-surface p-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-pretty text-ink-muted">
                {t("quality.answers", { responses: data.responses, count: data.students })}{" "}
                {data.calibratedAt ? t("quality.calibratedAt", { when: fmtDate(data.calibratedAt) }) : t("quality.notCalibrated")}
              </p>
              <Button variant="secondary" onClick={() => calibrate.mutate()} busy={calibrate.isPending} disabled={!data.responses} className="sm:shrink-0">
                <Icon name="refresh" size={18} />
                {calibrate.isPending ? t("quality.calibrating") : t("quality.recalibrate")}
              </Button>
            </div>
          )}
          <ErrorText error={calibrate.error} />
          {flagged.length > 0 && (
            <section aria-labelledby="to-review" className="rounded-xl border-2 border-turmeric bg-turmeric-tint p-5">
              <h2 id="to-review" className="mb-3 text-lg font-semibold">{t("quality.toReview", { count: flagged.length })}</h2>
              <ul className="space-y-3">
                {flagged.map((q) => (
                  <li key={q.id}>
                    <p className="font-semibold text-pretty">{q.prompt}</p>
                    <ul className="mt-1 space-y-0.5 text-sm">
                      {q.flags.map((f) => (
                        <li key={f} className="flex gap-2">
                          <Icon name="alert" size={16} className="mt-0.5 shrink-0 text-turmeric-ink" />
                          {t(`quality.flags.${f}.advice`)}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section aria-labelledby="all-questions">
            <h2 id="all-questions" className="mb-3 text-lg font-semibold">{t("quality.questions")}</h2>
            {!data?.questions.length ? (
              <Empty>{t("quality.empty")}</Empty>
            ) : (
              <>
                <div className="overflow-x-auto rounded-xl border border-seam bg-surface" tabIndex={0} role="region" aria-labelledby="all-questions">
                  <table className="w-full min-w-[44rem] text-sm">
                    <thead className="border-b border-seam text-left text-ink-muted">
                      <tr>
                        <th scope="col" className="px-4 py-3 font-semibold">{t("questions.question")}</th>
                        <th scope="col" className="px-3 py-3 text-right font-semibold">n</th>
                        <th scope="col" className="px-3 py-3 text-right font-semibold">{t("quality.pct")}</th>
                        <th scope="col" className="px-3 py-3 text-right font-semibold">{t("quality.b")}</th>
                        <th scope="col" className="px-3 py-3 text-right font-semibold">{t("quality.a")}</th>
                        <th scope="col" className="px-4 py-3 font-semibold">{t("quality.verdict")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-seam">
                      {data.questions.map((q) => (
                        <tr key={q.id} className="align-top">
                          <th scope="row" className="max-w-md px-4 py-3 text-left font-normal">
                            <p className="text-ink">{q.prompt}</p>
                            <p className="mt-0.5 text-ink-muted">
                              {q.chapter}
                              {q.status === "REJECTED" && `, ${t("editor.status.REJECTED")}`}
                            </p>
                          </th>
                          <td className="px-3 py-3 text-right tabular-nums">{q.n}</td>
                          <td className="px-3 py-3 text-right tabular-nums">{q.pValue === null ? "–" : `${Math.round(q.pValue * 100)}%`}</td>
                          <td className="px-3 py-3 text-right tabular-nums">{fmt(q.b)}</td>
                          <td className="px-3 py-3 text-right tabular-nums">{fmt(q.a)}</td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap gap-1">
                              {q.band && <Badge tone={BAND_TONE[q.band]}>{t(`difficulty.${q.band}`)}</Badge>}
                              {q.flags.map((f) => (
                                <Badge key={f} tone={FLAG_TONE[f]}>
                                  {t(`quality.flags.${f}.label`)}
                                </Badge>
                              ))}
                              {q.band && !q.flags.length && <Badge tone="green">{t("quality.good")}</Badge>}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm text-ink-muted sm:grid-cols-2">
                  {([["n", "nHint"], [t("quality.pct"), "pctHint"], [t("quality.b"), "bHint"], [t("quality.a"), "aHint"]] as const).map(([k, hint]) => (
                    <div key={hint} className="flex gap-2">
                      <dt className="font-semibold text-ink">{k}</dt>
                      <dd>{t(`quality.${hint}`)}</dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
}

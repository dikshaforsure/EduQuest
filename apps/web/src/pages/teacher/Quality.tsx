import { useState } from "react";
import { useTranslation } from "react-i18next";
import { fmtDate } from "../../i18n";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, qs } from "../../api";
import { Badge, Button, Card, Empty, ErrorText, PageHeader } from "../../components/ui";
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
const BAND_TONE = { easy: "green", medium: "indigo", hard: "amber" } as const;
const fmt = (v: number | null, d = 2) => (v === null ? "–" : v.toFixed(d));

export function TeacherQuality() {
  const { t } = useTranslation();
  const [subjectId, setSubjectId] = useState("");
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ["quality", subjectId],
    queryFn: () => api.get<Quality>(`/analytics/questions${qs({ subjectId })}`),
    enabled: !!subjectId,
  });
  const calibrate = useMutation({
    mutationFn: () => api.post<{ calibrated: number; flagged: number }>("/analytics/calibrate", { subjectId }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["quality", subjectId] }),
  });
  const flagged = data?.questions.filter((q) => q.flags.some((f) => f !== "INSUFFICIENT_DATA")) ?? [];

  return (
    <>
      <PageHeader
        title={t("nav.quality")}
        subtitle={t("quality.subtitle")}
        action={<SubjectPicker value={subjectId} onChange={setSubjectId} />}
      />
      {data && (
        <Card className="mb-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600">
              {t("quality.answers", { responses: data.responses, count: data.students })}{" "}
              {data.calibratedAt ? t("quality.calibratedAt", { when: fmtDate(data.calibratedAt) }) : t("quality.notCalibrated")}
            </p>
            <Button onClick={() => calibrate.mutate()} disabled={calibrate.isPending || !data.responses}>
              {calibrate.isPending ? t("quality.calibrating") : t("quality.recalibrate")}
            </Button>
          </div>
          <ErrorText error={calibrate.error} />
        </Card>
      )}
      {flagged.length > 0 && (
        <Card className="mb-6 border-amber-200 bg-amber-50" title={t("quality.toReview", { count: flagged.length })}>
          <ul className="space-y-2 text-sm text-amber-900">
            {flagged.map((q) => (
              <li key={q.id}>
                <b>{q.prompt}</b>
                {q.flags.map((f) => (
                  <span key={f}> · {t(`quality.flags.${f}.advice`)}</span>
                ))}
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card title={t("quality.questions")}>
        {!data?.questions.length ? (
          <Empty>{t("quality.empty")}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th className="p-2">{t("questions.question")}</th>
                  <th className="p-2" title={t("quality.nHint")}>n</th>
                  <th className="p-2" title={t("quality.pctHint")}>{t("quality.pct")}</th>
                  <th className="p-2" title={t("quality.bHint")}>{t("quality.b")}</th>
                  <th className="p-2" title={t("quality.aHint")}>{t("quality.a")}</th>
                  <th className="p-2">{t("quality.verdict")}</th>
                </tr>
              </thead>
              <tbody>
                {data.questions.map((q) => (
                  <tr key={q.id} className="border-t border-slate-100 align-top">
                    <td className="max-w-md p-2">
                      <p>{q.prompt}</p>
                      <p className="text-xs text-slate-500">
                        {q.chapter}
                        {q.status === "REJECTED" && ` · ${t("editor.status.REJECTED")}`}
                      </p>
                    </td>
                    <td className="p-2 tabular-nums">{q.n}</td>
                    <td className="p-2 tabular-nums">{q.pValue === null ? "–" : `${Math.round(q.pValue * 100)}%`}</td>
                    <td className="p-2 tabular-nums">{fmt(q.b)}</td>
                    <td className="p-2 tabular-nums">{fmt(q.a)}</td>
                    <td className="space-x-1 p-2">
                      {q.band && <Badge tone={BAND_TONE[q.band]}>{t(`difficulty.${q.band}`)}</Badge>}
                      {q.flags.map((f) => (
                        <Badge key={f} tone={FLAG_TONE[f]}>
                          {t(`quality.flags.${f}.label`)}
                        </Badge>
                      ))}
                      {q.band && !q.flags.length && <Badge tone="green">{t("quality.good")}</Badge>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

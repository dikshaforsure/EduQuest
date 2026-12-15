import { useState } from "react";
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

const FLAG: Record<Flag, { label: string; tone: "amber" | "rose" | "slate"; advice: string }> = {
  NEGATIVE_DISCRIMINATION: { label: "Check answer key", tone: "rose", advice: "Stronger students get this wrong more often than weaker ones. The key or wording is probably wrong." },
  LOW_DISCRIMINATION: { label: "Low discrimination", tone: "amber", advice: "Strong and weak students do about equally well, so it tells you little. Reword it or replace the distractors." },
  TOO_EASY: { label: "Too easy", tone: "amber", advice: "Almost everyone gets it right." },
  TOO_HARD: { label: "Too hard", tone: "amber", advice: "Almost no one gets it right, even strong students." },
  INSUFFICIENT_DATA: { label: "Needs more answers", tone: "slate", advice: "Fewer than 20 students have answered; estimates are not reliable yet." },
};
const BAND_TONE = { easy: "green", medium: "indigo", hard: "amber" } as const;
const fmt = (v: number | null, d = 2) => (v === null ? "–" : v.toFixed(d));

export function TeacherQuality() {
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
        title="Question Quality"
        subtitle="Item Response Theory (2PL) estimates how hard each question is and how well it separates students who know the topic from those who don't."
        action={<SubjectPicker value={subjectId} onChange={setSubjectId} />}
      />
      {data && (
        <Card className="mb-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600">
              {data.responses} first-attempt answers from {data.students} students.{" "}
              {data.calibratedAt ? `Last calibrated ${new Date(data.calibratedAt).toLocaleString()}.` : "Not calibrated yet."}
            </p>
            <Button onClick={() => calibrate.mutate()} disabled={calibrate.isPending || !data.responses}>
              {calibrate.isPending ? "Calibrating…" : "Recalibrate"}
            </Button>
          </div>
          <ErrorText error={calibrate.error} />
        </Card>
      )}
      {flagged.length > 0 && (
        <Card className="mb-6 border-amber-200 bg-amber-50" title={`${flagged.length} question${flagged.length > 1 ? "s" : ""} to review`}>
          <ul className="space-y-2 text-sm text-amber-900">
            {flagged.map((q) => (
              <li key={q.id}>
                <b>{q.prompt}</b>
                {q.flags.map((f) => (
                  <span key={f}> · {FLAG[f].advice}</span>
                ))}
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card title="Questions">
        {!data?.questions.length ? (
          <Empty>No approved questions in this subject yet.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th className="p-2">Question</th>
                  <th className="p-2" title="Students who answered (first attempt only)">n</th>
                  <th className="p-2" title="Share of students who answered correctly">% correct</th>
                  <th className="p-2" title="IRT difficulty b: ability needed for a 50% chance">Difficulty b</th>
                  <th className="p-2" title="IRT discrimination a: above 1 is good, below 0.5 is weak">Discrimination a</th>
                  <th className="p-2">Verdict</th>
                </tr>
              </thead>
              <tbody>
                {data.questions.map((q) => (
                  <tr key={q.id} className="border-t border-slate-100 align-top">
                    <td className="max-w-md p-2">
                      <p>{q.prompt}</p>
                      <p className="text-xs text-slate-500">
                        {q.chapter}
                        {q.status === "REJECTED" && " · rejected"}
                      </p>
                    </td>
                    <td className="p-2 tabular-nums">{q.n}</td>
                    <td className="p-2 tabular-nums">{q.pValue === null ? "–" : `${Math.round(q.pValue * 100)}%`}</td>
                    <td className="p-2 tabular-nums">{fmt(q.b)}</td>
                    <td className="p-2 tabular-nums">{fmt(q.a)}</td>
                    <td className="space-x-1 p-2">
                      {q.band && <Badge tone={BAND_TONE[q.band]}>{q.band}</Badge>}
                      {q.flags.map((f) => (
                        <Badge key={f} tone={FLAG[f].tone}>
                          {FLAG[f].label}
                        </Badge>
                      ))}
                      {q.band && !q.flags.length && <Badge tone="green">good</Badge>}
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

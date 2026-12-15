import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, qs } from "../../api";
import { Card, Empty, PageHeader } from "../../components/ui";
import { SubjectPicker } from "../../components/SubjectPicker";

interface Attention {
  engine: "ml" | "rules";
  assignments: number;
  students: { id: string; name: string; reasons: string[] }[];
}

interface Heatmap {
  subject: { name: string; className: string };
  chapters: string[];
  students: { id: string; name: string; mastery: Record<string, number> }[];
  classAverage: Record<string, number>;
}

const cell = (v: number | undefined) => {
  if (v === undefined) return "bg-slate-50 text-slate-300";
  if (v >= 0.95) return "bg-emerald-500 text-white";
  if (v >= 0.75) return "bg-emerald-200 text-emerald-900";
  if (v >= 0.5) return "bg-amber-200 text-amber-900";
  return "bg-rose-300 text-rose-900";
};

export function TeacherInsights() {
  const [subjectId, setSubjectId] = useState("");
  const { data } = useQuery({
    queryKey: ["heatmap", subjectId],
    queryFn: () => api.get<Heatmap>(`/mastery/class${qs({ subjectId })}`),
    enabled: !!subjectId,
  });
  const { data: attention } = useQuery({
    queryKey: ["attention", subjectId],
    queryFn: () => api.get<Attention>(`/mastery/attention${qs({ subjectId })}`),
    enabled: !!subjectId,
  });
  const weakest = data && Object.entries(data.classAverage).sort((a, b) => a[1] - b[1])[0];

  return (
    <>
      <PageHeader
        title="Class Insights"
        subtitle="Mastery per student and chapter, estimated with Bayesian Knowledge Tracing from quiz answers."
        action={<SubjectPicker value={subjectId} onChange={setSubjectId} />}
      />
      {weakest && (
        <Card className="mb-6 border-amber-200 bg-amber-50">
          <p className="text-sm text-amber-900">
            Class gap: <b>{weakest[0]}</b> has the lowest average mastery ({Math.round(weakest[1] * 100)}%). Consider re-teaching it or
            assigning a game on this chapter.
          </p>
        </Card>
      )}
      {attention && attention.assignments > 0 && (
        <Card title="Might need a check-in" className="mb-6">
          {attention.students.length === 0 ? (
            <p className="text-sm text-slate-600">Nobody stands out right now. Everyone is keeping up with assigned work.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {attention.students.map((s) => (
                <li key={s.id} className="py-2">
                  <p className="text-sm font-medium">{s.name}</p>
                  <p className="text-xs text-slate-600">{s.reasons.join(" · ")}</p>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-slate-500">
            {attention.engine === "ml" ? "Suggested by a model trained on past course data" : "Based on recent activity and missed work"}. This is a
            prompt to talk to the student, not a judgement, and students never see it.
          </p>
        </Card>
      )}
      <Card title={data ? `${data.subject.name} · Class ${data.subject.className}` : "Heatmap"}>
        {!data?.chapters.length ? (
          <Empty>No quiz answers yet. Mastery appears after students complete assigned quizzes.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="text-sm">
              <thead>
                <tr>
                  <th className="sticky left-0 bg-white p-2 text-left">Student</th>
                  {data.chapters.map((c) => (
                    <th key={c} className="max-w-32 p-2 text-left text-xs font-medium text-slate-600">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.students.map((s) => (
                  <tr key={s.id}>
                    <td className="sticky left-0 bg-white p-2 font-medium">{s.name}</td>
                    {data.chapters.map((c) => (
                      <td key={c} className="p-1">
                        <div className={`rounded px-2 py-1.5 text-center text-xs tabular-nums ${cell(s.mastery[c])}`}>
                          {s.mastery[c] === undefined ? "–" : `${Math.round(s.mastery[c] * 100)}%`}
                        </div>
                      </td>
                    ))}
                  </tr>
                ))}
                <tr className="border-t-2 border-slate-200">
                  <td className="sticky left-0 bg-white p-2 font-semibold">Class average</td>
                  {data.chapters.map((c) => (
                    <td key={c} className="p-1">
                      <div className={`rounded px-2 py-1.5 text-center text-xs font-semibold ${cell(data.classAverage[c])}`}>
                        {Math.round(data.classAverage[c] * 100)}%
                      </div>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
            <p className="mt-3 text-xs text-slate-500">Green ≥ 95% is treated as mastered. Mastery is an estimate, not a grade.</p>
          </div>
        )}
      </Card>
    </>
  );
}

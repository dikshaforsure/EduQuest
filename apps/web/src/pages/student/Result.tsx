import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../api";
import { Button, Card, ErrorText, Loading, PageHeader } from "../../components/ui";

interface Result {
  quizTitle: string;
  score: number;
  total: number;
  answers: { questionId: string; chapter: string; prompt: string; options: string[]; correctIndex: number; selectedIndex: number | null; isCorrect: boolean; explanation: string }[];
}

export function StudentResult() {
  const { attemptId } = useParams();
  const r = useQuery({ queryKey: ["attempt", attemptId], queryFn: () => api.get<Result>(`/quizzes/attempts/${attemptId}`) });
  if (r.isLoading) return <Loading />;
  if (!r.data) return <ErrorText error={r.error} />;
  const pct = Math.round((r.data.score / r.data.total) * 100);
  return (
    <>
      <PageHeader
        title={r.data.quizTitle}
        subtitle="Your results"
        action={
          <Link to="/student/progress">
            <Button>See my progress</Button>
          </Link>
        }
      />
      <Card className="mb-6 max-w-3xl">
        <div className="text-4xl font-bold text-indigo-700">
          {r.data.score}/{r.data.total}
        </div>
        <div className="text-sm text-slate-500">{pct >= 80 ? "Excellent work!" : pct >= 50 ? "Good effort, review the ones you missed." : "Keep practising, you'll get there."}</div>
      </Card>
      <div className="max-w-3xl space-y-3">
        {r.data.answers.map((a, n) => (
          <Card key={a.questionId} className={a.isCorrect ? "border-emerald-200" : "border-rose-200"}>
            <div className="mb-1 text-xs text-slate-500">
              Q{n + 1} · {a.chapter}
            </div>
            <p className="mb-2 font-medium">{a.prompt}</p>
            <ul className="space-y-1 text-sm">
              {a.options.map((o, j) => (
                <li
                  key={j}
                  className={
                    j === a.correctIndex ? "font-semibold text-emerald-700" : j === a.selectedIndex ? "text-rose-600 line-through" : "text-slate-600"
                  }
                >
                  {String.fromCharCode(65 + j)}. {o} {j === a.correctIndex && "✓"} {j === a.selectedIndex && j !== a.correctIndex && "(your answer)"}
                </li>
              ))}
            </ul>
            {a.explanation && <p className="mt-2 rounded bg-slate-50 p-2 text-sm text-slate-600">{a.explanation}</p>}
          </Card>
        ))}
      </div>
    </>
  );
}

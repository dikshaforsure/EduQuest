import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../../api";
import { Button, Card, ErrorText, Loading, PageHeader } from "../../components/ui";

interface TakeQuiz {
  id: string;
  title: string;
  questions: { id: string; chapter: string; prompt: string; options: string[] }[];
}

export function StudentQuiz() {
  const { quizId } = useParams();
  const [params] = useSearchParams();
  const assignmentId = params.get("assignment") ?? undefined;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { t } = useTranslation();
  const quiz = useQuery({ queryKey: ["take", quizId], queryFn: () => api.get<TakeQuiz>(`/quizzes/${quizId}`) });
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});

  const submit = useMutation({
    mutationFn: () =>
      api.post<{ attemptId: string }>(`/quizzes/${quizId}/attempts`, {
        assignmentId,
        answers: Object.entries(answers).map(([questionId, selectedIndex]) => ({ questionId, selectedIndex })),
      }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["assignments"] });
      qc.invalidateQueries({ queryKey: ["mastery"] });
      navigate(`/student/results/${r.attemptId}`);
    },
  });

  if (quiz.isLoading) return <Loading />;
  if (quiz.error || !quiz.data) return <ErrorText error={quiz.error ?? t("quiz.notFound")} />;
  const qs = quiz.data.questions;
  const q = qs[i];
  const answered = Object.keys(answers).length;

  return (
    <>
      <PageHeader title={quiz.data.title} subtitle={t("quiz.progress", { n: i + 1, total: qs.length, answered })} />
      <div className="mb-4 h-2 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full bg-indigo-500 transition-all" style={{ width: `${(answered / qs.length) * 100}%` }} />
      </div>
      <Card className="max-w-3xl">
        <div className="mb-1 text-xs text-slate-500">{q.chapter}</div>
        <p className="mb-5 text-lg font-medium">{q.prompt}</p>
        <div className="space-y-2" role="radiogroup">
          {q.options.map((o, j) => {
            const selected = answers[q.id] === j;
            return (
              <button
                key={j}
                role="radio"
                aria-checked={selected}
                onClick={() => setAnswers({ ...answers, [q.id]: j })}
                className={`block w-full rounded-lg border px-4 py-3 text-left text-sm transition ${
                  selected ? "border-indigo-500 bg-indigo-50 font-medium" : "border-slate-200 hover:bg-slate-50"
                }`}
              >
                <span className="mr-2 font-semibold text-slate-500">{String.fromCharCode(65 + j)}.</span>
                {o}
              </button>
            );
          })}
        </div>
        <div className="mt-6 flex items-center gap-2">
          <Button variant="secondary" disabled={i === 0} onClick={() => setI(i - 1)}>
            {t("common.back")}
          </Button>
          {i < qs.length - 1 ? (
            <Button onClick={() => setI(i + 1)}>{t("common.next")}</Button>
          ) : (
            <Button disabled={answered < qs.length || submit.isPending} onClick={() => submit.mutate()}>
              {submit.isPending ? t("quiz.submitting") : answered < qs.length ? t("quiz.answerAll", { total: qs.length }) : t("quiz.submit")}
            </Button>
          )}
        </div>
        <div className="mt-3">
          <ErrorText error={submit.error} />
        </div>
      </Card>
    </>
  );
}

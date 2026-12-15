import { OutcomeTags } from "../../components/OutcomeTags";
import { useTranslation } from "react-i18next";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, qs } from "../../api";
import type { Question, Quiz } from "../../types";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, PageHeader, Textarea } from "../../components/ui";
import { SubjectPicker, useSubjects } from "../../components/SubjectPicker";
import { AssignForm } from "./AssignDialog";

export function TeacherQuestions() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [subjectId, setSubjectId] = useState("");
  const subjects = useSubjects();
  const classId = subjects.data?.find((s) => s.id === subjectId)?.classId;
  const approved = useQuery({
    queryKey: ["questions", subjectId, "APPROVED"],
    queryFn: () => api.get<Question[]>(`/questions${qs({ subjectId, status: "APPROVED" })}`),
    enabled: !!subjectId,
  });
  const quizzes = useQuery({ queryKey: ["quizzes", subjectId], queryFn: () => api.get<Quiz[]>(`/quizzes${qs({ subjectId })}`), enabled: !!subjectId });

  const [picked, setPicked] = useState<string[]>([]);
  const [quizTitle, setQuizTitle] = useState("");
  const createQuiz = useMutation({
    mutationFn: () => api.post("/quizzes", { subjectId, title: quizTitle, questionIds: picked }),
    onSuccess: () => {
      setPicked([]);
      setQuizTitle("");
      qc.invalidateQueries({ queryKey: ["quizzes"] });
    },
  });

  const blank = { chapter: "", prompt: "", options: ["", "", "", ""], correctIndex: 0, explanation: "" };
  const [manual, setManual] = useState(blank);
  const [showManual, setShowManual] = useState(false);
  const addQ = useMutation({
    mutationFn: () => api.post("/questions", { ...manual, subjectId }),
    onSuccess: () => {
      setManual({ ...blank, chapter: manual.chapter });
      qc.invalidateQueries({ queryKey: ["questions"] });
    },
  });
  const delQ = useMutation({ mutationFn: (id: string) => api.del(`/questions/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ["questions"] }) });
  const [assigning, setAssigning] = useState<string | null>(null);

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const byChapter = Object.entries(
    (approved.data ?? []).reduce<Record<string, Question[]>>((acc, q) => ((acc[q.chapter] ??= []).push(q), acc), {}),
  );

  return (
    <>
      <PageHeader
        title={t("nav.questions")}
        subtitle={t("questions.subtitle")}
        action={<SubjectPicker value={subjectId} onChange={setSubjectId} />}
      />
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card
            title={t("questions.bank", { count: approved.data?.length ?? 0 })}
            action={
              <Button variant="secondary" onClick={() => setShowManual(!showManual)}>
                {showManual ? t("common.close") : t("questions.write")}
              </Button>
            }
          >
            {showManual && (
              <form
                className="mb-4 space-y-2 rounded-lg bg-slate-50 p-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  addQ.mutate();
                }}
              >
                <Input placeholder={t("gameRepo.chapter")} value={manual.chapter} onChange={(e) => setManual({ ...manual, chapter: e.target.value })} required />
                <Textarea rows={2} placeholder={t("questions.question")} value={manual.prompt} onChange={(e) => setManual({ ...manual, prompt: e.target.value })} required />
                {manual.options.map((o, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input type="radio" name="correct" checked={manual.correctIndex === i} onChange={() => setManual({ ...manual, correctIndex: i })} title={t("questions.correct")} />
                    <Input
                      placeholder={t("questions.option", { letter: String.fromCharCode(65 + i) })}
                      value={o}
                      onChange={(e) => setManual({ ...manual, options: manual.options.map((x, j) => (j === i ? e.target.value : x)) })}
                      required
                    />
                  </div>
                ))}
                <Textarea rows={2} placeholder={t("questions.explanationHint")} value={manual.explanation} onChange={(e) => setManual({ ...manual, explanation: e.target.value })} />
                <ErrorText error={addQ.error} />
                <Button disabled={addQ.isPending}>{t("questions.addToBank")}</Button>
              </form>
            )}
            {!byChapter.length ? (
              <Empty>{t("questions.empty")}</Empty>
            ) : (
              byChapter.map(([chapter, qs_]) => (
                <div key={chapter} className="mb-4">
                  <h3 className="mb-2 text-sm font-semibold text-slate-600">{chapter}</h3>
                  <div className="space-y-2">
                    {qs_.map((q) => (
                      <label key={q.id} className="flex cursor-pointer gap-3 rounded-lg border border-slate-200 p-3 hover:bg-slate-50">
                        <input type="checkbox" checked={picked.includes(q.id)} onChange={() => toggle(q.id)} />
                        <div className="flex-1 text-sm">
                          <div className="font-medium">{q.prompt}</div>
                          <OutcomeTags tags={q.outcomes} />
                          <div className="text-slate-500">{t("questions.answer", { answer: q.options[q.correctIndex] })}</div>
                        </div>
                        {q.irtB !== null && q.irtN >= 20 && (
                          <Badge tone={q.irtB < -0.5 ? "green" : q.irtB > 0.5 ? "amber" : "indigo"}>
                            {q.irtB < -0.5 ? t("difficulty.easy") : q.irtB > 0.5 ? t("difficulty.hard") : t("difficulty.medium")}
                          </Badge>
                        )}
                        {q.origin === "AI" && <Badge tone="indigo">AI</Badge>}
                        <button
                          type="button"
                          className="text-xs text-slate-400 hover:text-rose-600"
                          onClick={(e) => {
                            e.preventDefault();
                            if (confirm(t("questions.confirmDelete"))) delQ.mutate(q.id);
                          }}
                        >
                          {t("common.delete")}
                        </button>
                      </label>
                    ))}
                  </div>
                </div>
              ))
            )}
          </Card>
        </div>
        <div className="space-y-6">
          <Card title={t("questions.build")}>
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                createQuiz.mutate();
              }}
            >
              <Field label={t("questions.quizTitle")}>
                <Input value={quizTitle} onChange={(e) => setQuizTitle(e.target.value)} placeholder={t("questions.quizPlaceholder")} required />
              </Field>
              <p className="text-sm text-slate-500">{t("questions.selected", { count: picked.length })}</p>
              <ErrorText error={createQuiz.error} />
              <Button disabled={!picked.length || createQuiz.isPending}>{t("questions.create")}</Button>
            </form>
          </Card>
          <Card title={t("questions.quizzes")}>
            {!quizzes.data?.length ? (
              <Empty>{t("questions.noQuizzes")}</Empty>
            ) : (
              <div className="space-y-3">
                {quizzes.data.map((z) => (
                  <div key={z.id} className="rounded-lg border border-slate-200 p-3">
                    <div className="flex items-center gap-2">
                      <div className="flex-1">
                        <div className="font-medium">{z.title}</div>
                        <div className="text-xs text-slate-500">{t("questions.count", { count: z._count.questions })}</div>
                      </div>
                      <Button variant="secondary" onClick={() => setAssigning(assigning === z.id ? null : z.id)}>
                        {t("assign.assign")}
                      </Button>
                    </div>
                    {assigning === z.id && (
                      <AssignForm type="QUIZ" refId={z.id} defaultTitle={z.title} classIds={classId ? [classId] : undefined} onDone={() => setAssigning(null)} />
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}

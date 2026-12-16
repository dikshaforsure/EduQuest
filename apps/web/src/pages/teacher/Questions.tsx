import { OutcomeTags } from "../../components/OutcomeTags";
import { useTranslation } from "react-i18next";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, qs } from "../../api";
import type { Question, Quiz } from "../../types";
import { Badge, Button, Card, Empty, ErrorText, Field, IconButton, Input, PageHeader, Skeleton, Textarea, cx, useConfirm } from "../../components/ui";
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
  const [confirm, confirmDialog] = useConfirm();

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const byChapter = Object.entries(
    (approved.data ?? []).reduce<Record<string, Question[]>>((acc, q) => ((acc[q.chapter] ??= []).push(q), acc), {}),
  );

  return (
    <>
      <PageHeader title={t("nav.questions")} subtitle={t("questions.subtitle")} action={<SubjectPicker value={subjectId} onChange={setSubjectId} />} />
      <div className="grid gap-8 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:gap-6">
        <section aria-labelledby="bank" className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 id="bank" className="text-lg font-semibold">{t("questions.bank", { count: approved.data?.length ?? 0 })}</h2>
            <Button variant={showManual ? "secondary" : "primary"} onClick={() => setShowManual(!showManual)} aria-expanded={showManual}>
              {showManual ? t("common.close") : t("questions.write")}
            </Button>
          </div>
          {showManual && (
            <form
              className="mb-6 space-y-4 rounded-xl border border-seam bg-surface p-4 sm:p-5"
              onSubmit={(e) => {
                e.preventDefault();
                addQ.mutate();
              }}
            >
              <Field label={t("gameRepo.chapter")}>
                <Input value={manual.chapter} onChange={(e) => setManual({ ...manual, chapter: e.target.value })} required />
              </Field>
              <Field label={t("questions.question")}>
                <Textarea rows={2} value={manual.prompt} onChange={(e) => setManual({ ...manual, prompt: e.target.value })} required />
              </Field>
              <fieldset className="space-y-3">
                <legend className="mb-2 text-sm text-ink-muted">{t("questions.correctHint")}</legend>
                {manual.options.map((o, i) => {
                  const letter = String.fromCharCode(65 + i);
                  return (
                    <div key={i} className="flex items-end gap-3">
                      <input
                        type="radio"
                        name="correct"
                        checked={manual.correctIndex === i}
                        onChange={() => setManual({ ...manual, correctIndex: i })}
                        aria-label={t("questions.correctIs", { letter })}
                        className="mb-3 size-5 shrink-0 accent-action"
                      />
                      <div className="min-w-0 flex-1">
                        <Field label={t("questions.option", { letter })}>
                          <Input value={o} onChange={(e) => setManual({ ...manual, options: manual.options.map((x, j) => (j === i ? e.target.value : x)) })} required />
                        </Field>
                      </div>
                    </div>
                  );
                })}
              </fieldset>
              <Field label={t("questions.explanationHint")}>
                <Textarea rows={2} value={manual.explanation} onChange={(e) => setManual({ ...manual, explanation: e.target.value })} />
              </Field>
              <ErrorText error={addQ.error} />
              <Button busy={addQ.isPending}>{t("questions.addToBank")}</Button>
            </form>
          )}
          {approved.isLoading ? (
            <Skeleton className="h-48 rounded-xl" />
          ) : !byChapter.length ? (
            <Empty>{t("questions.empty")}</Empty>
          ) : (
            <div className="space-y-6">
              {byChapter.map(([chapter, qs_]) => (
                <div key={chapter}>
                  <h3 className="mb-2 text-sm font-semibold text-ink-muted" style={{ fontFamily: "var(--font-sans)" }}>{chapter}</h3>
                  <ul className="divide-y divide-seam rounded-xl border border-seam bg-surface">
                    {qs_.map((q) => {
                      const cb = `pick-${q.id}`;
                      return (
                        <li key={q.id} className={cx("flex gap-3 px-4 py-3 transition-colors duration-150", picked.includes(q.id) && "bg-action-tint")}>
                          <input id={cb} type="checkbox" checked={picked.includes(q.id)} onChange={() => toggle(q.id)} className="mt-1 size-5 shrink-0 accent-action" />
                          <div className="min-w-0 flex-1">
                            <label htmlFor={cb} className="block cursor-pointer font-semibold text-pretty">{q.prompt}</label>
                            <OutcomeTags tags={q.outcomes} />
                            <p className="mt-1 text-sm text-ink-muted">{t("questions.answer", { answer: q.options[q.correctIndex] })}</p>
                            <p className="mt-1.5 flex flex-wrap gap-1.5 empty:hidden">
                              {q.irtB !== null && q.irtN >= 20 && (
                                <Badge tone={q.irtB < -0.5 ? "green" : q.irtB > 0.5 ? "amber" : "slate"}>
                                  {q.irtB < -0.5 ? t("difficulty.easy") : q.irtB > 0.5 ? t("difficulty.hard") : t("difficulty.medium")}
                                </Badge>
                              )}
                              {q.origin === "AI" && <Badge tone="indigo">AI</Badge>}
                            </p>
                          </div>
                          <IconButton
                            icon="trash"
                            label={t("questions.deleteNamed", { name: q.prompt.slice(0, 60) })}
                            className="shrink-0 text-ink-muted hover:bg-late-tint hover:text-late"
                            onClick={async () => {
                              if (await confirm({ title: t("questions.confirmDelete"), body: q.prompt, confirmLabel: t("common.delete") })) delQ.mutate(q.id);
                            }}
                          />
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="space-y-8 xl:sticky xl:top-6 xl:self-start">
          <Card title={t("questions.build")}>
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                createQuiz.mutate();
              }}
            >
              <Field label={t("questions.quizTitle")}>
                <Input value={quizTitle} onChange={(e) => setQuizTitle(e.target.value)} placeholder={t("questions.quizPlaceholder")} required />
              </Field>
              <p className="text-sm text-ink-muted" aria-live="polite">{t("questions.selected", { count: picked.length })}</p>
              <ErrorText error={createQuiz.error} />
              <Button busy={createQuiz.isPending} disabled={!picked.length}>{t("questions.create")}</Button>
            </form>
          </Card>
          <section aria-labelledby="quizzes">
            <h2 id="quizzes" className="mb-3 text-lg font-semibold">{t("questions.quizzes")}</h2>
            {!quizzes.data?.length ? (
              <Empty>{t("questions.noQuizzes")}</Empty>
            ) : (
              <ul className="divide-y divide-seam rounded-xl border border-seam bg-surface">
                {quizzes.data.map((z) => (
                  <li key={z.id} className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">{z.title}</p>
                        <p className="text-sm text-ink-muted">{t("questions.count", { count: z._count.questions })}</p>
                      </div>
                      <Button variant="secondary" onClick={() => setAssigning(assigning === z.id ? null : z.id)} aria-expanded={assigning === z.id}>
                        {t("assign.assign")}
                      </Button>
                    </div>
                    {assigning === z.id && (
                      <AssignForm type="QUIZ" refId={z.id} defaultTitle={z.title} classIds={classId ? [classId] : undefined} onDone={() => setAssigning(null)} />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
      {confirmDialog}
    </>
  );
}

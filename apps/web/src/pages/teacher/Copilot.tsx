import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, qs } from "../../api";
import type { DocumentRow, Question } from "../../types";
import { Button, Card, Empty, ErrorText, Field, Input, Notice, PageHeader, Select, Skeleton } from "../../components/ui";
import { SubjectPicker } from "../../components/SubjectPicker";
import { QuestionEditor } from "./QuestionEditor";

interface GenResult {
  created: number;
  rejected: number;
  mode: "claude" | "gemini" | "offline";
}

export function TeacherCopilot() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [subjectId, setSubjectId] = useState("");
  const docs = useQuery({
    queryKey: ["documents", subjectId],
    queryFn: () => api.get<DocumentRow[]>(`/documents${qs({ subjectId })}`),
    enabled: !!subjectId,
  });
  const drafts = useQuery({
    queryKey: ["questions", subjectId, "DRAFT"],
    queryFn: () => api.get<Question[]>(`/questions${qs({ subjectId, status: "DRAFT" })}`),
    enabled: !!subjectId,
  });
  const [form, setForm] = useState({ documentId: "", chapter: "", count: "5", difficulty: "medium" });
  const gen = useMutation({
    mutationFn: () =>
      api.post<GenResult>("/ai/generate-questions", {
        subjectId,
        documentId: form.documentId || undefined,
        chapter: form.chapter,
        count: Number(form.count),
        difficulty: form.difficulty,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["questions"] }),
  });
  const ready = docs.data?.filter((d) => d.status === "READY") ?? [];

  return (
    <>
      <PageHeader
        title={t("nav.copilot")}
        subtitle={t("copilot.subtitle")}
        action={<SubjectPicker value={subjectId} onChange={setSubjectId} />}
      />
      <Card title={t("copilot.generate")} className="mb-8">
        {!ready.length ? (
          <Empty>{t("copilot.noDocs")}</Empty>
        ) : (
          <form
            className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[1.2fr_1.3fr_0.7fr_0.8fr_auto]"
            onSubmit={(e) => {
              e.preventDefault();
              gen.mutate();
            }}
          >
            <Field label={t("copilot.fromDoc")}>
              <Select value={form.documentId} onChange={(e) => setForm({ ...form, documentId: e.target.value })}>
                <option value="">{t("copilot.allDocs")}</option>
                {ready.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t("gameRepo.chapter")} hint={t("copilot.chapterHint")}>
              <Input placeholder={t("copilot.chapterPlaceholder")} value={form.chapter} onChange={(e) => setForm({ ...form, chapter: e.target.value })} required />
            </Field>
            <Field label={t("copilot.howMany")}>
              <Select value={form.count} onChange={(e) => setForm({ ...form, count: e.target.value })}>
                {[3, 5, 8, 10, 15].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </Select>
            </Field>
            <Field label={t("copilot.difficulty")}>
              <Select value={form.difficulty} onChange={(e) => setForm({ ...form, difficulty: e.target.value })}>
                <option value="easy">{t("difficulty.easy")}</option>
                <option value="medium">{t("difficulty.medium")}</option>
                <option value="hard">{t("difficulty.hard")}</option>
              </Select>
            </Field>
            <div className="flex items-start sm:col-span-2 xl:col-span-1 xl:pt-[1.625rem]">
              <Button busy={gen.isPending}>{gen.isPending ? t("copilot.generating") : t("copilot.generateDrafts")}</Button>
            </div>
            <div className="space-y-2 empty:hidden sm:col-span-2 xl:col-span-5">
              <ErrorText error={gen.error} />
              {gen.data && !gen.isPending && (
                <Notice>
                  {t("copilot.created", { count: gen.data.created })}
                  {gen.data.rejected > 0 && ` ${t("copilot.discarded", { count: gen.data.rejected })}`}{" "}
                  <span className="font-semibold">{gen.data.mode === "offline" ? t("copilot.offline") : gen.data.mode === "claude" ? "Claude" : "Gemini"}</span>
                </Notice>
              )}
            </div>
          </form>
        )}
      </Card>
      <section aria-labelledby="drafts">
        <h2 id="drafts" className="mb-3 text-lg font-semibold">{t("copilot.drafts", { count: drafts.data?.length ?? 0 })}</h2>
        {drafts.isLoading ? (
          <Skeleton className="h-40 rounded-xl" />
        ) : drafts.isError ? (
          <div className="space-y-3">
            <ErrorText error={drafts.error} />
            <Button variant="secondary" onClick={() => drafts.refetch()}>{t("common.retry")}</Button>
          </div>
        ) : !drafts.data?.length ? (
          <Empty>{t("copilot.noDrafts")}</Empty>
        ) : (
          <ul className="divide-y divide-seam rounded-xl border border-seam bg-surface">
            {drafts.data.map((q) => (
              <QuestionEditor key={q.id} q={q} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

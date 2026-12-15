import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, qs } from "../../api";
import type { DocumentRow, Question } from "../../types";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, PageHeader, Select } from "../../components/ui";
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
      <Card title={t("copilot.generate")} className="mb-6">
        {!ready.length ? (
          <Empty>{t("copilot.noDocs")}</Empty>
        ) : (
          <form
            className="grid gap-3 md:grid-cols-5"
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
            <div className="flex items-end">
              <Button disabled={gen.isPending}>{gen.isPending ? t("copilot.generating") : t("copilot.generateDrafts")}</Button>
            </div>
            <div className="md:col-span-5">
              <ErrorText error={gen.error} />
              {gen.data && (
                <p className="text-sm text-slate-600">
                  {t("copilot.created", { count: gen.data.created })}
                  {gen.data.rejected > 0 && ` ${t("copilot.discarded", { count: gen.data.rejected })}`}{" "}
                  <Badge tone={gen.data.mode === "offline" ? "amber" : "green"}>{gen.data.mode === "offline" ? t("copilot.offline") : gen.data.mode === "claude" ? "Claude" : "Gemini"}</Badge>
                </p>
              )}
            </div>
          </form>
        )}
      </Card>
      <Card title={t("copilot.drafts", { count: drafts.data?.length ?? 0 })}>
        {!drafts.data?.length ? (
          <Empty>{t("copilot.noDrafts")}</Empty>
        ) : (
          <div className="space-y-3">
            {drafts.data.map((q) => (
              <QuestionEditor key={q.id} q={q} />
            ))}
          </div>
        )}
      </Card>
    </>
  );
}

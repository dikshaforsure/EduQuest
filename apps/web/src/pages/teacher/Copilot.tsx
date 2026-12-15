import { useState } from "react";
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
        title="AI Copilot"
        subtitle="Generate practice questions from your own uploaded material. Nothing reaches students until you approve it."
        action={<SubjectPicker value={subjectId} onChange={setSubjectId} />}
      />
      <Card title="Generate questions" className="mb-6">
        {!ready.length ? (
          <Empty>Upload a PDF in Documents first. Questions are generated only from your material.</Empty>
        ) : (
          <form
            className="grid gap-3 md:grid-cols-5"
            onSubmit={(e) => {
              e.preventDefault();
              gen.mutate();
            }}
          >
            <Field label="From document">
              <Select value={form.documentId} onChange={(e) => setForm({ ...form, documentId: e.target.value })}>
                <option value="">All documents</option>
                {ready.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Chapter / topic" hint="Used to find passages and to track mastery">
              <Input placeholder="Acids, bases and neutral substances" value={form.chapter} onChange={(e) => setForm({ ...form, chapter: e.target.value })} required />
            </Field>
            <Field label="How many">
              <Select value={form.count} onChange={(e) => setForm({ ...form, count: e.target.value })}>
                {[3, 5, 8, 10, 15].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </Select>
            </Field>
            <Field label="Difficulty">
              <Select value={form.difficulty} onChange={(e) => setForm({ ...form, difficulty: e.target.value })}>
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </Select>
            </Field>
            <div className="flex items-end">
              <Button disabled={gen.isPending}>{gen.isPending ? "Generating…" : "Generate drafts"}</Button>
            </div>
            <div className="md:col-span-5">
              <ErrorText error={gen.error} />
              {gen.data && (
                <p className="text-sm text-slate-600">
                  Created {gen.data.created} draft{gen.data.created === 1 ? "" : "s"}
                  {gen.data.rejected > 0 && `, discarded ${gen.data.rejected} that failed validation or were duplicates`}.{" "}
                  <Badge tone={gen.data.mode === "offline" ? "amber" : "green"}>{{ claude: "Claude", gemini: "Gemini", offline: "Offline engine" }[gen.data.mode]}</Badge>
                </p>
              )}
            </div>
          </form>
        )}
      </Card>
      <Card title={`Drafts to review (${drafts.data?.length ?? 0})`}>
        {!drafts.data?.length ? (
          <Empty>No drafts waiting. Generated questions appear here for review.</Empty>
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

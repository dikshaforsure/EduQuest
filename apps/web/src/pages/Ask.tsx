import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../api";
import type { AskResponse } from "../types";
import { Badge, Button, Card, ErrorText, PageHeader, Textarea } from "../components/ui";
import { SubjectPicker } from "../components/SubjectPicker";
import { Feedback } from "../components/Feedback";

export function Ask() {
  const [subjectId, setSubjectId] = useState("");
  const { t } = useTranslation();
  const [question, setQuestion] = useState("");
  const [history, setHistory] = useState<{ q: string; r: AskResponse }[]>([]);
  const ask = useMutation({
    mutationFn: () => api.post<AskResponse>("/ai/ask", { subjectId, question }),
    onSuccess: (r) => {
      setHistory((h) => [{ q: question, r }, ...h]);
      setQuestion("");
    },
  });

  return (
    <>
      <PageHeader
        title={t("nav.ask")}
        subtitle={t("ask.subtitle")}
        action={<SubjectPicker value={subjectId} onChange={setSubjectId} />}
      />
      <Card className="mb-6 max-w-3xl">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            ask.mutate();
          }}
        >
          <Textarea rows={3} maxLength={500} placeholder={t("ask.placeholder")} value={question} onChange={(e) => setQuestion(e.target.value)} required />
          <div className="flex items-center gap-3">
            <Button disabled={ask.isPending || !subjectId || question.trim().length < 3}>{ask.isPending ? t("ask.thinking") : t("ask.ask")}</Button>
            <span className="text-xs text-slate-400">{question.length}/500</span>
          </div>
          <ErrorText error={ask.error} />
        </form>
      </Card>
      <div className="max-w-3xl space-y-4">
        {history.map(({ q, r }, i) => (
          <Card key={i}>
            <p className="mb-2 text-sm font-semibold text-slate-700">{t("ask.q", { q })}</p>
            <p className={r.grounded ? "text-slate-800" : "text-slate-500 italic"}>{r.answer}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {r.citations.map((c) => (
                <Badge key={c.chunkId} tone="indigo">
                  {c.documentId ? (
                    <a href={`/api/documents/${c.documentId}/file#page=${c.page}`} target="_blank" rel="noreferrer" className="hover:underline">
                      📄 {t("common.cite", { title: c.documentTitle, page: c.page })}
                    </a>
                  ) : (
                    <>📄 {t("common.cite", { title: c.documentTitle, page: c.page })}</>
                  )}
                </Badge>
              ))}
              <span className="ml-auto text-xs text-slate-400">
                {r.mode === "offline" ? t("ask.offline") : t("ask.answeredBy", { model: r.mode === "claude" ? "Claude" : "Gemini" })}
                {r.cached && ` · ${t("ask.cached")}`}
              </span>
              <Feedback traceId={r.traceId} />
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}

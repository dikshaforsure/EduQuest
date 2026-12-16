import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../api";
import type { AskResponse } from "../types";
import { Button, ErrorText, Field, PageHeader, Skeleton, Spinner, Textarea, cx } from "../components/ui";
import { Icon } from "../components/icons";
import { SubjectPicker } from "../components/SubjectPicker";
import { Feedback } from "../components/Feedback";

/**
 * Ask the Syllabus (UI redesign, Operate). A labelled question box; the newest answer first, with
 * the pages it came from as links. Answers not found in the material are marked as such.
 */
export function Ask() {
  const [subjectId, setSubjectId] = useState("");
  const { t } = useTranslation();
  const [question, setQuestion] = useState("");
  const [history, setHistory] = useState<{ id: string; q: string; r: AskResponse }[]>([]);
  const ask = useMutation({
    mutationFn: () => api.post<AskResponse>("/ai/ask", { subjectId, question }),
    onSuccess: (r) => {
      setHistory((h) => [{ id: r.traceId ?? `${Date.now()}`, q: question, r }, ...h]);
      setQuestion("");
    },
  });

  return (
    <>
      <PageHeader title={t("nav.ask")} subtitle={t("ask.subtitle")} action={<SubjectPicker value={subjectId} onChange={setSubjectId} />} />
      <form
        className="max-w-2xl space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          ask.mutate();
        }}
      >
        <Field label={t("ask.label")}>
          <Textarea rows={3} maxLength={500} placeholder={t("ask.placeholder")} value={question} onChange={(e) => setQuestion(e.target.value)} required />
        </Field>
        <div className="flex items-center justify-between gap-3">
          <Button busy={ask.isPending} disabled={!subjectId || question.trim().length < 3}>
            {ask.isPending ? t("ask.thinking") : t("ask.ask")}
          </Button>
          <span className="text-sm text-ink-muted tabular-nums">{question.length}/500</span>
        </div>
        <ErrorText error={ask.error} />
      </form>

      <div aria-live="polite" className="mt-8 max-w-2xl">
        {ask.isPending && (
          <div className="mb-4 space-y-3 rounded-xl border border-seam bg-surface p-5">
            <p className="flex items-center gap-2 font-semibold">
              <Spinner className="text-action" />
              {t("ask.thinking")}
            </p>
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        )}
        <ol className="space-y-4">
          {history.map(({ id, q, r }) => (
            <li key={id} className="rounded-xl border border-seam bg-surface p-5">
              <h2 className="mb-2 text-base font-semibold text-pretty" style={{ fontFamily: "var(--font-sans)" }}>
                {t("ask.q", { q })}
              </h2>
              {r.grounded ? (
                <p className="text-pretty whitespace-pre-line">{r.answer}</p>
              ) : (
                <p className="flex gap-2 text-ink-muted">
                  <Icon name="info" size={18} className="mt-0.5 shrink-0" />
                  <span className="whitespace-pre-line">{r.answer}</span>
                </p>
              )}
              {r.citations.length > 0 && (
                <ul className="mt-3 flex flex-wrap gap-2">
                  {r.citations.map((c) => {
                    const label = t("common.cite", { title: c.documentTitle, page: c.page });
                    const chip = "inline-flex min-h-9 items-center gap-1.5 rounded-md bg-action-tint px-2.5 text-sm font-semibold text-action";
                    return (
                      <li key={c.chunkId}>
                        {c.documentId ? (
                          <a href={`/api/documents/${c.documentId}/file#page=${c.page}`} target="_blank" rel="noreferrer" className={cx(chip, "hover:underline")}>
                            <Icon name="page" size={16} />
                            {label}
                          </a>
                        ) : (
                          <span className={chip}>
                            <Icon name="page" size={16} />
                            {label}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-seam pt-3 text-sm text-ink-muted">
                <span>
                  {r.mode === "offline" ? t("ask.offline") : t("ask.answeredBy", { model: r.mode === "claude" ? "Claude" : "Gemini" })}
                  {r.cached && `, ${t("ask.cached")}`}
                </span>
                <Feedback traceId={r.traceId} />
              </div>
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api";
import type { Question } from "../../types";
import { Badge, Button, ErrorText, Field, Input, Textarea, cx } from "../../components/ui";
import { Icon } from "../../components/icons";

interface ChunkView {
  id: string;
  page: number;
  text: string;
  document: { title: string };
}

/** Review card for one question: edit, approve or reject, and inspect the source passage it came from. */
export function QuestionEditor({ q }: { q: Question }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState(q);
  const [showSource, setShowSource] = useState(false);
  const source = useQuery({
    queryKey: ["chunk", q.sourceChunkIds[0]],
    queryFn: () => api.get<ChunkView>(`/ai/chunks/${q.sourceChunkIds[0]}`),
    enabled: showSource && q.sourceChunkIds.length > 0,
  });
  const save = useMutation({
    mutationFn: (body: Partial<Question>) => api.patch(`/questions/${q.id}`, body),
    onSuccess: () => {
      setEdit(false);
      qc.invalidateQueries({ queryKey: ["questions"] });
    },
  });

  const name = `correct-${q.id}`;
  return (
    <li className="px-4 py-4 sm:px-5">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Badge tone={q.status === "APPROVED" ? "green" : q.status === "REJECTED" ? "rose" : "amber"}>{t(`editor.status.${q.status}`)}</Badge>
        {q.origin === "AI" && <Badge tone="indigo">{t("editor.aiDraft")}</Badge>}
        <span className="text-sm text-ink-muted">{q.chapter}</span>
      </div>
      {edit ? (
        <div className="space-y-4">
          <Field label={t("questions.question")}>
            <Textarea rows={2} value={draft.prompt} onChange={(e) => setDraft({ ...draft, prompt: e.target.value })} />
          </Field>
          <fieldset className="space-y-3">
            <legend className="mb-2 text-sm text-ink-muted">{t("questions.correctHint")}</legend>
            {draft.options.map((o, i) => {
              const letter = String.fromCharCode(65 + i);
              return (
                <div key={i} className="flex items-end gap-3">
                  <input
                    type="radio"
                    name={name}
                    checked={draft.correctIndex === i}
                    onChange={() => setDraft({ ...draft, correctIndex: i })}
                    aria-label={t("questions.correctIs", { letter })}
                    className="mb-3 size-5 shrink-0 accent-action"
                  />
                  <div className="min-w-0 flex-1">
                    <Field label={t("questions.option", { letter })}>
                      <Input value={o} onChange={(e) => setDraft({ ...draft, options: draft.options.map((x, j) => (j === i ? e.target.value : x)) })} />
                    </Field>
                  </div>
                </div>
              );
            })}
          </fieldset>
          <Field label={t("editor.explanation")}>
            <Textarea rows={2} value={draft.explanation} onChange={(e) => setDraft({ ...draft, explanation: e.target.value })} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button
              busy={save.isPending}
              onClick={() => save.mutate({ prompt: draft.prompt, options: draft.options, correctIndex: draft.correctIndex, explanation: draft.explanation })}
            >
              {t("common.save")}
            </Button>
            <Button variant="ghost" onClick={() => setEdit(false)}>
              {t("common.cancel")}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <p className="mb-2 font-semibold text-pretty">{q.prompt}</p>
          <ol className="mb-2 space-y-1">
            {q.options.map((o, i) => (
              <li key={i} className={cx("flex flex-wrap items-baseline gap-x-2 rounded-md px-2 py-1", i === q.correctIndex && "bg-done-tint")}>
                <span className="font-bold text-ink-muted">{String.fromCharCode(65 + i)}</span>
                <span className={cx("flex-1", i === q.correctIndex && "font-semibold")}>{o}</span>
                {i === q.correctIndex && (
                  <span className="inline-flex items-center gap-1 text-sm font-semibold text-done">
                    <Icon name="check" size={16} />
                    {t("questions.correct")}
                  </span>
                )}
              </li>
            ))}
          </ol>
          {q.explanation && <p className="text-ink-muted">{q.explanation}</p>}
        </>
      )}
      {showSource && source.data && (
        <blockquote className="mt-3 rounded-md border border-seam bg-sunk p-3 text-sm text-ink">
          <p className="mb-1 font-semibold">{t("editor.source", { title: source.data.document.title, page: source.data.page })}</p>
          {source.data.text}
        </blockquote>
      )}
      <div className="mt-2 empty:hidden">
        <ErrorText error={save.error} />
      </div>
      {!edit && (
        <div className="mt-3 flex flex-wrap gap-2">
          {q.status !== "APPROVED" && <Button onClick={() => save.mutate({ status: "APPROVED" })}>{t("editor.approve")}</Button>}
          {q.status !== "REJECTED" && (
            <Button variant="secondary" onClick={() => save.mutate({ status: "REJECTED" })}>
              {t("editor.reject")}
            </Button>
          )}
          <Button variant="ghost" onClick={() => setEdit(true)}>
            {t("editor.edit")}
          </Button>
          {q.sourceChunkIds.length > 0 && (
            <Button variant="ghost" onClick={() => setShowSource(!showSource)} aria-expanded={showSource}>
              {showSource ? t("editor.hideSource") : t("editor.viewSource")}
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

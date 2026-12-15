import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api";
import type { Question } from "../../types";
import { Badge, Button, ErrorText, Input, Textarea } from "../../components/ui";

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

  return (
    <div className="rounded-lg border border-slate-200 p-4">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Badge tone={q.status === "APPROVED" ? "green" : q.status === "REJECTED" ? "rose" : "amber"}>{t(`editor.status.${q.status}`)}</Badge>
        {q.origin === "AI" && <Badge tone="indigo">{t("editor.aiDraft")}</Badge>}
        <span className="text-xs text-slate-500">{q.chapter}</span>
      </div>
      {edit ? (
        <div className="space-y-2">
          <Textarea rows={2} value={draft.prompt} onChange={(e) => setDraft({ ...draft, prompt: e.target.value })} />
          {draft.options.map((o, i) => (
            <div key={i} className="flex items-center gap-2">
              <input type="radio" checked={draft.correctIndex === i} onChange={() => setDraft({ ...draft, correctIndex: i })} title={t("questions.correct")} />
              <Input value={o} onChange={(e) => setDraft({ ...draft, options: draft.options.map((x, j) => (j === i ? e.target.value : x)) })} />
            </div>
          ))}
          <Textarea rows={2} placeholder={t("editor.explanation")} value={draft.explanation} onChange={(e) => setDraft({ ...draft, explanation: e.target.value })} />
          <div className="flex gap-2">
            <Button
              onClick={() =>
                save.mutate({ prompt: draft.prompt, options: draft.options, correctIndex: draft.correctIndex, explanation: draft.explanation })
              }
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
          <p className="mb-2 font-medium">{q.prompt}</p>
          <ol className="mb-2 space-y-1 text-sm">
            {q.options.map((o, i) => (
              <li key={i} className={i === q.correctIndex ? "font-semibold text-emerald-700" : "text-slate-700"}>
                {String.fromCharCode(65 + i)}. {o} {i === q.correctIndex && "✓"}
              </li>
            ))}
          </ol>
          {q.explanation && <p className="text-sm text-slate-500">{q.explanation}</p>}
        </>
      )}
      {showSource && source.data && (
        <blockquote className="mt-3 border-l-4 border-indigo-200 bg-indigo-50/50 p-3 text-xs text-slate-600">
          <div className="mb-1 font-medium">
            {t("editor.source", { title: source.data.document.title, page: source.data.page })}
          </div>
          {source.data.text}
        </blockquote>
      )}
      <ErrorText error={save.error} />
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
            <Button variant="ghost" onClick={() => setShowSource(!showSource)}>
              {showSource ? t("editor.hideSource") : t("editor.viewSource")}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

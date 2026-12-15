import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { api } from "../api";
import type { AskResponse } from "../types";
import { Badge, Button, Card, ErrorText, PageHeader, Textarea } from "../components/ui";
import { SubjectPicker } from "../components/SubjectPicker";
import { Feedback } from "../components/Feedback";

export function Ask() {
  const [subjectId, setSubjectId] = useState("");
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
        title="Ask the Syllabus"
        subtitle="Answers come only from material your teachers uploaded, with the page they came from."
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
          <Textarea rows={3} maxLength={500} placeholder="e.g. What colour does litmus turn in an acid?" value={question} onChange={(e) => setQuestion(e.target.value)} required />
          <div className="flex items-center gap-3">
            <Button disabled={ask.isPending || !subjectId || question.trim().length < 3}>{ask.isPending ? "Thinking…" : "Ask"}</Button>
            <span className="text-xs text-slate-400">{question.length}/500</span>
          </div>
          <ErrorText error={ask.error} />
        </form>
      </Card>
      <div className="max-w-3xl space-y-4">
        {history.map(({ q, r }, i) => (
          <Card key={i}>
            <p className="mb-2 text-sm font-semibold text-slate-700">Q: {q}</p>
            <p className={r.grounded ? "text-slate-800" : "text-slate-500 italic"}>{r.answer}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {r.citations.map((c) => (
                <Badge key={c.chunkId} tone="indigo">
                  {c.documentId ? (
                    <a href={`/api/documents/${c.documentId}/file#page=${c.page}`} target="_blank" rel="noreferrer" className="hover:underline">
                      📄 {c.documentTitle}, p.{c.page}
                    </a>
                  ) : (
                    <>📄 {c.documentTitle}, p.{c.page}</>
                  )}
                </Badge>
              ))}
              <span className="ml-auto text-xs text-slate-400">
                {{ claude: "Answered by Claude", gemini: "Answered by Gemini", offline: "Offline answer (quoted from material)" }[r.mode]}
                {r.cached && " · reused answer"}
              </span>
              <Feedback traceId={r.traceId} />
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}

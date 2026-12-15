import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, qs } from "../../api";
import type { DocumentRow } from "../../types";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, PageHeader, Select } from "../../components/ui";
import { SubjectPicker } from "../../components/SubjectPicker";

const TYPES: Record<string, string> = { SYLLABUS: "Syllabus", NOTES: "Notes", QUESTION_PAPER: "Question paper", OTHER: "Other" };

export function TeacherDocuments() {
  const qc = useQueryClient();
  const [subjectId, setSubjectId] = useState("");
  const docs = useQuery({
    queryKey: ["documents", subjectId],
    queryFn: () => api.get<DocumentRow[]>(`/documents${qs({ subjectId })}`),
    enabled: !!subjectId,
    // Poll while anything is still being processed.
    refetchInterval: (q) => (q.state.data?.some((d) => d.status === "PROCESSING") ? 2000 : false),
  });
  const fileRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [type, setType] = useState("NOTES");
  const refresh = () => qc.invalidateQueries({ queryKey: ["documents"] });

  const upload = useMutation({
    mutationFn: () => {
      const file = fileRef.current?.files?.[0];
      if (!file) throw new Error("Choose a PDF file");
      if (file.size > 15 * 1024 * 1024) throw new Error("PDF must be under 15 MB");
      const fd = new FormData();
      fd.append("subjectId", subjectId);
      fd.append("title", title || file.name.replace(/\.pdf$/i, ""));
      fd.append("type", type);
      fd.append("file", file);
      return api.post("/documents", fd);
    },
    onSuccess: () => {
      setTitle("");
      if (fileRef.current) fileRef.current.value = "";
      refresh();
    },
  });
  const del = useMutation({ mutationFn: (id: string) => api.del(`/documents/${id}`), onSuccess: refresh });
  const reindex = useMutation({ mutationFn: (id: string) => api.post(`/documents/${id}/reindex`), onSuccess: refresh });

  return (
    <>
      <PageHeader
        title="Documents"
        subtitle="Upload syllabus, notes and question papers. They become the knowledge base for Ask the Syllabus and the AI Copilot."
        action={<SubjectPicker value={subjectId} onChange={setSubjectId} />}
      />
      <Card title="Upload a PDF" className="mb-6">
        <form
          className="grid gap-3 md:grid-cols-4"
          onSubmit={(e) => {
            e.preventDefault();
            upload.mutate();
          }}
        >
          <Field label="PDF file" hint="Up to 15 MB. Scanned pages (English or Tamil) are read with OCR, which takes longer.">
            <input ref={fileRef} type="file" accept="application/pdf" className="text-sm" required />
          </Field>
          <Field label="Title">
            <Input placeholder="e.g. Chapter 2 notes" value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label="Type">
            <Select value={type} onChange={(e) => setType(e.target.value)}>
              {Object.entries(TYPES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
          <div className="flex items-end">
            <Button disabled={upload.isPending || !subjectId}>{upload.isPending ? "Uploading…" : "Upload"}</Button>
          </div>
          <div className="md:col-span-4">
            <ErrorText error={upload.error} />
          </div>
        </form>
      </Card>
      <Card title="Uploaded documents">
        {!docs.data?.length ? (
          <Empty>No documents for this subject yet.</Empty>
        ) : (
          <div className="divide-y divide-slate-100">
            {docs.data.map((d) => (
              <div key={d.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="flex-1">
                  <div className="font-medium">{d.title}</div>
                  <div className="text-xs text-slate-500">
                    {TYPES[d.type]} · {new Date(d.createdAt).toLocaleString()}
                    {d.status === "READY" && ` · ${d.pages} pages, ${d._count.chunks} passages indexed`}
                    {d.status === "READY" && d.ocrPages > 0 && ` · ${d.ocrPages} read from scans (OCR), so check spellings`}
                  </div>
                  {d.error && <div className={`mt-1 text-xs ${d.status === "FAILED" ? "text-rose-600" : "text-amber-700"}`}>{d.error}</div>}
                </div>
                <Badge tone={d.status === "READY" ? "green" : d.status === "FAILED" ? "rose" : "amber"}>
                  {d.status === "PROCESSING" ? "Processing…" : d.status === "READY" ? "Ready" : "Failed"}
                </Badge>
                {d.status === "FAILED" && (
                  <Button variant="secondary" onClick={() => reindex.mutate(d.id)}>
                    Retry
                  </Button>
                )}
                <a href={`/api/documents/${d.id}/file`} target="_blank" rel="noreferrer" className="text-sm font-medium text-indigo-600 hover:underline">
                  Open
                </a>
                <Button variant="ghost" onClick={() => confirm(`Delete ${d.title}?`) && del.mutate(d.id)}>
                  Delete
                </Button>
              </div>
            ))}
          </div>
        )}
        <ErrorText error={del.error} />
      </Card>
    </>
  );
}

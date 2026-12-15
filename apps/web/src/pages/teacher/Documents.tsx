import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { fmtDate } from "../../i18n";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, qs } from "../../api";
import type { DocumentRow } from "../../types";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, PageHeader, Select } from "../../components/ui";
import { SubjectPicker } from "../../components/SubjectPicker";

const TYPES = ["SYLLABUS", "NOTES", "QUESTION_PAPER", "OTHER"] as const;
type DocType = (typeof TYPES)[number];

export function TeacherDocuments() {
  const { t } = useTranslation();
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
      if (!file) throw new Error(t("docs.choosePdf"));
      if (file.size > 15 * 1024 * 1024) throw new Error(t("docs.tooBig"));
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
        title={t("nav.documents")}
        subtitle={t("docs.subtitle")}
        action={<SubjectPicker value={subjectId} onChange={setSubjectId} />}
      />
      <Card title={t("docs.upload")} className="mb-6">
        <form
          className="grid gap-3 md:grid-cols-4"
          onSubmit={(e) => {
            e.preventDefault();
            upload.mutate();
          }}
        >
          <Field label={t("docs.file")} hint={t("docs.fileHint")}>
            <input ref={fileRef} type="file" accept="application/pdf" className="text-sm" required />
          </Field>
          <Field label={t("common.title")}>
            <Input placeholder={t("docs.titlePlaceholder")} value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label={t("docs.type")}>
            <Select value={type} onChange={(e) => setType(e.target.value)}>
              {TYPES.map((k) => (
                <option key={k} value={k}>
                  {t(`docs.types.${k}`)}
                </option>
              ))}
            </Select>
          </Field>
          <div className="flex items-end">
            <Button disabled={upload.isPending || !subjectId}>{upload.isPending ? t("docs.uploading") : t("docs.uploadButton")}</Button>
          </div>
          <div className="md:col-span-4">
            <ErrorText error={upload.error} />
          </div>
        </form>
      </Card>
      <Card title={t("docs.uploaded")}>
        {!docs.data?.length ? (
          <Empty>{t("docs.empty")}</Empty>
        ) : (
          <div className="divide-y divide-slate-100">
            {docs.data.map((d) => (
              <div key={d.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="flex-1">
                  <div className="font-medium">{d.title}</div>
                  <div className="text-xs text-slate-500">
                    {t(`docs.types.${d.type as DocType}`)} · {fmtDate(d.createdAt)}
                    {d.status === "READY" && ` · ${t("docs.indexed", { pages: d.pages, chunks: d._count.chunks })}`}
                    {d.status === "READY" && d.ocrPages > 0 && ` · ${t("docs.ocr", { count: d.ocrPages })}`}
                  </div>
                  {d.error && <div className={`mt-1 text-xs ${d.status === "FAILED" ? "text-rose-600" : "text-amber-700"}`}>{d.error}</div>}
                </div>
                <Badge tone={d.status === "READY" ? "green" : d.status === "FAILED" ? "rose" : "amber"}>
                  {d.status === "PROCESSING" ? t("docs.processing") : d.status === "READY" ? t("docs.ready") : t("docs.failed")}
                </Badge>
                {d.status === "FAILED" && (
                  <Button variant="secondary" onClick={() => reindex.mutate(d.id)}>
                    {t("common.retry")}
                  </Button>
                )}
                <a href={`/api/documents/${d.id}/file`} target="_blank" rel="noreferrer" className="text-sm font-medium text-indigo-600 hover:underline">
                  {t("common.open")}
                </a>
                <Button variant="ghost" onClick={() => confirm(t("common.confirmDelete", { name: d.title })) && del.mutate(d.id)}>
                  {t("common.delete")}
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

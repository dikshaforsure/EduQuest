import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { fmtDate } from "../../i18n";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, qs } from "../../api";
import type { DocumentRow } from "../../types";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, PageHeader, Select, Skeleton, Spinner, buttonClass, cx, useConfirm } from "../../components/ui";
import { Icon } from "../../components/icons";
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
  const [confirm, confirmDialog] = useConfirm();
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
      <Card title={t("docs.upload")} className="mb-8">
        <form
          className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[1.3fr_1fr_0.8fr_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            upload.mutate();
          }}
        >
          <Field label={t("docs.file")} hint={t("docs.fileHint")}>
            <input ref={fileRef} type="file" accept="application/pdf" required className="block w-full text-sm text-ink-muted file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-md file:border file:border-seam-strong file:bg-surface file:px-4 file:font-semibold file:text-action hover:file:border-action" />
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
          <div className="flex items-start sm:col-span-2 xl:col-span-1 xl:pt-[1.625rem]">
            <Button busy={upload.isPending} disabled={!subjectId}>{upload.isPending ? t("docs.uploading") : t("docs.uploadButton")}</Button>
          </div>
          <div className="empty:hidden sm:col-span-2 xl:col-span-4">
            <ErrorText error={upload.error} />
          </div>
        </form>
      </Card>
      <section aria-labelledby="docs-uploaded">
        <h2 id="docs-uploaded" className="mb-3 text-base font-semibold">{t("docs.uploaded")}</h2>
        {docs.isLoading ? (
          <Skeleton className="h-40 rounded-xl" />
        ) : !docs.data?.length ? (
          <Empty>{t("docs.empty")}</Empty>
        ) : (
          <ul className="divide-y divide-seam rounded-xl border border-seam bg-surface">
            {docs.data.map((d) => (
              <li key={d.id} className="flex flex-col gap-3 px-4 py-4 sm:px-5 lg:flex-row lg:items-center lg:gap-5">
                <div className="flex min-w-0 flex-1 gap-3">
                  <Icon name="page" size={22} className="mt-0.5 shrink-0 text-ink-muted" />
                  <div className="min-w-0">
                    <p className="font-semibold break-words">{d.title}</p>
                    <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-muted">
                      <span>{t(`docs.types.${d.type as DocType}`)}</span>
                      <span>{fmtDate(d.createdAt)}</span>
                      {d.status === "READY" && <span>{t("docs.indexed", { pages: d.pages, chunks: d._count.chunks })}</span>}
                      {d.status === "READY" && d.ocrPages > 0 && <span>{t("docs.ocr", { count: d.ocrPages })}</span>}
                    </p>
                    {d.error && <p className={cx("mt-1 text-sm", d.status === "FAILED" ? "text-late" : "text-turmeric-ink")}>{d.error}</p>}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={d.status === "READY" ? "green" : d.status === "FAILED" ? "rose" : "amber"}>
                    {d.status === "PROCESSING" ? <Spinner className="size-3" /> : <Icon name={d.status === "READY" ? "check" : "alert"} size={14} />}
                    {d.status === "PROCESSING" ? t("docs.processing") : d.status === "READY" ? t("docs.ready") : t("docs.failed")}
                  </Badge>
                  {d.status === "FAILED" && (
                    <Button variant="secondary" onClick={() => reindex.mutate(d.id)}>
                      {t("common.retry")}
                    </Button>
                  )}
                  <a href={`/api/documents/${d.id}/file`} target="_blank" rel="noreferrer" className={buttonClass("ghost")}>
                    {t("common.open")}
                    <Icon name="external" size={16} />
                  </a>
                  <Button
                    variant="ghost"
                    onClick={async () => {
                      if (await confirm({ title: t("common.confirmDelete", { name: d.title }), confirmLabel: t("common.delete") })) del.mutate(d.id);
                    }}
                  >
                    {t("common.delete")}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 empty:hidden">
          <ErrorText error={del.error} />
        </div>
      </section>
      {confirmDialog}
    </>
  );
}

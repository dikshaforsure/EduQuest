import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api";
import type { ClassRow, Subject } from "../../types";
import { Button, Card, Empty, ErrorText, Field, Input, PageHeader, Select, Skeleton, useConfirm } from "../../components/ui";
import { Icon } from "../../components/icons";
import { AiSettings } from "../../components/AiSettings";

export function AdminSchool() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const classes = useQuery({ queryKey: ["classes"], queryFn: () => api.get<ClassRow[]>("/classes") });
  const subjects = useQuery({ queryKey: ["subjects"], queryFn: () => api.get<Subject[]>("/subjects") });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["classes"] });
    qc.invalidateQueries({ queryKey: ["subjects"] });
  };

  const [cls, setCls] = useState({ name: "", grade: "7", board: "CBSE" });
  const addClass = useMutation({
    mutationFn: () => api.post("/classes", { name: cls.name, grade: Number(cls.grade), board: cls.board }),
    onSuccess: () => {
      setCls({ ...cls, name: "" });
      refresh();
    },
  });
  const [sub, setSub] = useState({ classId: "", name: "" });
  const addSubject = useMutation({
    mutationFn: () => api.post("/subjects", sub),
    onSuccess: () => {
      setSub({ ...sub, name: "" });
      refresh();
    },
  });
  const [confirm, confirmDialog] = useConfirm();
  const delClass = useMutation({ mutationFn: (id: string) => api.del(`/classes/${id}`), onSuccess: refresh });
  const delSubject = useMutation({ mutationFn: (id: string) => api.del(`/subjects/${id}`), onSuccess: refresh });

  return (
    <>
      <PageHeader title={t("nav.school")} subtitle={t("school.subtitle")} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={t("school.addClass")}>
          <form
            className="grid gap-4 sm:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              addClass.mutate();
            }}
          >
            <Field label={t("people.name")}>
              <Input placeholder="7-A" value={cls.name} onChange={(e) => setCls({ ...cls, name: e.target.value })} required />
            </Field>
            <Field label={t("common.grade")}>
              <Select value={cls.grade} onChange={(e) => setCls({ ...cls, grade: e.target.value })}>
                {Array.from({ length: 12 }, (_, i) => (
                  <option key={i + 1}>{i + 1}</option>
                ))}
              </Select>
            </Field>
            <Field label={t("common.board")}>
              <Select value={cls.board} onChange={(e) => setCls({ ...cls, board: e.target.value })}>
                <option value="CBSE">CBSE</option>
                <option value="TN">{t("common.boardTN")}</option>
              </Select>
            </Field>
            <div className="space-y-3 sm:col-span-3">
              <ErrorText error={addClass.error} />
              <Button busy={addClass.isPending}>{t("school.addClassButton")}</Button>
            </div>
          </form>
        </Card>
        <Card title={t("school.addSubject")}>
          <form
            className="grid gap-4 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              addSubject.mutate();
            }}
          >
            <Field label={t("people.class")}>
              <Select value={sub.classId} onChange={(e) => setSub({ ...sub, classId: e.target.value })} required>
                <option value="">{t("people.choose")}</option>
                {classes.data?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t("common.subject")}>
              <Input placeholder={t("gameRepo.science")} value={sub.name} onChange={(e) => setSub({ ...sub, name: e.target.value })} required />
            </Field>
            <div className="space-y-3 sm:col-span-2">
              <ErrorText error={addSubject.error} />
              <Button busy={addSubject.isPending}>{t("school.addSubjectButton")}</Button>
            </div>
          </form>
        </Card>
      </div>

      <section aria-labelledby="classes" className="mt-8">
        <h2 id="classes" className="mb-3 text-lg font-semibold">{t("school.classes")}</h2>
        {classes.isLoading ? (
          <Skeleton className="h-40 rounded-xl" />
        ) : classes.isError ? (
          <ErrorText error={classes.error} />
        ) : !classes.data?.length ? (
          <Empty>{t("school.noClasses")}</Empty>
        ) : (
          <ul className="divide-y divide-seam rounded-xl border border-seam bg-surface">
            {classes.data.map((c) => (
              <li key={c.id} className="flex flex-col gap-3 px-4 py-4 sm:px-5 lg:flex-row lg:items-center lg:gap-5">
                <div className="lg:w-56 lg:shrink-0">
                  <p className="font-display text-lg font-bold" style={{ fontStretch: "112.5%" }}>{c.name}</p>
                  <p className="flex flex-wrap gap-x-3 text-sm text-ink-muted">
                    <span>{t("school.grade", { n: c.grade })}</span>
                    <span>{c.board === "TN" ? t("common.boardTN") : "CBSE"}</span>
                    <span>{t("school.students", { count: c._count?.students ?? 0 })}</span>
                  </p>
                </div>
                <ul className="flex flex-1 flex-wrap gap-2">
                  {subjects.data
                    ?.filter((s) => s.classId === c.id)
                    .map((s) => (
                      <li key={s.id} className="inline-flex min-h-11 items-center rounded-md border border-seam-strong bg-surface pl-3 text-sm">
                        {s.name}
                        <button
                          type="button"
                          aria-label={t("school.deleteSubjectNamed", { name: s.name })}
                          title={t("school.deleteSubject")}
                          className="grid size-11 shrink-0 place-items-center rounded-md text-ink-muted hover:bg-late-tint hover:text-late"
                          onClick={async () => {
                            if (await confirm({ title: t("school.confirmSubject", { name: s.name }), confirmLabel: t("common.delete") })) delSubject.mutate(s.id);
                          }}
                        >
                          <Icon name="close" size={16} />
                        </button>
                      </li>
                    ))}
                </ul>
                <Button
                  variant="ghost"
                  className="self-start lg:self-center"
                  onClick={async () => {
                    if (await confirm({ title: t("school.confirmClass", { name: c.name }), confirmLabel: t("common.delete") })) delClass.mutate(c.id);
                  }}
                >
                  {t("common.delete")}
                </Button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 empty:hidden">
          <ErrorText error={delClass.error ?? delSubject.error} />
        </div>
      </section>
      <div className="mt-8 max-w-2xl">
        <AiSettings />
      </div>
      {confirmDialog}
    </>
  );
}

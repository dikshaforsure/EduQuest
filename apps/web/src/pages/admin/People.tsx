import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api, qs } from "../../api";
import type { ClassRow, Subject } from "../../types";
import { Badge, Button, Card, Dialog, Empty, ErrorText, Field, Input, Notice, PageHeader, Select, Skeleton, buttonClass, cx, useConfirm } from "../../components/ui";
import { Icon } from "../../components/icons";

type Tab = "TEACHER" | "STUDENT" | "PARENT";

interface UserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  class: { name: string } | null;
  teaching: { id: string; subject: { id: string; name: string; class: { name: string } } }[];
  children: { student: { id: string; name: string } }[];
  privacyAcceptedAt: string | null;
}

export function AdminPeople() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>("TEACHER");
  const users = useQuery({ queryKey: ["users", tab], queryFn: () => api.get<UserRow[]>(`/users${qs({ role: tab })}`) });
  const students = useQuery({
    queryKey: ["users", "STUDENT"],
    queryFn: () => api.get<UserRow[]>(`/users${qs({ role: "STUDENT" })}`),
    enabled: tab === "PARENT",
  });
  const classes = useQuery({ queryKey: ["classes"], queryFn: () => api.get<ClassRow[]>("/classes") });
  const subjects = useQuery({ queryKey: ["subjects"], queryFn: () => api.get<Subject[]>("/subjects") });
  const refresh = () => qc.invalidateQueries({ queryKey: ["users"] });

  const empty = { name: "", email: "", password: "", classId: "", childIds: [] as string[] };
  const [form, setForm] = useState(empty);
  const add = useMutation({
    mutationFn: () =>
      api.post("/users", {
        name: form.name,
        email: form.email,
        password: form.password,
        role: tab,
        classId: tab === "STUDENT" ? form.classId : undefined,
        childIds: tab === "PARENT" ? form.childIds : undefined,
      }),
    onSuccess: () => {
      setForm(empty);
      refresh();
    },
  });
  const del = useMutation({ mutationFn: (id: string) => api.del(`/users/${id}`), onSuccess: refresh });
  // Corrections on request (Phase 3.5), in a small dialog rather than browser prompts.
  const [editing, setEditing] = useState<{ user: UserRow; name: string; email: string } | null>(null);
  const edit = useMutation({
    mutationFn: (v: { id: string; name: string; email: string }) => api.patch(`/users/${v.id}`, { name: v.name, email: v.email }),
    onSuccess: () => {
      setEditing(null);
      refresh();
    },
  });
  const [resetting, setResetting] = useState<{ user: UserRow; password: string } | null>(null);
  const reset = useMutation({
    mutationFn: (v: { id: string; password: string; name: string }) => api.patch(`/users/${v.id}`, { password: v.password }),
    onSuccess: () => setResetting(null),
  });
  const [confirm, confirmDialog] = useConfirm();
  const link = useMutation({
    mutationFn: (v: { teacherId: string; subjectId: string }) => api.post("/teacher-assignments", v),
    onSuccess: refresh,
  });
  const unlink = useMutation({ mutationFn: (id: string) => api.del(`/teacher-assignments/${id}`), onSuccess: refresh });

  const toggleChild = (id: string) =>
    setForm({ ...form, childIds: form.childIds.includes(id) ? form.childIds.filter((c) => c !== id) : [...form.childIds, id] });

  return (
    <>
      <PageHeader title={t("nav.people")} subtitle={t("people.subtitle")} />
      <div role="group" aria-label={t("nav.people")} className="mb-6 grid grid-cols-3 gap-1 rounded-lg border border-seam-strong bg-surface p-1 sm:inline-flex">
        {(["TEACHER", "STUDENT", "PARENT"] as const).map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={tab === r}
            onClick={() => {
              setTab(r);
              setForm(empty);
              add.reset();
            }}
            className={cx(
              "min-h-11 rounded-md px-2 text-sm font-semibold transition-colors duration-150 sm:px-4 sm:text-base",
              tab === r ? "bg-rail text-white" : "text-ink-muted hover:bg-sunk hover:text-ink",
            )}
          >
            {t(`people.tabs.${r}`)}
          </button>
        ))}
      </div>

      <Card title={t(`people.add.${tab}`)} className="mb-8">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate();
          }}
        >
          <div className={cx("grid gap-4 sm:grid-cols-2", tab === "STUDENT" ? "xl:grid-cols-[1fr_1.2fr_1fr_0.8fr_auto]" : "xl:grid-cols-[1fr_1.2fr_1fr_auto]")}>
            <Field label={t("people.name")}>
              <Input value={form.name} autoComplete="off" onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </Field>
            <Field label={t("common.email")}>
              <Input type="email" autoComplete="off" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
            </Field>
            <Field label={t("people.initialPassword")}>
              <Input type="password" autoComplete="new-password" minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
            </Field>
            {tab === "STUDENT" && (
              <Field label={t("people.class")}>
                <Select value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })} required>
                  <option value="">{t("people.choose")}</option>
                  {classes.data?.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <div className="flex items-start sm:col-span-2 xl:col-span-1 xl:pt-[1.625rem]">
              <Button busy={add.isPending} disabled={tab === "PARENT" && !form.childIds.length}>{t("people.addButton")}</Button>
            </div>
          </div>
          {tab === "PARENT" && (
            <fieldset>
              <legend className="mb-2 font-semibold">{t("people.children")}</legend>
              {!students.data?.length ? (
                <p className="text-ink-muted">{t("people.noStudents")}</p>
              ) : (
                <div className="flex max-h-48 flex-wrap gap-2 overflow-y-auto p-0.5">
                  {students.data.map((s) => {
                    const on = form.childIds.includes(s.id);
                    return (
                      <label
                        key={s.id}
                        className={cx(
                          "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-action",
                          on ? "border-action bg-action-tint font-semibold text-ink" : "border-seam-strong text-ink-muted hover:bg-sunk",
                        )}
                      >
                        <input type="checkbox" className="size-4 accent-action" checked={on} onChange={() => toggleChild(s.id)} />
                        {s.name}
                        {s.class && <span className="font-normal text-ink-muted">{s.class.name}</span>}
                      </label>
                    );
                  })}
                </div>
              )}
            </fieldset>
          )}
          <ErrorText error={add.error} />
        </form>
      </Card>

      <section aria-labelledby="people-list">
        <h2 id="people-list" className="mb-3 text-lg font-semibold">{t("people.list", { role: t(`people.tabs.${tab}`) })}</h2>
        {users.isLoading ? (
          <Skeleton className="h-48 rounded-xl" />
        ) : users.isError ? (
          <div className="space-y-3">
            <ErrorText error={users.error} />
            <Button variant="secondary" onClick={() => users.refetch()}>{t("common.retry")}</Button>
          </div>
        ) : !users.data?.length ? (
          <Empty>{t(`people.empty.${tab}`)}</Empty>
        ) : (
          <ul className="divide-y divide-seam rounded-xl border border-seam bg-surface">
            {users.data.map((u) => (
              <li key={u.id} className="flex flex-col gap-3 px-4 py-4 sm:px-5 lg:flex-row lg:items-center lg:gap-5">
                <div className="min-w-0 lg:w-64 lg:shrink-0">
                  <p className="font-semibold">{u.name}</p>
                  <p className="truncate text-sm text-ink-muted">{u.email}</p>
                  {!u.privacyAcceptedAt && (
                    <p className="mt-0.5 inline-flex items-center gap-1 text-sm text-turmeric-ink">
                      <Icon name="info" size={14} />
                      {t("people.privacyPending")}
                    </p>
                  )}
                </div>
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                  {tab === "STUDENT" && <Badge>{t("people.classBadge", { name: u.class?.name })}</Badge>}
                  {tab === "PARENT" &&
                    u.children.map((c) => (
                      <Badge key={c.student.id}>{c.student.name}</Badge>
                    ))}
                  {tab === "TEACHER" && (
                    <>
                      {u.teaching.map((tt) => (
                        <span key={tt.id} className="inline-flex min-h-11 items-center rounded-md border border-seam-strong pl-3 text-sm">
                          {tt.subject.name}
                          <span className="ml-1.5 text-ink-muted">{tt.subject.class.name}</span>
                          <button
                            type="button"
                            className="grid size-11 shrink-0 place-items-center rounded-md text-ink-muted hover:bg-late-tint hover:text-late"
                            onClick={() => unlink.mutate(tt.id)}
                            aria-label={t("people.unlinkNamed", { subject: tt.subject.name, cls: tt.subject.class.name })}
                            title={t("people.remove")}
                          >
                            <Icon name="close" size={16} />
                          </button>
                        </span>
                      ))}
                      <Select
                        aria-label={t("people.assignSubjectLabel", { name: u.name })}
                        className="w-auto max-w-60 text-sm"
                        value=""
                        onChange={(e) => e.target.value && link.mutate({ teacherId: u.id, subjectId: e.target.value })}
                      >
                        <option value="">{t("people.assignSubject")}</option>
                        {subjects.data
                          ?.filter((s) => !u.teaching.some((tt) => tt.subject.id === s.id))
                          .map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}, {s.class.name}
                            </option>
                          ))}
                      </Select>
                    </>
                  )}
                </div>
                <div className="-ml-3 flex flex-wrap gap-1 lg:ml-0">
                  <Button variant="ghost" onClick={() => { edit.reset(); setEditing({ user: u, name: u.name, email: u.email }); }}>
                    {t("people.edit")}<span className="sr-only"> {u.name}</span>
                  </Button>
                  <Button variant="ghost" onClick={() => { reset.reset(); setResetting({ user: u, password: "" }); }}>
                    {t("people.resetPassword")}<span className="sr-only"> {u.name}</span>
                  </Button>
                  {/* A same-origin download: the browser sends the session cookie and saves the JSON (Phase 3.5). */}
                  <a href={`/api/users/${u.id}/export`} download className={buttonClass("ghost")}>
                    {t("people.exportData")}<span className="sr-only"> {u.name}</span>
                  </a>
                  <Button
                    variant="ghost"
                    className="text-late hover:bg-late-tint"
                    onClick={async () => {
                      if (await confirm({ title: t("people.confirmDelete", { name: u.name }), confirmLabel: t("people.delete") })) del.mutate(u.id);
                    }}
                  >
                    {t("people.delete")}<span className="sr-only"> {u.name}</span>
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 empty:hidden">
          <ErrorText error={link.error ?? unlink.error ?? del.error} />
          {reset.isSuccess && reset.variables && <Notice>{t("people.passwordSet", { name: reset.variables.name })}</Notice>}
        </div>
      </section>

      <Dialog open={!!editing} onClose={() => setEditing(null)} title={editing ? t("people.editTitle", { name: editing.user.name }) : ""}>
        {editing && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const name = editing.name.trim();
              const email = editing.email.trim();
              if (name === editing.user.name && email === editing.user.email) return setEditing(null);
              edit.mutate({ id: editing.user.id, name, email });
            }}
          >
            <Field label={t("people.name")}>
              <Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} required />
            </Field>
            <Field label={t("common.email")}>
              <Input type="email" value={editing.email} onChange={(e) => setEditing({ ...editing, email: e.target.value })} required />
            </Field>
            <ErrorText error={edit.error} />
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setEditing(null)}>{t("common.cancel")}</Button>
              <Button busy={edit.isPending}>{t("common.save")}</Button>
            </div>
          </form>
        )}
      </Dialog>

      <Dialog open={!!resetting} onClose={() => setResetting(null)} title={resetting ? `${t("people.resetPassword")}: ${resetting.user.name}` : ""}>
        {resetting && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              reset.mutate({ id: resetting.user.id, password: resetting.password.trim(), name: resetting.user.name });
            }}
          >
            <Field label={t("people.newPasswordLabel")} hint={t("people.newPasswordHint")}>
              <Input
                type="password"
                autoComplete="new-password"
                minLength={8}
                value={resetting.password}
                onChange={(e) => setResetting({ ...resetting, password: e.target.value })}
                required
              />
            </Field>
            <ErrorText error={reset.error} />
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setResetting(null)}>{t("common.cancel")}</Button>
              <Button busy={reset.isPending}>{t("people.setPassword")}</Button>
            </div>
          </form>
        )}
      </Dialog>
      {confirmDialog}
    </>
  );
}

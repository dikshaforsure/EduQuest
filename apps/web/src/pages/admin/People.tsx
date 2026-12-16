import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api, qs } from "../../api";
import type { ClassRow, Subject } from "../../types";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, PageHeader, Select } from "../../components/ui";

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
  // Corrections on request (Phase 3.5). A prompt is enough for a rare admin task.
  const edit = useMutation({
    mutationFn: (u: UserRow) => {
      const name = prompt(t("people.name"), u.name)?.trim();
      const email = prompt(t("common.email"), u.email)?.trim();
      if (!name || !email || (name === u.name && email === u.email)) return Promise.resolve(null);
      return api.patch(`/users/${u.id}`, { name, email });
    },
    onSuccess: refresh,
  });
  const reset = useMutation({
    mutationFn: (u: UserRow) => {
      const password = prompt(t("people.newPassword", { name: u.name }))?.trim();
      return password ? api.patch(`/users/${u.id}`, { password }) : Promise.resolve(null);
    },
  });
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
      <div className="mb-4 flex gap-2">
        {(["TEACHER", "STUDENT", "PARENT"] as const).map((r) => (
          <Button
            key={r}
            variant={tab === r ? "primary" : "secondary"}
            onClick={() => {
              setTab(r);
              setForm(empty);
              add.reset();
            }}
          >
            {t(`people.tabs.${r}`)}
          </Button>
        ))}
      </div>
      <Card title={t(`people.add.${tab}`)} className="mb-6">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate();
          }}
        >
          <div className="grid gap-3 md:grid-cols-5">
            <Field label={t("people.name")}>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </Field>
            <Field label={t("common.email")}>
              <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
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
            <div className="flex items-end">
              <Button disabled={add.isPending || (tab === "PARENT" && !form.childIds.length)}>{t("people.addButton")}</Button>
            </div>
          </div>
          {tab === "PARENT" && (
            <fieldset>
              <legend className="mb-1 text-sm font-medium text-slate-700">{t("people.children")}</legend>
              {!students.data?.length ? (
                <p className="text-xs text-slate-500">{t("people.noStudents")}</p>
              ) : (
                <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto">
                  {students.data.map((s) => (
                    <label
                      key={s.id}
                      className={`cursor-pointer rounded-full border px-3 py-1 text-xs ${form.childIds.includes(s.id) ? "border-indigo-500 bg-indigo-50 text-indigo-800" : "border-slate-300 text-slate-600"}`}
                    >
                      <input type="checkbox" className="sr-only" checked={form.childIds.includes(s.id)} onChange={() => toggleChild(s.id)} />
                      {s.name}
                      {s.class ? ` · ${s.class.name}` : ""}
                    </label>
                  ))}
                </div>
              )}
            </fieldset>
          )}
        </form>
        <div className="mt-2">
          <ErrorText error={add.error} />
        </div>
      </Card>

      <Card>
        {!users.data?.length ? (
          <Empty>{t(`people.empty.${tab}`)}</Empty>
        ) : (
          <div className="divide-y divide-slate-100">
            {users.data.map((u) => (
              <div key={u.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-48">
                  <div className="font-medium">{u.name}</div>
                  <div className="text-xs text-slate-500">{u.email}</div>
                  {!u.privacyAcceptedAt && <div className="text-xs text-amber-700">{t("people.privacyPending")}</div>}
                </div>
                {tab === "STUDENT" && <Badge tone="indigo">{t("people.classBadge", { name: u.class?.name })}</Badge>}
                {tab === "PARENT" && (
                  <div className="flex flex-1 flex-wrap gap-2">
                    {u.children.map((c) => (
                      <Badge key={c.student.id} tone="indigo">
                        {c.student.name}
                      </Badge>
                    ))}
                  </div>
                )}
                {tab === "TEACHER" && (
                  <div className="flex flex-1 flex-wrap items-center gap-2">
                    {u.teaching.map((tt) => (
                      <span key={tt.id} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-xs text-indigo-800">
                        {tt.subject.name} · {tt.subject.class.name}
                        <button className="text-indigo-400 hover:text-rose-600" onClick={() => unlink.mutate(tt.id)} title={t("people.remove")}>
                          ×
                        </button>
                      </span>
                    ))}
                    <Select
                      className="max-w-52 py-1 text-xs"
                      value=""
                      onChange={(e) => e.target.value && link.mutate({ teacherId: u.id, subjectId: e.target.value })}
                    >
                      <option value="">{t("people.assignSubject")}</option>
                      {subjects.data
                        ?.filter((s) => !u.teaching.some((tt) => tt.subject.id === s.id))
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} · {s.class.name}
                          </option>
                        ))}
                    </Select>
                  </div>
                )}
                {/* A same-origin download: the browser sends the session cookie and saves the JSON (Phase 3.5). */}
                <Button variant="ghost" className="ml-auto" onClick={() => edit.mutate(u)}>
                  {t("people.edit")}
                </Button>
                <Button variant="ghost" onClick={() => reset.mutate(u)}>
                  {t("people.resetPassword")}
                </Button>
                <a href={`/api/users/${u.id}/export`} download className="text-sm text-slate-600 hover:text-indigo-700">
                  {t("people.exportData")}
                </a>
                <Button variant="ghost" onClick={() => confirm(t("people.confirmDelete", { name: u.name })) && del.mutate(u.id)}>
                  {t("people.delete")}
                </Button>
              </div>
            ))}
          </div>
        )}
        <ErrorText error={link.error ?? del.error ?? edit.error ?? reset.error} />
      </Card>
    </>
  );
}

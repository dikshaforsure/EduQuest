import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, qs } from "../../api";
import type { ClassRow, Subject } from "../../types";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, PageHeader, Select } from "../../components/ui";

interface UserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  class: { name: string } | null;
  teaching: { id: string; subject: { id: string; name: string; class: { name: string } } }[];
}

export function AdminPeople() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<"TEACHER" | "STUDENT">("TEACHER");
  const users = useQuery({ queryKey: ["users", tab], queryFn: () => api.get<UserRow[]>(`/users${qs({ role: tab })}`) });
  const classes = useQuery({ queryKey: ["classes"], queryFn: () => api.get<ClassRow[]>("/classes") });
  const subjects = useQuery({ queryKey: ["subjects"], queryFn: () => api.get<Subject[]>("/subjects") });
  const refresh = () => qc.invalidateQueries({ queryKey: ["users"] });

  const empty = { name: "", email: "", password: "", classId: "" };
  const [form, setForm] = useState(empty);
  const add = useMutation({
    mutationFn: () => api.post("/users", { ...form, role: tab, classId: tab === "STUDENT" ? form.classId : undefined }),
    onSuccess: () => {
      setForm(empty);
      refresh();
    },
  });
  const del = useMutation({ mutationFn: (id: string) => api.del(`/users/${id}`), onSuccess: refresh });
  const link = useMutation({
    mutationFn: (v: { teacherId: string; subjectId: string }) => api.post("/teacher-assignments", v),
    onSuccess: refresh,
  });
  const unlink = useMutation({ mutationFn: (id: string) => api.del(`/teacher-assignments/${id}`), onSuccess: refresh });

  return (
    <>
      <PageHeader title="Teachers & Students" subtitle="Create accounts and assign teachers to the subjects they teach." />
      <div className="mb-4 flex gap-2">
        {(["TEACHER", "STUDENT"] as const).map((r) => (
          <Button key={r} variant={tab === r ? "primary" : "secondary"} onClick={() => setTab(r)}>
            {r === "TEACHER" ? "Teachers" : "Students"}
          </Button>
        ))}
      </div>
      <Card title={`Add a ${tab.toLowerCase()}`} className="mb-6">
        <form
          className="grid gap-3 md:grid-cols-5"
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate();
          }}
        >
          <Field label="Name">
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          </Field>
          <Field label="Email">
            <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          </Field>
          <Field label="Initial password">
            <Input type="password" autoComplete="new-password" minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
          </Field>
          {tab === "STUDENT" && (
            <Field label="Class">
              <Select value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })} required>
                <option value="">Choose…</option>
                {classes.data?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <div className="flex items-end">
            <Button disabled={add.isPending}>Add</Button>
          </div>
        </form>
        <div className="mt-2">
          <ErrorText error={add.error} />
        </div>
      </Card>

      <Card>
        {!users.data?.length ? (
          <Empty>No {tab.toLowerCase()}s yet.</Empty>
        ) : (
          <div className="divide-y divide-slate-100">
            {users.data.map((u) => (
              <div key={u.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-48">
                  <div className="font-medium">{u.name}</div>
                  <div className="text-xs text-slate-500">{u.email}</div>
                </div>
                {tab === "STUDENT" && <Badge tone="indigo">Class {u.class?.name}</Badge>}
                {tab === "TEACHER" && (
                  <div className="flex flex-1 flex-wrap items-center gap-2">
                    {u.teaching.map((t) => (
                      <span key={t.id} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-xs text-indigo-800">
                        {t.subject.name} · {t.subject.class.name}
                        <button className="text-indigo-400 hover:text-rose-600" onClick={() => unlink.mutate(t.id)} title="Remove">
                          ×
                        </button>
                      </span>
                    ))}
                    <Select
                      className="max-w-52 py-1 text-xs"
                      value=""
                      onChange={(e) => e.target.value && link.mutate({ teacherId: u.id, subjectId: e.target.value })}
                    >
                      <option value="">+ Assign subject…</option>
                      {subjects.data
                        ?.filter((s) => !u.teaching.some((t) => t.subject.id === s.id))
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} · {s.class.name}
                          </option>
                        ))}
                    </Select>
                  </div>
                )}
                <Button variant="ghost" className="ml-auto" onClick={() => confirm(`Delete ${u.name}?`) && del.mutate(u.id)}>
                  Delete
                </Button>
              </div>
            ))}
          </div>
        )}
        <ErrorText error={link.error ?? del.error} />
      </Card>
    </>
  );
}

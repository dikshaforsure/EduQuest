import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api";
import type { ClassRow, Subject } from "../../types";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, PageHeader, Select } from "../../components/ui";

export function AdminSchool() {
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
  const delClass = useMutation({ mutationFn: (id: string) => api.del(`/classes/${id}`), onSuccess: refresh });
  const delSubject = useMutation({ mutationFn: (id: string) => api.del(`/subjects/${id}`), onSuccess: refresh });

  return (
    <>
      <PageHeader title="Classes & Subjects" subtitle="Set up your school structure. Teachers and students are linked to these." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Add a class">
          <form
            className="grid grid-cols-3 gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              addClass.mutate();
            }}
          >
            <Field label="Name">
              <Input placeholder="7-A" value={cls.name} onChange={(e) => setCls({ ...cls, name: e.target.value })} required />
            </Field>
            <Field label="Grade">
              <Select value={cls.grade} onChange={(e) => setCls({ ...cls, grade: e.target.value })}>
                {Array.from({ length: 12 }, (_, i) => (
                  <option key={i + 1}>{i + 1}</option>
                ))}
              </Select>
            </Field>
            <Field label="Board">
              <Select value={cls.board} onChange={(e) => setCls({ ...cls, board: e.target.value })}>
                <option value="CBSE">CBSE</option>
                <option value="TN">Tamil Nadu</option>
              </Select>
            </Field>
            <div className="col-span-3 space-y-2">
              <ErrorText error={addClass.error} />
              <Button disabled={addClass.isPending}>Add class</Button>
            </div>
          </form>
        </Card>
        <Card title="Add a subject">
          <form
            className="grid grid-cols-2 gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              addSubject.mutate();
            }}
          >
            <Field label="Class">
              <Select value={sub.classId} onChange={(e) => setSub({ ...sub, classId: e.target.value })} required>
                <option value="">Choose…</option>
                {classes.data?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Subject">
              <Input placeholder="Science" value={sub.name} onChange={(e) => setSub({ ...sub, name: e.target.value })} required />
            </Field>
            <div className="col-span-2 space-y-2">
              <ErrorText error={addSubject.error} />
              <Button disabled={addSubject.isPending}>Add subject</Button>
            </div>
          </form>
        </Card>
      </div>

      <Card title="Classes" className="mt-6">
        {!classes.data?.length ? (
          <Empty>No classes yet.</Empty>
        ) : (
          <div className="divide-y divide-slate-100">
            {classes.data.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="w-24 font-semibold">{c.name}</div>
                <Badge tone="indigo">Grade {c.grade}</Badge>
                <Badge>{c.board === "TN" ? "Tamil Nadu" : "CBSE"}</Badge>
                <span className="text-sm text-slate-500">{c._count?.students ?? 0} students</span>
                <div className="flex flex-1 flex-wrap gap-2">
                  {subjects.data
                    ?.filter((s) => s.classId === c.id)
                    .map((s) => (
                      <span key={s.id} className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-2 py-0.5 text-xs">
                        {s.name}
                        <button
                          title="Delete subject"
                          className="text-slate-400 hover:text-rose-600"
                          onClick={() => confirm(`Delete subject ${s.name}? Its questions and quizzes stay but lose their class link.`) && delSubject.mutate(s.id)}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                </div>
                <Button variant="ghost" onClick={() => confirm(`Delete class ${c.name} and its subjects?`) && delClass.mutate(c.id)}>
                  Delete
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>
    </>
  );
}

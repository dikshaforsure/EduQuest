import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import type { Subject } from "../types";
import { Select } from "./ui";

/** Subjects the signed-in user can access (the server decides). Auto-selects the first one. */
export function useSubjects() {
  return useQuery({ queryKey: ["subjects"], queryFn: () => api.get<Subject[]>("/subjects") });
}

export function SubjectPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { data = [] } = useSubjects();
  useEffect(() => {
    if (!value && data[0]) onChange(data[0].id);
  }, [data, value, onChange]);
  if (!data.length) return <p className="text-sm text-slate-500">No subjects yet. Ask your school admin to assign one.</p>;
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} className="max-w-xs">
      {data.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name} · Class {s.class.name}
        </option>
      ))}
    </Select>
  );
}

import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import type { Subject } from "../types";
import { useTranslation } from "react-i18next";
import { Select } from "./ui";

/** Subjects the signed-in user can access (the server decides). Auto-selects the first one. */
export function useSubjects() {
  return useQuery({ queryKey: ["subjects"], queryFn: () => api.get<Subject[]>("/subjects") });
}

export function SubjectPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { data = [] } = useSubjects();
  const { t } = useTranslation();
  useEffect(() => {
    if (!value && data[0]) onChange(data[0].id);
  }, [data, value, onChange]);
  if (!data.length) return <p className="max-w-xs text-sm text-ink-muted">{t("subjects.none")}</p>;
  return (
    <label className="block w-full min-w-0 sm:w-72">
      <span className="mb-1.5 block text-sm font-semibold text-ink">{t("common.subject")}</span>
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        {data.map((s) => (
          <option key={s.id} value={s.id}>
            {t("subjects.option", { subject: s.name, className: s.class.name })}
          </option>
        ))}
      </Select>
    </label>
  );
}

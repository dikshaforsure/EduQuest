import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api";
import type { ClassRow } from "../../types";
import { Button, ErrorText, Field, Input, Select } from "../../components/ui";

/** Inline form: assign a game or quiz to one of the teacher's classes. */
export function AssignForm({
  type,
  refId,
  defaultTitle,
  onDone,
  classIds,
}: {
  type: "GAME" | "QUIZ";
  refId: string;
  defaultTitle: string;
  onDone: () => void;
  classIds?: string[];
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const classes = useQuery({ queryKey: ["classes"], queryFn: () => api.get<ClassRow[]>("/classes") });
  const options = classes.data?.filter((c) => !classIds || classIds.includes(c.id)) ?? [];
  const [classId, setClassId] = useState("");
  const [title, setTitle] = useState(defaultTitle);
  const [due, setDue] = useState("");
  const m = useMutation({
    mutationFn: () =>
      api.post("/assignments", {
        classId: classId || options[0]?.id,
        type,
        ...(type === "GAME" ? { gameId: refId } : { quizId: refId }),
        title,
        dueAt: due ? new Date(`${due}T23:59:00`).toISOString() : undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["assignments"] });
      onDone();
    },
  });
  return (
    <form
      className="mt-3 grid gap-4 rounded-lg border border-seam bg-ground p-4 sm:grid-cols-2 xl:grid-cols-[1fr_1.4fr_1fr_auto]"
      onSubmit={(e) => {
        e.preventDefault();
        m.mutate();
      }}
    >
      <Field label={t("people.class")}>
        <Select value={classId} onChange={(e) => setClassId(e.target.value)}>
          {options.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("common.title")}>
        <Input value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label={t("assign.due")} hint={t("assign.dueHint")}>
        <Input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
      </Field>
      <div className="flex items-start gap-2 sm:col-span-2 xl:col-span-1 xl:pt-[1.625rem]">
        <Button busy={m.isPending} disabled={!options.length}>{t("assign.assign")}</Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          {t("common.cancel")}
        </Button>
      </div>
      <div className="empty:hidden sm:col-span-2 xl:col-span-4">
        {!options.length && classes.isSuccess && <p className="text-sm text-turmeric-ink">{t("assign.noClass")}</p>}
        <ErrorText error={m.error} />
      </div>
    </form>
  );
}

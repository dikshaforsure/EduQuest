import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { SchoolSettings } from "@eduquest/shared";
import { api } from "../api";
import { Button, Card, ErrorText, Field, Input, Select, Skeleton } from "./ui";
import { Icon } from "./icons";

const LOG_DAYS = [7, 30, 60, 90, 180, 365];
type Settings = SchoolSettings & { defaultDailyTokens: number };

/** The school's AI and retention settings (Phase 3.5), on the admin's school page. */
export function AiSettings() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const current = useQuery({ queryKey: ["school-settings"], queryFn: () => api.get<Settings>("/school/settings") });
  const [form, setForm] = useState<Settings | null>(null);
  useEffect(() => {
    if (current.data) setForm(current.data);
  }, [current.data]);

  const save = useMutation({
    mutationFn: ({ llmEnabled, studentAiEnabled, aiDailyTokens, aiLogDays }: Settings) =>
      api.patch<Settings>("/school/settings", { llmEnabled, studentAiEnabled, aiDailyTokens, aiLogDays } satisfies SchoolSettings),
    onSuccess: (s) => {
      qc.setQueryData(["school-settings"], s);
      void qc.invalidateQueries({ queryKey: ["ai-usage"] });
      void qc.invalidateQueries({ queryKey: ["me"] });
    },
  });
  const clean = useMutation({ mutationFn: () => api.post<Record<string, number>>("/jobs/retention") });
  const cleaned = clean.data ? Object.entries(clean.data).filter(([k]) => k !== "schools").reduce((n, [, v]) => n + v, 0) : null;

  if (!form) return <Card title={t("aiSettings.title")}>{current.isLoading ? <Skeleton className="h-40" /> : <ErrorText error={current.error} />}</Card>;
  const set = (p: Partial<Settings>) => {
    save.reset();
    setForm({ ...form, ...p });
  };

  return (
    <Card title={t("aiSettings.title")}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(form);
        }}
      >
        <Toggle label={t("aiSettings.llm")} hint={t("aiSettings.llmHint")} checked={form.llmEnabled} onChange={(v) => set({ llmEnabled: v })} />
        <Toggle label={t("aiSettings.studentAi")} hint={t("aiSettings.studentAiHint")} checked={form.studentAiEnabled} onChange={(v) => set({ studentAiEnabled: v })} />
        <Field label={t("aiSettings.budget")} hint={t("aiSettings.budgetHint", { n: form.defaultDailyTokens.toLocaleString() })}>
          <Input
            type="number"
            min={0}
            max={10_000_000}
            step={1000}
            value={form.aiDailyTokens ?? ""}
            onChange={(e) => set({ aiDailyTokens: e.target.value === "" ? null : Number(e.target.value) })}
          />
        </Field>
        <Field label={t("aiSettings.logDays")} hint={t("aiSettings.logDaysHint")}>
          <Select value={form.aiLogDays} onChange={(e) => set({ aiLogDays: Number(e.target.value) })}>
            {LOG_DAYS.map((d) => (
              <option key={d} value={d}>{t("aiSettings.days", { count: d })}</option>
            ))}
          </Select>
        </Field>
        <ErrorText error={save.error ?? clean.error} />
        <div className="flex flex-wrap items-center gap-3">
          <Button busy={save.isPending}>{t("aiSettings.save")}</Button>
          {save.isSuccess && (
            <span role="status" className="inline-flex items-center gap-1 text-sm font-semibold text-done">
              <Icon name="check" size={16} />
              {t("aiSettings.saved")}
            </span>
          )}
          <Button type="button" variant="secondary" busy={clean.isPending} onClick={() => clean.mutate()}>
            {t("aiSettings.runRetention")}
          </Button>
          {cleaned !== null && <span role="status" className="text-sm text-ink-muted">{t("aiSettings.retentionDone", { n: cleaned })}</span>}
        </div>
      </form>
    </Card>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3">
      <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-action" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block font-semibold text-ink">{label}</span>
        <span className="block text-sm text-ink-muted">{hint}</span>
      </span>
    </label>
  );
}

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FEEDBACK_STATUSES, type FeedbackKind, type FeedbackStatus, type Role } from "@eduquest/shared";
import { api, qs } from "../../api";
import { Badge, Button, Empty, ErrorText, PageHeader, Skeleton, cx } from "../../components/ui";
import { Icon } from "../../components/icons";

interface Row {
  id: string;
  kind: FeedbackKind;
  page: string;
  message: string;
  status: FeedbackStatus;
  role: Role;
  userName: string;
  createdAt: string;
}
const TONE = { problem: "rose", idea: "amber", praise: "green" } as const;

/** Pilot feedback for the school (Phase 3.5): read it, then mark it seen and done. */
export function AdminFeedback() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const [status, setStatus] = useState<FeedbackStatus | "">("new");
  const list = useQuery({ queryKey: ["feedback", status], queryFn: () => api.get<Row[]>(`/feedback${qs({ status })}`) });
  const mark = useMutation({
    mutationFn: ({ id, to }: { id: string; to: FeedbackStatus }) => api.patch(`/feedback/${id}`, { status: to }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["feedback"] }),
  });
  const filters: (FeedbackStatus | "")[] = ["", ...FEEDBACK_STATUSES];

  return (
    <>
      <PageHeader title={t("nav.feedback")} subtitle={t("adminFeedback.subtitle")} />
      <div role="group" aria-label={t("adminFeedback.filter")} className="mb-6 inline-flex flex-wrap rounded-lg border border-seam-strong bg-surface p-1">
        {filters.map((f) => (
          <button
            key={f || "all"}
            type="button"
            aria-pressed={status === f}
            onClick={() => setStatus(f)}
            className={cx(
              "min-h-11 rounded-md px-4 font-semibold transition-colors duration-150",
              status === f ? "bg-rail text-white" : "text-ink-muted hover:bg-sunk hover:text-ink",
            )}
          >
            {f ? t(`adminFeedback.statuses.${f}`) : t("adminFeedback.all")}
          </button>
        ))}
      </div>
      <div className="mb-4 empty:hidden">
        <ErrorText error={mark.error} />
      </div>
      {list.isLoading ? (
        <Skeleton className="h-48 rounded-xl" />
      ) : list.isError ? (
        <div className="space-y-3">
          <ErrorText error={list.error} />
          <Button variant="secondary" onClick={() => list.refetch()}>{t("common.retry")}</Button>
        </div>
      ) : !list.data?.length ? (
        <Empty>{t("adminFeedback.empty")}</Empty>
      ) : (
        <ul className="divide-y divide-seam rounded-xl border border-seam bg-surface">
          {list.data.map((f) => (
            <li key={f.id} className="px-4 py-4 sm:px-5">
              <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <Badge tone={TONE[f.kind]}>{t(`pilotFeedback.kinds.${f.kind}`)}</Badge>
                <span className={cx("text-sm font-semibold", f.status === "new" ? "text-action" : f.status === "done" ? "text-done" : "text-ink-muted")}>
                  {t(`adminFeedback.statuses.${f.status}`)}
                </span>
                <span className="text-sm text-ink-muted">{t("adminFeedback.from", { name: f.userName, role: t(`roles.${f.role}`), page: f.page })}</span>
                <time dateTime={f.createdAt} className="text-sm text-ink-muted">
                  {new Date(f.createdAt).toLocaleString(i18n.language === "ta" ? "ta-IN" : "en-IN", { dateStyle: "medium", timeStyle: "short" })}
                </time>
              </div>
              <p className="max-w-[70ch] whitespace-pre-wrap text-pretty">{f.message}</p>
              {f.status !== "done" && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {f.status === "new" && (
                    <Button type="button" variant="ghost" onClick={() => mark.mutate({ id: f.id, to: "seen" })}>{t("adminFeedback.markSeen")}</Button>
                  )}
                  <Button type="button" variant="secondary" busy={mark.isPending && mark.variables?.id === f.id && mark.variables.to === "done"} onClick={() => mark.mutate({ id: f.id, to: "done" })}>
                    <Icon name="check" size={18} />
                    {t("adminFeedback.markDone")}
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

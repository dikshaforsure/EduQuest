import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FEEDBACK_STATUSES, type FeedbackKind, type FeedbackStatus, type Role } from "@eduquest/shared";
import { api, qs } from "../../api";
import { Badge, Button, Card, Empty, ErrorText, Loading, PageHeader } from "../../components/ui";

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
const TONE = { problem: "rose", idea: "indigo", praise: "green" } as const;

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
      <div role="group" className="mb-4 flex gap-2">
        {filters.map((f) => (
          <Button key={f || "all"} type="button" variant={status === f ? "primary" : "secondary"} aria-pressed={status === f} onClick={() => setStatus(f)}>
            {f ? t(`adminFeedback.statuses.${f}`) : t("adminFeedback.all")}
          </Button>
        ))}
      </div>
      <ErrorText error={list.error ?? mark.error} />
      {list.isLoading ? (
        <Loading />
      ) : !list.data?.length ? (
        <Empty>{t("adminFeedback.empty")}</Empty>
      ) : (
        <div className="space-y-3">
          {list.data.map((f) => (
            <Card key={f.id}>
              <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <Badge tone={TONE[f.kind]}>{t(`pilotFeedback.kinds.${f.kind}`)}</Badge>
                <Badge>{t(`adminFeedback.statuses.${f.status}`)}</Badge>
                <span>{t("adminFeedback.from", { name: f.userName, role: t(`roles.${f.role}`), page: f.page })}</span>
                <span>{new Date(f.createdAt).toLocaleString(i18n.language === "ta" ? "ta-IN" : "en-IN")}</span>
              </div>
              <p className="whitespace-pre-wrap text-sm text-slate-800">{f.message}</p>
              <div className="mt-3 flex gap-2">
                {f.status === "new" && (
                  <Button type="button" variant="secondary" onClick={() => mark.mutate({ id: f.id, to: "seen" })}>{t("adminFeedback.markSeen")}</Button>
                )}
                {f.status !== "done" && (
                  <Button type="button" variant="secondary" onClick={() => mark.mutate({ id: f.id, to: "done" })}>{t("adminFeedback.markDone")}</Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

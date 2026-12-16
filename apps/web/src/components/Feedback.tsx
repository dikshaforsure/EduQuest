import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../api";
import { Icon } from "./icons";
import { cx } from "./ui";

/** Helpful / not helpful on an AI result; stored on its trace so admins can find bad answers. */
export function Feedback({ traceId }: { traceId?: string }) {
  const [rating, setRating] = useState<1 | -1 | null>(null);
  const [failed, setFailed] = useState(false);
  const { t } = useTranslation();
  if (!traceId) return null;
  const send = async (r: 1 | -1) => {
    setRating(r);
    setFailed(false);
    await api.post("/ai/feedback", { traceId, rating: r }).catch(() => {
      setRating(null);
      setFailed(true);
    });
  };
  const btn = (r: 1 | -1, label: string) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={rating === r}
      onClick={() => send(r)}
      className={cx(
        "inline-grid size-11 place-items-center rounded-md transition-colors duration-150",
        rating === r ? "bg-action-tint text-action" : "text-ink-muted hover:bg-sunk hover:text-ink",
      )}
    >
      <Icon name={r === 1 ? "thumbUp" : "thumbDown"} />
    </button>
  );
  return (
    <span className="inline-flex items-center gap-0.5 text-sm text-ink-muted">
      <span role="status" className={cx("mr-1", failed && "text-late")}>
        {rating ? t("feedback.thanks") : failed ? t("feedback.failed") : t("feedback.ask")}
      </span>
      {btn(1, t("feedback.helpful"))}
      {btn(-1, t("feedback.notHelpful"))}
    </span>
  );
}

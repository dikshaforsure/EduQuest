import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../api";

/** 👍/👎 on an AI result; stored on its trace so admins can find bad answers. */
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
  const btn = (r: 1 | -1, label: string, icon: string) => (
    <button
      type="button"
      aria-label={label}
      aria-pressed={rating === r}
      onClick={() => send(r)}
      className={`rounded px-1.5 py-0.5 text-sm transition ${rating === r ? "bg-indigo-100" : "opacity-60 hover:opacity-100"}`}
    >
      {icon}
    </button>
  );
  return (
    <span className="inline-flex items-center gap-1 text-xs text-slate-400">
      {rating ? t("feedback.thanks") : failed ? t("feedback.failed") : t("feedback.ask")}
      {btn(1, t("feedback.helpful"), "👍")}
      {btn(-1, t("feedback.notHelpful"), "👎")}
    </span>
  );
}

import { useState } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FEEDBACK_KINDS, type FeedbackKind } from "@eduquest/shared";
import { api } from "../api";
import { Button, ErrorText, Field, Select, Textarea } from "./ui";

/** "Send feedback" in the sidebar (Phase 3.5): a short note, sent with the page it came from. */
export function FeedbackButton() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<FeedbackKind>("problem");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [sent, setSent] = useState(false);

  const close = () => {
    setOpen(false);
    setSent(false);
    setError(null);
  };
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post("/feedback", { kind, page: pathname, message });
      setMessage("");
      setSent(true);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="text-xs text-indigo-600 hover:underline">
        {t("pilotFeedback.open")}
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={close}>
          <div role="dialog" aria-modal="true" aria-labelledby="feedback-title" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h2 id="feedback-title" className="mb-1 text-lg font-semibold">{t("pilotFeedback.title")}</h2>
            {sent ? (
              <>
                <p className="my-4 text-sm text-emerald-700">{t("pilotFeedback.thanks")}</p>
                <Button type="button" onClick={close}>OK</Button>
              </>
            ) : (
              <form onSubmit={send} className="space-y-3">
                <p className="text-sm text-slate-600">{t("pilotFeedback.lead")}</p>
                <Field label={t("pilotFeedback.kind")}>
                  <Select value={kind} onChange={(e) => setKind(e.target.value as FeedbackKind)}>
                    {FEEDBACK_KINDS.map((k) => (
                      <option key={k} value={k}>{t(`pilotFeedback.kinds.${k}`)}</option>
                    ))}
                  </Select>
                </Field>
                <Field label={t("pilotFeedback.message")} hint={t("pilotFeedback.privacyHint")}>
                  <Textarea rows={4} maxLength={2000} minLength={5} required value={message} placeholder={t("pilotFeedback.placeholder")} onChange={(e) => setMessage(e.target.value)} />
                </Field>
                <ErrorText error={error} />
                <div className="flex gap-2">
                  <Button disabled={busy}>{t("pilotFeedback.send")}</Button>
                  <Button type="button" variant="ghost" onClick={close}>{t("pilotFeedback.cancel")}</Button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}

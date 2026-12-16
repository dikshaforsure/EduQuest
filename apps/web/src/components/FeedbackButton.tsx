import { useState } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FEEDBACK_KINDS, type FeedbackKind } from "@eduquest/shared";
import { api } from "../api";
import { Button, Dialog, ErrorText, Field, Notice, Select, Textarea } from "./ui";
import { Icon } from "./icons";

/** "Send feedback" in the account area (Phase 3.5): a short note, sent with the page it came from. */
export function FeedbackButton({ className, onOpen }: { className?: string; onOpen?: () => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => (onOpen ? onOpen() : setOpen(true))} className={className}>
        <Icon name="feedback" />
        {t("pilotFeedback.open")}
      </button>
      {!onOpen && <FeedbackDialog open={open} onClose={() => setOpen(false)} />}
    </>
  );
}

/** The dialog on its own, so the phone menu can close itself and open this in its place. */
export function FeedbackDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const [kind, setKind] = useState<FeedbackKind>("problem");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [sent, setSent] = useState(false);

  const close = () => {
    onClose();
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
      <Dialog open={open} onClose={close} title={t("pilotFeedback.title")}>
        {sent ? (
          <div className="space-y-4">
            <Notice>{t("pilotFeedback.thanks")}</Notice>
            <Button type="button" onClick={close} autoFocus>
              OK
            </Button>
          </div>
        ) : (
          <form onSubmit={send} className="space-y-4">
            <p className="text-sm text-ink-muted">{t("pilotFeedback.lead")}</p>
            <Field label={t("pilotFeedback.kind")}>
              <Select value={kind} onChange={(e) => setKind(e.target.value as FeedbackKind)}>
                {FEEDBACK_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {t(`pilotFeedback.kinds.${k}`)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t("pilotFeedback.message")} hint={t("pilotFeedback.privacyHint")}>
              <Textarea rows={4} maxLength={2000} minLength={5} required value={message} placeholder={t("pilotFeedback.placeholder")} onChange={(e) => setMessage(e.target.value)} />
            </Field>
            <ErrorText error={error} />
            <div className="flex flex-wrap gap-2">
              <Button busy={busy} disabled={busy}>
                {t("pilotFeedback.send")}
              </Button>
              <Button type="button" variant="ghost" onClick={close}>
                {t("pilotFeedback.cancel")}
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </>
  );
}

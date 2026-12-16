import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../api";
import { Button, Dialog, ErrorText, Field, Input, Notice } from "./ui";
import { Icon } from "./icons";

/** Change one's own password (Phase 3.5), e.g. the initial one the admin handed out. */
export function ChangePassword({ className, onOpen }: { className?: string; onOpen?: () => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => (onOpen ? onOpen() : setOpen(true))} className={className}>
        <Icon name="key" />
        {t("account.changePassword")}
      </button>
      {!onOpen && <ChangePasswordDialog open={open} onClose={() => setOpen(false)} />}
    </>
  );
}

/** The dialog on its own, so the phone menu can close itself and open this in its place. */
export function ChangePasswordDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);
  const close = () => {
    onClose();
    setCurrent("");
    setNext("");
    setDone(false);
    setError(null);
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post("/auth/password", { current, next });
      setDone(true);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Dialog open={open} onClose={close} title={t("account.changePassword")} size="sm">
        {done ? (
          <div className="space-y-4">
            <Notice>{t("account.changed")}</Notice>
            <Button type="button" onClick={close} autoFocus>
              OK
            </Button>
          </div>
        ) : (
          <form onSubmit={save} className="space-y-4">
            <Field label={t("account.current")}>
              <Input type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
            </Field>
            <Field label={t("account.next")} hint={t("account.nextHint")}>
              <Input type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={next} onChange={(e) => setNext(e.target.value)} />
            </Field>
            <ErrorText error={error} />
            <div className="flex flex-wrap gap-2">
              <Button busy={busy} disabled={busy}>
                {t("account.save")}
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

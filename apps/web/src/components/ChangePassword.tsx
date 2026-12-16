import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../api";
import { Button, ErrorText, Field, Input } from "./ui";

/** Change one's own password (Phase 3.5), e.g. the initial one the admin handed out. */
export function ChangePassword() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);
  const close = () => {
    setOpen(false);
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
      <button type="button" onClick={() => setOpen(true)} className="text-xs text-slate-500 hover:text-indigo-700">
        {t("account.changePassword")}
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={close}>
          <div role="dialog" aria-modal="true" aria-labelledby="password-title" className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h2 id="password-title" className="mb-3 text-lg font-semibold">{t("account.changePassword")}</h2>
            {done ? (
              <>
                <p className="mb-4 text-sm text-emerald-700">{t("account.changed")}</p>
                <Button type="button" onClick={close}>OK</Button>
              </>
            ) : (
              <form onSubmit={save} className="space-y-3">
                <Field label={t("account.current")}>
                  <Input type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
                </Field>
                <Field label={t("account.next")} hint={t("account.nextHint")}>
                  <Input type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={next} onChange={(e) => setNext(e.target.value)} />
                </Field>
                <ErrorText error={error} />
                <div className="flex gap-2">
                  <Button disabled={busy}>{t("account.save")}</Button>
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

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { PRIVACY_VERSION } from "@eduquest/shared";
import { api } from "../api";
import { Button, ErrorText } from "./ui";
import { LanguageSwitch } from "./LanguageSwitch";
import { PrivacyNotice } from "./PrivacyNotice";

/**
 * Shown instead of the app until the current privacy notice is accepted (Phase 3.5). The API
 * refuses everything else until then too, so this is the friendly face of a server-side rule.
 */
export function ConsentGate() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.post("/auth/privacy", { version: PRIVACY_VERSION });
      await qc.invalidateQueries({ queryKey: ["me"] });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  const signOut = async () => {
    await api.post("/auth/logout").catch(() => undefined);
    qc.clear();
    navigate("/login");
  };
  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-50 to-sky-50 p-4">
      <div className="mx-auto max-w-2xl rounded-2xl bg-white p-8 shadow-lg">
        <div className="mb-4 flex items-center justify-between gap-2">
          <span className="text-2xl font-bold text-indigo-700">EduQuest</span>
          <LanguageSwitch signedIn />
        </div>
        <h1 className="mb-1 text-xl font-semibold">{t("consent.title")}</h1>
        <p className="mb-4 text-sm text-slate-600">{t("consent.lead")}</p>
        <div className="max-h-[55vh] overflow-y-auto rounded-lg border border-slate-200 p-4">
          <h2 className="mb-3 font-semibold">{t("privacy.title")}</h2>
          <PrivacyNotice />
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-4">
          <Button onClick={accept} disabled={busy}>{t("consent.agree")}</Button>
          <button type="button" onClick={signOut} className="text-sm text-slate-500 hover:text-rose-600">
            {t("consent.signOut")}
          </button>
        </div>
        <div className="mt-2"><ErrorText error={error} /></div>
      </div>
    </div>
  );
}

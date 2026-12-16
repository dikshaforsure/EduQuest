import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { PRIVACY_VERSION } from "@eduquest/shared";
import { api } from "../api";
import { Button, ErrorText } from "./ui";
import { PlainShell } from "./PlainShell";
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
    <PlainShell signedIn>
      <main className="mx-auto max-w-[68ch] px-4 pt-8 sm:px-6 md:pt-12">
        <h1 className="text-3xl font-bold md:text-4xl">{t("consent.title")}</h1>
        <p className="mt-2 text-lg text-pretty text-ink-muted">{t("consent.lead")}</p>
        <section aria-labelledby="consent-notice" className="mt-8 rounded-xl border border-seam bg-surface px-5 py-6 sm:px-8">
          <h2 id="consent-notice" className="mb-3 text-2xl font-bold">{t("privacy.title")}</h2>
          <PrivacyNotice level={3} />
        </section>
      </main>
      {/* The decision stays in reach while the notice is read, on a phone too. */}
      <div className="sticky bottom-0 z-10 mt-8 border-t border-seam bg-surface pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto max-w-[68ch] px-4 py-3 sm:px-6">
          <div className="mb-2 empty:hidden">
            <ErrorText error={error} />
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4">
            <Button onClick={accept} busy={busy} className="w-full sm:w-auto">
              {t("consent.agree")}
            </Button>
            <Button variant="ghost" onClick={signOut} className="w-full sm:w-auto">
              {t("consent.signOut")}
            </Button>
          </div>
        </div>
      </div>
    </PlainShell>
  );
}

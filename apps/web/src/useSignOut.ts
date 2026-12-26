import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "./api";

/** A dropped connection can leave a request hanging for minutes; give up long before that. */
const TIMEOUT_MS = 10_000;

/**
 * Signing out needs the server, because only it can clear the httpOnly session cookie. If it can't
 * be reached the person is still signed in, so say so: on a shared computer they must not walk away.
 */
export function useSignOut() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const signOut = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    let timer: number | undefined;
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS);
      });
      await Promise.race([api.post("/auth/logout"), timeout]);
      qc.clear();
      navigate("/login");
    } catch {
      setError(t("common.signOutFailed"));
    } finally {
      window.clearTimeout(timer);
      setBusy(false);
    }
  };
  return { signOut, busy, error };
}

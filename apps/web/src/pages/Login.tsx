import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type { Me } from "../types";
import { homeFor } from "../auth";
import { useTranslation } from "react-i18next";
import { Button, ErrorText, Field, Input } from "../components/ui";
import { LanguageSwitch } from "../components/LanguageSwitch";
import { setLanguage } from "../i18n";

export function AuthShell({ title, children }: { title: string; children: React.ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-indigo-50 to-sky-50 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-lg">
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="text-2xl font-bold text-indigo-700">EduQuest</span>
          <LanguageSwitch signedIn={false} />
        </div>
        <p className="mb-6 text-sm text-slate-500">{t("auth.tagline")}</p>
        <h1 className="mb-4 text-lg font-semibold">{title}</h1>
        {children}
        <Link to="/privacy" className="mt-6 block text-center text-xs text-slate-500 hover:text-indigo-700 hover:underline">
          {t("privacy.title")}
        </Link>
      </div>
    </div>
  );
}

export function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { t } = useTranslation();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post("/auth/login", { email, password });
      const me = await api.get<Me>("/auth/me");
      qc.setQueryData(["me"], me);
      await setLanguage(me.locale); // the account's language wins once signed in
      navigate(homeFor(me.role));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title={t("auth.signIn")}>
      <form onSubmit={submit} className="space-y-4">
        <Field label={t("common.email")}>
          <Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        <Field label={t("common.password")}>
          <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </Field>
        <ErrorText error={error} />
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? t("auth.signingIn") : t("auth.signIn")}
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-500">
        {t("auth.newSchool")}{" "}
        <Link to="/register" className="font-medium text-indigo-600 hover:underline">
          {t("auth.registerSchool")}
        </Link>
      </p>
    </AuthShell>
  );
}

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
import { Brand } from "../components/Layout";
import { KolamFigure } from "../components/icons";

/**
 * Sign-in and register (UI redesign, Persuade). The green panel carries the brand and the one drawn
 * kolam; the form sits on the plain ground. Phones get the panel as a band above the form.
 */
export function AuthShell({ title, children }: { title: string; children: React.ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="min-h-dvh bg-ground md:grid md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <section className="flex flex-col on-rail bg-rail px-5 pt-5 pb-6 text-white md:min-h-dvh md:px-12 md:py-10">
        <div className="flex items-center justify-between gap-3">
          <Brand />
          <LanguageSwitch signedIn={false} tone="rail" />
        </div>
        <div className="mt-6 flex items-center gap-5 md:mt-0 md:flex-1 md:flex-col md:items-start md:justify-center md:gap-12">
          <KolamFigure n={3} className="order-2 w-22 shrink-0 text-rail-ink md:hidden" />
          <KolamFigure className="hidden w-full max-w-[22rem] text-rail-ink md:order-1 md:block" />
          <p className="order-1 min-w-0 flex-1 font-display text-base leading-snug text-pretty text-white md:order-2 md:flex-none md:text-[1.75rem] md:leading-tight">
            {t("auth.tagline")}
          </p>
        </div>
      </section>
      <main className="flex flex-col px-5 py-8 md:px-12 md:py-10">
        <div className="mx-auto w-full max-w-sm md:my-auto">
          <h1 className="mb-6 text-2xl font-bold md:text-3xl">{title}</h1>
          {children}
        </div>
        <Link
          to="/privacy"
          className="mx-auto mt-10 inline-flex min-h-11 items-center px-2 text-sm text-ink-muted underline-offset-4 hover:text-action hover:underline"
        >
          {t("privacy.title")}
        </Link>
      </main>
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
      <form onSubmit={submit} className="space-y-5">
        <Field label={t("common.email")}>
          <Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        <Field label={t("common.password")}>
          <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </Field>
        <ErrorText error={error} />
        <Button type="submit" busy={busy} className="w-full">
          {busy ? t("auth.signingIn") : t("auth.signIn")}
        </Button>
      </form>
      <p className="mt-8 border-t border-seam pt-6 text-ink-muted">
        {t("auth.newSchool")}{" "}
        <Link to="/register" className="font-semibold text-action underline underline-offset-4 hover:text-action-hover">
          {t("auth.registerSchool")}
        </Link>
      </p>
    </AuthShell>
  );
}

import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type { Me } from "../types";
import { useTranslation } from "react-i18next";
import { Button, ErrorText, Field, Input } from "../components/ui";
import { setLanguage } from "../i18n";
import { AuthShell } from "./Login";

export function Register() {
  const [form, setForm] = useState({ schoolName: "", name: "", email: "", password: "" });
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post("/auth/register-school", form);
      if (i18n.language === "ta") await api.patch("/auth/me", { locale: "ta" }); // keep the language chosen on this page
      const me = await api.get<Me>("/auth/me");
      qc.setQueryData(["me"], me);
      await setLanguage(me.locale);
      navigate("/admin");
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title={t("auth.registerSchool")}>
      <form onSubmit={submit} className="space-y-5">
        <Field label={t("auth.schoolName")}>
          <Input autoComplete="organization" value={form.schoolName} onChange={set("schoolName")} required />
        </Field>
        <Field label={t("auth.adminName")}>
          <Input autoComplete="name" value={form.name} onChange={set("name")} required />
        </Field>
        <Field label={t("common.email")}>
          <Input type="email" autoComplete="email" value={form.email} onChange={set("email")} required />
        </Field>
        <Field label={t("common.password")} hint={t("auth.passwordHint")}>
          <Input type="password" autoComplete="new-password" value={form.password} onChange={set("password")} minLength={8} required />
        </Field>
        <ErrorText error={error} />
        <Button type="submit" busy={busy} className="w-full">
          {busy ? t("auth.creating") : t("auth.createSchool")}
        </Button>
      </form>
      <p className="mt-8 border-t border-seam pt-6 text-ink-muted">
        {t("auth.alreadyRegistered")}{" "}
        <Link to="/login" className="font-semibold text-action underline underline-offset-4 hover:text-action-hover">
          {t("auth.signIn")}
        </Link>
      </p>
    </AuthShell>
  );
}

import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { LANGS, setLanguage, type Lang } from "../i18n";

/** English / தமிழ். When signed in, the choice is saved to the account (emails use it too). */
export function LanguageSwitch({ signedIn }: { signedIn: boolean }) {
  const { i18n, t } = useTranslation();
  const qc = useQueryClient();
  const pick = async (l: Lang) => {
    await setLanguage(l);
    if (signedIn) {
      await api.patch("/auth/me", { locale: l }).catch(() => undefined);
      void qc.invalidateQueries({ queryKey: ["me"] });
    }
  };
  return (
    <div role="group" aria-label={t("common.language")} className="inline-flex overflow-hidden rounded-lg border border-slate-200 text-xs">
      {(Object.keys(LANGS) as Lang[]).map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-pressed={i18n.language === l}
          onClick={() => pick(l)}
          className={`px-2.5 py-1 ${i18n.language === l ? "bg-indigo-600 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}
        >
          {LANGS[l]}
        </button>
      ))}
    </div>
  );
}

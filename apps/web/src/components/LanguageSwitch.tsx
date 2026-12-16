import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { LANGS, setLanguage, type Lang } from "../i18n";
import { cx } from "./ui";

/** English / தமிழ். When signed in, the choice is saved to the account (emails use it too). */
export function LanguageSwitch({ signedIn, tone = "light" }: { signedIn: boolean; tone?: "light" | "rail" }) {
  const { i18n, t } = useTranslation();
  const qc = useQueryClient();
  const onRail = tone === "rail";
  const pick = async (l: Lang) => {
    await setLanguage(l);
    if (signedIn) {
      await api.patch("/auth/me", { locale: l }).catch(() => undefined);
      void qc.invalidateQueries({ queryKey: ["me"] });
    }
  };
  return (
    <div
      role="group"
      aria-label={t("common.language")}
      className={cx("inline-flex rounded-md border p-0.5", onRail ? "border-white/25" : "border-seam-strong bg-surface")}
    >
      {(Object.keys(LANGS) as Lang[]).map((l) => {
        const on = i18n.language === l;
        return (
          <button
            key={l}
            type="button"
            lang={l}
            aria-pressed={on}
            onClick={() => pick(l)}
            className={cx(
              "min-h-11 min-w-16 rounded-[4px] px-3 text-sm font-semibold transition-colors duration-150",
              on
                ? onRail
                  ? "bg-surface text-rail"
                  : "bg-rail text-white"
                : onRail
                  ? "text-rail-ink hover:bg-white/10 hover:text-white"
                  : "text-ink-muted hover:bg-sunk hover:text-ink",
            )}
          >
            {LANGS[l]}
          </button>
        );
      })}
    </div>
  );
}

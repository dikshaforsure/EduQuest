import { useTranslation } from "react-i18next";
import { PRIVACY_VERSION } from "@eduquest/shared";

const SECTIONS = ["who", "what", "why", "ai", "see", "keep", "rights", "children", "changes"] as const;
// These sections are lists: one item per line in the translation.
const LISTS = new Set<string>(["what", "keep"]);

/**
 * The privacy notice (Phase 3.5). The public /privacy page and the first-sign-in consent screen
 * both render this one component, so what people accept is exactly what the public page says.
 */
export function PrivacyNotice() {
  const { t, i18n } = useTranslation();
  const date = new Date(PRIVACY_VERSION).toLocaleDateString(i18n.language === "ta" ? "ta-IN" : "en-IN", { day: "numeric", month: "long", year: "numeric" });
  return (
    <article className="space-y-4 text-sm leading-relaxed text-slate-700">
      <p className="text-xs text-slate-500">{t("privacy.updated", { date })}</p>
      <p>{t("privacy.intro")}</p>
      {SECTIONS.map((s) => (
        <section key={s}>
          <h2 className="mb-1 font-semibold text-slate-900">{t(`privacy.${s}Title`)}</h2>
          {LISTS.has(s) ? (
            <ul className="list-disc space-y-1 pl-5">
              {t(`privacy.${s}`).split("\n").map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          ) : (
            <p>{t(`privacy.${s}`)}</p>
          )}
        </section>
      ))}
    </article>
  );
}

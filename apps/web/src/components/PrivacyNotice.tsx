import { useTranslation } from "react-i18next";
import { PRIVACY_VERSION } from "@eduquest/shared";
import { cx } from "./ui";

export const PRIVACY_SECTIONS = ["who", "what", "why", "ai", "see", "keep", "rights", "children", "changes"] as const;
// These sections are lists: one item per line in the translation.
const LISTS = new Set<string>(["what", "keep"]);

/** The in-page anchor for a section, used by the contents list on /privacy. */
export const privacyAnchor = (s: string) => `privacy-${s}`;

/**
 * The privacy notice (Phase 3.5). The public /privacy page and the first-sign-in consent screen
 * both render this one component, so what people accept is exactly what the public page says.
 * `level` is the heading level of its sections: 2 under the page's h1, 3 when an h2 introduces it.
 */
export function PrivacyNotice({ level = 2 }: { level?: 2 | 3 }) {
  const { t, i18n } = useTranslation();
  const date = new Date(PRIVACY_VERSION).toLocaleDateString(i18n.language === "ta" ? "ta-IN" : "en-IN", { day: "numeric", month: "long", year: "numeric" });
  const H = level === 2 ? "h2" : "h3";
  return (
    <article className="text-base leading-relaxed text-ink">
      <p className="text-sm text-ink-muted">{t("privacy.updated", { date })}</p>
      <p className="mt-3 text-lg leading-relaxed text-pretty">{t("privacy.intro")}</p>
      {PRIVACY_SECTIONS.map((s) => (
        <section key={s} id={privacyAnchor(s)} className="mt-8 scroll-mt-6 border-t border-seam pt-6">
          <H className={cx("mb-2 font-bold", level === 2 ? "text-xl" : "text-lg")}>{t(`privacy.${s}Title`)}</H>
          {LISTS.has(s) ? (
            <ul className="list-disc space-y-1.5 pl-5 marker:text-turmeric-deep">
              {t(`privacy.${s}`).split("\n").map((line) => (
                <li key={line} className="pl-1">{line}</li>
              ))}
            </ul>
          ) : (
            <p className="text-pretty">{t(`privacy.${s}`)}</p>
          )}
        </section>
      ))}
    </article>
  );
}

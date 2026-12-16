import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Icon } from "../components/icons";
import { PlainShell } from "../components/PlainShell";
import { PRIVACY_SECTIONS, PrivacyNotice, privacyAnchor } from "../components/PrivacyNotice";

/** Public: anyone can read the notice before they have an account, e.g. a parent asked to agree. */
export function Privacy() {
  const { t } = useTranslation();
  return (
    <PlainShell signedIn={false}>
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 md:py-12 lg:grid lg:grid-cols-[13rem_minmax(0,68ch)] lg:gap-14">
        <nav aria-labelledby="privacy-contents" className="hidden lg:block">
          <div className="sticky top-8">
            <p id="privacy-contents" className="mb-3 text-sm font-semibold text-ink-muted">
              {t("privacy.contents")}
            </p>
            <ul className="space-y-0.5 border-l border-seam">
              {PRIVACY_SECTIONS.map((s) => (
                <li key={s}>
                  <a
                    href={`#${privacyAnchor(s)}`}
                    className="-ml-px flex min-h-11 items-center border-l-2 border-transparent py-1 pl-3 text-sm text-ink-muted hover:border-action hover:text-ink"
                  >
                    {t(`privacy.${s}Title`)}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </nav>
        <div className="max-w-[68ch]">
          <h1 className="mb-2 text-3xl font-bold md:text-4xl">{t("privacy.title")}</h1>
          <PrivacyNotice />
          <Link
            to="/"
            className="mt-10 inline-flex min-h-11 items-center gap-2 rounded-md pr-2 font-semibold text-action hover:text-action-hover hover:underline"
          >
            <Icon name="arrowLeft" size={18} />
            {t("privacy.back")}
          </Link>
        </div>
      </main>
    </PlainShell>
  );
}

import { useTranslation } from "react-i18next";
import { KolamMark } from "./icons";

/**
 * Shown when a page fails to render (Phase 2.6). The error itself goes to Sentry, if it is set up.
 * Deliberately self-contained: no queries, no layout, nothing that could fail a second time.
 */
export function Crashed() {
  const { t } = useTranslation();
  return (
    <main className="grid min-h-dvh place-items-center bg-ground px-6 py-16">
      <div className="max-w-md text-center">
        <span className="mx-auto mb-6 block w-fit">
          <KolamMark size={56} loop="var(--color-action)" />
        </span>
        <h1 className="mb-2 font-display text-2xl font-bold text-balance" style={{ fontStretch: "112.5%" }}>
          {t("common.crashed")}
        </h1>
        <p className="mb-6 text-ink-muted text-pretty">{t("common.crashedHint")}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={() => location.reload()}
            className="inline-flex min-h-11 items-center rounded-md bg-action px-5 font-semibold text-white transition-colors duration-150 hover:bg-action-hover"
          >
            {t("common.reload")}
          </button>
          <a href="/" className="inline-flex min-h-11 items-center rounded-md px-4 font-semibold text-action underline-offset-4 hover:underline">
            {t("common.home")}
          </a>
        </div>
      </div>
    </main>
  );
}

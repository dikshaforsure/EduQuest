import { useTranslation } from "react-i18next";

/** Shown when a page fails to render (Phase 2.6). The error itself goes to Sentry, if it is set up. */
export function Crashed() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto mt-24 max-w-md space-y-3 p-6 text-center">
      <h1 className="text-xl font-semibold text-slate-900">{t("common.crashed")}</h1>
      <button type="button" onClick={() => location.reload()} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white">
        {t("common.reload")}
      </button>
    </div>
  );
}

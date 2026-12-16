import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { LanguageSwitch } from "../components/LanguageSwitch";
import { PrivacyNotice } from "../components/PrivacyNotice";

/** Public: anyone can read the notice before they have an account, e.g. a parent asked to agree. */
export function Privacy() {
  const { t } = useTranslation();
  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-50 to-sky-50 p-4">
      <div className="mx-auto max-w-2xl rounded-2xl bg-white p-8 shadow-lg">
        <div className="mb-4 flex items-center justify-between gap-2">
          <span className="text-2xl font-bold text-indigo-700">EduQuest</span>
          <LanguageSwitch signedIn={false} />
        </div>
        <h1 className="mb-4 text-xl font-semibold">{t("privacy.title")}</h1>
        <PrivacyNotice />
        <Link to="/" className="mt-6 inline-block text-sm text-indigo-600 hover:underline">
          ← {t("privacy.back")}
        </Link>
      </div>
    </div>
  );
}

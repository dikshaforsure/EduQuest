import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { en } from "./en";
import { ta } from "./ta";

/**
 * UI language (Phase 2.5). Signed in, the user's saved language wins (it is also used for their
 * emails); on the sign-in page the last choice on this device is used.
 */
export const LANGS = { en: "English", ta: "தமிழ்" } as const;
export type Lang = keyof typeof LANGS;
const KEY = "eq.lang";
const saved = localStorage.getItem(KEY);
const initial: Lang = saved === "ta" || saved === "en" ? saved : navigator.language.startsWith("ta") ? "ta" : "en";

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, ta: { translation: ta } },
  lng: initial,
  fallbackLng: "en",
  interpolation: { escapeValue: false }, // React already escapes
});
document.documentElement.lang = initial;

export function setLanguage(l: Lang) {
  localStorage.setItem(KEY, l);
  document.documentElement.lang = l;
  return i18n.changeLanguage(l);
}

/** Dates in the UI language, Indian conventions. */
export const dateLocale = () => (i18n.language === "ta" ? "ta-IN" : "en-IN");
export const fmtDate = (d: string | Date, withTime = true) =>
  new Date(d).toLocaleString(dateLocale(), withTime ? { dateStyle: "medium", timeStyle: "short" } : { dateStyle: "medium" });

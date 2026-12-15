import "i18next";
import type { en } from "./en";

// Type-checks every t("...") key against the English strings, and ta.ts is typed as typeof en,
// so a missing Tamil string or a mistyped key fails `npm run typecheck`.
declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "translation";
    resources: { translation: typeof en };
  }
}

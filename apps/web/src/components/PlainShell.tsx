import type { ReactNode } from "react";
import { Brand } from "./Layout";
import { LanguageSwitch } from "./LanguageSwitch";

/**
 * The frame for pages outside the app's navigation: the privacy notice and the consent screen.
 * A green bar with the name and the language switch, then the page on the plain ground.
 */
export function PlainShell({ signedIn, children }: { signedIn: boolean; children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-ground">
      <header className="on-rail bg-rail text-white">
        <div className="mx-auto flex min-h-16 max-w-5xl items-center justify-between gap-3 px-4 py-2 sm:px-6">
          <Brand />
          <LanguageSwitch signedIn={signedIn} tone="rail" />
        </div>
      </header>
      {children}
    </div>
  );
}

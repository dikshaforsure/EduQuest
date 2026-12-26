import { useEffect, useRef, useState, type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../api";
import type { Me } from "../types";
import { useSignOut } from "../useSignOut";
import { LanguageSwitch } from "./LanguageSwitch";
import { NotificationBell } from "./Notifications";
import { FeedbackButton, FeedbackDialog } from "./FeedbackButton";
import { ChangePassword, ChangePasswordDialog } from "./ChangePassword";
import { navFor, type NavKey } from "../nav";
import { Dialog, ErrorText, IconButton, Spinner, cx } from "./ui";
import { Icon, KolamMark, type IconName } from "./icons";

const NAV_ICON: Record<NavKey, IconName> = {
  dashboard: "dashboard",
  school: "school",
  people: "people",
  traces: "traces",
  feedback: "feedback",
  assignments: "list",
  games: "games",
  documents: "documents",
  copilot: "copilot",
  questions: "questions",
  insights: "insights",
  quality: "quality",
  ask: "ask",
  myAssignments: "list",
  myProgress: "progress",
  coach: "coach",
  children: "children",
};

/**
 * The signed-in shell (UI redesign, Phase 2).
 * - Tablet and desktop: a green rail with the links, notifications and the account controls.
 * - Phone: a green top bar with notifications and a menu; students also get a bottom nav,
 *   because their four pages are what they switch between all day.
 */
export function Layout({ me, children }: { me: Me; children: ReactNode }) {
  const { t } = useTranslation();
  const [menu, setMenu] = useState(false);
  // A dialog opened from the phone menu replaces the menu instead of stacking on top of it.
  const [fromMenu, setFromMenu] = useState<"feedback" | "password" | null>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const openFromMenu = (d: "feedback" | "password") => {
    setMenu(false);
    setFromMenu(d);
  };
  const closeFromMenu = () => {
    setFromMenu(null);
    menuButton.current?.focus();
  };
  const links = navFor(me);
  const bottomNav = me.role === "STUDENT";

  return (
    <div className="min-h-dvh bg-ground md:grid md:grid-cols-[15.5rem_minmax(0,1fr)]">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-surface px-4 py-3 font-semibold text-action focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        {t("common.skipToContent")}
      </a>

      {/* Phone: top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-1 on-rail bg-rail pr-1 pl-4 text-white md:hidden">
        <Brand />
        <span className="ml-auto" />
        <NotificationBell align="right" />
        <IconButton ref={menuButton} icon="menu" label={t("common.menu")} aria-haspopup="dialog" onClick={() => setMenu(true)} className="text-white hover:bg-white/10" />
      </header>

      {/* Tablet and desktop: rail */}
      <aside className="sticky top-0 hidden h-dvh flex-col overflow-y-auto on-rail bg-rail text-rail-ink md:flex">
        <div className="flex items-start justify-between gap-2 px-4 pt-5 pb-4">
          <div className="min-w-0 text-white">
            <Brand />
            <div className="mt-1.5 truncate pl-0.5 text-xs text-rail-ink">{me.schoolName}</div>
          </div>
          <NotificationBell align="left" />
        </div>
        <nav aria-label={t("common.mainNav")} className="flex-1 px-3">
          <ul className="space-y-1">
            {links.map(([to, key]) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end
                  className={({ isActive }) =>
                    cx(
                      "flex min-h-11 items-center gap-3 rounded-md px-3 py-2 text-sm leading-snug transition-colors duration-150",
                      isActive ? "bg-surface font-semibold text-rail" : "font-medium text-rail-ink hover:bg-white/10 hover:text-white",
                    )
                  }
                >
                  <Icon name={NAV_ICON[key]} className="shrink-0" />
                  {t(`nav.${key}`)}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="mt-6 border-t border-white/15 px-4 py-4">
          <Account me={me} tone="rail" />
        </div>
      </aside>

      <main id="main" tabIndex={-1} className={cx("min-w-0 px-4 py-5 outline-none sm:px-6 md:px-10 md:py-9", bottomNav && "pb-28 md:pb-9")}>
        <div className="mx-auto max-w-5xl">{children}</div>
      </main>

      {/* Phone: student bottom nav */}
      {bottomNav && (
        <nav
          aria-label={t("common.mainNav")}
          className="fixed inset-x-0 bottom-0 z-30 border-t border-seam bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
        >
          <ul className="grid" style={{ gridTemplateColumns: `repeat(${links.length}, minmax(0, 1fr))` }}>
            {links.map(([to, key]) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end
                  aria-label={key === "ask" && t("nav.askShort") !== t("nav.ask") ? t("nav.ask") : undefined}
                  className={({ isActive }) =>
                    cx(
                      "flex min-h-16 flex-col items-center justify-center gap-1 border-t-[3px] px-1 pt-1.5 pb-2 text-center text-xs leading-tight transition-colors duration-150",
                      isActive ? "border-action font-semibold text-action" : "border-transparent font-medium text-ink-muted hover:text-ink",
                    )
                  }
                >
                  <Icon name={NAV_ICON[key]} size={22} />
                  <span className="line-clamp-2">{key === "ask" ? t("nav.askShort") : t(`nav.${key}`)}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      )}

      {/* Phone: menu */}
      <Dialog open={menu} onClose={() => setMenu(false)} title={bottomNav ? t("common.account") : t("common.menu")}>
        {!bottomNav && (
          <nav aria-label={t("common.mainNav")} className="-mx-2 mb-4 border-b border-seam pb-3">
            <ul>
              {links.map(([to, key]) => (
                <li key={to}>
                  <NavLink
                    to={to}
                    end
                    onClick={() => setMenu(false)}
                    className={({ isActive }) =>
                      cx(
                        "flex min-h-11 items-center gap-3 rounded-md px-2 text-base",
                        isActive ? "bg-action-tint font-semibold text-action" : "text-ink hover:bg-sunk",
                      )
                    }
                  >
                    <Icon name={NAV_ICON[key]} />
                    {t(`nav.${key}`)}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        )}
        <Account me={me} tone="light" onOpenDialog={openFromMenu} />
      </Dialog>
      <FeedbackDialog open={fromMenu === "feedback"} onClose={closeFromMenu} />
      <ChangePasswordDialog open={fromMenu === "password"} onClose={closeFromMenu} />
    </div>
  );
}

export function Brand() {
  return (
    <span className="flex items-center gap-2.5 font-display text-xl leading-none font-bold" style={{ fontStretch: "112.5%" }}>
      <KolamMark size={26} />
      EduQuest
    </span>
  );
}

/** Who is signed in, their language and email settings, feedback, password, and, set apart, sign out. */
function Account({ me, tone, onOpenDialog }: { me: Me; tone: "rail" | "light"; onOpenDialog?: (d: "feedback" | "password") => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const onRail = tone === "rail";
  const { signOut, busy: signingOut, error: signOutError } = useSignOut();
  // The rail scrolls on a short screen, and this sits at its very end.
  const signOutRow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (signOutError) signOutRow.current?.scrollIntoView({ block: "nearest" });
  }, [signOutError]);
  const quiet = cx(
    "flex min-h-11 w-full items-center gap-2.5 rounded-md px-2 text-left text-sm font-medium transition-colors duration-150",
    onRail ? "text-rail-ink hover:bg-white/10 hover:text-white" : "text-ink hover:bg-sunk",
  );
  return (
    <div className="space-y-3">
      <div>
        <div className={cx("font-semibold", onRail ? "text-white" : "text-ink")}>{me.name}</div>
        <div className={cx("text-xs", onRail ? "text-rail-ink" : "text-ink-muted")}>
          {t(`roles.${me.role}`)}
          {!onRail && `, ${me.schoolName}`}
        </div>
      </div>
      <LanguageSwitch signedIn tone={tone} />
      <label className={cx("flex min-h-11 cursor-pointer items-center gap-2.5 px-2 text-sm", onRail ? "text-rail-ink" : "text-ink")}>
        <input
          type="checkbox"
          className={cx("size-[18px] shrink-0", onRail && "accent-turmeric")}
          checked={me.emailNotifications}
          onChange={async (e) => {
            await api.patch("/auth/me", { emailNotifications: e.target.checked }).catch(() => undefined);
            void qc.invalidateQueries({ queryKey: ["me"] });
          }}
        />
        {t("common.emailMe")}
      </label>
      <div className="-mx-2 space-y-0.5">
        <FeedbackButton className={quiet} onOpen={onOpenDialog && (() => onOpenDialog("feedback"))} />
        <ChangePassword className={quiet} onOpen={onOpenDialog && (() => onOpenDialog("password"))} />
      </div>
      <div ref={signOutRow} className={cx("-mx-2 border-t pt-3", onRail ? "border-white/15" : "border-seam")}>
        <div className="mb-2 empty:hidden">
          <ErrorText error={signOutError} />
        </div>
        <button type="button" onClick={signOut} aria-busy={signingOut || undefined} className={cx(quiet, onRail ? "hover:text-white" : "text-late hover:bg-late-tint")}>
          {signingOut ? <Spinner /> : <Icon name="signOut" />}
          {t("common.signOut")}
        </button>
      </div>
    </div>
  );
}

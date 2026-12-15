import type { ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../api";
import type { Me } from "../types";
import { LanguageSwitch } from "./LanguageSwitch";
import { NotificationBell } from "./Notifications";

type NavKey =
  | "dashboard" | "school" | "people" | "traces"
  | "assignments" | "games" | "documents" | "copilot" | "questions" | "insights" | "quality" | "ask"
  | "myAssignments" | "myProgress" | "coach" | "children";

const NAV: Record<Me["role"], [string, NavKey][]> = {
  ADMIN: [
    ["/admin", "dashboard"],
    ["/admin/school", "school"],
    ["/admin/people", "people"],
    ["/admin/traces", "traces"],
  ],
  TEACHER: [
    ["/teacher/assignments", "assignments"],
    ["/teacher/games", "games"],
    ["/teacher/documents", "documents"],
    ["/teacher/copilot", "copilot"],
    ["/teacher/questions", "questions"],
    ["/teacher/insights", "insights"],
    ["/teacher/quality", "quality"],
    ["/ask", "ask"],
  ],
  STUDENT: [
    ["/student", "myAssignments"],
    ["/student/progress", "myProgress"],
    ["/student/coach", "coach"],
    ["/ask", "ask"],
  ],
  PARENT: [["/parent", "children"]],
};

export function Layout({ me, children }: { me: Me; children: ReactNode }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const logout = async () => {
    await api.post("/auth/logout");
    qc.clear();
    navigate("/login");
  };
  return (
    <div className="flex min-h-screen">
      <aside className="flex w-60 shrink-0 flex-col border-r border-slate-200 bg-white">
        <div className="flex items-start justify-between gap-2 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <div className="text-lg font-bold text-indigo-700">EduQuest</div>
            <div className="truncate text-xs text-slate-500">{me.schoolName}</div>
          </div>
          <NotificationBell />
        </div>
        <nav className="flex-1 space-y-1 p-3">
          {NAV[me.role].map(([to, key]) => (
            <NavLink
              key={to}
              to={to}
              end
              className={({ isActive }) =>
                `block rounded-lg px-3 py-2 text-sm ${isActive ? "bg-indigo-50 font-medium text-indigo-700" : "text-slate-600 hover:bg-slate-50"}`
              }
            >
              {t(`nav.${key}`)}
            </NavLink>
          ))}
        </nav>
        <div className="space-y-2 border-t border-slate-200 p-4 text-sm">
          <LanguageSwitch signedIn />
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={me.emailNotifications}
              onChange={async (e) => {
                await api.patch("/auth/me", { emailNotifications: e.target.checked }).catch(() => undefined);
                void qc.invalidateQueries({ queryKey: ["me"] });
              }}
            />
            {t("common.emailMe")}
          </label>
          <div>
            <div className="font-medium text-slate-800">{me.name}</div>
            <div className="text-xs text-slate-500">{t(`roles.${me.role}`)}</div>
          </div>
          <button onClick={logout} className="text-xs text-slate-500 hover:text-rose-600">
            {t("common.signOut")}
          </button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-8">{children}</main>
    </div>
  );
}

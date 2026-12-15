import type { ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type { Me } from "../types";

const NAV: Record<Me["role"], [string, string][]> = {
  ADMIN: [
    ["/admin", "Dashboard"],
    ["/admin/school", "Classes & Subjects"],
    ["/admin/people", "Teachers & Students"],
    ["/admin/traces", "AI Traces"],
  ],
  TEACHER: [
    ["/teacher/assignments", "Assignments"],
    ["/teacher/games", "Game Repository"],
    ["/teacher/documents", "Documents"],
    ["/teacher/copilot", "AI Copilot"],
    ["/teacher/questions", "Questions & Quizzes"],
    ["/teacher/insights", "Class Insights"],
    ["/teacher/quality", "Question Quality"],
    ["/ask", "Ask the Syllabus"],
  ],
  STUDENT: [
    ["/student", "My Assignments"],
    ["/student/progress", "My Progress"],
    ["/student/coach", "Study Coach"],
    ["/ask", "Ask the Syllabus"],
  ],
};

export function Layout({ me, children }: { me: Me; children: ReactNode }) {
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
        <div className="border-b border-slate-200 px-5 py-4">
          <div className="text-lg font-bold text-indigo-700">EduQuest</div>
          <div className="truncate text-xs text-slate-500">{me.schoolName}</div>
        </div>
        <nav className="flex-1 space-y-1 p-3">
          {NAV[me.role].map(([to, label]) => (
            <NavLink
              key={to}
              to={to}
              end
              className={({ isActive }) =>
                `block rounded-lg px-3 py-2 text-sm ${isActive ? "bg-indigo-50 font-medium text-indigo-700" : "text-slate-600 hover:bg-slate-50"}`
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-slate-200 p-4 text-sm">
          <div className="font-medium text-slate-800">{me.name}</div>
          <div className="mb-2 text-xs capitalize text-slate-500">{me.role.toLowerCase()}</div>
          <button onClick={logout} className="text-xs text-slate-500 hover:text-rose-600">
            Sign out
          </button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-8">{children}</main>
    </div>
  );
}

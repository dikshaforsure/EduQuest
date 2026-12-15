import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { api } from "../api";
import { fmtDate } from "../i18n";

interface Note {
  id: string;
  kind: "ASSIGNMENT_NEW" | "ASSIGNMENT_DUE" | "WEEKLY_SUMMARY";
  values: { title?: string; dueAt?: string | null; child?: string; children?: string[] };
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

/** Notifications are stored as a kind plus values, so they read in whichever language is on. */
function text(n: Note, t: TFunction) {
  const v = n.values;
  const when = v.dueAt ? fmtDate(v.dueAt) : "";
  if (n.kind === "ASSIGNMENT_NEW") return v.dueAt ? t("notifications.newDue", { title: v.title, when }) : t("notifications.new", { title: v.title });
  if (n.kind === "ASSIGNMENT_DUE") return v.child ? t("notifications.childDue", { child: v.child, title: v.title, when }) : t("notifications.due", { title: v.title, when });
  return t("notifications.weekly");
}

export function NotificationBell() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const { data } = useQuery({ queryKey: ["notifications"], queryFn: () => api.get<{ items: Note[]; unread: number }>("/notifications"), refetchInterval: 60_000 });
  const read = useMutation({
    mutationFn: (ids?: string[]) => api.post("/notifications/read", ids ? { ids } : {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });
  useEffect(() => {
    const close = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  const unread = data?.unread ?? 0;

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={t("notifications.title")}
        className="relative rounded-lg px-2 py-1 text-slate-600 hover:bg-slate-100"
      >
        <span aria-hidden>🔔</span>
        {unread > 0 && <span className="absolute -right-1 -top-1 rounded-full bg-rose-600 px-1.5 text-[10px] font-semibold text-white">{unread}</span>}
      </button>
      {open && (
        <div className="absolute left-0 z-20 mt-2 w-80 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
          <div className="flex items-center justify-between px-2 py-1">
            <span className="text-sm font-semibold">{t("notifications.title")}</span>
            {unread > 0 && (
              <button type="button" onClick={() => read.mutate(undefined)} className="text-xs text-indigo-600 hover:underline">
                {t("notifications.markAll")}
              </button>
            )}
          </div>
          {!data?.items.length ? (
            <p className="px-2 py-4 text-center text-sm text-slate-500">{t("notifications.empty")}</p>
          ) : (
            <ul className="max-h-96 overflow-y-auto">
              {data.items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => {
                      if (!n.readAt) read.mutate([n.id]);
                      setOpen(false);
                      if (n.link) navigate(n.link);
                    }}
                    className={`w-full rounded-lg px-2 py-2 text-left text-sm hover:bg-slate-50 ${n.readAt ? "text-slate-500" : "font-medium text-slate-800"}`}
                  >
                    {text(n, t)}
                    <span className="block text-xs font-normal text-slate-400">{fmtDate(n.createdAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

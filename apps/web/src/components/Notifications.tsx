import { useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { api } from "../api";
import { fmtDate } from "../i18n";
import { IconButton, cx } from "./ui";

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

/** The bell and its panel. Escape or a click outside closes it, and focus goes back to the bell. */
export function NotificationBell({ align = "left" }: { align?: "left" | "right" }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const bell = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const { data } = useQuery({ queryKey: ["notifications"], queryFn: () => api.get<{ items: Note[]; unread: number }>("/notifications"), refetchInterval: 60_000 });
  const read = useMutation({
    mutationFn: (ids?: string[]) => api.post("/notifications/read", ids ? { ids } : {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });
  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      bell.current?.focus();
    };
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const unread = data?.unread ?? 0;

  return (
    <div ref={box} className="relative">
      <IconButton
        ref={bell}
        icon="bell"
        label={t("notifications.title")}
        badge={unread}
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls={panelId}
        className="text-white hover:bg-white/10"
      />
      {open && (
        <div
          id={panelId}
          className={cx(
            "absolute z-40 mt-2 w-[min(22rem,calc(100vw-1rem))] [--focus-ring:var(--color-action)] animate-rise rounded-xl border border-seam bg-surface p-2 text-ink shadow-lg",
            align === "left" ? "left-0" : "-right-12",
          )}
        >
          <div className="flex min-h-11 items-center justify-between gap-2 px-2">
            <h2 className="text-base font-semibold">{t("notifications.title")}</h2>
            {unread > 0 && (
              <button type="button" onClick={() => read.mutate(undefined)} className="min-h-11 px-2 text-sm font-semibold text-action hover:underline">
                {t("notifications.markAll")}
              </button>
            )}
          </div>
          {!data?.items.length ? (
            <p className="px-2 py-6 text-center text-sm text-ink-muted">{t("notifications.empty")}</p>
          ) : (
            <ul className="max-h-[min(24rem,70dvh)] overflow-y-auto">
              {data.items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => {
                      if (!n.readAt) read.mutate([n.id]);
                      setOpen(false);
                      if (n.link) navigate(n.link);
                    }}
                    className="flex w-full items-start gap-2.5 rounded-md px-2 py-2.5 text-left text-sm hover:bg-sunk"
                  >
                    <span aria-hidden="true" className={cx("mt-1.5 size-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-turmeric-deep")} />
                    <span className={n.readAt ? "text-ink-muted" : "font-semibold text-ink"}>
                      {text(n, t)}
                      <span className="mt-0.5 block text-xs font-normal text-ink-muted">{fmtDate(n.createdAt)}</span>
                    </span>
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

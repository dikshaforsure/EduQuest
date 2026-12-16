import { useTranslation } from "react-i18next";
import { Link, type LinkProps } from "react-router-dom";
import {
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactElement,
  type ReactNode,
  type Ref,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { Icon, type IconName } from "./icons";

/*
 * Shared UI primitives (UI redesign, Phase 2: the Kolam foundation). Built on the tokens in
 * index.css. Every control is at least 44px tall and shows the global focus ring.
 */

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

type Variant = "primary" | "secondary" | "danger" | "ghost";

const base =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 text-sm font-semibold leading-tight transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-55 aria-disabled:cursor-not-allowed aria-disabled:opacity-55";
const variants: Record<Variant, string> = {
  primary: "bg-action text-on-action hover:bg-action-hover",
  secondary: "border-[1.5px] border-action bg-surface text-action hover:bg-action-tint",
  danger: "bg-late text-white hover:bg-late-hover",
  ghost: "text-ink-muted hover:bg-sunk hover:text-ink",
};

/** Class string for anything that should look like a button (links included). */
export const buttonClass = (variant: Variant = "primary", className?: string) => cx(base, variants[variant], className);

export function Button({
  variant = "primary",
  busy,
  className,
  children,
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; busy?: boolean }) {
  return (
    <button {...p} disabled={p.disabled || busy} aria-busy={busy || undefined} className={buttonClass(variant, className)}>
      {busy && <Spinner />}
      {children}
    </button>
  );
}

/** A router link styled as a button: one interactive element, never a button inside a link. */
export function ButtonLink({ variant = "primary", className, ...p }: LinkProps & { variant?: Variant }) {
  return <Link {...p} className={buttonClass(variant, className)} />;
}

/** A square 44px icon-only button. `label` is required: it is the accessible name and the tooltip. */
export function IconButton({
  icon,
  label,
  className,
  badge,
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: IconName; label: string; badge?: number; ref?: Ref<HTMLButtonElement> }) {
  return (
    <button
      type="button"
      aria-label={badge ? `${label} (${badge})` : label}
      title={label}
      {...p}
      className={cx("relative inline-grid size-11 shrink-0 place-items-center rounded-md transition-colors duration-150", className)}
    >
      <Icon name={icon} size={22} />
      {badge ? (
        <span aria-hidden="true" className="absolute top-1 right-0.5 min-w-[1.15rem] rounded-full bg-turmeric px-1 text-center text-[11px] leading-[1.15rem] font-bold text-ink">
          {badge > 99 ? "99+" : badge}
        </span>
      ) : null}
    </button>
  );
}

const field =
  "block min-h-11 w-full rounded-md border border-seam-strong bg-surface px-3 py-2 text-base text-ink placeholder:text-ink-muted transition-colors duration-150 hover:border-ink-muted focus-visible:border-action focus-visible:outline-2 focus-visible:outline-offset-0 aria-invalid:border-late disabled:bg-sunk disabled:text-ink-muted";

export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(field, p.className)} />;
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={cx(field, "leading-normal", p.className)} />;
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cx(field, "pr-8", p.className)} />;

/**
 * A visible label around one control, with an optional hint and an error. The hint and error are
 * linked to the control with aria-describedby, and an error marks it aria-invalid.
 */
export function Field({ label, children, hint, error }: { label: string; children: ReactNode; hint?: string; error?: string | null }) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const described = [hintId, errorId].filter(Boolean).join(" ") || undefined;
  const control = isValidElement(children)
    ? cloneElement(children as ReactElement<Record<string, unknown>>, {
        "aria-describedby": described,
        "aria-invalid": error ? true : undefined,
      })
    : children;
  return (
    <label className="block space-y-1.5">
      <span className="block text-sm font-semibold text-ink">{label}</span>
      {control}
      {hint && (
        <span id={hintId} className="block text-xs text-ink-muted">
          {hint}
        </span>
      )}
      {error && (
        <span id={errorId} className="flex items-start gap-1.5 text-sm font-medium text-late">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
          {error}
        </span>
      )}
    </label>
  );
}

export function Card({ children, className, title, action }: { children: ReactNode; className?: string; title?: string; action?: ReactNode }) {
  return (
    <section className={cx("rounded-xl border border-seam bg-surface p-4 sm:p-5", className)}>
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-lg font-semibold text-ink">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

type Tone = "slate" | "green" | "amber" | "rose" | "indigo";
const tones: Record<Tone, string> = {
  slate: "bg-sunk text-ink-muted",
  green: "bg-done-tint text-done",
  amber: "bg-turmeric-tint text-turmeric-ink",
  rose: "bg-late-tint text-late",
  indigo: "bg-action-tint text-action",
};

export function Badge({ children, tone = "slate" }: { children: ReactNode; tone?: Tone }) {
  return <span className={cx("inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-xs font-semibold", tones[tone])}>{children}</span>;
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-[-0.01em] text-ink sm:text-3xl" style={{ fontStretch: "112.5%" }}>
          {title}
        </h1>
        {subtitle && <p className="mt-1 max-w-[65ch] text-sm text-ink-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

/** An error, announced to screen readers when it appears. Says what failed; the page offers the way out. */
export function ErrorText({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p role="alert" className="flex items-start gap-2 rounded-md border border-late/30 bg-late-tint px-3 py-2.5 text-sm text-ink">
      <Icon name="alert" size={18} className="mt-0.5 shrink-0 text-late" />
      <span>{error instanceof Error ? error.message : String(error)}</span>
    </p>
  );
}

/** A quiet confirmation, announced politely. */
export function Notice({ children, tone = "done" }: { children: ReactNode; tone?: "done" | "info" }) {
  return (
    <p role="status" className={cx("flex items-start gap-2 rounded-md px-3 py-2.5 text-sm", tone === "done" ? "bg-done-tint text-done" : "bg-sunk text-ink")}>
      <Icon name={tone === "done" ? "check" : "info"} size={18} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/** Nothing here yet. `children` says why; `action` is the next step, when there is one. */
export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-seam-strong/60 bg-surface px-6 py-8 text-center">
      <PulliDots />
      <p className="max-w-[48ch] text-sm text-ink-muted">{children}</p>
      {action}
    </div>
  );
}

/** Three loose pulli dots, not yet joined: the empty state's mark. */
function PulliDots() {
  return (
    <svg width="56" height="16" viewBox="0 0 56 16" aria-hidden="true" className="text-seam-strong">
      <g fill="currentColor">
        <circle cx="8" cy="8" r="3.5" />
        <circle cx="28" cy="8" r="3.5" />
        <circle cx="48" cy="8" r="3.5" />
      </g>
    </svg>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cx("inline-block size-4 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent", className)} />;
}

/** Loading text, announced politely. Prefer Skeleton where the shape of the content is known. */
export function Loading({ label }: { label?: string }) {
  const { t } = useTranslation();
  return (
    <p role="status" className="flex items-center gap-2 text-sm text-ink-muted">
      <Spinner className="text-action" />
      {label ?? t("common.loading")}
    </p>
  );
}

/** A placeholder block in the shape of the content that is coming. Static under reduced motion. */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cx("block animate-pulse rounded-md bg-sunk motion-reduce:animate-none", className)} />;
}

/**
 * A modal dialog on the native <dialog> element: focus moves in and is kept there, Escape closes it,
 * and focus returns to the control that opened it. Clicking the backdrop does not close it, so
 * nothing typed is lost by a stray tap.
 */
export function Dialog({
  open,
  onClose,
  title,
  children,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  size?: "sm" | "md";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const { t } = useTranslation();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className={cx(
        "m-auto w-[calc(100%-2rem)] rounded-2xl border border-seam bg-surface p-0 text-ink shadow-xl open:animate-rise",
        size === "sm" ? "max-w-sm" : "max-w-md",
      )}
    >
      {open && (
        <div className="p-5 sm:p-6">
          <div className="mb-3 flex items-start justify-between gap-3">
            <h2 id={titleId} className="pt-2 text-xl font-semibold">
              {title}
            </h2>
            <IconButton icon="close" label={t("common.close")} onClick={onClose} className="-mr-2 -mt-1 text-ink-muted hover:bg-sunk hover:text-ink" />
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

/** Chapter mastery: the bar, the percentage, and the band in words, so colour is never the only cue. */
export function MasteryBar({ value }: { value: number }) {
  const pct = Math.round(value * 100);
  const band = value >= 0.95 ? "high" : value >= 0.6 ? "mid" : "low";
  const fill = { high: "bg-done-fill", mid: "bg-turmeric-deep", low: "bg-late" }[band];
  return (
    <div className="flex items-center gap-3">
      <div className="h-2.5 flex-1 overflow-hidden rounded-sm bg-sunk" role="img" aria-label={`${pct}%`}>
        <div className={cx("h-full rounded-sm", fill)} style={{ width: `${Math.max(pct, 2)}%` }} />
      </div>
      <span className="w-11 text-right text-sm font-semibold tabular-nums text-ink">{pct}%</span>
    </div>
  );
}

interface ConfirmOptions {
  /** The question, naming the thing: "Delete Acids and bases check?" */
  title: string;
  /** What happens, when the title alone does not say it. */
  body?: string;
  /** The verb on the button: "Delete", "Remove". */
  confirmLabel: string;
}

/**
 * A styled replacement for window.confirm for destructive actions: `if (await ask({...})) del()`.
 * Render the returned element once in the component. Cancel is the safe default (Escape, ✕, Cancel).
 */
export function useConfirm() {
  const { t } = useTranslation();
  const [state, setState] = useState<{ opts: ConfirmOptions; resolve: (ok: boolean) => void } | null>(null);
  const ask = useCallback((opts: ConfirmOptions) => new Promise<boolean>((resolve) => setState({ opts, resolve })), []);
  const settle = (ok: boolean) => {
    state?.resolve(ok);
    setState(null);
  };
  const element = (
    <Dialog open={!!state} onClose={() => settle(false)} title={state?.opts.title ?? ""} size="sm">
      {state?.opts.body && <p className="text-ink-muted">{state.opts.body}</p>}
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={() => settle(false)}>
          {t("common.cancel")}
        </Button>
        <Button variant="danger" onClick={() => settle(true)}>
          {state?.opts.confirmLabel}
        </Button>
      </div>
    </Dialog>
  );
  return [ask, element] as const;
}

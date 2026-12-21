import { useEffect, useId, useRef, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";

export type BadgeVariant =
  | "success"
  | "warning"
  | "error"
  | "berry"
  | "neutral"
  | "obsidian";

const BADGE_STYLES: Record<BadgeVariant, { wrap: string; dot: string }> = {
  success: {
    wrap: "bg-success-container text-on-success-container",
    dot: "bg-success",
  },
  warning: {
    wrap: "bg-warning-container text-on-warning-container",
    dot: "bg-warning",
  },
  error: {
    wrap: "bg-light-error-container text-light-on-error-container",
    dot: "bg-light-error",
  },
  berry: {
    wrap: "bg-light-primary text-light-on-primary",
    dot: "bg-light-inverse-primary",
  },
  neutral: {
    wrap: "bg-light-surface-container-low text-light-on-surface-variant border border-light-outline-variant",
    dot: "bg-light-outline",
  },
  obsidian: {
    wrap: "bg-dark-surface-container-high text-light-inverse-on-surface border border-dark-outline-variant",
    dot: "bg-light-inverse-primary",
  },
};

export function StatusBadge({
  label,
  variant = "neutral",
  dot = false,
  className = "",
}: {
  label: string;
  variant?: BadgeVariant;
  dot?: boolean;
  className?: string;
}) {
  const st = BADGE_STYLES[variant];
  return (
    <span
      role="status"
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-sm px-2 py-0.5 text-xs font-medium tracking-[0.02em] ${st.wrap} ${className}`}
    >
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} aria-hidden="true" />}
      <span>{label}</span>
    </span>
  );
}

export function SurfaceCard({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl border border-light-outline-variant bg-light-surface-container-lowest ${className}`}
    >
      {children}
    </div>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  dark = false,
}: {
  options: Array<{ id: T; label: string; count?: number }>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
  dark?: boolean;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`inline-flex items-center gap-1 rounded-lg border p-1 ${
        dark
          ? "border-dark-outline-variant bg-dark-surface-container-lowest"
          : "border-light-outline-variant bg-light-surface-container-low"
      }`}
    >
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.id)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-sm px-3 py-1 text-xs font-medium transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 ${
              dark
                ? "focus-visible:ring-light-inverse-primary focus-visible:ring-offset-1 focus-visible:ring-offset-dark-surface-container-lowest"
                : "focus-visible:ring-light-primary focus-visible:ring-offset-1"
            } ${
              active
                ? "bg-light-primary text-light-on-primary"
                : dark
                  ? "text-dark-on-surface-variant hover:text-light-inverse-on-surface"
                  : "text-light-on-surface-variant hover:text-light-on-surface"
            }`}
          >
            <span>{opt.label}</span>
            {typeof opt.count === "number" && (
              <span
                className={`tabular-nums rounded-full px-1.5 py-0.2 font-mono text-[11px] ${
                  active
                    ? "bg-white/20 text-white"
                    : dark
                      ? "bg-dark-surface-container-high text-dark-on-surface-variant"
                      : "bg-light-surface-container-highest text-light-on-surface"
                }`}
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function NoticeBanner({
  tone = "info",
  children,
  onClose,
}: {
  tone?: "ok" | "err" | "warn" | "info";
  children: ReactNode;
  onClose?: () => void;
}) {
  const styles =
    tone === "ok"
      ? "border-success/30 bg-success-container text-on-success-container"
      : tone === "err"
        ? "border-light-error/30 bg-light-error-container text-light-on-error-container"
        : tone === "warn"
          ? "border-warning/30 bg-warning-container text-on-warning-container"
          : "border-light-outline-variant bg-light-surface-container-low text-light-on-surface-variant";

  const Icon = tone === "ok" ? CheckCircle2 : tone === "info" ? Info : AlertTriangle;

  return (
    <div className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-2.5 text-sm ${styles}`}>
      <span className="flex items-start gap-2">
        <Icon className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{children}</span>
      </span>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm opacity-80 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-1 lg:h-7 lg:w-7"
          aria-label="Đóng thông báo"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function ModalDialog({
  open,
  title,
  subtitle,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialogEl = dialogRef.current;

    if (dialogEl) {
      const focusables = dialogEl.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      const firstTarget = focusables[0] ?? dialogEl;
      firstTarget.focus();
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;

      const focusables = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      );
      if (focusables.length === 0) {
        event.preventDefault();
        dialogRef.current.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;

      if (event.shiftKey) {
        if (active === first || !dialogRef.current.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !dialogRef.current.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      previouslyFocused?.focus();
    };
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-light-inverse-surface/60 p-4 backdrop-blur-[1px]">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="w-full max-w-md rounded-xl border border-light-outline-variant bg-light-surface-container-lowest outline-none"
      >
        <div className="flex items-start justify-between gap-3 border-b border-light-outline-variant px-5 py-4">
          <div>
            <h3 id={titleId} className="text-base font-semibold text-light-on-surface">
              {title}
            </h3>
            {subtitle && (
              <p className="mt-0.5 font-mono text-xs text-light-on-surface-variant">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-1 lg:h-8 lg:w-8"
            aria-label="Đóng hộp thoại"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

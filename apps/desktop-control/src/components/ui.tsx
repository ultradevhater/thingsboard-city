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
      className={`inline-flex items-center gap-1 rounded-sm border p-0.5 ${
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
            className={`inline-flex items-center justify-center gap-1.5 rounded-sm px-2.5 py-1 text-xs font-medium transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 ${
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
                className={`tabular-nums rounded-full px-1.5 font-mono text-[11px] ${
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

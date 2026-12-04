import type { ComponentProps, CSSProperties, ReactNode } from "react";
import { LoaderCircle, type LucideIcon } from "lucide-react";
import { cn } from "../../utils/cn";

/* ─────────────────────────── Button ─────────────────────────── */

type ButtonVariant = "primary" | "secondary" | "ghost" | "subtle" | "outline" | "danger" | "live";
type Size = "xs" | "sm" | "md" | "lg";

const BUTTON_VARIANT: Record<ButtonVariant, string> = {
  primary: "bg-accent text-accent-ink shadow-sm shadow-black/20 hover:brightness-110",
  secondary: "bg-raised text-ink border border-stroke hover:bg-hover hover:border-stroke-strong",
  ghost: "text-ink-2 hover:bg-hover hover:text-ink",
  subtle: "bg-accent/12 text-accent hover:bg-accent/20",
  outline: "border border-accent/40 text-accent hover:bg-accent/10",
  danger: "text-danger hover:bg-danger/12",
  live: "bg-live text-white shadow-sm shadow-black/20 hover:brightness-110",
};

const BUTTON_SIZE: Record<Size, string> = {
  xs: "h-6 px-2 text-[11.5px] gap-1 rounded-md",
  sm: "h-7 px-2.5 text-[12px] gap-1.5 rounded-md",
  md: "h-8 px-3 text-[13px] gap-1.5 rounded-lg",
  lg: "h-10 px-4 text-[14px] gap-2 rounded-lg",
};

export interface ButtonProps extends ComponentProps<"button"> {
  variant?: ButtonVariant;
  size?: Size;
  icon?: LucideIcon;
  iconRight?: LucideIcon;
  loading?: boolean;
  block?: boolean;
}

export function Button({
  variant = "secondary",
  size = "md",
  icon: Icon,
  iconRight: IconRight,
  loading,
  block,
  className,
  children,
  disabled,
  ref,
  ...rest
}: ButtonProps) {
  return (
    <button
      ref={ref}
      type="button"
      disabled={disabled || loading}
      className={cn(
        "inline-flex select-none items-center justify-center whitespace-nowrap font-medium transition-[background-color,filter,color,transform,box-shadow,border-color] duration-150 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45",
        BUTTON_VARIANT[variant],
        BUTTON_SIZE[size],
        block && "w-full",
        className,
      )}
      {...rest}
    >
      {loading ? <LoaderCircle className="size-[1.05em] shrink-0 anim-spin" /> : Icon ? <Icon className="size-[1.1em] shrink-0" strokeWidth={2} /> : null}
      {children}
      {IconRight && <IconRight className="size-[1.1em] shrink-0" strokeWidth={2} />}
    </button>
  );
}

/* ─────────────────────────── Tooltip ─────────────────────────── */

export function Tip({
  label,
  side = "bottom",
  children,
  className,
}: {
  label: string;
  side?: "top" | "bottom" | "right";
  children: ReactNode;
  className?: string;
}) {
  const pos =
    side === "right"
      ? "left-full top-1/2 ml-2 -translate-y-1/2 -translate-x-1 group-hover/tip:translate-x-0"
      : side === "top"
        ? "bottom-full left-1/2 mb-2 -translate-x-1/2 translate-y-1 group-hover/tip:translate-y-0"
        : "top-full left-1/2 mt-2 -translate-x-1/2 -translate-y-1 group-hover/tip:translate-y-0";
  return (
    <span className={cn("group/tip relative inline-flex", className)}>
      {children}
      <span
        role="tooltip"
        className={cn(
          "pointer-events-none absolute z-[80] whitespace-nowrap rounded-md bg-ink px-2 py-1 text-[11.5px] font-medium text-canvas opacity-0 shadow-lg shadow-black/30 transition-all duration-150 group-hover/tip:opacity-100 group-focus-within/tip:opacity-100",
          pos,
        )}
      >
        {label}
      </span>
    </span>
  );
}

/* ─────────────────────────── IconButton ─────────────────────────── */

export function IconButton({
  icon: Icon,
  label,
  variant = "ghost",
  size = "md",
  tip = "bottom",
  active,
  className,
  ref,
  ...rest
}: {
  icon: LucideIcon;
  label: string;
  variant?: "ghost" | "secondary" | "subtle" | "danger" | "live";
  size?: "xs" | "sm" | "md" | "lg";
  tip?: "top" | "bottom" | "right";
  active?: boolean;
} & ComponentProps<"button">) {
  const sizeCls = { xs: "size-6 rounded-md", sm: "size-7 rounded-md", md: "size-8 rounded-lg", lg: "size-9 rounded-lg" }[size];
  const iconCls = { xs: "size-3.5", sm: "size-4", md: "size-4", lg: "size-[18px]" }[size];
  const variantCls = active
    ? "bg-accent/14 text-accent"
    : {
        ghost: "text-ink-2 hover:bg-hover hover:text-ink",
        secondary: "bg-raised text-ink-2 border border-stroke hover:text-ink hover:bg-hover",
        subtle: "bg-accent/12 text-accent hover:bg-accent/20",
        danger: "text-danger hover:bg-danger/12",
        live: "bg-live text-white hover:brightness-110",
      }[variant];
  return (
    <Tip label={label} side={tip}>
      <button
        ref={ref}
        type="button"
        aria-label={label}
        className={cn(
          "inline-flex shrink-0 items-center justify-center transition-colors duration-150 active:scale-95 disabled:pointer-events-none disabled:opacity-40",
          sizeCls,
          variantCls,
          className,
        )}
        {...rest}
      >
        <Icon className={iconCls} strokeWidth={1.9} />
      </button>
    </Tip>
  );
}

/* ─────────────────────────── Badges & status ─────────────────────────── */

export type Tone = "neutral" | "accent" | "gold" | "live" | "ok" | "warn" | "danger" | "info";

const TONE_CLS: Record<Tone, string> = {
  neutral: "bg-ink/8 text-ink-2",
  accent: "bg-accent/14 text-accent",
  gold: "bg-gold/15 text-gold",
  live: "bg-live/15 text-live",
  ok: "bg-ok/14 text-ok",
  warn: "bg-warn/15 text-warn",
  danger: "bg-danger/14 text-danger",
  info: "bg-info/14 text-info",
};

export function Badge({
  tone = "neutral",
  children,
  icon: Icon,
  dot,
  className,
  title,
}: {
  tone?: Tone;
  children: ReactNode;
  icon?: LucideIcon;
  dot?: boolean;
  className?: string;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 text-[11px] font-semibold tracking-wide",
        TONE_CLS[tone],
        className,
      )}
    >
      {dot && <span className="size-1.5 rounded-full bg-current" />}
      {Icon && <Icon className="size-3" strokeWidth={2.2} />}
      {children}
    </span>
  );
}

export function LangBadge({ code, className }: { code: string; className?: string }) {
  return (
    <span
      className={cn(
        "mono inline-flex h-[18px] min-w-[26px] items-center justify-center rounded px-1 text-[10.5px] font-semibold tracking-wider",
        "bg-ink/8 text-ink-2 ring-1 ring-inset ring-stroke",
        className,
      )}
    >
      {code.toUpperCase()}
    </span>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="mono inline-flex h-5 min-w-5 items-center justify-center rounded border border-stroke-strong bg-well px-1 text-[10.5px] text-ink-3">
      {children}
    </kbd>
  );
}

/* ─────────────────────────── Form controls ─────────────────────────── */

export function Switch({
  checked,
  onChange,
  label,
  disabled,
  className,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-[18px] w-8 shrink-0 items-center rounded-full border transition-colors duration-200 disabled:opacity-45",
        checked ? "border-accent bg-accent" : "border-stroke-strong bg-well",
        className,
      )}
    >
      <span
        className={cn(
          "absolute top-[2px] left-[2px] size-3 rounded-full bg-white shadow shadow-black/30 transition-transform duration-200",
          checked ? "translate-x-[14px]" : "translate-x-0",
        )}
      />
    </button>
  );
}

export interface SegOption<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
  disabled?: boolean;
  title?: string;
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  size = "md",
  block,
  className,
  ariaLabel,
}: {
  value: T;
  onChange: (v: T) => void;
  options: SegOption<T>[];
  size?: "sm" | "md";
  block?: boolean;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn("inline-flex items-center gap-0.5 rounded-lg border border-stroke bg-well p-0.5", block && "flex w-full", className)}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            title={o.title}
            disabled={o.disabled}
            onClick={() => onChange(o.value)}
            className={cn(
              "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium transition-all duration-150 disabled:opacity-40",
              size === "sm" ? "h-6 px-2 text-[11.5px]" : "h-7 px-2.5 text-[12.5px]",
              block && "flex-1",
              active
                ? "bg-raised text-ink shadow-sm shadow-black/25 ring-1 ring-stroke-strong"
                : "text-ink-2 hover:text-ink",
            )}
          >
            {o.icon && <o.icon className="size-3.5" strokeWidth={2} />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Slider({
  value,
  min,
  max,
  step = 1,
  onChange,
  label,
  className,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  label: string;
  className?: string;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <input
      type="range"
      aria-label={label}
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className={cn("lt-range", className)}
      style={{ "--fill": `${pct}%` } as CSSProperties}
    />
  );
}

export function ToggleChip({
  active,
  onClick,
  children,
  icon: Icon,
  className,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  icon?: LucideIcon;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[12px] font-medium transition-colors duration-150",
        active ? "border-accent/50 bg-accent/12 text-accent" : "border-stroke bg-transparent text-ink-2 hover:border-stroke-strong hover:text-ink",
        className,
      )}
    >
      {Icon && <Icon className="size-3.5" strokeWidth={2} />}
      {children}
    </button>
  );
}

/* ─────────────────────────── Progress & loading ─────────────────────────── */

export function ProgressBar({
  value = 0,
  tone = "accent",
  indeterminate,
  className,
}: {
  value?: number;
  tone?: "accent" | "live" | "ok" | "warn" | "gold";
  indeterminate?: boolean;
  className?: string;
}) {
  const bg = { accent: "bg-accent", live: "bg-live", ok: "bg-ok", warn: "bg-warn", gold: "bg-gold" }[tone];
  const text = { accent: "text-accent", live: "text-live", ok: "text-ok", warn: "text-warn", gold: "text-gold" }[tone];
  if (indeterminate) {
    return <div className={cn("relative h-1 overflow-hidden rounded-full bg-ink/10 indeterminate", text, className)} />;
  }
  return (
    <div className={cn("h-1 overflow-hidden rounded-full bg-ink/10", className)}>
      <div className={cn("h-full rounded-full transition-[width] duration-300 ease-out", bg)} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <LoaderCircle className={cn("size-4 anim-spin", className)} strokeWidth={2} />;
}

/* ─────────────────────────── Layout helpers ─────────────────────────── */

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("anim-slide-up flex flex-col items-center justify-center gap-3 px-6 py-10 text-center", className)}>
      <div className="flex size-14 items-center justify-center rounded-2xl bg-accent/10 text-accent ring-1 ring-inset ring-accent/20">
        <Icon className="size-7" strokeWidth={1.6} />
      </div>
      <div className="space-y-1">
        <p className="text-[14px] font-semibold text-ink">{title}</p>
        {description && <p className="mx-auto max-w-[340px] text-[12.5px] leading-relaxed text-ink-2">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function SettingRow({
  title,
  description,
  children,
  stack,
  className,
}: {
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  stack?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-6 border-b border-stroke/70 py-3.5 last:border-b-0",
        stack && "flex-col items-stretch gap-3",
        className,
      )}
    >
      <div className="min-w-0">
        <p className="text-[13px] font-medium text-ink">{title}</p>
        {description && <p className="mt-0.5 text-[12px] leading-relaxed text-ink-3">{description}</p>}
      </div>
      {children && <div className={cn("flex shrink-0 items-center gap-2", stack && "w-full")}>{children}</div>}
    </div>
  );
}

export function SectionTitle({
  title,
  description,
  actions,
  className,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-end justify-between gap-4", className)}>
      <div className="min-w-0">
        <h2 className="text-[13px] font-semibold tracking-wide text-ink">{title}</h2>
        {description && <p className="mt-0.5 text-[12px] text-ink-3">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Avatar({ initials, className, size = "md" }: { initials: string; className?: string; size?: "sm" | "md" | "lg" }) {
  const dim = { sm: "size-6 text-[10px]", md: "size-7 text-[11px]", lg: "size-10 text-[13px]" }[size];
  return (
    <span className={cn("inline-flex shrink-0 items-center justify-center rounded-full bg-gold font-semibold text-canvas", dim, className)}>
      {initials}
    </span>
  );
}

export function Divider({ vertical, className }: { vertical?: boolean; className?: string }) {
  return <span className={cn(vertical ? "mx-1 h-5 w-px bg-stroke" : "my-1 block h-px bg-stroke", className)} />;
}

export function Stat({ label, value, sub, icon: Icon, tone = "accent" }: { label: string; value: ReactNode; sub?: ReactNode; icon: LucideIcon; tone?: "accent" | "gold" | "live" | "ok" | "info" }) {
  const cls = { accent: "bg-accent/12 text-accent", gold: "bg-gold/14 text-gold", live: "bg-live/14 text-live", ok: "bg-ok/14 text-ok", info: "bg-info/14 text-info" }[tone];
  return (
    <div className="flex min-w-0 items-center gap-3.5 rounded-xl border border-stroke bg-panel px-4 py-3.5">
      <div className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", cls)}>
        <Icon className="size-5" strokeWidth={1.8} />
      </div>
      <div className="min-w-0">
        <p className="text-[11.5px] font-medium text-ink-3">{label}</p>
        <p className="mono text-[22px] font-semibold leading-tight tracking-tight text-ink">{value}</p>
        {sub && <p className="truncate text-[11.5px] text-ink-3">{sub}</p>}
      </div>
    </div>
  );
}

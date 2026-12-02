import { ChevronDown, Check, type LucideIcon } from "lucide-react";
import type { ReactNode, SelectHTMLAttributes } from "react";
import { cn } from "../../utils/cn";

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn("focus-ring relative h-[22px] w-10 shrink-0 rounded-full transition-colors duration-200", checked ? "bg-brand" : "bg-line-strong")}
    >
      <span className={cn("absolute top-[3px] left-[3px] h-4 w-4 rounded-full bg-white shadow transition-transform duration-200", checked && "translate-x-[18px]")} />
    </button>
  );
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className={cn("relative inline-flex", className)}>
      <select
        {...rest}
        className="focus-ring h-9 w-full cursor-pointer appearance-none rounded-lg border border-line-strong bg-surface pr-8 pl-3 text-[13px] text-ink shadow-card transition-colors hover:bg-subtle"
      >
        {children}
      </select>
      <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-ink-3" />
    </span>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  size = "md",
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label?: string; icon?: LucideIcon; title?: string }[];
  size?: "sm" | "md";
}) {
  return (
    <div className="inline-flex rounded-lg bg-sunken/70 p-0.5">
      {options.map((o) => {
        const Icon = o.icon;
        return (
          <button
            key={o.value}
            title={o.title ?? o.label}
            onClick={() => onChange(o.value)}
            className={cn(
              "focus-ring inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-all duration-150",
              size === "sm" ? "h-7 px-2.5 text-xs" : "h-8 px-3 text-[13px]",
              value === o.value ? "bg-surface text-ink shadow-card" : "text-ink-2 hover:text-ink"
            )}
          >
            {Icon && <Icon size={15} />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Chip({ active, onClick, children, icon: Icon }: { active?: boolean; onClick?: () => void; children: ReactNode; icon?: LucideIcon }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "focus-ring inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium whitespace-nowrap transition-all duration-150",
        active ? "border-brand/40 bg-brand-soft text-brand-ink" : "border-line bg-surface text-ink-2 hover:bg-subtle hover:text-ink"
      )}
    >
      {active ? <Check size={12} strokeWidth={3} /> : Icon ? <Icon size={13} /> : null}
      {children}
    </button>
  );
}

export function Badge({ children, tone = "neutral", className }: { children: ReactNode; tone?: "neutral" | "brand" | "ok" | "warn" | "danger"; className?: string }) {
  const tones = {
    neutral: "bg-sunken text-ink-2",
    brand: "bg-brand-soft text-brand-ink",
    ok: "bg-ok-soft text-ok",
    warn: "bg-warn-soft text-warn",
    danger: "bg-danger-soft text-danger",
  };
  return <span className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold", tones[tone], className)}>{children}</span>;
}

export function ProgressBar({ value, className, color }: { value: number; className?: string; color?: string }) {
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-sunken", className)}>
      <div className="h-full rounded-full bg-brand transition-all duration-700" style={{ width: `${Math.min(100, value * 100)}%`, background: color }} />
    </div>
  );
}

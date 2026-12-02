import type { LucideIcon } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "../../utils/cn";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger" | "soft";
  size?: "sm" | "md" | "lg";
  icon?: LucideIcon;
  iconRight?: LucideIcon;
  children?: ReactNode;
}

const variants = {
  primary: "bg-brand text-white hover:bg-brand-strong shadow-card active:scale-[.98]",
  secondary: "bg-surface text-ink border border-line-strong hover:bg-subtle shadow-card active:scale-[.98]",
  ghost: "text-ink-2 hover:bg-subtle hover:text-ink",
  soft: "bg-brand-soft text-brand-ink hover:brightness-95",
  danger: "bg-danger text-white hover:brightness-110 shadow-card active:scale-[.98]",
};
const sizes = { sm: "h-8 px-3 text-[13px] gap-1.5", md: "h-9 px-4 text-[13.5px] gap-2", lg: "h-10 px-5 text-sm gap-2" };

export function Button({ variant = "secondary", size = "md", icon: Icon, iconRight: IconR, className, children, ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      className={cn(
        "focus-ring inline-flex shrink-0 items-center justify-center rounded-lg font-medium whitespace-nowrap transition-all duration-150 disabled:pointer-events-none disabled:opacity-45",
        variants[variant],
        sizes[size],
        className
      )}
    >
      {Icon && <Icon size={size === "sm" ? 15 : 16} strokeWidth={2} />}
      {children}
      {IconR && <IconR size={14} strokeWidth={2} />}
    </button>
  );
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: LucideIcon;
  label: string;
  active?: boolean;
  size?: number;
  iconSize?: number;
  tone?: "default" | "danger" | "brand";
}

export function IconButton({ icon: Icon, label, active, size = 32, iconSize = 17, tone = "default", className, ...rest }: IconButtonProps) {
  return (
    <button
      {...rest}
      title={label}
      aria-label={label}
      style={{ width: size, height: size }}
      className={cn(
        "focus-ring inline-flex shrink-0 items-center justify-center rounded-lg transition-all duration-150 disabled:pointer-events-none disabled:opacity-40",
        active ? "bg-brand-soft text-brand-ink" : "text-ink-2 hover:bg-sunken/70 hover:text-ink active:scale-95",
        tone === "danger" && !active && "hover:bg-danger-soft hover:text-danger",
        tone === "brand" && !active && "hover:bg-brand-soft hover:text-brand-ink",
        className
      )}
    >
      <Icon size={iconSize} strokeWidth={1.9} />
    </button>
  );
}

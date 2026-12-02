import { useEffect, type ReactNode } from "react";
import { X, type LucideIcon } from "lucide-react";
import { cn } from "../../utils/cn";

interface Props {
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
  tone?: "brand" | "danger";
}

export function Modal({ title, subtitle, icon: Icon, onClose, children, footer, width = 460, tone = "brand" }: Props) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [onClose]);

  return (
    <div className="anim-fade fixed inset-0 z-[80] flex items-center justify-center bg-[#0b1220]/35 p-4 backdrop-blur-[3px]" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.stopPropagation()}
        className="anim-pop flex max-h-[88vh] w-full flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-pop"
        style={{ maxWidth: width }}
      >
        <div className="flex items-start gap-3 px-5 pt-5 pb-3">
          {Icon && (
            <span className={cn("mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", tone === "danger" ? "bg-danger-soft text-danger" : "bg-brand-soft text-brand")}>
              <Icon size={18} />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[16px] font-semibold text-ink">{title}</h2>
            {subtitle && <p className="mt-0.5 truncate text-[13px] text-ink-2">{subtitle}</p>}
          </div>
          <button onClick={onClose} aria-label="Close" className="focus-ring -mt-1 -mr-1 flex h-8 w-8 items-center justify-center rounded-lg text-ink-3 hover:bg-subtle hover:text-ink">
            <X size={17} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">{children}</div>
        {footer && <div className="flex items-center justify-end gap-2 border-t border-line bg-chrome px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

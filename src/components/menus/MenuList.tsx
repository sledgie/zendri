import { Check, ChevronRight, type LucideIcon } from "lucide-react";
import { cn } from "../../utils/cn";

export interface MenuItem {
  label: string;
  icon?: LucideIcon;
  shortcut?: string;
  onSelect?: () => void;
  danger?: boolean;
  checked?: boolean;
  disabled?: boolean;
  keepOpen?: boolean;
  children?: MenuEntry[];
}
export type MenuEntry = "divider" | { header: string } | MenuItem;

interface Props {
  items: MenuEntry[];
  onClose: () => void;
  flip?: boolean;
  className?: string;
}

export function MenuList({ items, onClose, flip, className }: Props) {
  return (
    <div className={cn("min-w-[220px] p-1.5", className)} role="menu">
      {items.map((entry, i) => {
        if (entry === "divider") return <div key={i} className="my-1 h-px bg-line" />;
        if ("header" in entry)
          return (
            <div key={i} className="px-2.5 pt-1.5 pb-1 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">
              {entry.header}
            </div>
          );
        const Icon = entry.icon;
        const row = (
          <button
            role="menuitem"
            disabled={entry.disabled}
            onClick={() => {
              if (entry.children) return;
              entry.onSelect?.();
              if (!entry.keepOpen) onClose();
            }}
            className={cn(
              "focus-ring flex w-full items-center gap-2.5 rounded-lg px-2.5 py-[7px] text-left text-[13px] transition-colors",
              entry.disabled ? "pointer-events-none opacity-40" : entry.danger ? "text-danger hover:bg-danger-soft" : "text-ink hover:bg-subtle"
            )}
          >
            <span className="flex h-4 w-4 items-center justify-center">
              {entry.checked ? <Check size={15} className="text-brand" strokeWidth={2.6} /> : Icon ? <Icon size={16} className={entry.danger ? "" : "text-ink-2"} /> : null}
            </span>
            <span className="flex-1 truncate">{entry.label}</span>
            {entry.shortcut && <span className="text-[11.5px] text-ink-3">{entry.shortcut}</span>}
            {entry.children && <ChevronRight size={14} className="text-ink-3" />}
          </button>
        );
        if (!entry.children) return <div key={i}>{row}</div>;
        return (
          <div key={i} className="group/sub relative">
            {row}
            <div className={cn("absolute top-0 z-10 hidden pt-0 group-hover/sub:block", flip ? "right-full pr-1" : "left-full pl-1")}>
              <div className="rounded-xl border border-line bg-surface shadow-pop">
                <MenuList items={entry.children} onClose={onClose} flip={flip} />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

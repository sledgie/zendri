import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useCoversBrowser } from "../../platform/overlays";
import { Check, ChevronDown, type LucideIcon } from "lucide-react";
import { cn } from "../../utils/cn";
import { useClickOutside, useEscape } from "../../hooks/useDom";

/** Open/close state plus an anchor ref for Popover and Menu. */
export function useAnchoredOpen() {
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen((o) => !o), []);
  const close = useCallback(() => setOpen(false), []);
  return { ref, open, setOpen, toggle, close };
}

interface PopoverProps {
  anchor: RefObject<HTMLElement | null>;
  open: boolean;
  onClose: () => void;
  align?: "start" | "end" | "center";
  placement?: "bottom" | "top";
  width?: number | string;
  offset?: number;
  className?: string;
  children: ReactNode;
  role?: string;
  label?: string;
}

/** Portal-based floating panel anchored to a trigger. Renders above all layout, so nothing clips it. */
export function Popover({
  anchor,
  open,
  onClose,
  align = "start",
  placement = "bottom",
  width,
  offset = 6,
  className,
  children,
  role = "menu",
  label,
}: PopoverProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  const place = useCallback(() => {
    const a = anchor.current;
    const p = panelRef.current;
    if (!a || !p) return;
    const r = a.getBoundingClientRect();
    const pw = p.offsetWidth;
    const ph = p.offsetHeight;
    let left = align === "end" ? r.right - pw : align === "center" ? r.left + r.width / 2 - pw / 2 : r.left;
    left = Math.max(8, Math.min(left, window.innerWidth - pw - 8));
    let top = placement === "top" ? r.top - ph - offset : r.bottom + offset;
    if (placement === "bottom" && top + ph > window.innerHeight - 8 && r.top - ph - offset > 8) {
      top = r.top - ph - offset;
    }
    top = Math.max(8, Math.min(top, window.innerHeight - ph - 8));
    setPos({ top, left });
  }, [anchor, align, placement, offset]);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    place();
    const onMove = () => place();
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, true);
    return () => {
      window.removeEventListener("resize", onMove);
      window.removeEventListener("scroll", onMove, true);
    };
  }, [open, place, children]);

  useClickOutside([anchor, panelRef], onClose, open);
  useEscape(onClose, open);
  useCoversBrowser(open);

  if (!open) return null;
  return createPortal(
    <div
      ref={panelRef}
      role={role}
      aria-label={label}
      style={{
        position: "fixed",
        top: pos?.top ?? 0,
        left: pos?.left ?? 0,
        width,
        visibility: pos ? "visible" : "hidden",
        zIndex: 70,
      }}
      className={cn(
        "anim-pop overflow-hidden rounded-xl border border-stroke-strong bg-panel p-1 shadow-2xl shadow-black/50",
        className,
      )}
    >
      {children}
    </div>,
    document.body,
  );
}

export interface MenuItem {
  id: string;
  label: string;
  icon?: LucideIcon;
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  checked?: boolean;
  divider?: boolean;
  onSelect?: () => void;
}

export function Menu({
  anchor,
  open,
  onClose,
  items,
  align = "end",
  width = 232,
  header,
}: {
  anchor: RefObject<HTMLElement | null>;
  open: boolean;
  onClose: () => void;
  items: MenuItem[];
  align?: "start" | "end" | "center";
  width?: number;
  header?: ReactNode;
}) {
  return (
    <Popover anchor={anchor} open={open} onClose={onClose} align={align} width={width}>
      {header}
      {items.map((item) =>
        item.divider ? (
          <div key={item.id} className="my-1 h-px bg-stroke" />
        ) : (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              onClose();
              item.onSelect?.();
            }}
            className={cn(
              "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] transition-colors disabled:pointer-events-none disabled:opacity-40",
              item.danger ? "text-danger hover:bg-danger/12" : "text-ink hover:bg-hover",
            )}
          >
            {item.icon ? <item.icon className="size-4 shrink-0 text-ink-2" strokeWidth={1.8} /> : <span className="size-4 shrink-0" />}
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
            {item.hint && <span className="mono text-[11px] text-ink-3">{item.hint}</span>}
            {item.checked && <Check className="size-3.5 shrink-0 text-accent" strokeWidth={2.4} />}
          </button>
        ),
      )}
    </Popover>
  );
}

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  hint?: string;
  icon?: LucideIcon;
  disabled?: boolean;
}

/** Custom listbox that matches the app's visual language (replaces native <select>). */
export function Select<T extends string>({
  value,
  options,
  onChange,
  width = 180,
  className,
  label,
  align = "start",
  size = "md",
  icon: Icon,
}: {
  value: T;
  options: SelectOption<T>[];
  onChange: (v: T) => void;
  width?: number;
  className?: string;
  label: string;
  align?: "start" | "end";
  size?: "sm" | "md";
  icon?: LucideIcon;
}) {
  const { ref, open, toggle, close } = useAnchoredOpen();
  const current = options.find((o) => o.value === value);
  return (
    <>
      <button
        ref={ref}
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={toggle}
        style={{ width }}
        className={cn(
          "flex items-center gap-2 rounded-lg border border-stroke bg-well text-left text-ink transition-colors hover:border-stroke-strong",
          size === "sm" ? "h-7 px-2 text-[12px]" : "h-8 px-2.5 text-[12.5px]",
          open && "border-accent/60",
          className,
        )}
      >
        {Icon && <Icon className="size-3.5 shrink-0 text-ink-3" strokeWidth={2} />}
        <span className="min-w-0 flex-1 truncate">{current?.label ?? value}</span>
        <ChevronDown className={cn("size-3.5 shrink-0 text-ink-3 transition-transform duration-200", open && "rotate-180")} strokeWidth={2} />
      </button>
      <Popover anchor={ref} open={open} onClose={close} align={align} width={Math.max(width, 180)} role="listbox" label={label}>
        <div className="max-h-[320px] overflow-y-auto">
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="option"
              aria-selected={o.value === value}
              disabled={o.disabled}
              onClick={() => {
                onChange(o.value);
                close();
              }}
              className={cn(
                "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] transition-colors disabled:opacity-40",
                o.value === value ? "bg-accent/12 text-accent" : "text-ink hover:bg-hover",
              )}
            >
              {o.icon && <o.icon className="size-3.5 shrink-0 text-ink-3" strokeWidth={2} />}
              <span className="min-w-0 flex-1 truncate">{o.label}</span>
              {o.hint && <span className="text-[11px] text-ink-3">{o.hint}</span>}
              {o.value === value && <Check className="size-3.5 shrink-0" strokeWidth={2.4} />}
            </button>
          ))}
        </div>
      </Popover>
    </>
  );
}

/** Optional helper for components that need a ref to a sibling element. */
export function useLatest<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return ref;
}

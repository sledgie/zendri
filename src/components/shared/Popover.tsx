import { useCallback, useRef, useState, type ReactNode } from "react";
import { useClickOutside } from "../../hooks/useClickOutside";
import { cn } from "../../utils/cn";

interface Props {
  trigger: (s: { open: boolean; toggle: () => void }) => ReactNode;
  children: (s: { close: () => void }) => ReactNode;
  align?: "left" | "right";
  className?: string;
  panelClassName?: string;
  up?: boolean;
}

export function Popover({ trigger, children, align = "left", className, panelClassName, up }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useClickOutside(ref, close, open);
  return (
    <div ref={ref} className={cn("relative", className)}>
      {trigger({ open, toggle: () => setOpen((o) => !o) })}
      {open && (
        <div
          className={cn(
            "anim-pop absolute z-50 rounded-xl border border-line bg-surface shadow-pop",
            up ? "bottom-full mb-2" : "top-full mt-1.5",
            align === "right" ? "right-0" : "left-0",
            panelClassName
          )}
        >
          {children({ close })}
        </div>
      )}
    </div>
  );
}

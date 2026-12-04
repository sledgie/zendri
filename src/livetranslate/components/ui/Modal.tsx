import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { useCoversBrowser } from "../../platform/overlays";
import { AlertTriangle, CheckCircle2, Info, TriangleAlert, X } from "lucide-react";
import { cn } from "../../utils/cn";
import { useEscape } from "../../hooks/useDom";
import { useApp } from "../../state/AppContext";
import { Button, IconButton } from "./primitives";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: ReactNode;
  icon?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: string;
  variant?: "dialog" | "drawer";
  bodyClassName?: string;
}

export function Modal({ open, onClose, title, subtitle, icon, children, footer, width = "max-w-lg", variant = "dialog", bodyClassName }: ModalProps) {
  useEscape(onClose, open);
  useCoversBrowser(open);
  if (!open) return null;
  const drawer = variant === "drawer";
  return createPortal(
    <div className={cn("fixed inset-0 z-[90] flex", drawer ? "justify-end" : "items-center justify-center p-6")}>
      <div className="anim-fade-in absolute inset-0 bg-black/55 backdrop-blur-[3px]" onPointerDown={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          "relative flex min-h-0 flex-col overflow-hidden bg-panel shadow-2xl shadow-black/60",
          drawer
            ? "anim-slide-in-right h-full w-[min(480px,100%)] border-l border-stroke-strong"
            : "anim-scale-in max-h-full w-full rounded-2xl border border-stroke-strong",
          !drawer && width,
        )}
      >
        <header className="flex items-start gap-3 border-b border-stroke px-5 py-4">
          {icon && <div className="mt-0.5 shrink-0">{icon}</div>}
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-[14.5px] font-semibold text-ink">{title}</h3>
            {subtitle && <div className="mt-0.5 text-[12px] text-ink-3">{subtitle}</div>}
          </div>
          <IconButton icon={X} label="Close" size="sm" onClick={onClose} />
        </header>
        <div className={cn("min-h-0 flex-1 overflow-y-auto px-5 py-4", bodyClassName)}>{children}</div>
        {footer && <footer className="flex items-center justify-end gap-2 border-t border-stroke bg-mica/70 px-5 py-3">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

/** App-wide confirmation dialog driven by AppContext.confirm(). */
export function ConfirmDialog() {
  const { dialog, resolveDialog } = useApp();
  const open = !!dialog;
  return (
    <Modal
      open={open}
      onClose={() => resolveDialog(false)}
      title={dialog?.title ?? ""}
      width="max-w-md"
      icon={
        <span className={cn("flex size-8 items-center justify-center rounded-lg", dialog?.danger ? "bg-danger/14 text-danger" : "bg-warn/15 text-warn")}>
          <AlertTriangle className="size-4" strokeWidth={2} />
        </span>
      }
      footer={
        <>
          <Button variant="ghost" onClick={() => resolveDialog(false)}>
            {dialog?.cancelLabel ?? "Cancel"}
          </Button>
          <Button variant={dialog?.danger ? "live" : "primary"} onClick={() => resolveDialog(true)}>
            {dialog?.confirmLabel ?? "Confirm"}
          </Button>
        </>
      }
    >
      <p className="text-[13px] leading-relaxed text-ink-2">{dialog?.message}</p>
    </Modal>
  );
}

/** Bottom-right toast stack. */
export function Toasts() {
  const { toasts, dismissToast } = useApp();
  // Warnings and errors must be seen: the web page view would otherwise be drawn over them.
  useCoversBrowser(toasts.some((t) => t.tone === "warning" || t.tone === "danger"));
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-[340px] max-w-[calc(100%-2rem)] flex-col gap-2">
      {toasts.map((t) => {
        const Icon = t.tone === "success" ? CheckCircle2 : t.tone === "warning" ? TriangleAlert : t.tone === "danger" ? AlertTriangle : Info;
        const tone = { success: "text-ok", warning: "text-warn", danger: "text-danger", info: "text-info" }[t.tone];
        return (
          <div
            key={t.id}
            role="status"
            className="anim-slide-up pointer-events-auto flex items-start gap-2.5 rounded-xl border border-stroke-strong bg-panel/95 px-3.5 py-3 text-[12.5px] text-ink shadow-2xl shadow-black/40 backdrop-blur"
          >
            <Icon className={cn("mt-px size-4 shrink-0", tone)} strokeWidth={2} />
            <p className="min-w-0 flex-1 leading-snug">{t.message}</p>
            <button type="button" onClick={() => dismissToast(t.id)} className="-m-1 rounded p-1 text-ink-3 hover:bg-hover hover:text-ink" aria-label="Dismiss">
              <X className="size-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

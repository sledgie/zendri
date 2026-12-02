import { CheckCircle2, Info, TriangleAlert, X } from "lucide-react";
import { useApp } from "../../state/AppContext";
import { cn } from "../../utils/cn";

export function Toasts() {
  const { toasts, dismissToast } = useApp();
  return (
    <div className="pointer-events-none fixed right-4 bottom-12 z-[100] flex w-[360px] max-w-[calc(100vw-2rem)] flex-col gap-2">
      {toasts.map((t) => {
        const Icon = t.kind === "success" ? CheckCircle2 : t.kind === "error" ? TriangleAlert : Info;
        return (
          <div key={t.id} className="anim-pop pointer-events-auto flex items-center gap-3 rounded-xl border border-line bg-surface py-2.5 pr-2 pl-3.5 shadow-pop">
            <Icon size={18} className={cn("shrink-0", t.kind === "success" ? "text-ok" : t.kind === "error" ? "text-danger" : "text-brand")} />
            <p className="min-w-0 flex-1 text-[13px] leading-snug text-ink">{t.message}</p>
            {t.action && (
              <button
                onClick={() => {
                  t.action!.run();
                  dismissToast(t.id);
                }}
                className="rounded-md px-2 py-1 text-[12.5px] font-semibold text-brand hover:bg-brand-soft"
              >
                {t.action.label}
              </button>
            )}
            <button onClick={() => dismissToast(t.id)} aria-label="Dismiss" className="flex h-6 w-6 items-center justify-center rounded-md text-ink-3 hover:bg-subtle hover:text-ink">
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

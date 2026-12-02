import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function EmptyState({ icon: Icon, title, description, action }: { icon: LucideIcon; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="anim-up flex h-full min-h-[260px] flex-col items-center justify-center px-6 py-10 text-center">
      <div className="relative mb-5 flex h-28 w-28 items-center justify-center">
        <span className="absolute inset-0 rounded-full bg-brand-soft" />
        <span className="absolute -top-1 right-2 h-5 w-5 rounded-full bg-brand/15" />
        <span className="absolute bottom-1 -left-2 h-3 w-3 rounded-full bg-brand/20" />
        <span className="absolute right-0 bottom-3 h-2 w-2 rounded-full bg-brand/30" />
        <span className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-surface text-brand shadow-lift">
          <Icon size={30} strokeWidth={1.6} />
        </span>
      </div>
      <h3 className="text-[16px] font-semibold text-ink">{title}</h3>
      {description && <p className="mt-1.5 max-w-sm text-[13.5px] leading-relaxed text-ink-2">{description}</p>}
      {action && <div className="mt-5 flex gap-2">{action}</div>}
    </div>
  );
}

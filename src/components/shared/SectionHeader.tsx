import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

export function SectionHeader({ title, subtitle, action, onAction, right }: { title: string; subtitle?: string; action?: string; onAction?: () => void; right?: ReactNode }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <div>
        <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
        {subtitle && <p className="text-[12.5px] text-ink-3">{subtitle}</p>}
      </div>
      {right}
      {action && (
        <button onClick={onAction} className="flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[12.5px] font-medium text-brand transition-colors hover:bg-brand-soft">
          {action} <ChevronRight size={14} />
        </button>
      )}
    </div>
  );
}

export function PageHeader({ title, subtitle, icon, children }: { title: string; subtitle?: string; icon?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-6 pt-5 pb-4">
      <div className="flex items-center gap-3">
        {icon}
        <div>
          <h1 className="text-[20px] leading-tight font-semibold text-ink">{title}</h1>
          {subtitle && <p className="mt-0.5 text-[13px] text-ink-2">{subtitle}</p>}
        </div>
      </div>
      <div className="flex items-center gap-2">{children}</div>
    </div>
  );
}

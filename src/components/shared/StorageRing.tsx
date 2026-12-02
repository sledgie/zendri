import { STORAGE } from "../../data/misc";
import { formatBytes } from "../../utils/format";

export function StorageRing({ size = 132, stroke = 14 }: { size?: number; stroke?: number }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const gap = 3;
  let offset = 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--c-sunken)" strokeWidth={stroke} />
        {STORAGE.breakdown.map((b) => {
          const len = (b.bytes / STORAGE.total) * c;
          const el = (
            <circle
              key={b.id}
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={b.color}
              strokeWidth={stroke}
              strokeLinecap="butt"
              strokeDasharray={`${Math.max(0, len - gap)} ${c}`}
              strokeDashoffset={-offset}
              className="transition-all duration-700"
            />
          );
          offset += len;
          return el;
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[22px] leading-none font-semibold text-ink">{Math.round((STORAGE.used / STORAGE.total) * 100)}%</span>
        <span className="mt-1 text-[11.5px] text-ink-3">{formatBytes(STORAGE.used)} used</span>
      </div>
    </div>
  );
}

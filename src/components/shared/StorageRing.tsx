import { formatBytes } from "../../utils/format";

export interface RingSegment {
  id: string;
  bytes: number;
  color: string;
}

/** Donut chart of `segments` against `total`; the centre shows how much is used. */
export function StorageRing({ segments, total, size = 132, stroke = 14 }: { segments: RingSegment[]; total: number; size?: number; stroke?: number }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const gap = 3;
  const used = segments.reduce((s, b) => s + b.bytes, 0);
  let offset = 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--c-sunken)" strokeWidth={stroke} />
        {total > 0 &&
          segments.map((b) => {
            const len = (b.bytes / total) * c;
            if (len <= 0) return null;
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
                // tiny slices still get a visible sliver
                strokeDasharray={`${Math.max(1.5, len - gap)} ${c}`}
                strokeDashoffset={-offset}
                className="transition-all duration-700"
              />
            );
            offset += len;
            return el;
          })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[22px] leading-none font-semibold text-ink">{total > 0 ? formatPct(used / total) : "—"}</span>
        <span className="mt-1 text-[11.5px] text-ink-3">{formatBytes(used)} used</span>
      </div>
    </div>
  );
}

function formatPct(x: number) {
  const p = x * 100;
  if (p > 0 && p < 1) return "<1%";
  return `${Math.round(p)}%`;
}

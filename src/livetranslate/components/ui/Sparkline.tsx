import { useId, useMemo } from "react";
import { cn } from "../../utils/cn";

/** Minimal area sparkline. Pure SVG, scales to its container. */
export function Sparkline({ values, className, tone = "var(--color-accent)" }: { values: number[]; className?: string; tone?: string }) {
  const id = useId();
  const { line, area } = useMemo(() => {
    if (values.length < 2) return { line: "", area: "" };
    const max = 100;
    const step = 200 / (values.length - 1);
    const pts = values.map((v, i) => [i * step, 46 - (Math.min(max, Math.max(0, v)) / max) * 42] as const);
    const line = pts.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
    const area = `${line} L200,50 L0,50 Z`;
    return { line, area };
  }, [values]);

  return (
    <svg viewBox="0 0 200 50" preserveAspectRatio="none" className={cn("overflow-visible", className)} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={tone} stopOpacity="0.32" />
          <stop offset="100%" stopColor={tone} stopOpacity="0" />
        </linearGradient>
      </defs>
      {[12.5, 25, 37.5].map((y) => (
        <line key={y} x1="0" x2="200" y1={y} y2={y} stroke="currentColor" strokeOpacity="0.07" strokeDasharray="2 3" className="text-ink" />
      ))}
      {area && <path d={area} fill={`url(#${id})`} />}
      {line && <path d={line} fill="none" stroke={tone} strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />}
    </svg>
  );
}

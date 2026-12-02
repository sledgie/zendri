import { memberById } from "../../data/members";
import { cn } from "../../utils/cn";

interface Props {
  id: string;
  size?: number;
  status?: boolean;
  ring?: boolean;
  className?: string;
}

export function Avatar({ id, size = 28, status, ring, className }: Props) {
  const m = memberById(id);
  return (
    <span className={cn("relative inline-flex shrink-0", className)} style={{ width: size, height: size }} title={m.fullName}>
      <span
        className={cn("flex h-full w-full items-center justify-center rounded-full font-semibold text-white select-none", ring && "ring-2 ring-surface")}
        style={{ background: `linear-gradient(135deg, ${m.from}, ${m.to})`, fontSize: Math.max(10, size * 0.4) }}
      >
        {m.name[0]}
      </span>
      {status && (
        <span
          className={cn(
            "absolute -right-0.5 -bottom-0.5 rounded-full border-2 border-surface",
            m.status === "online" ? "bg-ok" : m.status === "away" ? "bg-warn" : "bg-ink-3"
          )}
          style={{ width: Math.max(9, size * 0.3), height: Math.max(9, size * 0.3) }}
        />
      )}
    </span>
  );
}

export function AvatarStack({ ids, size = 24, max = 4 }: { ids: string[]; size?: number; max?: number }) {
  const shown = ids.slice(0, max);
  const extra = ids.length - shown.length;
  return (
    <span className="inline-flex items-center">
      {shown.map((id, i) => (
        <span key={id} style={{ marginLeft: i === 0 ? 0 : -size * 0.3 }}>
          <Avatar id={id} size={size} ring />
        </span>
      ))}
      {extra > 0 && (
        <span
          className="flex items-center justify-center rounded-full bg-sunken text-[10px] font-semibold text-ink-2 ring-2 ring-surface"
          style={{ width: size, height: size, marginLeft: -size * 0.3 }}
        >
          +{extra}
        </span>
      )}
    </span>
  );
}

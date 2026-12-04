import { useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search, Star } from "lucide-react";
import type { LangCode } from "../../types";
import { LANGUAGES } from "../../data/languages";
import { cn } from "../../utils/cn";
import { useAnchoredOpen, Popover } from "./Popover";
import { LangBadge } from "./primitives";
import { useApp } from "../../state/AppContext";

interface LanguageSelectProps {
  value: LangCode;
  onChange: (code: LangCode) => void;
  label: string;
  /** Languages to hide from the list (e.g. the other side of the pair). */
  exclude?: LangCode[];
  className?: string;
  size?: "sm" | "md" | "lg";
  width?: number | string;
  align?: "start" | "end";
  disabled?: boolean;
}

/** Searchable language picker with native names, codes, model status and favourites. */
export function LanguageSelect({ value, onChange, label, exclude = [], className, size = "md", width, align = "start", disabled }: LanguageSelectProps) {
  const { ref, open, toggle, close } = useAnchoredOpen();
  const { favoriteLangs, installedModels } = useApp();
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const current = LANGUAGES.find((l) => l.code === value);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = LANGUAGES.filter((l) => !exclude.includes(l.code));
    const filtered = q
      ? base.filter((l) => l.name.toLowerCase().includes(q) || l.native.toLowerCase().includes(q) || l.code.includes(q))
      : base;
    return filtered.sort((a, b) => Number(favoriteLangs.includes(b.code)) - Number(favoriteLangs.includes(a.code)));
  }, [query, exclude, favoriteLangs]);

  const sizeCls = { sm: "h-7 px-2 text-[12px]", md: "h-8 px-2.5 text-[12.5px]", lg: "h-10 px-3 text-[13.5px]" }[size];

  return (
    <>
      <button
        ref={ref}
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => {
          setQuery("");
          toggle();
          window.setTimeout(() => inputRef.current?.focus(), 30);
        }}
        style={{ width: width ?? "100%" }}
        className={cn(
          "flex min-w-0 items-center gap-2 rounded-lg border border-stroke bg-well text-left text-ink transition-colors hover:border-stroke-strong disabled:opacity-50",
          open && "border-accent/60",
          sizeCls,
          className,
        )}
      >
        <LangBadge code={value} />
        <span className="min-w-0 flex-1 truncate font-medium">{current?.name ?? value}</span>
        <ChevronDown className={cn("size-3.5 shrink-0 text-ink-3 transition-transform duration-200", open && "rotate-180")} strokeWidth={2} />
      </button>

      <Popover anchor={ref} open={open} onClose={close} align={align} width={300} role="listbox" label={label}>
        <div className="p-1.5 pb-1">
          <div className="flex h-8 items-center gap-2 rounded-lg border border-stroke bg-well px-2 focus-within:border-accent/60">
            <Search className="size-3.5 text-ink-3" strokeWidth={2} />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && list[0]) {
                  onChange(list[0].code);
                  close();
                }
              }}
              placeholder="Search languages…"
              className="min-w-0 flex-1 bg-transparent text-[12.5px] text-ink outline-none placeholder:text-ink-3"
            />
          </div>
        </div>
        <div className="max-h-[300px] overflow-y-auto px-1 pb-1">
          {list.length === 0 && <p className="px-3 py-6 text-center text-[12px] text-ink-3">No languages match “{query}”.</p>}
          {list.map((l) => {
            const installed = installedModels.includes(l.code);
            const fav = favoriteLangs.includes(l.code);
            const active = l.code === value;
            return (
              <button
                key={l.code}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => {
                  onChange(l.code);
                  close();
                }}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors",
                  active ? "bg-accent/12" : "hover:bg-hover",
                )}
              >
                <LangBadge code={l.code} />
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate text-[12.5px] font-medium", active ? "text-accent" : "text-ink")}>{l.name}</span>
                  <span className="block truncate text-[11px] text-ink-3">{l.native}</span>
                </span>
                {fav && <Star className="size-3 fill-gold text-gold" strokeWidth={2} />}
                <span
                  title={installed ? "Translation model installed" : "Model not installed"}
                  className={cn("size-1.5 rounded-full", installed ? "bg-ok" : "bg-ink-3/50")}
                />
                {active && <Check className="size-3.5 text-accent" strokeWidth={2.4} />}
              </button>
            );
          })}
        </div>
      </Popover>
    </>
  );
}

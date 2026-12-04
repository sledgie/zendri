import { useMemo, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, Clock, Globe, Languages, Search, Star, Clapperboard, History } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useApp } from "../../state/AppContext";
import { useOpenInTranslator } from "../../state/useOpenInTranslator";
import { LANGUAGES } from "../../data/languages";
import { MEDIA } from "../../data/media";
import { SITES, NEW_TAB } from "../../data/web";
import { cn } from "../../utils/cn";
import { useEscape } from "../../hooks/useDom";
import { Kbd, LangBadge } from "../ui/primitives";
import { NAV_GROUPS } from "./Sidebar";
import { useCoversBrowser } from "../../platform/overlays";

interface SearchItem {
  id: string;
  group: string;
  title: string;
  subtitle?: string;
  icon: LucideIcon;
  leading?: React.ReactNode;
  run: () => void;
}

export function GlobalSearch({ open }: { open: boolean }) {
  useCoversBrowser(open);
  if (!open) return null;
  return <SearchPanel />;
}

function SearchPanel() {
  const app = useApp();
  const openInTranslator = useOpenInTranslator();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const close = () => app.setSearchOpen(false);
  useEscape(close, true);

  const items = useMemo<SearchItem[]>(() => {
    const term = q.trim().toLowerCase();
    const match = (...fields: string[]) => !term || fields.some((f) => f.toLowerCase().includes(term));
    const out: SearchItem[] = [];

    NAV_GROUPS.flatMap((g) => g.items).forEach((n) => {
      if (match(n.label, "page", "go")) {
        out.push({ id: `page-${n.id}`, group: "Pages", title: n.label, subtitle: "Open section", icon: n.icon, run: () => app.navigate(n.id) });
      }
    });

    MEDIA.filter((m) => match(m.title, m.fileName, m.folder, ...m.tags)).slice(0, 6).forEach((m) => {
      out.push({
        id: `video-${m.id}`,
        group: "Videos",
        title: m.title,
        subtitle: `${m.fileName} · ${m.sourceLang.toUpperCase()}`,
        icon: Clapperboard,
        leading: <img src={m.thumbnail} alt="" className="h-7 w-12 rounded object-cover" />,
        run: () => void openInTranslator(m, { type: "local", origin: "Family Videos" }),
      });
    });

    LANGUAGES.filter((l) => match(l.name, l.native, l.code)).slice(0, 5).forEach((l) => {
      out.push({
        id: `lang-${l.code}`,
        group: "Languages",
        title: `${l.name}`,
        subtitle: `${l.native} · ${l.model === "installed" ? "Model installed" : "Model available to download"}`,
        icon: Languages,
        leading: <LangBadge code={l.code} />,
        run: () => app.navigate("languages"),
      });
    });

    app.records.filter((r) => match(r.title, r.origin)).slice(0, 4).forEach((r) => {
      out.push({
        id: `rec-${r.id}`,
        group: "Translations",
        title: r.title,
        subtitle: `${r.sourceLang.toUpperCase()} → ${r.targetLang.toUpperCase()} · ${r.status}`,
        icon: History,
        run: () => app.navigate("history"),
      });
    });

    SITES.filter((s) => s.category !== "protected" && match(s.name, s.host, s.blurb)).forEach((s) => {
      out.push({
        id: `site-${s.host}`,
        group: "Websites",
        title: s.name,
        subtitle: s.host,
        icon: Globe,
        run: () => {
          app.navigate("browser");
          app.newTab(`https://${s.host}/`);
        },
      });
    });

    app.bookmarks.filter((b) => match(b.title, b.url)).slice(0, 4).forEach((b) => {
      out.push({
        id: `bm-${b.id}`,
        group: "Bookmarks",
        title: b.title,
        subtitle: b.url.replace(/^https?:\/\//, ""),
        icon: Star,
        run: () => {
          app.navigate("browser");
          app.navigateTab(app.activeTab.id, b.url);
        },
      });
    });

    return out;
  }, [q, app, openInTranslator]);

  const safeActive = Math.min(active, Math.max(0, items.length - 1));

  const runItem = (item?: SearchItem) => {
    if (!item) return;
    close();
    item.run();
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(items.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      runItem(items[safeActive]);
    }
  };

  const groups = Array.from(new Set(items.map((i) => i.group)));

  return createPortal(
    <div className="fixed inset-0 z-[95] flex justify-center pt-[12vh]">
      <div className="anim-fade-in absolute inset-0 bg-black/50 backdrop-blur-[2px]" onPointerDown={close} aria-hidden="true" />
      <div role="dialog" aria-label="Search" className="anim-scale-in relative flex max-h-[62vh] w-[min(620px,calc(100%-2rem))] flex-col overflow-hidden rounded-2xl border border-stroke-strong bg-panel shadow-2xl shadow-black/60">
        <div className="flex items-center gap-3 border-b border-stroke px-4 py-3">
          <Search className="size-4.5 shrink-0 text-accent" strokeWidth={2} />
          <input
            autoFocus
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKey}
            placeholder="Search videos, pages, languages, translations…"
            className="min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-3"
          />
          <Kbd>Esc</Kbd>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {items.length === 0 && (
            <div className="px-4 py-10 text-center">
              <p className="text-[13px] font-medium text-ink">No matches for “{q}”</p>
              <p className="mt-1 text-[12px] text-ink-3">Try a video title, a language name, or a page.</p>
            </div>
          )}
          {groups.map((group) => (
            <div key={group} className="mb-1">
              <p className="px-2.5 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-3">{group}</p>
              {items.map((item, idx) =>
                item.group !== group ? null : (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setActive(idx)}
                    onClick={() => runItem(item)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors",
                      idx === safeActive ? "bg-accent/12" : "hover:bg-hover",
                    )}
                  >
                    {item.leading ?? (
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-raised text-ink-2">
                        <item.icon className="size-3.5" strokeWidth={2} />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium text-ink">{item.title}</span>
                      {item.subtitle && <span className="block truncate text-[11.5px] text-ink-3">{item.subtitle}</span>}
                    </span>
                    {idx === safeActive && <ArrowRight className="size-3.5 text-accent" strokeWidth={2.2} />}
                  </button>
                ),
              )}
            </div>
          ))}
        </div>
        <div className="flex items-center gap-4 border-t border-stroke bg-mica/70 px-4 py-2 text-[11px] text-ink-3">
          <span className="flex items-center gap-1.5"><Kbd>↑</Kbd><Kbd>↓</Kbd> Move</span>
          <span className="flex items-center gap-1.5"><Kbd>Enter</Kbd> Open</span>
          <span className="ml-auto flex items-center gap-1.5"><Clock className="size-3" /> {app.records.length} translations saved</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export { NEW_TAB };

import {
  Captions,
  Clapperboard,
  Globe,
  History,
  Languages,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Settings,
  Subtitles,
  type LucideIcon,
} from "lucide-react";
import type { PageId } from "../../types";
import { useApp } from "../../state/AppContext";
import { useSession } from "../../state/SessionContext";
import { useSystemStats, pct } from "../../hooks/useSystemStats";
import { useBackend } from "../../state/BackendContext";
import { cn } from "../../utils/cn";
import { Tip } from "../ui/primitives";

export interface NavItem {
  id: PageId;
  label: string;
  title: string;
  icon: LucideIcon;
}

export const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: "Main",
    items: [
      { id: "overview", label: "Overview", title: "Overview", icon: LayoutDashboard },
      { id: "translator", label: "Live Translator", title: "Live Translator", icon: Subtitles },
      { id: "browser", label: "Web Browser", title: "Web Browser", icon: Globe },
      { id: "library", label: "Video Library", title: "Video Library", icon: Clapperboard },
      { id: "languages", label: "Language Library", title: "Language Library", icon: Languages },
    ],
  },
  {
    title: "Workspace",
    items: [
      { id: "editor", label: "Subtitle Editor", title: "Subtitle Editor", icon: Pencil },
      { id: "history", label: "Translation History", title: "Translation History", icon: History },
    ],
  },
  {
    title: "System",
    items: [{ id: "settings", label: "Settings", title: "Settings", icon: Settings }],
  },
];

export const PAGE_META: Record<PageId, { title: string; icon: LucideIcon }> = Object.fromEntries(
  NAV_GROUPS.flatMap((g) => g.items.map((i) => [i.id, { title: i.title, icon: i.icon }])),
) as Record<PageId, { title: string; icon: LucideIcon }>;

// Captions is used by the translator's session status; re-exported for pages that need it.
export { Captions };

function NavButton({ item, expanded }: { item: NavItem; expanded: boolean }) {
  const { page, navigate } = useApp();
  const { status, source } = useSession();
  const active = page === item.id;
  const Icon = item.icon;

  const liveDot =
    item.id === "translator" && status !== "idle" ? (status === "paused" ? "bg-warn" : "bg-live anim-live") : null;
  const browserDot = item.id === "browser" && status === "active" && source?.type === "browser" ? "bg-live anim-live" : null;
  const dot = liveDot ?? browserDot;

  const content = (
    <button
      type="button"
      onClick={() => navigate(item.id)}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group/nav relative flex h-9 w-full items-center gap-3 rounded-lg px-2.5 text-left text-[13px] transition-colors duration-150",
        active ? "bg-accent/12 text-ink" : "text-ink-2 hover:bg-hover hover:text-ink",
      )}
    >
      {active && <span className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-accent" />}
      <span className="relative flex size-[18px] shrink-0 items-center justify-center">
        <Icon className={cn("size-[18px] transition-colors", active ? "text-accent" : "group-hover/nav:text-ink")} strokeWidth={1.8} />
        {!expanded && dot && <span className={cn("absolute -right-0.5 -top-0.5 size-2 rounded-full ring-2 ring-mica", dot)} />}
      </span>
      <span
        className={cn(
          "min-w-0 flex-1 truncate font-medium transition-[opacity,transform] duration-200",
          expanded ? "opacity-100" : "w-0 -translate-x-1 opacity-0",
        )}
      >
        {item.label}
      </span>
      {expanded && dot && <span className={cn("size-2 shrink-0 rounded-full", dot)} />}
    </button>
  );

  return expanded ? content : <Tip label={item.label} side="right" className="w-full">{content}</Tip>;
}

export function Sidebar({ expanded }: { expanded: boolean }) {
  const { prefs, updatePrefs } = useApp();
  const stats = useSystemStats();
  const backend = useBackend();
  const online = backend.status === "connected";
  const label = online ? "Family Cloud · Online" : backend.status === "connecting" ? "Family Cloud · Connecting" : backend.status === "signed-out" ? "Family Cloud · Not signed in" : "Family Cloud · Offline";
  const toggle = () => updatePrefs("general", { sidebarExpanded: !prefs.general.sidebarExpanded });
  const CollapseIcon = expanded ? PanelLeftClose : PanelLeftOpen;

  return (
    <aside
      aria-label="Primary navigation"
      className={cn(
        "flex shrink-0 flex-col border-r border-stroke bg-mica transition-[width] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)]",
        expanded ? "w-[224px]" : "w-[56px]",
      )}
    >
      <nav className="flex flex-1 flex-col gap-3 px-2 pb-2 pt-3">
        {NAV_GROUPS.map((group) => (
          <div key={group.title} className="flex flex-col gap-0.5">
            {expanded ? (
              <p className="px-2.5 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-3">{group.title}</p>
            ) : (
              <div className="mx-auto mb-1 h-px w-6 bg-stroke" />
            )}
            {group.items.map((item) => (
              <NavButton key={item.id} item={item} expanded={expanded} />
            ))}
          </div>
        ))}
      </nav>

      <div className="space-y-2 border-t border-stroke p-2">
        {expanded ? (
          <div className="rounded-lg bg-well/70 px-2.5 py-2 text-[11.5px]">
            <div className="flex items-center gap-2">
              <span className={cn("size-1.5 rounded-full", online ? "bg-ok" : "bg-warn")} />
              <span className="min-w-0 flex-1 truncate font-medium text-ink">{label}</span>
            </div>
            <p className="mono mt-1 text-[10.5px] text-ink-3">
              GPU {pct(stats.gpu)} · CPU {pct(stats.cpu)}
            </p>
          </div>
        ) : (
          <Tip label={label} side="right" className="w-full justify-center">
            <span className="mx-auto flex size-8 items-center justify-center">
              <span className={cn("size-2 rounded-full", online ? "bg-ok" : "bg-warn")} />
            </span>
          </Tip>
        )}
        <Tip label={expanded ? "Collapse sidebar (Ctrl+B)" : "Expand sidebar (Ctrl+B)"} side="right" className="w-full">
          <button
            type="button"
            onClick={toggle}
            aria-label={expanded ? "Collapse sidebar" : "Expand sidebar"}
            className={cn(
              "flex h-8 w-full items-center gap-3 rounded-lg px-2.5 text-[12.5px] text-ink-3 transition-colors hover:bg-hover hover:text-ink",
            )}
          >
            <CollapseIcon className="size-[18px] shrink-0" strokeWidth={1.8} />
            <span className={cn("truncate transition-[opacity] duration-200", expanded ? "opacity-100" : "w-0 opacity-0")}>Collapse</span>
          </button>
        </Tip>
      </div>
    </aside>
  );
}

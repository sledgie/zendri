import { ChevronsUpDown, Clock, FolderOpen, HardDrive, Home, Image, PanelLeftClose, PanelLeftOpen, Settings, Star, Trash2, Users, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { useApp } from "../../state/AppContext";
import type { PageId } from "../../types";
import { CURRENT_USER, MEMBERS, memberById } from "../../data/members";
import { STORAGE } from "../../data/misc";
import { formatBytes } from "../../utils/format";
import { Avatar } from "../shared/Avatar";
import { ProgressBar } from "../shared/Controls";
import { Popover } from "../shared/Popover";
import { AccountMenuContent } from "../menus/HeaderMenus";
import { cn } from "../../utils/cn";

interface NavDef {
  id: PageId;
  label: string;
  icon: LucideIcon;
}

const NAV: NavDef[] = [
  { id: "home", label: "Home", icon: Home },
  { id: "files", label: "My Files", icon: FolderOpen },
  { id: "shared", label: "Shared", icon: Users },
  { id: "photos", label: "Photos", icon: Image },
  { id: "recent", label: "Recent", icon: Clock },
  { id: "favorites", label: "Favorites", icon: Star },
  { id: "trash", label: "Recycle Bin", icon: Trash2 },
];

function NavButton({
  active,
  collapsed,
  icon: Icon,
  label,
  badge,
  onClick,
  dropActive,
  onDrop,
  children,
}: {
  active: boolean;
  collapsed: boolean;
  icon?: LucideIcon;
  label: string;
  badge?: number;
  onClick: () => void;
  dropActive?: boolean;
  onDrop?: () => void;
  children?: React.ReactNode;
}) {
  const [over, setOver] = useState(false);
  return (
    <button
      onClick={onClick}
      title={collapsed ? label : undefined}
      onDragOver={(e) => {
        if (dropActive) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        if (!dropActive) return;
        e.preventDefault();
        setOver(false);
        onDrop?.();
      }}
      className={cn(
        "focus-ring group relative flex h-9 w-full items-center rounded-lg text-[13.5px] transition-all duration-150",
        collapsed ? "justify-center px-0" : "gap-3 px-3",
        active ? "bg-surface font-semibold text-ink shadow-card" : "text-ink-2 hover:bg-sunken/60 hover:text-ink",
        over && "bg-brand-soft ring-2 ring-brand/50"
      )}
    >
      {active && <span className="absolute top-1/2 left-0 h-4 w-[3px] -translate-y-1/2 rounded-full bg-brand" />}
      {children ?? (Icon && <Icon size={18} className={cn("shrink-0 transition-colors", active ? "text-brand" : "text-ink-3 group-hover:text-ink-2")} strokeWidth={active ? 2.2 : 1.9} />)}
      {!collapsed && <span className="flex-1 truncate text-left">{label}</span>}
      {!collapsed && badge ? <span className="rounded-full bg-sunken px-1.5 py-px text-[11px] font-semibold text-ink-2">{badge}</span> : null}
    </button>
  );
}

export function Sidebar() {
  const app = useApp();
  const { loc, navigate, files, trash, sidebarCollapsed: collapsed, setSidebarCollapsed, dragIds, moveFiles, deleteFiles, setDragIds } = app;
  const favCount = files.filter((f) => f.starred).length;
  const pct = STORAGE.used / STORAGE.total;
  const me = memberById(CURRENT_USER);

  return (
    <nav
      aria-label="Primary"
      className={cn("flex h-full shrink-0 flex-col bg-chrome pb-3 transition-[width] duration-200 ease-out max-lg:absolute max-lg:z-20", collapsed ? "w-[64px] px-2" : "w-[248px] px-2.5")}
    >
      <div className={cn("mb-1 flex items-center", collapsed ? "justify-center" : "justify-between px-1")}>
        {!collapsed && <span className="px-2 text-[11px] font-semibold tracking-wider text-ink-3 uppercase">Navigate</span>}
        <button
          onClick={() => setSidebarCollapsed(!collapsed)}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="focus-ring flex h-8 w-8 items-center justify-center rounded-lg text-ink-3 transition-colors hover:bg-sunken/70 hover:text-ink"
        >
          {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-0.5 overflow-x-hidden overflow-y-auto">
        {NAV.map((n) => (
          <NavButton
            key={n.id}
            collapsed={collapsed}
            icon={n.icon}
            label={n.label}
            active={loc.page === n.id}
            badge={n.id === "favorites" ? favCount : n.id === "trash" ? trash.length : undefined}
            onClick={() => navigate({ page: n.id })}
            dropActive={dragIds.length > 0 && (n.id === "trash" || n.id === "files")}
            onDrop={() => {
              if (n.id === "trash") deleteFiles(dragIds);
              else moveFiles(dragIds, null);
              setDragIds([]);
            }}
          />
        ))}

        <div className={cn("pt-4 pb-1", collapsed ? "px-0" : "px-3")}>
          {collapsed ? <div className="mx-2 h-px bg-line" /> : <span className="text-[11px] font-semibold tracking-wider text-ink-3 uppercase">Family</span>}
        </div>
        {MEMBERS.map((m) => (
          <NavButton key={m.id} collapsed={collapsed} label={m.id === CURRENT_USER ? `${m.name} (you)` : m.name} active={loc.page === "member" && loc.memberId === m.id} onClick={() => navigate({ page: "member", memberId: m.id })}>
            <Avatar id={m.id} size={22} status />
          </NavButton>
        ))}
      </div>

      <div className="mt-2 space-y-2">
        {collapsed ? (
          <button onClick={() => { app.setSettingsTab("storage"); navigate({ page: "settings" }); }} title={`${formatBytes(STORAGE.used)} of ${formatBytes(STORAGE.total)} used`} className="flex w-full flex-col items-center gap-1.5 rounded-lg py-2 text-ink-3 hover:bg-sunken/60">
            <HardDrive size={17} />
            <ProgressBar value={pct} className="h-1 w-8" />
          </button>
        ) : (
          <div className="rounded-xl border border-line bg-surface p-3 shadow-card">
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-2 text-[12.5px] font-semibold text-ink">
                <HardDrive size={15} className="text-brand" /> Storage
              </span>
              <button onClick={() => { app.setSettingsTab("storage"); navigate({ page: "settings" }); }} className="text-[12px] font-medium text-brand hover:underline">
                Manage
              </button>
            </div>
            <ProgressBar value={pct} />
            <p className="mt-2 text-[12.5px] font-medium text-ink">
              {formatBytes(STORAGE.used)} <span className="font-normal text-ink-2">of {formatBytes(STORAGE.total)} used</span>
            </p>
            <p className="text-[12px] text-ink-3">{formatBytes(STORAGE.total - STORAGE.used)} remaining</p>
          </div>
        )}

        <NavButton collapsed={collapsed} icon={Settings} label="Settings" active={loc.page === "settings"} onClick={() => navigate({ page: "settings" })} />

        <Popover
          up
          className="w-full"
          panelClassName={collapsed ? "left-0" : "left-0"}
          trigger={({ toggle, open }) => (
            <button
              onClick={toggle}
              className={cn("focus-ring flex w-full items-center rounded-xl border border-line bg-surface p-2 text-left shadow-card transition-all hover:border-line-strong", collapsed ? "justify-center" : "gap-2.5", open && "border-brand/40")}
              aria-label="Account menu"
            >
              <Avatar id={me.id} size={32} status />
              {!collapsed && (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-ink">{me.fullName}</span>
                    <span className="block truncate text-[11.5px] text-ink-3">{me.role}</span>
                  </span>
                  <ChevronsUpDown size={15} className="text-ink-3" />
                </>
              )}
            </button>
          )}
        >
          {({ close }) => <AccountMenuContent close={close} />}
        </Popover>
      </div>
    </nav>
  );
}

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bell,
  Bookmark,
  Camera,
  Globe,
  History,
  House,
  Languages,
  Lock,
  MoreHorizontal,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Star,
  Trash2,
  X,
  Mic,
  Download,
  type LucideIcon,
} from "lucide-react";
import type { PermissionKey, PermissionValue } from "../../types";
import { useApp } from "../../state/AppContext";
import { useSession } from "../../state/SessionContext";
import { fmtRelative } from "../../lib/format";
import { cn } from "../../utils/cn";
import { Badge, Button, IconButton, ProgressBar } from "../../components/ui/primitives";
import { Menu, Popover, useAnchoredOpen, type MenuItem } from "../../components/ui/Popover";
import { NEW_TAB, displayUrl, hostOf, SEARCH_ENGINES, type SearchEngineId } from "../../data/web";
import { desktop, isDesktop } from "../../platform/desktop";
import { fmtBytes } from "../../lib/format";
import { useTranslateThis, browserMediaFor } from "./useTranslateThis";

/** Browser chrome: tabs, toolbar, address bar, bookmarks bar and menus. Hidden in expanded video mode. */
export function BrowserChrome() {
  const app = useApp();
  const session = useSession();
  const translateThis = useTranslateThis();
  const tab = app.activeTab;
  const host = hostOf(tab.url);
  const isNewTab = tab.url === NEW_TAB && !tab.native;
  // A real page with a video element or sound can be translated (desktop only: remote iframes are opaque).
  const pageHasMedia = !!tab.native && ((tab.videoCount ?? 0) > 0 || !!tab.audible);
  const canBack = isDesktop ? !!tab.native : tab.index > 0;
  const canForward = isDesktop ? !!tab.canGoForward : tab.index < tab.history.length - 1;
  const sessionHere = session.status !== "idle" && session.source?.tabId === tab.id;
  const bookmarked = app.isBookmarked(tab.url);
  const engine = app.prefs.browser.searchEngine as SearchEngineId;

  const [draft, setDraft] = useState(displayUrl(tab.url));
  const [focused, setFocused] = useState(false);
  const addressRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const siteBtn = useAnchoredOpen();
  const historyBtn = useAnchoredOpen();
  const menuBtn = useAnchoredOpen();

  useEffect(() => {
    setDraft(displayUrl(tab.url));
  }, [tab.url, tab.id]);

  // Browser shortcuts while the browser is on screen.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === "t") {
        e.preventDefault();
        app.newTab();
      } else if (k === "w") {
        e.preventDefault();
        app.closeTab(tab.id);
      } else if (k === "l") {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      } else if (k === "r") {
        e.preventDefault();
        app.reloadTab(tab.id);
      } else if (k === "d") {
        e.preventDefault();
        toggleBookmark();
      }
    };
    const onNav = (e: KeyboardEvent) => {
      if (e.key === "F5") {
        e.preventDefault();
        app.reloadTab(tab.id);
      } else if (e.altKey && e.key === "ArrowLeft") app.traverseTab(tab.id, -1);
      else if (e.altKey && e.key === "ArrowRight") app.traverseTab(tab.id, 1);
    };
    window.addEventListener("keydown", onNav);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keydown", onNav);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app, tab.id]);

  const submit = (value = draft) => {
    const v = value.trim();
    if (!v) return;
    app.navigateTab(tab.id, v);
    inputRef.current?.blur();
  };

  const toggleBookmark = () => {
    if (bookmarked) {
      const b = app.bookmarks.find((x) => x.url === tab.url);
      if (b) app.removeBookmark(b.id);
      app.toast("Bookmark removed", "info");
    } else {
      if (isNewTab) return;
      app.addBookmark(tab.title || host || tab.url, tab.url);
      app.toast("Added to bookmarks", "success");
    }
  };

  const translate = async () => {
    if (pageHasMedia) await translateThis(browserMediaFor(tab), tab.id);
  };

  // Address suggestions: search, matching sites, bookmarks and history.
  const q = draft.trim().toLowerCase();
  const suggestions = q
    ? [
        {
          id: "go",
          label: /\.\w{2,}/.test(q) && !/\s/.test(q) ? `Go to ${draft.trim()}` : `Search for “${draft.trim()}”`,
          sub: /\.\w{2,}/.test(q) && !/\s/.test(q) ? "Open address" : SEARCH_ENGINES[engine].name,
          url: draft.trim(),
          icon: Search as LucideIcon,
          color: undefined as string | undefined,
          letter: undefined as string | undefined,
        },
        ...app.bookmarks
          .filter((b) => b.title.toLowerCase().includes(q) || b.url.includes(q))
          .map((b) => ({ id: `bm-${b.id}`, label: b.title, sub: displayUrl(b.url), url: b.url, icon: Star as LucideIcon, color: undefined, letter: undefined })),
        ...app.browserHistory
          .filter((h) => h.title.toLowerCase().includes(q))
          .slice(0, 3)
          .map((h) => ({ id: `h-${h.id}`, label: h.title, sub: displayUrl(h.url), url: h.url, icon: History as LucideIcon, color: undefined, letter: undefined })),
      ].slice(0, 7)
    : [];
  const suggestOpen = focused && suggestions.length > 0 && draft.trim() !== displayUrl(tab.url);

  const menuItems: MenuItem[] = [
    { id: "new", label: "New tab", icon: Plus, hint: "Ctrl+T", onSelect: () => app.newTab() },
    { id: "bm", label: bookmarked ? "Remove bookmark" : "Bookmark this page", icon: Star, hint: "Ctrl+D", onSelect: toggleBookmark },
    {
      id: "bar",
      label: "Show bookmarks bar",
      icon: Bookmark,
      checked: app.prefs.browser.showBookmarksBar,
      onSelect: () => app.updatePrefs("browser", { showBookmarksBar: !app.prefs.browser.showBookmarksBar }),
    },
    { id: "d1", label: "", divider: true },
    { id: "perm", label: "Site permissions", icon: ShieldCheck, onSelect: () => siteBtn.setOpen(true) },
    ...(app.browserDownloads.length
      ? [
          { id: "dl-h", label: "", divider: true },
          ...app.browserDownloads.slice(0, 5).map((d) => ({
            id: `dl-${d.id}`,
            label: d.fileName,
            icon: Download,
            hint:
              d.state === "completed"
                ? "Done"
                : d.state === "progressing"
                  ? d.totalBytes
                    ? `${Math.round((d.receivedBytes / d.totalBytes) * 100)}%`
                    : fmtBytes(d.receivedBytes)
                  : d.state === "cancelled"
                    ? "Cancelled"
                    : "Failed",
            onSelect: () => app.toast(d.savePath ? `Saved to ${d.savePath}` : `${d.fileName}: ${d.state}`, "info"),
          })),
        ]
      : []),
    {
      id: "clear",
      label: "Clear browsing history",
      icon: Trash2,
      danger: true,
      onSelect: () => {
        app.clearBrowserHistory();
        app.toast("Browsing history cleared", "info");
      },
    },
    ...(desktop
      ? [
          {
            id: "cookies",
            label: "Clear cookies and site data",
            icon: Trash2,
            danger: true,
            onSelect: async () => {
              const ok = await app.confirm({
                title: "Clear cookies and site data?",
                message: "You'll be signed out of websites in your Live Translate browser profile. Other family members' profiles are not affected.",
                confirmLabel: "Clear",
                danger: true,
              });
              if (!ok) return;
              await desktop!.browser.clearData("all");
              app.toast("Cookies and site data cleared", "success");
            },
          },
        ]
      : []),
    { id: "d2", label: "", divider: true },
    { id: "settings", label: "Browser settings", icon: Settings, onSelect: () => app.navigate("settings") },
  ];

  const isSecure = tab.url.startsWith("https://");

  return (
    <div className="flex shrink-0 flex-col">
      {/* Tab strip */}
      <div className="flex h-9 shrink-0 items-end gap-0.5 overflow-x-auto bg-mica px-2 pt-1.5" role="tablist" aria-label="Browser tabs">
        {app.tabs.map((t) => {
          const active = t.id === tab.id;
          const live = session.status !== "idle" && session.source?.tabId === t.id;
          return (
            <TabItem
              key={t.id}
              url={t.url}
              title={t.url === NEW_TAB && !t.native ? "New tab" : t.title || hostOf(t.url) || t.url}
              favicon={t.favicon ?? null}
              loading={t.loading}
              active={active}
              live={live}
              onSelect={() => app.selectTab(t.id)}
              onClose={() => app.closeTab(t.id)}
            />
          );
        })}
        <IconButton icon={Plus} label="New tab (Ctrl+T)" size="sm" className="mb-1 ml-1" onClick={() => app.newTab()} />
      </div>

      {/* Toolbar */}
      <div className="flex h-10 shrink-0 items-center gap-1 border-y border-stroke bg-panel px-2">
        <IconButton icon={ArrowLeft} label="Back (Alt+←)" size="sm" disabled={!canBack} onClick={() => app.traverseTab(tab.id, -1)} />
        <IconButton icon={ArrowRight} label="Forward (Alt+→)" size="sm" disabled={!canForward} onClick={() => app.traverseTab(tab.id, 1)} />
        <IconButton icon={RefreshCw} label="Refresh (F5)" size="sm" onClick={() => app.reloadTab(tab.id)} className={cn(tab.loading && "text-accent")} />
        <IconButton icon={House} label="Home" size="sm" onClick={() => app.navigateTab(tab.id, app.prefs.browser.homepage)} />

        <div
          ref={addressRef}
          className={cn(
            "mx-1.5 flex h-8 min-w-0 flex-1 items-center gap-1 rounded-lg border bg-well pl-1 pr-1 transition-colors",
            focused ? "border-accent/60 bg-canvas shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-accent)_14%,transparent)]" : "border-stroke hover:border-stroke-strong",
          )}
        >
          <button
            ref={siteBtn.ref}
            type="button"
            onClick={siteBtn.toggle}
            aria-label="Site information and permissions"
            className="flex h-6 shrink-0 items-center gap-1.5 rounded-md px-1.5 text-ink-2 hover:bg-hover hover:text-ink"
          >
            {isNewTab ? (
              <Search className="size-3.5" strokeWidth={2} />
            ) : tab.error && tab.error.code <= -200 && tab.error.code > -300 ? (
              <ShieldAlert className="size-3.5 text-warn" strokeWidth={2} />
            ) : isSecure ? (
              <Lock className="size-3 text-ok" strokeWidth={2.2} />
            ) : (
              <AlertCircle className="size-3.5 text-warn" strokeWidth={2} />
            )}
            {host && <span className="hidden max-w-[140px] truncate text-[11px] font-medium md:inline">{host}</span>}
          </button>
          <input
            ref={inputRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onFocus={(e) => {
              setFocused(true);
              e.currentTarget.select();
            }}
            onBlur={() => setFocused(false)}
            onKeyDown={(e) => {
              if (e.key === "Enter") submit();
              if (e.key === "Escape") {
                setDraft(displayUrl(tab.url));
                inputRef.current?.blur();
              }
            }}
            placeholder="Search or enter web address"
            spellCheck={false}
            aria-label="Address and search"
            className="min-w-0 flex-1 bg-transparent px-1 text-[12.5px] text-ink outline-none placeholder:text-ink-3"
          />
          <IconButton
            icon={Star}
            label={bookmarked ? "Remove bookmark" : "Bookmark this page"}
            size="xs"
            active={bookmarked}
            onClick={toggleBookmark}
            className={cn(bookmarked && "[&_svg]:fill-gold")}
          />
          <button
            type="button"
            onClick={() => submit()}
            className="ml-0.5 flex h-6 shrink-0 items-center gap-1 rounded-md bg-accent/14 px-2 text-[11.5px] font-semibold text-accent transition-colors hover:bg-accent/24"
          >
            Go
          </button>
        </div>

        {pageHasMedia && (
          <Button
            variant={sessionHere ? "subtle" : "primary"}
            size="sm"
            icon={Languages}
            onClick={translate}
            className="shrink-0"
          >
            {sessionHere ? "Translating" : "Translate This Video"}
          </Button>
        )}
        <IconButton ref={historyBtn.ref} icon={History} label="History" size="sm" active={historyBtn.open} onClick={historyBtn.toggle} />
        <IconButton ref={menuBtn.ref} icon={MoreHorizontal} label="Browser menu" size="sm" active={menuBtn.open} onClick={menuBtn.toggle} />
      </div>

      {/* Loading indicator */}
      <div className="relative h-0.5 shrink-0 overflow-hidden bg-transparent">
        {tab.loading && tab.url !== NEW_TAB && <ProgressBar indeterminate className="h-0.5 text-accent" />}
      </div>

      {/* Bookmarks bar */}
      {app.prefs.browser.showBookmarksBar && (
        <div className="flex h-7 shrink-0 items-center gap-0.5 overflow-x-auto border-b border-stroke bg-panel px-2">
          {app.bookmarks.length === 0 && <span className="px-1 text-[11px] text-ink-3">Bookmarked pages appear here. Press the star to add one.</span>}
          {app.bookmarks.map((b) => {
            const s = { color: undefined, letter: (hostOf(b.url) || b.title).slice(0, 1).toUpperCase() };
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => app.navigateTab(tab.id, b.url)}
                className="flex h-5 max-w-[180px] shrink-0 items-center gap-1.5 rounded px-2 text-[11.5px] text-ink-2 transition-colors hover:bg-hover hover:text-ink"
              >
                <FavLetter color={s?.color} letter={s?.letter} />
                <span className="truncate">{b.title}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Popovers */}
      <Popover anchor={addressRef} open={suggestOpen} onClose={() => setFocused(false)} width={addressRef.current?.offsetWidth ?? 520} role="listbox" label="Address suggestions">
        {suggestions.map((s) => (
          <button
            key={s.id}
            type="button"
            role="option"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => submit(s.url)}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left hover:bg-hover"
          >
            {s.letter ? <FavLetter color={s.color} letter={s.letter} /> : <s.icon className="size-3.5 shrink-0 text-ink-3" strokeWidth={2} />}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12.5px] text-ink">{s.label}</span>
              <span className="block truncate text-[11px] text-ink-3">{s.sub}</span>
            </span>
          </button>
        ))}
      </Popover>

      <Popover anchor={siteBtn.ref} open={siteBtn.open} onClose={siteBtn.close} align="start" width={320} role="dialog" label="Site information">
        <SiteInfo url={tab.url} />
      </Popover>

      <Popover anchor={historyBtn.ref} open={historyBtn.open} onClose={historyBtn.close} align="end" width={344} role="dialog" label="Browsing history">
        <div className="flex items-center justify-between px-2.5 pb-1.5 pt-2">
          <p className="text-[13px] font-semibold text-ink">Recently visited</p>
          <button
            type="button"
            onClick={() => {
              app.clearBrowserHistory();
              historyBtn.close();
              app.toast("Browsing history cleared", "info");
            }}
            className="text-[11.5px] font-medium text-danger hover:underline"
          >
            Clear
          </button>
        </div>
        <div className="max-h-[340px] overflow-y-auto">
          {app.browserHistory.length === 0 && <p className="px-3 py-6 text-center text-[12px] text-ink-3">Pages you visit appear here.</p>}
          {app.browserHistory.slice(0, 30).map((h) => (
            <button
              key={h.id}
              type="button"
              onClick={() => {
                historyBtn.close();
                app.navigateTab(tab.id, h.url);
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left hover:bg-hover"
            >
              <History className="size-3.5 shrink-0 text-ink-3" strokeWidth={2} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] text-ink">{h.title}</span>
                <span className="block truncate text-[11px] text-ink-3">{displayUrl(h.url)}</span>
              </span>
              <span className="shrink-0 text-[10.5px] text-ink-3">{fmtRelative(h.at)}</span>
            </button>
          ))}
        </div>
      </Popover>

      <Menu anchor={menuBtn.ref} open={menuBtn.open} onClose={menuBtn.close} items={menuItems} width={236} />
    </div>
  );
}

function TabItem({
  url,
  title,
  favicon,
  loading,
  active,
  live,
  onSelect,
  onClose,
}: {
  url: string;
  title: string;
  favicon: string | null;
  loading: boolean;
  active: boolean;
  live: boolean;
  onSelect: () => void;
  onClose: () => void;
}) {
  const isNew = url === NEW_TAB;
  return (
    <div
      role="tab"
      aria-selected={active}
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => e.key === "Enter" && onSelect()}
      onAuxClick={(e) => {
        if (e.button === 1) onClose();
      }}
      title={title}
      className={cn(
        "group/tab relative flex h-8 min-w-[124px] max-w-[212px] flex-1 cursor-pointer items-center gap-2 rounded-t-lg px-2.5 text-[12px] transition-colors",
        active ? "bg-panel text-ink" : "text-ink-2 hover:bg-hover/70 hover:text-ink",
      )}
    >
      {active && <span className="absolute inset-x-0 top-0 h-[2px] rounded-t bg-accent" />}
      {loading ? (
        <span className="size-3.5 shrink-0 rounded-full border-2 border-accent/25 border-t-accent anim-spin" />
      ) : isNew ? (
        <Globe className="size-3.5 shrink-0 text-ink-3" strokeWidth={2} />
      ) : favicon ? (
        <img src={favicon} alt="" className="size-4 shrink-0 rounded-sm" draggable={false} />
      ) : (
        <FavLetter letter={(hostOf(url) || "•").slice(0, 1).toUpperCase()} />
      )}
      <span className="min-w-0 flex-1 truncate">{isNew ? "New tab" : title}</span>
      {live && <Languages className="size-3 shrink-0 text-live" strokeWidth={2.2} />}
      <button
        type="button"
        aria-label={`Close ${title}`}
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        className={cn(
          "flex size-5 shrink-0 items-center justify-center rounded text-ink-3 transition-opacity hover:bg-hover hover:text-ink",
          active ? "opacity-100" : "opacity-0 group-hover/tab:opacity-100",
        )}
      >
        <X className="size-3" strokeWidth={2.2} />
      </button>
    </div>
  );
}

export function FavLetter({ color, letter }: { color?: string; letter?: string }) {
  return (
    <span
      className="flex h-4 min-w-4 shrink-0 items-center justify-center rounded px-[3px] text-[8.5px] font-bold leading-none text-canvas"
      style={{ background: color ?? "#6a7790" }}
    >
      {letter ?? "·"}
    </span>
  );
}

const PERMISSION_ROWS: { key: PermissionKey; label: string; hint: string; icon: LucideIcon }[] = [
  { key: "audio", label: "Microphone", hint: "Live subtitles never need it: tab audio is captured separately, with your OK", icon: Mic },
  { key: "autoplay", label: "Autoplay with sound", hint: "Videos may start on their own", icon: Play },
  { key: "notifications", label: "Notifications", hint: "Alerts from the site", icon: Bell },
  { key: "camera", label: "Camera", hint: "Video calls and similar sites", icon: Camera },
];

function SiteInfo({ url }: { url: string }) {
  const app = useApp();
  const host = hostOf(url) || "newtab";
  const secure = url.startsWith("https://");
  return (
    <div className="space-y-3 px-1 pb-1 pt-1.5">
      <div className="flex items-center gap-2.5 px-1.5">
        <Globe className="size-4 text-ink-3" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12.5px] font-semibold text-ink">{host}</p>
          <p className="flex items-center gap-1 text-[11px] text-ink-3">
            {secure ? <Lock className="size-3 text-ok" strokeWidth={2.2} /> : <AlertCircle className="size-3 text-warn" />}
            {secure ? "Connection is secure" : "Connection is not secure"}
          </p>
        </div>
        <Badge tone="neutral">{isDesktop ? "Desktop browser" : "Remote web view"}</Badge>
      </div>
      <div className="h-px bg-stroke" />
      <div className="space-y-1">
        <p className="px-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-3">Permissions for this site</p>
        {PERMISSION_ROWS.map((r) => (
          <PermissionRow
            key={r.key}
            label={r.label}
            hint={r.hint}
            icon={r.icon}
            value={app.getPermission(host, r.key)}
            onChange={(v) => app.setPermission(host, r.key, v)}
          />
        ))}
      </div>
      <div className="flex items-center justify-between gap-2 px-1.5 pt-1">
        <p className="text-[10.5px] text-ink-3">Applies to this site in your browser profile only.</p>
        <button type="button" onClick={app.resetPermissions} className="shrink-0 text-[11px] font-medium text-accent hover:underline">
          Reset all
        </button>
      </div>
    </div>
  );
}

function PermissionRow({ label, hint, icon: Icon, value, onChange }: { label: string; hint: string; icon: LucideIcon; value: PermissionValue; onChange: (v: PermissionValue) => void }) {
  const options: { value: PermissionValue; label: string }[] = [
    { value: "ask", label: "Ask" },
    { value: "allow", label: "Allow" },
    { value: "block", label: "Block" },
  ];
  return (
    <div className="rounded-lg px-1.5 py-1.5 hover:bg-hover/50">
      <div className="flex items-center gap-2">
        <Icon className="size-3.5 text-ink-3" strokeWidth={2} />
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-medium text-ink">{label}</p>
          <p className="text-[10.5px] text-ink-3">{hint}</p>
        </div>
      </div>
      <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-md border border-stroke bg-well p-0.5">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={value === o.value}
            onClick={() => onChange(o.value)}
            className={cn(
              "h-6 rounded text-[11px] font-medium transition-colors",
              value === o.value
                ? o.value === "block"
                  ? "bg-danger/18 text-danger"
                  : o.value === "allow"
                    ? "bg-ok/18 text-ok"
                    : "bg-raised text-ink shadow-sm"
                : "text-ink-3 hover:text-ink-2",
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import { Bell, BellRing, Copy, Mic, Minus, Search, Settings, Square, Subtitles, UserRound, X, LogOut, LogIn, History, Wifi, WifiOff, Monitor } from "lucide-react";
import { useApp } from "../../state/AppContext";
import { useSession } from "../../state/SessionContext";
import { useAuth } from "../../state/AuthContext";
import { useBackend } from "../../state/BackendContext";
import { desktop, isDesktop } from "../../platform/desktop";
import { SignInDialog } from "./SignInDialog";
import { fmtClock, fmtRelative } from "../../lib/format";
import { cn } from "../../utils/cn";
import { Avatar, Badge, IconButton, Kbd, LangBadge, Tip } from "../ui/primitives";
import { Popover, useAnchoredOpen } from "../ui/Popover";
import { PAGE_META } from "./Sidebar";

function AppLogo() {
  return (
    <span className="flex size-[26px] items-center justify-center rounded-[7px] bg-accent text-accent-ink shadow-sm shadow-black/30">
      <Subtitles className="size-[15px]" strokeWidth={2.2} />
    </span>
  );
}

/** Live session pill. Keeps its own clock so the rest of the title bar doesn't re-render each second. */
function SessionIndicator() {
  const { navigate } = useApp();
  const { media, status, config, startedAt } = useSession();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (status === "idle") return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [status]);

  if (status === "idle" || !media) return null;
  const elapsed = startedAt ? Math.floor((now - startedAt) / 1000) : 0;
  const label = status === "starting" ? "Preparing" : status === "paused" ? "Paused" : "Translating";
  const dot = status === "active" ? "bg-live anim-live" : status === "paused" ? "bg-warn" : "bg-gold";

  return (
    <button
      type="button"
      onClick={() => navigate("translator")}
      title={`${label} · ${media.title}`}
      className="group/sess flex h-7 items-center gap-2 rounded-full border border-stroke bg-well pl-2.5 pr-3 text-[11.5px] transition-colors hover:border-accent/50"
    >
      <span className={cn("size-2 shrink-0 rounded-full", dot)} />
      <span className="font-semibold text-ink">{label}</span>
      <span className="flex items-center gap-1">
        <LangBadge code={config.originalLang} />
        <span className="text-ink-3">→</span>
        <LangBadge code={config.targetLang} />
      </span>
      <span className="mono text-ink-3">{fmtClock(elapsed)}</span>
    </button>
  );
}

/**
 * Visible whenever audio is actually being captured (not merely when a session exists).
 * Always shown for capture, even if the indicator preference is off: the preference only
 * controls the extra label.
 */
function CaptureIndicator() {
  const { navigate, prefs } = useApp();
  const { capture } = useSession();
  if (!capture.active) return null;
  const label = capture.kind === "tab" ? "Tab audio" : capture.kind === "display" ? "Shared tab audio" : capture.kind === "microphone" ? "Microphone" : "Video audio";
  return (
    <button
      type="button"
      onClick={() => navigate(capture.kind === "tab" ? "browser" : "translator")}
      title={`${label} is being captured for live subtitles. Stop the session to stop capturing.`}
      data-testid="capture-indicator"
      className="flex h-7 items-center gap-1.5 rounded-full bg-live/14 px-2.5 text-[11.5px] font-semibold text-live transition-colors hover:bg-live/22"
    >
      <Mic className="size-3.5 anim-live" strokeWidth={2.2} />
      {prefs.privacy.showCaptureIndicator ? label : "Capturing"}
    </button>
  );
}

/** Backend connection state (the Live Translate API on the Family Cloud Server). */
function ConnectionIndicator() {
  const backend = useBackend();
  const { navigate } = useApp();
  if (backend.status === "connected") return null;
  const offline = backend.status === "offline" || backend.status === "error";
  return (
    <button
      type="button"
      onClick={() => navigate("settings")}
      title={backend.message ?? ""}
      data-testid="connection-indicator"
      className={cn(
        "flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-semibold transition-colors",
        offline ? "bg-warn/14 text-warn hover:bg-warn/22" : "bg-raised text-ink-2 hover:bg-hover",
      )}
    >
      {offline ? <WifiOff className="size-3.5" strokeWidth={2.2} /> : <Wifi className="size-3.5" strokeWidth={2.2} />}
      {backend.status === "signed-out" ? "Not signed in" : backend.status === "connecting" ? "Connecting…" : "Server offline"}
    </button>
  );
}

function NotificationsButton() {
  const { notifications, markNotificationRead, markAllRead, navigate } = useApp();
  const { ref, open, toggle, close } = useAnchoredOpen();
  const unread = notifications.filter((n) => !n.read).length;

  return (
    <>
      <button
        ref={ref}
        type="button"
        onClick={toggle}
        aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
        className={cn(
          "relative flex size-8 items-center justify-center rounded-lg text-ink-2 transition-colors hover:bg-hover hover:text-ink",
          open && "bg-hover text-ink",
        )}
      >
        {unread > 0 ? <BellRing className="size-[17px]" strokeWidth={1.8} /> : <Bell className="size-[17px]" strokeWidth={1.8} />}
        {unread > 0 && (
          <span className="mono absolute right-0.5 top-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-live px-1 text-[9px] font-bold text-white ring-2 ring-mica">
            {unread}
          </span>
        )}
      </button>
      <Popover anchor={ref} open={open} onClose={close} align="end" width={340} role="dialog" label="Notifications">
        <div className="flex items-center justify-between px-3 pb-2 pt-2.5">
          <p className="text-[13px] font-semibold text-ink">Notifications</p>
          <button type="button" onClick={markAllRead} disabled={unread === 0} className="text-[12px] font-medium text-accent hover:underline disabled:pointer-events-none disabled:opacity-40">
            Mark all as read
          </button>
        </div>
        <div className="max-h-[360px] overflow-y-auto">
          {notifications.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => {
                markNotificationRead(n.id);
                if (n.page) navigate(n.page);
                close();
              }}
              className={cn("flex w-full gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-hover", !n.read && "bg-accent/6")}
            >
              <span
                className={cn(
                  "mt-1.5 size-1.5 shrink-0 rounded-full",
                  n.read ? "bg-transparent" : n.tone === "success" ? "bg-ok" : n.tone === "warning" ? "bg-warn" : "bg-accent",
                )}
              />
              <span className="min-w-0 flex-1">
                <span className="block text-[12.5px] font-medium text-ink">{n.title}</span>
                <span className="mt-0.5 block text-[12px] leading-snug text-ink-2">{n.body}</span>
                <span className="mt-1 block text-[11px] text-ink-3">{fmtRelative(n.at)}</span>
              </span>
            </button>
          ))}
          {notifications.length === 0 && <p className="px-3 py-8 text-center text-[12.5px] text-ink-3">You're all caught up.</p>}
        </div>
      </Popover>
    </>
  );
}

function ProfileButton() {
  const { ref, open, toggle, close } = useAnchoredOpen();
  const { navigate, toast, confirm } = useApp();
  const auth = useAuth();
  const session = useSession();
  const [signInOpen, setSignInOpen] = useState(false);
  const user = auth.user;

  const signOut = async () => {
    const ok = await confirm({
      title: "Sign out of Live Translate?",
      message:
        session.status !== "idle"
          ? "The active translation session will be stopped and saved to history. Your browser tabs close; they belong to your profile."
          : "Your browser tabs close; they belong to your profile. Local videos stay on this computer.",
      confirmLabel: "Sign out",
      danger: true,
    });
    if (!ok) return;
    session.stopTranslation();
    await auth.signOut();
    toast("Signed out", "info");
  };

  return (
    <>
      <button
        ref={ref}
        type="button"
        onClick={toggle}
        aria-label={user ? `Profile: ${user.name}` : "Sign in"}
        className={cn("ml-1 flex items-center gap-1.5 rounded-full p-0.5 pr-1.5 transition-colors hover:bg-hover", open && "bg-hover")}
      >
        {user ? <Avatar initials={user.initials} size="md" /> : <span className="flex size-7 items-center justify-center rounded-full bg-raised text-ink-2"><UserRound className="size-4" /></span>}
      </button>
      <Popover anchor={ref} open={open} onClose={close} align="end" width={264} role="menu" label="Profile">
        <div className="flex items-center gap-3 rounded-lg bg-well/60 px-3 py-3">
          {user ? <Avatar initials={user.initials} size="lg" /> : <span className="flex size-10 items-center justify-center rounded-full bg-raised text-ink-2"><UserRound className="size-5" /></span>}
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold text-ink">{user ? user.name : "Not signed in"}</p>
            <p className="truncate text-[11.5px] text-ink-3">{user ? user.email : "Sign in to use server videos and sessions"}</p>
            <p className="flex items-center gap-1 truncate text-[11px] text-ink-3">
              <Monitor className="size-3" /> {isDesktop ? "Desktop app" : "Web (remote device)"}
            </p>
          </div>
        </div>
        <div className="my-1.5 h-px bg-stroke" />
        {[
          { label: "Your preferences", icon: Settings, run: () => navigate("settings") },
          { label: "My translation history", icon: History, run: () => navigate("history") },
        ].map((item) => (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            onClick={() => {
              close();
              item.run();
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] text-ink hover:bg-hover"
          >
            <item.icon className="size-4 text-ink-2" strokeWidth={1.8} />
            {item.label}
          </button>
        ))}
        {user ? (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              close();
              void signOut();
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] text-danger hover:bg-danger/12"
          >
            <LogOut className="size-4" strokeWidth={1.8} />
            Sign out
          </button>
        ) : (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              close();
              setSignInOpen(true);
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] text-accent hover:bg-accent/10"
          >
            <LogIn className="size-4" strokeWidth={1.8} />
            Sign in
          </button>
        )}
      </Popover>
      <SignInDialog open={signInOpen} onClose={() => setSignInOpen(false)} />
    </>
  );
}

function WindowButton({ label, onClick, children, danger }: { label: string; onClick: () => void; children: React.ReactNode; danger?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        "flex h-full w-[46px] items-center justify-center text-ink-2 transition-colors",
        danger ? "hover:bg-[#e81123] hover:text-white" : "hover:bg-hover hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}

export function TitleBar({ maximized }: { maximized: boolean }) {
  const { page, setSearchOpen, confirm } = useApp();
  const { status } = useSession();
  const meta = PAGE_META[page];
  const PageIcon = meta.icon;
  const searchRef = useRef<HTMLButtonElement>(null);

  const requestClose = async () => {
    const ok = await confirm({
      title: "Close Live Translate?",
      message:
        status !== "idle"
          ? "A translation session is running. Closing the app stops it and saves it to Translation History."
          : "Closing the app ends this session. Your history and settings are kept on the server.",
      confirmLabel: "Close app",
      danger: true,
    });
    if (ok) void desktop?.window.close();
  };

  return (
    <header
      className={cn("flex h-11 shrink-0 items-center gap-3 border-b border-stroke bg-mica pl-3 select-none", isDesktop && "app-drag")}
      onDoubleClick={(e) => {
        if (isDesktop && e.target === e.currentTarget) void desktop?.window.toggleMaximize();
      }}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <AppLogo />
        <span className="hidden text-[12.5px] font-semibold tracking-tight text-ink md:inline">Live Translate</span>
        <span className="hidden h-4 w-px bg-stroke md:block" />
        <div className="flex min-w-0 items-center gap-1.5">
          <PageIcon className="size-3.5 shrink-0 text-accent" strokeWidth={2} />
          <h1 className="truncate text-[13px] font-semibold text-ink">{meta.title}</h1>
        </div>
      </div>

      <div className="flex min-w-0 flex-1 justify-center px-3">
        <button
          ref={searchRef}
          type="button"
          onClick={() => setSearchOpen(true)}
          className="group/search flex h-7 w-full max-w-[400px] items-center gap-2 rounded-lg border border-stroke bg-well px-2.5 text-left text-[12px] text-ink-3 transition-colors hover:border-stroke-strong hover:text-ink-2"
        >
          <Search className="size-3.5" strokeWidth={2} />
          <span className="min-w-0 flex-1 truncate">Search videos, pages, languages…</span>
          <span className="hidden items-center gap-0.5 sm:flex">
            <Kbd>Ctrl</Kbd>
            <Kbd>K</Kbd>
          </span>
        </button>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <ConnectionIndicator />
        <SessionIndicator />
        <CaptureIndicator />
        <Tip label="Notifications" side="bottom">
          <span className="inline-flex">
            <NotificationsButton />
          </span>
        </Tip>
        <ProfileButton />
      </div>

      {isDesktop ? (
        <div className="ml-1.5 flex h-full items-stretch">
          <WindowButton label="Minimize" onClick={() => void desktop?.window.minimize()}>
            <Minus className="size-[15px]" strokeWidth={1.4} />
          </WindowButton>
          <WindowButton label={maximized ? "Restore" : "Maximize"} onClick={() => void desktop?.window.toggleMaximize()}>
            {maximized ? <Copy className="size-[12px] -scale-x-100" strokeWidth={1.6} /> : <Square className="size-[11px]" strokeWidth={1.6} />}
          </WindowButton>
          <WindowButton label="Close" danger onClick={requestClose}>
            <X className="size-[16px]" strokeWidth={1.4} />
          </WindowButton>
        </div>
      ) : (
        <span className="w-1.5" />
      )}
    </header>
  );
}

export { IconButton, Badge, UserRound };

import {
  Bell,
  BookOpen,
  CircleHelp,
  Keyboard,
  LifeBuoy,
  LogOut,
  Monitor,
  Moon,
  Settings,
  Sparkles,
  Sun,
  UserCog,
  Users,
} from "lucide-react";
import { useState } from "react";
import { useApp } from "../../state/AppContext";
import { NOTIFICATIONS } from "../../data/misc";
import { useAuth } from "../../state/AuthContext";
import { useFamily } from "../../state/FamilyContext";
import { ProfileAvatar, personName } from "../shared/ProfileAvatar";
import { formatBytes, formatRelative } from "../../utils/format";
import { Avatar } from "../shared/Avatar";
import { IconButton } from "../shared/Button";
import { Popover } from "../shared/Popover";
import { ProgressBar, Segmented } from "../shared/Controls";
import { MenuList } from "./MenuList";
import { cn } from "../../utils/cn";

export function NotificationsPopover() {
  const app = useApp();
  const [items, setItems] = useState(NOTIFICATIONS);
  const unread = items.filter((i) => i.unread).length;
  return (
    <Popover
      align="right"
      panelClassName="w-[360px]"
      trigger={({ toggle, open }) => (
        <div className="relative">
          <IconButton icon={Bell} label="Notifications" active={open} onClick={toggle} />
          {unread > 0 && <span className="pointer-events-none absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white ring-2 ring-chrome">{unread}</span>}
        </div>
      )}
    >
      {({ close }) => (
        <div>
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h3 className="text-[14px] font-semibold text-ink">Notifications</h3>
            <button onClick={() => setItems(items.map((i) => ({ ...i, unread: false })))} className="text-[12.5px] font-medium text-brand hover:underline">Mark all as read</button>
          </div>
          <ul className="max-h-[360px] overflow-y-auto p-1.5">
            {items.map((n) => (
              <li key={n.id}>
                <button
                  onClick={() => {
                    setItems(items.map((i) => (i.id === n.id ? { ...i, unread: false } : i)));
                    close();
                    app.navigate({ page: "recent" });
                  }}
                  className="flex w-full items-start gap-3 rounded-lg px-2.5 py-2.5 text-left hover:bg-subtle"
                >
                  <Avatar id={n.memberId} size={32} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] leading-snug text-ink">{n.text}</span>
                    <span className="mt-0.5 block text-[12px] text-ink-3">{formatRelative(n.time)}</span>
                  </span>
                  {n.unread && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand" />}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Popover>
  );
}

export function HelpPopover() {
  const app = useApp();
  const shortcuts = [
    ["Ctrl + K", "Search"],
    ["Ctrl + A", "Select all"],
    ["Ctrl + C / X / V", "Copy / cut / paste"],
    ["F2", "Rename"],
    ["Delete", "Move to Recycle Bin"],
    ["Alt + Enter", "Properties"],
  ];
  return (
    <Popover align="right" panelClassName="w-[320px]" trigger={({ toggle, open }) => <IconButton icon={CircleHelp} label="Help" active={open} onClick={toggle} />}>
      {({ close }) => (
        <div>
          <div className="border-b border-line px-4 py-3">
            <h3 className="text-[14px] font-semibold text-ink">Help &amp; tips</h3>
          </div>
          <div className="p-1.5">
            <MenuList
              onClose={close}
              className="!p-0"
              items={[
                { label: "Getting started guide", icon: BookOpen, onSelect: () => app.toast("Opening the guide… (prototype)", "info") },
                { label: "What's new in Zendri Space", icon: Sparkles, onSelect: () => app.toast("You're on the latest design preview", "info") },
                { label: "Contact support", icon: LifeBuoy, onSelect: () => app.toast("Support isn't connected in the prototype", "info") },
              ]}
            />
          </div>
          <div className="border-t border-line px-4 py-3">
            <h4 className="mb-2 flex items-center gap-2 text-[12px] font-semibold tracking-wide text-ink-3 uppercase"><Keyboard size={14} /> Keyboard shortcuts</h4>
            <dl className="space-y-1.5">
              {shortcuts.map(([k, v]) => (
                <div key={k} className="flex items-center justify-between text-[12.5px]">
                  <dt className="text-ink-2">{v}</dt>
                  <dd><kbd className="rounded-md border border-line bg-subtle px-1.5 py-0.5 text-[11px] font-medium text-ink">{k}</kbd></dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}
    </Popover>
  );
}

export function AccountMenuContent({ close }: { close: () => void }) {
  const app = useApp();
  const { signOut } = useAuth();
  const { me, storage } = useFamily();
  const myBytes = app.files.reduce((sum, f) => sum + f.size, 0);
  return (
    <div className="w-[300px]">
      <div className="flex items-center gap-3 px-4 pt-4 pb-3">
        {me && <ProfileAvatar person={me} size={44} />}
        <div className="min-w-0">
          <p className="truncate text-[14px] font-semibold text-ink">{me ? personName(me) : ""}</p>
          <p className="truncate text-[12.5px] text-ink-2">{me?.email}</p>
        </div>
      </div>
      <div className="px-4 pb-3">
        <div className="mb-1.5 flex justify-between text-[12px] text-ink-2">
          <span>Your storage</span>
          <span className="font-medium text-ink">{formatBytes(myBytes)}</span>
        </div>
        <ProgressBar value={storage ? myBytes / storage.total : 0} className="h-1.5" />
      </div>
      <div className="border-t border-line px-4 py-3">
        <p className="mb-2 text-[12px] font-medium text-ink-3">Appearance</p>
        <Segmented
          size="sm"
          value={app.theme}
          onChange={app.setTheme}
          options={[
            { value: "light", label: "Light", icon: Sun },
            { value: "dark", label: "Dark", icon: Moon },
            { value: "system", label: "Auto", icon: Monitor },
          ]}
        />
      </div>
      <div className="border-t border-line p-1.5">
        <MenuList
          onClose={close}
          className="!p-0"
          items={[
            { label: "Account settings", icon: UserCog, onSelect: () => { app.setSettingsTab("general"); app.navigate({ page: "settings" }); } },
            { label: "Family members", icon: Users, onSelect: () => { app.setSettingsTab("family"); app.navigate({ page: "settings" }); } },
            { label: "Settings", icon: Settings, onSelect: () => app.navigate({ page: "settings" }) },
            "divider",
            {
              label: "Sign out",
              icon: LogOut,
              danger: true,
              onSelect: () =>
                app.openDialog({
                  type: "confirm",
                  title: "Sign out of Zendri Space?",
                  message: "You'll need your email and password to sign back in.",
                  confirmLabel: "Sign out",
                  onConfirm: () => void signOut().catch(() => app.toast("Couldn't sign out. Please try again.", "error")),
                }),
            },
          ]}
        />
      </div>
      <div className="flex justify-center gap-2 border-t border-line px-3 py-2 text-[11.5px] text-ink-3">
        <a href="../terms.html" target="_blank" rel="noopener" className="hover:text-ink hover:underline">Terms</a>
        <span>·</span>
        <a href="../privacy.html" target="_blank" rel="noopener" className="hover:text-ink hover:underline">Privacy</a>
      </div>
    </div>
  );
}

function MyAvatar() {
  const { me } = useFamily();
  return me ? <ProfileAvatar person={me} size={30} /> : <span className="block h-[30px] w-[30px] rounded-full bg-sunken" />;
}

export function AccountAvatarMenu() {
  return (
    <Popover
      align="right"
      trigger={({ toggle, open }) => (
        <button onClick={toggle} aria-label="Account menu" className={cn("focus-ring ml-1 rounded-full p-0.5 transition-all hover:ring-2 hover:ring-brand/30", open && "ring-2 ring-brand/40")}>
          <MyAvatar />
        </button>
      )}
    >
      {({ close }) => <AccountMenuContent close={close} />}
    </Popover>
  );
}

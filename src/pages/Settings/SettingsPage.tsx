import {
  Bell,
  Check,
  Cloud,
  HardDrive,
  Info,
  Laptop,
  Monitor,
  Moon,
  Palette,
  Settings as Cog,
  ShieldCheck,
  Smartphone,
  Sun,
  Tablet,
  Trash2,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { useApp } from "../../state/AppContext";
import type { ThemeMode } from "../../types";
import { CURRENT_USER, MEMBERS } from "../../data/members";
import { STORAGE } from "../../data/misc";
import { Avatar } from "../../components/shared/Avatar";
import { Badge, ProgressBar, Segmented, Select, Toggle } from "../../components/shared/Controls";
import { Button } from "../../components/shared/Button";
import { LogoMark } from "../../components/shared/Logo";
import { StorageRing } from "../../components/shared/StorageRing";
import { formatBytes } from "../../utils/format";
import { cn } from "../../utils/cn";

const SECTIONS: { id: string; label: string; icon: LucideIcon }[] = [
  { id: "general", label: "General", icon: Cog },
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "storage", label: "Storage", icon: HardDrive },
  { id: "family", label: "Family Members", icon: Users },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "security", label: "Security", icon: ShieldCheck },
  { id: "about", label: "About HOMEROOM", icon: Info },
];

function Card({ title, description, children }: { title?: string; description?: string; children: ReactNode }) {
  return (
    <section className="mb-5 overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
      {title && (
        <div className="border-b border-line px-5 py-3.5">
          <h3 className="text-[14px] font-semibold text-ink">{title}</h3>
          {description && <p className="mt-0.5 text-[12.5px] text-ink-2">{description}</p>}
        </div>
      )}
      <div className="divide-y divide-line">{children}</div>
    </section>
  );
}

function Row({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 px-5 py-3.5">
      <div className="min-w-0">
        <p className="text-[13.5px] font-medium text-ink">{title}</p>
        {description && <p className="mt-0.5 text-[12.5px] text-ink-2">{description}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function useToggles(initial: Record<string, boolean>) {
  const [v, setV] = useState(initial);
  const bind = (k: string, label?: string) => ({ checked: v[k], onChange: (x: boolean) => setV((s) => ({ ...s, [k]: x })), label: label ?? k });
  return bind;
}

/* ------------------------------ sections ------------------------------ */

function General() {
  const app = useApp();
  const t = useToggles({ startup: true, extensions: true, confirm: true, sync: true });
  return (
    <>
      <Card title="Family space" description="How your HOMEROOM appears to everyone at home">
        <Row title="Family name" description="Shown on the Home screen and in invitations">
          <input defaultValue="The Morgan Family" className="focus-ring h-9 w-[220px] rounded-lg border border-line-strong bg-surface px-3 text-[13px] text-ink shadow-card" />
        </Row>
        <Row title="Language">
          <Select defaultValue="en" className="w-[180px]"><option value="en">English (US)</option><option value="es">Español</option><option value="fr">Français</option><option value="de">Deutsch</option></Select>
        </Row>
        <Row title="Time zone">
          <Select defaultValue="pt" className="w-[220px]"><option value="pt">(UTC−08:00) Pacific Time</option><option value="et">(UTC−05:00) Eastern Time</option><option value="gmt">(UTC±00:00) London</option></Select>
        </Row>
      </Card>
      <Card title="Files &amp; folders">
        <Row title="Default view" description="How My Files opens by default">
          <Segmented value={app.viewMode} onChange={app.setViewMode} options={[{ value: "grid", label: "Grid" }, { value: "list", label: "List" }]} />
        </Row>
        <Row title="Open on start" description="The first screen when HOMEROOM launches">
          <Select defaultValue="home" className="w-[160px]"><option value="home">Home</option><option value="files">My Files</option><option value="photos">Photos</option></Select>
        </Row>
        <Row title="Show file extensions"><Toggle {...t("extensions", "Show file extensions")} /></Row>
        <Row title="Confirm before deleting" description="Ask before moving items to the Recycle Bin"><Toggle {...t("confirm", "Confirm before deleting")} /></Row>
      </Card>
      <Card title="Startup &amp; sync">
        <Row title="Launch HOMEROOM when I sign in to Windows"><Toggle {...t("startup", "Launch at sign-in")} /></Row>
        <Row title="Keep files in sync" description="Changes from other devices appear automatically"><Toggle {...t("sync", "Keep files in sync")} /></Row>
      </Card>
    </>
  );
}

function ThemeCard({ mode, current, onPick, icon: Icon, label }: { mode: ThemeMode; current: ThemeMode; onPick: (m: ThemeMode) => void; icon: LucideIcon; label: string }) {
  const dark = mode === "dark";
  const active = mode === current;
  return (
    <button onClick={() => onPick(mode)} className={cn("group flex-1 rounded-2xl border-2 p-2 text-left transition-all", active ? "border-brand bg-brand-soft/50" : "border-line hover:border-line-strong")}>
      <div className="relative h-[92px] overflow-hidden rounded-xl border border-black/5" style={{ background: mode === "system" ? "linear-gradient(105deg,#eef2f9 50%,#14181f 50%)" : dark ? "#14181f" : "#eef2f9" }}>
        {mode !== "system" ? (
          <div className="flex h-full gap-1.5 p-2">
            <div className="w-5 rounded-md" style={{ background: dark ? "#1a1f28" : "#f6f8fc" }} />
            <div className="flex-1 space-y-1.5 rounded-md p-1.5" style={{ background: dark ? "#1f252f" : "#fff" }}>
              <div className="h-1.5 w-2/3 rounded-full bg-[#2f6fed]" />
              <div className="h-1.5 w-full rounded-full" style={{ background: dark ? "#2d3543" : "#e2e8f1" }} />
              <div className="h-1.5 w-4/5 rounded-full" style={{ background: dark ? "#2d3543" : "#e2e8f1" }} />
            </div>
          </div>
        ) : (
          <div className="flex h-full items-center justify-center"><Monitor size={26} className="text-[#6b7686]" /></div>
        )}
      </div>
      <div className="mt-2 flex items-center justify-between px-1 pb-0.5 text-[13px] font-medium text-ink">
        <span className="flex items-center gap-1.5"><Icon size={15} className="text-ink-2" /> {label}</span>
        {active && <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand text-white"><Check size={12} strokeWidth={3.5} /></span>}
      </div>
    </button>
  );
}

function Appearance() {
  const app = useApp();
  const t = useToggles({ motion: false, compact: false });
  const accents = [
    { id: "blue", color: "#2f6fed", label: "Sky blue" },
    { id: "teal", color: "#0f9d8f", label: "Teal" },
    { id: "violet", color: "#7c5cf0", label: "Violet" },
    { id: "rose", color: "#e0457b", label: "Rose" },
  ];
  return (
    <>
      <Card title="Theme" description="Choose how HOMEROOM looks. Light is the default.">
        <div className="flex gap-3 p-5">
          <ThemeCard mode="light" current={app.theme} onPick={app.setTheme} icon={Sun} label="Light" />
          <ThemeCard mode="dark" current={app.theme} onPick={app.setTheme} icon={Moon} label="Dark" />
          <ThemeCard mode="system" current={app.theme} onPick={app.setTheme} icon={Monitor} label="Match Windows" />
        </div>
      </Card>
      <Card title="Accent color">
        <div className="flex gap-3 p-5">
          {accents.map((a) => (
            <button key={a.id} onClick={() => app.setAccent(a.id)} className="group flex flex-col items-center gap-2" aria-label={a.label}>
              <span className={cn("flex h-11 w-11 items-center justify-center rounded-full text-white shadow-card ring-offset-2 ring-offset-surface transition-all group-hover:scale-105", app.accent === a.id && "ring-2")} style={{ background: a.color, ["--tw-ring-color" as string]: a.color }}>
                {app.accent === a.id && <Check size={18} strokeWidth={3} />}
              </span>
              <span className="text-[12px] text-ink-2">{a.label}</span>
            </button>
          ))}
        </div>
      </Card>
      <Card title="Layout">
        <Row title="Collapse the sidebar" description="Show icons only for more room"><Toggle checked={app.sidebarCollapsed} onChange={app.setSidebarCollapsed} label="Collapse sidebar" /></Row>
        <Row title="Show the details pane" description="Preview and information for the selected file"><Toggle checked={app.detailsOpen} onChange={app.setDetailsOpen} label="Details pane" /></Row>
        <Row title="Compact spacing"><Toggle {...t("compact", "Compact spacing")} /></Row>
        <Row title="Reduce motion" description="Turn off most animations"><Toggle {...t("motion", "Reduce motion")} /></Row>
      </Card>
    </>
  );
}

function Storage() {
  const app = useApp();
  const used = STORAGE.used / STORAGE.total;
  const t = useToggles({ alert: true, dedupe: true });
  return (
    <>
      <Card>
        <div className="flex flex-wrap items-center gap-8 p-6">
          <StorageRing size={150} stroke={16} />
          <div className="min-w-[240px] flex-1">
            <p className="text-[26px] leading-tight font-semibold text-ink">{formatBytes(STORAGE.used)} <span className="text-[15px] font-normal text-ink-2">of {formatBytes(STORAGE.total)}</span></p>
            <p className="mt-1 text-[13px] text-ink-2">{formatBytes(STORAGE.total - STORAGE.used)} remaining · {Math.round(used * 100)}% used</p>
            <ul className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2">
              {STORAGE.breakdown.map((b) => (
                <li key={b.id} className="flex items-center gap-2 text-[13px]">
                  <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: b.color }} />
                  <span className="flex-1 text-ink-2">{b.label}</span>
                  <span className="font-medium text-ink tabular-nums">{formatBytes(b.bytes)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Card>
      <Card title="Usage by family member">
        {MEMBERS.map((m) => (
          <div key={m.id} className="flex items-center gap-4 px-5 py-3">
            <Avatar id={m.id} size={32} />
            <div className="min-w-0 flex-1">
              <div className="mb-1.5 flex justify-between text-[13px]"><span className="font-medium text-ink">{m.name}</span><span className="text-ink-2">{formatBytes(m.used)}</span></div>
              <ProgressBar value={m.used / STORAGE.total} className="h-1.5" color={m.to} />
            </div>
          </div>
        ))}
      </Card>
      <Card title="Server &amp; cleanup">
        <Row title="Home server" description="HOMEROOM-NAS · 4 TB mirrored drives"><Badge tone="ok"><span className="h-1.5 w-1.5 rounded-full bg-ok" /> Online</Badge></Row>
        <Row title="Recycle Bin" description={`${formatBytes(STORAGE.trash)} · ${app.trash.length} items waiting`}>
          <Button size="sm" icon={Trash2} onClick={() => app.openDialog({ type: "confirm", title: "Empty the Recycle Bin?", message: "All items will be permanently deleted.", confirmLabel: "Empty", danger: true, onConfirm: app.emptyTrash })} disabled={!app.trash.length}>Empty now</Button>
        </Row>
        <Row title="Delete items from Recycle Bin after"><Select defaultValue="30" className="w-[140px]"><option value="7">7 days</option><option value="30">30 days</option><option value="90">90 days</option></Select></Row>
        <Row title="Warn me at 90% full"><Toggle {...t("alert", "Storage alert")} /></Row>
        <Row title="Skip duplicate uploads" description="Save space by detecting identical files"><Toggle {...t("dedupe", "Skip duplicates")} /></Row>
      </Card>
    </>
  );
}

function Family() {
  const app = useApp();
  const [members, setMembers] = useState(MEMBERS.map((m) => ({ ...m, roleSel: m.id === "alex" ? "Organizer" : m.id === "jamie" ? "Teen" : "Parent" })));
  const [pending, setPending] = useState<{ email: string; role: string }[]>([{ email: "grandma@morgan.family", role: "Viewer" }]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("Parent");
  return (
    <>
      <Card title="Invite someone" description="They'll get an email to join your family space">
        <form
          className="flex flex-wrap items-center gap-2.5 px-5 py-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!/^\S+@\S+\.\S+$/.test(email)) return app.toast("Enter a valid email address", "error");
            setPending([...pending, { email, role }]);
            setEmail("");
            app.toast(`Invitation sent to ${email}`);
          }}
        >
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@email.com" className="focus-ring h-9 min-w-[220px] flex-1 rounded-lg border border-line-strong bg-surface px-3 text-[13px] text-ink shadow-card placeholder:text-ink-3" />
          <Select value={role} onChange={(e) => setRole(e.target.value)} className="w-[140px]"><option>Parent</option><option>Teen</option><option>Child</option><option>Viewer</option></Select>
          <Button variant="primary" icon={UserPlus} type="submit">Send invite</Button>
        </form>
      </Card>
      <Card title={`Family members · ${members.length}`}>
        {members.map((m) => (
          <div key={m.id} className="flex flex-wrap items-center gap-4 px-5 py-3">
            <Avatar id={m.id} size={38} status />
            <div className="min-w-[160px] flex-1">
              <p className="text-[13.5px] font-medium text-ink">{m.fullName} {m.id === CURRENT_USER && <Badge tone="brand" className="ml-1">You</Badge>}</p>
              <p className="text-[12.5px] text-ink-3">{m.email} · {m.lastSeen}</p>
            </div>
            <span className="w-[80px] text-[12.5px] text-ink-2 tabular-nums">{formatBytes(m.used)}</span>
            <Select value={m.roleSel} onChange={(e) => setMembers(members.map((x) => (x.id === m.id ? { ...x, roleSel: e.target.value } : x)))} className="w-[130px]" disabled={m.id === CURRENT_USER}>
              <option>Organizer</option><option>Parent</option><option>Teen</option><option>Child</option>
            </Select>
            <Button
              size="sm"
              variant="ghost"
              disabled={m.id === CURRENT_USER}
              onClick={() => app.openDialog({ type: "confirm", title: `Remove ${m.name}?`, message: `${m.name} will lose access to the family space. Their files stay in HOMEROOM until you decide what to do with them.`, confirmLabel: "Remove member", danger: true, onConfirm: () => { setMembers((ms) => ms.filter((x) => x.id !== m.id)); app.toast(`${m.name} removed (simulated)`, "info"); } })}
            >
              Remove
            </Button>
          </div>
        ))}
      </Card>
      {pending.length > 0 && (
        <Card title="Pending invitations">
          {pending.map((p) => (
            <Row key={p.email} title={p.email} description={`Invited as ${p.role} · waiting to accept`}>
              <Button size="sm" onClick={() => { setPending(pending.filter((x) => x !== p)); app.toast("Invitation cancelled", "info"); }}>Cancel</Button>
            </Row>
          ))}
        </Card>
      )}
    </>
  );
}

function Notifications() {
  const t = useToggles({ email: true, push: true, desktop: true, shares: true, edits: true, comments: false, storage: true, weekly: true, quiet: false });
  return (
    <>
      <Card title="Delivery" description="Where HOMEROOM can reach you">
        <Row title="Desktop notifications"><Toggle {...t("desktop", "Desktop notifications")} /></Row>
        <Row title="Phone notifications"><Toggle {...t("push", "Phone notifications")} /></Row>
        <Row title="Email"><Toggle {...t("email", "Email")} /></Row>
      </Card>
      <Card title="Notify me when">
        <Row title="Someone shares something with me"><Toggle {...t("shares", "Shares")} /></Row>
        <Row title="Shared files are edited"><Toggle {...t("edits", "Edits")} /></Row>
        <Row title="Someone comments on my files"><Toggle {...t("comments", "Comments")} /></Row>
        <Row title="Storage is almost full"><Toggle {...t("storage", "Storage")} /></Row>
        <Row title="Weekly family summary" description="Sunday mornings"><Toggle {...t("weekly", "Weekly summary")} /></Row>
      </Card>
      <Card title="Quiet hours">
        <Row title="Pause notifications at night" description="No sounds or banners during these hours"><Toggle {...t("quiet", "Quiet hours")} /></Row>
        <Row title="Schedule">
          <div className="flex items-center gap-2 text-[13px] text-ink-2">
            <Select defaultValue="22" className="w-[110px]"><option value="21">9:00 PM</option><option value="22">10:00 PM</option><option value="23">11:00 PM</option></Select> to
            <Select defaultValue="7" className="w-[110px]"><option value="6">6:00 AM</option><option value="7">7:00 AM</option><option value="8">8:00 AM</option></Select>
          </div>
        </Row>
      </Card>
    </>
  );
}

function Security() {
  const app = useApp();
  const t = useToggles({ twofa: true, approve: false, lock: true });
  const [sessions, setSessions] = useState([
    { id: 1, name: "This PC — Windows 11", place: "Home · Active now", icon: Laptop, current: true },
    { id: 2, name: "Alex's iPhone", place: "Home · 2 hours ago", icon: Smartphone, current: false },
    { id: 3, name: "Family tablet", place: "Home · Yesterday", icon: Tablet, current: false },
  ]);
  return (
    <>
      <Card title="Sign-in">
        <Row title="Two-step verification" description="Require a code from your phone when signing in"><Toggle {...t("twofa", "Two-step verification")} /></Row>
        <Row title="Password" description="Last changed 4 months ago"><Button size="sm" onClick={() => app.toast("Password change isn't part of the prototype", "info")}>Change password</Button></Row>
        <Row title="Recovery key" description="Needed to restore access if you lose your devices"><Button size="sm" onClick={() => app.toast("Recovery key hidden in the prototype", "info")}>View key</Button></Row>
      </Card>
      <Card title="Sharing safety">
        <Row title="Approve links before they work" description="A parent confirms every public link"><Toggle {...t("approve", "Approve links")} /></Row>
        <Row title="Default link expiry"><Select defaultValue="14" className="w-[140px]"><option value="1">1 day</option><option value="14">14 days</option><option value="never">Never</option></Select></Row>
        <Row title="Lock Important Documents" description="Ask for your password before opening"><Toggle {...t("lock", "Lock documents")} /></Row>
      </Card>
      <Card title="Encryption">
        <Row title="Files are encrypted at rest" description="Stored encrypted on your home server"><Badge tone="ok"><ShieldCheck size={12} /> AES-256</Badge></Row>
      </Card>
      <Card title="Signed-in devices">
        {sessions.map((s) => (
          <div key={s.id} className="flex items-center gap-3.5 px-5 py-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sunken text-ink-2"><s.icon size={19} /></span>
            <div className="min-w-0 flex-1"><p className="text-[13.5px] font-medium text-ink">{s.name}</p><p className="text-[12.5px] text-ink-3">{s.place}</p></div>
            {s.current ? <Badge tone="ok">This device</Badge> : <Button size="sm" onClick={() => { setSessions(sessions.filter((x) => x.id !== s.id)); app.toast(`Signed out of ${s.name}`, "info"); }}>Sign out</Button>}
          </div>
        ))}
      </Card>
    </>
  );
}

function About() {
  const app = useApp();
  return (
    <>
      <Card>
        <div className="flex items-center gap-5 p-6">
          <LogoMark size={64} />
          <div>
            <h3 className="text-[18px] font-bold tracking-[0.12em] text-ink">HOMEROOM</h3>
            <p className="text-[13px] text-ink-2">Your family cloud, kept at home.</p>
            <p className="mt-1.5 flex items-center gap-2 text-[12.5px] text-ink-3">Version 0.9.0 <Badge tone="brand">Design prototype</Badge></p>
          </div>
        </div>
        <div className="grid gap-3 p-5 sm:grid-cols-3">
          {[
            { icon: Cloud, title: "Self-hosted", text: "Files live on hardware you own." },
            { icon: Users, title: "Made for families", text: "Shared spaces, simple permissions." },
            { icon: ShieldCheck, title: "Private by design", text: "Encrypted and never mined." },
          ].map((f) => (
            <div key={f.title} className="rounded-xl bg-subtle p-4">
              <f.icon size={20} className="text-brand" />
              <p className="mt-2 text-[13.5px] font-semibold text-ink">{f.title}</p>
              <p className="text-[12.5px] text-ink-2">{f.text}</p>
            </div>
          ))}
        </div>
      </Card>
      <Card title="Prototype notes">
        <div className="px-5 py-4 text-[13px] leading-relaxed text-ink-2">
          This build is a front-end design review. Files, sharing, search and settings run on local sample data — there is no backend, sign-in, database or real storage yet.
        </div>
        {["Release notes", "Privacy policy", "Open-source licenses"].map((l) => (
          <Row key={l} title={l}><Button size="sm" variant="ghost" onClick={() => app.toast(`${l} aren't available in the prototype`, "info")}>Open</Button></Row>
        ))}
      </Card>
    </>
  );
}

export default function SettingsPage() {
  const { settingsTab, setSettingsTab } = useApp();
  const current = SECTIONS.find((s) => s.id === settingsTab) ?? SECTIONS[0];
  return (
    <div className="flex h-full bg-surface">
      <nav className="w-[220px] shrink-0 overflow-y-auto border-r border-line p-3 max-md:w-[64px]">
        <h1 className="px-3 pt-2 pb-3 text-[18px] font-semibold text-ink max-md:hidden">Settings</h1>
        <ul className="space-y-0.5">
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <button
                onClick={() => setSettingsTab(s.id)}
                title={s.label}
                className={cn("flex h-9 w-full items-center gap-3 rounded-lg px-3 text-[13.5px] transition-colors max-md:justify-center", s.id === current.id ? "bg-brand-soft font-semibold text-brand-ink" : "text-ink-2 hover:bg-subtle hover:text-ink")}
              >
                <s.icon size={17} />
                <span className="truncate max-md:hidden">{s.label}</span>
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0 flex-1 overflow-y-auto">
        <div key={current.id} className="anim-fade mx-auto max-w-[760px] px-8 py-6">
          <h2 className="mb-5 text-[22px] font-semibold text-ink">{current.label}</h2>
          {current.id === "general" && <General />}
          {current.id === "appearance" && <Appearance />}
          {current.id === "storage" && <Storage />}
          {current.id === "family" && <Family />}
          {current.id === "notifications" && <Notifications />}
          {current.id === "security" && <Security />}
          {current.id === "about" && <About />}
        </div>
      </div>
    </div>
  );
}

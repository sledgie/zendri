import { useMemo } from "react";
import {
  ArrowRight,
  Clapperboard,
  Clock,
  Globe,
  Languages,
  Play,
  Subtitles,
  Users,
  Activity,
  Cpu,
  MemoryStick,
  HardDrive,
  ListOrdered,
  Timer,
  type LucideIcon,
} from "lucide-react";
import { useApp } from "../state/AppContext";
import { useSession } from "../state/SessionContext";
import { useOpenInTranslator } from "../state/useOpenInTranslator";
import { useSystemStats, pct, gb } from "../hooks/useSystemStats";
import { useBackend } from "../state/BackendContext";
import { useAuth } from "../state/AuthContext";
import { LANGUAGES } from "../data/languages";
import { MEDIA } from "../data/media";
import { fmtDuration, fmtHours, fmtNumber, fmtRelative } from "../lib/format";
import { cn } from "../utils/cn";
import { Badge, Button, LangBadge, ProgressBar, Stat } from "../components/ui/primitives";
import { FORMAT_INFO } from "../components/translation/ExportMenu";
import { Sparkline } from "../components/ui/Sparkline";

function Panel({ title, icon: Icon, action, children, className }: { title: string; icon: LucideIcon; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("flex min-w-0 flex-col rounded-xl border border-stroke bg-panel", className)}>
      <header className="flex items-center justify-between gap-3 border-b border-stroke/70 px-4 py-3">
        <h3 className="flex items-center gap-2 text-[13px] font-semibold text-ink">
          <Icon className="size-4 text-accent" strokeWidth={1.9} />
          {title}
        </h3>
        {action}
      </header>
      <div className="min-h-0 flex-1 p-2">{children}</div>
    </section>
  );
}

function QuickAction({ icon: Icon, title, desc, onClick }: { icon: LucideIcon; title: string; desc: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group/qa flex items-center gap-3.5 rounded-xl border border-stroke bg-panel p-3.5 text-left transition-all duration-200 hover:-translate-y-px hover:border-accent/40 hover:bg-raised"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent/12 text-accent transition-colors group-hover/qa:bg-accent group-hover/qa:text-accent-ink">
        <Icon className="size-5" strokeWidth={1.9} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-semibold text-ink">{title}</span>
        <span className="block truncate text-[11.5px] text-ink-3">{desc}</span>
      </span>
      <ArrowRight className="size-4 shrink-0 text-ink-3 transition-transform duration-200 group-hover/qa:translate-x-0.5 group-hover/qa:text-accent" strokeWidth={2} />
    </button>
  );
}

const STATUS_BADGE = {
  completed: { tone: "ok" as const, label: "Completed" },
  stopped: { tone: "neutral" as const, label: "Stopped" },
  failed: { tone: "danger" as const, label: "Failed" },
};

export function OverviewPage() {
  const app = useApp();
  const session = useSession();
  const stats = useSystemStats();
  const openInTranslator = useOpenInTranslator();
  const sessionActive = session.status !== "idle";

  const completed = app.records.filter((r) => r.status === "completed");
  const weekAgo = Date.now() - 7 * 24 * 3600_000;
  const thisWeek = completed.filter((r) => new Date(r.startedAt).getTime() > weekAgo).length;
  const auth = useAuth();
  // Counts come from this device's translation records only (no archive numbers).
  const translatedTotal = completed.length;
  const totalSeconds = app.records.reduce((s, r) => s + r.activeSeconds, 0);
  const sessionsTotal = app.records.length;
  const recent = useMemo(
    () => [...app.records].sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime()).slice(0, 6),
    [app.records],
  );
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const backend = useBackend();
  const vramPct = stats.gpuMemUsedGb !== null && stats.gpuMemTotalGb ? (stats.gpuMemUsedGb / stats.gpuMemTotalGb) * 100 : null;

  const startNew = () => {
    if (sessionActive) return app.navigate("translator");
    const first = session.media ?? MEDIA[0];
    void openInTranslator(first, { type: "local", origin: "Family Videos" });
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex max-w-[1320px] flex-col gap-5 p-5">
        {/* Greeting */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-[20px] font-semibold tracking-tight text-ink">
              {greeting}{auth.user ? `, ${auth.user.name.split(" ")[0]}` : ""}
            </h2>
            <p className="mt-0.5 text-[12.5px] text-ink-3">
              {sessionActive ? "A translation is running right now." : "Your translation workspace is ready for the next video."} {stats.host ? `Family Cloud · ${stats.host}` : ""}
            </p>
          </div>
          {sessionActive && (
            <Button variant="subtle" icon={Subtitles} onClick={() => app.navigate("translator")}>
              Open active session
            </Button>
          )}
        </div>

        {/* Summary */}
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <Stat label="Videos translated" value={fmtNumber(translatedTotal)} sub={`+${thisWeek} this week`} icon={Clapperboard} tone="accent" />
          <Stat
            label="Active sessions"
            value={sessionActive ? 1 : 0}
            sub={sessionActive && session.media ? session.media.title : "Nothing translating"}
            icon={Activity}
            tone="live"
          />
          <Stat
            label="Languages available"
            value={`${app.installedModels.length}/${LANGUAGES.length}`}
            sub={`${LANGUAGES.length - app.installedModels.length} more can be installed`}
            icon={Languages}
            tone="gold"
          />
          <Stat label="Total translation time" value={fmtHours(totalSeconds)} sub={`${sessionsTotal} saved sessions`} icon={Clock} tone="info" />
        </div>

        {/* Quick actions */}
        <section className="space-y-2.5">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-3">Quick actions</h3>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            <QuickAction icon={Globe} title="Open Web Browser" desc="Open video sites in the built-in browser" onClick={() => app.navigate("browser")} />
            <QuickAction
              icon={HardDrive}
              title="Translate Local Video"
              desc="A file on this computer or the family server"
              onClick={() => {
                app.setTranslatorSource("local");
                app.navigate("translator");
              }}
            />
            <QuickAction icon={Play} title={sessionActive ? "Go to live session" : "Start New Translation"} desc={sessionActive ? "Return to the running translation" : "Load the latest video and start"} onClick={startNew} />
            <QuickAction icon={Clapperboard} title="Browse Video Library" desc="Your videos and sample clips" onClick={() => app.navigate("library")} />
          </div>
        </section>

        {/* Activity + status */}
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(340px,1fr)]">
          <Panel
            title="Recent activity"
            icon={ListOrdered}
            action={
              <button type="button" onClick={() => app.navigate("history")} className="flex items-center gap-1 text-[12px] font-medium text-accent hover:underline">
                View history <ArrowRight className="size-3" strokeWidth={2.2} />
              </button>
            }
          >
            <ul className="divide-y divide-stroke/60">
              {sessionActive && session.media && (
                <li>
                  <button type="button" onClick={() => app.navigate("translator")} className="grid w-full grid-cols-[96px_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-hover">
                    <img src={session.media.thumbnail} alt="" className="aspect-video w-24 rounded-md object-cover" />
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-medium text-ink">{session.media.title}</span>
                      <span className="mt-1 flex items-center gap-2 text-[11.5px] text-ink-3">
                        <LangBadge code={session.config.originalLang} />
                        <ArrowRight className="size-3" />
                        <LangBadge code={session.config.targetLang} />
                        <span>· Started just now</span>
                      </span>
                    </span>
                    <Badge tone="live" dot>{session.status === "paused" ? "Paused" : "Processing"}</Badge>
                  </button>
                </li>
              )}
              {recent.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => app.navigate("history")} className="grid w-full grid-cols-[96px_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-hover">
                    <img src={r.thumbnail} alt="" className="aspect-video w-24 rounded-md object-cover" />
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-medium text-ink">{r.title}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] text-ink-3">
                        <LangBadge code={r.sourceLang} />
                        <ArrowRight className="size-3" />
                        <LangBadge code={r.targetLang} />
                        <span>· {r.origin}</span>
                        <span>· {fmtRelative(r.startedAt)}</span>
                      </span>
                    </span>
                    <span className="flex flex-col items-end gap-1">
                      <Badge tone={STATUS_BADGE[r.status].tone}>{STATUS_BADGE[r.status].label}</Badge>
                      <span className="mono text-[10.5px] text-ink-3">{fmtDuration(r.activeSeconds)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel
            title="System status"
            icon={Cpu}
            action={
              <Badge tone={backend.status === "connected" ? "ok" : backend.status === "connecting" ? "gold" : "warn"} dot>
                {backend.status === "connected" ? "Server online" : backend.status === "connecting" ? "Connecting" : backend.status === "signed-out" ? "Not signed in" : "Server offline"}
              </Badge>
            }
          >
            <div className="space-y-3.5 p-2" data-testid="system-status">
              <p className="text-[11px] text-ink-3">
                {stats.source === "server" ? `Family Cloud Server${stats.host ? ` · ${stats.host}` : ""}` : stats.source === "desktop" ? "This computer (server not connected)" : "No metrics available: the server isn't connected."}
              </p>
              <Metric label="CPU" value={pct(stats.cpu)} percent={stats.cpu} icon={Cpu} />
              <Metric label={stats.gpuName ? `GPU · ${stats.gpuName}` : "GPU"} value={pct(stats.gpu)} percent={stats.gpu} icon={Activity} note={stats.gpu === null ? (stats.gpuAvailable ? stats.gpuNote ?? "Not reported by the driver" : "No GPU metrics on this machine") : undefined} />
              <Metric label="Memory" value={gb(stats.memUsedGb, stats.memTotalGb)} percent={stats.memory} icon={MemoryStick} />
              <Metric label="GPU memory" value={gb(stats.gpuMemUsedGb, stats.gpuMemTotalGb)} percent={vramPct} icon={HardDrive} />
              {stats.gpuHistory.length > 1 && (
                <div className="rounded-lg bg-well/70 p-3">
                  <div className="mb-1.5 flex items-center justify-between text-[11px] text-ink-3">
                    <span>GPU load · last 2 min</span>
                    <span className="mono text-ink-2">{pct(stats.gpu)}</span>
                  </div>
                  <Sparkline values={stats.gpuHistory} className="h-12 w-full" />
                </div>
              )}
              <div className="grid grid-cols-3 gap-2 pt-1">
                <Mini icon={Users} label="Translation sessions" value={stats.sessions === null ? (sessionActive ? "1 (this device)" : "—") : String(stats.sessions)} />
                <Mini icon={ListOrdered} label="Browser sessions" value={stats.browserSessions === null ? "—" : String(stats.browserSessions)} />
                <Mini icon={Timer} label="Speech engine" value={stats.speechEngineInstalled ? "Ready" : stats.speechEngineInstalled === false ? "Not installed" : "—"} />
              </div>
            </div>
          </Panel>
        </div>

        {/* Exports + models */}
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(340px,1fr)]">
          <Panel
            title="Recent subtitle exports"
            icon={ArrowRight}
            action={
              <button type="button" onClick={() => app.navigate("history")} className="text-[12px] font-medium text-accent hover:underline">
                All translations
              </button>
            }
          >
            {app.exportsLog.length === 0 ? (
              <p className="px-3 py-8 text-center text-[12.5px] text-ink-3">Exports you create from the editor or history appear here.</p>
            ) : (
              <ul className="divide-y divide-stroke/60">
                {app.exportsLog.slice(0, 5).map((e) => (
                  <li key={e.id} className="flex items-center gap-3 px-2 py-2.5">
                    <span className="mono flex h-7 w-12 shrink-0 items-center justify-center rounded-md bg-raised text-[11px] font-bold uppercase text-ink-2 ring-1 ring-inset ring-stroke">
                      {e.format}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-medium text-ink">{e.title}</span>
                      <span className="block text-[11.5px] text-ink-3">
                        {FORMAT_INFO[e.format].label} · {e.lang.toUpperCase()} · {e.sizeKb} KB
                      </span>
                    </span>
                    <span className="text-[11.5px] text-ink-3">{fmtRelative(e.at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel
            title="Translation models"
            icon={Languages}
            action={
              <button type="button" onClick={() => app.navigate("languages")} className="text-[12px] font-medium text-accent hover:underline">
                Manage
              </button>
            }
          >
            <ul className="space-y-0.5">
              {LANGUAGES.filter((l) => app.installedModels.includes(l.code))
                .slice(0, 6)
                .map((l) => (
                  <li key={l.code} className="flex items-center gap-3 rounded-lg px-2 py-2">
                    <LangBadge code={l.code} />
                    <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink">{l.name}</span>
                    <span className="flex gap-0.5" aria-label={`Quality ${l.quality} of 5`}>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <span key={n} className={cn("h-2.5 w-1 rounded-sm", n <= l.quality ? "bg-accent" : "bg-ink/12")} />
                      ))}
                    </span>
                    <span className="mono w-14 text-right text-[11px] text-ink-3">{l.modelSize}</span>
                  </li>
                ))}
            </ul>
            <p className="px-2 pb-2 pt-1 text-[11px] text-ink-3">Quality is a simulated estimate for Stage 1.</p>
          </Panel>
        </div>
        <p className="pb-2 text-center text-[11px] text-ink-3">
          <Globe className="mr-1 inline size-3" /> {auth.user ? `Signed in as ${auth.user.email}` : "Not signed in to the Family Cloud"}
        </p>
      </div>
    </div>
  );
}

function Metric({ label, value, percent, icon: Icon, note }: { label: string; value: string; percent: number | null; icon: LucideIcon; note?: string }) {
  const p = percent ?? 0;
  const tone = p > 85 ? "live" : p > 70 ? "warn" : "accent";
  return (
    <div className="space-y-1.5" title={percent === null ? note ?? "Not available" : undefined}>
      <div className="flex items-center justify-between text-[12px]">
        <span className="flex items-center gap-1.5 text-ink-2">
          <Icon className="size-3.5 text-ink-3" strokeWidth={2} />
          {label}
        </span>
        <span className="mono text-ink">{value}</span>
      </div>
      {percent === null ? <p className="text-[10.5px] text-ink-3">{note ?? "Not available"}</p> : <ProgressBar value={p} tone={tone} />}
    </div>
  );
}

function Mini({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <div className="rounded-lg bg-well/70 px-2.5 py-2">
      <p className="flex items-center gap-1 text-[10.5px] text-ink-3">
        <Icon className="size-3" strokeWidth={2} />
        {label}
      </p>
      <p className="mono mt-0.5 text-[15px] font-semibold text-ink">{value}</p>
    </div>
  );
}

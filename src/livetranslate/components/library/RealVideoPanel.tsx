import { useEffect, useState } from "react";
import { AlertTriangle, Captions, Clock, Cloud, FileVideo, FolderOpen, HardDrive, History, Play, RefreshCw, Trash2, Upload } from "lucide-react";
import type { LocalVideo } from "../../platform/desktop-api";
import type { ApiServerVideo } from "../../platform/api";
import { desktop, isDesktop } from "../../platform/desktop";
import { useApp } from "../../state/AppContext";
import { useAuth } from "../../state/AuthContext";
import { useBackend } from "../../state/BackendContext";
import { useSession } from "../../state/SessionContext";
import { useOpenInTranslator } from "../../state/useOpenInTranslator";
import {
  forgetRecent,
  loadServerVideos,
  localToMedia,
  openRecent,
  openVideoFiles,
  probeVideo,
  refreshRecent,
  selectVideoFolder,
  serverToMedia,
  serverVideoLink,
  useVideoLibrary,
} from "../../state/videoLibrary";
import { fmtBytes, fmtClock, fmtRelative } from "../../lib/format";
import { cn } from "../../utils/cn";
import { Badge, Button } from "../ui/primitives";

type Section = "computer" | "server";

/**
 * Real video sources: Open Video / Select Folder / Recently Opened (desktop) and Browse Server
 * Videos (anyone signed in). `compact` is the Live Translator side panel; otherwise the
 * Video Library page.
 */
export function RealVideoPanel({ compact = false }: { compact?: boolean }) {
  const app = useApp();
  const auth = useAuth();
  const backend = useBackend();
  const session = useSession();
  const lib = useVideoLibrary();
  const openInTranslator = useOpenInTranslator();
  const [section, setSection] = useState<Section>(isDesktop ? "computer" : "server");
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    void refreshRecent();
  }, []);
  useEffect(() => {
    if (section === "server" && auth.user && lib.serverStatus === "idle") void loadServerVideos(backend.request);
  }, [section, auth.user, lib.serverStatus, backend.request]);
  // Read duration + thumbnail from each listed file.
  useEffect(() => {
    lib.local.slice(0, 40).forEach((v) => v.likelyPlayable && probeVideo(`file:${v.id}`, v.url));
  }, [lib.local]);

  const register = (body: Record<string, unknown>) => {
    if (auth.user) void backend.request("/api/videos/register", { method: "POST", body }).catch(() => {});
  };

  const openLocal = async (v: LocalVideo, play: boolean) => {
    const media = localToMedia(v, lib.probes[`file:${v.id}`]);
    const ok = await openInTranslator(media, { type: "local", origin: "This computer" }, { play });
    if (!ok) return;
    void desktop?.media.markOpened(v.token).then(refreshRecent);
    register({
      source: "local",
      file_name: v.name,
      storage_ref: `desktop-file:${v.id}`,
      size_bytes: v.sizeBytes,
      duration_sec: media.durationSec || null,
      mime_type: v.mime,
    });
  };

  const openServer = async (v: ApiServerVideo, play: boolean) => {
    setBusy(v.file_id);
    try {
      const token = await auth.getToken();
      if (!token) throw new Error("Sign in first.");
      const url = await serverVideoLink(v.file_id, token);
      const media = serverToMedia(v, url, lib.probes[`server:${v.file_id}`]);
      const ok = await openInTranslator(media, { type: "local", origin: "Family Cloud" }, { play });
      if (!ok) return;
      register({ source: "server", file_name: v.name, storage_ref: `family-file:${v.file_id}`, server_file_id: v.file_id, size_bytes: v.size_bytes, mime_type: null });
    } catch (err) {
      app.toast(err instanceof Error ? err.message : "Couldn't open the video", "warning");
    } finally {
      setBusy(null);
    }
  };

  const run = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label);
    try {
      await fn();
    } catch (err) {
      app.toast(err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") : "Something went wrong", "warning");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={cn("flex min-h-0 flex-col", compact ? "flex-1" : "")} data-testid="real-videos">
      <div className={cn("flex flex-wrap items-center gap-2", compact ? "px-3 pt-3" : "")}>
        {isDesktop && (
          <>
            <Button
              size="sm"
              variant="primary"
              icon={FileVideo}
              loading={busy === "open"}
              onClick={() =>
                void run("open", async () => {
                  const picked = await openVideoFiles();
                  setSection("computer");
                  if (picked.length === 1) await openLocal(picked[0], false);
                })
              }
            >
              Open Video
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon={FolderOpen}
              loading={busy === "folder"}
              onClick={() =>
                void run("folder", async () => {
                  const n = await selectVideoFolder();
                  setSection("computer");
                  if (n !== null) app.toast(n ? `Found ${n} video${n === 1 ? "" : "s"}` : "No videos in that folder", n ? "success" : "info");
                })
              }
            >
              Select Folder
            </Button>
          </>
        )}
        <Button
          size="sm"
          variant={isDesktop ? "ghost" : "primary"}
          icon={Cloud}
          onClick={() => {
            setSection("server");
            if (auth.user) void loadServerVideos(backend.request);
          }}
        >
          Browse Server Videos
        </Button>
      </div>

      {isDesktop && (
        <div className={cn("mt-3 flex gap-1 border-b border-stroke", compact ? "px-3" : "")} role="tablist">
          {(
            [
              ["computer", "This computer", HardDrive],
              ["server", "Family Cloud", Cloud],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={section === id}
              onClick={() => setSection(id)}
              className={cn(
                "-mb-px flex items-center gap-1.5 border-b-2 px-2.5 pb-1.5 text-[12px] font-medium",
                section === id ? "border-accent text-ink" : "border-transparent text-ink-3 hover:text-ink-2",
              )}
            >
              <Icon className="size-3.5" /> {label}
            </button>
          ))}
        </div>
      )}

      <div className={cn("min-h-0 space-y-1 overflow-y-auto", compact ? "flex-1 p-2" : "mt-3")}>
        {section === "computer" ? (
          <>
            {lib.folder && <p className="mono truncate px-1.5 pb-1 text-[10.5px] text-ink-3" title={lib.folder}>{lib.folder}</p>}
            {lib.local.map((v) => {
              const probe = lib.probes[`file:${v.id}`];
              const loaded = session.media?.id === `file:${v.id}`;
              return (
                <VideoRow
                  key={v.id}
                  compact={compact}
                  name={v.name}
                  thumbnail={probe?.thumbnail ?? null}
                  duration={probe?.durationSec ?? null}
                  size={v.sizeBytes}
                  location={v.folder}
                  subtitles={v.subtitles.length}
                  lastOpened={v.lastOpenedAt}
                  warning={!v.likelyPlayable ? "This format usually can't be played" : probe && !probe.playable ? probe.error : null}
                  loaded={loaded}
                  onPlay={() => void openLocal(v, true)}
                  onLoad={() => void openLocal(v, false)}
                />
              );
            })}
            {lib.recent.length > 0 && (
              <>
                <h3 className="flex items-center gap-1.5 px-1.5 pt-3 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-3">
                  <History className="size-3" /> Recently opened
                </h3>
                {lib.recent.map((r) => (
                  <div key={r.id} className="group flex items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-hover">
                    <button
                      type="button"
                      disabled={!r.exists}
                      onClick={() =>
                        void run(`recent-${r.id}`, async () => {
                          const v = await openRecent(r.id);
                          await openLocal(v, false);
                        })
                      }
                      className="min-w-0 flex-1 text-left disabled:cursor-not-allowed"
                    >
                      <span className={cn("block truncate text-[12px]", r.exists ? "text-ink" : "text-ink-3 line-through")}>{r.name}</span>
                      <span className="block truncate text-[10.5px] text-ink-3">
                        {r.exists ? `${fmtBytes(r.sizeBytes)} · ${fmtRelative(r.lastOpenedAt)}` : "Missing: moved or deleted"}
                      </span>
                    </button>
                    <button type="button" aria-label={`Forget ${r.name}`} onClick={() => void forgetRecent(r.id)} className="rounded p-1 text-ink-3 opacity-0 hover:text-danger group-hover:opacity-100">
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                ))}
              </>
            )}
            {lib.local.length === 0 && lib.recent.length === 0 && (
              <p className="px-3 py-6 text-center text-[12px] leading-relaxed text-ink-3">
                Open a video file or select a folder on this computer. Files stay where they are. Nothing is uploaded.
              </p>
            )}
          </>
        ) : !auth.user ? (
          <p className="px-3 py-6 text-center text-[12px] text-ink-3">Sign in to the Family Cloud to see videos stored on the server.</p>
        ) : lib.serverStatus === "loading" ? (
          <div className="space-y-2 p-2">
            <div className="skeleton h-12 w-full" />
            <div className="skeleton h-12 w-full" />
          </div>
        ) : lib.serverStatus === "error" ? (
          <div className="px-3 py-6 text-center">
            <AlertTriangle className="mx-auto size-5 text-warn" />
            <p className="mt-2 text-[12px] text-ink-2">{lib.serverError}</p>
            <Button size="xs" variant="secondary" icon={RefreshCw} className="mt-2" onClick={() => void loadServerVideos(backend.request)}>
              Retry
            </Button>
          </div>
        ) : lib.server.length === 0 ? (
          <p className="px-3 py-6 text-center text-[12px] text-ink-3">No videos you can open on the Family Cloud yet.</p>
        ) : (
          lib.server.map((v) => (
            <VideoRow
              key={v.file_id}
              compact={compact}
              name={v.name}
              thumbnail={lib.probes[`server:${v.file_id}`]?.thumbnail ?? null}
              duration={lib.probes[`server:${v.file_id}`]?.durationSec ?? null}
              size={v.size_bytes}
              location={[v.owner_name, v.folder].filter(Boolean).join(" · ") || "Family Cloud"}
              subtitles={0}
              lastOpened={v.last_opened_at}
              warning={null}
              busy={busy === v.file_id}
              loaded={session.media?.id === `server:${v.file_id}`}
              onPlay={() => void openServer(v, true)}
              onLoad={() => void openServer(v, false)}
            />
          ))
        )}
      </div>
    </div>
  );
}

function VideoRow(p: {
  compact: boolean;
  name: string;
  thumbnail: string | null;
  duration: number | null;
  size: number;
  location: string;
  subtitles: number;
  lastOpened: string | null;
  warning: string | null;
  loaded: boolean;
  busy?: boolean;
  onPlay: () => void;
  onLoad: () => void;
}) {
  return (
    <div className={cn("grid grid-cols-[84px_minmax(0,1fr)] gap-2.5 rounded-lg p-1.5", p.loaded ? "bg-accent/10 ring-1 ring-inset ring-accent/40" : "hover:bg-hover")} data-testid="video-row">
      <button type="button" onClick={p.onPlay} className="relative block overflow-hidden rounded-md bg-black" aria-label={`Play ${p.name}`}>
        {p.thumbnail ? <img src={p.thumbnail} alt="" className="aspect-video w-full object-cover" /> : <span className="flex aspect-video items-center justify-center text-white/40"><FileVideo className="size-5" /></span>}
        {p.duration !== null && <span className="mono absolute bottom-1 right-1 rounded bg-black/70 px-1 text-[9.5px] text-white">{fmtClock(p.duration)}</span>}
      </button>
      <div className="min-w-0 py-0.5">
        <p className="truncate text-[12px] font-medium text-ink" title={p.name}>{p.name}</p>
        <p className="truncate text-[10.5px] text-ink-3" title={p.location}>
          {fmtBytes(p.size)} · {p.location}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-1">
          {p.subtitles > 0 && <Badge tone="neutral" icon={Captions}>{p.subtitles} subtitle file{p.subtitles === 1 ? "" : "s"}</Badge>}
          {p.lastOpened && !p.compact && <Badge tone="neutral" icon={Clock}>{fmtRelative(p.lastOpened)}</Badge>}
          {p.warning && <Badge tone="warn" icon={AlertTriangle}>{p.warning}</Badge>}
        </div>
        <div className="mt-1.5 flex gap-1.5">
          <Button size="xs" variant="primary" icon={Play} loading={p.busy} onClick={p.onPlay}>
            Play
          </Button>
          <Button size="xs" variant="secondary" icon={p.loaded ? Captions : Upload} onClick={p.onLoad}>
            {p.loaded ? "Loaded" : "Load"}
          </Button>
        </div>
      </div>
    </div>
  );
}


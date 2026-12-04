import { ApiError, wsUrl, type ApiSessionStatus, type ApiSourceType, type ApiTranslationSession } from "../platform/api";
import { CaptureError, SilenceWatch, type AudioSource, type CaptureKind } from "../audio/sources";

/**
 * One real translation session: a server-side session record, its WebSocket, and the audio
 * source feeding it. Independent of React so it can be tested and reused (Stage 3 plugs the
 * speech engine in on the server; this side already streams the audio it needs).
 *
 * Lifecycle: create → connect WS → start capture → active ⇄ paused → end (or fail).
 * Stopping always stops the capture first, so no audio is captured after a session ends.
 */

export interface CaptureState {
  active: boolean;
  kind: CaptureKind | null;
  label: string | null;
  level: number;
  framesSent: number;
  error: string | null;
}

export interface ServerState {
  sessionId: string | null;
  status: ApiSessionStatus | null;
  ws: "idle" | "connecting" | "open" | "reconnecting" | "closed" | "error";
  receivedSeconds: number;
  speechEngine: "unknown" | "not_installed" | "ready";
  message: string | null;
}

export const IDLE_CAPTURE: CaptureState = { active: false, kind: null, label: null, level: 0, framesSent: 0, error: null };
export const IDLE_SERVER: ServerState = { sessionId: null, status: null, ws: "idle", receivedSeconds: 0, speechEngine: "unknown", message: null };

type Request = <T>(path: string, opts?: { method?: string; body?: unknown }) => Promise<T>;

export interface RealSessionOptions {
  request: Request;
  getToken: () => Promise<string | null>;
  source: AudioSource;
  sourceType: ApiSourceType;
  sourceId: string;
  sourceTitle: string;
  originalLang: string;
  targetLang: string;
  subtitleMode: string;
  /** Is the media playing (for silence detection)? */
  isPlaying: () => boolean;
  onCapture: (c: CaptureState) => void;
  onServer: (s: ServerState) => void;
  onWarning: (msg: string) => void;
  /** The session ended on its own (source ended, server ended it). */
  onEnded: (reason: string) => void;
}

const MAX_RECONNECTS = 5;

export class RealSession {
  private ws: WebSocket | null = null;
  private capture: CaptureState = { ...IDLE_CAPTURE };
  private server: ServerState = { ...IDLE_SERVER };
  private reconnects = 0;
  private closing = false;
  private silence: SilenceWatch;
  private offState: (() => void) | null = null;
  private lastLevelPush = 0;

  constructor(private o: RealSessionOptions) {
    this.silence = new SilenceWatch(12_000, () =>
      o.onWarning(
        "No sound is coming from this source. The video may be muted, or it may be a protected (DRM) stream, which can't be captured.",
      ),
    );
  }

  get sessionId() {
    return this.server.sessionId;
  }

  private setCapture(p: Partial<CaptureState>) {
    this.capture = { ...this.capture, ...p };
    this.o.onCapture(this.capture);
  }

  private setServer(p: Partial<ServerState>) {
    this.server = { ...this.server, ...p };
    this.o.onServer(this.server);
  }

  /** Runs the whole start sequence. `onStage` reports 1 = server session, 2 = connected, 3 = capturing. */
  async start(onStage: (stage: number) => void): Promise<void> {
    const avail = await this.o.source.available();
    if (!avail.ok) throw new CaptureError(avail.reason, "unsupported");

    const created = await this.o.request<ApiTranslationSession>("/api/translations/sessions", {
      method: "POST",
      body: {
        source_type: this.o.sourceType,
        source_id: this.o.sourceId.slice(0, 500),
        source_title: this.o.sourceTitle.slice(0, 300),
        original_lang: this.o.originalLang,
        target_lang: this.o.targetLang,
        subtitle_mode: this.o.subtitleMode,
      },
    });
    this.setServer({ sessionId: created.id, status: created.status, message: null });
    onStage(1);

    try {
      await this.connect();
      onStage(2);
      await this.patch("starting");
      this.offState = this.o.source.onState((state, error) => {
        this.sendJson({ type: "source_status", state, message: error });
        if (state === "stopped" && !this.closing) {
          this.setCapture({ active: false, error });
          this.o.onEnded(error ?? "The audio source stopped.");
        }
      });
      await this.o.source.start((f) => {
        this.silence.feed(f.rms, this.o.isPlaying());
        if (this.ws?.readyState === WebSocket.OPEN && this.o.source.state === "running") {
          this.ws.send(f.pcm.buffer);
          this.capture.framesSent += 1;
        }
        const now = performance.now();
        if (now - this.lastLevelPush > 250) {
          this.lastLevelPush = now;
          this.setCapture({ level: f.rms });
        }
      });
      this.setCapture({ active: true, kind: this.o.source.kind, label: this.o.source.label, error: null, framesSent: 0 });
      this.sendJson({
        type: "audio_format",
        format: this.o.source.format,
        sample_rate: this.o.source.sampleRate,
        channels: this.o.source.channels,
        frame_ms: this.o.source.frameMs,
        source_kind: this.o.source.kind,
      });
      await this.patch("active");
      onStage(3);
    } catch (err) {
      await this.fail(err instanceof Error ? err.message : String(err));
      throw err;
    }
  }

  private async patch(status: ApiSessionStatus) {
    if (!this.server.sessionId) return;
    const s = await this.o.request<ApiTranslationSession>(`/api/translations/sessions/${this.server.sessionId}`, { method: "PATCH", body: { status } });
    this.setServer({ status: s.status });
  }

  private sendJson(msg: unknown) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  private async connect(): Promise<void> {
    const id = this.server.sessionId!;
    const url = await wsUrl(`/ws/translations/${id}`);
    const token = await this.o.getToken();
    if (!token) throw new ApiError(401, "Sign in to the Family Cloud first.");
    this.setServer({ ws: this.reconnects ? "reconnecting" : "connecting" });
    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(url);
      ws.binaryType = "arraybuffer";
      let ready = false;
      const timer = setTimeout(() => {
        if (!ready) {
          ws.close();
          reject(new Error("The server didn't answer the session connection in time."));
        }
      }, 10_000);
      ws.onopen = () => ws.send(JSON.stringify({ type: "auth", token })); // token never goes in the URL
      ws.onmessage = (ev) => {
        if (typeof ev.data !== "string") return;
        let msg: { type: string; [k: string]: unknown };
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }
        if (msg.type === "ready") {
          ready = true;
          clearTimeout(timer);
          this.ws = ws;
          this.reconnects = 0;
          this.setServer({ ws: "open", message: null });
          resolve();
        } else if (msg.type === "session") {
          const s = msg.session as ApiTranslationSession;
          this.setServer({ status: s.status });
          if ((s.status === "ended" || s.status === "failed") && !this.closing) {
            this.o.onEnded(s.status === "failed" ? "The server ended the session because of an error." : "The session was ended from another device.");
          }
        } else if (msg.type === "processing") {
          this.setServer({
            receivedSeconds: Number(msg.received_seconds) || 0,
            speechEngine: msg.speech_engine === "ready" ? "ready" : "not_installed",
          });
        } else if (msg.type === "error") {
          this.setServer({ message: String(msg.message ?? "Server error") });
        }
      };
      ws.onclose = (ev) => {
        clearTimeout(timer);
        if (!ready) {
          reject(new Error(ev.code === 4401 ? "The server didn't accept your sign-in." : ev.code === 4404 ? "This translation session no longer exists." : "Couldn't open the live connection to the server."));
          return;
        }
        if (this.ws === ws) this.ws = null;
        if (!this.closing) void this.reconnect(ev.code);
      };
      ws.onerror = () => {
        /* onclose follows */
      };
    });
  }

  private async reconnect(code: number) {
    if (code === 4404 || code === 4403) {
      this.setServer({ ws: "error", message: "The server closed this session." });
      this.o.onEnded("The server closed this session.");
      return;
    }
    while (!this.closing && this.reconnects < MAX_RECONNECTS) {
      this.reconnects += 1;
      this.setServer({ ws: "reconnecting", message: "Connection to the server was lost. Reconnecting…" });
      await new Promise((r) => setTimeout(r, 1000 * 2 ** (this.reconnects - 1)));
      if (this.closing) return;
      try {
        await this.connect();
        this.o.onWarning("Reconnected to the Live Translate server.");
        return;
      } catch {
        /* try again */
      }
    }
    if (!this.closing) {
      this.setServer({ ws: "error", message: "The connection to the server was lost." });
      this.o.onEnded("The connection to the Live Translate server was lost.");
    }
  }

  async pause() {
    this.o.source.pause();
    await this.patch("paused").catch(() => {});
  }

  async resume() {
    this.o.source.resume();
    await this.patch("active").catch(() => {});
  }

  /** Stops capture first, then ends the server session and closes the connection. */
  async end(status: "ended" | "failed" = "ended") {
    if (this.closing) return;
    this.closing = true;
    this.offState?.();
    this.o.source.stop();
    this.setCapture({ ...IDLE_CAPTURE });
    try {
      await this.patch(status);
    } catch {
      /* server unreachable: it marks orphaned sessions ended when the socket drops */
    }
    this.ws?.close(1000, "session ended");
    this.ws = null;
    this.setServer({ ws: "closed" });
  }

  private async fail(message: string) {
    await this.end("failed");
    this.setCapture({ ...IDLE_CAPTURE, error: message });
  }
}

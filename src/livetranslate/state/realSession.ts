import { ApiError, wsUrl, type ApiSessionStatus, type ApiSourceType, type ApiTranslationSession } from "../platform/api";
import { CaptureError, SilenceWatch, type AudioSource, type CaptureKind } from "../audio/sources";

/**
 * One real translation session: a server-side session record, its WebSocket, and the audio
 * source feeding it. Independent of React so it can be tested and reused. The server runs speech
 * recognition + translation and sends back live words ("partial") and finished phrases ("segment").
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
  speechEngine: "unknown" | "not_installed" | "ready" | "error";
  engineDevice: string | null;
  segments: number;
  latencyMs: number | null;
  message: string | null;
}

/** A finished phrase from the server. Times are seconds of this session's audio ("stream time"). */
export interface LiveSegment {
  id: string;
  start: number;
  end: number;
  original: string;
  translation: string;
  sourceLang: string;
  detectedLang: string | null;
  targetLang: string;
}

export const IDLE_CAPTURE: CaptureState = { active: false, kind: null, label: null, level: 0, framesSent: 0, error: null };
export const IDLE_SERVER: ServerState = {
  sessionId: null,
  status: null,
  ws: "idle",
  receivedSeconds: 0,
  speechEngine: "unknown",
  engineDevice: null,
  segments: 0,
  latencyMs: null,
  message: null,
};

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
  /** The video's own clock when frames are captured (local/server files); null for live sources. */
  mediaTime?: () => number | null;
  /** Let the server detect the spoken language. */
  autoDetect: boolean;
  onPartial: (text: string, translation: string) => void;
  onSegment: (seg: LiveSegment) => void;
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
  /** mediaTime at each sent 100 ms frame: maps stream time back to the video's time. */
  private frameTimes: number[] = [];
  private streamSent = 0;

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
          this.frameTimes.push(this.o.mediaTime?.() ?? this.streamSent);
          this.streamSent += f.pcm.length / 16000;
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
        auto_detect: this.o.autoDetect,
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
          this.setServer({
            ws: "open",
            message: msg.speech_engine === "error" ? String(msg.engine_message ?? "The speech engine couldn't start.") : null,
            speechEngine: msg.speech_engine === "ready" ? "ready" : msg.speech_engine === "error" ? "error" : "not_installed",
            engineDevice: msg.engine_device ? String(msg.engine_device) : null,
          });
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
            speechEngine: msg.speech_engine === "ready" ? "ready" : msg.speech_engine === "error" ? "error" : "not_installed",
            segments: Number(msg.segments) || 0,
            latencyMs: typeof msg.latency_ms === "number" ? msg.latency_ms : null,
          });
        } else if (msg.type === "partial") {
          this.o.onPartial(String(msg.text ?? ""), String(msg.translation ?? ""));
        } else if (msg.type === "segment") {
          this.o.onSegment({
            id: String(msg.id),
            start: this.toMediaTime(Number(msg.start)),
            end: this.toMediaTime(Number(msg.end)),
            original: String(msg.original ?? ""),
            translation: String(msg.translation ?? ""),
            sourceLang: String(msg.source_lang ?? ""),
            detectedLang: msg.detected_lang ? String(msg.detected_lang) : null,
            targetLang: String(msg.target_lang ?? ""),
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

  /** Tells the server whether to detect the spoken language. */
  setAutoDetect(on: boolean) {
    this.sendJson({ type: "options", auto_detect: on });
  }

  /** Stream time (seconds of audio sent) → the video's time when that audio was captured. */
  private toMediaTime(streamSec: number): number {
    if (!Number.isFinite(streamSec)) return 0;
    const i = Math.min(this.frameTimes.length - 1, Math.max(0, Math.floor(streamSec * 10)));
    if (i < 0) return streamSec;
    const base = this.frameTimes[i];
    return Math.round((base + (streamSec * 10 - i) / 10) * 100) / 100;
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

import { desktop } from "../platform/desktop";

/**
 * Audio source adapters. Each one produces the same output: mono 16-bit PCM at 16 kHz in
 * 100 ms frames, the input format Stage 3's speech recognition (faster-whisper + Silero VAD)
 * expects. Nothing is recorded to disk; frames go straight to the caller.
 *
 *  - MediaElementAudioSource: a playing <video> (local file or server video). Reads the decoded
 *    audio of the file itself, not the speakers.
 *  - BrowserTabAudioSource (desktop): exactly one browser tab, authorised by the user, captured
 *    through Electron's display-media handler. Never the whole computer.
 *  - DisplayAudioSource (remote web): the user's own browser shares a tab with its audio via the
 *    standard screen-share picker.
 *  - MicrophoneAudioSource: only when the user explicitly picks the microphone.
 */

export type CaptureKind = "media-element" | "tab" | "display" | "microphone";
export type SourceState = "idle" | "starting" | "running" | "paused" | "stopped" | "error";

export interface AudioFrame {
  pcm: Int16Array;
  /** 0..1 */
  rms: number;
  /** ms since the source started */
  t: number;
}

export interface AudioSourceInfo {
  id: string;
  kind: CaptureKind;
  label: string;
  format: "pcm_s16le";
  sampleRate: 16000;
  channels: 1;
  frameMs: 100;
}

export interface AudioSource extends AudioSourceInfo {
  readonly state: SourceState;
  readonly error: string | null;
  /** Can this source be captured here at all? (Checked before asking the user.) */
  available(): Promise<{ ok: true } | { ok: false; reason: string }>;
  start(onFrame: (f: AudioFrame) => void): Promise<void>;
  pause(): void;
  resume(): void;
  stop(): void;
  onState(cb: (state: SourceState, error: string | null) => void): () => void;
}

export class CaptureError extends Error {
  constructor(
    message: string,
    public code: "unsupported" | "denied" | "protected" | "no-audio" | "failed",
  ) {
    super(message);
  }
}

const WORKLET_URL = new URL("./pcm-worklet.js", import.meta.url).href;
let seq = 0;

abstract class BaseSource implements AudioSource {
  readonly format = "pcm_s16le" as const;
  readonly sampleRate = 16000 as const;
  readonly channels = 1 as const;
  readonly frameMs = 100 as const;
  readonly id: string;
  state: SourceState = "idle";
  error: string | null = null;
  private listeners = new Set<(s: SourceState, e: string | null) => void>();
  protected ctx: AudioContext | null = null;
  protected node: AudioWorkletNode | null = null;
  protected stream: MediaStream | null = null;
  private startedAt = 0;

  abstract readonly kind: CaptureKind;
  abstract readonly label: string;
  protected abstract acquire(): Promise<MediaStream>;

  constructor() {
    this.id = `src-${Date.now().toString(36)}-${(seq += 1)}`;
  }

  async available(): Promise<{ ok: true } | { ok: false; reason: string }> {
    if (typeof AudioWorkletNode === "undefined") return { ok: false, reason: "This browser can't process audio (AudioWorklet is missing)." };
    return { ok: true };
  }

  protected set(state: SourceState, error: string | null = null) {
    this.state = state;
    this.error = error;
    this.listeners.forEach((l) => l(state, error));
  }

  onState(cb: (s: SourceState, e: string | null) => void) {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  async start(onFrame: (f: AudioFrame) => void) {
    if (this.state === "running" || this.state === "starting") return;
    this.set("starting");
    try {
      const avail = await this.available();
      if (!avail.ok) throw new CaptureError(avail.reason, "unsupported");
      this.stream = await this.acquire();
      const tracks = this.stream.getAudioTracks();
      if (!tracks.length) throw new CaptureError("The source has no audio track to capture.", "no-audio");
      // Video tracks (tab/display capture) are never used: stop them right away.
      this.stream.getVideoTracks().forEach((t) => t.stop());
      tracks.forEach((t) =>
        t.addEventListener("ended", () => {
          if (this.state === "running" || this.state === "paused") {
            this.teardown();
            this.set("stopped", "The audio source ended (the tab was closed, navigated away or sharing was stopped).");
          }
        }),
      );
      this.ctx = new AudioContext();
      await this.ctx.audioWorklet.addModule(WORKLET_URL);
      const src = this.ctx.createMediaStreamSource(new MediaStream(tracks));
      this.node = new AudioWorkletNode(this.ctx, "lt-pcm-downsampler", { processorOptions: { targetRate: 16000 } });
      this.startedAt = performance.now();
      this.node.port.onmessage = (e: MessageEvent<{ type: string; pcm: ArrayBuffer; rms: number }>) => {
        if (e.data.type === "frame") onFrame({ pcm: new Int16Array(e.data.pcm), rms: e.data.rms, t: performance.now() - this.startedAt });
      };
      // Process without playing anything: the worklet output goes to a muted gain node.
      const mute = this.ctx.createGain();
      mute.gain.value = 0;
      src.connect(this.node).connect(mute).connect(this.ctx.destination);
      if (this.ctx.state === "suspended") await this.ctx.resume();
      this.set("running");
    } catch (err) {
      this.teardown();
      const message = err instanceof Error ? err.message : String(err);
      this.set("error", explain(err, message));
      throw err instanceof CaptureError ? err : new CaptureError(explain(err, message), classify(err));
    }
  }

  pause() {
    if (this.state !== "running") return;
    this.node?.port.postMessage({ type: "pause", paused: true });
    this.set("paused");
  }

  resume() {
    if (this.state !== "paused") return;
    this.node?.port.postMessage({ type: "pause", paused: false });
    this.set("running");
  }

  stop() {
    if (this.state === "stopped" || this.state === "idle") return;
    this.teardown();
    this.set("stopped");
  }

  protected teardown() {
    this.node?.port.close();
    this.node?.disconnect();
    this.node = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}

function classify(err: unknown): CaptureError["code"] {
  const name = (err as { name?: string })?.name;
  if (name === "NotAllowedError" || name === "SecurityError") return "denied";
  if (name === "NotSupportedError" || name === "TypeError") return "unsupported";
  return "failed";
}

function explain(err: unknown, fallback: string): string {
  const name = (err as { name?: string })?.name;
  if (err instanceof CaptureError) return err.message;
  if (name === "NotAllowedError") return "Audio capture was not allowed.";
  if (name === "NotSupportedError") return "This kind of audio capture isn't supported here.";
  if (name === "NotFoundError") return "No audio source was found.";
  return fallback;
}

/** A <video> or <audio> element that is playing a local or server file. */
export class MediaElementAudioSource extends BaseSource {
  readonly kind = "media-element" as const;
  constructor(
    private el: HTMLMediaElement,
    readonly label: string,
  ) {
    super();
  }

  async available() {
    const base = await super.available();
    if (!base.ok) return base;
    if (typeof (this.el as HTMLMediaElement & { captureStream?: unknown }).captureStream !== "function") {
      return { ok: false as const, reason: "This browser can't read audio from a playing video." };
    }
    if (this.el.dataset.ltCorsBlocked === "1") {
      return {
        ok: false as const,
        reason: "This server video plays, but its audio can't be read because the file server doesn't allow this app's origin (CORS). Add the origin to the agent's ALLOWED_ORIGINS.",
      };
    }
    return { ok: true as const };
  }

  protected async acquire() {
    const el = this.el as HTMLMediaElement & { captureStream: () => MediaStream };
    const stream = el.captureStream();
    if (!stream.getAudioTracks().length) {
      // Tracks appear once the media has loaded; wait briefly for them.
      await new Promise<void>((res) => {
        const done = () => {
          stream.removeEventListener("addtrack", done);
          res();
        };
        stream.addEventListener("addtrack", done);
        setTimeout(done, 3000);
      });
    }
    if (!stream.getAudioTracks().length) throw new CaptureError("This video has no audio track.", "no-audio");
    return stream;
  }
}

/** Desktop: one Live Translate browser tab, authorised by the user for this session. */
export class BrowserTabAudioSource extends BaseSource {
  readonly kind = "tab" as const;
  constructor(
    private tabId: string,
    readonly label: string,
  ) {
    super();
  }

  async available() {
    const base = await super.available();
    if (!base.ok) return base;
    if (!desktop) return { ok: false as const, reason: "Tab capture is only available in the desktop app." };
    return { ok: true as const };
  }

  protected async acquire() {
    if (!desktop) throw new CaptureError("Tab capture is only available in the desktop app.", "unsupported");
    // Main process: the next getDisplayMedia() may capture exactly this tab, within 10 s, once.
    await desktop.audio.prepareTabCapture(this.tabId);
    return navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
  }
}

/** Remote web: the user shares a browser tab (with audio) through the standard picker. */
export class DisplayAudioSource extends BaseSource {
  readonly kind = "display" as const;
  readonly label = "Shared browser tab";

  async available() {
    const base = await super.available();
    if (!base.ok) return base;
    if (!navigator.mediaDevices?.getDisplayMedia) return { ok: false as const, reason: "This browser can't share tab audio (try Chrome or Edge on a computer)." };
    return { ok: true as const };
  }

  protected async acquire() {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      // Chromium hints: offer tabs first and ask for tab audio.
      preferCurrentTab: false,
      selfBrowserSurface: "exclude",
      systemAudio: "exclude",
    } as DisplayMediaStreamOptions);
    if (!stream.getAudioTracks().length) {
      stream.getTracks().forEach((t) => t.stop());
      throw new CaptureError('No audio was shared. Pick a browser tab and turn on "Share tab audio".', "no-audio");
    }
    return stream;
  }
}

/** Only used when the user explicitly selects the microphone. */
export class MicrophoneAudioSource extends BaseSource {
  readonly kind = "microphone" as const;
  readonly label = "Microphone";
  protected async acquire() {
    return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
  }
}

/** Watches levels: long digital silence while media plays usually means protected or muted output. */
export class SilenceWatch {
  private silentMs = 0;
  private warned = false;
  constructor(
    private thresholdMs: number,
    private onSilent: () => void,
  ) {}
  feed(rms: number, playing: boolean) {
    if (!playing) return;
    this.silentMs = rms < 0.0005 ? this.silentMs + 100 : 0;
    if (!this.warned && this.silentMs >= this.thresholdMs) {
      this.warned = true;
      this.onSilent();
    }
    if (this.silentMs === 0) this.warned = false;
  }
}

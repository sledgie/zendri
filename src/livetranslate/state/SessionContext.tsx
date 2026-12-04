import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Cue, LangCode, MediaItem, MediaSource, SessionConfig, SessionStatus, TranslationRecord } from "../types";
import { useApp } from "./AppContext";
import { useAuth } from "./AuthContext";
import { useBackend } from "./BackendContext";
import { IDLE_CAPTURE, IDLE_SERVER, RealSession, type CaptureState, type LiveSegment, type ServerState } from "./realSession";
import { LANGUAGES } from "../data/languages";

const APP_LANGS = new Set<string>(LANGUAGES.map((l) => l.code));

/** What the subtitle layers show right now during a real session. */
export interface LiveCaption {
  original: string;
  translation: string;
  /** Still being spoken: the words (and their quick translation) may still change. */
  partial: boolean;
  at: number;
}
import { BrowserTabAudioSource, DisplayAudioSource, MediaElementAudioSource, MicrophoneAudioSource, type AudioSource } from "../audio/sources";
import type { ApiSourceType } from "../platform/api";
import { hostOf } from "../data/web";

/*
 * Translation session + playback.
 *
 * Two kinds of media:
 *  - Sample library items (Stage 1 data, no `media.real`): the simulated pipeline and clock,
 *    unchanged, so the approved demo flows keep working.
 *  - Real media (`media.real`): local files and server videos play in a real <video> element that
 *    drives the clock; browser tabs and shared streams play in their own page. Starting a
 *    translation creates a server session, opens its WebSocket and streams captured audio
 *    (see realSession.ts). The server sends back live words and finished, translated phrases;
 *    finished phrases become cues on the media (timed to the video when it has a clock).
 *
 * Two contexts keep the 10 Hz clock from re-rendering session-only consumers (status pills,
 * menus, the title bar indicator).
 */

export interface SessionContextValue {
  media: MediaItem | null;
  source: MediaSource | null;
  status: SessionStatus;
  config: SessionConfig;
  stage: number;
  detectedLang: LangCode | null;
  startedAt: number | null;
  loadMedia: (media: MediaItem, source: MediaSource) => void;
  /** Updates fields of the loaded media (e.g. real duration once metadata arrives). */
  patchMedia: (patch: Partial<MediaItem>) => void;
  startTranslation: () => void;
  pauseTranslation: () => void;
  resumeTranslation: () => void;
  stopTranslation: () => void;
  setTargetLang: (lang: LangCode) => void;
  updateConfig: (patch: Partial<SessionConfig>) => void;
  /** Real audio capture (null kind when nothing is captured). */
  capture: CaptureState;
  server: ServerState;
  /** Last error that stopped or prevented a session, shown with a retry. */
  lastError: string | null;
  clearError: () => void;
  /** The <video> element playing real media registers itself here. */
  registerMediaElement: (el: HTMLVideoElement | null) => void;
  /** Use the microphone as this session's audio source (only on explicit request). */
  useMicrophone: boolean;
  setUseMicrophone: (v: boolean) => void;
  /** Live caption for real sessions (null when nothing has been said recently). */
  liveCaption: LiveCaption | null;
}

export interface PlaybackContextValue {
  time: number;
  playing: boolean;
  rate: number;
  volume: number;
  muted: boolean;
  ended: boolean;
  duration: number;
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  seek: (t: number) => void;
  skip: (delta: number) => void;
  setRate: (r: number) => void;
  setVolume: (v: number) => void;
  setMuted: (m: boolean) => void;
}

interface SessionState {
  media: MediaItem | null;
  source: MediaSource | null;
  status: SessionStatus;
  config: SessionConfig;
  stage: number;
  detectedLang: LangCode | null;
  startedAt: number | null;
}

interface PlaybackState {
  time: number;
  playing: boolean;
  rate: number;
  volume: number;
  muted: boolean;
  ended: boolean;
}

const SessionCtx = createContext<SessionContextValue | null>(null);
const PlaybackCtx = createContext<PlaybackContextValue | null>(null);

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionCtx);
  if (!ctx) throw new Error("useSession must be used inside SessionProvider");
  return ctx;
}

export function usePlayback(): PlaybackContextValue {
  const ctx = useContext(PlaybackCtx);
  if (!ctx) throw new Error("usePlayback must be used inside SessionProvider");
  return ctx;
}

const PLAYBACK_INIT: PlaybackState = { time: 0, playing: false, rate: 1, volume: 0.6, muted: false, ended: false };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const API_SOURCE: Record<NonNullable<MediaItem["real"]>["kind"], ApiSourceType> = { file: "local", server: "server", browser: "browser", stream: "stream" };

export function SessionProvider({ children }: { children: ReactNode }) {
  const app = useApp();
  const appRef = useRef(app);
  appRef.current = app;
  const backend = useBackend();
  const auth = useAuth();
  const backendRef = useRef(backend);
  backendRef.current = backend;
  const authRef = useRef(auth);
  authRef.current = auth;

  const [capture, setCapture] = useState<CaptureState>(IDLE_CAPTURE);
  const [server, setServer] = useState<ServerState>(IDLE_SERVER);
  const [lastError, setLastError] = useState<string | null>(null);
  const [useMicrophone, setUseMicrophone] = useState(false);
  const [liveCaption, setLiveCaption] = useState<LiveCaption | null>(null);
  const captionTimer = useRef<number | null>(null);
  const showCaption = useCallback((c: LiveCaption | null, holdMs?: number) => {
    if (captionTimer.current) window.clearTimeout(captionTimer.current);
    captionTimer.current = null;
    setLiveCaption(c);
    if (c && holdMs) captionTimer.current = window.setTimeout(() => setLiveCaption(null), holdMs);
  }, []);
  const realRef = useRef<RealSession | null>(null);
  const elRef = useRef<HTMLVideoElement | null>(null);

  const [session, setSession] = useState<SessionState>(() => ({
    media: null,
    source: null,
    status: "idle",
    config: {
      originalLang: "ja",
      targetLang: app.prefs.general.defaultTarget,
      autoDetect: app.prefs.translation.autoDetect,
      mode: app.prefs.general.defaultMode,
      showOriginal: true,
      showTranslated: true,
      subtitlesOn: true,
    },
    stage: 0,
    detectedLang: null,
    startedAt: null,
  }));
  const [pb, setPb] = useState<PlaybackState>(PLAYBACK_INIT);

  const sessionRef = useRef(session);
  sessionRef.current = session;
  const pbRef = useRef(pb);
  pbRef.current = pb;
  const activeSecRef = useRef(0);
  const timersRef = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((t) => window.clearTimeout(t));
    timersRef.current = [];
  }, []);

  /** Simulated pipeline: [delayMs, stage] steps. Stage 3 means every model is ready. */
  const schedule = useCallback((steps: [number, number][], onDone?: () => void) => {
    steps.forEach(([ms, stage]) => {
      timersRef.current.push(
        window.setTimeout(() => {
          setSession((p) => {
            if (p.status !== "starting") return p;
            const done = stage >= 3;
            return {
              ...p,
              stage,
              status: done ? "active" : "starting",
              detectedLang: stage >= 2 && p.config.autoDetect && p.media ? p.media.sourceLang : p.detectedLang,
            };
          });
          if (stage >= 3) onDone?.();
        }, ms),
      );
    });
  }, []);

  /** Ends the current session and saves it to history when it produced subtitles. */
  const endSession = useCallback(
    (reason: "stopped" | "ended" = "stopped") => {
      const s = sessionRef.current;
      if (s.status === "idle" || !s.media || !s.source) return;
      clearTimers();
      // Real sessions: capture stops before anything else.
      const real = realRef.current;
      realRef.current = null;
      if (real) void real.end("ended");
      const { prefs, addRecord, toast } = appRef.current;
      const media = s.media;
      const cueCount = media.real ? media.cues.length : media.cues.filter((c) => c.start <= pbRef.current.time).length;
      const seconds = Math.round(activeSecRef.current);

      if (prefs.privacy.keepHistory && seconds >= 1 && s.startedAt) {
        const recordId = `r-${Date.now().toString(36)}`;
        // A real session's transcript is saved as its own subtitle file (export, history view).
        const transcriptId = media.real ? `live:${recordId}` : media.id;
        if (media.real && media.cues.length) appRef.current.setDraft(transcriptId, media.cues);
        const record: TranslationRecord = {
          id: recordId,
          mediaId: transcriptId,
          title: media.title,
          thumbnail: media.thumbnail,
          sourceType: s.source.type,
          origin: s.source.origin,
          sourceLang: media.sourceLang,
          targetLang: s.config.targetLang,
          startedAt: new Date(s.startedAt).toISOString(),
          activeSeconds: seconds,
          mediaDurationSec: media.durationSec,
          status: cueCount > 0 ? "completed" : "stopped",
          cueCount,
          exports: [],
        };
        addRecord(record);
        toast(
          reason === "ended" ? "Video finished · session saved to history" : "Session saved to Translation History",
          cueCount > 0 ? "success" : "info",
        );
      } else if (reason === "stopped") {
        toast("Translation stopped", "info");
      }
      activeSecRef.current = 0;
      showCaption(null);
      setSession((p) => ({ ...p, status: "idle", stage: 0, startedAt: null, detectedLang: null }));
    },
    [clearTimers, showCaption],
  );

  /* ── Media loading ── */
  const loadMedia = useCallback(
    (media: MediaItem, source: MediaSource) => {
      const cur = sessionRef.current;
      if (cur.media && cur.media.id === media.id) {
        const next = { ...cur, source };
        sessionRef.current = next;
        setSession(next);
        return;
      }
      if (cur.status !== "idle") endSession();
      clearTimers();
      const next: SessionState = {
        media,
        source,
        status: "idle",
        config: { ...cur.config, originalLang: media.sourceLang },
        stage: 0,
        detectedLang: null,
        startedAt: null,
      };
      // Set the ref synchronously so an immediate play() sees the new media.
      sessionRef.current = next;
      setSession(next);
      setPb((p) => ({ ...p, time: 0, playing: false, ended: false }));
    },
    [clearTimers, endSession],
  );

  const patchMedia = useCallback((patch: Partial<MediaItem>) => {
    setSession((p) => {
      if (!p.media) return p;
      const next = { ...p, media: { ...p.media, ...patch } };
      sessionRef.current = next;
      return next;
    });
  }, []);

  /* ── Real sessions ── */
  const failStart = useCallback((message: string) => {
    realRef.current = null;
    setLastError(message);
    setSession((p) => ({ ...p, status: "idle", stage: 0, startedAt: null }));
    appRef.current.toast(message, "warning");
  }, []);

  const startReal = useCallback(async () => {
    const s = sessionRef.current;
    const media = s.media!;
    const real = media.real!;
    const { prefs, confirm } = appRef.current;
    const be = backendRef.current;

    if (!authRef.current.user) return failStart("Sign in to the Family Cloud to start a translation session.");
    if (be.status === "offline" || be.status === "error") return failStart(be.message ?? "The Live Translate server isn't reachable.");

    // Pick the audio source for this media. Each is explicit about what it captures.
    let source: AudioSource;
    if (useMicRef.current) {
      const ok = await confirm({
        title: "Use your microphone?",
        message: "Live Translate will listen to your microphone until you stop the session. Nothing is recorded or stored.",
        confirmLabel: "Use microphone",
      });
      if (!ok) return;
      source = new MicrophoneAudioSource();
    } else if (real.kind === "file" || real.kind === "server") {
      const el = elRef.current;
      if (!el) return failStart("Start playing the video first, then start translation.");
      source = new MediaElementAudioSource(el, media.title);
    } else if (real.kind === "browser") {
      if (prefs.privacy.capturePolicy === "never") return failStart('Tab audio capture is turned off in Settings → Privacy ("Never capture").');
      const tab = appRef.current.tabs.find((t) => t.id === real.tabId);
      if (!tab) return failStart("That browser tab was closed.");
      const site = hostOf(tab.url);
      const sitePerm = site ? appRef.current.getPermission(site, "audio") : "ask";
      if (sitePerm === "block") return failStart(`Tab audio is blocked for ${site}. Change it in the site's permissions (the icon left of the address).`);
      if (prefs.privacy.capturePolicy === "ask" && sitePerm !== "allow") {
        const ok = await confirm({
          title: `Capture audio from this tab?`,
          message: `Live Translate will capture the sound of "${tab.title || tab.url}" only, until you stop the session. It doesn't capture other tabs, other apps or your microphone. Protected (DRM) streams can't be captured.`,
          confirmLabel: "Capture tab audio",
        });
        if (!ok) return;
      }
      source = new BrowserTabAudioSource(tab.id, tab.title || tab.url);
    } else {
      if (prefs.privacy.capturePolicy === "never") return failStart('Audio capture is turned off in Settings → Privacy ("Never capture").');
      source = new DisplayAudioSource();
    }

    setLastError(null);
    activeSecRef.current = 0;
    setSession((p) => ({ ...p, status: "starting", stage: 0, startedAt: Date.now(), detectedLang: null }));
    const rs = new RealSession({
      request: be.request,
      getToken: authRef.current.getToken,
      source,
      sourceType: useMicRef.current ? "microphone" : API_SOURCE[real.kind],
      sourceId: real.serverFileId ?? real.tabId ?? real.token ?? media.id,
      sourceTitle: media.title,
      originalLang: s.config.originalLang,
      targetLang: s.config.targetLang,
      subtitleMode: s.config.mode,
      isPlaying: () => (real.kind === "file" || real.kind === "server" ? !!elRef.current && !elRef.current.paused : true),
      mediaTime: real.kind === "file" || real.kind === "server" ? () => elRef.current?.currentTime ?? null : undefined,
      autoDetect: s.config.autoDetect,
      onPartial: (text, translation) => {
        if (realRef.current !== rs) return;
        if (text) showCaption({ original: text, translation, partial: true, at: Date.now() }, 6000);
      },
      onSegment: (seg: LiveSegment) => {
        if (realRef.current !== rs) return;
        const tgt = seg.targetLang;
        const translations = { en: tgt === "en" ? seg.translation : seg.sourceLang === "en" ? seg.original : seg.translation, [tgt]: seg.translation } as Cue["translations"];
        if (seg.sourceLang && seg.sourceLang !== tgt) translations[seg.sourceLang] = seg.original;
        const cue: Cue = { id: seg.id, start: seg.start, end: Math.max(seg.end, seg.start + 0.5), original: seg.original, translations };
        setSession((p) => {
          if (!p.media?.real) return p;
          const cues = [...p.media.cues, cue].sort((a, b) => a.start - b.start);
          const detected = seg.detectedLang && APP_LANGS.has(seg.detectedLang) ? (seg.detectedLang as LangCode) : p.detectedLang;
          const next = { ...p, detectedLang: detected, media: { ...p.media, cues } };
          sessionRef.current = next;
          return next;
        });
        // Long enough to read: 2.5 s plus a little per character.
        const hold = 2500 + 45 * Math.max(seg.original.length, seg.translation.length);
        showCaption({ original: seg.original, translation: seg.translation, partial: false, at: Date.now() }, Math.min(hold, 9000));
      },
      onCapture: setCapture,
      onServer: setServer,
      onWarning: (msg) => appRef.current.toast(msg, "warning"),
      onEnded: (reason) => {
        if (realRef.current !== rs) return;
        setLastError(reason);
        endSessionRef.current("stopped");
      },
    });
    realRef.current = rs;
    try {
      await rs.start((stage) => setSession((p) => (p.status === "starting" ? { ...p, stage } : p)));
      if (realRef.current !== rs) {
        void rs.end();
        return;
      }
      setSession((p) => (p.status === "starting" ? { ...p, status: "active", stage: 3 } : p));
      appRef.current.toast("Audio capture is live · the session is connected to the server", "success");
    } catch (err) {
      if (realRef.current !== rs) return;
      failStart(err instanceof Error ? err.message : "The translation session couldn't start.");
    }
  }, [failStart, showCaption]);

  const useMicRef = useRef(useMicrophone);
  useMicRef.current = useMicrophone;
  const endSessionRef = useRef(endSession);
  endSessionRef.current = endSession;

  /* ── Translation controls ── */
  const startTranslation = useCallback(() => {
    const s = sessionRef.current;
    if (!s.media || !s.source || s.status !== "idle") return;
    if (s.media.real) {
      void startReal();
      return;
    }
    activeSecRef.current = 0;
    setSession((p) => ({ ...p, status: "starting", stage: 0, startedAt: Date.now(), detectedLang: null }));
    schedule(
      [
        [650, 1],
        [1400, 2],
        [2200, 3],
      ],
      () => appRef.current.toast("Live translation is active", "success"),
    );
  }, [schedule, startReal]);

  const pauseTranslation = useCallback(() => {
    if (sessionRef.current.status !== "active") return;
    void realRef.current?.pause();
    setSession((p) => (p.status === "active" ? { ...p, status: "paused" } : p));
  }, []);
  const resumeTranslation = useCallback(() => {
    if (sessionRef.current.status !== "paused") return;
    void realRef.current?.resume();
    setSession((p) => (p.status === "paused" ? { ...p, status: "active" } : p));
  }, []);
  const stopTranslation = useCallback(() => endSession("stopped"), [endSession]);

  const updateConfig = useCallback((patch: Partial<SessionConfig>) => {
    setSession((p) => ({ ...p, config: { ...p.config, ...patch } }));
    if (patch.autoDetect !== undefined) realRef.current?.setAutoDetect(patch.autoDetect);
    if (patch.originalLang && realRef.current?.sessionId) {
      void backendRef.current
        .request(`/api/translations/sessions/${realRef.current.sessionId}`, { method: "PATCH", body: { original_lang: patch.originalLang } })
        .catch(() => {});
    }
  }, []);

  const setTargetLang = useCallback(
    (lang: LangCode) => {
      const s = sessionRef.current;
      if (s.config.targetLang === lang) return;
      if (s.media?.real) {
        setSession((p) => ({ ...p, config: { ...p.config, targetLang: lang } }));
        const id = realRef.current?.sessionId;
        if (id) void backendRef.current.request(`/api/translations/sessions/${id}`, { method: "PATCH", body: { target_lang: lang } }).catch(() => {});
        return;
      }
      setSession((p) => ({
        ...p,
        config: { ...p.config, targetLang: lang },
        ...(p.status === "active" ? { status: "starting" as const, stage: 2 } : {}),
      }));
      if (s.status === "active") {
        clearTimers();
        schedule([
          [520, 2],
          [1150, 3],
        ], () => appRef.current.toast(`Target switched to ${lang.toUpperCase()}`, "success"));
      }
    },
    [clearTimers, schedule],
  );

  /* ── Playback ── */
  const isRealPlayable = () => {
    const k = sessionRef.current.media?.real?.kind;
    return k === "file" || k === "server";
  };

  const play = useCallback(() => {
    const m = sessionRef.current.media;
    if (!m) return;
    if (isRealPlayable()) {
      const el = elRef.current;
      if (el) {
        if (el.ended) el.currentTime = 0;
        void el.play().catch((err: Error) => {
          if (err.name !== "AbortError") appRef.current.toast(`The video can't play: ${err.message}`, "warning");
        });
      }
      setPb((p) => ({ ...p, playing: true, ended: false }));
      return;
    }
    setPb((p) => ({
      ...p,
      playing: true,
      ended: false,
      time: p.ended || p.time >= m.durationSec ? 0 : p.time,
    }));
  }, []);

  const pause = useCallback(() => {
    if (isRealPlayable()) elRef.current?.pause();
    setPb((p) => (p.playing ? { ...p, playing: false } : p));
  }, []);
  const togglePlay = useCallback(() => (pbRef.current.playing ? pause() : play()), [pause, play]);

  const seek = useCallback((t: number) => {
    const m = sessionRef.current.media;
    if (!m) return;
    if (isRealPlayable()) {
      const el = elRef.current;
      const d = el && Number.isFinite(el.duration) ? el.duration : m.durationSec;
      const c = clamp(t, 0, d || 0);
      if (el) el.currentTime = c;
      setPb((p) => ({ ...p, time: c, ended: false }));
      return;
    }
    const c = clamp(t, 0, m.durationSec);
    setPb((p) => ({ ...p, time: c, ended: c >= m.durationSec }));
  }, []);

  const skip = useCallback((delta: number) => seek(pbRef.current.time + delta), [seek]);
  const setRate = useCallback((rate: number) => {
    if (elRef.current) elRef.current.playbackRate = rate;
    setPb((p) => ({ ...p, rate }));
  }, []);
  const setVolume = useCallback((v: number) => {
    const c = clamp(v, 0, 1);
    if (elRef.current) {
      elRef.current.volume = c;
      if (c > 0) elRef.current.muted = false;
    }
    setPb((p) => ({ ...p, volume: c, muted: v === 0 ? p.muted : false }));
  }, []);
  const setMuted = useCallback((muted: boolean) => {
    if (elRef.current) elRef.current.muted = muted;
    setPb((p) => ({ ...p, muted }));
  }, []);

  /** The real <video> drives the clock: its events update playback state. */
  const registerMediaElement = useCallback((el: HTMLVideoElement | null) => {
    const prev = elRef.current;
    if (prev === el) return;
    elRef.current = el;
    if (!el) return;
    el.playbackRate = pbRef.current.rate;
    el.volume = pbRef.current.volume;
    el.muted = pbRef.current.muted;
    const sync = () => setPb((p) => ({ ...p, time: el.currentTime, playing: !el.paused && !el.ended, ended: el.ended }));
    const onMeta = () => {
      if (Number.isFinite(el.duration) && sessionRef.current.media?.real) patchMedia({ durationSec: el.duration });
      sync();
    };
    for (const ev of ["timeupdate", "play", "pause", "ended", "seeked"]) el.addEventListener(ev, sync);
    el.addEventListener("loadedmetadata", onMeta);
    el.addEventListener("durationchange", onMeta);
    // "Play" was pressed before the element existed (first load): start it now.
    if (pbRef.current.playing && el.paused) void el.play().catch(() => setPb((p) => ({ ...p, playing: false })));
  }, [patchMedia]);

  // The clock: advances only while playing, scaled by playback rate.
  const playing = pb.playing;
  const realClock = !!session.media?.real;
  useEffect(() => {
    if (!playing) return;
    if (realClock) {
      // Real media: the element is the clock; only count active translation time here.
      let last = performance.now();
      const id = window.setInterval(() => {
        const now = performance.now();
        if (sessionRef.current.status === "active") activeSecRef.current += Math.min(0.5, (now - last) / 1000);
        last = now;
      }, 250);
      return () => window.clearInterval(id);
    }
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.5, (now - last) / 1000);
      last = now;
      if (sessionRef.current.status === "active") activeSecRef.current += dt;
      setPb((p) => {
        if (!p.playing) return p;
        const dur = sessionRef.current.media?.durationSec ?? 0;
        const t = p.time + dt * p.rate;
        if (t >= dur) return { ...p, time: dur, playing: false, ended: true };
        return { ...p, time: t };
      });
    }, 100);
    return () => window.clearInterval(id);
  }, [playing, realClock]);

  // Browser/stream sessions have no player here: count active time while the session runs.
  const status = session.status;
  useEffect(() => {
    const k = session.media?.real?.kind;
    if (status !== "active" || (k !== "browser" && k !== "stream")) return;
    const id = window.setInterval(() => (activeSecRef.current += 1), 1000);
    return () => window.clearInterval(id);
  }, [status, session.media]);

  // Signing out (or a different person signing in) ends any running real session.
  const userId = auth.user?.id ?? null;
  const userRef = useRef(userId);
  useEffect(() => {
    if (userRef.current !== userId && sessionRef.current.status !== "idle" && sessionRef.current.media?.real) endSession("stopped");
    userRef.current = userId;
  }, [userId, endSession]);

  // Never leave capture running when the app goes away.
  useEffect(() => () => void realRef.current?.end("ended"), []);

  // Reaching the end of the clip finishes an active translation and saves it.
  const ended = pb.ended;
  useEffect(() => {
    if (ended && sessionRef.current.status !== "idle") endSession("ended");
  }, [ended, endSession]);

  const clearError = useCallback(() => setLastError(null), []);

  const sessionValue = useMemo<SessionContextValue>(
    () => ({
      media: session.media,
      source: session.source,
      status: session.status,
      config: session.config,
      stage: session.stage,
      detectedLang: session.detectedLang,
      startedAt: session.startedAt,
      loadMedia,
      patchMedia,
      startTranslation,
      pauseTranslation,
      resumeTranslation,
      stopTranslation,
      setTargetLang,
      updateConfig,
      capture,
      server,
      lastError,
      clearError,
      registerMediaElement,
      useMicrophone,
      setUseMicrophone,
      liveCaption,
    }),
    [session, loadMedia, patchMedia, startTranslation, pauseTranslation, resumeTranslation, stopTranslation, setTargetLang, updateConfig, capture, server, lastError, clearError, registerMediaElement, useMicrophone, liveCaption],
  );

  const playbackValue = useMemo<PlaybackContextValue>(
    () => ({
      time: pb.time,
      playing: pb.playing,
      rate: pb.rate,
      volume: pb.volume,
      muted: pb.muted,
      ended: pb.ended,
      duration: session.media?.durationSec ?? 0,
      play,
      pause,
      togglePlay,
      seek,
      skip,
      setRate,
      setVolume,
      setMuted,
    }),
    [pb, session.media, play, pause, togglePlay, seek, skip, setRate, setVolume, setMuted],
  );

  return (
    <SessionCtx.Provider value={sessionValue}>
      <PlaybackCtx.Provider value={playbackValue}>{children}</PlaybackCtx.Provider>
    </SessionCtx.Provider>
  );
}

/**
 * Loads a media item into the session. If a different translation is running, asks first
 * because loading replaces it (the current session is saved to history).
 */
export function useMediaLoader() {
  const { confirm } = useApp();
  const { media: current, status, loadMedia } = useSession();
  return useCallback(
    async (media: MediaItem, source: MediaSource): Promise<boolean> => {
      if (current && current.id === media.id) {
        loadMedia(media, source);
        return true;
      }
      if (current && status !== "idle") {
        const ok = await confirm({
          title: "Replace the active translation?",
          message: `"${current.title}" is being translated. Loading "${media.title}" saves the current session to Translation History and starts a new one.`,
          confirmLabel: "Replace session",
          cancelLabel: "Keep current",
        });
        if (!ok) return false;
      }
      loadMedia(media, source);
      return true;
    },
    [current, status, loadMedia, confirm],
  );
}

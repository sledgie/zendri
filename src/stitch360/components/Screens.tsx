import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Camera, Download, Loader2, RotateCcw, Share2 } from "lucide-react";
import { ApiError, stitchApi, type ServerStatus, type StitchResult } from "../lib/api";
import type { Uploader } from "../lib/uploader";
import { PanoViewer } from "./PanoViewer";

const card = "rounded-2xl border border-stroke bg-panel p-5";

// ───────────────────────── Intro ─────────────────────────

interface IntroProps {
  fovDeg: number;
  setFovDeg: (v: number) => void;
  width: number;
  setWidth: (v: number) => void;
  starting: boolean;
  error: string | null;
  onStart: () => void;
}

export function Intro({ fovDeg, setFovDeg, width, setWidth, starting, error, onStart }: IntroProps) {
  const [server, setServer] = useState<ServerStatus | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const phone = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

  useEffect(() => {
    stitchApi.status().then(setServer, (e: Error) => setServerError(e.message));
  }, []);

  const blocked = serverError ?? (server && !server.ready ? server.note : null);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-5 px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <header>
        <p className="text-sm font-medium text-accent">Zendri</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight text-ink">360° photo</h1>
        <p className="mt-2 text-ink-2">Stand in one spot and photograph everything around you. The guide shows where to point next, and the photos are stitched into one panorama you can look around in.</p>
      </header>

      <ol className={`${card} flex flex-col gap-3 text-sm text-ink-2`}>
        {[
          "Hold the phone upright at eye level.",
          "Put the circle on each white dot and hold still. The photo takes itself.",
          "Turn the phone around itself, not around your body: it keeps the seams clean.",
          "Tap Stitch when the dots are done, then download your panorama.",
        ].map((t, i) => (
          <li key={i} className="flex gap-3">
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-semibold text-accent">{i + 1}</span>
            {t}
          </li>
        ))}
      </ol>

      <details className={`${card} text-sm text-ink-2`}>
        <summary className="cursor-pointer font-medium text-ink">Settings</summary>
        <label className="mt-4 block">
          <span className="flex justify-between text-ink">
            Camera field of view <span className="tabular-nums">{fovDeg}°</span>
          </span>
          <input type="range" min={45} max={90} step={1} value={fovDeg} onChange={(e) => setFovDeg(Number(e.target.value))} className="mt-2 w-full accent-[var(--color-accent)]" />
          <span className="mt-1 block text-xs text-ink-3">Across the long side of the photo. Most main cameras are 60–70°. Raise it if the dots feel too close together, lower it if photos don't overlap. The server measures the real value while stitching.</span>
        </label>
        <fieldset className="mt-4">
          <legend className="text-ink">Detail</legend>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {[
              [4096, "Standard", "4096 × 2048"],
              [8192, "High", "8192 × 4096, slower"],
            ].map(([w, label, sub]) => (
              <label key={w} className={`cursor-pointer rounded-xl border p-3 ${width === w ? "border-accent bg-accent-soft" : "border-stroke"}`}>
                <input type="radio" name="width" className="sr-only" checked={width === w} onChange={() => setWidth(w as number)} />
                <span className="block font-medium text-ink">{label}</span>
                <span className="text-xs">{sub}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </details>

      {!phone && <p className="rounded-xl bg-gold-soft p-3 text-sm text-gold">This works on a phone with a gyroscope. Open this page on your phone: {location.href}</p>}
      {blocked && (
        <p className="flex gap-2 rounded-xl bg-danger-soft p-3 text-sm text-danger">
          <AlertTriangle className="size-4 shrink-0 translate-y-0.5" /> {blocked}
        </p>
      )}
      {error && (
        <p role="alert" className="flex gap-2 rounded-xl bg-danger-soft p-3 text-sm text-danger">
          <AlertTriangle className="size-4 shrink-0 translate-y-0.5" /> {error}
        </p>
      )}

      <button
        type="button"
        onClick={onStart}
        disabled={starting || !!blocked}
        className="mt-auto flex h-14 items-center justify-center gap-2 rounded-full bg-accent text-lg font-semibold text-accent-ink disabled:opacity-50"
      >
        {starting ? <Loader2 className="size-5 animate-spin" /> : <Camera className="size-5" />} Start
      </button>
      <p className="text-center text-xs text-ink-3">Photos go to your home server only for stitching and are deleted within 30 minutes.</p>
    </main>
  );
}

// ───────────────────────── Stitching ─────────────────────────

interface StitchingProps {
  jobId: string;
  uploader: Uploader;
  width: number;
  onDone: (result: StitchResult, previewUrl: string) => void;
  onRestart: () => void;
}

export function Stitching({ jobId, uploader, width, onDone, onRestart }: StitchingProps) {
  const [stage, setStage] = useState("Sending photos");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // May run twice in development (React StrictMode): the second start then gets a 409 and just polls.
    let stopped = false;
    (async () => {
      try {
        setError(null);
        uploader.onChange = () => !stopped && setStage(`Sending photos (${uploader.pending} left)`);
        await uploader.drain();
        if (uploader.error) throw uploader.error;
        let job = await stitchApi.job(jobId);
        if (job.state === "uploading") {
          try {
            job = await stitchApi.start(jobId, width);
          } catch (e) {
            if (!(e instanceof ApiError && e.status === 409)) throw e;
            job = await stitchApi.job(jobId); // already started
          }
        }
        while (!stopped && job.state !== "done") {
          if (job.state === "failed") throw new Error(job.error ?? "Stitching failed.");
          setStage(job.state === "queued" ? "Waiting for the server" : job.stage);
          setProgress(job.progress);
          await new Promise((r) => setTimeout(r, 1200));
          job = await stitchApi.job(jobId);
        }
        if (stopped || !job.result) return;
        setStage("Loading the preview");
        const preview = await stitchApi.result(jobId, true);
        if (!stopped) onDone(job.result, URL.createObjectURL(preview));
      } catch (e) {
        if (!stopped) setError(e instanceof ApiError || e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      stopped = true;
    };
  }, [attempt, jobId, uploader, width, onDone]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-6">
      {error ? (
        <>
          <p role="alert" className="flex gap-2 rounded-xl bg-danger-soft p-4 text-danger">
            <AlertTriangle className="size-5 shrink-0" /> {error}
          </p>
          <div className="flex gap-3">
            <button type="button" onClick={() => setAttempt((a) => a + 1)} className="h-12 flex-1 rounded-full bg-accent font-semibold text-accent-ink">
              Try again
            </button>
            <button type="button" onClick={onRestart} className="h-12 flex-1 rounded-full border border-stroke text-ink">
              Start over
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="text-center">
            <Loader2 className="mx-auto size-8 animate-spin text-accent" />
            <h1 className="mt-4 text-xl font-semibold text-ink">Stitching your panorama</h1>
            <p className="mt-1 text-ink-2" role="status">
              {stage}
            </p>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-raised" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
            <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${Math.max(3, progress * 100)}%` }} />
          </div>
          <p className="text-center text-xs text-ink-3">This usually takes under a minute. Keep this page open.</p>
        </>
      )}
    </main>
  );
}

// ───────────────────────── Result ─────────────────────────

function fileName() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `panorama-360-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.jpg`;
}

interface ResultProps {
  jobId: string;
  result: StitchResult;
  previewUrl: string;
  onNew: () => void;
}

export function Result({ jobId, result, previewUrl, onNew }: ResultProps) {
  const [busy, setBusy] = useState<"download" | "share" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const full = useRef<File | null>(null);

  const getFile = async () => {
    if (!full.current) full.current = new File([await stitchApi.result(jobId, false)], fileName(), { type: "image/jpeg" });
    return full.current;
  };

  const download = async () => {
    setBusy("download");
    setError(null);
    try {
      const file = await getFile();
      const url = URL.createObjectURL(file);
      const a = document.createElement("a");
      a.href = url;
      a.download = file.name;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const canShare = typeof navigator.canShare === "function";
  const share = async () => {
    setBusy("share");
    setError(null);
    try {
      const file = await getFile();
      if (!navigator.canShare({ files: [file] })) throw new Error("This browser can't share photos. Use Download instead.");
      await navigator.share({ files: [file], title: "360° panorama" });
    } catch (e) {
      if ((e as DOMException).name !== "AbortError") setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <main className="flex min-h-dvh flex-col bg-canvas">
      <PanoViewer src={previewUrl} className="h-[60dvh] w-full bg-black" />
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-5 py-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div>
          <h1 className="text-xl font-semibold text-ink">Your 360° panorama</h1>
          <p className="mt-1 text-sm text-ink-2">
            {result.width} × {result.height} · {result.aligned} of {result.shots} photos matched · {Math.round(result.coverage * 100)}% of the sphere · {result.seconds}s
          </p>
          <p className="mt-1 text-xs text-ink-3">Drag to look around. Google Photos and Facebook show the downloaded file as a 360° photo.</p>
        </div>
        {result.warnings.map((w) => (
          <p key={w} className="flex gap-2 rounded-xl bg-gold-soft p-3 text-sm text-gold">
            <AlertTriangle className="size-4 shrink-0 translate-y-0.5" /> {w}
          </p>
        ))}
        {error && (
          <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">
            {error}
          </p>
        )}
        <div className="mt-auto flex flex-col gap-3">
          <div className="flex gap-3">
            <button type="button" onClick={download} disabled={!!busy} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-accent font-semibold text-accent-ink disabled:opacity-60">
              {busy === "download" ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} Download
            </button>
            {canShare && (
              <button type="button" onClick={share} disabled={!!busy} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full border border-stroke text-ink disabled:opacity-60">
                {busy === "share" ? <Loader2 className="size-4 animate-spin" /> : <Share2 className="size-4" />} Save / share
              </button>
            )}
          </div>
          <button type="button" onClick={onNew} className="flex h-12 items-center justify-center gap-2 rounded-full text-ink-2">
            <RotateCcw className="size-4" /> New panorama
          </button>
        </div>
      </div>
    </main>
  );
}

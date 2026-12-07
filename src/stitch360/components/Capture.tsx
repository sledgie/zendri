import { useEffect, useRef, useState } from "react";
import { Check, Undo2, X } from "lucide-react";
import { grabFrame } from "../lib/camera";
import {
  azimuth,
  captureTargets,
  focalFromFov,
  forward,
  mul,
  nearestTarget,
  projectToScreen,
  rollDeg,
  rotationAngle,
  type Mat3,
  type Target,
} from "../lib/math";
import { startOrientation, type OrientationFeed } from "../lib/sensors";
import { Uploader } from "../lib/uploader";

interface Shot {
  index: number;
  targetId: number | null;
  rotation: Mat3;
}

const ALIGN_DEG = 3.5; // the circle counts as "on the dot" within this angle
const STEADY_DEG_PER_S = 10; // and the phone as still below this turning speed
const HOLD_MS = 350; // for this long before the photo is taken
const MAX_ROLL_DEG = 15;
const DEG = Math.PI / 180;

interface Props {
  stream: MediaStream;
  jobId: string;
  fovDeg: number;
  onFinish: (uploader: Uploader, shots: number) => void;
  onCancel: () => void;
}

export function Capture({ stream, jobId, fovDeg, onFinish, onCancel }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rotation = useRef<Mat3 | null>(null);
  const targets = useRef<Target[]>([]);
  const done = useRef(new Set<number>());
  const shots = useRef<Shot[]>([]);
  const nextIndex = useRef(0);
  const busy = useRef(false);
  const cooldownUntil = useRef(0);
  const holdSince = useRef<number | null>(null);
  const speed = useRef(0);
  const flash = useRef(0);
  const uploaderRef = useRef<Uploader | null>(null);
  if (!uploaderRef.current) uploaderRef.current = new Uploader(jobId);
  const uploader = uploaderRef.current;

  const [count, setCount] = useState(0);
  const [total, setTotal] = useState(0);
  const [hint, setHint] = useState("Starting the camera…");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [landscape, setLandscape] = useState(false);
  const landscapeRef = useRef(false);
  landscapeRef.current = landscape;

  useEffect(() => {
    uploader.onChange = () => {
      setPending(uploader.pending);
      setUploadError(uploader.error?.message ?? null);
    };
  }, [uploader]);

  // Camera preview.
  useEffect(() => {
    const v = videoRef.current!;
    v.srcObject = stream;
    void v.play().catch(() => {});
  }, [stream]);

  // Motion sensors; the guide's first spot is wherever the camera points at the start.
  useEffect(() => {
    let feed: OrientationFeed | null = null;
    let last: { m: Mat3; t: number } | null = null;
    let cancelled = false;
    startOrientation((m) => {
      const t = performance.now();
      if (last) {
        const dt = (t - last.t) / 1000;
        if (dt > 0) speed.current = speed.current * 0.7 + (rotationAngle(last.m, m) / DEG / dt) * 0.3;
      }
      last = { m, t };
      rotation.current = m;
    })
      .then((f) => {
        if (cancelled) f.stop();
        else feed = f;
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
      feed?.stop();
    };
  }, []);

  // Keep the screen on while shooting.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const acquire = () => {
      if (document.visibilityState === "visible" && "wakeLock" in navigator) {
        navigator.wakeLock.request("screen").then((l) => (lock = l), () => {});
      }
    };
    acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release().catch(() => {});
    };
  }, []);

  useEffect(() => {
    const mq = window.matchMedia("(orientation: landscape)");
    const update = () => setLandscape(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const takePhoto = async (targetId: number | null) => {
    const m = rotation.current;
    const video = videoRef.current;
    if (!m || !video || busy.current) return;
    busy.current = true;
    try {
      const blob = await grabFrame(video);
      const index = nextIndex.current++;
      shots.current.push({ index, targetId, rotation: m });
      if (targetId != null) done.current.add(targetId);
      uploader.add(index, m, blob);
      setCount(shots.current.length);
      flash.current = performance.now();
      navigator.vibrate?.(30);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      cooldownUntil.current = performance.now() + 700;
      holdSince.current = null;
      busy.current = false;
    }
  };

  const undo = () => {
    const last = shots.current.pop();
    if (!last) return;
    if (last.targetId != null) done.current.delete(last.targetId);
    uploader.remove(last.index);
    setCount(shots.current.length);
  };

  const manualShot = () => {
    const m = rotation.current;
    if (!m) return;
    const near = nearestTarget(m, targets.current, done.current);
    void takePhoto(near && near.angle < 10 * DEG ? near.target.id : null);
  };

  // Draw the guide and take photos when the circle sits on a dot and the phone is still.
  useEffect(() => {
    let raf = 0;
    let lastHint = "";
    const say = (h: string) => {
      if (h !== lastHint) setHint((lastHint = h));
    };

    const frame = () => {
      raf = requestAnimationFrame(frame);
      const canvas = canvasRef.current;
      const video = videoRef.current;
      const m = rotation.current;
      if (!canvas || !video) return;
      const dpr = window.devicePixelRatio || 1;
      const W = canvas.clientWidth;
      const H = canvas.clientHeight;
      if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
      }
      const ctx = canvas.getContext("2d")!;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (!m || !vw || !vh) return;

      if (!targets.current.length) {
        targets.current = captureTargets(fovDeg, Math.min(vw, vh) / Math.max(vw, vh), azimuth(forward(m)));
        setTotal(targets.current.length);
      }
      const fImg = focalFromFov(Math.max(vw, vh), fovDeg);
      const f = fImg * Math.max(W / vw, H / vh); // the preview fills the screen (object-fit: cover)
      const cx = W / 2;
      const cy = H / 2;

      // What's already photographed, as a tint.
      ctx.fillStyle = "rgba(79, 209, 192, 0.16)";
      ctx.strokeStyle = "rgba(79, 209, 192, 0.45)";
      ctx.lineWidth = 1;
      for (const s of shots.current) {
        const corners = [
          [-vw / 2, vh / 2],
          [vw / 2, vh / 2],
          [vw / 2, -vh / 2],
          [-vw / 2, -vh / 2],
        ].map(([x, y]) => projectToScreen(m, mul(s.rotation, [x, y, -fImg]), f, cx, cy));
        if (!corners.every((p) => p.front)) continue;
        ctx.beginPath();
        corners.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      const near = nearestTarget(m, targets.current, done.current);
      for (const t of targets.current) {
        const p = projectToScreen(m, t.dir, f, cx, cy);
        if (!p.front || p.x < -30 || p.y < -30 || p.x > W + 30 || p.y > H + 30) continue;
        const captured = done.current.has(t.id);
        ctx.beginPath();
        if (captured) {
          ctx.fillStyle = "rgba(79, 209, 192, 0.9)";
          ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
          ctx.fill();
        } else if (near?.target.id === t.id) {
          ctx.fillStyle = "#ffffff";
          ctx.arc(p.x, p.y, 13, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.strokeStyle = "rgba(255,255,255,0.5)";
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 6]);
          ctx.moveTo(cx, cy);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
          ctx.setLineDash([]);
        } else {
          ctx.strokeStyle = "rgba(255,255,255,0.75)";
          ctx.lineWidth = 2;
          ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Centre circle, hold progress, and an arrow towards the next spot when it's off screen.
      const now = performance.now();
      const aligned = !!near && near.angle < ALIGN_DEG * DEG;
      const pole = !!near && Math.abs(near.target.ring) === 99;
      const tilted = !pole && Math.abs(rollDeg(m)) > MAX_ROLL_DEG;
      const steady = speed.current < STEADY_DEG_PER_S;
      const ready = aligned && steady && !tilted && !busy.current && now > cooldownUntil.current && !landscapeRef.current;
      if (ready) holdSince.current ??= now;
      else holdSince.current = null;
      const held = holdSince.current ? Math.min(1, (now - holdSince.current) / HOLD_MS) : 0;

      ctx.lineWidth = 3;
      ctx.strokeStyle = aligned ? "#4fd1c0" : "rgba(255,255,255,0.9)";
      ctx.beginPath();
      ctx.arc(cx, cy, 30, 0, Math.PI * 2);
      ctx.stroke();
      if (held > 0) {
        ctx.strokeStyle = "#4fd1c0";
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(cx, cy, 38, -Math.PI / 2, -Math.PI / 2 + held * Math.PI * 2);
        ctx.stroke();
      }
      if (near) {
        const p = projectToScreen(m, near.target.dir, f, cx, cy);
        const onScreen = p.front && p.x > 0 && p.y > 0 && p.x < W && p.y < H;
        if (!onScreen) {
          const a = Math.atan2(p.dy, p.dx);
          const r = Math.min(W, H) * 0.3;
          ctx.save();
          ctx.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
          ctx.rotate(a);
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.moveTo(18, 0);
          ctx.lineTo(-10, -13);
          ctx.lineTo(-4, 0);
          ctx.lineTo(-10, 13);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
      if (now - flash.current < 180) {
        ctx.fillStyle = `rgba(255,255,255,${0.6 * (1 - (now - flash.current) / 180)})`;
        ctx.fillRect(0, 0, W, H);
      }

      if (!near) say("Every spot is photographed. Tap Stitch.");
      else if (landscapeRef.current) say("Turn your phone upright.");
      else if (tilted) say("Hold the phone straight up, not tilted sideways.");
      else if (aligned) say("Hold still…");
      else if (pole) say(near.target.ring > 0 ? "Point straight up at the dot." : "Point straight down at the dot.");
      else say("Turn to put the circle on the white dot.");

      if (held >= 1) void takePhoto(near!.target.id);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [fovDeg]); // everything else it reads is in refs

  const allDone = total > 0 && count >= total;

  return (
    <div className="fixed inset-0 overflow-hidden bg-black text-white select-none">
      <video ref={videoRef} playsInline muted autoPlay className="absolute inset-0 h-full w-full object-cover" />
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-3 bg-gradient-to-b from-black/70 to-transparent p-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <button type="button" onClick={onCancel} aria-label="Cancel" className="grid size-10 place-items-center rounded-full bg-black/40">
          <X className="size-5" />
        </button>
        <div className="text-center">
          <div className="text-lg font-semibold tabular-nums">
            {count}
            {total ? ` / ${total}` : ""}
          </div>
          <div className="text-xs text-white/70">
            {uploadError ? `Upload problem: ${uploadError}` : pending ? `Sending ${pending} photo${pending > 1 ? "s" : ""}…` : "photos"}
          </div>
        </div>
        <div className="size-10" />
      </div>

      <p role="status" className="absolute inset-x-6 top-[28%] text-center text-base font-medium [text-shadow:0_1px_4px_rgb(0_0_0/0.8)]">
        {error ?? hint}
      </p>

      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-4 bg-gradient-to-t from-black/70 to-transparent p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={undo}
          disabled={!count}
          className="flex h-12 min-w-24 items-center justify-center gap-2 rounded-full bg-black/40 px-4 text-sm disabled:opacity-40"
        >
          <Undo2 className="size-4" /> Retake
        </button>
        <button
          type="button"
          onClick={manualShot}
          aria-label="Take photo now"
          className="size-18 rounded-full border-4 border-white bg-white/20 active:bg-white/60"
        />
        <button
          type="button"
          onClick={() => onFinish(uploader, count)}
          disabled={count < 2}
          className={`flex h-12 min-w-24 items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold disabled:opacity-40 ${
            allDone ? "bg-accent text-accent-ink" : "bg-black/40"
          }`}
        >
          <Check className="size-4" /> Stitch
        </button>
      </div>

      {landscape && (
        <div className="absolute inset-0 grid place-items-center bg-black/80 p-8 text-center text-lg">Turn your phone upright (portrait) to keep shooting.</div>
      )}
    </div>
  );
}

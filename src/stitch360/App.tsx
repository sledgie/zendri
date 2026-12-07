import { useCallback, useEffect, useState } from "react";
import { stitchApi, type StitchResult } from "./lib/api";
import { openCamera, stopCamera } from "./lib/camera";
import { requestMotionPermission } from "./lib/sensors";
import type { Uploader } from "./lib/uploader";
import { Capture } from "./components/Capture";
import { Intro, Result, Stitching } from "./components/Screens";

type Phase =
  | { name: "intro" }
  | { name: "capture"; stream: MediaStream; jobId: string }
  | { name: "stitching"; jobId: string; uploader: Uploader }
  | { name: "result"; jobId: string; result: StitchResult; previewUrl: string };

function useStored(key: string, fallback: number): [number, (v: number) => void] {
  const [value, setValue] = useState(() => Number(localStorage.getItem(key)) || fallback);
  return [
    value,
    (v: number) => {
      localStorage.setItem(key, String(v));
      setValue(v);
    },
  ];
}

export default function App() {
  const [phase, setPhase] = useState<Phase>({ name: "intro" });
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fovDeg, setFovDeg] = useStored("stitch360.fov", 65);
  const [width, setWidth] = useStored("stitch360.width", 4096);

  const start = async () => {
    setError(null);
    setStarting(true);
    let stream: MediaStream | null = null;
    try {
      // iOS only asks for motion access from inside the tap, so this comes first.
      if (!(await requestMotionPermission())) throw new Error("Motion access was refused. It's needed to guide you: allow it in Safari's settings for this site and try again.");
      stream = await openCamera();
      const job = await stitchApi.create(fovDeg);
      // Keeps the screen in portrait where the browser allows it (mostly Android in fullscreen).
      const orientation = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
      void orientation?.lock?.("portrait").catch(() => {});
      setPhase({ name: "capture", stream, jobId: job.id });
    } catch (e) {
      stopCamera(stream);
      setError((e as Error).message);
    } finally {
      setStarting(false);
    }
  };

  const restart = useCallback(() => {
    setPhase((p) => {
      if (p.name === "capture") stopCamera(p.stream);
      if (p.name === "result") URL.revokeObjectURL(p.previewUrl);
      if (p.name !== "intro") void stitchApi.remove(p.jobId).catch(() => {});
      return { name: "intro" };
    });
  }, []);

  const finishCapture = useCallback((uploader: Uploader) => {
    setPhase((p) => {
      if (p.name !== "capture") return p;
      stopCamera(p.stream);
      return { name: "stitching", jobId: p.jobId, uploader };
    });
  }, []);

  const stitched = useCallback((result: StitchResult, previewUrl: string) => {
    setPhase((p) => (p.name === "stitching" ? { name: "result", jobId: p.jobId, result, previewUrl } : p));
  }, []);

  // Leaving mid-shoot: free the camera.
  useEffect(() => () => void (phase.name === "capture" && stopCamera(phase.stream)), [phase]);

  switch (phase.name) {
    case "intro":
      return <Intro fovDeg={fovDeg} setFovDeg={setFovDeg} width={width} setWidth={setWidth} starting={starting} error={error} onStart={start} />;
    case "capture":
      return <Capture stream={phase.stream} jobId={phase.jobId} fovDeg={fovDeg} onFinish={finishCapture} onCancel={restart} />;
    case "stitching":
      return <Stitching jobId={phase.jobId} uploader={phase.uploader} width={width} onDone={stitched} onRestart={restart} />;
    case "result":
      return <Result jobId={phase.jobId} result={phase.result} previewUrl={phase.previewUrl} onNew={restart} />;
  }
}

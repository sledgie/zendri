import { AlertCircle, CheckCircle2, ExternalLink, Images, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useApp } from "../../state/AppContext";
import { supabase } from "../../lib/supabase";
import { createGoogleSession, googleSessionStatus, startGoogleImport } from "../../lib/agent";
import { trackImport, useImportProgress } from "../../lib/imports";
import { currentGoogleToken, googleConfigured, loadGoogleScript, requestGoogleToken } from "../../lib/google";
import { Modal } from "../shared/Modal";
import { Button } from "../shared/Button";
import { ProgressBar } from "../shared/Controls";
import { pathString } from "../../utils/format";
import { errorMessage } from "../../utils/errorMessage";
import { cn } from "../../utils/cn";

type Phase = "connect" | "ready" | "picking" | "importing" | "done";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function homeroomToken() {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error("You're signed out. Please sign in again.");
  return data.session.access_token;
}

export function GoogleImportDialog() {
  const app = useApp();
  const [destId] = useState(app.currentFolderId);
  const dest = pathString(app.files, destId);
  const [phase, setPhase] = useState<Phase>(() => (currentGoogleToken() ? "ready" : "connect"));
  const [scriptReady, setScriptReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pickerUri, setPickerUri] = useState<string | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const progress = useImportProgress(jobId);
  const alive = useRef(true);
  const pickRun = useRef(0);

  useEffect(() => {
    alive.current = true;
    loadGoogleScript().then(() => alive.current && setScriptReady(true), (e) => alive.current && setError(errorMessage(e)));
    return () => {
      alive.current = false;
    };
  }, []);

  const connect = () => {
    setError(null);
    // Called straight from the click so the browser allows Google's sign-in window.
    requestGoogleToken().then(
      () => alive.current && setPhase("ready"),
      (e) => alive.current && setError(errorMessage(e))
    );
  };

  const pick = async () => {
    const run = ++pickRun.current;
    setError(null);
    const google = currentGoogleToken();
    if (!google) return setPhase("connect");
    // Open the window now, during the click, so pop-up blockers allow it; fill it in below.
    const win = window.open("", "_blank");
    try {
      const token = await homeroomToken();
      const session = await createGoogleSession(token, google);
      const uri = `${session.pickerUri.replace(/\/$/, "")}/autoclose`;
      setPickerUri(uri);
      if (win) win.location.href = uri;
      setPhase("picking");

      const deadline = Date.now() + session.timeoutMs;
      for (;;) {
        await wait(session.pollMs);
        if (!alive.current || run !== pickRun.current) return;
        if (Date.now() > deadline) throw new Error("Picking timed out. Choose photos again.");
        const { mediaItemsSet } = await googleSessionStatus(await homeroomToken(), google, session.id);
        if (mediaItemsSet) break;
      }
      const started = await startGoogleImport(await homeroomToken(), google, session.id, destId);
      if (!alive.current) return;
      trackImport(started.jobId, { id: started.jobId, total: started.total, imported: 0, skipped: 0, failed: [], current: [], finished: false, error: null });
      setJobId(started.jobId);
      setPhase("importing");
    } catch (e) {
      win?.close();
      if (!alive.current || run !== pickRun.current) return;
      const msg = errorMessage(e, "Something went wrong talking to Google Photos.");
      setError(msg);
      setPhase(/sign-in expired|Connect Google/i.test(msg) ? "connect" : "ready");
    }
  };

  const close = () => {
    if (phase === "importing") app.toast("Importing in the background. Keep Zendri Space open until it finishes; files appear as they arrive.", "info");
    app.closeDialog();
  };

  useEffect(() => {
    if (phase === "importing" && progress?.finished) setPhase("done");
  }, [phase, progress?.finished]);

  const handled = progress ? progress.imported + progress.skipped + progress.failed.length : 0;
  const ratio = progress?.total ? handled / progress.total : 0;

  return (
    <Modal
      title="Import from Google Photos"
      subtitle={`To ${dest}`}
      icon={Images}
      onClose={close}
      width={500}
      footer={
        phase === "done" ? (
          <Button variant="primary" onClick={app.closeDialog}>Done</Button>
        ) : phase === "importing" ? (
          <Button variant="primary" onClick={close}>Hide</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={close}>Cancel</Button>
            {phase === "connect" ? (
              <Button variant="primary" disabled={!scriptReady || !googleConfigured} onClick={connect}>
                {scriptReady ? "Connect Google account" : "Loading…"}
              </Button>
            ) : (
              <Button variant="primary" icon={phase === "picking" ? undefined : ExternalLink} disabled={phase === "picking"} onClick={() => void pick()}>
                {phase === "picking" ? "Waiting for your picks…" : "Choose photos"}
              </Button>
            )}
          </>
        )
      }
    >
      {!googleConfigured ? (
        <p className="text-[13.5px] text-ink-2">Google Photos import isn't set up yet: the app needs a Google Client ID (<code>VITE_GOOGLE_CLIENT_ID</code>).</p>
      ) : (
        <div className="space-y-3 text-[13.5px] text-ink-2">
          {(phase === "connect" || phase === "ready") && (
            <>
              <p>
                Pick photos and videos in Google Photos, and your home PC copies them into <span className="font-semibold text-ink">{dest}</span>. Your
                originals stay in Google Photos; delete them there yourself if you want them gone.
              </p>
              <ol className="list-decimal space-y-1 pl-5">
                <li className={cn(phase === "ready" && "text-ok")}>{phase === "ready" ? "Google account connected" : "Connect your Google account (read-only, only the photos you pick)"}</li>
                <li>Choose photos in the Google Photos window (up to 2,000 at a time)</li>
                <li>They're copied to your home drive at full quality</li>
              </ol>
            </>
          )}

          {phase === "picking" && (
            <div className="flex items-start gap-3 rounded-xl bg-subtle p-3.5">
              <Loader2 size={18} className="spin mt-0.5 shrink-0 text-brand" />
              <div>
                <p className="font-medium text-ink">Choose your photos in the Google Photos window, then press Done there.</p>
                {pickerUri && (
                  <a href={pickerUri} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-brand hover:underline">
                    Didn't open? Open Google Photos <ExternalLink size={13} />
                  </a>
                )}
              </div>
            </div>
          )}

          {(phase === "importing" || phase === "done") && progress && (
            <>
              <ProgressBar value={phase === "done" ? 1 : ratio} />
              <p className="tabular-nums">
                {phase === "done" ? "Finished: " : `Copying ${handled} of ${progress.total}… `}
                {progress.imported} copied{progress.skipped ? `, ${progress.skipped} already here` : ""}
                {progress.failed.length ? `, ${progress.failed.length} failed` : ""}
              </p>
              {phase === "importing" && progress.current.length > 0 && <p className="truncate text-[12.5px] text-ink-3">{progress.current.join(", ")}</p>}
              {phase === "done" && !progress.failed.length && !progress.error && (
                <p className="flex items-center gap-2 font-medium text-ok"><CheckCircle2 size={17} /> Everything is on your home drive.</p>
              )}
              {progress.error && <p className="text-danger">Stopped: {progress.error}</p>}
              {progress.failed.length > 0 && (
                <ul className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-line p-2 text-[12.5px]">
                  {progress.failed.map((f, i) => (
                    <li key={i} className="flex gap-2">
                      <AlertCircle size={14} className="mt-0.5 shrink-0 text-danger" />
                      <span className="min-w-0"><span className="font-medium text-ink">{f.name}</span>: {f.reason}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {error && (
            <p className="flex items-start gap-2 rounded-lg bg-danger-soft px-3 py-2 text-danger">
              <AlertCircle size={16} className="mt-0.5 shrink-0" /> {error}
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}

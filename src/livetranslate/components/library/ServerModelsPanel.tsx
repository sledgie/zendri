import { useState } from "react";
import { AlertTriangle, Check, Cpu, Download, ExternalLink, Mic, Languages, Trash2 } from "lucide-react";
import { useApp } from "../../state/AppContext";
import type { useServerModels } from "../../state/serverModels";
import { fmtBytes } from "../../lib/format";
import { cn } from "../../utils/cn";
import { Badge, Button, ProgressBar } from "../ui/primitives";

/** The real models on the Family Cloud server: install, progress, remove. */
export function ServerModelsPanel({ models }: { models: ReturnType<typeof useServerModels> }) {
  const app = useApp();
  const [busy, setBusy] = useState<string | null>(null);
  const { data, online, error } = models;

  const run = async (id: string, action: "install" | "remove") => {
    if (action === "remove") {
      const ok = await app.confirm({
        title: "Remove this model?",
        message: "Live subtitles stop working until it's installed again (a new download).",
        confirmLabel: "Remove",
        danger: true,
      });
      if (!ok) return;
    }
    setBusy(id);
    try {
      await models.act(id, action);
      if (action === "install") app.toast("Download started on the server", "info");
    } catch (err) {
      app.toast(err instanceof Error ? err.message : "That didn't work", "warning");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="mb-4 max-w-[980px] rounded-xl border border-stroke bg-panel p-4" data-testid="server-models">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="text-[13.5px] font-semibold text-ink">Models on the Family Cloud server</h2>
        {data && (
          <Badge tone={data.engine.state === "ready" ? "ok" : data.engine.state === "error" ? "danger" : "neutral"} dot icon={Cpu}>
            {data.engine.state === "ready"
              ? `Speech engine ready · ${data.engine.device === "cuda" ? "GPU" : "CPU"}`
              : data.engine.state === "error"
                ? "Speech engine error"
                : data.engine.state === "loading"
                  ? "Loading models…"
                  : data.engine.state === "not_installed"
                    ? "Not installed"
                    : "Loads when a session starts"}
          </Badge>
        )}
        {data && data.engine.state !== "ready" && data.models.every((m) => m.state === "installed") && (
          <Button size="xs" variant="secondary" onClick={() => void models.warmup().catch(() => {})}>
            Load now
          </Button>
        )}
      </div>
      {!online ? (
        <p className="text-[12px] text-ink-3">Sign in and connect to the server to manage its speech and translation models.</p>
      ) : !data ? (
        error ? <p className="text-[12px] text-warn">{error}</p> : <div className="skeleton h-16 w-full" />
      ) : (
        <>
          {data.engine.message && data.engine.state === "error" && <p className="mb-2 text-[11.5px] text-danger">{data.engine.message}</p>}
          <ul className="grid gap-3 md:grid-cols-2">
            {data.models.map((m) => {
              const Icon = m.kind === "speech" ? Mic : Languages;
              return (
                <li key={m.id} className="rounded-lg border border-stroke bg-well/50 p-3" data-testid={`model-${m.id}`}>
                  <div className="flex items-start gap-2.5">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent/12 text-accent">
                      <Icon className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[12.5px] font-semibold text-ink">{m.name}</p>
                      <p className="text-[11px] leading-snug text-ink-3">{m.description}</p>
                      <p className="mt-1 text-[10.5px] text-ink-3">
                        {fmtBytes(m.size_bytes)} · {m.license} ·{" "}
                        <a href={m.source} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-accent hover:underline">
                          source <ExternalLink className="size-2.5" />
                        </a>
                      </p>
                    </div>
                  </div>
                  <div className="mt-2.5 flex items-center gap-2">
                    {m.state === "downloading" ? (
                      <div className="flex-1 space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-accent">Downloading on the server</span>
                          <span className="mono text-ink-2">{Math.round((m.progress ?? 0) * 100)}%</span>
                        </div>
                        <ProgressBar value={(m.progress ?? 0) * 100} />
                      </div>
                    ) : m.state === "installed" ? (
                      <>
                        <span className="flex flex-1 items-center gap-1.5 text-[12px] font-medium text-ok">
                          <Check className="size-3.5" strokeWidth={2.4} /> Installed
                        </span>
                        <Button size="xs" variant="ghost" icon={Trash2} loading={busy === m.id} onClick={() => void run(m.id, "remove")}>
                          Remove
                        </Button>
                      </>
                    ) : (
                      <>
                        <span className={cn("flex flex-1 items-center gap-1.5 text-[12px]", m.state === "error" ? "text-danger" : "text-ink-3")}>
                          {m.state === "error" ? (
                            <>
                              <AlertTriangle className="size-3.5" /> {m.error ?? "Download failed"}
                            </>
                          ) : (
                            "Not installed"
                          )}
                        </span>
                        <Button size="xs" variant="primary" icon={Download} loading={busy === m.id} onClick={() => void run(m.id, "install")}>
                          {m.state === "error" ? "Retry" : "Install"}
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mt-2.5 text-[11px] text-ink-3">One speech model and one translation model serve every language below. Audio is processed on the server and never stored.</p>
        </>
      )}
    </section>
  );
}

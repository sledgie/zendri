import { useMemo, useState } from "react";
import { Check, Download, Languages, Mic, Search, Star, Target } from "lucide-react";
import type { Language } from "../types";
import { useApp } from "../state/AppContext";
import { LANGUAGES } from "../data/languages";
import { cn } from "../utils/cn";
import { Badge, Button, LangBadge, ProgressBar, Segmented } from "../components/ui/primitives";
import { ServerModelsPanel } from "../components/library/ServerModelsPanel";
import { useServerModels } from "../state/serverModels";

type Filter = "all" | "favorites" | "installed" | "available";

const SPEECH_LABEL: Record<Language["speech"], { label: string; dots: number; tone: string }> = {
  full: { label: "Full", dots: 3, tone: "text-ok" },
  limited: { label: "Limited", dots: 2, tone: "text-warn" },
  none: { label: "Unavailable", dots: 0, tone: "text-ink-3" },
};

export function LanguageLibraryPage() {
  const app = useApp();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  // With the server connected, install state is real: one shared speech + one translation model.
  const server = useServerModels();
  const real = server.data?.models ?? null;
  const realInstalled = !!real && real.every((m) => m.state === "installed");
  const realProgress = real?.some((m) => m.state === "downloading")
    ? Math.round((real.reduce((s, m) => s + (m.state === "installed" ? 1 : m.state === "downloading" ? m.progress ?? 0 : 0), 0) / real.length) * 100)
    : undefined;
  const installReal = async () => {
    try {
      for (const m of real ?? []) if (m.state === "not_installed" || m.state === "error") await server.act(m.id, "install");
      app.toast("Download started on the server", "info");
    } catch (err) {
      app.toast(err instanceof Error ? err.message : "Couldn't start the download", "warning");
    }
  };

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return LANGUAGES.filter((l) => {
      if (q && !(l.name.toLowerCase().includes(q) || l.native.toLowerCase().includes(q) || l.code.includes(q))) return false;
      if (filter === "favorites") return app.favoriteLangs.includes(l.code);
      if (filter === "installed") return real ? realInstalled : app.installedModels.includes(l.code);
      if (filter === "available") return real ? !realInstalled : !app.installedModels.includes(l.code);
      return true;
    }).sort((a, b) => Number(app.favoriteLangs.includes(b.code)) - Number(app.favoriteLangs.includes(a.code)));
  }, [query, filter, app.favoriteLangs, app.installedModels, real, realInstalled]);

  const installed = app.installedModels.length;
  const ready = LANGUAGES.filter((l) => l.availability === "ready").length;
  const defaultTarget = app.prefs.general.defaultTarget;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-stroke px-4 py-2.5">
        <div className="flex h-8 w-64 items-center gap-2 rounded-lg border border-stroke bg-well px-2.5 focus-within:border-accent/60">
          <Search className="size-3.5 text-ink-3" strokeWidth={2} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search languages…" aria-label="Search languages" className="min-w-0 flex-1 bg-transparent text-[12.5px] outline-none placeholder:text-ink-3" />
        </div>
        <Segmented<Filter>
          size="sm"
          ariaLabel="Filter languages"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "All" },
            { value: "favorites", label: "Favourites", icon: Star },
            { value: "installed", label: "Installed" },
            { value: "available", label: "Not installed" },
          ]}
        />
        <div className="ml-auto hidden items-center gap-4 text-[11.5px] text-ink-3 lg:flex">
          <span><strong className="mono text-ink">{real ? real.filter((m) => m.state === "installed").length : installed}</strong> models installed</span>
          <span><strong className="mono text-ink">{ready}</strong> language pairs ready</span>
          <span><strong className="mono text-ink">{app.favoriteLangs.length}</strong> favourites</span>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-4">
        <ServerModelsPanel models={server} />
        <div className="min-w-[980px] overflow-hidden rounded-xl border border-stroke bg-panel">
          <div className="grid grid-cols-[32px_minmax(200px,1.5fr)_120px_120px_170px_130px_80px_170px] gap-3 border-b border-stroke bg-mica/70 px-3 py-2 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-ink-3">
            <span />
            <span>Language</span>
            <span>Availability</span>
            <span>Speech recognition</span>
            <span>Translation model</span>
            <span>Model size</span>
            <span>Quality</span>
            <span className="text-right">Action</span>
          </div>

          {rows.length === 0 && <p className="px-4 py-10 text-center text-[12.5px] text-ink-3">No languages match this search.</p>}

          <ul className="divide-y divide-stroke/60">
            {rows.map((l) => {
              const isInstalled = real ? realInstalled : app.installedModels.includes(l.code);
              const dl = real ? realProgress : app.downloads[l.code];
              const fav = app.favoriteLangs.includes(l.code);
              const speech = SPEECH_LABEL[l.speech];
              const isDefault = defaultTarget === l.code;
              return (
                <li key={l.code} className="group/lang grid grid-cols-[32px_minmax(200px,1.5fr)_120px_120px_170px_130px_80px_170px] items-center gap-3 px-3 py-2.5 transition-colors hover:bg-hover/50">
                  <button
                    type="button"
                    onClick={() => app.toggleFavoriteLang(l.code)}
                    aria-pressed={fav}
                    aria-label={fav ? `Remove ${l.name} from favourites` : `Add ${l.name} to favourites`}
                    className="flex size-7 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-hover hover:text-gold"
                  >
                    <Star className={cn("size-4 transition-transform active:scale-75", fav && "fill-gold text-gold")} strokeWidth={1.8} />
                  </button>

                  <div className="flex min-w-0 items-center gap-2.5">
                    <LangBadge code={l.code} />
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 truncate text-[13px] font-semibold text-ink">
                        {l.name}
                        {isDefault && <Badge tone="gold">Default target</Badge>}
                      </p>
                      <p className="truncate text-[11.5px] text-ink-3">
                        <span className="text-ink-2">{l.native}</span> · {l.note}
                      </p>
                    </div>
                  </div>

                  <div>
                    <Badge tone={l.availability === "ready" ? "ok" : "warn"} dot>
                      {l.availability === "ready" ? "Ready" : "Preview"}
                    </Badge>
                  </div>

                  <div className="flex items-center gap-2">
                    <Mic className={cn("size-3.5", speech.tone)} strokeWidth={2} />
                    <span className={cn("text-[12px] font-medium", speech.tone)}>{speech.label}</span>
                    <span className="flex gap-0.5">
                      {[1, 2, 3].map((n) => (
                        <span key={n} className={cn("h-2 w-1 rounded-sm", n <= speech.dots ? "bg-current" : "bg-ink/12", speech.tone)} />
                      ))}
                    </span>
                  </div>

                  <div className="min-w-0">
                    {dl !== undefined ? (
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-accent">Downloading</span>
                          <span className="mono text-ink-2">{dl}%</span>
                        </div>
                        <ProgressBar value={dl} />
                      </div>
                    ) : isInstalled ? (
                      <span className="flex items-center gap-1.5 text-[12px] font-medium text-ok">
                        <Check className="size-3.5" strokeWidth={2.4} /> Installed
                      </span>
                    ) : (
                      <span className="text-[12px] text-ink-3">Not installed</span>
                    )}
                  </div>

                  <span className="mono text-[12px] text-ink-2">{real ? "Shared" : l.modelSize}</span>

                  <span className="flex gap-0.5" aria-label={`Quality ${l.quality} of 5`}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <span key={n} className={cn("h-3 w-1 rounded-sm", n <= l.quality ? "bg-accent" : "bg-ink/12")} />
                    ))}
                  </span>

                  <div className="flex justify-end">
                    {dl !== undefined ? (
                      <Button size="sm" variant="secondary" disabled>
                        Installing…
                      </Button>
                    ) : !isInstalled ? (
                      <Button size="sm" variant="secondary" icon={Download} onClick={() => (real ? void installReal() : app.installModel(l.code))}>
                        Install
                      </Button>
                    ) : isDefault ? (
                      <Button size="sm" variant="ghost" icon={Check} disabled>
                        In use
                      </Button>
                    ) : (
                      <Button size="sm" variant="subtle" icon={Target} onClick={() => {
                        app.updatePrefs("general", { defaultTarget: l.code });
                        app.toast(`${l.name} is now the default target language`, "success");
                      }}>
                        Use as target
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="mt-4 grid max-w-[980px] gap-3 md:grid-cols-3">
          {[
            { icon: Languages, title: "Translation models", text: "NLLB-200 on the server translates between every language here directly, without going through English." },
            { icon: Mic, title: "Speech recognition", text: "Full support covers the widest range of accents. Limited support works best with clear, single-speaker audio." },
            { icon: Target, title: "Default target", text: "Pick the language subtitles should be translated into. You can change it for any session." },
          ].map((c) => (
            <div key={c.title} className="flex gap-3 rounded-xl border border-stroke bg-panel p-4">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent/12 text-accent">
                <c.icon className="size-4" strokeWidth={1.9} />
              </span>
              <div>
                <p className="text-[12.5px] font-semibold text-ink">{c.title}</p>
                <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink-3">{c.text}</p>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[11px] text-ink-3">
          {real ? "Install state is read from the server. Availability and quality ratings are estimates." : "Not connected to the server: model sizes, availability and install state shown here are examples."}
        </p>
      </div>
    </div>
  );
}

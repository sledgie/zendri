import { useMemo, useState, type KeyboardEvent } from "react";
import { ArrowLeft, Clock, Eye, Languages, Lock, Maximize2, Play, Search, ShieldAlert, Captions } from "lucide-react";
import { useApp } from "../../../state/AppContext";
import { useSession } from "../../../state/SessionContext";
import { getMedia, MEDIA } from "../../../data/media";
import { CATALOG, SLUG_MEDIA, type SiteDef } from "../../../data/web";
import { fmtClock, fmtRelative } from "../../../lib/format";
import { cn } from "../../../utils/cn";
import { Badge, Button, LangBadge } from "../../../components/ui/primitives";
import { VideoPlayer } from "../../../components/player/VideoPlayer";
import { useTranslateThis } from "../useTranslateThis";
import { FavLetter } from "../BrowserChrome";

/** Shared header for the simulated streaming services. */
export function SiteTopBar({ site, query, onQuery }: { site: SiteDef; query?: string; onQuery?: (q: string) => void }) {
  const app = useApp();
  const tab = app.activeTab;
  return (
    <header className="sticky top-0 z-10 flex h-13 shrink-0 items-center gap-4 border-b border-white/8 bg-[#0d1117]/95 px-5 py-2.5 backdrop-blur">
      <button type="button" onClick={() => app.navigateTab(tab.id, `https://${site.host}/`)} className="flex items-center gap-2.5">
        <span className="flex size-7 items-center justify-center rounded-lg text-[12px] font-bold text-canvas" style={{ background: site.color }}>
          {site.letter}
        </span>
        <span className="text-[15px] font-bold tracking-tight text-white">{site.name}</span>
      </button>
      <div className="ml-auto flex h-8 w-72 max-w-[45%] items-center gap-2 rounded-full bg-white/8 px-3 ring-1 ring-inset ring-white/5 focus-within:ring-accent/50">
        <Search className="size-3.5 text-white/45" strokeWidth={2} />
        <input
          value={query ?? ""}
          onChange={(e) => onQuery?.(e.target.value)}
          onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
            if (e.key === "Enter" && !onQuery) app.navigateTab(tab.id, `https://${site.host}/`);
          }}
          placeholder={`Search ${site.name}`}
          aria-label={`Search ${site.name}`}
          className="min-w-0 flex-1 bg-transparent text-[12.5px] text-white outline-none placeholder:text-white/40"
        />
      </div>
    </header>
  );
}

function VideoCard({ slug, host }: { slug: string; host: string }) {
  const app = useApp();
  const tab = app.activeTab;
  const mediaId = SLUG_MEDIA[slug];
  const m = getMedia(mediaId);
  const entry = CATALOG.find((c) => c.slug === slug);
  if (!m || !entry) return null;
  const hasTr = m.tracks.some((t) => t.kind === "translated" || t.kind === "external");
  return (
    <button type="button" onClick={() => app.navigateTab(tab.id, `https://${host}/watch/${slug}`)} className="group/card min-w-0 text-left">
      <div className="relative aspect-video overflow-hidden rounded-lg bg-black ring-1 ring-white/6">
        <img src={m.thumbnail} alt="" className="size-full object-cover transition-transform duration-500 group-hover/card:scale-[1.04]" />
        <span className="absolute left-2 top-2 flex items-center gap-1 rounded bg-black/65 px-1.5 py-0.5 text-[10.5px] font-semibold text-white">
          <LangBadge code={m.sourceLang} className="bg-white/15 text-white ring-0" /> Speech
        </span>
        {hasTr && (
          <span className="absolute left-2 top-8 flex items-center gap-1 rounded bg-accent/85 px-1.5 py-0.5 text-[10px] font-semibold text-accent-ink">
            <Captions className="size-3" /> Subs
          </span>
        )}
        <span className="mono absolute bottom-2 right-2 rounded bg-black/75 px-1.5 py-0.5 text-[11px] text-white">{fmtClock(m.durationSec)}</span>
        <span className="absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition-all duration-200 group-hover/card:bg-black/25 group-hover/card:opacity-100">
          <span className="flex size-11 items-center justify-center rounded-full bg-white/90 text-black shadow-xl">
            <Play className="size-5 translate-x-px fill-black" strokeWidth={1.5} />
          </span>
        </span>
      </div>
      <p className="mt-2.5 line-clamp-2 text-[13px] font-semibold leading-snug text-white/92 group-hover/card:text-white">{m.title}</p>
      <p className="mt-1 truncate text-[11.5px] text-white/50">
        {m.channel} · {entry.views} views · {entry.age}
      </p>
    </button>
  );
}

export function StreamHome({ site }: { site: SiteDef }) {
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<string>("All");
  const items = CATALOG.filter((c) => c.host === site.host);
  const categories = ["All", ...Array.from(new Set(items.map((i) => i.category)))];
  const filtered = items.filter(
    (i) =>
      (cat === "All" || i.category === cat) &&
      (!query || (getMedia(SLUG_MEDIA[i.slug])?.title ?? "").toLowerCase().includes(query.toLowerCase())),
  );
  const featured = items.find((i) => i.slug === "shinjuku-night") ?? items[0];
  const featuredMedia = featured ? getMedia(SLUG_MEDIA[featured.slug]) : null;
  const app = useApp();
  const tab = app.activeTab;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-[#0d1117] text-white">
      <SiteTopBar site={site} query={query} onQuery={setQuery} />
      <div className="mx-auto max-w-[1180px] space-y-7 p-5">
        {featuredMedia && featured && (
          <section className="grid gap-5 overflow-hidden rounded-2xl bg-white/[0.03] ring-1 ring-white/6 md:grid-cols-[1.4fr_1fr]">
            <div className="relative aspect-video overflow-hidden bg-black md:aspect-auto">
              <img src={featuredMedia.thumbnail} alt="" className="size-full object-cover opacity-90" />
              <div className="absolute inset-0 bg-gradient-to-r from-transparent to-[#0d1117]/50" />
              <button
                type="button"
                onClick={() => app.navigateTab(tab.id, `https://${site.host}/watch/${featured.slug}`)}
                className="absolute bottom-4 left-4 flex h-10 items-center gap-2 rounded-full bg-white px-5 text-[13px] font-semibold text-black shadow-xl transition-transform hover:scale-105"
              >
                <Play className="size-4 fill-black" /> Watch now
              </button>
            </div>
            <div className="flex flex-col justify-center gap-3 p-6">
              <Badge tone="accent" className="w-fit">Featured · {featuredMedia.sourceLang.toUpperCase()} speech</Badge>
              <h2 className="text-[20px] font-bold leading-tight tracking-tight">{featuredMedia.title}</h2>
              <p className="text-[12.5px] leading-relaxed text-white/60">{featuredMedia.description}</p>
              <p className="flex items-center gap-3 text-[11.5px] text-white/45">
                <span className="flex items-center gap-1"><Clock className="size-3" /> {fmtClock(featuredMedia.durationSec)}</span>
                <span className="flex items-center gap-1"><Eye className="size-3" /> {featured.views}</span>
                <span>{featured.age}</span>
              </p>
            </div>
          </section>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {categories.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCat(c)}
              aria-pressed={cat === c}
              className={cn(
                "h-8 rounded-full px-3.5 text-[12px] font-medium transition-colors",
                cat === c ? "bg-white text-black" : "bg-white/8 text-white/75 hover:bg-white/14 hover:text-white",
              )}
            >
              {c}
            </button>
          ))}
          <span className="ml-auto text-[11.5px] text-white/40">{filtered.length} videos</span>
        </div>

        <div className="grid grid-cols-2 gap-x-5 gap-y-7 xl:grid-cols-3">
          {filtered.map((i) => (
            <VideoCard key={i.slug} slug={i.slug} host={site.host} />
          ))}
        </div>
        {filtered.length === 0 && <p className="py-12 text-center text-[13px] text-white/50">No videos match “{query}”.</p>}
      </div>
    </div>
  );
}

/** Watch page: the browser's embedded player with the "Translate This Video" entry point. */
export function StreamWatch({ site, slug, mediaId }: { site: SiteDef; slug: string; mediaId: string | null }) {
  const app = useApp();
  const session = useSession();
  const translateThis = useTranslateThis();
  const tab = app.activeTab;
  const media = getMedia(mediaId);
  const entry = CATALOG.find((c) => c.slug === slug);
  const index = app.tabs.findIndex((t) => t.id === tab.id) + 1;
  const related = useMemo(() => CATALOG.filter((c) => c.host === site.host && c.slug !== slug).slice(0, 6), [site.host, slug]);

  if (!media) {
    return (
      <div className="flex min-h-0 flex-1 flex-col bg-[#0d1117] text-white">
        <SiteTopBar site={site} />
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
          <ShieldAlert className="size-8 text-warn" />
          <p className="text-[15px] font-semibold">This video is unavailable</p>
          <p className="max-w-sm text-[12.5px] text-white/55">The page responded, but no playable stream was found for “{slug}”.</p>
          <Button variant="secondary" icon={ArrowLeft} onClick={() => app.navigateTab(tab.id, `https://${site.host}/`)}>
            Back to {site.name}
          </Button>
        </div>
      </div>
    );
  }

  const source = { type: "browser" as const, origin: `${site.name} · Tab ${index}`, tabId: tab.id, host: site.host };
  const running = session.status !== "idle" && session.media?.id === media.id && session.source?.tabId === tab.id;
  const tracks = media.tracks.map((t) => t.label).join(" · ");

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-[#0d1117] text-white">
      <SiteTopBar site={site} />
      <div className="mx-auto max-w-[1180px] p-5">
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0 space-y-4">
            <div className="relative aspect-video overflow-hidden rounded-xl bg-black ring-1 ring-white/8">
              <VideoPlayer
                media={media}
                source={source}
                className="size-full"
                embedded
                onToggleMaximize={() => app.setVideoExpanded(true)}
                topLeft={
                  <Badge tone="neutral" className="h-6 bg-black/50 px-2 text-[11px] text-white/90 backdrop-blur">
                    {site.name} · embedded
                  </Badge>
                }
              />
            </div>

            <div className="flex flex-wrap items-center gap-3 rounded-xl bg-white/[0.04] px-4 py-3 ring-1 ring-white/6">
              <span className="flex size-9 items-center justify-center rounded-lg bg-accent/14 text-accent">
                <Languages className="size-4.5" strokeWidth={2} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] font-semibold">Speech in {media.sourceLang === "ja" ? "Japanese" : media.sourceLang === "ko" ? "Korean" : media.sourceLang === "fr" ? "French" : media.sourceLang === "zh" ? "Mandarin" : media.sourceLang === "es" ? "Spanish" : media.sourceLang === "de" ? "German" : media.sourceLang.toUpperCase()} detected</p>
                <p className="truncate text-[11.5px] text-white/50">Subtitle tracks on this page: {tracks}</p>
              </div>
              {running ? (
                <Badge tone="live" dot>Live subtitles on</Badge>
              ) : (
                <Button variant="primary" icon={Languages} onClick={() => void translateThis(media, tab.id)}>
                  Translate This Video
                </Button>
              )}
              <Button variant="secondary" icon={Maximize2} onClick={() => app.setVideoExpanded(true)}>
                Expand video
              </Button>
            </div>

            <div>
              <h1 className="text-[18px] font-bold leading-snug tracking-tight">{media.title}</h1>
              <p className="mt-1 text-[12px] text-white/50">
                {media.channel}
                {entry && <> · {entry.views} views · {entry.age}</>}
              </p>
              <p className="mt-3 text-[13px] leading-relaxed text-white/70">{media.description}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {media.tags.map((t) => (
                  <span key={t} className="rounded-full bg-white/8 px-2.5 py-1 text-[11px] text-white/60">#{t}</span>
                ))}
              </div>
            </div>
          </div>

          <aside className="space-y-3">
            <h2 className="text-[13px] font-semibold text-white/85">Up next</h2>
            {related.map((r) => {
              const m = getMedia(SLUG_MEDIA[r.slug]);
              if (!m) return null;
              return (
                <button
                  key={r.slug}
                  type="button"
                  onClick={() => app.navigateTab(tab.id, `https://${site.host}/watch/${r.slug}`)}
                  className="flex w-full gap-3 rounded-lg p-1.5 text-left transition-colors hover:bg-white/6"
                >
                  <span className="relative block w-32 shrink-0 overflow-hidden rounded-md bg-black">
                    <img src={m.thumbnail} alt="" className="aspect-video w-full object-cover" />
                    <span className="mono absolute bottom-1 right-1 rounded bg-black/75 px-1 text-[10px]">{fmtClock(m.durationSec)}</span>
                  </span>
                  <span className="min-w-0">
                    <span className="line-clamp-2 text-[12px] font-medium leading-snug text-white/90">{m.title}</span>
                    <span className="mt-1 block truncate text-[10.5px] text-white/45">{m.channel}</span>
                  </span>
                </button>
              );
            })}
          </aside>
        </div>
      </div>
    </div>
  );
}

/** A DRM-protected title: the app says clearly why it can't translate this one. */
export function ProtectedPage({ site }: { site: SiteDef }) {
  const app = useApp();
  const tab = app.activeTab;
  const backdrop = MEDIA.find((m) => m.id === "v-shinjuku")?.thumbnail;
  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-y-auto bg-[#0b0e13] text-white">
      {backdrop && <img src={backdrop} alt="" className="absolute inset-0 size-full object-cover opacity-[0.12] blur-sm" />}
      <div className="relative flex min-h-0 flex-1 flex-col">
        <SiteTopBar site={site} />
        <div className="flex flex-1 items-center justify-center p-8">
          <div className="max-w-lg space-y-5 rounded-2xl border border-white/10 bg-black/45 p-7 backdrop-blur-md">
            <div className="flex items-center gap-3">
              <span className="flex size-11 items-center justify-center rounded-xl bg-white/10">
                <Lock className="size-5 text-white/80" strokeWidth={1.8} />
              </span>
              <div>
                <p className="text-[15px] font-semibold">Protected playback</p>
                <p className="text-[12px] text-white/55">Premier Drama · Season 2, Episode 4</p>
              </div>
            </div>
            <p className="text-[12.5px] leading-relaxed text-white/75">
              VaultTV uses DRM-protected playback for this title. Live Translate doesn't capture, decode or work around protected streams, so live subtitles aren't available here.
            </p>
            <div className="rounded-lg bg-white/5 p-3 text-[12px] text-white/60">
              <p className="font-medium text-white/80">What you can do</p>
              <ul className="mt-1.5 list-disc space-y-1 pl-4">
                <li>Watch the title in the site's own player.</li>
                <li>Translate a title with an open subtitle track, such as on KoiStream.</li>
              </ul>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" icon={ArrowLeft} onClick={() => app.traverseTab(tab.id, -1)}>
                Go back
              </Button>
              <Button variant="primary" onClick={() => app.navigateTab(tab.id, "https://koistream.tv/")}>
                <FavLetter color="#e56f6f" letter="K" /> Browse KoiStream
              </Button>
            </div>
            <p className="flex items-center gap-1.5 text-[10.5px] text-white/40">
              <Clock className="size-3" /> Compatibility is simulated for Stage 1. Checked {fmtRelative(new Date(Date.now() - 3600_000).toISOString())}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

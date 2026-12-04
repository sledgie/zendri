import { useState, type FormEvent } from "react";
import { ArrowRight, Clock, Globe, Home, RefreshCw, Search, Star, WifiOff, Newspaper, History, Lock } from "lucide-react";
import { useApp } from "../../../state/AppContext";
import { useSession } from "../../../state/SessionContext";
import { NEW_TAB_QUICK_LINKS, displayUrl, searchResults, searchUrl, siteByHost, SEARCH_ENGINES, type SearchEngineId } from "../../../data/web";
import { MEDIA, getMedia } from "../../../data/media";
import { fmtRelative } from "../../../lib/format";
import { Badge, Button, EmptyState } from "../../../components/ui/primitives";
import { VideoPlayer } from "../../../components/player/VideoPlayer";
import { FavLetter } from "../BrowserChrome";
import { useTranslateThis } from "../useTranslateThis";

/* ───────────────── New tab ───────────────── */

export function NewTabPage() {
  const app = useApp();
  const tab = app.activeTab;
  const [q, setQ] = useState("");
  const engine = app.prefs.browser.searchEngine as SearchEngineId;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const recent = app.browserHistory.slice(0, 4);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (q.trim()) app.navigateTab(tab.id, q.trim());
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-canvas">
      <div className="mx-auto flex max-w-[780px] flex-col items-center px-6 py-14">
        <p className="text-[12.5px] text-ink-3">{greeting} · Family browser</p>
        <h2 className="mt-1 text-[26px] font-semibold tracking-tight text-ink">Where to next?</h2>

        <form onSubmit={onSubmit} className="mt-6 flex h-12 w-full max-w-[560px] items-center gap-3 rounded-full border border-stroke-strong bg-panel px-4 shadow-xl shadow-black/25 transition-colors focus-within:border-accent/60">
          <Search className="size-4 text-ink-3" strokeWidth={2} />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={`Search with ${SEARCH_ENGINES[engine].name} or type a web address`}
            aria-label="Search or enter address"
            className="min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-3"
          />
          <Button type="submit" size="sm" variant="primary" className="rounded-full">
            Go
          </Button>
        </form>

        <div className="mt-9 grid w-full grid-cols-2 gap-3 md:grid-cols-4">
          {NEW_TAB_QUICK_LINKS.map((l) => (
            <button
              key={l.url}
              type="button"
              onClick={() => app.navigateTab(tab.id, l.url)}
              className="group/tile flex flex-col items-start gap-3 rounded-xl border border-stroke bg-panel p-4 text-left transition-all hover:-translate-y-px hover:border-stroke-strong hover:bg-raised"
            >
              <FavLetter color={l.color} letter={l.letter} />
              <span className="text-[12.5px] font-semibold text-ink">{l.title}</span>
              <span className="truncate text-[11px] text-ink-3">{displayUrl(l.url).split("/")[0]}</span>
            </button>
          ))}
        </div>

        <div className="mt-9 grid w-full gap-6 md:grid-cols-2">
          <section>
            <h3 className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-3">
              <Star className="size-3" /> Bookmarks
            </h3>
            <div className="space-y-1">
              {app.bookmarks.length === 0 && <p className="text-[12px] text-ink-3">No bookmarks yet.</p>}
              {app.bookmarks.map((b) => (
                <button key={b.id} type="button" onClick={() => app.navigateTab(tab.id, b.url)} className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[12.5px] text-ink-2 hover:bg-hover hover:text-ink">
                  <Globe className="size-3.5 shrink-0 text-ink-3" />
                  <span className="truncate">{b.title}</span>
                </button>
              ))}
            </div>
          </section>
          <section>
            <h3 className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-3">
              <History className="size-3" /> Recently visited
            </h3>
            <div className="space-y-1">
              {recent.length === 0 && <p className="text-[12px] text-ink-3">Pages you visit appear here.</p>}
              {recent.map((h) => (
                <button key={h.id} type="button" onClick={() => app.navigateTab(tab.id, h.url)} className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-hover">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] text-ink-2">{h.title}</span>
                    <span className="block truncate text-[10.5px] text-ink-3">{displayUrl(h.url)}</span>
                  </span>
                  <span className="shrink-0 text-[10.5px] text-ink-3">{fmtRelative(h.at)}</span>
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

/* ───────────────── Search results (Nimbus Search) ───────────────── */

export function SearchPage({ query }: { query: string }) {
  const app = useApp();
  const tab = app.activeTab;
  const engine = app.prefs.browser.searchEngine as SearchEngineId;
  const [q, setQ] = useState(query);
  const results = searchResults(query);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-white text-[#202124]">
      <div className="sticky top-0 z-10 flex items-center gap-5 border-b border-[#e8eaed] bg-white px-6 py-3">
        <span className="flex items-center gap-1.5 text-[16px] font-bold tracking-tight text-[#1a73e8]">
          <Search className="size-4" strokeWidth={2.5} /> {SEARCH_ENGINES[engine].name}
        </span>
        <form
          className="flex h-9 max-w-[580px] flex-1 items-center gap-2 rounded-full border border-[#dfe1e5] px-4 shadow-sm focus-within:shadow-md"
          onSubmit={(e) => {
            e.preventDefault();
            if (q.trim()) app.navigateTab(tab.id, searchUrl(q.trim(), engine));
          }}
        >
          <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" className="min-w-0 flex-1 bg-transparent text-[13.5px] text-[#202124] outline-none" />
        </form>
      </div>
      <div className="mx-auto max-w-[640px] space-y-6 px-6 py-5">
        <p className="text-[12px] text-[#70757a]">About {results.length} results for “{query}”</p>
        {results.length === 0 && (
          <div className="py-10 text-center">
            <p className="text-[15px] font-medium">No results for “{query}”</p>
            <p className="mt-1 text-[13px] text-[#70757a]">Try a shorter phrase, or check the spelling. Try “tea ceremony”, “shinjuku” or “paris”.</p>
          </div>
        )}
        {results.map((r) => {
          const site = siteByHost(r.host);
          return (
            <article key={r.url} className="space-y-1">
              <div className="flex items-center gap-2 text-[12px] text-[#202124]">
                {site ? <FavLetter color={site.color} letter={site.letter} /> : <Globe className="size-3.5 text-[#70757a]" />}
                <span className="truncate text-[#4d5156]">{r.url.replace(/^https:\/\//, "").replace(/\/$/, "")}</span>
              </div>
              <button type="button" onClick={() => app.navigateTab(tab.id, r.url)} className="block text-left text-[17px] leading-snug text-[#1a0dab] hover:underline">
                {r.title}
              </button>
              <p className="text-[13px] leading-relaxed text-[#4d5156]">{r.snippet}</p>
            </article>
          );
        })}
      </div>
    </div>
  );
}

/* ───────────────── Article with embedded video (Kyoto Guide) ───────────────── */

export function ArticlePage() {
  const app = useApp();
  const session = useSession();
  const translateThis = useTranslateThis();
  const tab = app.activeTab;
  const media = getMedia("v-kyoto-tea")!;
  const index = app.tabs.findIndex((t) => t.id === tab.id) + 1;
  const running = session.status !== "idle" && session.media?.id === media.id && session.source?.tabId === tab.id;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-[#fbf8f3] text-[#2a2620]">
      <header className="sticky top-0 z-10 flex h-12 items-center gap-6 border-b border-[#e8e0d2] bg-[#fbf8f3]/95 px-6 backdrop-blur">
        <span className="flex items-center gap-2 font-serif text-[15px] font-semibold tracking-tight">
          <span className="flex size-6 items-center justify-center rounded-md bg-[#b8862f] text-[11px] text-white">京</span>
          Kyoto Guide
        </span>
        <nav className="hidden gap-4 text-[12.5px] text-[#6b6356] md:flex">
          <button type="button" onClick={() => app.navigateTab(tab.id, "https://kyoto-guide.org/tea-ceremony")} className="font-medium text-[#2a2620]">Culture</button>
          <span>Temples</span>
          <span>Food</span>
          <span>Seasons</span>
        </nav>
      </header>

      <article className="mx-auto max-w-[720px] space-y-6 px-6 py-10">
        <div className="space-y-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#b8862f]">Culture · 6 min read</p>
          <h1 className="font-serif text-[32px] leading-tight tracking-tight">Tea ceremony explained</h1>
          <p className="font-serif text-[16px] text-[#6b6356]">茶道 · Chadō, the way of tea, and why every movement matters.</p>
          <p className="text-[12px] text-[#8a8170]">By Hana Sato · Updated {fmtRelative(new Date(Date.now() - 86_400_000 * 3).toISOString())}</p>
        </div>

        <img src="https://images.pexels.com/photos/31218428/pexels-photo-31218428.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200" alt="Sunlit traditional tea house interior" className="aspect-[16/9] w-full rounded-xl object-cover" />

        <p className="text-[15px] leading-[1.75] text-[#3a342a]">
          A tea ceremony in Kyoto is less about the drink than about attention. The host prepares matcha in a quiet room, and each guest receives the bowl with a turn so the finest side is never touched first.
        </p>

        <section className="space-y-3 rounded-xl border border-[#e8e0d2] bg-white p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[13px] font-semibold text-[#2a2620]">Watch: a morning with the masters</p>
              <p className="text-[11.5px] text-[#8a8170]">Japanese speech · 2:48 · embedded video</p>
            </div>
            {running ? (
              <Badge tone="live" dot>Live subtitles on</Badge>
            ) : (
              <Button variant="primary" size="sm" onClick={() => void translateThis(media, tab.id)}>
                Translate This Video
              </Button>
            )}
          </div>
          <div className="relative aspect-video overflow-hidden rounded-lg bg-black">
            <VideoPlayer
              media={media}
              source={{ type: "browser", origin: `Kyoto Guide · Tab ${index}`, tabId: tab.id, host: "kyoto-guide.org" }}
              className="size-full"
              embedded
              onToggleMaximize={() => app.setVideoExpanded(true)}
            />
          </div>
        </section>

        <p className="text-[15px] leading-[1.75] text-[#3a342a]">
          Guests begin with a small sweet, a seasonal wagashi, so the bitterness of the tea is balanced. In the film above, the master explains why the garden moss and stones matter as much as the bowl.
        </p>
        <p className="font-serif text-[18px] italic text-[#6b6356]">「一期一会」 — one time, one meeting.</p>
        <p className="text-[12.5px] text-[#8a8170]">Related: Kimono basics · Seasonal sweets of Kyoto · Temple gardens in autumn</p>
      </article>
    </div>
  );
}

/* ───────────────── News (Daily Brief) ───────────────── */

const STORIES = [
  { title: "City rail network adds overnight service on weekends", tag: "Transport", img: "https://images.pexels.com/photos/16188791/pexels-photo-16188791.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200" },
  { title: "Cultural festival draws record crowds to the old town", tag: "Culture", img: "https://images.pexels.com/photos/3871071/pexels-photo-3871071.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200" },
  { title: "Tech firms unveil new translation tools for travellers", tag: "Technology", img: "https://images.pexels.com/photos/1727627/pexels-photo-1727627.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200" },
  { title: "Markets reopen with extended hours for the holiday season", tag: "Business", img: "https://images.pexels.com/photos/37813475/pexels-photo-37813475.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200" },
  { title: "Museums plan a summer of free family programmes", tag: "Lifestyle", img: "https://images.pexels.com/photos/14707452/pexels-photo-14707452.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200" },
];

export function NewsPage() {
  const app = useApp();
  const tab = app.activeTab;
  const [first, ...rest] = STORIES;
  const search = (headline: string) => app.navigateTab(tab.id, searchUrl(headline, app.prefs.browser.searchEngine as SearchEngineId));
  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-white text-[#1d2530]">
      <header className="sticky top-0 z-10 flex h-12 items-center gap-6 border-b border-[#e6e9ef] bg-white px-6">
        <span className="flex items-center gap-2 text-[15px] font-extrabold tracking-tight">
          <span className="flex size-6 items-center justify-center rounded bg-[#6b9bef] text-white"><Newspaper className="size-3.5" /></span>
          Daily Brief
        </span>
        <nav className="hidden gap-4 text-[12.5px] text-[#55606f] md:flex">
          {["World", "Business", "Culture", "Tech"].map((s) => (
            <button key={s} type="button" onClick={() => search(`${s} news today`)} className="hover:text-[#1d2530]">{s}</button>
          ))}
        </nav>
        <span className="ml-auto flex items-center gap-1 text-[11px] text-[#8a94a3]"><RefreshCw className="size-3" /> Updated 12 min ago</span>
      </header>

      <div className="mx-auto grid max-w-[980px] gap-6 p-6 lg:grid-cols-[1.3fr_1fr]">
        <button type="button" onClick={() => search(first.title)} className="group/hero space-y-3 text-left">
          <img src={first.img} alt="" className="aspect-[16/10] w-full rounded-xl object-cover" />
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#6b9bef]">{first.tag}</span>
          <h1 className="text-[24px] font-bold leading-tight group-hover/hero:underline">{first.title}</h1>
          <p className="text-[13.5px] leading-relaxed text-[#55606f]">Commuters can expect later trains on Saturday nights as operators test a new schedule.</p>
        </button>
        <div className="divide-y divide-[#eceff4]">
          {rest.map((s) => (
            <button key={s.title} type="button" onClick={() => search(s.title)} className="group/story flex w-full gap-3 py-3.5 text-left first:pt-0">
              <img src={s.img} alt="" className="aspect-[4/3] w-24 shrink-0 rounded-lg object-cover" />
              <span className="min-w-0">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#6b9bef]">{s.tag}</span>
                <span className="mt-0.5 block text-[14px] font-semibold leading-snug group-hover/story:underline">{s.title}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ───────────────── Unreachable site ───────────────── */

export function NotFoundPage({ host }: { host: string }) {
  const app = useApp();
  const tab = app.activeTab;
  const engine = app.prefs.browser.searchEngine as SearchEngineId;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-canvas">
      <div className="mx-auto max-w-[560px] px-6 py-16">
        <EmptyState
          icon={WifiOff}
          title="This site can't be reached"
          description={
            <>
              <span className="font-mono text-ink">{host || "This address"}</span> couldn't be found. Check the spelling, or search for it instead.
            </>
          }
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="primary" icon={Search} onClick={() => app.navigateTab(tab.id, searchUrl(host, engine))}>
                Search for “{host}”
              </Button>
              <Button variant="secondary" icon={RefreshCw} onClick={() => app.reloadTab(tab.id)}>
                Try again
              </Button>
              <Button variant="ghost" icon={Home} onClick={() => app.navigateTab(tab.id, app.prefs.browser.homepage)}>
                Home page
              </Button>
            </div>
          }
        />
        <ul className="mt-6 space-y-2 rounded-xl border border-stroke bg-panel p-4 text-[12px] text-ink-3">
          <li className="flex items-center gap-2"><ArrowRight className="size-3" /> Check the address for typos.</li>
          <li className="flex items-center gap-2"><ArrowRight className="size-3" /> Make sure the Family Cloud Server is online.</li>
          <li className="flex items-center gap-2"><Lock className="size-3" /> Mock browser: unknown domains are simulated as unreachable.</li>
          <li className="flex items-center gap-2"><Clock className="size-3" /> Try KoiStream, Kyoto Guide or Daily Brief from the new tab page.</li>
        </ul>
        <p className="mt-4 text-center text-[11px] text-ink-3">
          Cannot open {displayUrl(tab.url) || "this page"} · {MEDIA.length} sample videos are available in the library.
        </p>
      </div>
    </div>
  );
}

export { useSession };

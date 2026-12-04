import type { LangCode } from "../types";
import { getMedia, MEDIA } from "./media";

/* ─────────────── Simulated websites (Stage 1 mock content only) ─────────────── */

export type Compatibility = "supported" | "limited" | "protected";

export interface SiteDef {
  host: string;
  name: string;
  letter: string;
  color: string;
  category: "streaming" | "article" | "news" | "search" | "protected";
  compat: Compatibility;
  blurb: string;
}

export const SITES: SiteDef[] = [
  { host: "koistream.tv", name: "KoiStream", letter: "K", color: "#e56f6f", category: "streaming", compat: "supported", blurb: "Japanese documentaries, food and travel films with subtitle tracks." },
  { host: "sakurastream.jp", name: "SakuraStream", letter: "S", color: "#e58cc0", category: "streaming", compat: "limited", blurb: "City and architecture series. Caption timing varies by title." },
  { host: "vault-tv.example", name: "VaultTV", letter: "V", color: "#8d97aa", category: "protected", compat: "protected", blurb: "Premium drama service using protected (DRM) playback." },
  { host: "kyoto-guide.org", name: "Kyoto Guide", letter: "KG", color: "#d4a84f", category: "article", compat: "supported", blurb: "Travel articles about Japanese culture, with embedded video." },
  { host: "daily-brief.news", name: "Daily Brief", letter: "DB", color: "#6b9bef", category: "news", compat: "supported", blurb: "Headlines and short news reports." },
];

export const STREAMING_SITES = SITES.filter((s) => s.category === "streaming" || s.category === "protected");

export const SEARCH_ENGINES = {
  duckduckgo: { name: "DuckDuckGo", host: "duckduckgo.com", query: "https://duckduckgo.com/?q=" },
  google: { name: "Google", host: "www.google.com", query: "https://www.google.com/search?q=" },
  bing: { name: "Bing", host: "www.bing.com", query: "https://www.bing.com/search?q=" },
} as const;

export type SearchEngineId = keyof typeof SEARCH_ENGINES;

export const NEW_TAB = "about:newtab";

export function siteByHost(host: string): SiteDef | undefined {
  const h = host.replace(/^www\./, "");
  return SITES.find((s) => s.host === h);
}

/** Maps a streaming slug to a media item in the library. */
export const SLUG_MEDIA: Record<string, string> = {
  "kyoto-tea": "v-kyoto-tea",
  "shinjuku-night": "v-shinjuku",
  "osaka-dotonbori": "v-osaka",
  "seoul-market": "v-seoul",
  "paris-rooftops": "v-paris",
  "shanghai-towers": "v-shanghai",
  "cdmx-markets": "v-cdmx",
  "berlin-walls": "v-berlin",
};

export interface CatalogEntry {
  slug: string;
  host: "koistream.tv" | "sakurastream.jp";
  views: string;
  age: string;
  category: "Culture" | "Food" | "Travel" | "Architecture" | "History";
}

export const CATALOG: CatalogEntry[] = [
  { slug: "kyoto-tea", host: "koistream.tv", views: "128K", age: "9 days ago", category: "Culture" },
  { slug: "shinjuku-night", host: "koistream.tv", views: "342K", age: "4 days ago", category: "Food" },
  { slug: "seoul-market", host: "koistream.tv", views: "77K", age: "1 day ago", category: "Food" },
  { slug: "paris-rooftops", host: "koistream.tv", views: "210K", age: "6 days ago", category: "Travel" },
  { slug: "cdmx-markets", host: "koistream.tv", views: "18K", age: "5 weeks ago", category: "Travel" },
  { slug: "berlin-walls", host: "koistream.tv", views: "56K", age: "2 months ago", category: "History" },
  { slug: "osaka-dotonbori", host: "sakurastream.jp", views: "91K", age: "2 weeks ago", category: "Food" },
  { slug: "shanghai-towers", host: "sakurastream.jp", views: "44K", age: "3 weeks ago", category: "Architecture" },
];

export type Route =
  | { kind: "newtab" }
  | { kind: "home"; site: SiteDef }
  | { kind: "watch"; site: SiteDef; slug: string; mediaId: string | null }
  | { kind: "protected"; site: SiteDef; slug: string }
  | { kind: "article"; site: SiteDef }
  | { kind: "news"; site: SiteDef }
  | { kind: "search"; query: string }
  | { kind: "notfound"; host: string };

export function routeFor(url: string): Route {
  if (url === NEW_TAB) return { kind: "newtab" };
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { kind: "notfound", host: url };
  }
  const host = parsed.host.replace(/^www\./, "");
  if (host.endsWith(".search")) {
    return { kind: "search", query: parsed.searchParams.get("q") ?? "" };
  }
  const site = siteByHost(host);
  if (!site) return { kind: "notfound", host };

  const watch = parsed.pathname.match(/^\/watch\/([\w-]+)/);
  if (site.category === "protected") {
    return { kind: "protected", site, slug: watch?.[1] ?? "premier-drama-s2e4" };
  }
  if (site.category === "article") return { kind: "article", site };
  if (site.category === "news") return { kind: "news", site };
  if (watch) {
    return { kind: "watch", site, slug: watch[1], mediaId: SLUG_MEDIA[watch[1]] ?? null };
  }
  return { kind: "home", site };
}

/** Which media item (if any) is playable on a given URL. */
export function videoForUrl(url: string): string | null {
  const r = routeFor(url);
  if (r.kind === "watch") return r.mediaId;
  if (r.kind === "article") return "v-kyoto-tea";
  return null;
}

export function siteForUrl(url: string): SiteDef | undefined {
  return siteByHost(hostOf(url));
}

export function pageTitle(url: string): string {
  const r = routeFor(url);
  switch (r.kind) {
    case "newtab":
      return "New tab";
    case "home":
      return r.site.name;
    case "watch": {
      const m = getMedia(r.mediaId);
      return m ? `${m.title}` : `${r.site.name} · Video`;
    }
    case "protected":
      return "Premier Drama S2E4 · VaultTV";
    case "article":
      return "Tea ceremony explained · Kyoto Guide";
    case "news":
      return "Daily Brief · Top Stories";
    case "search":
      return r.query ? `${r.query} · Search` : "Search";
    case "notfound":
      return hostOf(url) || url;
  }
}

export function displayUrl(url: string): string {
  if (url === NEW_TAB) return "";
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

/** Turns address-bar text into a URL: explicit URL, domain, or search query. */
export function normalizeInput(input: string, engine: SearchEngineId): string {
  const s = input.trim();
  if (!s) return NEW_TAB;
  if (/^(about:)?newtab$/i.test(s)) return NEW_TAB;
  if (/^https?:\/\//i.test(s)) return s;
  if (!/\s/.test(s) && /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(s)) return `https://${s}`;
  return `${(SEARCH_ENGINES[engine] ?? SEARCH_ENGINES.duckduckgo).query}${encodeURIComponent(s)}`;
}

export function searchUrl(query: string, engine: SearchEngineId): string {
  return `${(SEARCH_ENGINES[engine] ?? SEARCH_ENGINES.duckduckgo).query}${encodeURIComponent(query)}`;
}

/** Host of a web address without "www.", or "" for internal pages. */
export function hostOf(url: string): string {
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:" ? u.host.replace(/^www\./, "") : "";
  } catch {
    return "";
  }
}

export interface SearchResult {
  title: string;
  url: string;
  host: string;
  snippet: string;
}

const SEARCH_INDEX: { keys: string[]; result: SearchResult }[] = [
  { keys: ["kyoto", "tea", "ceremony", "matcha", "japan", "culture", "chado"], result: { title: "Kyoto Tea Ceremony — A Morning With the Masters", url: "https://koistream.tv/watch/kyoto-tea", host: "koistream.tv", snippet: "Video · 2:48 · Japanese with subtitles. A tea master guides the full temae." } },
  { keys: ["tea", "ceremony", "culture", "japan", "kyoto", "chado"], result: { title: "Tea ceremony explained — Kyoto Guide", url: "https://kyoto-guide.org/tea-ceremony", host: "kyoto-guide.org", snippet: "Article · The history, etiquette and seasonal sweets behind chanoyu." } },
  { keys: ["shinjuku", "tokyo", "night", "ramen", "yakitori", "food", "street"], result: { title: "Shinjuku After Dark — Street Food Walk", url: "https://koistream.tv/watch/shinjuku-night", host: "koistream.tv", snippet: "Video · 5:18 · Yakitori, ramen and neon alleys in Tokyo." } },
  { keys: ["osaka", "dotonbori", "takoyaki", "food", "japan"], result: { title: "Osaka Dotonbori Night Walk", url: "https://sakurastream.jp/watch/osaka-dotonbori", host: "sakurastream.jp", snippet: "Video · 4:12 · Canal signs, takoyaki and a local guide." } },
  { keys: ["seoul", "korea", "market", "gwangjang", "food", "tteokbokki"], result: { title: "Seoul Night Market: Gwangjang Stalls", url: "https://koistream.tv/watch/seoul-market", host: "koistream.tv", snippet: "Video · 3:24 · Korean street food, with Filipino subtitles available." } },
  { keys: ["paris", "france", "rooftops", "montmartre", "french"], result: { title: "Paris Rooftops at Golden Hour", url: "https://koistream.tv/watch/paris-rooftops", host: "koistream.tv", snippet: "Video · 4:35 · A calm documentary above the zinc roofs of Paris." } },
  { keys: ["shanghai", "china", "architecture", "tower", "lujiazui"], result: { title: "Shanghai: Towers and Old Streets", url: "https://sakurastream.jp/watch/shanghai-towers", host: "sakurastream.jp", snippet: "Video · 3:56 · Modern towers and old lanes, in Mandarin." } },
  { keys: ["mexico", "cdmx", "markets", "flowers", "marigold"], result: { title: "Mexico City Markets & Flower Stalls", url: "https://koistream.tv/watch/cdmx-markets", host: "koistream.tv", snippet: "Video · 3:10 · Family recording from a flower market, in Spanish." } },
  { keys: ["berlin", "germany", "wall", "history", "tram", "street art"], result: { title: "Berlin: Walls, Trams and Street Art", url: "https://koistream.tv/watch/berlin-walls", host: "koistream.tv", snippet: "Video · 5:12 · Tram ride through East Berlin, in German." } },
  { keys: ["news", "headlines", "today", "brief", "world"], result: { title: "Daily Brief — Top Stories", url: "https://daily-brief.news/", host: "daily-brief.news", snippet: "News · Headlines updated 12 minutes ago." } },
];

export function searchResults(query: string): SearchResult[] {
  const q = query.toLowerCase().trim();
  if (!q) return [];
  const words = q.split(/\s+/);
  const scored = SEARCH_INDEX.map((entry) => {
    const hits = words.reduce((n, w) => n + (entry.keys.some((k) => k.includes(w) || w.includes(k)) ? 1 : 0), 0);
    return { entry, hits };
  })
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits);
  const seen = new Set<string>();
  const out: SearchResult[] = [];
  for (const { entry } of scored) {
    if (seen.has(entry.result.url)) continue;
    seen.add(entry.result.url);
    out.push(entry.result);
  }
  return out;
}

export const NEW_TAB_QUICK_LINKS = [
  { title: "YouTube", url: "https://www.youtube.com/", letter: "YT", color: "#e56f6f" },
  { title: "NHK World", url: "https://www3.nhk.or.jp/nhkworld/", letter: "N", color: "#d4a84f" },
  { title: "Wikipedia", url: "https://www.wikipedia.org/", letter: "W", color: "#a2adbf" },
  { title: "Internet Archive", url: "https://archive.org/details/movies", letter: "IA", color: "#6b9bef" },
];

export const DEFAULT_LANG_PAIR: { original: LangCode; target: LangCode } = { original: "ja", target: "en" };

export { MEDIA };

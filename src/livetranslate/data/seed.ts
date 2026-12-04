import type { AppNotification, Bookmark, BrowserHistoryEntry, ExportRecord, TranslationRecord } from "../types";
import { MEDIA } from "./media";

/** Minutes-ago helper so seeded timestamps always look fresh. */
export const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

const thumbOf = (id: string) => MEDIA.find((m) => m.id === id)?.thumbnail ?? "";

export const SEED_RECORDS: TranslationRecord[] = [
  { id: "r-01", mediaId: "v-kyoto-tea", title: "Kyoto Tea Ceremony — A Morning With the Masters", thumbnail: thumbOf("v-kyoto-tea"), sourceType: "local", origin: "Family Videos", sourceLang: "ja", targetLang: "en", startedAt: minutesAgo(95), activeSeconds: 161, mediaDurationSec: 168, status: "completed", cueCount: 14, exports: ["srt", "vtt"] },
  { id: "r-02", mediaId: "v-seoul", title: "Seoul Night Market: Gwangjang Stalls", thumbnail: thumbOf("v-seoul"), sourceType: "local", origin: "Family Videos", sourceLang: "ko", targetLang: "fil", startedAt: minutesAgo(300), activeSeconds: 204, mediaDurationSec: 204, status: "completed", cueCount: 6, exports: ["srt"] },
  { id: "r-03", mediaId: "v-paris", title: "Paris Rooftops at Golden Hour", thumbnail: thumbOf("v-paris"), sourceType: "local", origin: "Family Videos", sourceLang: "fr", targetLang: "en", startedAt: minutesAgo(60 * 26), activeSeconds: 275, mediaDurationSec: 275, status: "completed", cueCount: 6, exports: ["srt", "ass"] },
  { id: "r-04", mediaId: "v-shinjuku", title: "Shinjuku After Dark — Street Food Walk", thumbnail: thumbOf("v-shinjuku"), sourceType: "browser", origin: "KoiStream · Browser tab", sourceLang: "ja", targetLang: "en", startedAt: minutesAgo(60 * 30), activeSeconds: 318, mediaDurationSec: 318, status: "completed", cueCount: 7, exports: [] },
  { id: "r-05", mediaId: "v-osaka", title: "Osaka Dotonbori Night Walk", thumbnail: thumbOf("v-osaka"), sourceType: "browser", origin: "SakuraStream · Browser tab", sourceLang: "ja", targetLang: "en", startedAt: minutesAgo(60 * 52), activeSeconds: 96, mediaDurationSec: 252, status: "stopped", cueCount: 3, exports: [] },
  { id: "r-06", mediaId: "v-shanghai", title: "Shanghai: Towers and Old Streets", thumbnail: thumbOf("v-shanghai"), sourceType: "local", origin: "Family Videos", sourceLang: "zh", targetLang: "en", startedAt: minutesAgo(60 * 70), activeSeconds: 236, mediaDurationSec: 236, status: "completed", cueCount: 5, exports: ["vtt"] },
  { id: "r-07", mediaId: "v-cdmx", title: "Mexico City Markets & Flower Stalls", thumbnail: thumbOf("v-cdmx"), sourceType: "local", origin: "Family Videos", sourceLang: "es", targetLang: "en", startedAt: minutesAgo(60 * 24 * 3), activeSeconds: 190, mediaDurationSec: 190, status: "completed", cueCount: 5, exports: ["srt"] },
  { id: "r-08", mediaId: "v-berlin", title: "Berlin: Walls, Trams and Street Art", thumbnail: thumbOf("v-berlin"), sourceType: "local", origin: "Family Videos", sourceLang: "de", targetLang: "en", startedAt: minutesAgo(60 * 24 * 4), activeSeconds: 12, mediaDurationSec: 312, status: "failed", cueCount: 0, exports: [] },
  { id: "r-09", mediaId: "v-kyoto-tea", title: "Kyoto Tea Ceremony — A Morning With the Masters", thumbnail: thumbOf("v-kyoto-tea"), sourceType: "browser", origin: "Kyoto Guide · Article video", sourceLang: "ja", targetLang: "en", startedAt: minutesAgo(60 * 24 * 6), activeSeconds: 168, mediaDurationSec: 168, status: "completed", cueCount: 14, exports: ["srt", "vtt", "ass"] },
];

export const SEED_EXPORTS: ExportRecord[] = [
  { id: "e-01", title: "Kyoto Tea Ceremony", format: "srt", lang: "en", at: minutesAgo(92), sizeKb: 6.2 },
  { id: "e-02", title: "Seoul Night Market: Gwangjang Stalls", format: "srt", lang: "fil", at: minutesAgo(298), sizeKb: 3.1 },
  { id: "e-03", title: "Paris Rooftops at Golden Hour", format: "ass", lang: "en", at: minutesAgo(60 * 26 + 5), sizeKb: 7.8 },
  { id: "e-04", title: "Kyoto Tea Ceremony", format: "vtt", lang: "en", at: minutesAgo(60 * 40), sizeKb: 6.4 },
  { id: "e-05", title: "Shanghai: Towers and Old Streets", format: "vtt", lang: "en", at: minutesAgo(60 * 70 + 3), sizeKb: 4.9 },
];

export const SEED_NOTIFICATIONS: AppNotification[] = [
  { id: "n-01", title: "Translation complete", body: "Kyoto Tea Ceremony · 14 segments · JA → EN", at: minutesAgo(93), read: false, tone: "success", page: "history" },
  { id: "n-02", title: "Subtitle export ready", body: "Seoul Night Market · SRT (Filipino) saved to exports", at: minutesAgo(298), read: false, tone: "info", page: "history" },
  { id: "n-03", title: "Model update available", body: "Argos JA → EN 1.9 can be installed (simulated)", at: minutesAgo(60 * 5), read: true, tone: "info", page: "languages" },
  { id: "n-04", title: "Tab audio permission used", body: "KoiStream captured tab audio once. Permission reverted to Ask.", at: minutesAgo(60 * 30), read: true, tone: "warning", page: "browser" },
];

export const SEED_BOOKMARKS: Bookmark[] = [
  { id: "b-1", title: "KoiStream", url: "https://koistream.tv/" },
  { id: "b-2", title: "Kyoto Guide · Tea", url: "https://kyoto-guide.org/tea-ceremony" },
  { id: "b-3", title: "Daily Brief", url: "https://daily-brief.news/" },
  { id: "b-4", title: "Shinjuku Night Walk", url: "https://koistream.tv/watch/shinjuku-night" },
];

export const SEED_BROWSER_HISTORY: BrowserHistoryEntry[] = [
  { id: "h-1", title: "Shinjuku After Dark — KoiStream", url: "https://koistream.tv/watch/shinjuku-night", at: minutesAgo(60 * 30) },
  { id: "h-2", title: "Kyoto Guide · Tea ceremony explained", url: "https://kyoto-guide.org/tea-ceremony", at: minutesAgo(60 * 24 * 6) },
  { id: "h-3", title: "Osaka Dotonbori Night Walk — SakuraStream", url: "https://sakurastream.jp/watch/osaka-dotonbori", at: minutesAgo(60 * 52) },
  { id: "h-4", title: "Daily Brief — Top Stories", url: "https://daily-brief.news/", at: minutesAgo(60 * 60) },
  { id: "h-5", title: "japanese culture — Nimbus Search", url: "https://nimbus.search/?q=japanese%20culture", at: minutesAgo(60 * 61) },
  { id: "h-6", title: "VaultTV — Premier Drama", url: "https://vault-tv.example/watch/premier-drama-s2e4", at: minutesAgo(60 * 24 * 2) },
];

export const SEED_USER = {
  name: "Mina Park",
  role: "Family administrator",
  initials: "MP",
  device: "Living-Room Server",
  members: [
    { name: "Mina Park", role: "Admin", initials: "MP" },
    { name: "Jun Park", role: "Member", initials: "JP" },
    { name: "Halmoni Kim", role: "Member", initials: "HK" },
  ],
};

/** Archive totals before Stage 1 history was recorded; new sessions add on top. */
export const ARCHIVE_STATS = { videosTranslated: 121, translationHours: 84.2 };

import type { Language, LangCode } from "../types";

export const LANGUAGES: Language[] = [
  { code: "en", name: "English", native: "English", model: "installed", speech: "full", availability: "ready", modelSize: "310 MB", quality: 5, note: "Primary output language for family viewing" },
  { code: "ja", name: "Japanese", native: "日本語", model: "installed", speech: "full", availability: "ready", modelSize: "1.1 GB", quality: 4, note: "Optimised for anime, documentaries and news" },
  { code: "fil", name: "Filipino (Tagalog)", native: "Tagalog", model: "available", speech: "limited", availability: "ready", modelSize: "740 MB", quality: 3, note: "Mixed Tagalog-English speech is supported" },
  { code: "zh", name: "Mandarin Chinese", native: "普通话 (中文)", model: "installed", speech: "full", availability: "ready", modelSize: "1.4 GB", quality: 4, note: "Simplified and Traditional script output" },
  { code: "ko", name: "Korean", native: "한국어", model: "installed", speech: "full", availability: "ready", modelSize: "960 MB", quality: 4, note: "Good with fast conversational speech" },
  { code: "fr", name: "French", native: "Français", model: "installed", speech: "full", availability: "ready", modelSize: "820 MB", quality: 5, note: "Strong performance on documentaries" },
  { code: "es", name: "Spanish", native: "Español", model: "installed", speech: "full", availability: "ready", modelSize: "780 MB", quality: 5, note: "Regional accents handled by the ASR model" },
  { code: "de", name: "German", native: "Deutsch", model: "available", speech: "full", availability: "ready", modelSize: "790 MB", quality: 4, note: "Compound-word aware segmentation" },
  { code: "pt", name: "Portuguese", native: "Português", model: "available", speech: "full", availability: "ready", modelSize: "770 MB", quality: 4, note: "Brazilian and European variants" },
  { code: "it", name: "Italian", native: "Italiano", model: "available", speech: "full", availability: "ready", modelSize: "740 MB", quality: 4, note: "Natural phrasing for dialogue-heavy content" },
  { code: "vi", name: "Vietnamese", native: "Tiếng Việt", model: "available", speech: "limited", availability: "preview", modelSize: "690 MB", quality: 3, note: "Preview: tonal recognition still improving" },
  { code: "ru", name: "Russian", native: "Русский", model: "available", speech: "full", availability: "preview", modelSize: "810 MB", quality: 3, note: "Preview: rapid-speech segmentation in beta" },
];

const BY_CODE = Object.fromEntries(LANGUAGES.map((l) => [l.code, l])) as Record<LangCode, Language>;

export function getLanguage(code: LangCode): Language {
  return BY_CODE[code];
}

export function langName(code: LangCode): string {
  return BY_CODE[code]?.name ?? code.toUpperCase();
}

/** Short badge label, e.g. "JA", "FIL". */
export function langCode(code: LangCode): string {
  return code.toUpperCase();
}

export const ALL_LANG_CODES: LangCode[] = LANGUAGES.map((l) => l.code);

import type { Cue, ExportFormat, LangCode } from "../types";

/** Simulated pipeline timing (seconds, relative to each cue's start). */
export const TIMING = {
  /** Partial transcription: text is revealed progressively. */
  partial: 0.9,
  /** Original is final but the translation is still processing. */
  processing: 1.4,
  /** Final text stays visible briefly after the cue ends. */
  linger: 0.4,
} as const;

export type CuePhase = "partial" | "processing" | "final";

export interface SubtitleState {
  index: number;
  cue: Cue;
  phase: CuePhase;
  /** 0..1 — how much of the original text has been "transcribed". */
  reveal: number;
  fading: boolean;
}

export function getSubtitleState(cues: Cue[], t: number): SubtitleState | null {
  for (let i = cues.length - 1; i >= 0; i--) {
    const c = cues[i];
    if (t < c.start || t >= c.end + TIMING.linger) continue;
    if (t >= c.end) return { index: i, cue: c, phase: "final", reveal: 1, fading: true };
    const el = t - c.start;
    if (el < TIMING.partial) return { index: i, cue: c, phase: "partial", reveal: el / TIMING.partial, fading: false };
    if (el < TIMING.processing) return { index: i, cue: c, phase: "processing", reveal: 1, fading: false };
    return { index: i, cue: c, phase: "final", reveal: 1, fading: false };
  }
  return null;
}

/** Index of the cue active at time t (or the next upcoming one). */
export function cueIndexAt(cues: Cue[], t: number): number {
  for (let i = 0; i < cues.length; i++) {
    if (t >= cues[i].start && t < cues[i].end) return i;
    if (t < cues[i].start) return Math.max(0, i - 1);
  }
  return cues.length - 1;
}

export function translationFor(cue: Cue, target: LangCode): { text: string; pivot: boolean } {
  const direct = cue.translations[target];
  if (direct) return { text: direct, pivot: false };
  return { text: cue.translations.en, pivot: target !== "en" };
}

export function revealText(text: string, fraction: number): string {
  const chars = Array.from(text);
  const n = Math.max(1, Math.round(chars.length * Math.min(1, Math.max(0, fraction))));
  return chars.slice(0, n).join("");
}

const pad = (n: number, w = 2) => String(Math.floor(n)).padStart(w, "0");

function srtTime(sec: number) {
  const ms = Math.round(sec * 1000);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms % 1000, 3)}`;
}

function vttTime(sec: number) {
  return srtTime(sec).replace(",", ".");
}

function assTime(sec: number) {
  const cs = Math.round(sec * 100);
  const h = Math.floor(cs / 360_000);
  const m = Math.floor((cs % 360_000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  return `${h}:${pad(m)}:${pad(s)}.${pad(cs % 100)}`;
}

export type ExportContent = "dual" | "original" | "translated";

export function linesFor(cue: Cue, content: ExportContent, target: LangCode): string[] {
  const tr = translationFor(cue, target).text;
  if (content === "original") return [cue.original];
  if (content === "translated") return [tr];
  return [cue.original, tr];
}

/** Builds the text of a subtitle file. Returns the file body and a suggested file name. */
export function buildSubtitleFile(
  format: ExportFormat,
  cues: Cue[],
  opts: { content: ExportContent; target: LangCode; title: string },
): { body: string; filename: string } {
  const slug = opts.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48) || "subtitles";
  const filename = `${slug}.${opts.target}.${format}`;

  if (format === "srt") {
    const body = cues
      .map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${linesFor(c, opts.content, opts.target).join("\n")}\n`)
      .join("\n");
    return { body, filename };
  }

  if (format === "vtt") {
    const body =
      "WEBVTT\n\n" +
      cues
        .map((c, i) => `${i + 1}\n${vttTime(c.start)} --> ${vttTime(c.end)}\n${linesFor(c, opts.content, opts.target).join("\n")}\n`)
        .join("\n");
    return { body, filename };
  }

  const header = [
    "[Script Info]",
    `Title: ${opts.title}`,
    "ScriptType: v4.00+",
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "PlayResX: 1920",
    "PlayResY: 1080",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    "Style: Original,Segoe UI,58,&H00E3F0F6,&H000000FF,&H00000000,&H66000000,0,0,0,0,100,100,0,0,1,2,1,2,80,80,96,1",
    "Style: Translated,Segoe UI,46,&H00E2F29A,&H000000FF,&H00000000,&H66000000,0,0,0,0,100,100,0,0,1,2,1,2,80,80,44,1",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];
  const events: string[] = [];
  for (const c of cues) {
    const start = assTime(c.start);
    const end = assTime(c.end);
    if (opts.content === "dual") {
      events.push(`Dialogue: 0,${start},${end},Original,,0,0,0,,${c.original}`);
      events.push(`Dialogue: 0,${start},${end},Translated,,0,0,0,,${translationFor(c, opts.target).text}`);
    } else if (opts.content === "original") {
      events.push(`Dialogue: 0,${start},${end},Original,,0,0,0,,${c.original}`);
    } else {
      events.push(`Dialogue: 0,${start},${end},Translated,,0,0,0,,${translationFor(c, opts.target).text}`);
    }
  }
  return { body: [...header, ...events].join("\n") + "\n", filename };
}

const CJK_END = /[\u3000-\u30ff\u4e00-\u9fff\uac00-\ud7af]$/;

function joinText(a: string, b: string) {
  if (!a) return b;
  if (!b) return a;
  return CJK_END.test(a) ? `${a}${b}` : `${a} ${b}`;
}

let idCounter = 0;
export function newCueId(prefix = "c") {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}${idCounter}${Math.random().toString(36).slice(2, 5)}`;
}

/** Splits a cue in two near the middle of its text, dividing its time range by text length. */
export function splitCue(cue: Cue): [Cue, Cue] | null {
  const dur = cue.end - cue.start;
  if (dur < 1.2) return null;
  const splitText = (text: string): [string, string] => {
    const chars = Array.from(text);
    const mid = Math.floor(chars.length / 2);
    let best = -1;
    let bestDist = Infinity;
    chars.forEach((ch, i) => {
      if (/[。、.,!?！？，；;\s]/.test(ch) && i > 2 && i < chars.length - 2) {
        const d = Math.abs(i - mid);
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      }
    });
    const cut = best >= 0 ? best + 1 : mid;
    return [chars.slice(0, cut).join("").trim(), chars.slice(cut).join("").trim()];
  };
  const [o1, o2] = splitText(cue.original);
  const t1: Record<string, string> = {};
  const t2: Record<string, string> = {};
  for (const [k, v] of Object.entries(cue.translations)) {
    const [a, b] = splitText(v);
    t1[k] = a;
    t2[k] = b;
  }
  const ratio = o1.length + o2.length > 0 ? o1.length / (o1.length + o2.length) : 0.5;
  const mid = Math.round((cue.start + dur * Math.min(0.8, Math.max(0.2, ratio))) * 100) / 100;
  return [
    { id: newCueId(), start: cue.start, end: mid, original: o1, translations: t1 as Cue["translations"] },
    { id: newCueId(), start: mid, end: cue.end, original: o2, translations: t2 as Cue["translations"] },
  ];
}

/** Merges two adjacent cues into one spanning both time ranges. */
export function mergeCues(a: Cue, b: Cue): Cue {
  const keys = new Set([...Object.keys(a.translations), ...Object.keys(b.translations)]);
  const translations: Record<string, string> = {};
  for (const k of keys) {
    translations[k] = joinText(a.translations[k] ?? "", b.translations[k] ?? "");
  }
  return {
    id: a.id,
    start: a.start,
    end: b.end,
    original: joinText(a.original, b.original),
    translations: translations as Cue["translations"],
  };
}

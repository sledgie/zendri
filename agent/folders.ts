import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Disk layout:
 *   <ROOT>\<Family>\<Member>\<folders from the app…>
 * Family and member folders hold a marker file recording which family / user owns them,
 * so they're found by id, never by (changeable, possibly duplicate) display name.
 */
const FAMILY_MARKER = ".homeroom-family.json";
const MEMBER_MARKER = ".homeroom-member.json";

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const FORBIDDEN = /[<>:"/\\|?*\u0000-\u001f]/;

/** Why `name` can't be a file/folder name on Windows, or null if it's fine. */
export function nameProblem(name: string): string | null {
  if (!name.trim()) return "Name can't be empty";
  if (name.length > 120) return "Name is too long (max 120 characters)";
  if (FORBIDDEN.test(name)) return 'Names can\'t contain \\ / : * ? " < > |';
  if (name === "." || name === "..") return "That name isn't allowed";
  if (/[. ]$/.test(name)) return "Names can't end with a dot or a space";
  if (RESERVED.test(name.split(".")[0])) return `"${name}" is reserved by Windows`;
  return null;
}

/** Turn a display name (family, member) into a safe folder name. */
export function safeFolderName(name: string, fallback = "Family"): string {
  let s = name
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/, "")
    .slice(0, 80)
    .trim();
  if (!s || s === "." || s === "..") s = fallback;
  if (RESERVED.test(s.split(".")[0])) s = `${s} ${fallback}`;
  return s;
}

/** Resolve `segments` under `base`, refusing anything that would escape it. */
export function inside(base: string, ...segments: string[]): string {
  for (const s of segments) {
    const problem = nameProblem(s);
    if (problem) throw new Error(`Unsafe path segment "${s}": ${problem}`);
  }
  const full = path.resolve(base, ...segments);
  const rel = path.relative(path.resolve(base), full);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) throw new Error(`Path escapes ${base}`);
  return full;
}

async function readMarker(dir: string, marker: string): Promise<Record<string, unknown> | null> {
  try {
    return JSON.parse(await readFile(path.join(dir, marker), "utf8"));
  } catch {
    return null;
  }
}

// One in-flight lookup per marked folder, so two quick requests can't create two folders.
const inFlight = new Map<string, Promise<{ folder: string; created: boolean }>>();

/** Find the folder under `parentDir` whose marker has `key: id`; create it if missing. */
function ensureMarked(parentDir: string, marker: string, key: string, id: string, displayName: string, fallback: string) {
  const lockKey = `${parentDir}|${marker}|${id}`;
  const pending = inFlight.get(lockKey);
  if (pending) return pending;

  const job = (async () => {
    await mkdir(parentDir, { recursive: true });
    for (const entry of await readdir(parentDir, { withFileTypes: true })) {
      if (entry.isDirectory() && (await readMarker(path.join(parentDir, entry.name), marker))?.[key] === id) {
        return { folder: entry.name, created: false };
      }
    }
    const base = safeFolderName(displayName, fallback);
    for (let n = 1; n < 1000; n++) {
      const folder = n === 1 ? base : `${base} (${n})`;
      const full = inside(parentDir, folder);
      try {
        await mkdir(full); // not recursive: fails if the name is taken
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "EEXIST") continue;
        throw e;
      }
      const data = { [key]: id, name: displayName, created_at: new Date().toISOString() };
      await writeFile(path.join(full, marker), JSON.stringify(data, null, 2) + "\n", { flag: "wx" });
      return { folder, created: true };
    }
    throw new Error("Could not find a free folder name");
  })().finally(() => inFlight.delete(lockKey));

  inFlight.set(lockKey, job);
  return job;
}

export function ensureFamilyFolder(root: string, familyId: string, familyName: string) {
  return ensureMarked(root, FAMILY_MARKER, "family_id", familyId, familyName, "Family");
}

export function ensureMemberFolder(familyDir: string, userId: string, memberName: string) {
  return ensureMarked(familyDir, MEMBER_MARKER, "user_id", userId, memberName, "Member");
}

/**
 * "Name", "Name (2)", … — the first not in `taken` (compared case-insensitively, like Windows).
 * For files the counter goes before the extension: "photo (2).jpg".
 */
export function uniqueName(name: string, taken: Iterable<string>, isFile = false): string {
  const lower = new Set([...taken].map((t) => t.toLowerCase()));
  if (!lower.has(name.toLowerCase())) return name;
  const dot = isFile ? name.lastIndexOf(".") : -1;
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  for (let n = 2; ; n++) {
    const candidate = `${base} (${n})${ext}`;
    if (!lower.has(candidate.toLowerCase())) return candidate;
  }
}

const KIND_BY_EXT: Record<string, string> = {
  pdf: "pdf",
  doc: "docx", docx: "docx", odt: "docx", rtf: "docx",
  xls: "xlsx", xlsx: "xlsx", ods: "xlsx", csv: "xlsx",
  ppt: "pptx", pptx: "pptx", odp: "pptx",
  txt: "txt", md: "txt", log: "txt", json: "txt",
  jpg: "image", jpeg: "image", png: "image", gif: "image", webp: "image", heic: "image", heif: "image", bmp: "image", svg: "image", tif: "image", tiff: "image",
  mp4: "video", mov: "video", avi: "video", mkv: "video", webm: "video", m4v: "video", wmv: "video", "3gp": "video",
  zip: "zip", rar: "zip", "7z": "zip", tar: "zip", gz: "zip",
};

/** The `files.kind` for a file name, from its extension. */
export function kindFromName(name: string): string {
  const ext = name.includes(".") ? name.slice(name.lastIndexOf(".") + 1).toLowerCase() : "";
  return KIND_BY_EXT[ext] ?? "other";
}

/** Run jobs for the same key one at a time (e.g. folder creation within a family). */
const queues = new Map<string, Promise<unknown>>();
export function serialized<T>(key: string, job: () => Promise<T>): Promise<T> {
  const prev = queues.get(key) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(job);
  queues.set(key, next);
  next.finally(() => queues.get(key) === next && queues.delete(key)).catch(() => {});
  return next;
}

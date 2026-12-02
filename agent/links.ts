import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// Signing key for file links. New on every start, so a restart simply invalidates old
// links (the app asks for a fresh one each time a file is opened).
const KEY = randomBytes(32);

export const LINK_TTL_SECONDS = 60 * 60;

interface LinkPayload {
  /** path of the file relative to HOMEROOM_ROOT */
  p: string;
  /** expiry, unix seconds */
  e: number;
}

const b64 = (b: Buffer) => b.toString("base64url");
const sign = (data: string) => b64(createHmac("sha256", KEY).update(data).digest());

/** A token that lets whoever holds it read one file until it expires. */
export function makeLinkToken(relPath: string): string {
  const payload: LinkPayload = { p: relPath, e: Math.floor(Date.now() / 1000) + LINK_TTL_SECONDS };
  const data = b64(Buffer.from(JSON.stringify(payload)));
  return `${data}.${sign(data)}`;
}

/** The relative path inside a valid, unexpired token, or null. */
export function readLinkToken(token: string): string | null {
  const [data, sig] = token.split(".");
  if (!data || !sig) return null;
  const expected = Buffer.from(sign(data));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const payload = JSON.parse(Buffer.from(data, "base64url").toString("utf8")) as LinkPayload;
    if (typeof payload.p !== "string" || payload.e < Date.now() / 1000) return null;
    return payload.p;
  } catch {
    return null;
  }
}

const TYPES: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp",
  bmp: "image/bmp", svg: "image/svg+xml", heic: "image/heic", heif: "image/heif", tif: "image/tiff", tiff: "image/tiff",
  mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm", mkv: "video/x-matroska", avi: "video/x-msvideo",
  pdf: "application/pdf",
  txt: "text/plain; charset=utf-8", md: "text/plain; charset=utf-8", log: "text/plain; charset=utf-8", csv: "text/csv; charset=utf-8",
  json: "application/json; charset=utf-8",
};

export function contentType(name: string): string {
  const ext = name.includes(".") ? name.slice(name.lastIndexOf(".") + 1).toLowerCase() : "";
  return TYPES[ext] ?? "application/octet-stream";
}

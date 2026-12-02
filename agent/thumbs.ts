import { createHash } from "node:crypto";
import { mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

/** Generated thumbnails live next to the agent (gitignored), not on the family drive. */
const CACHE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), ".thumbs");
const SIZE = 400;

/** Image types sharp can read with its bundled libraries (HEIC needs extra codecs). */
const THUMBABLE = new Set(["jpg", "jpeg", "png", "gif", "webp", "bmp", "tif", "tiff", "svg", "avif"]);

export function canThumbnail(name: string): boolean {
  const ext = name.includes(".") ? name.slice(name.lastIndexOf(".") + 1).toLowerCase() : "";
  return THUMBABLE.has(ext);
}

// One generation per source at a time.
const pending = new Map<string, Promise<string>>();

/**
 * Path of a small WebP thumbnail for the image at `full`, generating it on first use.
 * The cache key includes size and modification time, so edited files get a new thumbnail.
 */
export async function thumbnailFor(full: string): Promise<string> {
  const info = await stat(full);
  const key = createHash("sha1").update(`${full}|${info.size}|${info.mtimeMs}`).digest("hex");
  const out = path.join(CACHE_DIR, `${key}.webp`);
  if (await stat(out).then(() => true, () => false)) return out;

  let job = pending.get(key);
  if (!job) {
    job = (async () => {
      await mkdir(CACHE_DIR, { recursive: true });
      await sharp(full, { animated: false, limitInputPixels: 268_402_689 })
        .rotate() // honour EXIF orientation (phone photos)
        .resize(SIZE, SIZE, { fit: "inside", withoutEnlargement: true })
        .webp({ quality: 72 })
        .toFile(out);
      return out;
    })().finally(() => pending.delete(key));
    pending.set(key, job);
  }
  return job;
}

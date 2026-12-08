/**
 * Zendri Space agent — runs on the PC that stores the family files.
 *
 * Every request carries the user's Supabase access token. The agent checks it with
 * Supabase and reads the user's family *as that user* (RLS applies), so it never
 * trusts a family id, name, or path sent by the browser.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createClient } from "@supabase/supabase-js";
import path from "node:path";
import { createReadStream, createWriteStream, watch } from "node:fs";
import { mkdir, readdir, rename, rm, stat, statfs, utimes } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { contentType, LINK_TTL_SECONDS, makeLinkToken, readLinkToken } from "./links.ts";
import { canThumbnail, thumbnailFor } from "./thumbs.ts";
import { createSession, deleteSession, downloadPicked, durationMs, getSession, GoogleError, listPicked, validSessionId, type PickedItem } from "./google.ts";
import { proxyLiveTranslate, proxyLiveTranslateUpgrade } from "./ltproxy.ts";
import { ensureFamilyFolder, ensureMemberFolder, inside, kindFromName, nameProblem, serialized, uniqueName } from "./folders.ts";

function required(name: string): string {
  const v = process.env[name];
  if (!v) {
    console.error(`Missing ${name} in agent/.env (see agent/.env.example)`);
    process.exit(1);
  }
  return v;
}

const ROOT = required("HOMEROOM_ROOT");
const PORT = Number(process.env.PORT ?? 8787);
const SUPABASE_URL = required("SUPABASE_URL");
const SUPABASE_KEY = required("SUPABASE_PUBLISHABLE_KEY");
const ALLOWED = new Set(
  (process.env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean)
);

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function cors(req: IncomingMessage, res: ServerResponse) {
  const origin = req.headers.origin;
  if (origin && ALLOWED.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, Range");
    res.setHeader("Access-Control-Expose-Headers", "Content-Range, Content-Length, Content-Disposition");
    // Chrome's Private Network Access: lets the https site reach this local server.
    res.setHeader("Access-Control-Allow-Private-Network", "true");
    res.setHeader("Access-Control-Max-Age", "600");
  }
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

/** Who is calling, and which family are they in? */
async function caller(req: IncomingMessage) {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  if (!token) throw new HttpError(401, "Missing access token");

  const db = createClient(SUPABASE_URL, SUPABASE_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: auth, error: authErr } = await db.auth.getUser(token);
  if (authErr || !auth.user) throw new HttpError(401, "Invalid or expired session");

  const { data: profile, error: pErr } = await db.from("profiles").select("family_id").eq("id", auth.user.id).single();
  if (pErr) throw new Error(`Profile lookup failed: ${pErr.message}`);
  if (!profile.family_id) throw new HttpError(409, "You're not in a family yet");

  const { data: family, error: fErr } = await db.from("families").select("id, name").eq("id", profile.family_id).single();
  if (fErr) throw new Error(`Family lookup failed: ${fErr.message}`);

  return { db, user: auth.user, family };
}

type Caller = Awaited<ReturnType<typeof caller>>;

async function readJson(req: IncomingMessage, limit = 16 * 1024): Promise<Record<string, unknown>> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, "Request too large");
    chunks.push(chunk);
  }
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
    if (v && typeof v === "object" && !Array.isArray(v)) return v;
  } catch {}
  throw new HttpError(400, "Expected a JSON object");
}

/** Absolute path of the family's folder on disk. */
async function familyDir({ family }: Caller) {
  const { folder } = await ensureFamilyFolder(ROOT, family.id, family.name);
  return inside(ROOT, folder);
}

/** Absolute path of a member's folder inside the family folder. */
async function memberDir(c: Caller, userId: string) {
  const { data: p, error } = await c.db.from("profiles").select("display_name, full_name").eq("id", userId).single();
  if (error) throw new Error(`Member lookup failed: ${error.message}`);
  const famDir = await familyDir(c);
  const { folder } = await ensureMemberFolder(famDir, userId, p.display_name || p.full_name);
  return inside(famDir, folder);
}

/**
 * Absolute path on disk of an existing file or folder, built from its ancestors' names.
 * Only works for items the caller can see (file_ancestry checks RLS visibility).
 */
async function nodePath(c: Caller, id: string, want: "folder" | "file" | "any") {
  const { data: chain, error } = await c.db.rpc("file_ancestry", { fid: id });
  if (error) throw new Error(`Ancestry lookup failed: ${error.message}`);
  const rows = (chain ?? []) as { parent_id: string | null; name: string; kind: string; owner_id: string; deleted_at: string | null }[];
  const noun = want === "folder" ? "Folder" : want === "file" ? "File" : "Item";
  if (!rows.length) throw new HttpError(404, `${noun} not found`);
  const [self] = rows;
  const top = rows[rows.length - 1];
  if (want !== "any" && (self.kind === "folder") !== (want === "folder")) throw new HttpError(400, want === "folder" ? "Not a folder" : "That's a folder");
  if (rows.some((r) => r.deleted_at)) throw new HttpError(409, `That ${noun.toLowerCase()} is in the Recycle Bin`);
  if (top.parent_id !== null) throw new Error("Folder chain is incomplete");
  const names = rows.map((r) => r.name).reverse(); // root … self
  return { full: inside(await memberDir(c, top.owner_id), ...names), name: self.name, kind: self.kind, parentId: self.parent_id };
}

const folderPath = async (c: Caller, folderId: string) => (await nodePath(c, folderId, "folder")).full;

/** POST /files/:id/link — signed, short-lived URL paths for reading the file (and its thumbnail). */
async function fileLink(c: Caller, fileId: string) {
  const { full, name } = await nodePath(c, fileId, "file");
  const token = makeLinkToken(path.relative(ROOT, full));
  const file = encodeURIComponent(name);
  const href = `/content/${token}/${file}`;
  return {
    url: href,
    downloadUrl: `${href}?download=1`,
    thumbUrl: canThumbnail(name) ? `/thumb/${token}/${file}` : null,
    expiresIn: LINK_TTL_SECONDS,
  };
}

/** POST /files/links { ids } — links for many files at once (used for grid thumbnails). */
async function fileLinks(c: Caller, body: Record<string, unknown>) {
  const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === "string").slice(0, 60) : [];
  const out: Record<string, Awaited<ReturnType<typeof fileLink>>> = {};
  for (const id of ids) {
    try {
      out[id] = await fileLink(c, id);
    } catch {
      /* not visible / missing / a folder: just leave it out */
    }
  }
  return { links: out };
}

/** GET /thumb/:token/:name — a small WebP preview of an image file. */
async function serveThumb(res: ServerResponse, token: string) {
  const rel = readLinkToken(token);
  if (!rel) throw new HttpError(403, "This link has expired");
  const full = inside(ROOT, ...rel.split(path.sep));
  if (!canThumbnail(full)) throw new HttpError(415, "No thumbnail for this file type");
  let thumb: string;
  try {
    thumb = await thumbnailFor(full);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") throw new HttpError(404, "File not found on the home drive");
    console.error(`Thumbnail failed for ${rel}:`, e);
    throw new HttpError(422, "Couldn't make a thumbnail for this image");
  }
  const info = await stat(thumb);
  res.writeHead(200, { "Content-Type": "image/webp", "Content-Length": info.size, "Cache-Control": "private, max-age=86400" });
  await pipeline(createReadStream(thumb), res).catch(() => {});
}

/* ─────────────── Rename, Recycle Bin ─────────────── */

type Row = { id: string; name: string; kind: string; parent_id: string | null; deleted_at: string | null; trashed_with: string | null; owner_id: string };

async function getRow(c: Caller, id: string): Promise<Row> {
  const { data, error } = await c.db.from("files").select("id, name, kind, parent_id, deleted_at, trashed_with, owner_id").eq("id", id).maybeSingle();
  if (error) throw new Error(`Lookup failed: ${error.message}`);
  if (!data) throw new HttpError(404, "Item not found");
  return data as Row;
}

/** Names already used in a folder (database + disk), for picking a free name. */
async function takenNames(c: Caller, parentId: string | null, ownerId: string, dir: string, exceptId?: string) {
  let q = c.db.from("files").select("id, name").is("deleted_at", null);
  q = parentId ? q.eq("parent_id", parentId) : q.is("parent_id", null).eq("owner_id", ownerId);
  const { data, error } = await q;
  if (error) throw new Error(`Sibling lookup failed: ${error.message}`);
  const onDisk = await readdir(dir).catch(() => [] as string[]);
  return [...data.filter((r) => r.id !== exceptId).map((r) => r.name), ...onDisk];
}

/** Where deleted items wait on disk: <family>\.recycle\<item id>. */
async function recyclePath(c: Caller, id: string) {
  return inside(await familyDir(c), ".recycle", id);
}

function diskError(e: unknown, what: string): never {
  const code = (e as NodeJS.ErrnoException).code;
  if (code === "EBUSY" || code === "EPERM" || code === "EACCES") throw new HttpError(409, `Couldn't ${what}: a file is open in another program on the home PC.`);
  throw e;
}

/** POST /files/:id/rename { name } */
async function renameItem(c: Caller, id: string, body: Record<string, unknown>) {
  const requested = typeof body.name === "string" ? body.name.trim() : "";
  const problem = nameProblem(requested);
  if (problem) throw new HttpError(400, problem);

  return serialized(`folders:${c.family.id}`, async () => {
    const node = await nodePath(c, id, "any");
    if (requested === node.name) return await getRow(c, id);
    const row = await getRow(c, id);
    const dir = path.dirname(node.full);
    const taken = (await takenNames(c, row.parent_id, row.owner_id, dir, id)).filter((n) => n.toLowerCase() !== node.name.toLowerCase());
    const name = uniqueName(requested, taken, row.kind !== "folder");

    const patch: Record<string, string> = { name };
    if (row.kind !== "folder") patch.kind = kindFromName(name);
    const { data: updated, error } = await c.db.from("files").update(patch).eq("id", id).select().single();
    if (error) {
      if (error.code === "42501" || error.code === "PGRST116") throw new HttpError(403, "You can't rename this");
      throw new Error(`Rename failed: ${error.message}`);
    }
    try {
      await rename(node.full, inside(dir, name));
    } catch (e) {
      await c.db.from("files").update({ name: row.name, kind: row.kind }).eq("id", id);
      diskError(e, "rename it");
    }
    console.log(`Renamed ${path.relative(ROOT, node.full)} -> ${name} (by ${c.user.email})`);
    return updated;
  });
}

/** POST /files/:id/trash — move to the Recycle Bin (database + disk). */
async function trashItem(c: Caller, id: string) {
  return serialized(`folders:${c.family.id}`, async () => {
    const node = await nodePath(c, id, "any");
    const bin = await recyclePath(c, id);
    await mkdir(path.dirname(bin), { recursive: true });
    try {
      await rename(node.full, bin);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") diskError(e, "delete it");
      // Missing on disk already: just record the deletion.
    }
    const { error } = await c.db.rpc("trash_file", { fid: id });
    if (error) {
      await rename(bin, node.full).catch(() => {});
      throw new HttpError(403, `Couldn't delete: ${error.message}`);
    }
    console.log(`Deleted ${path.relative(ROOT, node.full)} (by ${c.user.email})`);
    return { ok: true };
  });
}

/** POST /files/:id/restore — back to where it was (or the top of My Files if that folder is gone). */
async function restoreItem(c: Caller, id: string) {
  return serialized(`folders:${c.family.id}`, async () => {
    const row = await getRow(c, id);
    if (!row.deleted_at || row.trashed_with) throw new HttpError(409, "That item isn't in the Recycle Bin");

    // Original folder still there (and not deleted)? Otherwise restore to the top level.
    let parentId = row.parent_id;
    if (parentId) {
      const { data: parent } = await c.db.from("files").select("id, deleted_at").eq("id", parentId).maybeSingle();
      if (!parent || parent.deleted_at) parentId = null;
    }
    const parentDir = parentId ? await folderPath(c, parentId) : await memberDir(c, row.owner_id);
    await mkdir(parentDir, { recursive: true });
    const name = uniqueName(row.name, await takenNames(c, parentId, row.owner_id, parentDir, id), row.kind !== "folder");

    const { error } = await c.db.rpc("restore_file", { fid: id, new_parent: parentId, new_name: name });
    if (error) throw new HttpError(403, `Couldn't restore: ${error.message}`);

    const bin = await recyclePath(c, id);
    const dest = inside(parentDir, name);
    try {
      await rename(bin, dest);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") {
        if (row.kind === "folder") await mkdir(dest, { recursive: true }); // nothing on disk to bring back
      } else {
        await c.db.rpc("trash_file", { fid: id });
        diskError(e, "restore it");
      }
    }
    console.log(`Restored ${path.relative(ROOT, dest)} (by ${c.user.email})`);
    return { ok: true, name, parentId };
  });
}

/** POST /files/:id/purge — delete permanently (must already be in the Recycle Bin). */
async function purgeItem(c: Caller, id: string) {
  return serialized(`folders:${c.family.id}`, async () => {
    const row = await getRow(c, id);
    if (!row.deleted_at || row.trashed_with) throw new HttpError(409, "Only items in the Recycle Bin can be deleted permanently");
    const { data: gone, error } = await c.db.from("files").delete().eq("id", id).select("id");
    if (error) throw new Error(`Delete failed: ${error.message}`);
    if (!gone?.length) throw new HttpError(403, "Only the owner can delete this permanently");
    await rm(await recyclePath(c, id), { recursive: true, force: true }).catch((e) => console.error(`Couldn't remove ${id} from disk:`, e));
    console.log(`Permanently deleted "${row.name}" (by ${c.user.email})`);
    return { ok: true };
  });
}

/** GET /content/:token/:name — stream a file (with Range support, so videos can seek). */
async function serveContent(req: IncomingMessage, res: ServerResponse, token: string, url: URL) {
  const rel = readLinkToken(token);
  if (!rel) throw new HttpError(403, "This link has expired. Open the file again.");
  const full = inside(ROOT, ...rel.split(path.sep));
  const info = await stat(full).catch(() => null);
  if (!info?.isFile()) throw new HttpError(404, "File not found on the home drive");

  const name = path.basename(full);
  const disposition = url.searchParams.has("download") ? "attachment" : "inline";
  const headers: Record<string, string | number> = {
    "Content-Type": contentType(name),
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=3600",
    "Content-Disposition": `${disposition}; filename*=UTF-8''${encodeURIComponent(name)}`,
    "X-Content-Type-Options": "nosniff",
  };

  let start = 0;
  let end = info.size - 1;
  const range = req.headers.range?.match(/^bytes=(\d*)-(\d*)$/);
  if (range && info.size > 0 && (range[1] || range[2])) {
    if (range[1]) {
      start = Number(range[1]);
      if (range[2]) end = Math.min(Number(range[2]), info.size - 1);
    } else {
      start = Math.max(0, info.size - Number(range[2])); // "bytes=-500": the last 500 bytes
    }
    if (start > end || start >= info.size) {
      res.writeHead(416, { "Content-Range": `bytes */${info.size}` }).end();
      return;
    }
    res.writeHead(206, { ...headers, "Content-Range": `bytes ${start}-${end}/${info.size}`, "Content-Length": end - start + 1 });
  } else {
    res.writeHead(200, { ...headers, "Content-Length": info.size });
  }
  if (req.method === "HEAD" || info.size === 0) {
    res.end();
    return;
  }
  await pipeline(createReadStream(full, { start, end }), res).catch(() => {
    /* viewer closed the connection (e.g. skipped ahead in a video) */
  });
}

/** POST /folders { name, parentId } — create a folder in the database and on disk. */
async function createFolder(c: Caller, body: Record<string, unknown>) {
  const requested = typeof body.name === "string" ? body.name.trim() : "";
  const parentId = typeof body.parentId === "string" ? body.parentId : null;
  const problem = nameProblem(requested);
  if (problem) throw new HttpError(400, problem);

  // One folder creation at a time per family, so duplicate-name checks can't race.
  return serialized(`folders:${c.family.id}`, async () => {
    const parentDir = parentId ? await folderPath(c, parentId) : await memberDir(c, c.user.id);

    let siblings = c.db.from("files").select("name").is("deleted_at", null);
    siblings = parentId ? siblings.eq("parent_id", parentId) : siblings.is("parent_id", null).eq("owner_id", c.user.id);
    const { data: taken, error: sErr } = await siblings;
    if (sErr) throw new Error(`Sibling lookup failed: ${sErr.message}`);
    const name = uniqueName(requested, taken.map((t) => t.name));

    // Database first (RLS decides whether this user may create here)…
    const { data: row, error: insErr } = await c.db
      .from("files")
      .insert({ family_id: c.family.id, owner_id: c.user.id, parent_id: parentId, name, kind: "folder" })
      .select()
      .single();
    if (insErr) {
      console.error(`Folder insert refused for ${c.user.email}: ${insErr.code} ${insErr.message}`);
      if (insErr.code === "42501") throw new HttpError(403, "You can't create folders here");
      throw new Error(`Insert failed: ${insErr.message}`);
    }

    // …then the drive. If that fails, undo the database row.
    try {
      await mkdir(inside(parentDir, name), { recursive: true });
    } catch (e) {
      await c.db.from("files").delete().eq("id", row.id);
      throw e;
    }
    console.log(`Created folder ${path.relative(ROOT, inside(parentDir, name))} (by ${c.user.email})`);
    return row;
  });
}

/** Keep this much free on the drive no matter what. */
const RESERVE_BYTES = 1024 ** 3;

/**
 * POST /files?name=…&parentId=… with the raw file as the body.
 * Streams to a hidden .part file next to its destination, then (once complete) records it
 * in the database and renames it into place, so a half-uploaded file never shows up.
 */
async function uploadFile(c: Caller, req: IncomingMessage, url: URL) {
  const requested = (url.searchParams.get("name") ?? "").trim();
  const parentId = url.searchParams.get("parentId") || null;
  const problem = nameProblem(requested);
  if (problem) throw new HttpError(400, problem);

  const declared = Number(req.headers["content-length"]);
  if (!Number.isFinite(declared) || declared < 0) throw new HttpError(411, "File size (Content-Length) is required");
  const disk = await statfs(ROOT);
  if (declared > disk.bavail * disk.bsize - RESERVE_BYTES) throw new HttpError(507, "Not enough space on the home drive");

  const parentDir = parentId ? await folderPath(c, parentId) : await memberDir(c, c.user.id);
  await mkdir(parentDir, { recursive: true });
  const part = inside(parentDir, `.upload-${randomUUID()}.part`);

  try {
    await pipeline(req, createWriteStream(part, { flags: "wx" }));
    const { size } = await stat(part);
    if (size !== declared) throw new HttpError(400, "The upload was incomplete");

    return (await storeFile(c, { part, parentId, parentDir, requested, size, verb: "Uploaded" }))!;
  } finally {
    await rm(part, { force: true }); // no-op once renamed into place
  }
}

/** "Contract.pdf" → "Contract (before edit 2026-12-08 14.05).pdf" (no ":" — Windows forbids it). */
function beforeEditName(name: string, when = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  const stamp = `${when.getFullYear()}-${p(when.getMonth() + 1)}-${p(when.getDate())} ${p(when.getHours())}.${p(when.getMinutes())}`;
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot) : "";
  const suffix = ` (before edit ${stamp})`;
  const base = (dot > 0 ? name.slice(0, dot) : name).slice(0, 120 - suffix.length - ext.length);
  return `${base}${suffix}${ext}`;
}

/**
 * POST /files/:id/replace with the new contents as the body (the PDF editor's Save).
 * The file keeps its id, name, place, shares and favourites. Its previous contents go to the
 * Recycle Bin as "<name> (before edit <date>)", so a save can always be undone from there.
 * Allowed for anyone who may edit the file (its owner, or a member it's shared with to edit).
 */
async function replaceFile(c: Caller, req: IncomingMessage, id: string) {
  const declared = Number(req.headers["content-length"]);
  if (!Number.isFinite(declared) || declared <= 0) throw new HttpError(411, "File size (Content-Length) is required");
  const disk = await statfs(ROOT);
  if (declared > disk.bavail * disk.bsize - RESERVE_BYTES) throw new HttpError(507, "Not enough space on the home drive");

  const node = await nodePath(c, id, "file");
  const dir = path.dirname(node.full);
  const part = inside(dir, `.upload-${randomUUID()}.part`);
  try {
    await pipeline(req, createWriteStream(part, { flags: "wx" }));
    const { size } = await stat(part);
    if (size !== declared) throw new HttpError(400, "The upload was incomplete");

    return await serialized(`folders:${c.family.id}`, async () => {
      const row = await getRow(c, id);
      const old = await stat(node.full).catch(() => null);
      if (!old?.isFile()) throw new HttpError(404, "File not found on the home drive");

      // Database first: RLS decides whether this user may edit the file.
      const { data: updated, error } = await c.db.from("files").update({ size }).eq("id", id).select().maybeSingle();
      if (error || !updated) throw new HttpError(403, "You can't edit this file. Save a copy instead.");
      const undoSize = () => c.db.from("files").update({ size: old.size }).eq("id", id);

      // The previous version, inserted straight into the Recycle Bin. Next to the file if this user
      // may add files there, otherwise at the top of their own My Files (where a restore puts it).
      const backup = { family_id: c.family.id, owner_id: c.user.id, name: beforeEditName(row.name), kind: row.kind, size: old.size, deleted_at: new Date().toISOString() };
      let ins = await c.db.from("files").insert({ ...backup, parent_id: row.parent_id }).select("id").single();
      if (ins.error?.code === "42501" && row.parent_id) ins = await c.db.from("files").insert({ ...backup, parent_id: null }).select("id").single();
      if (ins.error) {
        await undoSize();
        throw new Error(`Couldn't keep the previous version: ${ins.error.message}`);
      }
      const backupId = ins.data.id as string;
      const undoBackup = () => c.db.from("files").delete().eq("id", backupId);

      const bin = await recyclePath(c, backupId);
      await mkdir(path.dirname(bin), { recursive: true });
      try {
        await rename(node.full, bin);
      } catch (e) {
        await undoSize();
        await undoBackup();
        diskError(e, "save it");
      }
      try {
        await rename(part, node.full);
      } catch (e) {
        await rename(bin, node.full).catch(() => {});
        await undoSize();
        await undoBackup();
        diskError(e, "save it");
      }
      console.log(`Edited ${path.relative(ROOT, node.full)} (${old.size} -> ${size} bytes, by ${c.user.email})`);
      return updated;
    });
  } finally {
    await rm(part, { force: true }); // no-op once renamed into place
  }
}

/**
 * Record a fully written `.part` file in Supabase and move it into place under a free name.
 * With `skipDuplicates`, a file with the same name and size already in the folder means
 * "already there": returns null and leaves the .part for the caller to remove.
 */
async function storeFile(
  c: Caller,
  o: { part: string; parentId: string | null; parentDir: string; requested: string; size: number; verb: string; skipDuplicates?: boolean }
) {
  const { part, parentId, parentDir, requested, size } = o;
  return serialized(`folders:${c.family.id}`, async () => {
    // Avoid names already used in the folder, in the database or on disk.
    let siblings = c.db.from("files").select("name, size").is("deleted_at", null);
    siblings = parentId ? siblings.eq("parent_id", parentId) : siblings.is("parent_id", null).eq("owner_id", c.user.id);
    const { data: taken, error: sErr } = await siblings;
    if (sErr) throw new Error(`Sibling lookup failed: ${sErr.message}`);
    if (o.skipDuplicates && taken.some((t) => t.name.toLowerCase() === requested.toLowerCase() && Number(t.size) === size)) return null;
    const onDisk = await readdir(parentDir);
    const name = uniqueName(requested, [...taken.map((t) => t.name), ...onDisk], true);

    const { data: row, error: insErr } = await c.db
      .from("files")
      .insert({ family_id: c.family.id, owner_id: c.user.id, parent_id: parentId, name, kind: kindFromName(name), size })
      .select()
      .single();
    if (insErr) {
      console.error(`File insert refused for ${c.user.email}: ${insErr.code} ${insErr.message}`);
      if (insErr.code === "42501") throw new HttpError(403, "You can't add files here");
      throw new Error(`Insert failed: ${insErr.message}`);
    }
    try {
      await rename(part, inside(parentDir, name));
    } catch (e) {
      await c.db.from("files").delete().eq("id", row.id);
      throw e;
    }
    console.log(`${o.verb} ${path.relative(ROOT, inside(parentDir, name))} (${size} bytes, by ${c.user.email})`);
    return row;
  });
}

/* ─────────────── Google Photos import ─────────────── */

interface ImportJob {
  id: string;
  userId: string;
  caller: Caller; // refreshed on every status poll, so long imports keep a valid Supabase token
  total: number;
  imported: number;
  skipped: number;
  failed: { name: string; reason: string }[];
  current: string[];
  finished: boolean;
  error: string | null;
  finishedAt?: number;
}
const importJobs = new Map<string, ImportJob>();
const IMPORT_WORKERS = 3;

const googleToken = (body: Record<string, unknown>) => {
  const t = body.googleToken;
  if (typeof t !== "string" || t.length < 20 || t.length > 4096) throw new HttpError(400, "Connect Google Photos first");
  return t;
};

function asHttp(e: unknown): never {
  if (e instanceof GoogleError) throw new HttpError(e.status, e.message);
  throw e;
}

/** A safe file name for something picked in Google Photos. */
function pickedName(item: PickedItem): string {
  const raw = (item.mediaFile?.filename ?? "").replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").replace(/[. ]+$/, "").trim();
  if (raw && !nameProblem(raw)) return raw;
  const ext = item.type === "VIDEO" ? "mp4" : (item.mediaFile?.mimeType?.split("/")[1] ?? "jpg").replace("jpeg", "jpg");
  return `Google Photos ${item.id.slice(0, 12)}.${ext}`;
}

async function importOne(job: ImportJob, token: string, item: PickedItem, parentId: string | null, parentDir: string) {
  const name = pickedName(item);
  job.current.push(name);
  const part = inside(parentDir, `.upload-${randomUUID()}.part`);
  try {
    const res = await downloadPicked(token, item);
    const declared = Number(res.headers.get("content-length"));
    const disk = await statfs(ROOT);
    const free = disk.bavail * disk.bsize - RESERVE_BYTES;
    if (free <= 0 || (Number.isFinite(declared) && declared > free)) throw new HttpError(507, "Not enough space on the home drive");
    await pipeline(Readable.fromWeb(res.body as import("node:stream/web").ReadableStream), createWriteStream(part, { flags: "wx" }));
    if (item.createTime) {
      const t = new Date(item.createTime);
      if (!isNaN(+t)) await utimes(part, t, t).catch(() => {});
    }
    const { size } = await stat(part);
    const row = await storeFile(job.caller, { part, parentId, parentDir, requested: name, size, verb: "Imported from Google Photos", skipDuplicates: true });
    if (row) job.imported++;
    else job.skipped++;
  } catch (e) {
    // These stop the whole import instead of failing every remaining item one by one.
    if (e instanceof HttpError && e.status === 507) throw e;
    if (e instanceof GoogleError && e.status === 401) throw new Error("Google access expired (it lasts about an hour). Pick the rest again; photos already copied are skipped.");
    if (e instanceof Error && /JWT|PGRST301/i.test(e.message)) throw new Error("Your Zendri Space sign-in expired. Keep Zendri Space open until the import finishes, then pick the rest again.");
    job.failed.push({ name, reason: e instanceof Error ? e.message : "Unknown error" });
  } finally {
    job.current = job.current.filter((n) => n !== name);
    await rm(part, { force: true });
  }
}

/** POST /google/import { googleToken, sessionId, parentId } → { jobId }. Runs in the background. */
async function startImport(c: Caller, body: Record<string, unknown>) {
  const token = googleToken(body);
  if (!validSessionId(body.sessionId)) throw new HttpError(400, "Missing Google Photos session");
  const sessionId = body.sessionId;
  const parentId = typeof body.parentId === "string" && body.parentId ? body.parentId : null;
  const parentDir = parentId ? await folderPath(c, parentId) : await memberDir(c, c.user.id);
  await mkdir(parentDir, { recursive: true });

  const items = await listPicked(token, sessionId).catch(asHttp);
  if (!items.length) throw new HttpError(400, "No photos were picked");

  const job: ImportJob = { id: randomUUID(), userId: c.user.id, caller: c, total: items.length, imported: 0, skipped: 0, failed: [], current: [], finished: false, error: null };
  importJobs.set(job.id, job);
  console.log(`Google Photos import of ${items.length} items started by ${c.user.email}`);

  void (async () => {
    const queue = [...items];
    let stop: string | null = null;
    const worker = async () => {
      while (!stop && queue.length) {
        const item = queue.shift()!;
        try {
          await importOne(job, token, item, parentId, parentDir);
        } catch (e) {
          stop = e instanceof Error ? e.message : "Import stopped";
        }
      }
    };
    await Promise.all(Array.from({ length: IMPORT_WORKERS }, worker));
    if (stop) {
      job.error = stop;
      for (const item of queue) job.failed.push({ name: pickedName(item), reason: "Not imported (import stopped)" });
    }
    job.finished = true;
    job.finishedAt = Date.now();
    await deleteSession(token, sessionId);
    console.log(`Google Photos import finished: ${job.imported} imported, ${job.skipped} skipped, ${job.failed.length} failed${stop ? ` (${stop})` : ""}`);
  })();

  return { jobId: job.id, total: items.length };
}

/** GET /google/import/:id → progress. Only the person who started it can see it. */
function importStatus(c: Caller, id: string) {
  const job = importJobs.get(id);
  if (!job || job.userId !== c.user.id) throw new HttpError(404, "Import not found");
  job.caller = c;
  for (const [k, j] of importJobs) if (j.finishedAt && Date.now() - j.finishedAt > 3600_000) importJobs.delete(k);
  const { caller: _c, userId: _u, finishedAt: _f, ...view } = job;
  return view;
}

const server = createServer(async (req, res) => {
  if (proxyLiveTranslate(req, res)) return; // Live Translate API (does its own CORS + auth)
  cors(req, res);
  if (req.method === "OPTIONS") {
    res.writeHead(204).end();
    return;
  }
  const url = new URL(req.url ?? "/", "http://agent");
  try {
    if (req.method === "GET" && url.pathname === "/health") {
      return send(res, 200, { ok: true });
    }
    if (req.method === "GET" && url.pathname === "/storage") {
      await caller(req); // signed-in family members only
      const st = await statfs(ROOT);
      return send(res, 200, { total: st.blocks * st.bsize, free: st.bavail * st.bsize });
    }
    const content = url.pathname.match(/^\/content\/([^/]+)\/[^/]*$/);
    if ((req.method === "GET" || req.method === "HEAD") && content) {
      return await serveContent(req, res, content[1], url);
    }
    const thumb = url.pathname.match(/^\/thumb\/([^/]+)\/[^/]*$/);
    if (req.method === "GET" && thumb) {
      return await serveThumb(res, thumb[1]);
    }
    if (req.method === "POST" && url.pathname === "/google/sessions") {
      await caller(req); // family members only
      const s = await createSession(googleToken(await readJson(req))).catch(asHttp);
      return send(res, 200, { id: s.id, pickerUri: s.pickerUri, pollMs: durationMs(s.pollingConfig?.pollInterval, 3000), timeoutMs: durationMs(s.pollingConfig?.timeoutIn, 15 * 60_000) });
    }
    const gs = url.pathname.match(/^\/google\/sessions\/([A-Za-z0-9_-]{1,200})\/status$/);
    if (req.method === "POST" && gs) {
      await caller(req);
      const s = await getSession(googleToken(await readJson(req)), gs[1]).catch(asHttp);
      return send(res, 200, { mediaItemsSet: !!s.mediaItemsSet });
    }
    if (req.method === "POST" && url.pathname === "/google/import") {
      const c = await caller(req);
      return send(res, 200, await startImport(c, await readJson(req)));
    }
    const gi = url.pathname.match(/^\/google\/import\/([0-9a-f-]{36})$/);
    if (req.method === "GET" && gi) {
      const c = await caller(req);
      return send(res, 200, importStatus(c, gi[1]));
    }
    if (req.method === "POST" && url.pathname === "/files/links") {
      const c = await caller(req);
      return send(res, 200, await fileLinks(c, await readJson(req)));
    }
    const op = url.pathname.match(/^\/files\/([0-9a-f-]{36})\/(link|rename|trash|restore|purge)$/);
    if (req.method === "POST" && op) {
      const c = await caller(req);
      const [, id, action] = op;
      if (action === "link") return send(res, 200, await fileLink(c, id));
      if (action === "rename") return send(res, 200, await renameItem(c, id, await readJson(req)));
      if (action === "trash") return send(res, 200, await trashItem(c, id));
      if (action === "restore") return send(res, 200, await restoreItem(c, id));
      return send(res, 200, await purgeItem(c, id));
    }
    if (req.method === "POST" && url.pathname === "/files") {
      const c = await caller(req);
      return send(res, 201, await uploadFile(c, req, url));
    }
    const replace = url.pathname.match(/^\/files\/([0-9a-f-]{36})\/replace$/);
    if (req.method === "POST" && replace) {
      const c = await caller(req);
      return send(res, 200, await replaceFile(c, req, replace[1]));
    }
    if (req.method === "POST" && url.pathname === "/folders") {
      const c = await caller(req);
      return send(res, 201, await createFolder(c, await readJson(req)));
    }
    if (req.method === "POST" && url.pathname === "/family/ensure") {
      const { user, family } = await caller(req);
      const result = await ensureFamilyFolder(ROOT, family.id, family.name);
      if (result.created) console.log(`Created "${result.folder}" for family ${family.id} (by ${user.email})`);
      return send(res, 200, result);
    }
    send(res, 404, { error: "Not found" });
  } catch (e) {
    if (e instanceof HttpError) return send(res, e.status, { error: e.message });
    console.error(e);
    send(res, 500, { error: "Agent error" });
  }
});

// Big uploads over a home connection can take a long time; don't cut them off.
server.requestTimeout = 0;

server.on("upgrade", (req, socket, head) => {
  if (!proxyLiveTranslateUpgrade(req, socket, head)) socket.destroy();
});

server.listen(PORT, () => {
  console.log(`Zendri Space agent on http://localhost:${PORT}, storing files in ${ROOT}`);
});

// Exit when the agent's code or .env changes; run.cmd restarts it with the new code/settings.
// (Not `node --watch`: that waits for a file change after a crash instead of exiting.)
const here = path.dirname(fileURLToPath(import.meta.url));
let reloadTimer: NodeJS.Timeout | undefined;
watch(here, (_event, file) => {
  if (!file || !/(\.ts|^\.env)$/.test(file)) return; // code or settings changed
  clearTimeout(reloadTimer);
  reloadTimer = setTimeout(() => {
    console.log(`${file} changed, restarting…`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  }, 500);
});

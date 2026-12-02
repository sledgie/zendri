/**
 * HOMEROOM agent — runs on the PC that stores the family files.
 *
 * Every request carries the user's Supabase access token. The agent checks it with
 * Supabase and reads the user's family *as that user* (RLS applies), so it never
 * trusts a family id, name, or path sent by the browser.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createClient } from "@supabase/supabase-js";
import path from "node:path";
import { createWriteStream, watch } from "node:fs";
import { mkdir, readdir, rename, rm, stat, statfs } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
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
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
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

/** Absolute path on disk of an existing folder row, built from its ancestors' names. */
async function folderPath(c: Caller, folderId: string) {
  const { data: chain, error } = await c.db.rpc("file_ancestry", { fid: folderId });
  if (error) throw new Error(`Ancestry lookup failed: ${error.message}`);
  const rows = (chain ?? []) as { parent_id: string | null; name: string; kind: string; owner_id: string; deleted_at: string | null }[];
  if (!rows.length) throw new HttpError(404, "Folder not found");
  const [self] = rows;
  const top = rows[rows.length - 1];
  if (self.kind !== "folder") throw new HttpError(400, "Not a folder");
  if (rows.some((r) => r.deleted_at)) throw new HttpError(409, "That folder is in the Recycle Bin");
  if (top.parent_id !== null) throw new Error("Folder chain is incomplete");
  const names = rows.map((r) => r.name).reverse(); // root … self
  return inside(await memberDir(c, top.owner_id), ...names);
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

    return await serialized(`folders:${c.family.id}`, async () => {
      // Avoid names already used in the folder, in the database or on disk.
      let siblings = c.db.from("files").select("name").is("deleted_at", null);
      siblings = parentId ? siblings.eq("parent_id", parentId) : siblings.is("parent_id", null).eq("owner_id", c.user.id);
      const { data: taken, error: sErr } = await siblings;
      if (sErr) throw new Error(`Sibling lookup failed: ${sErr.message}`);
      const onDisk = await readdir(parentDir);
      const name = uniqueName(requested, [...taken.map((t) => t.name), ...onDisk], true);

      const { data: row, error: insErr } = await c.db
        .from("files")
        .insert({ family_id: c.family.id, owner_id: c.user.id, parent_id: parentId, name, kind: kindFromName(name), size })
        .select()
        .single();
      if (insErr) {
        console.error(`File insert refused for ${c.user.email}: ${insErr.code} ${insErr.message}`);
        if (insErr.code === "42501") throw new HttpError(403, "You can't upload here");
        throw new Error(`Insert failed: ${insErr.message}`);
      }
      try {
        await rename(part, inside(parentDir, name));
      } catch (e) {
        await c.db.from("files").delete().eq("id", row.id);
        throw e;
      }
      console.log(`Uploaded ${path.relative(ROOT, inside(parentDir, name))} (${size} bytes, by ${c.user.email})`);
      return row;
    });
  } finally {
    await rm(part, { force: true }); // no-op once renamed into place
  }
}

const server = createServer(async (req, res) => {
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
    if (req.method === "POST" && url.pathname === "/files") {
      const c = await caller(req);
      return send(res, 201, await uploadFile(c, req, url));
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

server.listen(PORT, () => {
  console.log(`HOMEROOM agent on http://localhost:${PORT}, storing files in ${ROOT}`);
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

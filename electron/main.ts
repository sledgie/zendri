import { app, BrowserWindow, protocol, session, shell, type IpcMainInvokeEvent } from "electron";
import fs from "node:fs";
import path from "node:path";
import { BrowserManager } from "./browserManager";
import { handle, setTrustedSenderCheck, v } from "./ipc";
import * as media from "./media";
import { localMetrics } from "./metrics";
import type { AppInfo, BrowserEvent, BrowserPermission, PermissionDecision } from "../src/livetranslate/platform/desktop-api";

/**
 * Live Translate desktop runtime (Electron main process).
 *
 * Dev:  the renderer is the Vite dev server (LT_DEV_SERVER, default http://localhost:5173).
 * Prod: the built `dist/` folder is served from lt-app://bundle (never file://).
 * The page is the same /livetranslate/ entry remote family devices open in a browser.
 * LT_BUNDLE=1 serves the built dist/ even when unpackaged (used by the end-to-end tests);
 * LT_USER_DATA points the profile somewhere else (tests use a throwaway folder).
 */
const DEV_SERVER = process.env.LT_BUNDLE ? "" : process.env.LT_DEV_SERVER || (app.isPackaged ? "" : "http://localhost:5173");
if (process.env.LT_USER_DATA) app.setPath("userData", process.env.LT_USER_DATA);
const APP_SCHEME = "lt-app";
const APP_ORIGIN = DEV_SERVER ? new URL(DEV_SERVER).origin : `${APP_SCHEME}://bundle`;
const START_URL = `${APP_ORIGIN}/livetranslate/index.html`;
const API_URL = process.env.LT_API_URL || "http://127.0.0.1:8788";
const DIST_DIR = path.join(app.getAppPath(), "dist");

protocol.registerSchemesAsPrivileged([
  { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
  { scheme: media.MEDIA_SCHEME, privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, corsEnabled: true } },
]);

// One window, one Browser Manager.
if (!app.requestSingleInstanceLock()) app.quit();

let win: BrowserWindow | null = null;
let browser: BrowserManager | null = null;

const isAppUrl = (u: string) => {
  try {
    // Not URL.origin: Node reports "null" as the origin of custom schemes such as lt-app://.
    const x = new URL(u);
    return `${x.protocol}//${x.host}` === APP_ORIGIN;
  } catch {
    return false;
  }
};

setTrustedSenderCheck((e: IpcMainInvokeEvent) => !!win && e.sender === win.webContents && e.senderFrame === win.webContents.mainFrame && isAppUrl(e.senderFrame.url));

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https: lt-media:",
  "media-src 'self' blob: https: lt-media:",
  "font-src 'self' data:",
  // Supabase, the Live Translate API (local or through the HOMEROOM agent) and its WebSocket.
  "connect-src 'self' https: wss: http://127.0.0.1:* ws://127.0.0.1:* http://localhost:* ws://localhost:* lt-media:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-src https:",
].join("; ");

function serveBundle(request: Request): Response {
  const { pathname } = new URL(request.url);
  const rel = decodeURIComponent(pathname).replace(/^\/+/, "") || "livetranslate/index.html";
  const file = path.normalize(path.join(DIST_DIR, rel));
  if (!file.startsWith(DIST_DIR + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    return new Response("Not found", { status: 404 });
  }
  const ext = path.extname(file).toLowerCase();
  const types: Record<string, string> = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript",
    ".css": "text/css",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".json": "application/json",
    ".woff2": "font/woff2",
    ".ico": "image/x-icon",
    ".webp": "image/webp",
    ".jpg": "image/jpeg",
  };
  const headers: Record<string, string> = { "content-type": types[ext] ?? "application/octet-stream" };
  if (ext === ".html") headers["content-security-policy"] = CSP;
  return new Response(fs.readFileSync(file), { headers });
}

function send(channel: string, payload: unknown) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function windowState() {
  return { maximized: !!win?.isMaximized(), focused: !!win?.isFocused() };
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    show: false,
    title: "Live Translate",
    backgroundColor: "#0b0e13",
    // The React title bar draws the caption buttons; Windows keeps snap and resize.
    titleBarStyle: "hidden",
    // Website fullscreen stays inside the browser workspace instead of taking over the screen.
    fullscreenable: false,
    icon: path.join(app.getAppPath(), "electron", "resources", "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: false,
      webviewTag: false,
    },
  });

  browser = new BrowserManager(win, (e: BrowserEvent) => send("lt:browser-event", e));

  const wc = win.webContents;
  // The app window only ever shows the app.
  wc.on("will-navigate", (e) => {
    if (!isAppUrl(e.url)) e.preventDefault();
  });
  wc.on("will-attach-webview", (e) => e.preventDefault());
  wc.setWindowOpenHandler(({ url }) => {
    // Links the app opens on purpose (help, privacy) go to the system browser, https only.
    if (/^https:\/\//i.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });

  for (const ev of ["maximize", "unmaximize", "focus", "blur", "restore"] as const) {
    win.on(ev as "maximize", () => send("lt:window-state", windowState()));
  }
  win.once("ready-to-show", () => win?.show());
  win.on("closed", () => {
    browser?.dispose();
    browser = null;
    win = null;
  });

  void win.loadURL(START_URL);
}

function configureAppSession() {
  const ses = session.defaultSession;
  // The app UI may use: microphone (only after the user picks it), clipboard writes.
  ses.setPermissionRequestHandler((wc, permission, callback, details) => {
    const fromApp = win && wc === win.webContents && isAppUrl(details.requestingUrl);
    if (!fromApp) return callback(false);
    if (permission === "media") {
      const types = (details as { mediaTypes?: string[] }).mediaTypes ?? [];
      return callback(types.every((t) => t === "audio"));
    }
    return callback(permission === "clipboard-sanitized-write" || permission === "display-capture");
  });
  ses.setPermissionCheckHandler((wc, permission, origin) => {
    if (!win || wc !== win.webContents || !isAppUrl(origin)) return false;
    return permission === "media" || permission === "clipboard-sanitized-write" || permission === "display-capture";
  });
  // getDisplayMedia() from the app captures exactly one browser tab, and only right after
  // the user authorised it (audio.prepareTabCapture). Anything else is refused.
  ses.setDisplayMediaRequestHandler((req, callback) => {
    const fromApp = !!win && !!req.frame && req.frame === win.webContents.mainFrame;
    const target = fromApp ? browser?.takeCaptureGrant() : null;
    if (!target) return callback(null as unknown as Parameters<typeof callback>[0]);
    // enableLocalEcho: keep the tab playing through the speakers while it's captured
    // (Electron mutes a captured frame's local playback by default).
    callback({ video: target.mainFrame, audio: target.mainFrame, enableLocalEcho: true });
  });
}

/* ───────────── IPC (the whole renderer-facing surface) ───────────── */

const PERMS: BrowserPermission[] = ["audio", "camera", "notifications", "autoplay"];
const decision = v.oneOf<PermissionDecision>("ask", "allow", "block");
const permMap = v.object({ audio: decision, camera: decision, notifications: decision, autoplay: decision });
const sitePerms = v.record(
  v.string(253, /^[A-Za-z0-9.:\-[\]]+$/),
  (x, p) => {
    if (typeof x !== "object" || x === null) throw new Error(`${p}: expected an object`);
    const out: Partial<Record<BrowserPermission, PermissionDecision>> = {};
    for (const [k, val] of Object.entries(x)) {
      if (!PERMS.includes(k as BrowserPermission)) throw new Error(`${p}: unknown permission ${k}`);
      out[k as BrowserPermission] = decision(val, `${p}.${k}`);
    }
    return out;
  },
);
const bounds = v.object({ x: v.number(-10000, 20000), y: v.number(-10000, 20000), width: v.number(0, 20000), height: v.number(0, 20000) });
const uuidOrNull = v.nullable(v.string(64, /^[0-9a-f-]{36}$/i));
const short = v.optional(v.string(2000));

const needBrowser = () => {
  if (!browser) throw new Error("The browser is not ready yet.");
  return browser;
};
const needWin = () => {
  if (!win) throw new Error("The window is not ready yet.");
  return win;
};

function registerIpc() {
  handle("app:info", [], (): AppInfo => ({
    name: app.getName(),
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    platform: process.platform,
    arch: process.arch,
    packaged: app.isPackaged,
  }));

  handle("window:minimize", [], () => needWin().minimize());
  handle("window:toggleMaximize", [], () => {
    const w = needWin();
    if (w.isMaximized()) w.unmaximize();
    else w.maximize();
  });
  handle("window:close", [], () => needWin().close());
  handle("window:state", [], () => windowState());

  handle("browser:setProfile", [uuidOrNull], (_e, userId) => needBrowser().setProfile(userId));
  handle("browser:create", [v.webUrl(), v.optional(v.object({ activate: v.optional(v.bool()) }))], (_e, url, opts) => needBrowser().create(url, opts?.activate ?? true));
  handle("browser:close", [v.id()], (_e, id) => needBrowser().close(id));
  handle("browser:activate", [v.nullable(v.id())], (_e, id) => needBrowser().activate(id));
  handle("browser:navigate", [v.id(), v.webUrl()], (_e, id, url) => needBrowser().navigate(id, url));
  handle("browser:back", [v.id()], (_e, id) => needBrowser().back(id));
  handle("browser:forward", [v.id()], (_e, id) => needBrowser().forward(id));
  handle("browser:reload", [v.id()], (_e, id) => needBrowser().reload(id));
  handle("browser:stop", [v.id()], (_e, id) => needBrowser().stop(id));
  handle("browser:list", [], () => needBrowser().list());
  handle("browser:setBounds", [bounds, v.bool()], (_e, b, hidden) => needBrowser().setBounds(b, hidden));
  handle("browser:capture", [v.id()], (_e, id) => needBrowser().capture(id));
  handle("browser:setPermissionDefaults", [permMap, sitePerms], (_e, d, s) => needBrowser().setPermissionDefaults(d, s));
  handle("browser:answerPermission", [v.id(), v.bool()], (_e, id, allow) => needBrowser().answerPermission(id, allow));
  handle("browser:setVideoFullscreen", [v.id(), v.bool()], (_e, id, on) => needBrowser().setVideoFullscreen(id, on));
  handle("browser:setOverlay", [v.object({ visible: v.bool(), original: short, translated: short, status: short })], (_e, s) => needBrowser().setOverlay(s));
  handle("browser:clearData", [v.oneOf("cache", "cookies", "all")], (_e, kind) => needBrowser().clearData(kind));

  handle("media:openVideo", [], () => media.openVideo(needWin()));
  handle("media:selectFolder", [], () => media.selectFolder(needWin()));
  handle("media:recent", [], () => media.listRecent());
  handle("media:openRecent", [v.string(64, /^[A-Za-z0-9_-]+$/)], (_e, id) => media.openRecent(id));
  handle("media:forgetRecent", [v.string(64, /^[A-Za-z0-9_-]+$/)], (_e, id) => media.forgetRecent(id));
  handle("media:stat", [v.string(64, /^[A-Za-z0-9_-]+$/)], (_e, t) => media.statToken(t));
  handle("media:markOpened", [v.string(64, /^[A-Za-z0-9_-]+$/)], (_e, t) => media.markOpened(t));

  handle("audio:prepareTabCapture", [v.id()], (_e, id) => needBrowser().grantTabCapture(id));

  handle("system:metrics", [], () => localMetrics(browser?.count ?? 0));
  handle("config:apiUrl", [], () => API_URL);
}

/* ───────────── Lifecycle ───────────── */

// No remote debugging, no Node in any web content.
app.on("web-contents-created", (_e, contents) => {
  contents.on("will-attach-webview", (e) => e.preventDefault());
});

app.on("second-instance", () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

app.whenReady().then(() => {
  if (!DEV_SERVER) protocol.handle(APP_SCHEME, serveBundle);
  protocol.handle(media.MEDIA_SCHEME, media.handleMediaRequest);
  configureAppSession();
  registerIpc();
  createWindow();
});

app.on("window-all-closed", () => app.quit());

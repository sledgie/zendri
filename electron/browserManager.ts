import { app, session as electronSession, WebContentsView, type BrowserWindow, type Session, type WebContents } from "electron";
import path from "node:path";
import fs from "node:fs";
import type {
  Bounds,
  BrowserEvent,
  BrowserPermission,
  DownloadState,
  PermissionDecision,
  TabState,
} from "../src/livetranslate/platform/desktop-api";

/**
 * Browser Manager: owns every real browser tab (one WebContentsView each).
 *
 * - Tabs live in the main process; React only sees TabState snapshots and sends commands over IPC.
 * - Each signed-in family member gets their own persistent session partition, so cookies,
 *   logins and storage are never shared between people. Before sign-in a throwaway guest
 *   partition is used.
 * - Only http(s) pages can load in a tab. Tabs never get a preload script or Node.js.
 * - Website fullscreen is contained: the window itself is not fullscreenable, so a page's
 *   fullscreen element fills the tab's own bounds, and React switches to expanded video mode.
 */

const GUEST = "guest";
const PERMISSION_PROMPT_TIMEOUT_MS = 60_000;

interface Tab {
  id: string;
  view: WebContentsView;
  state: TabState;
  videoTimer?: NodeJS.Timeout;
}

type Emit = (e: BrowserEvent) => void;

const isWebUrl = (s: string) => /^https?:\/\//i.test(s) || s === "about:blank";

/** Strips "Electron/x" and the app name so sites treat tabs as ordinary Chrome. */
function chromeUserAgent(s: Session) {
  return s.getUserAgent().replace(/\s(Electron|live-translate|react-vite-tailwind)\/\S+/gi, "");
}

export class BrowserManager {
  private tabs = new Map<string, Tab>();
  private order: string[] = [];
  private activeId: string | null = null;
  private bounds: Bounds = { x: 0, y: 0, width: 0, height: 0 };
  private hidden = true;
  private profile = GUEST;
  private seq = 0;
  private configured = new WeakSet<Session>();
  private permissionDefaults: Record<BrowserPermission, PermissionDecision> = {
    audio: "ask",
    camera: "block",
    notifications: "block",
    autoplay: "allow",
  };
  private sitePermissions: Record<string, Partial<Record<BrowserPermission, PermissionDecision>>> = {};
  private pendingPrompts = new Map<string, { resolve: (ok: boolean) => void; timer: NodeJS.Timeout }>();
  private overlay: WebContentsView | null = null;
  private overlayState: { visible: boolean; original?: string; translated?: string; status?: string } = { visible: false };
  /** Tab whose audio the app's next getDisplayMedia() call may capture. */
  private captureGrant: { tabId: string; expires: number } | null = null;

  constructor(
    private win: BrowserWindow,
    private emit: Emit,
  ) {}

  /* ───────────── Profiles (per-user session isolation) ───────────── */

  private partitionFor(profile: string) {
    return profile === GUEST ? "lt-browser-guest" : `persist:lt-browser-${profile}`;
  }

  private currentSession(): Session {
    const s = electronSession.fromPartition(this.partitionFor(this.profile));
    this.configureSession(s);
    return s;
  }

  setProfile(userId: string | null) {
    const next = userId ?? GUEST;
    if (next === this.profile) return;
    // A different person: their tabs must not stay open under the new profile.
    for (const id of [...this.order]) this.close(id);
    this.profile = next;
  }

  /* ───────────── Tabs ───────────── */

  list(): TabState[] {
    return this.order.map((id) => this.tabs.get(id)!.state);
  }

  get count() {
    return this.tabs.size;
  }

  create(url: string, activate = true): TabState {
    if (!isWebUrl(url)) throw new Error("Only http and https pages can be opened in a tab.");
    if (this.tabs.size >= 40) throw new Error("Too many tabs are open. Close some tabs first.");
    const id = `t${Date.now().toString(36)}${(this.seq += 1)}`;
    const ses = this.currentSession();
    const view = new WebContentsView({
      webPreferences: {
        session: ses,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        nodeIntegrationInSubFrames: false,
        webSecurity: true,
        allowRunningInsecureContent: false,
        spellcheck: false,
        autoplayPolicy: this.permissionDefaults.autoplay === "block" ? "document-user-activation-required" : "no-user-gesture-required",
      },
    });
    view.setBackgroundColor("#0b0e13");
    view.setVisible(false);
    const tab: Tab = {
      id,
      view,
      state: {
        id,
        url,
        title: "New tab",
        favicon: null,
        loading: true,
        canGoBack: false,
        canGoForward: false,
        audible: false,
        fullscreen: false,
        videoCount: 0,
        error: null,
      },
    };
    this.tabs.set(id, tab);
    this.order.push(id);
    this.wire(tab);
    this.win.contentView.addChildView(view);
    void view.webContents.loadURL(url).catch(() => {
      /* reported through did-fail-load */
    });
    this.emit({ type: "tab-updated", tab: tab.state });
    if (activate) this.activate(id);
    return tab.state;
  }

  close(id: string) {
    const tab = this.tabs.get(id);
    if (!tab) return;
    clearInterval(tab.videoTimer);
    this.win.contentView.removeChildView(tab.view);
    tab.view.webContents.close();
    this.tabs.delete(id);
    this.order = this.order.filter((x) => x !== id);
    if (this.captureGrant?.tabId === id) this.captureGrant = null;
    if (this.activeId === id) this.activeId = null;
    this.emit({ type: "tab-closed", tabId: id });
    this.layout();
  }

  activate(id: string | null) {
    if (id !== null && !this.tabs.has(id)) throw new Error("That tab no longer exists.");
    this.activeId = id;
    if (id) {
      // Re-adding moves the view to the top of the stack; the overlay goes above it.
      this.win.contentView.addChildView(this.tabs.get(id)!.view);
      if (this.overlay) this.win.contentView.addChildView(this.overlay);
    }
    this.layout();
  }

  private tab(id: string): Tab {
    const t = this.tabs.get(id);
    if (!t) throw new Error("That tab no longer exists.");
    return t;
  }

  navigate(id: string, url: string) {
    if (!isWebUrl(url)) throw new Error("Only http and https pages can be opened in a tab.");
    const t = this.tab(id);
    t.state = { ...t.state, error: null };
    void t.view.webContents.loadURL(url).catch(() => {});
  }

  back(id: string) {
    const h = this.tab(id).view.webContents.navigationHistory;
    if (h.canGoBack()) h.goBack();
  }

  forward(id: string) {
    const h = this.tab(id).view.webContents.navigationHistory;
    if (h.canGoForward()) h.goForward();
  }

  reload(id: string) {
    const t = this.tab(id);
    t.state = { ...t.state, error: null };
    // A failed page has no history entry of its own, so retry its URL.
    if (t.state.url && t.view.webContents.getURL() !== t.state.url) void t.view.webContents.loadURL(t.state.url).catch(() => {});
    else t.view.webContents.reload();
  }

  stop(id: string) {
    this.tab(id).view.webContents.stop();
  }

  async capture(id: string): Promise<string | null> {
    const t = this.tab(id);
    if (t.view.webContents.isDestroyed()) return null;
    const img = await t.view.webContents.capturePage();
    return img.isEmpty() ? null : img.toDataURL();
  }

  setBounds(b: Bounds, hidden: boolean) {
    const zoom = this.win.webContents.getZoomFactor();
    this.bounds = {
      x: Math.round(b.x * zoom),
      y: Math.round(b.y * zoom),
      width: Math.max(0, Math.round(b.width * zoom)),
      height: Math.max(0, Math.round(b.height * zoom)),
    };
    this.hidden = hidden;
    this.layout();
  }

  private layout() {
    for (const [id, t] of this.tabs) {
      const show = id === this.activeId && !this.hidden && this.bounds.width > 0 && this.bounds.height > 0;
      t.view.setVisible(show);
      if (show) t.view.setBounds(this.bounds);
    }
    this.layoutOverlay();
  }

  /* ───────────── Video fullscreen (contained) ───────────── */

  async setVideoFullscreen(id: string, on: boolean): Promise<boolean> {
    const wc = this.tab(id).view.webContents;
    const code = on
      ? `(() => {
          const vids = [...document.querySelectorAll('video')].filter(v => v.offsetWidth > 0 && v.offsetHeight > 0)
            .sort((a, b) => b.offsetWidth * b.offsetHeight - a.offsetWidth * a.offsetHeight);
          const v = vids[0];
          if (!v) return false;
          const p = v.parentElement, r = v.getBoundingClientRect();
          const pr = p ? p.getBoundingClientRect() : null;
          const target = pr && pr.width * pr.height <= r.width * r.height * 1.6 ? p : v;
          target.requestFullscreen().catch(() => {});
          return true;
        })()`
      : `(() => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); return true; })()`;
    const res = await wc.executeJavaScriptInIsolatedWorld(1001, [{ code }], true);
    return res === true;
  }

  /* ───────────── Subtitle overlay above the page ───────────── */

  setOverlay(state: { visible: boolean; original?: string; translated?: string; status?: string }) {
    this.overlayState = state;
    if (state.visible && !this.overlay) {
      const ov = new WebContentsView({ webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: true } });
      ov.setBackgroundColor("#00000000");
      void ov.webContents.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(OVERLAY_HTML)}`);
      ov.webContents.on("did-finish-load", () => this.pushOverlayText());
      // The overlay page is static; nothing in it may navigate.
      ov.webContents.on("will-navigate", (e) => e.preventDefault());
      ov.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      this.overlay = ov;
      this.win.contentView.addChildView(ov);
    }
    this.pushOverlayText();
    this.layoutOverlay();
  }

  private pushOverlayText() {
    if (!this.overlay || this.overlay.webContents.isLoading()) return;
    const payload = JSON.stringify({
      original: this.overlayState.original ?? "",
      translated: this.overlayState.translated ?? "",
      status: this.overlayState.status ?? "",
    });
    void this.overlay.webContents.executeJavaScript(`window.__setText(${payload})`).catch(() => {});
  }

  private layoutOverlay() {
    if (!this.overlay) return;
    const show = this.overlayState.visible && !!this.activeId && !this.hidden && this.bounds.width > 0;
    this.overlay.setVisible(show);
    if (show) {
      const h = Math.min(132, Math.round(this.bounds.height * 0.26));
      this.overlay.setBounds({ x: this.bounds.x, y: this.bounds.y + this.bounds.height - h - 56, width: this.bounds.width, height: h });
    }
  }

  /* ───────────── Audio capture authorisation ───────────── */

  grantTabCapture(id: string) {
    this.tab(id);
    this.captureGrant = { tabId: id, expires: Date.now() + 10_000 };
  }

  /** Consumes the one-time grant. Returns the tab to capture, or null to refuse. */
  takeCaptureGrant(): WebContents | null {
    const g = this.captureGrant;
    this.captureGrant = null;
    if (!g || g.expires < Date.now()) return null;
    const t = this.tabs.get(g.tabId);
    return t && !t.view.webContents.isDestroyed() ? t.view.webContents : null;
  }

  /* ───────────── Permissions ───────────── */

  setPermissionDefaults(defaults: Record<BrowserPermission, PermissionDecision>, sites: Record<string, Partial<Record<BrowserPermission, PermissionDecision>>>) {
    this.permissionDefaults = defaults;
    this.sitePermissions = sites;
  }

  answerPermission(requestId: string, allow: boolean) {
    const p = this.pendingPrompts.get(requestId);
    if (!p) return;
    clearTimeout(p.timer);
    this.pendingPrompts.delete(requestId);
    p.resolve(allow);
  }

  private decision(origin: string, perm: BrowserPermission): PermissionDecision {
    let host = origin;
    try {
      host = new URL(origin).host;
    } catch {
      /* keep origin */
    }
    return this.sitePermissions[host]?.[perm] ?? this.sitePermissions[host.replace(/^www\./, "")]?.[perm] ?? this.permissionDefaults[perm];
  }

  private configureSession(s: Session) {
    if (this.configured.has(s)) return;
    this.configured.add(s);
    s.setUserAgent(chromeUserAgent(s));

    const mapPermission = (permission: string, mediaTypes?: string[]): BrowserPermission | "fullscreen" | null => {
      if (permission === "fullscreen") return "fullscreen";
      if (permission === "notifications") return "notifications";
      if (permission === "media") return mediaTypes?.includes("video") ? "camera" : "audio";
      return null;
    };

    s.setPermissionRequestHandler((wc, permission, callback, details) => {
      const kind = mapPermission(permission, (details as { mediaTypes?: string[] }).mediaTypes);
      if (kind === "fullscreen") return callback(true); // contained, see header comment
      if (permission === "clipboard-sanitized-write") return callback(true);
      if (!kind) return callback(false); // geolocation, MIDI, USB, DRM key systems, etc.
      const origin = details.requestingUrl || wc.getURL();
      const d = this.decision(origin, kind);
      if (d !== "ask") return callback(d === "allow");
      const tab = [...this.tabs.values()].find((t) => t.view.webContents === wc);
      if (!tab) return callback(false);
      const requestId = `p${Date.now().toString(36)}${(this.seq += 1)}`;
      const timer = setTimeout(() => this.answerPermission(requestId, false), PERMISSION_PROMPT_TIMEOUT_MS);
      this.pendingPrompts.set(requestId, { resolve: callback, timer });
      let host = origin;
      try {
        host = new URL(origin).host;
      } catch {
        /* keep */
      }
      this.emit({ type: "permission-prompt", prompt: { requestId, tabId: tab.id, origin: host, permission: kind } });
    });

    s.setPermissionCheckHandler((_wc, permission, origin, details) => {
      const kind = mapPermission(permission, details.mediaType ? [details.mediaType] : undefined);
      if (kind === "fullscreen") return true;
      if (!kind) return false;
      return this.decision(origin, kind) === "allow";
    });

    // Websites may not capture the screen or other tabs.
    s.setDisplayMediaRequestHandler((_req, cb) => cb(null as unknown as Parameters<typeof cb>[0]));

    s.on("will-download", (_e, item) => {
      const dir = app.getPath("downloads");
      const base = path.basename(item.getFilename() || "download");
      let target = path.join(dir, base);
      for (let i = 1; fs.existsSync(target) && i < 1000; i++) {
        const ext = path.extname(base);
        target = path.join(dir, `${path.basename(base, ext)} (${i})${ext}`);
      }
      item.setSavePath(target);
      const id = `d${Date.now().toString(36)}${(this.seq += 1)}`;
      const snap = (state: DownloadState["state"]): DownloadState => ({
        id,
        fileName: path.basename(target),
        url: item.getURL(),
        receivedBytes: item.getReceivedBytes(),
        totalBytes: item.getTotalBytes(),
        state,
        savePath: state === "completed" ? target : null,
      });
      this.emit({ type: "download", download: snap("progressing") });
      let last = 0;
      item.on("updated", (_ev, st) => {
        if (Date.now() - last < 400) return;
        last = Date.now();
        this.emit({ type: "download", download: snap(st === "interrupted" ? "interrupted" : "progressing") });
      });
      item.once("done", (_ev, st) => this.emit({ type: "download", download: snap(st) }));
    });
  }

  /* ───────────── Per-tab events ───────────── */

  private update(tab: Tab, patch: Partial<TabState>) {
    const wc = tab.view.webContents;
    if (wc.isDestroyed()) return;
    tab.state = {
      ...tab.state,
      canGoBack: wc.navigationHistory.canGoBack(),
      canGoForward: wc.navigationHistory.canGoForward(),
      ...patch,
    };
    this.emit({ type: "tab-updated", tab: tab.state });
  }

  private async checkVideos(tab: Tab) {
    const wc = tab.view.webContents;
    if (wc.isDestroyed() || wc.isLoading()) return;
    try {
      const n = await wc.executeJavaScriptInIsolatedWorld(1001, [{ code: "document.querySelectorAll('video').length" }]);
      const count = typeof n === "number" && Number.isFinite(n) ? Math.min(99, Math.max(0, Math.floor(n))) : 0;
      if (count !== tab.state.videoCount) this.update(tab, { videoCount: count });
    } catch {
      /* page navigated away mid-check */
    }
  }

  private wire(tab: Tab) {
    const wc = tab.view.webContents;
    wc.setUserAgent(chromeUserAgent(wc.session));

    wc.on("did-start-loading", () => this.update(tab, { loading: true }));
    wc.on("did-stop-loading", () => {
      this.update(tab, { loading: false });
      void this.checkVideos(tab);
    });
    wc.on("did-navigate", (_e, url) => this.update(tab, { url, error: null, favicon: null, videoCount: 0 }));
    wc.on("did-navigate-in-page", (_e, url, isMainFrame) => {
      if (isMainFrame) this.update(tab, { url });
    });
    wc.on("page-title-updated", (_e, title) => this.update(tab, { title }));
    wc.on("page-favicon-updated", (_e, favicons) => {
      const fav = favicons.find((f) => /^(https?:|data:image\/)/.test(f)) ?? null;
      this.update(tab, { favicon: fav });
    });
    wc.on("did-fail-load", (_e, code, description, url, isMainFrame) => {
      if (!isMainFrame || code === -3) return; // -3 = aborted by a newer navigation
      this.update(tab, { loading: false, url: url || tab.state.url, error: { code, description, url }, title: "Page not available" });
    });
    wc.on("render-process-gone", (_e, d) =>
      this.update(tab, { loading: false, error: { code: -1000, description: `The page stopped working (${d.reason}).`, url: tab.state.url } }),
    );
    wc.on("audio-state-changed", (e) => {
      this.update(tab, { audible: e.audible });
      void this.checkVideos(tab);
    });
    wc.on("enter-html-full-screen", () => {
      this.update(tab, { fullscreen: true });
      this.emit({ type: "fullscreen", tabId: tab.id, fullscreen: true });
    });
    wc.on("leave-html-full-screen", () => {
      this.update(tab, { fullscreen: false });
      this.emit({ type: "fullscreen", tabId: tab.id, fullscreen: false });
    });

    // Navigation restrictions: web pages only.
    const guard = (e: { preventDefault: () => void }, url: string) => {
      if (!isWebUrl(url)) e.preventDefault();
    };
    wc.on("will-navigate", (e) => guard(e, e.url));
    wc.on("will-redirect", (e) => guard(e, e.url));
    wc.on("will-frame-navigate", (e) => {
      if (!/^(https?:|about:|data:|blob:)/i.test(e.url)) e.preventDefault();
    });

    // Pop-ups become tabs the app controls (and the app decides whether to open them).
    wc.setWindowOpenHandler(({ url }) => {
      if (isWebUrl(url) && url !== "about:blank") this.emit({ type: "tab-open-request", url, fromTabId: tab.id });
      return { action: "deny" };
    });

    // SPA players add <video> elements late; re-check the active tab now and then.
    tab.videoTimer = setInterval(() => {
      if (tab.id === this.activeId) void this.checkVideos(tab);
    }, 4000);
  }

  async clearData(kind: "cache" | "cookies" | "all") {
    const s = this.currentSession();
    if (kind === "cache" || kind === "all") await s.clearCache();
    if (kind === "cookies") await s.clearStorageData({ storages: ["cookies"] });
    if (kind === "all") await s.clearStorageData();
  }

  dispose() {
    for (const id of [...this.order]) this.close(id);
    for (const p of this.pendingPrompts.values()) clearTimeout(p.timer);
    this.pendingPrompts.clear();
  }
}

const OVERLAY_HTML = `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>
html,body{margin:0;height:100%;background:transparent;overflow:hidden;font-family:"Segoe UI Variable Text","Segoe UI",system-ui,sans-serif}
#box{position:absolute;left:50%;bottom:6px;transform:translateX(-50%);max-width:86%;text-align:center;display:none}
.l{display:inline-block;padding:4px 12px;margin:2px 0;border-radius:6px;background:rgba(0,0,0,.62);color:#f6f0e3;font-size:22px;line-height:1.3;text-shadow:0 1px 2px #000}
.t{color:#9af2e2}.s{font-size:13px;color:#cfd6e2;background:rgba(0,0,0,.55)}
</style></head><body><div id="box"></div>
<script>
window.__setText = function (p) {
  var b = document.getElementById('box'); b.textContent = '';
  [['original','l'],['translated','l t'],['status','l s']].forEach(function (k) {
    if (!p[k[0]]) return; var d = document.createElement('div'); var s = document.createElement('span');
    s.className = k[1]; s.textContent = p[k[0]]; d.appendChild(s); b.appendChild(d);
  });
  b.style.display = b.childNodes.length ? 'block' : 'none';
};
</script></body></html>`;

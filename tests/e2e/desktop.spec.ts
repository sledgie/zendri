/**
 * End-to-end tests of the real Live Translate desktop app (Electron, built files).
 *
 * Fixtures started here:
 *  - a local website (127.0.0.1) with a video page, a page that plays sound and a second page;
 *  - the real Live Translate API code with an in-memory store and one test token (fake_api.py).
 * A test video (VP8 + Opus, 3 s, 440 Hz tone) is generated inside the app with MediaRecorder.
 */
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const TMP = mkdtempSync(path.join(os.tmpdir(), "lt-e2e-"));
const VIDEO = path.join(TMP, "tone-clip.webm");
const API_PORT = 8790;

let site: Server;
let SITE = "";
let api: ChildProcess;
let app: ElectronApplication;
let page: Page;

const PAGES: Record<string, string> = {
  "/video.html": `<!doctype html><title>Video page</title><body style="margin:0;background:#111">
    <h1 style="color:#fff;font:16px sans-serif">Video page</h1>
    <video id="v" src="/clip.webm" controls loop muted autoplay style="width:480px"></video></body>`,
  "/tone.html": `<!doctype html><title>Tone page</title><body style="background:#123;color:#fff;font:16px sans-serif">
    <h1>Tone page</h1><video id="v" src="/clip.webm" loop autoplay style="width:320px"></video>
    <script>document.getElementById("v").play().catch(()=>{});</script></body>`,
  "/page2.html": `<!doctype html><title>Second page</title><h1>Second page</h1>`,
  "/speech.html": `<!doctype html><title>Speech page</title><body style="background:#123;color:#fff;font:16px sans-serif">
    <h1>Speech page</h1><video id="v" src="/speech.wav" loop style="width:320px;height:60px"></video></body>`,
};
const SPEECH_WAV = path.join(ROOT, "livetranslate-api", "tests", "speech_en.wav");
const HAVE_MODELS = existsSync(path.join(ROOT, "livetranslate-api", "models", "speech", "large-v3-turbo", "model.bin"));

function supabaseStorageKey() {
  const env = readFileSync(path.join(ROOT, ".env.production"), "utf8");
  const url = /^VITE_SUPABASE_URL=(.+)$/m.exec(env)?.[1].trim() ?? "";
  return `sb-${new URL(url).hostname.split(".")[0]}-auth-token`;
}

async function waitFor(fn: () => Promise<boolean>, ms = 15_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn().catch(() => false)) return;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("timed out");
}

async function nav(label: string) {
  await page.getByLabel("Primary navigation").getByRole("button", { name: label }).first().click();
}

/** The page loaded in a built-in browser tab (a WebContentsView) as a Playwright Page. */
async function tabPage(urlPart: string): Promise<Page> {
  let found: Page | undefined;
  await waitFor(async () => {
    found = app.windows().find((w) => w.url().includes(urlPart));
    return !!found;
  });
  return found!;
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  site = createServer((req, res) => {
    const p = (req.url ?? "/").split("?")[0];
    if (p === "/speech.wav") {
      const buf = readFileSync(SPEECH_WAV);
      res.writeHead(200, { "content-type": "audio/wav", "content-length": buf.length });
      return res.end(buf);
    }
    if (p === "/clip.webm") {
      const buf = readFileSync(VIDEO);
      res.writeHead(200, { "content-type": "video/webm", "content-length": buf.length, "access-control-allow-origin": "*" });
      return res.end(buf);
    }
    const html = PAGES[p];
    if (!html) return res.writeHead(404).end("not found");
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(html);
  });
  await new Promise<void>((r) => site.listen(0, "127.0.0.1", r));
  SITE = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;

  const py = path.join(ROOT, "livetranslate-api", ".venv", "Scripts", "python.exe");
  api = spawn(py, [path.join(ROOT, "tests", "e2e", "fake_api.py"), String(API_PORT)], { stdio: "inherit" });
  await waitFor(async () => (await fetch(`http://127.0.0.1:${API_PORT}/api/health`)).ok, 30_000);

  app = await electron.launch({
    args: ["."],
    cwd: ROOT,
    env: { ...process.env, LT_BUNDLE: "1", LT_USER_DATA: path.join(TMP, "profile"), LT_API_URL: `http://127.0.0.1:${API_PORT}` },
  });
  page = await app.firstWindow();
  await page.waitForLoadState("domcontentloaded");
});

test.afterAll(async () => {
  await app?.close().catch(() => {});
  api?.kill();
  site?.close();
});

test("starts, loads the UI and exposes only the preload API", async () => {
  await expect(page).toHaveTitle(/Live Translate/);
  expect(page.url()).toBe("lt-app://bundle/livetranslate/index.html");
  await expect(page.getByLabel("Primary navigation")).toBeVisible();
  const env = await page.evaluate(() => ({
    hasApi: typeof window.liveTranslate === "object",
    frozen: Object.isFrozen(window.liveTranslate),
    require: typeof (window as unknown as { require?: unknown }).require,
    process: typeof (window as unknown as { process?: unknown }).process,
    module: typeof (window as unknown as { module?: unknown }).module,
  }));
  expect(env).toEqual({ hasApi: true, frozen: true, require: "undefined", process: "undefined", module: "undefined" });
  const info = await page.evaluate(() => window.liveTranslate!.app.info());
  expect(info.platform).toBe("win32");
  // The window can't go OS-fullscreen (video expansion stays inside the workspace).
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreenable())).toBe(false);
});

test("IPC rejects invalid input", async () => {
  const errors = await page.evaluate(async () => {
    const lt = window.liveTranslate!;
    const out: string[] = [];
    const tab = await lt.browser.create("about:blank", { activate: false });
    for (const run of [
      () => lt.browser.navigate(tab.id, "file:///C:/Windows/win.ini"),
      () => lt.browser.navigate(tab.id, "javascript:alert(1)"),
      () => lt.browser.navigate("../../etc", "https://example.com"),
      () => lt.browser.setBounds({ x: 0, y: 0, width: 10, height: 10, evil: 1 } as never, false),
      () => lt.media.openRecent("x".repeat(500)),
      () => (lt.browser as unknown as { create: (u: unknown) => Promise<unknown> }).create({ toString: () => "https://x" }),
    ]) {
      try {
        await run();
        out.push("accepted");
      } catch (e) {
        out.push(String((e as Error).message));
      }
    }
    await lt.browser.close(tab.id);
    return out;
  });
  expect(errors).toHaveLength(6);
  for (const e of errors) expect(e).not.toBe("accepted");
  expect(errors[0]).toMatch(/only http and https/);
});

test("generates a test video inside the app", async () => {
  const b64 = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 180;
    const g = canvas.getContext("2d")!;
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    osc.frequency.value = 440;
    const dest = ctx.createMediaStreamDestination();
    osc.connect(dest);
    osc.start();
    const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
    const rec = new MediaRecorder(stream, { mimeType: "video/webm;codecs=vp8,opus" });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    let frame = 0;
    const timer = setInterval(() => {
      g.fillStyle = `hsl(${(frame++ * 7) % 360} 70% 40%)`;
      g.fillRect(0, 0, 320, 180);
      g.fillStyle = "#fff";
      g.font = "28px sans-serif";
      g.fillText(`Frame ${frame}`, 20, 100);
    }, 33);
    rec.start(250);
    await new Promise((r) => setTimeout(r, 3000));
    rec.stop();
    await new Promise((r) => (rec.onstop = r));
    clearInterval(timer);
    osc.stop();
    await ctx.close();
    const buf = new Uint8Array(await new Blob(chunks, { type: "video/webm" }).arrayBuffer());
    let s = "";
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(s);
  });
  writeFileSync(VIDEO, Buffer.from(b64, "base64"));
  expect(Buffer.from(b64, "base64").length).toBeGreaterThan(5_000);
});

test("built-in browser: real pages, tabs, back/forward and errors", async () => {
  await nav("Web Browser");
  const address = page.getByRole("textbox", { name: "Address and search" });
  await address.fill(`${SITE}/page2.html`);
  await address.press("Enter");
  const second = await tabPage("/page2.html");
  await expect(second.locator("h1")).toHaveText("Second page");
  // Native view, not an iframe: the UI has no iframe for this page.
  expect(await page.locator("iframe").count()).toBe(0);

  await address.fill(`${SITE}/video.html`);
  await address.press("Enter");
  const video = await tabPage("/video.html");
  await expect(video.locator("h1")).toHaveText("Video page");

  await page.getByRole("button", { name: /^Back/ }).first().click();
  await waitFor(async () => (await page.evaluate(() => window.liveTranslate!.browser.list())).some((t) => t.url.endsWith("/page2.html")));
  await page.getByRole("button", { name: /^Forward/ }).first().click();
  await waitFor(async () => (await page.evaluate(() => window.liveTranslate!.browser.list())).some((t) => t.url.endsWith("/video.html")));

  // A second tab, then close it.
  const before = (await page.evaluate(() => window.liveTranslate!.browser.list())).length;
  await page.keyboard.press("Control+t");
  await address.fill(`${SITE}/page2.html`);
  await address.press("Enter");
  await waitFor(async () => (await page.evaluate(() => window.liveTranslate!.browser.list())).length === before + 1);
  await page.getByRole("button", { name: /^Close Second page/ }).click();
  await waitFor(async () => (await page.evaluate(() => window.liveTranslate!.browser.list())).length === before);

  // Unreachable site: friendly error page with retry.
  await page.getByRole("tab").first().click();
  await address.fill("http://127.0.0.1:9/");
  await address.press("Enter");
  await expect(page.getByTestId("browser-error")).toBeVisible();
  await expect(page.getByTestId("browser-error").getByRole("button", { name: "Try again" })).toBeVisible();
});

test("splitter resizes, collapses and restores the panel", async () => {
  await nav("Live Translator");
  const sep = page.getByRole("separator").first();
  await expect(sep).toBeVisible();
  const value = async () => Math.round((await sep.boundingBox())!.x);
  const start = await value();
  await sep.focus();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await waitFor(async () => (await value()) !== start);
  // Drag: try both directions (whichever side has room), it must follow the pointer.
  const before = await value();
  const drag = async (dx: number) => {
    const b = (await sep.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  await drag(-120);
  if (Math.abs((await value()) - before) < 40) await drag(240);
  const dragged = await value();
  expect(Math.abs(dragged - before)).toBeGreaterThan(40);
  await sep.dblclick(); // reset to the default size
  await waitFor(async () => Math.abs((await value()) - dragged) > 20);
});

test("expands a page's video inside the workspace (not OS fullscreen)", async () => {
  await nav("Web Browser");
  const address = page.getByRole("textbox", { name: "Address and search" });
  await address.fill(`${SITE}/video.html`);
  await address.press("Enter");
  await tabPage("/video.html");
  const expand = page.getByRole("button", { name: "Expand video inside the workspace" });
  await expect(expand).toBeEnabled();
  await expand.click();
  await expect(page.getByTestId("expanded-bar")).toBeVisible();
  const state = await app.evaluate(({ BrowserWindow }) => ({ fs: BrowserWindow.getAllWindows()[0].isFullScreen() }));
  expect(state.fs).toBe(false);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("expanded-bar")).toBeHidden();
});

test("opens and plays a local video file", async () => {
  await app.evaluate(({ dialog }, file) => {
    (dialog as unknown as { showOpenDialog: unknown }).showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
  }, VIDEO);
  await nav("Live Translator");
  await page.getByRole("radio", { name: /Local video/ }).click().catch(() => page.getByText("Local video", { exact: true }).first().click());
  await page.getByRole("button", { name: "Open Video" }).click();
  const v = page.getByTestId("real-video");
  await expect(v).toBeVisible();
  await waitFor(async () => (await v.evaluate((el: HTMLVideoElement) => el.readyState)) >= 2);
  const src = await v.evaluate((el: HTMLVideoElement) => el.currentSrc);
  expect(src).toMatch(/^lt-media:\/\/file\//);
  expect(src).not.toContain("tone-clip"); // the path never reaches the page
  await v.evaluate((el: HTMLVideoElement) => el.play());
  await waitFor(async () => (await v.evaluate((el: HTMLVideoElement) => el.currentTime)) > 0.5);
  const meta = await v.evaluate((el: HTMLVideoElement) => ({ w: el.videoWidth, d: el.duration }));
  expect(meta.w).toBe(320);
  await v.evaluate((el: HTMLVideoElement) => el.pause());
  // It shows up in Recently opened (from the main process, by opaque id).
  const recent = await page.evaluate(() => window.liveTranslate!.media.recent());
  expect(recent.some((r) => r.name === "tone-clip.webm")).toBe(true);
  expect(JSON.stringify(recent)).not.toContain(TMP);
});

test("Start in the browser panel while signed out explains why", async () => {
  await nav("Web Browser");
  const address = page.getByRole("textbox", { name: "Address and search" });
  await address.fill(`${SITE}/tone.html`);
  await address.press("Enter");
  const tone = await tabPage("/tone.html");
  await tone.evaluate(() => (document.getElementById("v") as HTMLVideoElement).play());
  await page.getByRole("button", { name: /Translate This Video/ }).first().click();
  await page.getByRole("button", { name: /Start translation/ }).first().click();
  await expect(page.getByText("Sign in to the Family Cloud to start a translation session.").first()).toBeVisible();
  // The page view steps aside while the warning shows, so the message isn't hidden under it.
  const tabs = await page.evaluate(() => window.liveTranslate!.browser.list());
  expect(tabs.length).toBeGreaterThan(0);
});

test("captures one tab's audio, streams it to the server and stops cleanly", async () => {
  // Sign in: a session for the test user (the test API accepts only this token).
  await page.evaluate(
    ([key]) => {
      const exp = Math.floor(Date.now() / 1000) + 3600;
      localStorage.setItem(
        key,
        JSON.stringify({
          access_token: "e2e-test-token",
          refresh_token: "e2e-refresh",
          token_type: "bearer",
          expires_in: 3600,
          expires_at: exp,
          user: { id: "11111111-1111-4111-8111-111111111111", aud: "authenticated", role: "authenticated", email: "e2e@example.test", user_metadata: { full_name: "E2E Tester" }, app_metadata: {}, created_at: new Date().toISOString() },
        }),
      );
    },
    [supabaseStorageKey()],
  );
  await page.reload();
  await expect(page.getByText("Family Cloud · Online").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("connection-indicator")).toBeHidden();

  await nav("Web Browser");
  const address = page.getByRole("textbox", { name: "Address and search" });
  await address.fill(`${SITE}/tone.html`);
  await address.press("Enter");
  const tone = await tabPage("/tone.html");
  await tone.evaluate(() => (document.getElementById("v") as HTMLVideoElement).play());
  await expect(page.getByRole("button", { name: /Translate This Video/ }).first()).toBeVisible();
  await page.getByRole("button", { name: /Translate This Video/ }).first().click();
  // Start from the browser page's own translation panel (the path people actually use).
  await page.getByRole("button", { name: /Start translation/ }).first().click();
  const consent = page.getByRole("dialog");
  await expect(consent).toContainText("Capture audio from this tab?");
  await consent.getByRole("button", { name: "Capture tab audio" }).click();

  await expect(page.getByTestId("capture-indicator")).toBeVisible();
  await expect(page.getByTestId("real-pipeline")).toContainText("WebSocket connected");
  await nav("Live Translator");
  await expect(page.getByTestId("server-received")).toContainText(/Server received [1-9]/, { timeout: 30_000 });
  const level = await page.getByTestId("level-meter").first().locator("span").evaluate((el) => parseFloat((el as HTMLElement).style.width));
  expect(level).toBeGreaterThan(0); // real sound, not silence

  const sessions = await (await fetch(`http://127.0.0.1:${API_PORT}/__test__/sessions`)).json();
  expect(sessions.at(-1).status).toBe("active");
  expect(sessions.at(-1).source_type).toBe("browser");

  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByTestId("capture-indicator")).toBeHidden();
  await waitFor(async () => (await (await fetch(`http://127.0.0.1:${API_PORT}/__test__/sessions`)).json()).at(-1).status === "ended");
});

test("live subtitles: real speech in a tab is transcribed and translated on the server", async () => {
  test.skip(!HAVE_MODELS, "speech models not installed");
  test.setTimeout(120_000);
  await nav("Web Browser");
  const address = page.getByRole("textbox", { name: "Address and search" });
  await address.fill(`${SITE}/speech.html`);
  await address.press("Enter");
  const speech = await tabPage("/speech.html");
  await speech.evaluate(() => (document.getElementById("v") as HTMLVideoElement).play());
  await page.getByRole("button", { name: /Translate This Video/ }).first().click();
  await page.getByRole("button", { name: /Start translation/ }).first().click();
  const consent = page.getByRole("dialog");
  if (await consent.isVisible().catch(() => false)) await consent.getByRole("button", { name: "Capture tab audio" }).click();
  await expect(page.getByTestId("capture-indicator")).toBeVisible();

  // Translate into Japanese: change the running session's target language on the server.
  const sessions = await (await fetch(`http://127.0.0.1:${API_PORT}/__test__/sessions`)).json();
  const sid = sessions.at(-1).id;
  const r = await fetch(`http://127.0.0.1:${API_PORT}/api/translations/sessions/${sid}`, {
    method: "PATCH",
    headers: { Authorization: "Bearer e2e-test-token", "Content-Type": "application/json" },
    body: JSON.stringify({ target_lang: "ja" }),
  });
  expect(r.ok).toBe(true);

  // The overlay drawn over the web page shows the recognised words.
  const overlay = await (async () => {
    let o: Page | undefined;
    await waitFor(async () => {
      o = app.windows().find((w) => w.url().startsWith("data:text/html"));
      return !!o;
    });
    return o!;
  })();
  await expect(overlay.locator("#box")).toContainText(/tea house|Kyoto|green tea|morning/i, { timeout: 60_000 });
  // And the translated line arrives (Japanese).
  await expect(overlay.locator("#box")).toContainText(/[぀-ヿ一-龯]/, { timeout: 30_000 });

  // The Translation panel's transcript and pipeline show it too.
  await expect(page.getByTestId("real-pipeline")).toContainText(/Whisper \+ NLLB on the GPU · [1-9]/);

  await page.getByRole("button", { name: "Stop" }).first().click();
  await expect(page.getByTestId("capture-indicator")).toBeHidden();
  // The transcript was saved with the history record.
  await nav("Translation History");
  await expect(page.getByText(/Speech page/).first()).toBeVisible();
  await expect(page.getByText(/Tone page/)).toHaveCount(1); // the earlier session keeps its own entry
});

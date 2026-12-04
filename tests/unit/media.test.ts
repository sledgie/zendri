import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
vi.mock("electron", () => ({ app: { getPath: () => os.tmpdir() }, dialog: {} }));
const media = await import("../../electron/media");

const dir = mkdtempSync(path.join(os.tmpdir(), "lt-media-"));
const video = path.join(dir, "clip.mp4");
writeFileSync(video, Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 256)));
writeFileSync(path.join(dir, "clip.ja.srt"), "1\r\n00:00:01,000 --> 00:00:02,500\r\nこんにちは\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\nBye\r\n");

describe("srtToVtt", () => {
  it("converts timestamps and drops cue numbers", () => {
    const vtt = media.srtToVtt("\uFEFF1\r\n00:00:01,000 --> 00:00:02,500\r\nHello\r\n\r\n2\r\n00:01:00,250 --> 00:01:02,000\r\nWorld\r\n");
    expect(vtt).toBe("WEBVTT\n\n00:00:01.000 --> 00:00:02.500\nHello\n\n00:01:00.250 --> 00:01:02.000\nWorld\n");
  });
});

describe("lt-media protocol", () => {
  it("refuses anything that was not granted", async () => {
    for (const u of ["lt-media://file/nope", "lt-media://file/../../Windows/win.ini", "lt-media://other/aaaaaaaaaaaaaaaaaaaaaaaa", "lt-media://file/aaaaaaaaaaaaaaaaaaaaaaaa"]) {
      expect((await media.handleMediaRequest(new Request(u))).status).toBe(404);
    }
  });

  it("serves a granted file with byte ranges", async () => {
    const v = await media.describeVideoFile(video);
    expect(v.name).toBe("clip.mp4");
    expect(v.sizeBytes).toBe(1000);
    expect(v.likelyPlayable).toBe(true);
    expect(v.url).toMatch(/^lt-media:\/\/file\/[A-Za-z0-9_-]+$/);
    expect(JSON.stringify(v)).not.toContain(dir); // the full path never reaches the renderer

    const full = await media.handleMediaRequest(new Request(v.url));
    expect(full.status).toBe(200);
    expect(full.headers.get("content-type")).toBe("video/mp4");
    expect((await full.arrayBuffer()).byteLength).toBe(1000);

    const part = await media.handleMediaRequest(new Request(v.url, { headers: { range: "bytes=10-19" } }));
    expect(part.status).toBe(206);
    expect(part.headers.get("content-range")).toBe("bytes 10-19/1000");
    expect([...new Uint8Array(await part.arrayBuffer())]).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);

    const tail = await media.handleMediaRequest(new Request(v.url, { headers: { range: "bytes=-5" } }));
    expect(tail.headers.get("content-range")).toBe("bytes 995-999/1000");

    const bad = await media.handleMediaRequest(new Request(v.url, { headers: { range: "bytes=5000-" } }));
    expect(bad.status).toBe(416);
  });

  it("finds sidecar subtitles and serves them as WebVTT", async () => {
    const v = await media.describeVideoFile(video);
    expect(v.subtitles).toHaveLength(1);
    expect(v.subtitles[0].lang).toBe("ja");
    const res = await media.handleMediaRequest(new Request(v.subtitles[0].url));
    expect(res.headers.get("content-type")).toContain("text/vtt");
    expect(await res.text()).toContain("00:00:01.000 --> 00:00:02.500\nこんにちは");
  });

  it("rejects non-video files", async () => {
    const txt = path.join(dir, "notes.txt");
    writeFileSync(txt, "hi");
    await expect(media.describeVideoFile(txt)).rejects.toThrow(/not a video/);
  });
});

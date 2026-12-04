import { describe, expect, it } from "vitest";
import { hostOf, normalizeInput, searchUrl, NEW_TAB } from "../../src/livetranslate/data/web";

describe("address bar", () => {
  it("turns words into a search and hosts into https URLs", () => {
    expect(normalizeInput("example.com", "duckduckgo")).toBe("https://example.com");
    expect(normalizeInput("https://nhk.or.jp/a?b=1", "google")).toBe("https://nhk.or.jp/a?b=1");
    expect(normalizeInput("japanese cooking", "duckduckgo")).toBe(searchUrl("japanese cooking", "duckduckgo"));
    expect(searchUrl("a b", "bing")).toBe("https://www.bing.com/search?q=a%20b");
    expect(normalizeInput("", "google")).toBe(NEW_TAB);
  });
  it("hostOf only names web hosts", () => {
    expect(hostOf("https://www.youtube.com/watch?v=1")).toBe("youtube.com");
    expect(hostOf("file:///C:/x")).toBe("");
    expect(hostOf("garbage")).toBe("");
  });
});

import { describe, expect, it, vi } from "vitest";
vi.mock("electron", () => ({ ipcMain: { handle: vi.fn() } }));
const { v, ValidationError } = await import("../../electron/ipc");

describe("IPC validators", () => {
  it("accepts only http(s) and about:blank URLs", () => {
    const url = v.webUrl();
    expect(url("https://example.com", "url")).toBe("https://example.com/");
    expect(url("about:blank", "url")).toBe("about:blank");
    for (const bad of ["file:///C:/Windows/win.ini", "javascript:alert(1)", "data:text/html,hi", "chrome://settings", "lt-app://bundle/x", "not a url", 42]) {
      expect(() => url(bad, "url")).toThrow(ValidationError);
    }
  });

  it("rejects unexpected fields, wrong types and out-of-range numbers", () => {
    const bounds = v.object({ x: v.number(0, 10000), y: v.number(0, 10000), visible: v.bool() });
    expect(bounds({ x: 1, y: 2, visible: true }, "b")).toEqual({ x: 1, y: 2, visible: true });
    expect(() => bounds({ x: 1, y: 2, visible: true, evil: 1 }, "b")).toThrow(/unexpected field evil/);
    expect(() => bounds({ x: "1", y: 2, visible: true }, "b")).toThrow(/expected a number/);
    expect(() => bounds({ x: -1, y: 2, visible: true }, "b")).toThrow(/between/);
    expect(() => bounds({ x: NaN, y: 2, visible: true }, "b")).toThrow();
    expect(() => bounds(null, "b")).toThrow(/expected an object/);
    expect(() => bounds([], "b")).toThrow(/expected an object/);
  });

  it("ids, enums and strings", () => {
    expect(v.id()("tab_1-A", "id")).toBe("tab_1-A");
    expect(() => v.id()("../etc", "id")).toThrow();
    expect(() => v.id()("x".repeat(65), "id")).toThrow();
    expect(v.oneOf("allow", "block")("allow", "d")).toBe("allow");
    expect(() => v.oneOf("allow", "block")("ask", "d")).toThrow();
    expect(() => v.string(5)("toolong", "s")).toThrow();
    expect(v.nullable(v.id())(null, "n")).toBeNull();
    expect(v.optional(v.id())(undefined, "o")).toBeUndefined();
  });

  it("records are bounded", () => {
    const rec = v.record(v.string(10), v.bool(), 2);
    expect(rec({ a: true }, "r")).toEqual({ a: true });
    expect(() => rec({ a: true, b: false, c: true }, "r")).toThrow(/more than 2/);
  });
});

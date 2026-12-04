import { ipcMain, type IpcMainInvokeEvent } from "electron";

/**
 * Validated IPC. Every renderer → main call goes through `handle()`:
 *  1. the sender must be the app's own top frame (never a browser tab, never a sub-frame);
 *  2. arguments are checked against a small schema before the handler sees them;
 *  3. errors come back as plain messages, never stack traces.
 */

export class ValidationError extends Error {}

export type Validator<T> = (v: unknown, path: string) => T;

const fail = (path: string, msg: string): never => {
  throw new ValidationError(`${path}: ${msg}`);
};

export const v = {
  string:
    (max = 2048, pattern?: RegExp): Validator<string> =>
    (x, p) => {
      if (typeof x !== "string") return fail(p, "expected a string");
      if (x.length > max) return fail(p, `longer than ${max} characters`);
      if (pattern && !pattern.test(x)) return fail(p, "has an invalid format");
      return x;
    },
  id: (): Validator<string> => v.string(64, /^[A-Za-z0-9_-]{1,64}$/),
  bool: (): Validator<boolean> => (x, p) => (typeof x === "boolean" ? x : fail(p, "expected true or false")),
  number:
    (min: number, max: number): Validator<number> =>
    (x, p) => {
      if (typeof x !== "number" || !Number.isFinite(x)) return fail(p, "expected a number");
      if (x < min || x > max) return fail(p, `must be between ${min} and ${max}`);
      return x;
    },
  oneOf:
    <T extends string>(...values: T[]): Validator<T> =>
    (x, p) =>
      values.includes(x as T) ? (x as T) : fail(p, `must be one of ${values.join(", ")}`),
  nullable:
    <T>(inner: Validator<T>): Validator<T | null> =>
    (x, p) =>
      x === null || x === undefined ? null : inner(x, p),
  optional:
    <T>(inner: Validator<T>): Validator<T | undefined> =>
    (x, p) =>
      x === undefined ? undefined : inner(x, p),
  object:
    <S extends Record<string, Validator<unknown>>>(shape: S): Validator<{ [K in keyof S]: ReturnType<S[K]> }> =>
    (x, p) => {
      if (typeof x !== "object" || x === null || Array.isArray(x)) return fail(p, "expected an object");
      const extra = Object.keys(x).filter((k) => !(k in shape));
      if (extra.length) return fail(p, `unexpected field ${extra[0]}`);
      const out: Record<string, unknown> = {};
      for (const k of Object.keys(shape)) out[k] = shape[k]((x as Record<string, unknown>)[k], `${p}.${k}`);
      return out as { [K in keyof S]: ReturnType<S[K]> };
    },
  record:
    <T>(key: Validator<string>, value: Validator<T>, maxKeys = 500): Validator<Record<string, T>> =>
    (x, p) => {
      if (typeof x !== "object" || x === null || Array.isArray(x)) return fail(p, "expected an object");
      const entries = Object.entries(x);
      if (entries.length > maxKeys) return fail(p, `more than ${maxKeys} entries`);
      const out: Record<string, T> = {};
      for (const [k, val] of entries) out[key(k, `${p} key`)] = value(val, `${p}.${k}`);
      return out;
    },
  /** http(s) or about:blank only: no file:, javascript:, data: or custom schemes. */
  webUrl: (): Validator<string> => (x, p) => {
    const s = v.string(8192)(x, p);
    if (s === "about:blank") return s;
    let u: URL;
    try {
      u = new URL(s);
    } catch {
      return fail(p, "is not a valid web address");
    }
    if (u.protocol !== "http:" && u.protocol !== "https:") return fail(p, "only http and https addresses can be opened");
    return u.toString();
  },
};

/** Decides whether an IPC message came from the app UI (set by main.ts). */
let isTrustedSender: (e: IpcMainInvokeEvent) => boolean = () => false;
export function setTrustedSenderCheck(fn: (e: IpcMainInvokeEvent) => boolean) {
  isTrustedSender = fn;
}

export const CHANNEL_PREFIX = "lt:";
const registered = new Set<string>();

export function handle<A extends unknown[], R>(
  channel: string,
  validators: { [K in keyof A]: Validator<A[K]> },
  fn: (event: IpcMainInvokeEvent, ...args: A) => R | Promise<R>,
) {
  const name = CHANNEL_PREFIX + channel;
  registered.add(name);
  ipcMain.handle(name, async (event, ...raw: unknown[]) => {
    if (!isTrustedSender(event)) throw new Error("Blocked: this request did not come from Live Translate.");
    if (raw.length > validators.length) throw new Error(`${channel}: too many arguments`);
    let args: A;
    try {
      args = (validators as Validator<unknown>[]).map((val, i) => val(raw[i], `${channel}[${i}]`)) as A;
    } catch (err) {
      if (err instanceof ValidationError) throw new Error(`Invalid request (${err.message})`);
      throw err;
    }
    try {
      return await fn(event, ...args);
    } catch (err) {
      // Only the message crosses the boundary.
      throw new Error(err instanceof Error ? err.message : String(err));
    }
  });
}

export const registeredChannels = () => [...registered];

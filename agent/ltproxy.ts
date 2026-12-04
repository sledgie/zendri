/**
 * Live Translate proxy: forwards /lt/api/* and /lt/ws/* (WebSocket) to the Live Translate API
 * on this machine (127.0.0.1:8788 by default, LT_API_URL to change). This lets family devices reach
 * Live Translate through the agent's existing public address without opening another port.
 *
 * The API does its own auth (Supabase tokens) and CORS, so requests pass through unchanged apart
 * from the /lt prefix being removed. Nothing else on the API is reachable through here.
 */
import { request, type IncomingMessage, type ServerResponse } from "node:http";
import { connect } from "node:net";
import type { Duplex } from "node:stream";

const target = new URL(process.env.LT_API_URL ?? "http://127.0.0.1:8788");
const HOST = target.hostname;
const PORT = Number(target.port || 80);

const ALLOWED = /^\/lt\/(api|ws)\//;

export const isLiveTranslatePath = (url: string | undefined) => ALLOWED.test(url ?? "");

const strip = (url: string) => url.replace(/^\/lt/, "");

function forwardedHeaders(req: IncomingMessage) {
  const headers = { ...req.headers, host: `${HOST}:${PORT}` };
  const prior = req.headers["x-forwarded-for"];
  headers["x-forwarded-for"] = [prior, req.socket.remoteAddress].filter(Boolean).join(", ");
  return headers;
}

/** HTTP: returns true when it handled the request. */
export function proxyLiveTranslate(req: IncomingMessage, res: ServerResponse): boolean {
  if (!isLiveTranslatePath(req.url)) return false;
  const upstream = request(
    { host: HOST, port: PORT, method: req.method, path: strip(req.url!), headers: forwardedHeaders(req), timeout: 30_000 },
    (up) => {
      res.writeHead(up.statusCode ?? 502, up.headers);
      up.pipe(res);
    },
  );
  upstream.on("timeout", () => upstream.destroy(new Error("timeout")));
  upstream.on("error", () => {
    if (!res.headersSent) {
      res.writeHead(502, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ detail: "Live Translate server is not running" }));
    } else res.destroy();
  });
  req.pipe(upstream);
  return true;
}

/** WebSocket upgrades: pipes the raw socket to the API after replaying the handshake. */
export function proxyLiveTranslateUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): boolean {
  if (!req.url?.startsWith("/lt/ws/")) return false;
  const up = connect(PORT, HOST, () => {
    const headers = forwardedHeaders(req);
    let raw = `${req.method} ${strip(req.url!)} HTTP/1.1\r\n`;
    for (const [k, v] of Object.entries(headers)) {
      if (v === undefined) continue;
      for (const val of Array.isArray(v) ? v : [v]) raw += `${k}: ${val}\r\n`;
    }
    up.write(raw + "\r\n");
    if (head.length) up.write(head);
    up.pipe(socket);
    socket.pipe(up);
  });
  const done = () => {
    up.destroy();
    socket.destroy();
  };
  up.on("error", () => {
    socket.end("HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n");
    done();
  });
  socket.on("error", done);
  socket.on("close", () => up.destroy());
  up.on("close", () => socket.destroy());
  return true;
}

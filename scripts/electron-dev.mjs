// Development: Vite dev server + Electron pointed at it.
//   npm run desktop:dev            (Vite on LT_DEV_PORT, default 5174)
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import http from "node:http";

const require = createRequire(import.meta.url);
const port = Number(process.env.LT_DEV_PORT || 5174);
const devUrl = `http://localhost:${port}`;

const run = (cmd, args, env = {}) =>
  spawn(cmd, args, { stdio: "inherit", shell: process.platform === "win32", env: { ...process.env, ...env } });

await new Promise((res, rej) => run("node", ["scripts/build-electron.mjs"]).on("exit", (c) => (c ? rej(new Error("electron build failed")) : res())));

const vite = run("npx", ["vite", "--port", String(port), "--strictPort"]);
const up = () =>
  new Promise((res) => http.get(`${devUrl}/livetranslate/`, (r) => (r.resume(), res(r.statusCode < 500))).on("error", () => res(false)));
for (let i = 0; i < 100 && !(await up()); i++) await new Promise((r) => setTimeout(r, 300));

const electron = spawn(require("electron"), ["."], { stdio: "inherit", env: { ...process.env, LT_DEV_SERVER: devUrl } });
const stop = () => {
  vite.kill();
  electron.kill();
  process.exit(0);
};
electron.on("exit", stop);
process.on("SIGINT", stop);

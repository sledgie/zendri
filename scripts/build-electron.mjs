// Bundles the Electron main process and preload script into dist-electron/ (CommonJS).
import { build } from "esbuild";

const watch = process.argv.includes("--watch");
const common = {
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  external: ["electron"],
  sourcemap: true,
  logLevel: "info",
};

await Promise.all([
  build({ ...common, entryPoints: ["electron/main.ts"], outfile: "dist-electron/main.cjs" }),
  // Sandboxed preloads may only require "electron": everything else is bundled in.
  build({ ...common, entryPoints: ["electron/preload.ts"], outfile: "dist-electron/preload.cjs", sourcemap: false }),
]);
if (watch) console.log("(watch mode is not needed: scripts/electron-dev.mjs rebuilds on restart)");

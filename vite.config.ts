import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Connect, type Plugin } from "vite";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Dev/preview servers: send "/phoneviewer" and "/app" to their folders (static hosts do this themselves).
const addSlash: Connect.NextHandleFunction = (req, res, next) => {
  for (const dir of ["/phoneviewer", "/app", "/livetranslate", "/360stitch", "/pdfedit"]) {
    if (req.url === dir || req.url?.startsWith(`${dir}?`)) {
      res.writeHead(301, { Location: req.url.replace(dir, `${dir}/`) }).end();
      return;
    }
  }
  next();
};
const phoneviewerRedirect: Plugin = {
  name: "phoneviewer-redirect",
  configureServer: (server) => void server.middlewares.use(addSlash),
  configurePreviewServer: (server) => void server.middlewares.use(addSlash),
};

// The PDF editor's pdf.js needs its font, character-map and decoder files next to the app:
// served from node_modules in dev and copied into the build as /pdfjs/.
const PDFJS_DIRS = ["cmaps", "standard_fonts", "wasm"];
const pdfjsAssets: Plugin = {
  name: "pdfjs-assets",
  configureServer(server) {
    server.middlewares.use("/pdfjs", (req, res, next) => {
      const rel = decodeURIComponent((req.url ?? "").split("?")[0]).replace(/^\/+/, "");
      const file = path.resolve(__dirname, "node_modules/pdfjs-dist", rel);
      const inside = PDFJS_DIRS.some((d) => file.startsWith(path.resolve(__dirname, "node_modules/pdfjs-dist", d) + path.sep));
      if (!inside || !fs.existsSync(file) || !fs.statSync(file).isFile()) return next();
      if (file.endsWith(".wasm")) res.setHeader("Content-Type", "application/wasm");
      fs.createReadStream(file).pipe(res);
    });
  },
  writeBundle(options) {
    const out = options.dir ?? path.resolve(__dirname, "dist");
    for (const d of PDFJS_DIRS) fs.cpSync(path.resolve(__dirname, "node_modules/pdfjs-dist", d), path.join(out, "pdfjs", d), { recursive: true });
  },
};

// https://vite.dev/config/
export default defineConfig({
  // Relative base so the build works when served from a subpath
  // (GitHub Pages serves this repo at https://sledgie.github.io/zendri/).
  base: "./",
  plugins: [phoneviewerRedirect, pdfjsAssets, react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  build: {
    // Audio worklets must load from a real file: the desktop CSP (script-src 'self') blocks data: URLs.
    assetsInlineLimit: (file: string) => (file.endsWith(".js") ? false : undefined),
    // Separate pages: the landing page at "/", the Zendri Space app at "/app/", the device viewer at "/phoneviewer/", Live Translate at "/livetranslate/", the 360° photo stitcher at "/360stitch/" and the standalone PDF editor at "/pdfedit/".
    // The paths stay relative on purpose. Hosts like Dokploy/Nixpacks build in a folder named
    // "/app", and Vite then reads an absolute "/app/index.html" as "<root>/app/index.html"
    // (our app page), so the landing page was never built. Relative entries can't be misread.
    rollupOptions: {
      input: {
        main: "index.html",
        app: "app/index.html",
        phoneviewer: "phoneviewer/index.html",
        livetranslate: "livetranslate/index.html",
        "360stitch": "360stitch/index.html",
        pdfedit: "pdfedit/index.html",
      },
      output: {
        // pdf.js's worker ships as .mjs, and some static hosts (nginx on zendri.space) serve .mjs as
        // application/octet-stream, which browsers refuse to run as a module. Give it a .js name.
        assetFileNames: (asset) => (asset.names?.[0] ?? asset.name ?? "").endsWith(".mjs") ? "assets/[name]-[hash].js" : "assets/[name]-[hash][extname]",
      },
    },
  },
});

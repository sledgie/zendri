import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Connect, type Plugin } from "vite";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Dev/preview servers: send "/phoneviewer" and "/app" to their folders (static hosts do this themselves).
const addSlash: Connect.NextHandleFunction = (req, res, next) => {
  for (const dir of ["/phoneviewer", "/app", "/livetranslate", "/360stitch"]) {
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

// https://vite.dev/config/
export default defineConfig({
  // Relative base so the build works when served from a subpath
  // (GitHub Pages serves this repo at https://sledgie.github.io/zendri/).
  base: "./",
  plugins: [phoneviewerRedirect, react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  build: {
    // Audio worklets must load from a real file: the desktop CSP (script-src 'self') blocks data: URLs.
    assetsInlineLimit: (file: string) => (file.endsWith(".js") ? false : undefined),
    // Separate pages: the landing page at "/", the Zendri Space app at "/app/", the device viewer at "/phoneviewer/", Live Translate at "/livetranslate/" and the 360° photo stitcher at "/360stitch/".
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
      },
    },
  },
});

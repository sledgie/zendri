import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Connect, type Plugin } from "vite";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Dev/preview servers: send "/phoneviewer" to "/phoneviewer/" (GitHub Pages does this itself).
const addSlash: Connect.NextHandleFunction = (req, res, next) => {
  if (req.url === "/phoneviewer" || req.url?.startsWith("/phoneviewer?")) {
    res.writeHead(301, { Location: req.url.replace("/phoneviewer", "/phoneviewer/") }).end();
    return;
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
    // Two separate pages: HOMEROOM at "/" and the device viewer at "/phoneviewer/".
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, "index.html"),
        phoneviewer: path.resolve(__dirname, "phoneviewer/index.html"),
      },
    },
  },
});

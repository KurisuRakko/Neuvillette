import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const backend = "http://127.0.0.1:8787";
const stalePwaEntryPointPath = "/@vite-plugin-pwa/pwa-entry-point-loaded";

function stalePwaEntryPointFallback(): Plugin {
  function sendEmptyModule(response: {
    statusCode: number;
    setHeader: (name: string, value: string) => void;
    end: (body?: string) => void;
  }) {
    response.statusCode = 200;
    response.setHeader("Content-Type", "application/javascript; charset=utf-8");
    response.setHeader("Cache-Control", "no-store");
    response.end("export {};\n");
  }

  return {
    name: "neuvillette-stale-pwa-entry-point-fallback",
    configureServer(server) {
      server.middlewares.use(stalePwaEntryPointPath, (_request, response) => {
        sendEmptyModule(response);
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use(stalePwaEntryPointPath, (_request, response) => {
        sendEmptyModule(response);
      });
    }
  };
}

export default defineConfig({
  plugins: [react(), stalePwaEntryPointFallback()],
  server: {
    proxy: {
      "/api": backend,
      "/auth": backend,
      "/sw.js": backend,
      "/scram": backend,
      "/controller": backend,
      "/bare": {
        target: backend,
        ws: true
      },
      "/bare-transport": backend
    }
  }
});

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { IncomingMessage, ServerResponse } from "node:http";
import { defineConfig, type PreviewServer, type ViteDevServer } from "vite";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../..");
const sampleDir = path.join(repoRoot, ".cache/tsnc-samples");

function sendSample(req: IncomingMessage, res: ServerResponse, next: () => void): void {
  const url = req.url ?? "";
  if (!url.startsWith("/samples/")) {
    next();
    return;
  }
  const name = path.basename(url);
  if (!name.endsWith(".tsnc")) {
    res.statusCode = 400;
    res.end("only .tsnc samples are served");
    return;
  }
  const file = path.join(sampleDir, name);
  if (!fs.existsSync(file)) {
    res.statusCode = 404;
    res.end("sample not found; run pnpm fetch-samples");
    return;
  }
  res.setHeader("Content-Type", "application/octet-stream");
  fs.createReadStream(file).pipe(res);
}

function samplePlugin() {
  return {
    name: "neutex-samples",
    configureServer(server: ViteDevServer) {
      server.middlewares.use(sendSample);
    },
    configurePreviewServer(server: PreviewServer) {
      server.middlewares.use(sendSample);
    },
  };
}

export default defineConfig({
  plugins: [samplePlugin()],
  server: {
    host: "127.0.0.1",
    port: 4173,
    strictPort: true,
  },
  preview: {
    host: "127.0.0.1",
    port: 4174,
    strictPort: true,
  },
  build: {
    target: "es2022",
  },
});

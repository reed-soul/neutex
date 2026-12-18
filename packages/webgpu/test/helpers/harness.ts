import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page } from "playwright-core";
import { createServer, type ViteDevServer } from "vite";
import { chromeWebgpuLaunch } from "../../src/gpu/chrome";
import type { HarnessJob } from "../browser/main";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../../../../");
const browserRoot = path.resolve(here, "../browser");
const sampleDir = path.join(repoRoot, ".cache/tsnc-samples");

export interface GpuHarness {
  readonly page: Page;
  readonly browser: Browser;
  readonly server: ViteDevServer;
  readonly launch: ReturnType<typeof chromeWebgpuLaunch>;
  readonly console: string[];
  readonly pageErrors: string[];
  close(): Promise<void>;
}

export type HarnessJobResult = Awaited<ReturnType<Window["runNeutexJob"]>>;

function sampleMiddleware(req: http.IncomingMessage, res: http.ServerResponse, next: () => void): void {
  const url = req.url ?? "";
  if (!url.startsWith("/samples/")) {
    next();
    return;
  }
  const name = path.basename(url);
  const file = path.join(sampleDir, name);
  if (!fs.existsSync(file)) {
    res.statusCode = 404;
    res.end("missing sample");
    return;
  }
  res.setHeader("Content-Type", "application/octet-stream");
  fs.createReadStream(file).pipe(res);
}

export async function startGpuHarness(): Promise<GpuHarness> {
  const launch = chromeWebgpuLaunch();
  const server = await createServer({
    configFile: false,
    root: browserRoot,
    server: { host: "127.0.0.1", port: 0, strictPort: false },
    resolve: {
      alias: {
        "@neutex/webgpu": path.resolve(here, "../../src/index.ts"),
        "@neutex/format": path.resolve(repoRoot, "packages/format/src/index.ts"),
      },
    },
    plugins: [
      {
        name: "samples",
        configureServer(vite) {
          vite.middlewares.use(sampleMiddleware);
        },
      },
    ],
  });
  await server.listen();
  const address = server.httpServer?.address();
  if (address === null || address === undefined || typeof address === "string") {
    throw new Error("vite server has no address");
  }
  const browser = await chromium.launch({
    executablePath: launch.executablePath,
    headless: true,
    args: launch.args,
    env: launch.env,
  });
  const page = await browser.newPage({ viewport: { width: 128, height: 128 } });
  const consoleMessages: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (message) => {
    consoleMessages.push(`${message.type()}: ${message.text()}`);
  });
  page.on("pageerror", (error) => {
    pageErrors.push(String(error));
  });
  await page.goto(`http://127.0.0.1:${address.port}/`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__NEUTEX_HARNESS_READY__ === true, undefined, { timeout: 60_000 });
  return {
    page,
    browser,
    server,
    launch,
    console: consoleMessages,
    pageErrors,
    async close() {
      await browser.close();
      await server.close();
    },
  };
}

export async function runHarnessJob(harness: GpuHarness, job: HarnessJob): Promise<HarnessJobResult> {
  if (harness.pageErrors.length > 0) {
    throw new Error(`pageerror before job: ${harness.pageErrors.join(" | ")}`);
  }
  return harness.page.evaluate(async (inner) => {
    return window.runNeutexJob(inner);
  }, job);
}

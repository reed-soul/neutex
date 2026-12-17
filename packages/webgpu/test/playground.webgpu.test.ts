import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser, type Page } from "playwright-core";
import { createServer, type ViteDevServer } from "vite";
import { chromeWebgpuLaunch } from "../src/gpu/chrome";
import { buildThreeLayerBundle } from "./helpers/build";

function countDecodeCalls(wgsl: string): number {
  const calls = wgsl.match(/\bneutexInferOnce\s*\(/g)?.length ?? 0;
  const defs = wgsl.match(/\bfn\s+neutexInferOnce\s*\(/g)?.length ?? 0;
  return Math.max(0, calls - defs);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../../../");
const playgroundRoot = path.join(repoRoot, "apps/playground");
const screenshotDir = path.join(repoRoot, "docs/delivery/t5-screenshots");

function pngVariance(png: Buffer): number {
  let sum = 0;
  let sq = 0;
  const n = png.byteLength;
  for (let i = 0; i < n; i += 1) {
    const value = png[i] ?? 0;
    sum += value;
    sq += value * value;
  }
  const mean = sum / n;
  return sq / n - mean * mean;
}

describe("playground WebGPURenderer", () => {
  let server: ViteDevServer;
  let browser: Browser;
  let page: Page;
  const consoleMessages: string[] = [];
  const pageErrors: string[] = [];
  let origin = "";

  beforeAll(async () => {
    fs.mkdirSync(screenshotDir, { recursive: true });
    const launch = chromeWebgpuLaunch();
    server = await createServer({
      configFile: path.join(playgroundRoot, "vite.config.ts"),
      root: playgroundRoot,
      server: { host: "127.0.0.1", port: 0, strictPort: false },
    });
    await server.listen();
    const address = server.httpServer?.address();
    if (address === null || address === undefined || typeof address === "string") {
      throw new Error("playground vite has no address");
    }
    origin = `http://127.0.0.1:${address.port}`;
    browser = await chromium.launch({
      executablePath: launch.executablePath,
      headless: true,
      args: launch.args,
      env: launch.env,
    });
    page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    page.on("console", (message) => {
      consoleMessages.push(`${message.type()}: ${message.text()}`);
    });
    page.on("pageerror", (error) => {
      pageErrors.push(String(error));
    });
    await page.goto(origin, { waitUntil: "load", timeout: 60_000 });
    try {
      await page.waitForFunction(
        () => {
          const status = document.querySelector("#status")?.textContent ?? "";
          return (
            status.includes("adapter=") ||
            status.includes("fallback") ||
            status.includes("pageerror") ||
            status.includes("failed")
          );
        },
        undefined,
        { timeout: 180_000 },
      );
    } catch (error) {
      const status = await page.locator("#status").textContent();
      // eslint-disable-next-line no-console
      console.log("PLAYGROUND_BOOT_FAILURE", JSON.stringify({ status, pageErrors, consoleMessages }));
      throw error;
    }
  }, 240_000);

  afterAll(async () => {
    await browser.close();
    await server.close();
  });

  it("renders test1 and test2 comparison views without blank canvases or page errors", async () => {
    const status1 = (await page.locator("#status").textContent()) ?? "";
    // eslint-disable-next-line no-console
    console.log("PLAYGROUND_STATUS_TEST1", status1);
    expect(status1, status1).toContain("adapter=");
    expect(status1, status1).toContain("no pageerror");
    expect(pageErrors).toEqual([]);

    await page.waitForTimeout(1500);
    const shot1 = path.join(screenshotDir, "playground-test1.png");
    await page.screenshot({ path: shot1, fullPage: false });
    const png1 = fs.readFileSync(shot1);
    expect(pngVariance(png1), "test1 screenshot must not be blank").toBeGreaterThan(20);

    const debug = await page.evaluate(async () => {
      const api = window.__NEUTEX_PLAYGROUND__;
      if (api === undefined) {
        return {
          lost: [],
          pageErrors: [],
          shaders: {
            bc1: { compiled: "", generated: "", error: "missing hook" },
            soft: { compiled: "", generated: "", error: "missing hook" },
          },
        };
      }
      return {
        lost: api.lost(),
        pageErrors: api.pageErrors(),
        shaders: await api.compiledWgsl(),
      };
    });
    const bc1Wgsl = `${debug.shaders.bc1.generated}\n${debug.shaders.bc1.compiled}`;
    const softWgsl = `${debug.shaders.soft.generated}\n${debug.shaders.soft.compiled}`;
    // eslint-disable-next-line no-console
    console.log(
      "PLAYGROUND_DEBUG_TEST1",
      JSON.stringify({
        lost: debug.lost,
        pageErrors: debug.pageErrors,
        bc1Error: debug.shaders.bc1.error,
        softError: debug.shaders.soft.error,
        bc1CompiledLen: debug.shaders.bc1.compiled.length,
        softCompiledLen: debug.shaders.soft.compiled.length,
        bc1Calls: countDecodeCalls(bc1Wgsl),
        softCalls: countDecodeCalls(softWgsl),
        bc1Snippet: debug.shaders.bc1.compiled.slice(0, 400),
        consoleErrors: consoleMessages.filter((line) => line.startsWith("error:")),
      }),
    );
    expect(debug.lost).toEqual([]);
    expect(debug.pageErrors).toEqual([]);
    expect(debug.shaders.bc1.error).toBe("");
    expect(debug.shaders.soft.error).toBe("");
    expect(debug.shaders.bc1.generated).toContain("fn neutexInferOnce");
    expect(debug.shaders.soft.generated).toContain("fn neutexInferOnce");
    expect(countDecodeCalls(debug.shaders.bc1.compiled)).toBe(1);
    expect(countDecodeCalls(debug.shaders.soft.compiled)).toBe(1);
    expect(consoleMessages.filter((line) => line.startsWith("error:") && line.includes("GPUValidationError"))).toEqual(
      [],
    );

    await page.selectOption("#sample", "test2.tsnc");
    await page.waitForFunction(
      () => (document.querySelector("#status")?.textContent ?? "").includes("test2.tsnc"),
      undefined,
      { timeout: 180_000 },
    );
    await page.waitForTimeout(1500);
    const shot2 = path.join(screenshotDir, "playground-test2.png");
    await page.screenshot({ path: shot2, fullPage: false });
    const png2 = fs.readFileSync(shot2);
    expect(pngVariance(png2), "test2 screenshot must not be blank").toBeGreaterThan(20);
    const status2 = (await page.locator("#status").textContent()) ?? "";
    // eslint-disable-next-line no-console
    console.log("PLAYGROUND_STATUS_TEST2", status2);
    expect(pageErrors).toEqual([]);
  }, 300_000);

  it("degrades to core-texture fallback when forced", async () => {
    await page.selectOption("#path", "fallback");
    await page.waitForFunction(
      () => (document.querySelector("#status")?.textContent ?? "").toLowerCase().includes("fallback"),
      undefined,
      { timeout: 60_000 },
    );
    const shot = path.join(screenshotDir, "playground-fallback.png");
    await page.screenshot({ path: shot, fullPage: false });
    expect(fs.existsSync(shot)).toBe(true);
    expect(pageErrors).toEqual([]);
  });

  it("loads a NEUTEX_texture_neural glTF through GLTFLoader.register", async () => {
    const bundle = buildThreeLayerBundle({
      latents: [{ width: 8, height: 8, mipCount: 2, rgb: [40, 180, 90] }],
    });
    const payload = Buffer.from(bundle.bytes).toString("base64");
    const result = await page.evaluate(async (b64) => {
      const api = window.__NEUTEX_PLAYGROUND__;
      if (api === undefined) {
        throw new Error("playground debug hook missing");
      }
      return api.loadGltfFixture(b64);
    }, payload);
    // eslint-disable-next-line no-console
    console.log("GLTF_PLUGIN", JSON.stringify(result));
    expect(result.ok).toBe(true);
    expect(result.materialName.length).toBeGreaterThan(0);
  });
});

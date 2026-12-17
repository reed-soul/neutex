import { existsSync } from "node:fs";
import { NeutexRuntimeError, NeutexRuntimeErrorCode } from "../errors";

export const WEBGPU_CHROME_ARGS = [
  "--no-sandbox",
  "--enable-unsafe-webgpu",
  "--enable-features=Vulkan",
  "--use-angle=vulkan",
] as const;

const ICD_CANDIDATES = [
  "/opt/google/chrome/vk_swiftshader_icd.json",
  "/usr/lib/chromium/vk_swiftshader_icd.json",
  "/usr/lib/chromium-browser/vk_swiftshader_icd.json",
];

const CHROME_CANDIDATES = [
  "/usr/bin/google-chrome-stable",
  "/usr/local/bin/google-chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
];

export function findSwiftShaderIcd(): string {
  for (const candidate of ICD_CANDIDATES) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  const env = process.env.VK_DRIVER_FILES;
  if (env !== undefined && existsSync(env)) {
    return env;
  }
  throw new NeutexRuntimeError(
    NeutexRuntimeErrorCode.GPU_ERROR,
    "SwiftShader vk_swiftshader_icd.json not found; set VK_DRIVER_FILES",
  );
}

export function findChromeExecutable(): string {
  const env = process.env.CHROME_PATH;
  if (env !== undefined && existsSync(env)) {
    return env;
  }
  for (const candidate of CHROME_CANDIDATES) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  throw new NeutexRuntimeError(
    NeutexRuntimeErrorCode.GPU_ERROR,
    "Chrome/Chromium executable not found; set CHROME_PATH",
  );
}

export function chromeWebgpuArgs(extra: readonly string[] = ["--headless=new", "--disable-dev-shm-usage"]): string[] {
  return [...WEBGPU_CHROME_ARGS, ...extra];
}

export interface ChromeWebgpuLaunch {
  readonly executablePath: string;
  readonly args: string[];
  readonly env: NodeJS.ProcessEnv;
  readonly icd: string;
}

export function chromeWebgpuLaunch(): ChromeWebgpuLaunch {
  const icd = findSwiftShaderIcd();
  return {
    executablePath: findChromeExecutable(),
    args: chromeWebgpuArgs(),
    env: { ...process.env, VK_DRIVER_FILES: icd },
    icd,
  };
}

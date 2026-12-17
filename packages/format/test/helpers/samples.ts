import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../..");

export const OFFICIAL_SAMPLES = {
  "test1.tsnc": {
    bytes: 27_963_545,
    sha256: "af182671ec5dde2d54191a4ae42a8e6038ba5f5025989b209725ea645289a0fc",
  },
  "test2.tsnc": {
    bytes: 27_965_817,
    sha256: "8cf1732b23e9d5177db2e410aa1a9d79485ef417858e433c4abd2cfa88eca3fd",
  },
} as const;

export type OfficialSampleName = keyof typeof OFFICIAL_SAMPLES;

export function samplePath(name: OfficialSampleName): string {
  return path.join(repoRoot, ".cache/tsnc-samples", name);
}

export async function loadOfficialSample(name: OfficialSampleName): Promise<Uint8Array> {
  const dest = samplePath(name);
  try {
    return new Uint8Array(await readFile(dest));
  } catch {
    const script = path.join(repoRoot, "scripts/fetch-official-samples.mjs");
    const result = spawnSync(process.execPath, [script], {
      cwd: repoRoot,
      stdio: "inherit",
    });
    if (result.status !== 0) {
      throw new Error(`failed to fetch official samples (exit ${result.status})`);
    }
    return new Uint8Array(await readFile(dest));
  }
}

export function repoRootDir(): string {
  return repoRoot;
}

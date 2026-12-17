#!/usr/bin/env node
/**
 * Download official Intel TSNC v2 samples from a pinned commit and verify sha256.
 * Samples are Git LFS objects; raw.githubusercontent.com only returns pointer
 * files, so this script always uses media.githubusercontent.com.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const catalog = JSON.parse(
  await readFile(path.join(root, "scripts/official-samples.json"), "utf8"),
);

const cacheDir = path.join(root, catalog.cacheDir);
await mkdir(cacheDir, { recursive: true });

function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

async function download(url) {
  const response = await fetch(url, {
    headers: {
      "User-Agent": "neutex-sample-fetch/0.0.0",
    },
  });
  if (!response.ok) {
    throw new Error(`GET ${url} failed: ${response.status} ${response.statusText}`);
  }
  return Buffer.from(await response.arrayBuffer());
}

let failed = false;

for (const file of catalog.files) {
  const dest = path.join(cacheDir, file.name);
  const url = `${catalog.host}/${catalog.commit}/${file.repoPath}`;

  let buffer;
  try {
    buffer = await readFile(dest);
  } catch {
    buffer = undefined;
  }

  if (!buffer) {
    process.stdout.write(`downloading ${file.name} from pinned ${catalog.commit.slice(0, 7)}\n`);
    buffer = await download(url);
    await writeFile(dest, buffer);
  } else {
    process.stdout.write(`cache hit ${file.name}\n`);
  }

  const digest = sha256(buffer);
  const sizeOk = buffer.byteLength === file.bytes;
  const hashOk = digest === file.sha256;
  process.stdout.write(
    `${file.name}: bytes=${buffer.byteLength} expected=${file.bytes} sha256=${digest} ${hashOk && sizeOk ? "OK" : "FAIL"}\n`,
  );

  if (!sizeOk || !hashOk) {
    failed = true;
    process.stderr.write(
      `${file.name} failed verification (sizeOk=${sizeOk} hashOk=${hashOk} expectedSha256=${file.sha256})\n`,
    );
  }
}

if (failed) {
  process.exit(1);
}

process.stdout.write("official sample sha256 verification passed\n");

import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { repoRootDir } from "./helpers/samples.ts";

const SKIP_DIRS = new Set([".git", "node_modules", ".cache", "dist", "coverage", ".pnpm-store"]);

function forbiddenPatterns(): string[] {
  return [["EXT_texture_", "tsnc"].join(""), [".tsnc", "b"].join(""), ["vnd.", "tsnc"].join("")];
}

async function collectHits(root: string): Promise<string[]> {
  const patterns = forbiddenPatterns();
  const hits: string[] = [];

  async function walk(directory: string): Promise<void> {
    const entries = await readdir(directory);
    for (const entry of entries) {
      if (SKIP_DIRS.has(entry)) {
        continue;
      }
      const full = path.join(directory, entry);
      const info = await stat(full);
      if (info.isDirectory()) {
        await walk(full);
        continue;
      }
      const relative = path.relative(root, full).split(path.sep).join("/");
      // The delivery contract names the scan targets; it is not a usage of those names.
      if (relative === "docs/delivery/contract.md") {
        continue;
      }
      if (entry.endsWith(".tsnc") || entry.endsWith(".png") || entry.endsWith(".jpg")) {
        continue;
      }
      let text: string;
      try {
        text = await readFile(full, "utf8");
      } catch {
        continue;
      }
      for (const pattern of patterns) {
        if (text.includes(pattern)) {
          hits.push(`${path.relative(root, full)}: ${pattern}`);
        }
      }
    }
  }

  await walk(root);
  return hits;
}

describe("neutral naming", () => {
  it("does not use reserved Intel-shaped extension, container, or MIME names", async () => {
    const hits = await collectHits(repoRootDir());
    expect(hits).toEqual([]);
  });
});

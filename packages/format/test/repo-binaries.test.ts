import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { repoRootDir } from "./helpers/samples.ts";

function listCommittedOrPackagedTsnc(root: string): string[] {
  if (existsSync(path.join(root, ".git"))) {
    const output = execFileSync("git", ["ls-files", "*.tsnc"], {
      cwd: root,
      encoding: "utf8",
    }).trim();
    return output === "" ? [] : output.split(/\r?\n/);
  }

  const hits: string[] = [];
  const skip = new Set(["node_modules", ".cache", ".git"]);

  function walk(directory: string): void {
    for (const entry of readdirSync(directory)) {
      if (skip.has(entry)) {
        continue;
      }
      const full = path.join(directory, entry);
      const info = statSync(full);
      if (info.isDirectory()) {
        walk(full);
        continue;
      }
      if (entry.endsWith(".tsnc")) {
        hits.push(path.relative(root, full));
      }
    }
  }

  walk(root);
  return hits;
}

describe("repository contents", () => {
  it("does not commit .tsnc binaries", () => {
    expect(listCommittedOrPackagedTsnc(repoRootDir())).toEqual([]);
  });
});

import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { repoRootDir } from "./helpers/samples.ts";

describe("repository contents", () => {
  it("does not commit .tsnc binaries", () => {
    const output = execFileSync("git", ["ls-files", "*.tsnc"], {
      cwd: repoRootDir(),
      encoding: "utf8",
    }).trim();
    expect(output).toBe("");
  });
});

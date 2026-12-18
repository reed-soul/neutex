import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function git(args, cwd = root) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (result.error) {
    throw result.error;
  }
  return (result.stdout ?? "").trim();
}

export function evidenceMeta(cwd = root) {
  const commit = git(["rev-parse", "HEAD"], cwd);
  const dirty = git(["status", "--porcelain"], cwd) !== "";
  if (!/^[0-9a-f]{40}$/.test(commit)) {
    throw new Error(`git rev-parse HEAD did not return a 40-char SHA: ${commit}`);
  }
  return {
    commit,
    dirty,
    line: `# NEUTEX_EVIDENCE_META commit=${commit} dirty=${String(dirty)}`,
  };
}

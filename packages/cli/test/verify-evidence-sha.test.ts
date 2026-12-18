import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SCRIPT_SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../scripts/verify-evidence-sha.mjs");
const RUN_URL = "https://github.com/reed-soul/neutex/actions/runs/50041830665";

type GitEnv = Record<string, string | undefined>;

function isolatedEnv(extra: GitEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, ...extra };
  delete env.GIT_DIR;
  delete env.GIT_WORK_TREE;
  delete env.GIT_INDEX_FILE;
  delete env.GIT_OBJECT_DIRECTORY;
  delete env.GIT_ALTERNATE_OBJECT_DIRECTORIES;
  delete env.GIT_COMMON_DIR;
  env.GIT_PAGER = "cat";
  env.GIT_TERMINAL_PROMPT = "0";
  env.GIT_OPTIONAL_LOCKS = "0";
  env.GIT_AUTHOR_NAME = "Verifier Test";
  env.GIT_AUTHOR_EMAIL = "verifier-test@example.com";
  env.GIT_COMMITTER_NAME = "Verifier Test";
  env.GIT_COMMITTER_EMAIL = "verifier-test@example.com";
  return env;
}

function git(dir: string, args: string[]): string {
  const forwarded =
    args[0] === "checkout" && args[1] !== "-q" ? ["checkout", "-q", ...args.slice(1)] : args;
  return execFileSync("git", ["-c", "core.hooksPath=/dev/null", "-c", "advice.detachedHead=false", ...forwarded], {
    cwd: dir,
    encoding: "utf8",
    env: isolatedEnv(),
  }).trim();
}

function write(dir: string, rel: string, contents: string): void {
  const full = path.join(dir, rel);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, contents);
}

function evidenceMarkdown(sha: string, extra = ""): string {
  return `# evidence\nNEUTEX_EVIDENCE_COMMIT=${sha}\n提交 A：\`${sha}\`\nCI: ${RUN_URL}\n${extra}`;
}

function metaLog(sha: string, dirty = false): string {
  return `# NEUTEX_EVIDENCE_META commit=${sha} dirty=${dirty ? "true" : "false"}\nok\n`;
}

function copyScript(dir: string): void {
  mkdirSync(path.join(dir, "scripts"), { recursive: true });
  copyFileSync(SCRIPT_SRC, path.join(dir, "scripts/verify-evidence-sha.mjs"));
}

function initRepo(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "neutex-verify-sha-"));
  git(dir, ["init", "-b", "master"]);
  git(dir, ["config", "user.email", "verifier-test@example.com"]);
  git(dir, ["config", "user.name", "Verifier Test"]);
  git(dir, ["config", "commit.gpgsign", "false"]);
  copyScript(dir);
  write(dir, "README.md", "fixture\n");
  git(dir, ["add", "."]);
  git(dir, ["commit", "-m", "init"]);
  return dir;
}

function commit(dir: string, message: string): string {
  git(dir, ["add", "-A"]);
  git(dir, ["commit", "-m", message, "--allow-empty"]);
  return git(dir, ["rev-parse", "HEAD"]);
}

function isAncestor(dir: string, sha: string): boolean {
  try {
    git(dir, ["merge-base", "--is-ancestor", sha, "HEAD"]);
    return true;
  } catch {
    return false;
  }
}

function runVerifier(
  dir: string,
  env: GitEnv,
): { status: number; output: string } {
  try {
    const output = execFileSync(process.execPath, ["scripts/verify-evidence-sha.mjs"], {
      cwd: dir,
      encoding: "utf8",
      env: isolatedEnv(env),
    });
    return { status: 0, output };
  } catch (error) {
    const err = error as { status?: number | null; stdout?: string; stderr?: string };
    return {
      status: typeof err.status === "number" ? err.status : 1,
      output: `${err.stdout ?? ""}${err.stderr ?? ""}`,
    };
  }
}

function prEnv(): GitEnv {
  return {
    GITHUB_EVENT_NAME: "pull_request",
    GITHUB_REF: "refs/pull/3/merge",
    GITHUB_BASE_REF: "master",
    NEUTEX_VERIFY_BASE_REF: "master",
  };
}

function pushEnv(): GitEnv {
  return {
    GITHUB_EVENT_NAME: "push",
    GITHUB_REF: "refs/heads/master",
    NEUTEX_VERIFY_BASE_REF: "master",
  };
}

/**
 * Master has a squash-merged t5 track whose labeled SHA is the pre-squash topic
 * commit (not an ancestor of master). PR branch is created from that tip.
 */
function seedSquashedT5(dir: string): { t5TopicSha: string; squashSha: string } {
  git(dir, ["checkout", "-q", "-b", "t5-topic"]);
  write(dir, "packages/webgpu/ok.ts", "export const ok = 1;\n");
  const t5TopicSha = commit(dir, "t5 implementation");
  write(dir, "docs/delivery/t5-evidence.md", evidenceMarkdown(t5TopicSha));
  write(dir, "docs/delivery/t5-logs/pnpm-test-webgpu.log", metaLog(t5TopicSha));
  commit(dir, "t5 evidence");

  git(dir, ["checkout", "-q", "master"]);
  git(dir, ["merge", "--squash", "--no-edit", "t5-topic"]);
  const squashSha = commit(dir, "Add @neutex/webgpu (#2)");
  return { t5TopicSha, squashSha };
}

function addT6Evidence(dir: string): string {
  git(dir, ["checkout", "-B", "pr"]);
  write(dir, "packages/cli/main.ts", "export const cli = 1;\n");
  const codeSha = commit(dir, "t6 implementation");
  write(dir, "docs/delivery/t6-evidence.md", evidenceMarkdown(codeSha));
  write(dir, "docs/delivery/t6-logs/pnpm-test.txt", metaLog(codeSha));
  commit(dir, "t6 evidence docs");
  return codeSha;
}

function setupActiveT6(): { dir: string; t6Sha: string; t5TopicSha: string } {
  const dir = initRepo();
  const { t5TopicSha } = seedSquashedT5(dir);
  const t6Sha = addT6Evidence(dir);
  return { dir, t6Sha, t5TopicSha };
}

describe.sequential("verify-evidence-sha", () => {
  it("rejects packages/format after the evidence SHA", () => {
    const { dir } = setupActiveT6();
    write(dir, "packages/format/layout.ts", "export {};\n");
    commit(dir, "touch format");
    const result = runVerifier(dir, prEnv());
    expect(result.status).toBe(1);
    expect(result.output).toMatch(/packages\/format\/layout\.ts/);
  });

  it("rejects spec after the evidence SHA", () => {
    const { dir } = setupActiveT6();
    write(dir, "spec/schema.json", "{}\n");
    commit(dir, "touch spec");
    const result = runVerifier(dir, prEnv());
    expect(result.status).toBe(1);
    expect(result.output).toMatch(/spec\/schema\.json/);
  });

  it("rejects .github/workflows/ci.yml after the evidence SHA", () => {
    const { dir } = setupActiveT6();
    write(dir, ".github/workflows/ci.yml", "name: CI\n");
    commit(dir, "touch ci workflow");
    const result = runVerifier(dir, prEnv());
    expect(result.status).toBe(1);
    expect(result.output).toMatch(/\.github\/workflows\/ci\.yml/);
  });

  it("rejects edits to scripts/verify-evidence-sha.mjs after the evidence SHA", () => {
    const { dir } = setupActiveT6();
    const scriptPath = path.join(dir, "scripts/verify-evidence-sha.mjs");
    writeFileSync(scriptPath, `${readFileSync(scriptPath, "utf8")}\n// leak\n`);
    commit(dir, "edit verifier");
    const result = runVerifier(dir, prEnv());
    expect(result.status).toBe(1);
    expect(result.output).toMatch(/scripts\/verify-evidence-sha\.mjs/);
  });

  it("rejects pnpm-lock.yaml after the evidence SHA", () => {
    const { dir } = setupActiveT6();
    write(dir, "pnpm-lock.yaml", "lockfileVersion: '9.0'\n");
    commit(dir, "touch lockfile");
    const result = runVerifier(dir, prEnv());
    expect(result.status).toBe(1);
    expect(result.output).toMatch(/pnpm-lock\.yaml/);
  });

  it("rejects root package.json after the evidence SHA", () => {
    const { dir } = setupActiveT6();
    write(dir, "package.json", '{"name":"neutex","private":true}\n');
    commit(dir, "touch root package");
    const result = runVerifier(dir, prEnv());
    expect(result.status).toBe(1);
    expect(result.output).toMatch(/package\.json/);
  });

  it("rejects the current track's own implementation after the evidence SHA", () => {
    const { dir } = setupActiveT6();
    write(dir, "packages/cli/more.ts", "export const more = 1;\n");
    commit(dir, "edit cli after evidence");
    const result = runVerifier(dir, prEnv());
    expect(result.status).toBe(1);
    expect(result.output).toMatch(/packages\/cli\/more\.ts/);
  });

  it("rejects dirty=true META rows", () => {
    const { dir, t6Sha } = setupActiveT6();
    write(dir, "docs/delivery/t6-logs/pnpm-test.txt", metaLog(t6Sha, true));
    commit(dir, "dirty meta");
    const result = runVerifier(dir, prEnv());
    expect(result.status).toBe(1);
    expect(result.output).toMatch(/dirty=true/);
  });

  it("rejects floating /pull/<n>/checks links", () => {
    const { dir, t6Sha } = setupActiveT6();
    write(
      dir,
      "docs/delivery/t6-evidence.md",
      evidenceMarkdown(t6Sha, "See https://github.com/reed-soul/neutex/pull/3/checks\n"),
    );
    commit(dir, "checks url");
    const result = runVerifier(dir, prEnv());
    expect(result.status).toBe(1);
    expect(result.output).toMatch(/checks URL/);
  });

  it("rejects a non-ancestor evidence SHA on an active PR even when a commit subject ends with (#99)", () => {
    const { dir } = setupActiveT6();
    git(dir, ["checkout", "--orphan", "forged"]);
    write(dir, "orphan.txt", "orphan\n");
    const forged = commit(dir, "forge evidence (#99)");
    git(dir, ["checkout", "pr"]);
    write(dir, "docs/delivery/t6-evidence.md", evidenceMarkdown(forged));
    write(dir, "docs/delivery/t6-logs/pnpm-test.txt", metaLog(forged));
    commit(dir, "point t6 at forged sha");
    const result = runVerifier(dir, prEnv());
    expect(result.status).toBe(1);
    expect(result.output).toMatch(new RegExp(forged));
    expect(result.output).toMatch(/not HEAD|ancestor/i);
  });

  it("rejects an amended SHA that is no longer an ancestor", () => {
    const dir = initRepo();
    seedSquashedT5(dir);
    git(dir, ["checkout", "-B", "pr"]);
    write(dir, "packages/cli/main.ts", "export const cli = 1;\n");
    const original = commit(dir, "t6 implementation");
    write(dir, "packages/cli/main.ts", "export const cli = 2;\n");
    git(dir, ["add", "-A"]);
    git(dir, ["commit", "--amend", "-m", "t6 implementation"]);
    write(dir, "docs/delivery/t6-evidence.md", evidenceMarkdown(original));
    write(dir, "docs/delivery/t6-logs/pnpm-test.txt", metaLog(original));
    commit(dir, "t6 evidence docs");
    const result = runVerifier(dir, prEnv());
    expect(result.status).toBe(1);
    expect(result.output).toMatch(new RegExp(original));
  });

  it("accepts docs/delivery-only follow-up commits", () => {
    const { dir } = setupActiveT6();
    write(dir, "docs/delivery/t6-status.md", "ok\n");
    commit(dir, "docs only");
    const result = runVerifier(dir, prEnv());
    expect(result.status).toBe(0);
    expect(result.output).toMatch(/verify-evidence-sha: ok/);
  });

  it("accepts sibling-track business paths after the evidence SHA", () => {
    const dir = initRepo();
    const t6Sha = addT6Evidence(dir);
    git(dir, ["checkout", "master"]);
    seedSquashedT5(dir);
    git(dir, ["checkout", "pr"]);
    git(dir, ["merge", "master", "-m", "merge squashed t5"]);
    const result = runVerifier(dir, prEnv());
    expect(result.status).toBe(0);
    expect(result.output).toMatch(/verify-evidence-sha: ok/);
    const changed = git(dir, ["diff", "--name-only", t6Sha, "HEAD"]);
    expect(changed).toMatch(/packages\/webgpu\//);
  });

  it("accepts an untouched squash-merged historical track on a PR", () => {
    const { dir, t5TopicSha } = setupActiveT6();
    const result = runVerifier(dir, prEnv());
    expect(result.status).toBe(0);
    expect(result.output).toMatch(/verify-evidence-sha: ok/);
    expect(result.output).toMatch(/\[t5] mode=pr archived=true/);
    expect(isAncestor(dir, t5TopicSha)).toBe(false);
  });

  it("re-checks a historical track strictly when this PR edits its evidence", () => {
    const { dir, t5TopicSha } = setupActiveT6();
    write(dir, "docs/delivery/t5-evidence.md", evidenceMarkdown(t5TopicSha, "touched by pr\n"));
    commit(dir, "edit archived t5 evidence");
    const result = runVerifier(dir, prEnv());
    expect(result.status).toBe(1);
    expect(result.output).toMatch(/\[t5] mode=pr archived=false/);
    expect(result.output).toMatch(/not HEAD|ancestor/i);
  });

  it("accepts a squash landing on master push when implementation is unchanged", () => {
    const dir = initRepo();
    seedSquashedT5(dir);
    const t6Sha = addT6Evidence(dir);
    git(dir, ["checkout", "master"]);
    git(dir, ["merge", "--squash", "pr"]);
    commit(dir, "Add @neutex/cli (#3)");
    const result = runVerifier(dir, pushEnv());
    expect(result.status).toBe(0);
    expect(result.output).toMatch(/verify-evidence-sha: ok/);
    expect(result.output).toMatch(/\[t6] mode=push archived=true/);
    expect(isAncestor(dir, t6Sha)).toBe(false);
  });

  it("rejects dirty=true on master push even for a squashed track", () => {
    const dir = initRepo();
    const { t5TopicSha } = seedSquashedT5(dir);
    addT6Evidence(dir);
    git(dir, ["checkout", "master"]);
    git(dir, ["merge", "--squash", "pr"]);
    commit(dir, "Add @neutex/cli (#3)");
    write(dir, "docs/delivery/t5-logs/pnpm-test-webgpu.log", metaLog(t5TopicSha, true));
    commit(dir, "dirty t5 log");
    const result = runVerifier(dir, pushEnv());
    expect(result.status).toBe(1);
    expect(result.output).toMatch(/dirty=true/);
  });

  it("rejects floating checks URLs on master push even for a squashed track", () => {
    const dir = initRepo();
    const { t5TopicSha } = seedSquashedT5(dir);
    addT6Evidence(dir);
    git(dir, ["checkout", "master"]);
    git(dir, ["merge", "--squash", "pr"]);
    commit(dir, "Add @neutex/cli (#3)");
    write(
      dir,
      "docs/delivery/t5-evidence.md",
      evidenceMarkdown(t5TopicSha, "https://github.com/reed-soul/neutex/pull/2/checks\n"),
    );
    commit(dir, "t5 checks url");
    const result = runVerifier(dir, pushEnv());
    expect(result.status).toBe(1);
    expect(result.output).toMatch(/checks URL/);
  });

  it("rejects master push after the squash landing if track business code changes", () => {
    const dir = initRepo();
    seedSquashedT5(dir);
    addT6Evidence(dir);
    git(dir, ["checkout", "master"]);
    git(dir, ["merge", "--squash", "pr"]);
    commit(dir, "Add @neutex/cli (#3)");
    write(dir, "packages/cli/later.ts", "export const later = 1;\n");
    commit(dir, "post-squash cli edit");
    const result = runVerifier(dir, pushEnv());
    expect(result.status).toBe(1);
    expect(result.output).toMatch(/not HEAD|ancestor|packages\/cli\/later\.ts/);
  });
});

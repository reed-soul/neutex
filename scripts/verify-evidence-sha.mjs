#!/usr/bin/env node
/**
 * Pin delivery evidence to a git commit so CI SHA / HEAD cannot drift.
 *
 * Static gates apply to every track that has an evidence file:
 * - 40-char SHA format for labeled / META commits
 * - no mutable /pull/<n>/checks URLs
 * - actions/runs/<id> when labeled SHAs exist
 * - log first line is NEUTEX_EVIDENCE_META
 * - dirty=true is always rejected
 *
 * Active tracks (this PR/branch changed the track's evidence, logs, or
 * implementation paths vs merge-base with the default branch):
 * - every labeled / META SHA must be HEAD or an ancestor of HEAD
 * - SHA..HEAD may only touch docs/delivery/** or sibling-track codePaths
 * - everything else fails, including this track's own codePaths, format,
 *   spec, .github, scripts (including this file), lockfile, and root files
 * - squash-merge subject lines do not grant an exemption
 *
 * Archived tracks (present at merge-base, untouched by this PR, landing
 * commit is an ancestor of merge-base, implementation unchanged since):
 * - pre-squash SHAs may be missing from HEAD ancestry
 *
 * Default-branch push (GITHUB_EVENT_NAME=push and GITHUB_REF=refs/heads/master,
 * or HEAD already at the default-branch tip): a single-parent landing commit
 * whose subject ends with (#<n>) may likewise leave pre-squash SHAs off the
 * ancestry, but dirty=true, checks URLs, and later codePath edits still fail.
 *
 * t5 logs use *.log (gitignore exception). t6 logs use *.txt.
 * Baseline master (07bef7b) and intel/tsnc SHAs are not extracted.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SHA = /[0-9a-f]{40}/;
const META_RE = /^# NEUTEX_EVIDENCE_META commit=([0-9a-f]{40}) dirty=(true|false)\s*$/gm;
const LABELED_RE = [
  /NEUTEX_EVIDENCE_COMMIT=([0-9a-f]{40})/g,
  /证据代码提交[^`\n]*`([0-9a-f]{40})`/g,
  /提交 A[^`\n]*`([0-9a-f]{40})`/g,
];
const CHECKS_RE = /https:\/\/github\.com\/[^/\s)]+\/[^/\s)]+\/pull\/\d+\/checks/;
const RUN_RE = /https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/actions\/runs\/(\d+)/g;
const SQUASH_SUBJECT_RE = /\(#\d+\)$/;

/** @typedef {{ id: string, evidenceRel: string, logsRel: string, logSuffixes: string[], codePaths: string[] }} Track */

/** @type {readonly Track[]} */
const TRACKS = [
  {
    id: "t5",
    evidenceRel: "docs/delivery/t5-evidence.md",
    logsRel: "docs/delivery/t5-logs",
    logSuffixes: [".log"],
    codePaths: [
      "packages/webgpu",
      "packages/three",
      "apps/playground",
      "scripts/run-webgpu-tests.mjs",
      "scripts/evidence-meta.mjs",
      "vitest.webgpu.config.ts",
    ],
  },
  {
    id: "t6",
    evidenceRel: "docs/delivery/t6-evidence.md",
    logsRel: "docs/delivery/t6-logs",
    logSuffixes: [".txt"],
    codePaths: ["packages/cli", "experiments/encoder-prototype"],
  },
];

function git(args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
}

function gitOk(args) {
  try {
    git(args);
    return true;
  } catch {
    return false;
  }
}

function fail(message) {
  console.error(`verify-evidence-sha: ${message}`);
  process.exitCode = 1;
}

function unique(values) {
  return [...new Set(values)];
}

function isAncestor(sha, head) {
  try {
    execFileSync("git", ["merge-base", "--is-ancestor", sha, head], {
      cwd: root,
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

function refExists(ref) {
  return gitOk(["rev-parse", "--verify", `${ref}^{commit}`]);
}

function pathExistsAt(ref, relPath) {
  try {
    const output = execFileSync("git", ["ls-tree", "--name-only", ref, "--", relPath], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
    return output !== "";
  } catch {
    return false;
  }
}

function diffNames(from, to, extraArgs = []) {
  const output = git(["diff", "--name-only", from, to, ...extraArgs]);
  return output === "" ? [] : output.split("\n").filter(Boolean);
}

function matchesCodePath(file, codePath) {
  return file === codePath || file.startsWith(`${codePath}/`);
}

function isDocsDelivery(file) {
  return file === "docs/delivery" || file.startsWith("docs/delivery/");
}

function siblingCodePaths(track, tracks) {
  return tracks.filter((item) => item.id !== track.id).flatMap((item) => item.codePaths);
}

function disallowedAfterSha(files, track, tracks) {
  const sibling = siblingCodePaths(track, tracks);
  return files.filter((file) => {
    if (isDocsDelivery(file)) {
      return false;
    }
    return !sibling.some((codePath) => matchesCodePath(file, codePath));
  });
}

function trackTouchedSince(from, to, track) {
  return (
    diffNames(from, to, ["--", track.evidenceRel, track.logsRel, ...track.codePaths]).length > 0
  );
}

function landingCommitAt(ref, track) {
  const sha = git(["log", "-1", "--format=%H", ref, "--", track.evidenceRel]);
  return sha === "" ? null : sha;
}

function parentCount(sha) {
  const tokens = git(["rev-list", "--parents", "-n", "1", sha]).split(/\s+/);
  return Math.max(0, tokens.length - 1);
}

function isSquashLanding(sha, head) {
  if (!SHA.test(sha) || (sha !== head && !isAncestor(sha, head))) {
    return false;
  }
  if (parentCount(sha) !== 1) {
    return false;
  }
  const subject = git(["log", "-1", "--format=%s", sha]);
  return SQUASH_SUBJECT_RE.test(subject.trim());
}

function resolveBaseRef() {
  if (process.env.NEUTEX_VERIFY_BASE_REF) {
    return process.env.NEUTEX_VERIFY_BASE_REF;
  }
  if (process.env.GITHUB_EVENT_NAME === "pull_request" && process.env.GITHUB_BASE_REF) {
    return `origin/${process.env.GITHUB_BASE_REF}`;
  }
  return "origin/master";
}

/**
 * @returns {"pr" | "push"}
 */
function resolveMode(head) {
  if (process.env.GITHUB_EVENT_NAME === "pull_request") {
    return "pr";
  }
  if (process.env.GITHUB_EVENT_NAME === "push" && process.env.GITHUB_REF === "refs/heads/master") {
    return "push";
  }
  const baseRef = resolveBaseRef();
  if (refExists(baseRef)) {
    const baseSha = git(["rev-parse", baseRef]);
    return head === baseSha ? "push" : "pr";
  }
  return "pr";
}

/**
 * @param {Track} track
 * @param {string} head
 * @param {"pr" | "push"} mode
 * @param {string | null} mergeBase
 */
function archiveAllowsMissingAncestor(track, head, mode, mergeBase) {
  if (mode === "push") {
    const landing = landingCommitAt(head, track);
    if (landing === null) {
      return false;
    }
    if (!isSquashLanding(landing, head)) {
      return false;
    }
    return diffNames(landing, head, ["--", ...track.codePaths]).length === 0;
  }

  if (mergeBase === null) {
    return false;
  }
  if (!pathExistsAt(mergeBase, track.evidenceRel)) {
    return false;
  }
  if (trackTouchedSince(mergeBase, head, track)) {
    return false;
  }
  const landing = landingCommitAt(mergeBase, track);
  if (landing === null || (landing !== mergeBase && !isAncestor(landing, mergeBase))) {
    return false;
  }
  return diffNames(landing, head, ["--", ...track.codePaths]).length === 0;
}

/**
 * @param {string} sha
 * @param {string} head
 * @param {string} role
 * @param {Track} track
 * @param {readonly Track[]} tracks
 * @param {boolean} requireAncestor
 */
function checkSha(sha, head, role, track, tracks, requireAncestor) {
  if (!SHA.test(sha)) {
    fail(`${role}: not a 40-char lowercase SHA: ${sha}`);
    return;
  }
  const ancestor = sha === head || isAncestor(sha, head);
  if (!ancestor) {
    if (requireAncestor) {
      fail(`${role} ${sha} is not HEAD (${head}) or an ancestor of HEAD`);
    }
    return;
  }
  const leaked = disallowedAfterSha(diffNames(sha, head), track, tracks);
  if (leaked.length > 0) {
    fail(
      `${role} ${sha}..${head} changes files outside docs/delivery/** and sibling-track code paths:\n  ${leaked.join("\n  ")}`,
    );
  }
}

function extractLabeledShas(markdown) {
  const found = [];
  for (const pattern of LABELED_RE) {
    pattern.lastIndex = 0;
    for (const match of markdown.matchAll(pattern)) {
      const sha = match[1];
      if (sha !== undefined && SHA.test(sha)) {
        found.push(sha);
      }
    }
  }
  return unique(found);
}

function extractMeta(text) {
  const found = [];
  META_RE.lastIndex = 0;
  for (const match of text.matchAll(META_RE)) {
    const commit = match[1];
    const dirty = match[2];
    if (commit !== undefined && dirty !== undefined) {
      found.push({ commit, dirty: dirty === "true" });
    }
  }
  return found;
}

function listLogFiles(track) {
  const logsDir = path.join(root, track.logsRel);
  if (!existsSync(logsDir)) {
    return [];
  }
  return readdirSync(logsDir)
    .filter((name) => track.logSuffixes.some((suffix) => name.endsWith(suffix)))
    .map((name) => path.join(logsDir, name))
    .sort();
}

/**
 * @param {Track} track
 * @param {string} head
 * @param {"pr" | "push"} mode
 * @param {string | null} mergeBase
 * @param {readonly Track[]} tracks
 */
function verifyTrack(track, head, mode, mergeBase, tracks) {
  const evidencePath = path.join(root, track.evidenceRel);
  if (!existsSync(evidencePath)) {
    fail(`missing ${track.evidenceRel}`);
    return;
  }

  const evidence = readFileSync(evidencePath, "utf8");
  if (CHECKS_RE.test(evidence)) {
    fail(
      `${track.id}-evidence.md must not use a mutable /pull/<n>/checks URL; cite actions/runs/<id> and the commit SHA`,
    );
  }

  const labeled = extractLabeledShas(evidence);
  const runIds = unique([...evidence.matchAll(RUN_RE)].map((match) => match[1]).filter(Boolean));
  const logFiles = listLogFiles(track);
  const logGlob = `${track.logsRel}/*{${track.logSuffixes.join(",")}}`;
  const archived = archiveAllowsMissingAncestor(track, head, mode, mergeBase);
  const requireAncestor = !archived;

  const metas = [];
  for (const file of logFiles) {
    const text = readFileSync(file, "utf8");
    const relative = path.relative(root, file);
    const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
    const parsed = extractMeta(text);
    if (parsed.length === 0) {
      fail(`${relative} has no NEUTEX_EVIDENCE_META header`);
      continue;
    }
    if (!firstLine.startsWith("# NEUTEX_EVIDENCE_META commit=")) {
      fail(`${relative} first line must be the NEUTEX_EVIDENCE_META header, got: ${firstLine.slice(0, 120)}`);
    }
    for (const meta of parsed) {
      if (meta.dirty) {
        fail(`${relative} META dirty=true is not allowed`);
      }
      metas.push({ file: relative, ...meta });
    }
  }

  console.log(`[${track.id}] mode=${mode} archived=${archived} requireAncestor=${requireAncestor}`);
  console.log(`[${track.id}] labeled evidence SHAs: ${labeled.length === 0 ? "(none)" : labeled.join(", ")}`);
  console.log(`[${track.id}] CI run IDs: ${runIds.length === 0 ? "(none)" : runIds.join(", ")}`);
  console.log(
    `[${track.id}] log META rows: ${
      metas.length === 0 ? "(none)" : metas.map((row) => `${row.file}:${row.commit}`).join(", ")
    }`,
  );

  if (labeled.length > 0) {
    if (runIds.length === 0) {
      fail(`${track.evidenceRel} records an evidence commit but has no GitHub Actions runs/<id> URL`);
    }
    if (logFiles.length === 0) {
      fail(`${track.evidenceRel} records an evidence commit but ${logGlob} is empty`);
    }
    for (const sha of labeled) {
      checkSha(sha, head, `${track.id} evidence commit`, track, tracks, requireAncestor);
    }
    for (const meta of metas) {
      checkSha(meta.commit, head, `${meta.file} META`, track, tracks, requireAncestor);
    }
  } else {
    for (const meta of metas) {
      checkSha(meta.commit, head, `${meta.file} META`, track, tracks, requireAncestor);
    }
  }
}

const head = git(["rev-parse", "HEAD"]);
if (!SHA.test(head)) {
  fail(`HEAD is not a 40-char SHA: ${head}`);
  process.exit(1);
}

const mode = resolveMode(head);
const baseRef = resolveBaseRef();
let mergeBase = null;
if (mode === "pr") {
  if (!refExists(baseRef)) {
    fail(`PR/branch mode needs base ref ${baseRef} (set NEUTEX_VERIFY_BASE_REF if needed)`);
  } else {
    try {
      mergeBase = git(["merge-base", head, baseRef]);
    } catch {
      fail(`cannot compute merge-base of HEAD and ${baseRef}`);
    }
  }
}

console.log(`verify-evidence-sha HEAD=${head} mode=${mode} baseRef=${baseRef} mergeBase=${mergeBase ?? "(none)"}`);
for (const track of TRACKS) {
  verifyTrack(track, head, mode, mergeBase, TRACKS);
}

if (process.exitCode) {
  process.exit(process.exitCode);
}

console.log("verify-evidence-sha: ok");

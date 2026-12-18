#!/usr/bin/env node
/**
 * Pin delivery evidence to a git commit so CI SHA / HEAD cannot drift.
 *
 * Each docs/delivery/tN-evidence.md track is checked:
 * - Labeled evidence SHAs (NEUTEX_EVIDENCE_COMMIT / 证据代码提交 / 提交 A)
 *   and NEUTEX_EVIDENCE_META headers in that track's logs must be HEAD or an
 *   ancestor of HEAD.
 * - Preferred (single-PR) form: from that SHA to HEAD, only docs/delivery/**
 *   may change.
 * - Sibling-PR form: if later unrelated packages landed (squash-merge of
 *   another track), the SHA may still be used when this track's implementation
 *   paths are unchanged since the SHA. That does not drop the ancestor check.
 *
 * t5 logs use *.log (gitignore exception). t6 logs use *.txt.
 *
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

function fail(message) {
  console.error(`verify-evidence-sha: ${message}`);
  process.exitCode = 1;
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

function filesOutsideDeliveryDocs(sha, head) {
  const output = git(["diff", "--name-only", sha, head]);
  return output === "" ? [] : output.split("\n").filter((file) => !file.startsWith("docs/delivery/"));
}

function filesChangedUnder(sha, head, codePaths) {
  if (codePaths.length === 0) {
    return [];
  }
  const output = git(["diff", "--name-only", sha, head, "--", ...codePaths]);
  return output === "" ? [] : output.split("\n");
}

function unique(values) {
  return [...new Set(values)];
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

/**
 * @param {string} sha
 * @param {string} head
 * @param {string} role
 * @param {readonly string[]} codePaths
 */
function checkSha(sha, head, role, codePaths) {
  if (!SHA.test(sha)) {
    fail(`${role}: not a 40-char lowercase SHA: ${sha}`);
    return;
  }
  if (sha !== head && !isAncestor(sha, head)) {
    fail(`${role} ${sha} is not HEAD (${head}) or an ancestor of HEAD`);
    return;
  }
  const leakedDocs = filesOutsideDeliveryDocs(sha, head);
  if (leakedDocs.length === 0) {
    return;
  }
  const leakedCode = filesChangedUnder(sha, head, codePaths);
  if (leakedCode.length > 0) {
    fail(
      `${role} ${sha}..${head} changes track implementation files:\n  ${leakedCode.join("\n  ")}`,
    );
  }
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
 */
function verifyTrack(track, head) {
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
      metas.push({ file: relative, ...meta });
    }
  }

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
      checkSha(sha, head, `${track.id} evidence commit`, track.codePaths);
    }
    for (const meta of metas) {
      checkSha(meta.commit, head, `${meta.file} META`, track.codePaths);
    }
  } else {
    for (const meta of metas) {
      if (meta.commit !== head && !isAncestor(meta.commit, head)) {
        fail(`${meta.file} META ${meta.commit} is not HEAD or an ancestor of HEAD`);
      }
    }
  }
}

const head = git(["rev-parse", "HEAD"]);
if (!SHA.test(head)) {
  fail(`HEAD is not a 40-char SHA: ${head}`);
  process.exit(1);
}

console.log(`verify-evidence-sha HEAD=${head}`);
for (const track of TRACKS) {
  verifyTrack(track, head);
}

if (process.exitCode) {
  process.exit(process.exitCode);
}

console.log("verify-evidence-sha: ok");

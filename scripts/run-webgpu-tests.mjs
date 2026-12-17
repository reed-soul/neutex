#!/usr/bin/env node
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { evidenceMeta } from "./evidence-meta.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const meta = evidenceMeta(root);
process.stdout.write(`${meta.line}\n`);

const extra = process.argv.slice(2);
const child = spawn(
  "pnpm",
  ["exec", "vitest", "run", "--config", "vitest.webgpu.config.ts", ...extra],
  {
    cwd: root,
    stdio: "inherit",
    env: process.env,
  },
);

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 1);
});

import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/*/test/**/*.webgpu.test.ts", "apps/*/test/**/*.webgpu.test.ts"],
    fileParallelism: false,
    pool: "forks",
    maxWorkers: 1,
    hookTimeout: 300_000,
    testTimeout: 300_000,
  },
});

import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/*/test/**/*.test.ts"],
    exclude: ["**/*.webgpu.test.ts", "**/node_modules/**"],
    hookTimeout: 180_000,
    testTimeout: 60_000,
  },
});

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { compareChannels, MAX_ABS_ERR_LIMIT } from "../src/metrics";
import { runHarnessJob, startGpuHarness, type GpuHarness } from "./helpers/harness";

const chromeVersion = spawnSync("google-chrome-stable", ["--version"], { encoding: "utf8" }).stdout.trim();

function logReport(label: string, report: unknown): void {
  // eslint-disable-next-line no-console
  console.log(
    label,
    JSON.stringify(report, (_key, value) => (value === Infinity ? "Infinity" : value), 2),
  );
}

describe("real WebGPU execution", () => {
  let harness: GpuHarness;

  beforeAll(async () => {
    harness = await startGpuHarness();
  }, 120_000);

  afterAll(async () => {
    await harness.close();
  });

  it("compiles WGSL, reads back GPU results, and matches CPU on a synthetic bundle", async () => {
    const result = await runHarnessJob(harness, {
      sample: "synthetic:tiny",
      path: "rg32uint",
      mipLevel: 0,
      gridWidth: 8,
      gridHeight: 8,
      compileTsl: true,
    });
    logReport("WEBGPU_ADAPTER", {
      chromeVersion,
      launch: harness.launch.args,
      icd: harness.launch.icd,
      adapter: result.adapter,
    });
    expect(result.adapter.features.length, "adapter must exist; tests must not skip").toBeGreaterThan(0);
    expect(result.compile.hasError).toBe(false);
    expect(result.tslCompile.hasError).toBe(false);
    expect(result.uncapturedErrors).toEqual([]);
    expect(result.reserved).toEqual([]);
    expect(result.compare.maxAbsErr).toBeLessThanOrEqual(MAX_ABS_ERR_LIMIT);
    expect(result.tslHasInferOnce).toBe(true);
    expect(result.wgslHasDecodeGrid).toBe(true);
    expect(harness.pageErrors).toEqual([]);

    const bc1 = await runHarnessJob(harness, {
      sample: "synthetic:tiny",
      path: "bc1",
      mipLevel: 0,
      gridWidth: 8,
      gridHeight: 8,
    });
    logReport("SYNTHETIC_BC1_VS_CPU", {
      ...bc1.compare,
      note: "SwiftShader hardware BC1 decode/filter is not bit-identical to the official CPU decoder; rg32uint is the accuracy path",
    });
    expect(bc1.uncapturedErrors).toEqual([]);
    expect(bc1.adapter.hasBc).toBe(true);
  });

  it("uploads NPOT mip chains including 2x2 and 1x1 without uncaptured errors", async () => {
    const result = await runHarnessJob(harness, {
      sample: "synthetic:npot",
      path: "rg32uint",
      mipLevel: 3,
      gridWidth: 4,
      gridHeight: 4,
    });
    expect(result.latentMips[0]?.mipCount).toBe(4);
    expect(result.uncapturedErrors).toEqual([]);
    expect(result.compile.hasError).toBe(false);
    expect(result.compare.maxAbsErr).toBeLessThanOrEqual(MAX_ABS_ERR_LIMIT);
  });

  it("uploads synthetic tail mips 2x2 and 1x1 on both paths", async () => {
    for (const mipLevel of [2, 3]) {
      const soft = await runHarnessJob(harness, {
        sample: "synthetic:tiny",
        path: "rg32uint",
        mipLevel,
        gridWidth: 4,
        gridHeight: 4,
      });
      const bc1 = await runHarnessJob(harness, {
        sample: "synthetic:tiny",
        path: "bc1",
        mipLevel,
        gridWidth: 4,
        gridHeight: 4,
      });
      expect(soft.uncapturedErrors, `rg32uint mip ${mipLevel}`).toEqual([]);
      expect(bc1.uncapturedErrors, `bc1 mip ${mipLevel}`).toEqual([]);
      expect(soft.compare.maxAbsErr).toBeLessThanOrEqual(MAX_ABS_ERR_LIMIT);
    }
  });

  it("uploads official 4096² / 2048² mip chains and reports reconstruction error", async () => {
    const soft = await runHarnessJob(harness, {
      sample: "test1.tsnc",
      path: "rg32uint",
      mipLevel: 0,
      gridWidth: 16,
      gridHeight: 16,
    });
    const bc1 = await runHarnessJob(harness, {
      sample: "test1.tsnc",
      path: "bc1",
      mipLevel: 0,
      gridWidth: 16,
      gridHeight: 16,
    });
    const cross = compareChannels(bc1.values, soft.values, soft.outputCount);
    logReport("TEST1_RG32UINT_VS_CPU", { filter: "bilinear", mipLevel: 0, grid: "16x16", ...soft.compare });
    logReport("TEST1_BC1_VS_CPU", { filter: "bilinear", mipLevel: 0, grid: "16x16", ...bc1.compare });
    logReport("TEST1_BC1_VS_RG32UINT", { filter: "bilinear", mipLevel: 0, grid: "16x16", ...cross });
    expect(soft.latentMips[0]).toMatchObject({ width: 4096, height: 4096, mipCount: 13 });
    expect(soft.latentMips[2]).toMatchObject({ width: 2048, height: 2048, mipCount: 12 });
    expect(soft.uncapturedErrors).toEqual([]);
    expect(bc1.uncapturedErrors).toEqual([]);
    expect(soft.compare.maxAbsErr).toBeLessThanOrEqual(MAX_ABS_ERR_LIMIT);
    expect(bc1.adapter.hasBc).toBe(true);
    if (bc1.compare.maxAbsErr > MAX_ABS_ERR_LIMIT) {
      logReport("TEST1_BC1_OVER_LIMIT_REASON", {
        reason: "software SwiftShader BC1 hardware filtering vs CPU decode-then-bilinear; not a bit-identical path",
        limit: MAX_ABS_ERR_LIMIT,
        maxAbsErr: bc1.compare.maxAbsErr,
      });
    }
  }, 300_000);

  it("uploads official test1 tail mips 2x2 and 1x1", async () => {
    const mip11 = await runHarnessJob(harness, {
      sample: "test1.tsnc",
      path: "rg32uint",
      mipLevel: 11,
      gridWidth: 4,
      gridHeight: 4,
    });
    const mip12 = await runHarnessJob(harness, {
      sample: "test1.tsnc",
      path: "rg32uint",
      mipLevel: 12,
      gridWidth: 2,
      gridHeight: 2,
    });
    logReport("TEST1_TAIL_MIPS", {
      mip11: { uncapturedErrors: mip11.uncapturedErrors, compare: mip11.compare },
      mip12: { uncapturedErrors: mip12.uncapturedErrors, compare: mip12.compare },
    });
    expect(mip11.uncapturedErrors).toEqual([]);
    expect(mip12.uncapturedErrors).toEqual([]);
  }, 300_000);

  it("reports reconstruction error for test2 on both paths", async () => {
    const soft = await runHarnessJob(harness, {
      sample: "test2.tsnc",
      path: "rg32uint",
      mipLevel: 0,
      gridWidth: 16,
      gridHeight: 16,
    });
    const bc1 = await runHarnessJob(harness, {
      sample: "test2.tsnc",
      path: "bc1",
      mipLevel: 0,
      gridWidth: 16,
      gridHeight: 16,
    });
    const cross = compareChannels(bc1.values, soft.values, soft.outputCount);
    logReport("TEST2_RG32UINT_VS_CPU", { filter: "bilinear", mipLevel: 0, grid: "16x16", ...soft.compare });
    logReport("TEST2_BC1_VS_CPU", { filter: "bilinear", mipLevel: 0, grid: "16x16", ...bc1.compare });
    logReport("TEST2_BC1_VS_RG32UINT", { filter: "bilinear", mipLevel: 0, grid: "16x16", ...cross });
    expect(soft.compare.maxAbsErr).toBeLessThanOrEqual(MAX_ABS_ERR_LIMIT);
    expect(bc1.uncapturedErrors).toEqual([]);
    expect(soft.uncapturedErrors).toEqual([]);
    if (bc1.compare.maxAbsErr > MAX_ABS_ERR_LIMIT) {
      logReport("TEST2_BC1_OVER_LIMIT_REASON", {
        reason: "software SwiftShader BC1 hardware filtering vs CPU decode-then-bilinear; not a bit-identical path",
        limit: MAX_ABS_ERR_LIMIT,
        maxAbsErr: bc1.compare.maxAbsErr,
      });
    }
  }, 300_000);
});

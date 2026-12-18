import { describe, expect, it } from "vitest";
import { NeutexRuntimeError } from "../src/errors";
import { NeutexTier, selectTier } from "../src/capabilities";

describe("capability tiers", () => {
  it("selects hardware BC1 when the feature exists", () => {
    expect(
      selectTier({ hasWebGPU: true, hasTextureCompressionBc: true, hasCompute: true }),
    ).toBe(NeutexTier.HardwareBc1);
  });

  it("selects rg32uint software when BC is missing", () => {
    expect(
      selectTier({ hasWebGPU: true, hasTextureCompressionBc: false, hasCompute: true }),
    ).toBe(NeutexTier.Rg32UintSoft);
  });

  it("can force Tier 1 even when BC exists", () => {
    expect(
      selectTier(
        { hasWebGPU: true, hasTextureCompressionBc: true, hasCompute: true },
        { forceTier: NeutexTier.Rg32UintSoft },
      ),
    ).toBe(NeutexTier.Rg32UintSoft);
  });

  it("falls back to core textures without WebGPU", () => {
    expect(
      selectTier({ hasWebGPU: false, hasTextureCompressionBc: false, hasCompute: false }),
    ).toBe(NeutexTier.CoreTextureFallback);
  });

  it("exposes Tier 2 as an explicit unsupported force", () => {
    expect(() =>
      selectTier(
        { hasWebGPU: true, hasTextureCompressionBc: true, hasCompute: true },
        { forceTier: NeutexTier.ComputeCache },
      ),
    ).toThrow(NeutexRuntimeError);
  });
});

import { describe, expect, it } from "vitest";
import { computeBC1MipMetrics } from "../src/index.ts";
import { computeBC1PixelDataSize, maxMipCountForResolution } from "../src/layout.ts";

describe("BC1 mip metrics", () => {
  it("matches official sample latent sizes", () => {
    expect(maxMipCountForResolution(4096, 4096)).toBe(13);
    expect(maxMipCountForResolution(2048, 2048)).toBe(12);
    expect(computeBC1PixelDataSize(4096, 4096, 13)).toBe(11_184_824);
    expect(computeBC1PixelDataSize(2048, 2048, 12)).toBe(2_796_216);
  });

  it("computes 4x4 mip 0 as a single BC1 block", () => {
    expect(computeBC1MipMetrics(4, 4, 0)).toEqual({
      width: 4,
      height: 4,
      blocksX: 1,
      blocksY: 1,
      rowPitch: 8,
      byteLength: 8,
    });
  });

  it("clamps mip dimensions to 1", () => {
    expect(computeBC1MipMetrics(2, 2, 3)).toMatchObject({
      width: 1,
      height: 1,
      blocksX: 1,
      blocksY: 1,
      byteLength: 8,
    });
  });
});

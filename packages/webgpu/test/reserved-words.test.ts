import { describe, expect, it } from "vitest";
import { findForbiddenWgslIdentifiers } from "../src/reserved-words";
import { generateComputeWgsl, generateHeatmapWgsl, generateTslWgsl } from "../src/gpu/wgsl";
import { networkGpuSpec } from "../src/gpu/spec";
import { buildThreeLayerBundle } from "./helpers/build";

describe("WGSL reserved words", () => {
  it("does not emit reserved identifiers such as meta", () => {
    const bundle = buildThreeLayerBundle({
      latents: [
        { width: 8, height: 8, mipCount: 2 },
        { width: 8, height: 8, mipCount: 2 },
      ],
    });
    const bc1 = generateTslWgsl(networkGpuSpec(bundle, "bc1"));
    const soft = generateTslWgsl(networkGpuSpec(bundle, "rg32uint"));
    const compute = generateComputeWgsl(networkGpuSpec(bundle, "rg32uint"));
    const heatmap = generateHeatmapWgsl(networkGpuSpec(bundle, "rg32uint"));
    for (const source of [bc1, soft, compute, heatmap]) {
      expect(findForbiddenWgslIdentifiers(source)).toEqual([]);
      expect(source).not.toMatch(/\bmeta\b/);
    }
    expect(bc1).toContain("fn neutexInferOnce");
    expect(soft).toContain("fn neutexInferOnce");
    expect(compute).toContain("fn neutexDecodeGrid");
    expect(bc1.trimStart().startsWith("fn neutexInferOnce")).toBe(true);
    expect(soft.trimStart().startsWith("fn neutexInferOnce")).toBe(true);
    expect(heatmap.trimStart().startsWith("fn neutexHeatmap")).toBe(true);
    expect(bc1.trimStart().indexOf("fn ")).toBe(bc1.trimStart().indexOf("fn neutexInferOnce"));
  });
});

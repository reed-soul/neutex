import { describe, expect, it } from "vitest";
import {
  METALLIC_ROUGHNESS_ORDER,
  NEUTEX_SHIFT_APPLIED,
  colorSpaceForSemantic,
  decodeNormalXY,
} from "../src/conventions";

describe("neutex shading conventions", () => {
  it("does not apply shiftX/shiftY", () => {
    expect(NEUTEX_SHIFT_APPLIED).toBe(false);
  });

  it("treats baseColor and emissive as sRGB and the rest as linear", () => {
    expect(colorSpaceForSemantic("baseColor")).toBe("srgb");
    expect(colorSpaceForSemantic("emissive")).toBe("srgb");
    expect(colorSpaceForSemantic("metallicRoughness")).toBe("linear");
    expect(colorSpaceForSemantic("occlusion")).toBe("linear");
    expect(colorSpaceForSemantic("normalXY")).toBe("linear");
    expect(colorSpaceForSemantic("normalXYZ")).toBe("linear");
  });

  it("decodes normalXY with reconstructed Z", () => {
    const [nx, ny, nz] = decodeNormalXY(1, 0.5);
    expect(nx).toBeCloseTo(1);
    expect(ny).toBeCloseTo(0);
    expect(nz).toBeCloseTo(0);
  });

  it("orders metallicRoughness as [metallic, roughness]", () => {
    expect([...METALLIC_ROUGHNESS_ORDER]).toEqual(["metallic", "roughness"]);
  });
});

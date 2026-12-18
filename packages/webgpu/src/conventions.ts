/**
 * Neutex shading conventions. These are host-side rules, not TSNC file fields.
 *
 * - shiftX / shiftY are parsed and preserved; they are never applied to UVs.
 * - baseColor and emissive outputs are sRGB and must be converted to linear when shading.
 * - Other channels are linear.
 * - normalXY is decoded with n = c * 2 - 1 and Z = sqrt(max(0, 1 - x² - y²)).
 * - metallicRoughness channel indices are [metallic, roughness].
 */
export const NEUTEX_SHIFT_APPLIED = false;

export type NeutexColorSpace = "srgb" | "linear";

export function colorSpaceForSemantic(
  semantic: "baseColor" | "metallicRoughness" | "occlusion" | "emissive" | "normalXY" | "normalXYZ",
): NeutexColorSpace {
  return semantic === "baseColor" || semantic === "emissive" ? "srgb" : "linear";
}

export function decodeNormalXY(x: number, y: number): readonly [number, number, number] {
  const nx = x * 2 - 1;
  const ny = y * 2 - 1;
  const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
  return [nx, ny, nz];
}

export const METALLIC_ROUGHNESS_ORDER = ["metallic", "roughness"] as const;

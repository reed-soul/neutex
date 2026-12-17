import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { validateNeutexTextureNeuralExtension, type TsncBundle } from "../src/index.ts";

const repoRoot = path.resolve(fileURLToPath(new URL(".", import.meta.url)), "../../..");

function readJson(relativePath: string): unknown {
  return JSON.parse(readFileSync(path.join(repoRoot, relativePath), "utf8")) as unknown;
}

describe("NEUTEX_texture_neural semantic validation", () => {
  it("accepts a used-not-required document with core fallback textures", () => {
    const result = validateNeutexTextureNeuralExtension(
      readJson("spec/examples/valid/document-used-with-fallback.gltf.json"),
    );
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it("accepts a required document that omits core textures", () => {
    const result = validateNeutexTextureNeuralExtension(
      readJson("spec/examples/valid/document-required-no-core.gltf.json"),
    );
    expect(result.valid).toBe(true);
  });

  it("rejects used-not-required materials that omit core fallback textures", () => {
    const result = validateNeutexTextureNeuralExtension(
      readJson("spec/examples/invalid/document-used-missing-fallback.gltf.json"),
    );
    expect(result.valid).toBe(false);
    expect(result.errors.some((error) => error.code === "FALLBACK_TEXTURE_REQUIRED")).toBe(true);
  });

  it("rejects an out-of-range bundle index", () => {
    const result = validateNeutexTextureNeuralExtension(
      readJson("spec/examples/invalid/document-bundle-index.gltf.json"),
    );
    expect(result.valid).toBe(false);
    expect(result.errors.some((error) => error.code === "BUNDLE_INDEX_OUT_OF_RANGE")).toBe(true);
  });

  it("rejects a channel index outside outputChannelCount", () => {
    const result = validateNeutexTextureNeuralExtension(
      readJson("spec/examples/invalid/document-channel-range.gltf.json"),
    );
    expect(result.valid).toBe(false);
    expect(result.errors.some((error) => error.code === "CHANNEL_INDEX_OUT_OF_RANGE")).toBe(true);
  });

  it("rejects normalXY and normalXYZ on the same material", () => {
    const document = {
      extensionsUsed: ["NEUTEX_texture_neural"],
      extensionsRequired: ["NEUTEX_texture_neural"],
      extensions: {
        NEUTEX_texture_neural: {
          bundles: [{ uri: "brick.tsnc", outputChannelCount: 9 }],
        },
      },
      materials: [
        {
          extensions: {
            NEUTEX_texture_neural: {
              bundle: 0,
              channels: {
                normalXY: [6, 7],
                normalXYZ: [6, 7, 8],
              },
            },
          },
        },
      ],
    };
    const result = validateNeutexTextureNeuralExtension(document);
    expect(result.valid).toBe(false);
    expect(result.errors.some((error) => error.code === "NORMAL_CHANNELS_MUTUALLY_EXCLUSIVE")).toBe(true);
  });

  it("warns when channel range cannot be checked without outputChannelCount or parsed bundles", () => {
    const document = {
      extensionsUsed: ["NEUTEX_texture_neural"],
      extensionsRequired: ["NEUTEX_texture_neural"],
      extensions: {
        NEUTEX_texture_neural: {
          bundles: [{ uri: "brick.tsnc" }],
        },
      },
      materials: [
        {
          extensions: {
            NEUTEX_texture_neural: {
              bundle: 0,
              channels: {
                baseColor: [0, 1, 2],
              },
            },
          },
        },
      ],
    };
    const result = validateNeutexTextureNeuralExtension(document);
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.warnings.some((warning) => warning.code === "CHANNEL_RANGE_UNCHECKED")).toBe(true);
  });

  it("warns when options.bundles is present but still has no outputChannelCount", () => {
    const document = {
      extensionsUsed: ["NEUTEX_texture_neural"],
      extensionsRequired: ["NEUTEX_texture_neural"],
      extensions: {
        NEUTEX_texture_neural: {
          bundles: [{ uri: "brick.tsnc" }],
        },
      },
      materials: [
        {
          extensions: {
            NEUTEX_texture_neural: {
              bundle: 0,
              channels: {
                baseColor: [0, 1, 2],
              },
            },
          },
        },
      ],
    };
    const result = validateNeutexTextureNeuralExtension(document, {
      bundles: [{}] as TsncBundle[],
    });
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.warnings.some((warning) => warning.code === "CHANNEL_RANGE_UNCHECKED")).toBe(true);
  });

  it("rejects an extension object that is not listed in extensionsUsed", () => {
    const document = {
      extensions: {
        NEUTEX_texture_neural: {
          bundles: [{ uri: "brick.tsnc" }],
        },
      },
    };
    const result = validateNeutexTextureNeuralExtension(document);
    expect(result.valid).toBe(false);
    expect(result.errors.some((error) => error.code === "EXTENSION_NOT_IN_USED")).toBe(true);
  });
});

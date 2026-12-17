import { describe, expect, it } from "vitest";
import * as format from "../src/index.ts";

const requiredExports = [
  "TSNC_MAGIC_BYTES",
  "TSNC_FORMAT_VERSION_V2",
  "TsncValueType",
  "TsncActivation",
  "TsncLatentFormat",
  "NeutexFormatErrorCode",
  "NeutexFormatError",
  "parseTsnc",
  "validateTsnc",
  "isTsnc",
  "computeBC1MipMetrics",
  "validateNeutexTextureNeuralExtension",
  "NEUTEX_TEXTURE_NEURAL_EXTENSION",
] as const;

describe("stable public exports", () => {
  it("exposes the contracted API names", () => {
    for (const name of requiredExports) {
      expect(format[name], name).toBeDefined();
    }
  });

  it("uses as-const enums rather than numeric const enum values only", () => {
    expect(format.TsncValueType.FLOAT32).toBe(0);
    expect(format.TsncValueType.FLOAT16).toBe(1);
    expect(format.TsncActivation.RELU).toBe(0);
    expect(format.TsncActivation.SILU).toBe(1);
    expect(format.TsncActivation.GELU).toBe(2);
    expect(format.TsncLatentFormat.BC1).toBe(0);
    expect(format.TsncLatentFormat.UNCOMPRESSED).toBe(1);
    expect(format.TSNC_FORMAT_VERSION_V2).toBe(2);
    expect([...format.TSNC_MAGIC_BYTES]).toEqual([0x54, 0x53, 0x4e, 0x43]);
  });
});

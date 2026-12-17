import { describe, expect, it } from "vitest";
import { TsncActivation } from "@neutex/format";
import { NeutexRuntimeError } from "../src/errors";
import { activate, evaluateMlp, gelu, relu, silu, type PreparedNetwork } from "../src/cpu/mlp";
import { buildThreeLayerBundle } from "./helpers/build";
import { decodeCpu } from "../src/cpu/decode";

describe("MLP official math", () => {
  it("uses relu / silu / official gelu approximation", () => {
    expect(relu(-2)).toBe(0);
    expect(relu(3)).toBe(3);
    expect(silu(0)).toBeCloseTo(0);
    expect(gelu(1)).toBeCloseTo(0.5 * 1 * (1 + 1 / Math.sqrt(0.54479 + 1)), 10);
    expect(activate(TsncActivation.GELU, 0.5)).toBeCloseTo(gelu(0.5));
  });

  it("rejects networks that are not 3 layers", () => {
    const bundle = buildThreeLayerBundle({
      latents: [{ width: 4, height: 4, mipCount: 1 }],
    });
    const network = {
      ...bundle.network,
      layerCount: 2,
      layers: bundle.network.layers.slice(0, 2),
    };
    expect(() => {
      evaluateMlp(
        {
          activation: network.activation,
          inputCount: 12,
          outputCount: 6,
          layers: [],
        } as unknown as PreparedNetwork,
        new Float32Array(12),
        new Float32Array(6),
      );
    }).toThrow();
    try {
      decodeCpu(
        {
          ...bundle,
          network: { ...bundle.network, layerCount: 1, layers: bundle.network.layers.slice(0, 1) },
        },
        { uvX: 0.5, uvY: 0.5, mipLevel: 0 },
      );
      throw new Error("expected throw");
    } catch (error) {
      expect(error).toBeInstanceOf(NeutexRuntimeError);
      expect((error as NeutexRuntimeError).code).toBe("UNSUPPORTED_LAYER_COUNT");
    }
  });

  it("does not apply shiftX/shiftY to sampling", () => {
    const bundle = buildThreeLayerBundle({
      latents: [{ width: 8, height: 8, mipCount: 2 }],
    });
    const a = decodeCpu(bundle, { uvX: 0.25, uvY: 0.25, mipLevel: 0, filter: "nearest" });
    const shifted = {
      ...bundle,
      latents: bundle.latents.map((latent) => ({ ...latent, shiftX: 999, shiftY: 123 })),
    };
    const b = decodeCpu(shifted, { uvX: 0.25, uvY: 0.25, mipLevel: 0, filter: "nearest" });
    expect([...a]).toEqual([...b]);
  });
});

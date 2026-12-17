import { describe, expect, expectTypeOf, it } from "vitest";
import * as format from "../src/index.ts";
import type { TsncValueType } from "../src/constants.ts";
import type { TsncBundle, TsncLayer, TsncLatent, TsncNetwork } from "../src/index.ts";
import { buildTsncV2, defaultTinyBundle } from "./helpers/build-tsnc.ts";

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

function assertStableShape(bundle: TsncBundle): void {
  const bytes: Uint8Array = bundle.bytes;
  const buffer: ArrayBufferLike = bundle.buffer;
  const byteOffset: number = bundle.byteOffset;
  const byteLength: number = bundle.byteLength;
  const network: TsncNetwork = bundle.network;
  const valueType: TsncValueType = network.valueType;
  const bytesPerValue: 2 | 4 = network.bytesPerValue;
  const inputCount: number = network.inputCount;
  const outputCount: number = network.outputCount;
  const networkBytes: Uint8Array = network.bytes;
  const layer: TsncLayer | undefined = network.layers[0];
  const latent: TsncLatent | undefined = bundle.latents[0];
  const outputTextureCount: number | null = bundle.outputTextureCount;
  expect(bytes).toBeInstanceOf(Uint8Array);
  expect(buffer).toBeDefined();
  expect(byteOffset).toBeTypeOf("number");
  expect(byteLength).toBeTypeOf("number");
  expect(valueType).toBeTypeOf("number");
  expect(bytesPerValue === 2 || bytesPerValue === 4).toBe(true);
  expect(inputCount).toBeGreaterThan(0);
  expect(outputCount).toBeGreaterThan(0);
  expect(networkBytes).toBeInstanceOf(Uint8Array);
  expect(layer?.weightOffset).toBeTypeOf("number");
  expect(layer?.biasOffset).toBeTypeOf("number");
  expect(latent?.dataOffset).toBeTypeOf("number");
  expect(outputTextureCount === null || typeof outputTextureCount === "number").toBe(true);
}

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

  it("exposes bundle/network/layer/latent host views and file offsets", () => {
    const built = buildTsncV2(defaultTinyBundle());
    const host = new Uint8Array(built.byteLength + 16);
    const hostOffset = 7;
    host.set(built, hostOffset);
    const view = host.subarray(hostOffset, hostOffset + built.byteLength);
    const bundle = format.parseTsnc(view);

    expectTypeOf(bundle.bytes).toEqualTypeOf<Uint8Array>();
    expectTypeOf(bundle.buffer).toEqualTypeOf<ArrayBufferLike>();
    expectTypeOf(bundle.byteOffset).toEqualTypeOf<number>();
    expectTypeOf(bundle.byteLength).toEqualTypeOf<number>();
    expectTypeOf(bundle.network.valueType).toEqualTypeOf<TsncValueType>();
    expectTypeOf(bundle.network.bytesPerValue).toEqualTypeOf<2 | 4>();
    expectTypeOf(bundle.network.inputCount).toEqualTypeOf<number>();
    expectTypeOf(bundle.network.outputCount).toEqualTypeOf<number>();
    expectTypeOf(bundle.network.bytes).toEqualTypeOf<Uint8Array>();
    expectTypeOf(bundle.outputTextureCount).toEqualTypeOf<number | null>();

    assertStableShape(bundle);

    expect(bundle.bytes.buffer).toBe(host.buffer);
    expect(bundle.buffer).toBe(host.buffer);
    expect(bundle.byteOffset).toBe(hostOffset);
    expect(bundle.byteLength).toBe(built.byteLength);
    expect(bundle.network.valueType).toBe(format.TsncValueType.FLOAT32);
    expect(bundle.network.bytesPerValue).toBe(4);
    expect(bundle.network.inputCount).toBe(3);
    expect(bundle.network.outputCount).toBe(3);
    expect(bundle.network.bytes.buffer).toBe(host.buffer);
    expect(bundle.network.bytes.byteOffset).toBe(hostOffset + bundle.networkOffset);
    expect(bundle.outputTextureCount).toBe(1);

    const layer = bundle.network.layers[0];
    const latent = bundle.latents[0];
    expect(layer).toBeDefined();
    expect(latent).toBeDefined();
    if (!layer || !latent) {
      return;
    }
    expectTypeOf(layer.weightOffset).toEqualTypeOf<number>();
    expectTypeOf(layer.biasOffset).toEqualTypeOf<number>();
    expectTypeOf(latent.dataOffset).toEqualTypeOf<number>();
    expect(layer.weightOffset).toBe(bundle.networkOffset + 6 + 16);
    expect(layer.biasOffset).toBe(layer.weightOffset + layer.weightBytes.byteLength);
    expect(layer.weightBytes.byteOffset).toBe(hostOffset + layer.weightOffset);
    expect(layer.biasBytes.byteOffset).toBe(hostOffset + layer.biasOffset);
    expect(latent.dataOffset).toBe(latent.offset + 22);
    expect(latent.data.byteOffset).toBe(hostOffset + latent.dataOffset);
  });

  it("sets outputTextureCount to the channel/3 quotient or null", () => {
    const multiple = format.parseTsnc(buildTsncV2(defaultTinyBundle()));
    expect(multiple.outputChannelCount).toBe(3);
    expect(multiple.outputTextureCount).toBe(1);

    const remainder = format.parseTsnc(
      buildTsncV2({
        layers: [{ outputCount: 4, inputCount: 3, weightCount: 12, biasCount: 4 }],
        latents: [{ width: 4, height: 4, mipCount: 1 }],
      }),
    );
    expect(remainder.outputChannelCount).toBe(4);
    expect(remainder.outputTextureCount).toBeNull();
  });
});

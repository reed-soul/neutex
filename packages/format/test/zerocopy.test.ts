import { describe, expect, it } from "vitest";
import { parseTsnc } from "../src/index.ts";
import { buildTsncV2, defaultTinyBundle } from "./helpers/build-tsnc.ts";
import { loadOfficialSample } from "./helpers/samples.ts";

function assertZeroCopy(input: Uint8Array, hostBuffer: ArrayBuffer, hostByteOffset = 0): void {
  const bundle = parseTsnc(input);
  const layer = bundle.network.layers[0];
  const latent = bundle.latents[0];
  const mip = latent?.mips[0];
  expect(layer, "layer").toBeDefined();
  expect(latent, "latent").toBeDefined();
  expect(mip, "mip").toBeDefined();
  if (!layer || !latent || !mip) {
    return;
  }

  expect(latent.data.buffer).toBe(hostBuffer);
  expect(mip.data.buffer).toBe(hostBuffer);
  expect(layer.weightBytes.buffer).toBe(hostBuffer);
  expect(layer.biasBytes.buffer).toBe(hostBuffer);

  expect(layer.weightBytes.byteOffset).toBe(hostByteOffset + bundle.network.offset + 6 + 16);
  expect(layer.biasBytes.byteOffset).toBe(
    layer.weightBytes.byteOffset + layer.weightBytes.byteLength,
  );
  expect(latent.data.byteOffset).toBe(hostByteOffset + latent.offset + 22);
  expect(mip.data.byteOffset).toBe(hostByteOffset + mip.offset);

  const weights = layer.decodeWeights();
  const biases = layer.decodeBiases();
  expect(weights.length).toBe(layer.weightCount);
  expect(biases.length).toBe(layer.biasCount);
  expect(weights.buffer).not.toBe(hostBuffer);
  expect(biases.buffer).not.toBe(hostBuffer);
}

describe("zero-copy views", () => {
  it("shares the input ArrayBuffer for a synthetic bundle", () => {
    const bytes = buildTsncV2(defaultTinyBundle());
    assertZeroCopy(bytes, bytes.buffer);
  });

  it("preserves a non-zero host byteOffset", () => {
    const built = buildTsncV2(defaultTinyBundle());
    const host = new Uint8Array(built.byteLength + 40);
    const byteOffset = 17;
    host.set(built, byteOffset);
    const view = host.subarray(byteOffset, byteOffset + built.byteLength);
    expect(view.byteOffset).toBe(byteOffset);
    assertZeroCopy(view, host.buffer, byteOffset);
  });

  it("shares official sample buffers, including odd FP16 weight offsets", async () => {
    const bytes = await loadOfficialSample("test1.tsnc");
    const bundle = parseTsnc(bytes);
    const firstWeightOffset = bundle.network.offset + 6 + 16;
    expect(firstWeightOffset % 2).toBe(1);
    assertZeroCopy(bytes, bytes.buffer);
  });
});

import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { parseTsnc, TsncActivation, TsncLatentFormat, TsncValueType } from "../src/index.ts";
import { dumpBundle } from "./helpers/dump.ts";
import { loadOfficialSample, OFFICIAL_SAMPLES } from "./helpers/samples.ts";

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

describe("official intel/tsnc @ 36d994a samples", () => {
  it("parses test1.tsnc field-by-field", async () => {
    const bytes = await loadOfficialSample("test1.tsnc");
    expect(bytes.byteLength).toBe(OFFICIAL_SAMPLES["test1.tsnc"].bytes);
    const digest = sha256(bytes);
    expect(digest).toBe(OFFICIAL_SAMPLES["test1.tsnc"].sha256);
    // eslint-disable-next-line no-console
    console.log("test1.tsnc sha256", digest, "bytes", bytes.byteLength);

    const bundle = parseTsnc(bytes);
    const dump = dumpBundle(bundle);
    // eslint-disable-next-line no-console
    console.log("test1.tsnc dump", JSON.stringify(dump, null, 2));

    expect(bundle.version).toBe(2);
    expect(bundle.hash).toBe(3802940404160753131n);
    expect(bundle.hash).toBe(0x34c6c22613fb6debn);
    expect(bundle.networkOffset).toBe(57);
    expect(bundle.latentCount).toBe(4);
    expect(bundle.latentOffsets).toEqual([1377, 11_186_223, 22_371_069, 25_167_307]);
    expect(bundle.network.layerCount).toBe(3);
    expect(bundle.network.valuesType).toBe(TsncValueType.FLOAT16);
    expect(bundle.network.activation).toBe(TsncActivation.RELU);
    expect(bundle.network.layers.map((layer) => [layer.outputCount, layer.inputCount, layer.weightCount, layer.biasCount])).toEqual([
      [16, 12, 192, 16],
      [16, 16, 256, 16],
      [9, 16, 144, 9],
    ]);
    expect(bundle.outputChannelCount).toBe(9);
    expect(bundle.outputTextureCount).toBe(3);
    expect(bundle.latents.map((latent) => [latent.width, latent.height, latent.mipCount, latent.pixelDataSize, latent.format])).toEqual([
      [4096, 4096, 13, 11_184_824, TsncLatentFormat.BC1],
      [4096, 4096, 13, 11_184_824, TsncLatentFormat.BC1],
      [2048, 2048, 12, 2_796_216, TsncLatentFormat.BC1],
      [2048, 2048, 12, 2_796_216, TsncLatentFormat.BC1],
    ]);
    expect(dump.lastChunkEnd).toBe(27_963_545);
    expect(dump.trailingBytes).toBe(0);
    expect(bundle.warnings).toEqual([]);
  });

  it("parses test2.tsnc field-by-field", async () => {
    const bytes = await loadOfficialSample("test2.tsnc");
    expect(bytes.byteLength).toBe(OFFICIAL_SAMPLES["test2.tsnc"].bytes);
    const digest = sha256(bytes);
    expect(digest).toBe(OFFICIAL_SAMPLES["test2.tsnc"].sha256);
    // eslint-disable-next-line no-console
    console.log("test2.tsnc sha256", digest, "bytes", bytes.byteLength);

    const bundle = parseTsnc(bytes);
    const dump = dumpBundle(bundle);
    // eslint-disable-next-line no-console
    console.log("test2.tsnc dump", JSON.stringify(dump, null, 2));

    expect(bundle.version).toBe(2);
    expect(bundle.hash).toBe(16941877233831113958n);
    expect(bundle.hash).toBe(0xeb1da3950ec7f4e6n);
    expect(bundle.networkOffset).toBe(57);
    expect(bundle.latentCount).toBe(4);
    expect(bundle.latentOffsets).toEqual([3649, 11_188_495, 22_373_341, 25_169_579]);
    expect(bundle.network.layerCount).toBe(3);
    expect(bundle.network.valuesType).toBe(TsncValueType.FLOAT16);
    expect(bundle.network.activation).toBe(TsncActivation.RELU);
    expect(bundle.network.layers.map((layer) => [layer.outputCount, layer.inputCount, layer.weightCount, layer.biasCount])).toEqual([
      [32, 12, 384, 32],
      [32, 32, 1024, 32],
      [9, 32, 288, 9],
    ]);
    expect(bundle.outputChannelCount).toBe(9);
    expect(bundle.outputTextureCount).toBe(3);
    expect(bundle.latents.map((latent) => [latent.width, latent.height, latent.mipCount, latent.pixelDataSize, latent.format])).toEqual([
      [4096, 4096, 13, 11_184_824, TsncLatentFormat.BC1],
      [4096, 4096, 13, 11_184_824, TsncLatentFormat.BC1],
      [2048, 2048, 12, 2_796_216, TsncLatentFormat.BC1],
      [2048, 2048, 12, 2_796_216, TsncLatentFormat.BC1],
    ]);
    expect(dump.lastChunkEnd).toBe(27_965_817);
    expect(dump.trailingBytes).toBe(0);
    expect(bundle.warnings).toEqual([]);
  });
});

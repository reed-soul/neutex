import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  parseTsnc,
  TSNC_MAGIC_BYTES,
  TsncActivation,
  TsncLatentFormat,
  TsncValueType,
  type TsncBundle,
  type TsncLayer,
} from "../src/index.ts";
import { dumpBundle } from "./helpers/dump.ts";
import { loadOfficialSample, OFFICIAL_SAMPLES } from "./helpers/samples.ts";

interface LayerOracle {
  readonly outputCount: number;
  readonly inputCount: number;
  readonly weightCount: number;
  readonly biasCount: number;
  readonly weightsFirst: number;
  readonly weightsLast: number;
  readonly biasesFirst: number;
  readonly biasesLast: number;
}

interface LatentOracle {
  readonly width: number;
  readonly height: number;
  readonly mipCount: number;
  readonly pixelDataSize: number;
  readonly shiftX: number;
  readonly shiftY: number;
  readonly sampler: number;
}

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function expectFiniteEnds(values: Float32Array, label: string): { first: number; last: number } {
  const first = values[0];
  const last = values[values.length - 1];
  expect(first, `${label} first`).toEqual(expect.any(Number));
  expect(last, `${label} last`).toEqual(expect.any(Number));
  expect(Number.isFinite(first), `${label} first finite`).toBe(true);
  expect(Number.isFinite(last), `${label} last finite`).toBe(true);
  return { first: first as number, last: last as number };
}

function assertLayerOracle(layer: TsncLayer, oracle: LayerOracle): void {
  expect(layer.outputCount).toBe(oracle.outputCount);
  expect(layer.inputCount).toBe(oracle.inputCount);
  expect(layer.weightCount).toBe(oracle.weightCount);
  expect(layer.biasCount).toBe(oracle.biasCount);
  const weights = layer.decodeWeights();
  const biases = layer.decodeBiases();
  expect(weights).toHaveLength(layer.weightCount);
  expect(biases).toHaveLength(layer.biasCount);
  const weightEnds = expectFiniteEnds(weights, `layer ${layer.index} weights`);
  const biasEnds = expectFiniteEnds(biases, `layer ${layer.index} biases`);
  expect(weightEnds.first).toBe(oracle.weightsFirst);
  expect(weightEnds.last).toBe(oracle.weightsLast);
  expect(biasEnds.first).toBe(oracle.biasesFirst);
  expect(biasEnds.last).toBe(oracle.biasesLast);
  // eslint-disable-next-line no-console
  console.log(
    `layer ${layer.index} weightsFirst=${weightEnds.first} weightsLast=${weightEnds.last} biasesFirst=${biasEnds.first} biasesLast=${biasEnds.last}`,
  );
}

function assertOfficialCommon(bundle: TsncBundle): void {
  expect([...bundle.bytes.subarray(0, 4)]).toEqual([...TSNC_MAGIC_BYTES]);
  expect(String.fromCharCode(...bundle.bytes.subarray(0, 4))).toBe("TSNC");
  expect(bundle.version).toBe(2);
  expect(bundle.networkOffset).toBe(57);
  expect(bundle.latentCount).toBe(4);
  expect(bundle.network.layerCount).toBe(3);
  expect(bundle.network.valueType).toBe(TsncValueType.FLOAT16);
  expect(bundle.network.bytesPerValue).toBe(2);
  expect(bundle.network.activation).toBe(TsncActivation.RELU);
  expect(bundle.network.inputCount).toBe(12);
  expect(bundle.network.outputCount).toBe(9);
  expect(bundle.outputChannelCount).toBe(9);
  expect(bundle.outputTextureCount).toBe(3);
  expect(bundle.warnings).toEqual([]);
}

function assertLatentOracles(bundle: TsncBundle, expected: readonly LatentOracle[]): void {
  expect(bundle.latents).toHaveLength(expected.length);
  bundle.latents.forEach((latent, index) => {
    const oracle = expected[index];
    expect(oracle, `latent ${index} oracle`).toBeDefined();
    if (!oracle) {
      return;
    }
    expect(latent.format).toBe(TsncLatentFormat.BC1);
    expect(latent.width).toBe(oracle.width);
    expect(latent.height).toBe(oracle.height);
    expect(latent.mipCount).toBe(oracle.mipCount);
    expect(latent.pixelDataSize).toBe(oracle.pixelDataSize);
    expect(latent.shiftX).toBe(oracle.shiftX);
    expect(latent.shiftY).toBe(oracle.shiftY);
    expect(latent.sampler).toBe(oracle.sampler);
  });
}

const TEST1_LAYERS: readonly LayerOracle[] = [
  {
    outputCount: 16,
    inputCount: 12,
    weightCount: 192,
    biasCount: 16,
    weightsFirst: -1.6591796875,
    weightsLast: 0.55859375,
    biasesFirst: 0.85693359375,
    biasesLast: 2.013671875,
  },
  {
    outputCount: 16,
    inputCount: 16,
    weightCount: 256,
    biasCount: 16,
    weightsFirst: -0.185791015625,
    weightsLast: 0.1279296875,
    biasesFirst: -0.7333984375,
    biasesLast: 0.58740234375,
  },
  {
    outputCount: 9,
    inputCount: 16,
    weightCount: 144,
    biasCount: 9,
    weightsFirst: 0.08184814453125,
    weightsLast: 0,
    biasesFirst: 1.8447265625,
    biasesLast: -0.00010842084884643555,
  },
];

const TEST2_LAYERS: readonly LayerOracle[] = [
  {
    outputCount: 32,
    inputCount: 12,
    weightCount: 384,
    biasCount: 32,
    weightsFirst: -1.1025390625,
    weightsLast: -1.5146484375,
    biasesFirst: 1.974609375,
    biasesLast: 2.89453125,
  },
  {
    outputCount: 32,
    inputCount: 32,
    weightCount: 1024,
    biasCount: 32,
    weightsFirst: -0.19140625,
    weightsLast: 0.348388671875,
    biasesFirst: -0.268798828125,
    biasesLast: 0.853515625,
  },
  {
    outputCount: 9,
    inputCount: 32,
    weightCount: 288,
    biasCount: 9,
    weightsFirst: 0.21923828125,
    weightsLast: 0,
    biasesFirst: 0.69189453125,
    biasesLast: -0.00007611513137817383,
  },
];

const SHARED_LATENTS_BASE = [
  { width: 4096, height: 4096, mipCount: 13, pixelDataSize: 11_184_824, sampler: 0 },
  { width: 4096, height: 4096, mipCount: 13, pixelDataSize: 11_184_824, sampler: 0 },
  { width: 2048, height: 2048, mipCount: 12, pixelDataSize: 2_796_216, sampler: 0 },
  { width: 2048, height: 2048, mipCount: 12, pixelDataSize: 2_796_216, sampler: 0 },
] as const;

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

    assertOfficialCommon(bundle);
    expect(dump.magic).toBe("TSNC");
    expect(bundle.hash).toBe(3802940404160753131n);
    expect(bundle.hash).toBe(0x34c6c22613fb6debn);
    expect(bundle.latentOffsets).toEqual([1377, 11_186_223, 22_371_069, 25_167_307]);
    expect(bundle.network.layers).toHaveLength(TEST1_LAYERS.length);
    bundle.network.layers.forEach((layer, index) => {
      const oracle = TEST1_LAYERS[index];
      expect(oracle).toBeDefined();
      if (oracle) {
        assertLayerOracle(layer, oracle);
      }
    });
    assertLatentOracles(bundle, [
      { ...SHARED_LATENTS_BASE[0], shiftX: 32766, shiftY: 12 },
      { ...SHARED_LATENTS_BASE[1], shiftX: 0, shiftY: 591236320 },
      { ...SHARED_LATENTS_BASE[2], shiftX: 32, shiftY: 2608 },
      { ...SHARED_LATENTS_BASE[3], shiftX: 0, shiftY: 0 },
    ]);
    expect(dump.lastChunkEnd).toBe(27_963_545);
    expect(dump.trailingBytes).toBe(0);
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

    assertOfficialCommon(bundle);
    expect(dump.magic).toBe("TSNC");
    expect(bundle.hash).toBe(16941877233831113958n);
    expect(bundle.hash).toBe(0xeb1da3950ec7f4e6n);
    expect(bundle.latentOffsets).toEqual([3649, 11_188_495, 22_373_341, 25_169_579]);
    expect(bundle.network.layers).toHaveLength(TEST2_LAYERS.length);
    bundle.network.layers.forEach((layer, index) => {
      const oracle = TEST2_LAYERS[index];
      expect(oracle).toBeDefined();
      if (oracle) {
        assertLayerOracle(layer, oracle);
      }
    });
    assertLatentOracles(bundle, [
      { ...SHARED_LATENTS_BASE[0], shiftX: 32766, shiftY: 12 },
      { ...SHARED_LATENTS_BASE[1], shiftX: 0, shiftY: 591236320 },
      { ...SHARED_LATENTS_BASE[2], shiftX: 183, shiftY: 2608 },
      { ...SHARED_LATENTS_BASE[3], shiftX: 0, shiftY: 0 },
    ]);
    expect(dump.lastChunkEnd).toBe(27_965_817);
    expect(dump.trailingBytes).toBe(0);
  });
});

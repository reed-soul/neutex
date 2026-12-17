import {
  computeBC1MipMetrics,
  parseTsnc,
  TsncActivation,
  TsncLatentFormat,
  TsncValueType,
  type TsncBundle,
} from "@neutex/format";
import { encodeSolidBc1Block } from "../../src/cpu/bc1";

const MAGIC = [0x54, 0x53, 0x4e, 0x43];

export interface SyntheticLayer {
  readonly outputCount: number;
  readonly inputCount: number;
  readonly weights: Float32Array;
  readonly biases: Float32Array;
}

export interface SyntheticLatent {
  readonly width: number;
  readonly height: number;
  readonly mipCount: number;
  readonly rgb?: readonly [number, number, number];
}

export function identityLikeWeights(outputCount: number, inputCount: number): Float32Array {
  const weights = new Float32Array(outputCount * inputCount);
  for (let c = 0; c < inputCount; c += 1) {
    for (let r = 0; r < outputCount; r += 1) {
      weights[c * outputCount + r] = r === c ? 0.25 : 0.01 * ((r + c) % 7);
    }
  }
  return weights;
}

function fillBc1Payload(width: number, height: number, mipCount: number, rgb: readonly [number, number, number]): Uint8Array {
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (let level = 0; level < mipCount; level += 1) {
    const metrics = computeBC1MipMetrics(width, height, level);
    const mip = new Uint8Array(metrics.byteLength);
    const block = encodeSolidBc1Block(rgb[0], rgb[1], rgb[2]);
    for (let offset = 0; offset < mip.byteLength; offset += 8) {
      mip.set(block, offset);
    }
    chunks.push(mip);
    total += mip.byteLength;
  }
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const chunk of chunks) {
    out.set(chunk, cursor);
    cursor += chunk.byteLength;
  }
  return out;
}

export function buildThreeLayerBundle(options: {
  readonly latents: readonly SyntheticLatent[];
  readonly hidden0?: number;
  readonly hidden1?: number;
  readonly outputCount?: number;
  readonly activation?: number;
}): TsncBundle {
  const hidden0 = options.hidden0 ?? 16;
  const hidden1 = options.hidden1 ?? 16;
  const outputCount = options.outputCount ?? 6;
  const activation = options.activation ?? TsncActivation.RELU;
  const layers: SyntheticLayer[] = [
    {
      outputCount: hidden0,
      inputCount: 12,
      weights: identityLikeWeights(hidden0, 12),
      biases: new Float32Array(hidden0).map((_, i) => 0.05 * (i + 1)),
    },
    {
      outputCount: hidden1,
      inputCount: hidden0,
      weights: identityLikeWeights(hidden1, hidden0),
      biases: new Float32Array(hidden1).map((_, i) => 0.02 * (i + 1)),
    },
    {
      outputCount,
      inputCount: hidden1,
      weights: identityLikeWeights(outputCount, hidden1),
      biases: new Float32Array(outputCount).map((_, i) => 0.1 * (i + 1)),
    },
  ];

  const latentPayloads = options.latents.map((latent) =>
    fillBc1Payload(latent.width, latent.height, latent.mipCount, latent.rgb ?? [200, 40, 90]),
  );

  const headerEnd = 25 + 8 * options.latents.length;
  const networkOffset = headerEnd;
  let networkSize = 6;
  for (const layer of layers) {
    networkSize += 16 + (layer.weights.length + layer.biases.length) * 4;
  }
  const latentStarts: number[] = [];
  let cursor = networkOffset + networkSize;
  const latentSizes = options.latents.map((latent, index) => {
    const payload = latentPayloads[index];
    const size = 22 + (payload?.byteLength ?? 0);
    latentStarts.push(cursor);
    cursor += size;
    return size;
  });
  void latentSizes;
  const bytes = new Uint8Array(cursor);
  const view = new DataView(bytes.buffer);
  bytes.set(MAGIC, 0);
  view.setUint8(4, 2);
  view.setBigUint64(5, 1n, true);
  view.setBigUint64(13, BigInt(networkOffset), true);
  view.setUint32(21, options.latents.length, true);
  latentStarts.forEach((offset, index) => {
    view.setBigUint64(25 + 8 * index, BigInt(offset), true);
  });
  view.setUint32(networkOffset, 3, true);
  view.setUint8(networkOffset + 4, TsncValueType.FLOAT32);
  view.setUint8(networkOffset + 5, activation);
  let layerOffset = networkOffset + 6;
  for (const layer of layers) {
    view.setUint32(layerOffset, layer.outputCount, true);
    view.setUint32(layerOffset + 4, layer.inputCount, true);
    view.setUint32(layerOffset + 8, layer.weights.length, true);
    view.setUint32(layerOffset + 12, layer.biases.length, true);
    layerOffset += 16;
    for (let i = 0; i < layer.weights.length; i += 1) {
      view.setFloat32(layerOffset + i * 4, layer.weights[i] ?? 0, true);
    }
    layerOffset += layer.weights.length * 4;
    for (let i = 0; i < layer.biases.length; i += 1) {
      view.setFloat32(layerOffset + i * 4, layer.biases[i] ?? 0, true);
    }
    layerOffset += layer.biases.length * 4;
  }
  options.latents.forEach((latent, index) => {
    const offset = latentStarts[index] ?? 0;
    const payload = latentPayloads[index];
    view.setUint32(offset, latent.width, true);
    view.setUint32(offset + 4, latent.height, true);
    view.setUint32(offset + 8, latent.mipCount, true);
    view.setUint32(offset + 12, 0, true);
    view.setUint32(offset + 16, 0, true);
    view.setUint8(offset + 20, TsncLatentFormat.BC1);
    view.setUint8(offset + 21, 0);
    if (payload) {
      bytes.set(payload, offset + 22);
    }
  });
  return parseTsnc(bytes);
}

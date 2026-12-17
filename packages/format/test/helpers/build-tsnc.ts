import {
  TSNC_HEADER_BASE_SIZE,
  TSNC_LATENT_META_SIZE,
  TSNC_LAYER_META_SIZE,
  TSNC_MAGIC_BYTES,
  TSNC_NETWORK_HEADER_SIZE,
  TsncActivation,
  TsncLatentFormat,
  TsncValueType,
} from "../../src/constants.ts";
import { computeBC1PixelDataSize } from "../../src/layout.ts";

export interface BuildLayer {
  outputCount: number;
  inputCount: number;
  weightCount?: number;
  biasCount?: number;
}

export interface BuildLatent {
  width: number;
  height: number;
  mipCount: number;
  shiftX?: number;
  shiftY?: number;
  format?: number;
  sampler?: number;
}

export interface BuildOptions {
  hash?: bigint;
  valuesType?: number;
  activation?: number;
  layers: BuildLayer[];
  latents: BuildLatent[];
  extraTrailingBytes?: number;
  gapAfterHeader?: number;
  overlapLatents?: boolean;
  bumpFirstLatentOffset?: number;
}

function valueSize(valuesType: number): number {
  if (valuesType === TsncValueType.FLOAT32) {
    return 4;
  }
  if (valuesType === TsncValueType.FLOAT16) {
    return 2;
  }
  return 1;
}

export function defaultTinyBundle(overrides: Partial<BuildOptions> = {}): BuildOptions {
  return {
    hash: 1n,
    valuesType: TsncValueType.FLOAT32,
    activation: TsncActivation.RELU,
    layers: [
      { outputCount: 3, inputCount: 3, weightCount: 9, biasCount: 3 },
    ],
    latents: [
      { width: 4, height: 4, mipCount: 1, format: TsncLatentFormat.BC1 },
    ],
    ...overrides,
  };
}

export function buildTsncV2(options: BuildOptions): Uint8Array {
  const valuesType = options.valuesType ?? TsncValueType.FLOAT32;
  const activation = options.activation ?? TsncActivation.RELU;
  const hash = options.hash ?? 0n;
  const stride = valueSize(valuesType);
  const gapAfterHeader = options.gapAfterHeader ?? 0;
  const latentCount = options.latents.length;
  const headerEnd = TSNC_HEADER_BASE_SIZE + 8 * latentCount;
  const networkOffset = headerEnd + gapAfterHeader;

  let networkSize = TSNC_NETWORK_HEADER_SIZE;
  const layerSizes: number[] = [];
  for (const layer of options.layers) {
    const weightCount = layer.weightCount ?? layer.outputCount * layer.inputCount;
    const biasCount = layer.biasCount ?? layer.outputCount;
    const size = TSNC_LAYER_META_SIZE + (weightCount + biasCount) * stride;
    layerSizes.push(size);
    networkSize += size;
  }

  const networkEnd = networkOffset + networkSize;
  const latentStarts: number[] = [];
  const latentSizes: number[] = [];
  let cursor = networkEnd;
  for (let index = 0; index < options.latents.length; index += 1) {
    const latent = options.latents[index];
    if (latent === undefined) {
      continue;
    }
    const pixel =
      latent.format === TsncLatentFormat.UNCOMPRESSED
        ? latent.width * latent.height * latent.mipCount * 4
        : computeBC1PixelDataSize(latent.width, latent.height, latent.mipCount);
    const size = TSNC_LATENT_META_SIZE + pixel;
    latentSizes.push(size);
    if (options.overlapLatents && index > 0) {
      const first = latentStarts[0];
      latentStarts.push(first ?? cursor);
    } else {
      const bump = index === 0 ? (options.bumpFirstLatentOffset ?? 0) : 0;
      latentStarts.push(cursor + bump);
      cursor += size + bump;
    }
  }

  const payloadEnd = options.overlapLatents
    ? (latentStarts[0] ?? networkEnd) + (latentSizes[0] ?? 0)
    : cursor;
  const total = payloadEnd + (options.extraTrailingBytes ?? 0);
  const bytes = new Uint8Array(total);
  const view = new DataView(bytes.buffer);

  bytes.set(TSNC_MAGIC_BYTES, 0);
  view.setUint8(4, 2);
  view.setBigUint64(5, hash, true);
  view.setBigUint64(13, BigInt(networkOffset), true);
  view.setUint32(21, latentCount, true);
  latentStarts.forEach((offset, index) => {
    view.setBigUint64(TSNC_HEADER_BASE_SIZE + 8 * index, BigInt(offset), true);
  });

  view.setUint32(networkOffset, options.layers.length, true);
  view.setUint8(networkOffset + 4, valuesType);
  view.setUint8(networkOffset + 5, activation);

  let layerOffset = networkOffset + TSNC_NETWORK_HEADER_SIZE;
  options.layers.forEach((layer) => {
    const weightCount = layer.weightCount ?? layer.outputCount * layer.inputCount;
    const biasCount = layer.biasCount ?? layer.outputCount;
    view.setUint32(layerOffset, layer.outputCount, true);
    view.setUint32(layerOffset + 4, layer.inputCount, true);
    view.setUint32(layerOffset + 8, weightCount, true);
    view.setUint32(layerOffset + 12, biasCount, true);
    layerOffset += TSNC_LAYER_META_SIZE + (weightCount + biasCount) * stride;
  });

  options.latents.forEach((latent, index) => {
    const offset = latentStarts[index];
    if (offset === undefined) {
      return;
    }
    view.setUint32(offset, latent.width, true);
    view.setUint32(offset + 4, latent.height, true);
    view.setUint32(offset + 8, latent.mipCount, true);
    view.setUint32(offset + 12, latent.shiftX ?? 0, true);
    view.setUint32(offset + 16, latent.shiftY ?? 0, true);
    view.setUint8(offset + 20, latent.format ?? TsncLatentFormat.BC1);
    view.setUint8(offset + 21, latent.sampler ?? 0);
  });

  return bytes;
}

export function patchU8(bytes: Uint8Array, offset: number, value: number): Uint8Array {
  const copy = bytes.slice();
  copy[offset] = value;
  return copy;
}

export function patchU32(bytes: Uint8Array, offset: number, value: number): Uint8Array {
  const copy = bytes.slice();
  new DataView(copy.buffer).setUint32(offset, value, true);
  return copy;
}

export function patchU64(bytes: Uint8Array, offset: number, value: number): Uint8Array {
  const copy = bytes.slice();
  new DataView(copy.buffer).setBigUint64(offset, BigInt(value), true);
  return copy;
}

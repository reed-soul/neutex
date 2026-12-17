import type { TsncBundle } from "../../src/index.ts";

export interface BundleDump {
  byteLength: number;
  version: number;
  hash: string;
  hashHex: string;
  networkOffset: number;
  nLatents: number;
  latentOffsets: number[];
  layerCount: number;
  valuesType: number;
  activation: number;
  layers: Array<{
    outputCount: number;
    inputCount: number;
    weightCount: number;
    biasCount: number;
    weightColumnStride: number;
  }>;
  outputChannelCount: number;
  outputTextureCount: number;
  latents: Array<{
    width: number;
    height: number;
    mipCount: number;
    pixelDataSize: number;
    format: number;
    lastChunkEnd?: number;
  }>;
  lastChunkEnd: number;
  trailingBytes: number;
}

export function dumpBundle(bundle: TsncBundle): BundleDump {
  const lastLatent = bundle.latents[bundle.latents.length - 1];

  let networkEnd = bundle.network.offset + 6;
  for (const layer of bundle.network.layers) {
    const valueSize = bundle.network.valuesType === 1 ? 2 : 4;
    networkEnd += 16 + (layer.weightCount + layer.biasCount) * valueSize;
  }

  const computedLast = lastLatent
    ? lastLatent.offset + 22 + lastLatent.pixelDataSize
    : networkEnd;

  return {
    byteLength: bundle.byteLength,
    version: bundle.version,
    hash: `${bundle.hash}n`,
    hashHex: `0x${bundle.hash.toString(16).toUpperCase()}n`,
    networkOffset: bundle.networkOffset,
    nLatents: bundle.latentCount,
    latentOffsets: [...bundle.latentOffsets],
    layerCount: bundle.network.layerCount,
    valuesType: bundle.network.valuesType,
    activation: bundle.network.activation,
    layers: bundle.network.layers.map((layer) => ({
      outputCount: layer.outputCount,
      inputCount: layer.inputCount,
      weightCount: layer.weightCount,
      biasCount: layer.biasCount,
      weightColumnStride: layer.weightColumnStride,
    })),
    outputChannelCount: bundle.outputChannelCount,
    outputTextureCount: bundle.outputTextureCount,
    latents: bundle.latents.map((latent) => ({
      width: latent.width,
      height: latent.height,
      mipCount: latent.mipCount,
      pixelDataSize: latent.pixelDataSize,
      format: latent.format,
    })),
    lastChunkEnd: computedLast,
    trailingBytes: bundle.byteLength - computedLast,
  };
}

import type { TsncBundle } from "../../src/index.ts";

export interface LayerDump {
  outputCount: number;
  inputCount: number;
  weightCount: number;
  biasCount: number;
  weightColumnStride: number;
  weightOffset: number;
  biasOffset: number;
  weightsFirst: number;
  weightsLast: number;
  biasesFirst: number;
  biasesLast: number;
}

export interface LatentDump {
  width: number;
  height: number;
  mipCount: number;
  shiftX: number;
  shiftY: number;
  sampler: number;
  pixelDataSize: number;
  format: number;
  dataOffset: number;
}

export interface BundleDump {
  magic: string;
  byteOffset: number;
  byteLength: number;
  version: number;
  hash: string;
  hashHex: string;
  networkOffset: number;
  nLatents: number;
  latentOffsets: number[];
  layerCount: number;
  valueType: number;
  bytesPerValue: number;
  activation: number;
  networkInputCount: number;
  networkOutputCount: number;
  layers: LayerDump[];
  outputChannelCount: number;
  outputTextureCount: number | null;
  latents: LatentDump[];
  lastChunkEnd: number;
  trailingBytes: number;
}

function magicString(bundle: TsncBundle): string {
  return String.fromCharCode(
    bundle.bytes[0] ?? 0,
    bundle.bytes[1] ?? 0,
    bundle.bytes[2] ?? 0,
    bundle.bytes[3] ?? 0,
  );
}

export function dumpBundle(bundle: TsncBundle): BundleDump {
  const lastLatent = bundle.latents[bundle.latents.length - 1];
  const networkEnd = bundle.network.offset + bundle.network.bytes.byteLength;
  const computedLast = lastLatent
    ? lastLatent.dataOffset + lastLatent.pixelDataSize
    : networkEnd;

  return {
    magic: magicString(bundle),
    byteOffset: bundle.byteOffset,
    byteLength: bundle.byteLength,
    version: bundle.version,
    hash: `${bundle.hash}n`,
    hashHex: `0x${bundle.hash.toString(16).toUpperCase()}n`,
    networkOffset: bundle.networkOffset,
    nLatents: bundle.latentCount,
    latentOffsets: [...bundle.latentOffsets],
    layerCount: bundle.network.layerCount,
    valueType: bundle.network.valueType,
    bytesPerValue: bundle.network.bytesPerValue,
    activation: bundle.network.activation,
    networkInputCount: bundle.network.inputCount,
    networkOutputCount: bundle.network.outputCount,
    layers: bundle.network.layers.map((layer) => {
      const weights = layer.decodeWeights();
      const biases = layer.decodeBiases();
      return {
        outputCount: layer.outputCount,
        inputCount: layer.inputCount,
        weightCount: layer.weightCount,
        biasCount: layer.biasCount,
        weightColumnStride: layer.weightColumnStride,
        weightOffset: layer.weightOffset,
        biasOffset: layer.biasOffset,
        weightsFirst: weights[0] ?? Number.NaN,
        weightsLast: weights[weights.length - 1] ?? Number.NaN,
        biasesFirst: biases[0] ?? Number.NaN,
        biasesLast: biases[biases.length - 1] ?? Number.NaN,
      };
    }),
    outputChannelCount: bundle.outputChannelCount,
    outputTextureCount: bundle.outputTextureCount,
    latents: bundle.latents.map((latent) => ({
      width: latent.width,
      height: latent.height,
      mipCount: latent.mipCount,
      shiftX: latent.shiftX,
      shiftY: latent.shiftY,
      sampler: latent.sampler,
      pixelDataSize: latent.pixelDataSize,
      format: latent.format,
      dataOffset: latent.dataOffset,
    })),
    lastChunkEnd: computedLast,
    trailingBytes: bundle.byteLength - computedLast,
  };
}

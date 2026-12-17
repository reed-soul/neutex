import type { TsncBundle, TsncLatent } from "@neutex/format";
import { prepareNetwork, type PreparedNetwork } from "../cpu/mlp";

export type GpuDecodePath = "bc1" | "rg32uint";

export interface LatentGpuInfo {
  readonly index: number;
  readonly width: number;
  readonly height: number;
  readonly mipCount: number;
  readonly blocksX0: number;
  readonly blocksY0: number;
}

export interface NetworkGpuSpec {
  readonly path: GpuDecodePath;
  readonly activation: number;
  readonly layer0In: number;
  readonly layer0Out: number;
  readonly layer0Stride: number;
  readonly layer1In: number;
  readonly layer1Out: number;
  readonly layer1Stride: number;
  readonly layer2In: number;
  readonly layer2Out: number;
  readonly layer2Stride: number;
  readonly outputCount: number;
  readonly latents: readonly LatentGpuInfo[];
  readonly prepared: PreparedNetwork;
}

export function latentGpuInfo(latent: TsncLatent): LatentGpuInfo {
  const mip0 = latent.mips[0];
  return {
    index: latent.index,
    width: latent.width,
    height: latent.height,
    mipCount: latent.mipCount,
    blocksX0: mip0?.blocksX ?? Math.ceil(latent.width / 4),
    blocksY0: mip0?.blocksY ?? Math.ceil(latent.height / 4),
  };
}

export function networkGpuSpec(bundle: TsncBundle, path: GpuDecodePath): NetworkGpuSpec {
  const prepared = prepareNetwork(bundle.network);
  const layer0 = prepared.layers[0];
  const layer1 = prepared.layers[1];
  const layer2 = prepared.layers[2];
  if (layer0 === undefined || layer1 === undefined || layer2 === undefined) {
    throw new Error("prepared network missing layers");
  }
  return {
    path,
    activation: prepared.activation,
    layer0In: layer0.inputCount,
    layer0Out: layer0.outputCount,
    layer0Stride: layer0.stride,
    layer1In: layer1.inputCount,
    layer1Out: layer1.outputCount,
    layer1Stride: layer1.stride,
    layer2In: layer2.inputCount,
    layer2Out: layer2.outputCount,
    layer2Stride: layer2.stride,
    outputCount: prepared.outputCount,
    latents: bundle.latents.map(latentGpuInfo),
    prepared,
  };
}

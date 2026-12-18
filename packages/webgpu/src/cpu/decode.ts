import type { TsncBundle } from "@neutex/format";
import { evaluateMlp, MLP_INPUT_COUNT, prepareNetwork, type PreparedNetwork } from "./mlp";
import { sampleLatentCpu, type SampleFilter } from "./sample";

export interface CpuDecodeOptions {
  readonly uvX: number;
  readonly uvY: number;
  readonly mipLevel: number;
  readonly filter?: SampleFilter;
}

export function gatherLatentInput(
  bundle: TsncBundle,
  uvX: number,
  uvY: number,
  mipLevel: number,
  filter: SampleFilter,
): Float32Array {
  const input = new Float32Array(MLP_INPUT_COUNT);
  for (let i = 0; i < 4; i += 1) {
    const latent = bundle.latents[i];
    if (latent === undefined) {
      continue;
    }
    sampleLatentCpu(latent, uvX, uvY, mipLevel, filter, input, i * 3);
  }
  return input;
}

export function decodeCpu(bundle: TsncBundle, options: CpuDecodeOptions): Float32Array {
  const prepared = prepareNetwork(bundle.network);
  const filter = options.filter ?? "bilinear";
  const input = gatherLatentInput(bundle, options.uvX, options.uvY, options.mipLevel, filter);
  const output = new Float32Array(prepared.outputCount);
  evaluateMlp(prepared, input, output);
  return output;
}

export interface CpuGridOptions {
  readonly mipLevel: number;
  readonly gridWidth: number;
  readonly gridHeight: number;
  readonly filter?: SampleFilter;
}

export function decodeCpuGrid(
  bundle: TsncBundle,
  options: CpuGridOptions,
  prepared?: PreparedNetwork,
): Float32Array {
  const network = prepared ?? prepareNetwork(bundle.network);
  const filter = options.filter ?? "bilinear";
  const out = new Float32Array(options.gridWidth * options.gridHeight * network.outputCount);
  const pixel = new Float32Array(network.outputCount);
  for (let y = 0; y < options.gridHeight; y += 1) {
    for (let x = 0; x < options.gridWidth; x += 1) {
      const uvX = (x + 0.5) / options.gridWidth;
      const uvY = (y + 0.5) / options.gridHeight;
      const input = gatherLatentInput(bundle, uvX, uvY, options.mipLevel, filter);
      evaluateMlp(network, input, pixel);
      out.set(pixel, (y * options.gridWidth + x) * network.outputCount);
    }
  }
  return out;
}

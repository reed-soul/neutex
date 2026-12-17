import { TsncActivation, type TsncNetwork } from "@neutex/format";
import { NeutexRuntimeError, NeutexRuntimeErrorCode } from "../errors";
import { requiredAt } from "../require";

export const SUPPORTED_HIDDEN_SIZES = [16, 32, 64] as const;
export const SUPPORTED_OUTPUT_SIZES = [6, 9, 12] as const;
export const MLP_LAYER_COUNT = 3;
export const MLP_INPUT_COUNT = 12;

export interface PreparedLayer {
  readonly inputCount: number;
  readonly outputCount: number;
  readonly stride: number;
  readonly weights: Float32Array;
  readonly biases: Float32Array;
}

export interface PreparedNetwork {
  readonly activation: TsncActivation;
  readonly inputCount: number;
  readonly outputCount: number;
  readonly layers: readonly PreparedLayer[];
}

export function relu(x: number): number {
  return x > 0 ? x : 0;
}

export function silu(x: number): number {
  return x / (1 + Math.exp(-x));
}

/** Official intel/tsnc 36d994a square-root GELU parameter (not tanh). */
export const GELU_SQRT_P = 0.54479;

/** Official square-root GELU approximation (not tanh). */
export function gelu(x: number): number {
  return 0.5 * x * (1 + x / Math.sqrt(GELU_SQRT_P + x * x));
}

export function activate(kind: TsncActivation, x: number): number {
  switch (kind) {
    case TsncActivation.RELU:
      return relu(x);
    case TsncActivation.SILU:
      return silu(x);
    case TsncActivation.GELU:
      return gelu(x);
    default:
      throw new NeutexRuntimeError(
        NeutexRuntimeErrorCode.UNSUPPORTED_NETWORK,
        `unsupported activation ${String(kind)}`,
      );
  }
}

export function assertThreeLayerNetwork(network: TsncNetwork): void {
  if (network.layerCount !== MLP_LAYER_COUNT || network.layers.length !== MLP_LAYER_COUNT) {
    throw new NeutexRuntimeError(
      NeutexRuntimeErrorCode.UNSUPPORTED_LAYER_COUNT,
      `neutex decode requires exactly 3 layers, got ${network.layerCount}`,
    );
  }
}

export function prepareNetwork(network: TsncNetwork): PreparedNetwork {
  assertThreeLayerNetwork(network);
  const layers: PreparedLayer[] = [];
  for (let index = 0; index < MLP_LAYER_COUNT; index += 1) {
    const layer = requiredAt(network.layers, index, "network.layers");
    if (index === 0 && layer.inputCount > MLP_INPUT_COUNT) {
      throw new NeutexRuntimeError(
        NeutexRuntimeErrorCode.UNSUPPORTED_NETWORK,
        `layer 0 inputCount ${layer.inputCount} exceeds ${MLP_INPUT_COUNT}`,
      );
    }
    if (index < 2) {
      const hiddenOk = (SUPPORTED_HIDDEN_SIZES as readonly number[]).includes(layer.outputCount);
      if (!hiddenOk) {
        throw new NeutexRuntimeError(
          NeutexRuntimeErrorCode.UNSUPPORTED_NETWORK,
          `hidden layer ${index} size ${layer.outputCount} is not 16, 32, or 64`,
        );
      }
    } else {
      const outputOk = (SUPPORTED_OUTPUT_SIZES as readonly number[]).includes(layer.outputCount);
      if (!outputOk) {
        throw new NeutexRuntimeError(
          NeutexRuntimeErrorCode.UNSUPPORTED_NETWORK,
          `output count ${layer.outputCount} is not 6, 9, or 12`,
        );
      }
    }
    layers.push({
      inputCount: layer.inputCount,
      outputCount: layer.outputCount,
      stride: layer.weightColumnStride,
      weights: layer.decodeWeights(),
      biases: layer.decodeBiases(),
    });
  }

  const first = requiredAt(layers, 0, "layers");
  const last = requiredAt(layers, 2, "layers");
  return {
    activation: network.activation,
    inputCount: first.inputCount,
    outputCount: last.outputCount,
    layers,
  };
}

/**
 * Column-major: index = c * stride + r, out_r = bias_r + Σ_c W[c*stride+r] * in_c.
 * Activation applies only to the first two (hidden) layers.
 * Output is clamped to [0, 1].
 */
export function evaluateMlp(
  prepared: PreparedNetwork,
  input12: ArrayLike<number>,
  output: Float32Array,
): void {
  const layer0 = requiredAt(prepared.layers, 0, "layers");
  const layer1 = requiredAt(prepared.layers, 1, "layers");
  const layer2 = requiredAt(prepared.layers, 2, "layers");

  const h0 = new Float32Array(layer0.outputCount);
  const h1 = new Float32Array(layer1.outputCount);

  evalLayer(layer0, input12, h0, prepared.activation, true);
  evalLayer(layer1, h0, h1, prepared.activation, true);
  evalLayer(layer2, h1, output, prepared.activation, false);

  const count = Math.min(output.length, layer2.outputCount);
  for (let i = 0; i < count; i += 1) {
    const value = output[i] ?? 0;
    output[i] = value < 0 ? 0 : value > 1 ? 1 : value;
  }
}

function evalLayer(
  layer: PreparedLayer,
  input: ArrayLike<number>,
  output: Float32Array,
  activation: TsncActivation,
  applyActivation: boolean,
): void {
  for (let r = 0; r < layer.outputCount; r += 1) {
    let acc = layer.biases[r] ?? 0;
    for (let c = 0; c < layer.inputCount; c += 1) {
      const weight = layer.weights[c * layer.stride + r] ?? 0;
      const inValue = input[c] ?? 0;
      acc += weight * inValue;
    }
    output[r] = applyActivation ? activate(activation, acc) : acc;
  }
}

import type {
  TsncActivation,
  TsncLatentFormat,
  TsncValueType,
} from "./constants";
import type { NeutexFormatError } from "./errors";

export interface TsncParseOptions {
  /**
   * When true (default), a non-canonical packed layout or trailing bytes
   * fail with `NON_CANONICAL_LAYOUT` / `TRAILING_BYTES`.
   * When false, those conditions are recorded as warnings and parsing continues
   * using `network_offset` and `latent_offsets`.
   */
  readonly strict?: boolean;
}

export interface TsncWarning {
  readonly code: "NON_CANONICAL_LAYOUT" | "TRAILING_BYTES";
  readonly message: string;
  readonly offset?: number;
}

export interface TsncValidationResult {
  readonly valid: boolean;
  readonly bundle?: TsncBundle;
  readonly errors: readonly NeutexFormatError[];
  readonly warnings: readonly TsncWarning[];
}

export interface TsncMip {
  readonly level: number;
  readonly width: number;
  readonly height: number;
  readonly blocksX: number;
  readonly blocksY: number;
  readonly rowPitch: number;
  readonly byteLength: number;
  /** Absolute offset from the start of the TSNC view. */
  readonly offset: number;
  /** Zero-copy view of this mip's bytes. */
  readonly data: Uint8Array;
}

export interface TsncLatent {
  readonly index: number;
  readonly width: number;
  readonly height: number;
  readonly mipCount: number;
  readonly shiftX: number;
  readonly shiftY: number;
  readonly format: TsncLatentFormat;
  /** Reserved sampler byte; ignored by the decoder, preserved as stored. */
  readonly sampler: number;
  /** Absolute offset of the 22-byte latent header. */
  readonly offset: number;
  readonly pixelDataSize: number;
  /** Zero-copy view of concatenated mip payload. */
  readonly data: Uint8Array;
  readonly mips: readonly TsncMip[];
}

export interface TsncLayer {
  readonly index: number;
  /** Logical output count `M` (`width` on disk). */
  readonly outputCount: number;
  /** Logical input count `K` (`height` on disk). */
  readonly inputCount: number;
  readonly weightCount: number;
  readonly biasCount: number;
  readonly weightLayout: "column-major";
  /**
   * Stored rows per input column: `weightCount / inputCount`.
   * Equals `outputCount` when the layer is unpadded.
   */
  readonly weightColumnStride: number;
  /** Zero-copy view of on-disk weight bytes (column-major, including padding). */
  readonly weightBytes: Uint8Array;
  /** Zero-copy view of on-disk bias bytes (including padding). */
  readonly biasBytes: Uint8Array;
  /** Copy-decode weights to Float32, preserving disk column-major order. */
  decodeWeights(): Float32Array;
  /** Copy-decode biases to Float32, preserving disk order. */
  decodeBiases(): Float32Array;
}

export interface TsncNetwork {
  readonly offset: number;
  readonly layerCount: number;
  readonly valuesType: TsncValueType;
  readonly activation: TsncActivation;
  readonly layers: readonly TsncLayer[];
}

export interface TsncBundle {
  readonly version: 2;
  readonly hash: bigint;
  readonly networkOffset: number;
  readonly latentCount: number;
  readonly latentOffsets: readonly number[];
  readonly network: TsncNetwork;
  readonly latents: readonly TsncLatent[];
  readonly outputChannelCount: number;
  readonly outputTextureCount: number;
  readonly byteLength: number;
  readonly warnings: readonly TsncWarning[];
}

export interface Bc1MipMetrics {
  readonly width: number;
  readonly height: number;
  readonly blocksX: number;
  readonly blocksY: number;
  readonly rowPitch: number;
  readonly byteLength: number;
}

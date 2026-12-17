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
  /** Absolute offset of the 22-byte latent header from the start of the TSNC view. */
  readonly offset: number;
  /** Absolute offset of concatenated mip payload from the start of the TSNC view. */
  readonly dataOffset: number;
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
  /** Absolute file offset of the weight payload from the start of the TSNC view. */
  readonly weightOffset: number;
  /** Absolute file offset of the bias payload from the start of the TSNC view. */
  readonly biasOffset: number;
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
  readonly valueType: TsncValueType;
  readonly bytesPerValue: 2 | 4;
  readonly activation: TsncActivation;
  /** First-layer input count `K`. */
  readonly inputCount: number;
  /** Last-layer output count `M` (packed output channels). */
  readonly outputCount: number;
  /** Zero-copy view of the network header plus every layer. */
  readonly bytes: Uint8Array;
  readonly layers: readonly TsncLayer[];
}

export interface TsncBundle {
  /** Zero-copy view of the whole TSNC payload (preserves host `byteOffset`). */
  readonly bytes: Uint8Array;
  readonly buffer: ArrayBufferLike;
  /** Host `byteOffset` of `bytes` within `buffer`. */
  readonly byteOffset: number;
  readonly byteLength: number;
  readonly version: 2;
  readonly hash: bigint;
  readonly networkOffset: number;
  readonly latentCount: number;
  readonly latentOffsets: readonly number[];
  readonly network: TsncNetwork;
  readonly latents: readonly TsncLatent[];
  readonly outputChannelCount: number;
  /**
   * `outputChannelCount / 3` when that count is a positive multiple of 3;
   * otherwise `null`. A non-multiple does not make the v2 file invalid.
   */
  readonly outputTextureCount: number | null;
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

export const TSNC_MAGIC_BYTES: Uint8Array = new Uint8Array([0x54, 0x53, 0x4e, 0x43]);

export const TSNC_FORMAT_VERSION_V2 = 2 as const;

export const TsncValueType = {
  FLOAT32: 0,
  FLOAT16: 1,
} as const;

export type TsncValueType = (typeof TsncValueType)[keyof typeof TsncValueType];

export const TsncActivation = {
  RELU: 0,
  SILU: 1,
  GELU: 2,
} as const;

export type TsncActivation = (typeof TsncActivation)[keyof typeof TsncActivation];

export const TsncLatentFormat = {
  BC1: 0,
  UNCOMPRESSED: 1,
} as const;

export type TsncLatentFormat = (typeof TsncLatentFormat)[keyof typeof TsncLatentFormat];

export const NEUTEX_TEXTURE_NEURAL_EXTENSION = "NEUTEX_texture_neural" as const;

export const TSNC_HEADER_BASE_SIZE = 25;
export const TSNC_NETWORK_HEADER_SIZE = 6;
export const TSNC_LAYER_META_SIZE = 16;
export const TSNC_LATENT_META_SIZE = 22;
export const TSNC_MAX_LATENTS = 4;
export const TSNC_MAX_LAYERS = 3;
export const TSNC_MIN_LAYERS = 1;
export const TSNC_MAX_TEXTURE_DIM = 16384;
export const TSNC_MAX_MIP_LEVELS = 15;
export const TSNC_CHANNELS_PER_OUTPUT_TEXTURE = 3;
export const TSNC_BC1_BLOCK_BYTES = 8;
export const TSNC_BC1_BLOCK_TEXELS = 4;

export function bytesPerValue(valuesType: TsncValueType): number {
  return valuesType === TsncValueType.FLOAT32 ? 4 : 2;
}

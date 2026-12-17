export { NeutexRuntimeError, NeutexRuntimeErrorCode } from "./errors";
export {
  NeutexTier,
  detectCapabilities,
  selectTier,
  pathForTier,
  type NeutexAdapterInfo,
  type NeutexCapabilities,
  type NeutexPath,
  type NeutexTier as NeutexTierValue,
  type SelectTierOptions,
} from "./capabilities";
export {
  decodeBc1Block,
  decodeBc1Image,
  encodeSolidBc1Block,
  type Bc1Rgba,
} from "./cpu/bc1";
export {
  MLP_INPUT_COUNT,
  MLP_LAYER_COUNT,
  SUPPORTED_HIDDEN_SIZES,
  SUPPORTED_OUTPUT_SIZES,
  activate,
  assertThreeLayerNetwork,
  evaluateMlp,
  gelu,
  GELU_SQRT_P,
  prepareNetwork,
  relu,
  silu,
  type PreparedLayer,
  type PreparedNetwork,
} from "./cpu/mlp";
export { sampleLatentCpu, type SampleFilter } from "./cpu/sample";
export { decodeCpu, decodeCpuGrid, gatherLatentInput, type CpuDecodeOptions, type CpuGridOptions } from "./cpu/decode";
export {
  WGSL_KEYWORDS,
  WGSL_RESERVED_WORDS,
  findForbiddenWgslIdentifiers,
  stripWgslComments,
  wgslIdentifiers,
} from "./reserved-words";
export { generateComputeWgsl, generateDecodeWgsl, generateHeatmapWgsl, generateTslWgsl, decodeFunctionName } from "./gpu/wgsl";
export { networkGpuSpec, latentGpuInfo, type GpuDecodePath, type NetworkGpuSpec, type LatentGpuInfo } from "./gpu/spec";
export {
  createBc1LatentTexture,
  createRg32LatentTexture,
  destroyTextureSet,
  uploadBundleResources,
  type GpuTextureSet,
} from "./gpu/resources";
export { decodeGpuGrid, requestWebgpuDevice, type GpuCompileInfo, type GpuDecodeResult, type GpuGridJob } from "./gpu/decode";
export { compareChannels, MAX_ABS_ERR_LIMIT, type ChannelError, type CompareReport } from "./metrics";
export {
  NEUTEX_SHIFT_APPLIED,
  METALLIC_ROUGHNESS_ORDER,
  colorSpaceForSemantic,
  decodeNormalXY,
  type NeutexColorSpace,
} from "./conventions";

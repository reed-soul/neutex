import { NeutexRuntimeError, NeutexRuntimeErrorCode } from "./errors";

export const NeutexTier = {
  HardwareBc1: 0,
  Rg32UintSoft: 1,
  ComputeCache: 2,
  CoreTextureFallback: 3,
} as const;

export type NeutexTier = (typeof NeutexTier)[keyof typeof NeutexTier];

export type NeutexPath = "bc1" | "rg32uint" | "fallback";

export interface NeutexAdapterInfo {
  readonly vendor: string;
  readonly architecture: string;
  readonly device: string;
  readonly description: string;
  readonly isFallbackAdapter: boolean;
  readonly isSoftwareAdapter: boolean;
}

export interface NeutexCapabilities {
  readonly hasWebGPU: boolean;
  readonly adapter: NeutexAdapterInfo | null;
  readonly features: readonly string[];
  readonly hasTextureCompressionBc: boolean;
  readonly hasCompute: boolean;
  readonly maxTextureDimension2D: number;
  readonly maxTextureArrayLayers: number;
  readonly tier2ComputeCacheAvailable: boolean;
  readonly selectedTier: NeutexTier;
}

export interface SelectTierOptions {
  readonly forceTier?: NeutexTier;
  readonly forcePath?: NeutexPath;
}

function adapterInfoFromGpu(adapter: GPUAdapter): NeutexAdapterInfo {
  const info = adapter.info;
  const vendor = info?.vendor ?? "";
  const architecture = info?.architecture ?? "";
  const fallback =
    (adapter as GPUAdapter & { isFallbackAdapter?: boolean }).isFallbackAdapter === true ||
    info?.isFallbackAdapter === true;
  const software =
    fallback ||
    architecture.toLowerCase().includes("swiftshader") ||
    vendor.toLowerCase().includes("swiftshader") ||
    architecture.toLowerCase().includes("llvmpipe");
  return {
    vendor,
    architecture,
    device: info?.device ?? "",
    description: info?.description ?? "",
    isFallbackAdapter: fallback,
    isSoftwareAdapter: software,
  };
}

export function selectTier(
  input: {
    readonly hasWebGPU: boolean;
    readonly hasTextureCompressionBc: boolean;
    readonly hasCompute: boolean;
  },
  options?: SelectTierOptions,
): NeutexTier {
  if (options?.forcePath === "fallback" || options?.forceTier === NeutexTier.CoreTextureFallback) {
    return NeutexTier.CoreTextureFallback;
  }
  if (!input.hasWebGPU) {
    return NeutexTier.CoreTextureFallback;
  }
  if (options?.forceTier === NeutexTier.ComputeCache) {
    throw new NeutexRuntimeError(
      NeutexRuntimeErrorCode.TIER2_NOT_IMPLEMENTED,
      "Tier 2 compute-decode cache is detected but not implemented; use Tier 0 or Tier 1",
    );
  }
  if (options?.forcePath === "rg32uint" || options?.forceTier === NeutexTier.Rg32UintSoft) {
    return NeutexTier.Rg32UintSoft;
  }
  if (options?.forcePath === "bc1" || options?.forceTier === NeutexTier.HardwareBc1) {
    if (!input.hasTextureCompressionBc) {
      throw new NeutexRuntimeError(
        NeutexRuntimeErrorCode.GPU_ERROR,
        "Forced BC1 hardware path but texture-compression-bc is unavailable",
      );
    }
    return NeutexTier.HardwareBc1;
  }
  if (input.hasTextureCompressionBc) {
    return NeutexTier.HardwareBc1;
  }
  return NeutexTier.Rg32UintSoft;
}

export async function detectCapabilities(
  gpu: GPU | undefined = globalThis.navigator?.gpu,
  options?: SelectTierOptions,
): Promise<NeutexCapabilities> {
  if (gpu === undefined) {
    return {
      hasWebGPU: false,
      adapter: null,
      features: [],
      hasTextureCompressionBc: false,
      hasCompute: false,
      maxTextureDimension2D: 0,
      maxTextureArrayLayers: 0,
      tier2ComputeCacheAvailable: false,
      selectedTier: NeutexTier.CoreTextureFallback,
    };
  }

  const adapter = await gpu.requestAdapter();
  if (adapter === null) {
    if (options?.forcePath === "bc1" || options?.forcePath === "rg32uint") {
      throw new NeutexRuntimeError(
        NeutexRuntimeErrorCode.NO_ADAPTER,
        "navigator.gpu exists but requestAdapter() returned null",
      );
    }
    return {
      hasWebGPU: true,
      adapter: null,
      features: [],
      hasTextureCompressionBc: false,
      hasCompute: false,
      maxTextureDimension2D: 0,
      maxTextureArrayLayers: 0,
      tier2ComputeCacheAvailable: false,
      selectedTier: NeutexTier.CoreTextureFallback,
    };
  }

  const features = [...adapter.features];
  const hasTextureCompressionBc = adapter.features.has("texture-compression-bc");
  const hasCompute = true;
  const tier2ComputeCacheAvailable =
    hasCompute && adapter.limits.maxStorageBufferBindingSize >= 64 * 1024;
  const selectedTier = selectTier(
    { hasWebGPU: true, hasTextureCompressionBc, hasCompute },
    options,
  );

  return {
    hasWebGPU: true,
    adapter: adapterInfoFromGpu(adapter),
    features,
    hasTextureCompressionBc,
    hasCompute,
    maxTextureDimension2D: adapter.limits.maxTextureDimension2D,
    maxTextureArrayLayers: adapter.limits.maxTextureArrayLayers,
    tier2ComputeCacheAvailable,
    selectedTier,
  };
}

export function pathForTier(tier: NeutexTier): NeutexPath {
  switch (tier) {
    case NeutexTier.HardwareBc1:
      return "bc1";
    case NeutexTier.Rg32UintSoft:
    case NeutexTier.ComputeCache:
      return "rg32uint";
    default:
      return "fallback";
  }
}

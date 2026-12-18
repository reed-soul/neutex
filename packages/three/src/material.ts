import type { NeutexTextureNeuralChannels, TsncBundle } from "@neutex/format";
import {
  decodeFunctionName,
  generateTslWgsl,
  networkGpuSpec,
  prepareNetwork,
  type GpuDecodePath,
} from "@neutex/webgpu";
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial, type Texture } from "three/webgpu";
import {
  float,
  max,
  pow,
  sampler,
  sqrt,
  uniformTexture,
  uv,
  vec3,
  wgslFn,
} from "three/tsl";
import { createBundleTextures, dummyBc1Texture, dummyRg32Texture } from "./textures";

export interface NeutexNodeMaterialOptions {
  readonly bundle: TsncBundle;
  readonly channels: NeutexTextureNeuralChannels;
  readonly path: GpuDecodePath;
  readonly mipLevel?: number;
  /** glTF core UV set index; not a NEUTEX_texture_neural schema field. */
  readonly texCoord?: number;
}

const CHANNEL_WGSL = `
fn neutexOutputChannel(packed: mat3x4<f32>, index: f32) -> f32 {
  let i = u32(round(index));
  return packed[i / 4u][i % 4u];
}
`;

interface TslChain {
  mul(value: number | TslChain): TslChain;
  sub(value: number | TslChain): TslChain;
  add(value: number | TslChain): TslChain;
  toVar(name?: string | null): TslChain;
}

type WgslFn = (params: Record<string, unknown>) => TslChain;
type ChannelFn = (params: { packed: TslChain; index: unknown }) => TslChain;
type ColorNode = MeshStandardNodeMaterial["colorNode"];

function asTsl(node: unknown): TslChain {
  return node as TslChain;
}

function asColorNode(node: unknown): ColorNode {
  return node as ColorNode;
}

function requiredTexture(list: readonly Texture[], index: number, fallback: Texture): Texture {
  return list[index] ?? fallback;
}

interface SamplerToggle {
  setSampler(value: boolean): SamplerToggle;
}

function textureBinding(texture: Texture, integer = false): unknown {
  const node = uniformTexture(texture) as unknown as SamplerToggle;
  node.setSampler(false);
  void integer;
  return node;
}

function srgbToLinearNode(color: TslChain): TslChain {
  return asTsl(pow(color as never, vec3(2.2, 2.2, 2.2)));
}

function extractChannel(takeChannel: ChannelFn, decoded: TslChain, index: number): TslChain {
  return takeChannel({ packed: decoded, index: float(index) });
}

function extractVec3(takeChannel: ChannelFn, decoded: TslChain, indices: readonly number[]): TslChain {
  return asTsl(
    vec3(
      extractChannel(takeChannel, decoded, indices[0] ?? 0) as never,
      extractChannel(takeChannel, decoded, indices[1] ?? 1) as never,
      extractChannel(takeChannel, decoded, indices[2] ?? 2) as never,
    ),
  );
}

export function createNeutexNodeMaterial(options: NeutexNodeMaterialOptions): MeshStandardNodeMaterial {
  const prepared = prepareNetwork(options.bundle.network);
  const spec = networkGpuSpec(options.bundle, options.path);
  const gpu = createBundleTextures(options.bundle, prepared, options.path);
  const dummy = options.path === "bc1" ? dummyBc1Texture() : dummyRg32Texture();
  const latent0 = requiredTexture(gpu.latents, 0, dummy);
  const latent1 = requiredTexture(gpu.latents, 1, dummy);
  const latent2 = requiredTexture(gpu.latents, 2, dummy);
  const latent3 = requiredTexture(gpu.latents, 3, dummy);
  const weight0 = gpu.weights[0];
  const weight1 = gpu.weights[1];
  const weight2 = gpu.weights[2];
  const bias0 = gpu.biases[0];
  const bias1 = gpu.biases[1];
  const bias2 = gpu.biases[2];
  if (
    weight0 === undefined ||
    weight1 === undefined ||
    weight2 === undefined ||
    bias0 === undefined ||
    bias1 === undefined ||
    bias2 === undefined
  ) {
    throw new Error("weight textures missing");
  }

  const tslSource = generateTslWgsl(spec);
  const infer = wgslFn(tslSource) as unknown as WgslFn;
  const takeChannel = wgslFn(CHANNEL_WGSL) as unknown as ChannelFn;
  const integerLatents = options.path === "rg32uint";
  const args: Record<string, unknown> = {
    uvCoord: uv(options.texCoord ?? 0),
    mipLevel: float(options.mipLevel ?? 0),
    latent0: textureBinding(latent0, integerLatents),
    latent1: textureBinding(latent1, integerLatents),
    latent2: textureBinding(latent2, integerLatents),
    latent3: textureBinding(latent3, integerLatents),
    weight0Tex: textureBinding(weight0, false),
    bias0Tex: textureBinding(bias0, false),
    weight1Tex: textureBinding(weight1, false),
    bias1Tex: textureBinding(bias1, false),
    weight2Tex: textureBinding(weight2, false),
    bias2Tex: textureBinding(bias2, false),
  };
  if (options.path === "bc1") {
    args.latentSampler = sampler(latent0);
  }

  const decoded = infer(args).toVar("neutexDecoded");
  const material = new MeshStandardNodeMaterial();
  material.name = "NeutexNodeMaterial";
  material.metalness = 0;
  material.roughness = 0.7;
  material.userData.neutexPath = options.path;
  material.userData.neutexDecodeName = decodeFunctionName();
  material.userData.neutexWgsl = tslSource;

  const { channels } = options;
  if (channels.baseColor !== undefined) {
    material.colorNode = asColorNode(srgbToLinearNode(extractVec3(takeChannel, decoded, channels.baseColor)));
  }
  if (channels.metallicRoughness !== undefined) {
    material.metalnessNode = asColorNode(
      extractChannel(takeChannel, decoded, channels.metallicRoughness[0] ?? 0),
    );
    material.roughnessNode = asColorNode(
      extractChannel(takeChannel, decoded, channels.metallicRoughness[1] ?? 1),
    );
  }
  if (channels.occlusion !== undefined) {
    material.aoNode = asColorNode(extractChannel(takeChannel, decoded, channels.occlusion[0] ?? 0));
  }
  if (channels.emissive !== undefined) {
    material.emissiveNode = asColorNode(srgbToLinearNode(extractVec3(takeChannel, decoded, channels.emissive)));
  }
  if (channels.normalXY !== undefined) {
    const nx = extractChannel(takeChannel, decoded, channels.normalXY[0] ?? 0).mul(2).sub(1);
    const ny = extractChannel(takeChannel, decoded, channels.normalXY[1] ?? 1).mul(2).sub(1);
    const nz = asTsl(sqrt(max(float(0), float(1).sub(nx.mul(nx).add(ny.mul(ny)) as never))));
    material.normalNode = asColorNode(vec3(nx as never, ny as never, nz as never));
  } else if (channels.normalXYZ !== undefined) {
    material.normalNode = asColorNode(extractVec3(takeChannel, decoded, channels.normalXYZ));
  }

  return material;
}

/** Unlit albedo preview so decode-path comparison is not hidden by PBR lighting. */
export function createNeutexAlbedoMaterial(options: NeutexNodeMaterialOptions): MeshBasicNodeMaterial {
  const channels = options.channels.baseColor !== undefined ? { baseColor: options.channels.baseColor } : { baseColor: [0, 1, 2] };
  const standard = createNeutexNodeMaterial({ ...options, channels });
  const material = new MeshBasicNodeMaterial();
  material.name = "NeutexAlbedoMaterial";
  material.colorNode = asColorNode(standard.colorNode);
  material.userData.neutexPath = standard.userData.neutexPath;
  material.userData.neutexDecodeName = standard.userData.neutexDecodeName;
  material.userData.neutexWgsl = standard.userData.neutexWgsl;
  return material;
}

/** Count `neutexInferOnce(` invocations that are not the function definition. */
export function countDecodeCalls(wgsl: string): number {
  const calls = wgsl.match(/\bneutexInferOnce\s*\(/g)?.length ?? 0;
  const defs = wgsl.match(/\bfn\s+neutexInferOnce\s*\(/g)?.length ?? 0;
  return Math.max(0, calls - defs);
}

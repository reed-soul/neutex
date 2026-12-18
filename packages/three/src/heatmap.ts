import type { TsncBundle } from "@neutex/format";
import { generateHeatmapWgsl, networkGpuSpec, prepareNetwork } from "@neutex/webgpu";
import { MeshBasicNodeMaterial, type Texture } from "three/webgpu";
import { float, sampler, uniformTexture, uv, wgslFn } from "three/tsl";
import { createNeutexAlbedoMaterial } from "./material";
import { createBundleTextures, dummyBc1Texture, dummyRg32Texture } from "./textures";

interface TslChain {
  mul(value: number | TslChain): TslChain;
}

type WgslFn = (params: Record<string, unknown>) => TslChain;

interface SamplerToggle {
  setSampler(value: boolean): SamplerToggle;
}

function textureBinding(texture: Texture, integer = false): unknown {
  const node = uniformTexture(texture) as unknown as SamplerToggle;
  node.setSampler(false);
  void integer;
  return node;
}

function requiredTexture(list: readonly Texture[], index: number, fallback: Texture): Texture {
  return list[index] ?? fallback;
}

export function createNeutexHeatmapMaterial(
  bundle: TsncBundle,
  mipLevel = 0,
  hasHardwareBc1 = true,
): MeshBasicNodeMaterial {
  if (!hasHardwareBc1) {
    return createNeutexAlbedoMaterial({
      bundle,
      channels: { baseColor: [0, 1, 2] },
      path: "rg32uint",
      mipLevel,
    });
  }

  const prepared = prepareNetwork(bundle.network);
  const spec = networkGpuSpec(bundle, "rg32uint");
  const hardware = createBundleTextures(bundle, prepared, "bc1");
  const software = createBundleTextures(bundle, prepared, "rg32uint");
  const dummyBc1 = dummyBc1Texture();
  const dummyRg32 = dummyRg32Texture();
  const weight0 = hardware.weights[0];
  const weight1 = hardware.weights[1];
  const weight2 = hardware.weights[2];
  const bias0 = hardware.biases[0];
  const bias1 = hardware.biases[1];
  const bias2 = hardware.biases[2];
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

  const heatmapFn = wgslFn(generateHeatmapWgsl(spec)) as unknown as WgslFn;
  const latent0 = requiredTexture(hardware.latents, 0, dummyBc1);
  const decoded = heatmapFn({
    uvCoord: uv(0),
    mipLevel: float(mipLevel),
    latent0: uniformTexture(latent0),
    latent1: uniformTexture(requiredTexture(hardware.latents, 1, dummyBc1)),
    latent2: uniformTexture(requiredTexture(hardware.latents, 2, dummyBc1)),
    latent3: uniformTexture(requiredTexture(hardware.latents, 3, dummyBc1)),
    latentSampler: sampler(latent0),
    soft0: textureBinding(requiredTexture(software.latents, 0, dummyRg32), true),
    soft1: textureBinding(requiredTexture(software.latents, 1, dummyRg32), true),
    soft2: textureBinding(requiredTexture(software.latents, 2, dummyRg32), true),
    soft3: textureBinding(requiredTexture(software.latents, 3, dummyRg32), true),
    weight0Tex: textureBinding(weight0, false),
    bias0Tex: textureBinding(bias0, false),
    weight1Tex: textureBinding(weight1, false),
    bias1Tex: textureBinding(bias1, false),
    weight2Tex: textureBinding(weight2, false),
    bias2Tex: textureBinding(bias2, false),
  });

  const material = new MeshBasicNodeMaterial();
  material.name = "NeutexHeatmapMaterial";
  material.userData.neutexPath = "heatmap";
  material.colorNode = decoded as unknown as MeshBasicNodeMaterial["colorNode"];
  return material;
}

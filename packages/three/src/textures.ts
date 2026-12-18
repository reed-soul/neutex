import type { TsncBundle, TsncLatent, TsncMip } from "@neutex/format";
import type { PreparedLayer, PreparedNetwork } from "@neutex/webgpu";
import {
  CompressedTexture,
  DataArrayTexture,
  DataTexture,
  FloatType,
  LinearFilter,
  LinearMipmapNearestFilter,
  NearestFilter,
  NoColorSpace,
  RedFormat,
  RepeatWrapping,
  RGBA_S3TC_DXT1_Format,
  RGIntegerFormat,
  UnsignedIntType,
  type Texture,
} from "three/webgpu";

function mipPixelSize(mip: TsncMip): { width: number; height: number; data: Uint8Array } {
  return {
    width: mip.blocksX * 4,
    height: mip.blocksY * 4,
    data: mip.data.slice(),
  };
}

export function createBc1ThreeTexture(latent: TsncLatent): CompressedTexture {
  const mipmaps = latent.mips.map(mipPixelSize);
  const texture = new CompressedTexture(
    mipmaps,
    latent.width,
    latent.height,
    RGBA_S3TC_DXT1_Format,
  );
  texture.minFilter = LinearMipmapNearestFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = NoColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.flipY = false;
  texture.needsUpdate = true;
  return texture;
}

export function createRg32ThreeTexture(latent: TsncLatent): DataArrayTexture {
  const mip0 = latent.mips[0];
  if (mip0 === undefined) {
    throw new Error("latent has no mips");
  }
  const width = mip0.blocksX;
  const height = mip0.blocksY;
  const layers = latent.mipCount;
  const data = new Uint32Array(width * height * layers * 2);
  for (const mip of latent.mips) {
    const layerOffset = mip.level * width * height * 2;
    const packed = mip.data.slice();
    const src = new Uint32Array(packed.buffer, packed.byteOffset, packed.byteLength / 4);
    for (let y = 0; y < mip.blocksY; y += 1) {
      for (let x = 0; x < mip.blocksX; x += 1) {
        const dst = layerOffset + (y * width + x) * 2;
        const srcIndex = (y * mip.blocksX + x) * 2;
        data[dst] = src[srcIndex] ?? 0;
        data[dst + 1] = src[srcIndex + 1] ?? 0;
      }
    }
  }
  const texture = new DataArrayTexture(data, width, height, layers);
  texture.format = RGIntegerFormat;
  texture.type = UnsignedIntType;
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = NoColorSpace;
  texture.flipY = false;
  texture.needsUpdate = true;
  return texture;
}

function r32Texture(width: number, height: number, pixels: Float32Array): DataTexture {
  const texture = new DataTexture(pixels, width, height, RedFormat, FloatType);
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = NoColorSpace;
  texture.flipY = false;
  texture.needsUpdate = true;
  return texture;
}

export function createWeightTextures(prepared: PreparedNetwork): {
  readonly weights: DataTexture[];
  readonly biases: DataTexture[];
} {
  const weights: DataTexture[] = [];
  const biases: DataTexture[] = [];
  for (const layer of prepared.layers) {
    const packed = new Float32Array(layer.outputCount * layer.inputCount);
    for (let c = 0; c < layer.inputCount; c += 1) {
      for (let r = 0; r < layer.outputCount; r += 1) {
        packed[c * layer.outputCount + r] = layer.weights[c * layer.stride + r] ?? 0;
      }
    }
    weights.push(r32Texture(layer.outputCount, layer.inputCount, packed));
    biases.push(r32Texture(layer.outputCount, 1, Float32Array.from(layer.biases.subarray(0, layer.outputCount))));
  }
  return { weights, biases };
}

export function dummyBc1Texture(): CompressedTexture {
  const data = new Uint8Array(8);
  const texture = new CompressedTexture([{ data, width: 4, height: 4 }], 4, 4, RGBA_S3TC_DXT1_Format);
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = NoColorSpace;
  texture.flipY = false;
  texture.needsUpdate = true;
  return texture;
}

export function dummyRg32Texture(): DataArrayTexture {
  const texture = new DataArrayTexture(new Uint32Array([0, 0]), 1, 1, 1);
  texture.format = RGIntegerFormat;
  texture.type = UnsignedIntType;
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = NoColorSpace;
  texture.flipY = false;
  texture.needsUpdate = true;
  return texture;
}

export interface NeutexThreeGpuTextures {
  readonly latents: Texture[];
  readonly weights: DataTexture[];
  readonly biases: DataTexture[];
}

export function createBundleTextures(
  bundle: TsncBundle,
  prepared: PreparedNetwork,
  path: "bc1" | "rg32uint",
): NeutexThreeGpuTextures {
  const latents: Texture[] = [];
  if (path === "bc1") {
    for (const latent of bundle.latents) {
      latents.push(createBc1ThreeTexture(latent));
    }
  } else {
    for (const latent of bundle.latents) {
      latents.push(createRg32ThreeTexture(latent));
    }
  }
  const { weights, biases } = createWeightTextures(prepared);
  return { latents, weights, biases };
}

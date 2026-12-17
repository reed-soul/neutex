import type { TsncBundle, TsncLatent, TsncMip } from "@neutex/format";
import type { PreparedLayer, PreparedNetwork } from "../cpu/mlp";
import { requiredAt } from "../require";
import { NeutexRuntimeError, NeutexRuntimeErrorCode } from "../errors";
import type { GpuDecodePath } from "./spec";

export interface GpuTextureSet {
  readonly latentsBc1: GPUTexture[];
  readonly latentsRg32: GPUTexture[];
  readonly dummyBc1: GPUTexture;
  readonly dummyRg32: GPUTexture;
  readonly weights: GPUTexture[];
  readonly biases: GPUTexture[];
  readonly sampler: GPUSampler;
}

function assertOk(device: GPUDevice, uncaptured: string[]): void {
  if (uncaptured.length > 0) {
    throw new NeutexRuntimeError(
      NeutexRuntimeErrorCode.GPU_ERROR,
      `uncapturederror: ${uncaptured.join(" | ")}`,
    );
  }
  void device;
}

function asGpuSource(data: Uint8Array | Float32Array | Uint32Array): GPUAllowSharedBufferSource {
  return data as GPUAllowSharedBufferSource;
}

function writeRg32Layer(device: GPUDevice, texture: GPUTexture, mip: TsncMip, layer: number): void {
  device.queue.writeTexture(
    { texture, origin: [0, 0, layer], mipLevel: 0 },
    asGpuSource(mip.data.slice()),
    {
      offset: 0,
      bytesPerRow: mip.rowPitch,
      rowsPerImage: mip.blocksY,
    },
    { width: mip.blocksX, height: mip.blocksY, depthOrArrayLayers: 1 },
  );
}

function writeBc1Mip(device: GPUDevice, texture: GPUTexture, mip: TsncMip): void {
  const packed = mip.data.slice();
  device.queue.writeTexture(
    { texture, mipLevel: mip.level },
    asGpuSource(packed),
    {
      offset: 0,
      bytesPerRow: mip.rowPitch,
      rowsPerImage: mip.blocksY,
    },
    { width: mip.blocksX * 4, height: mip.blocksY * 4, depthOrArrayLayers: 1 },
  );
}

function r32FloatTexture(device: GPUDevice, width: number, height: number, data: Float32Array): GPUTexture {
  const texture = device.createTexture({
    size: [width, height],
    format: "r32float",
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  device.queue.writeTexture(
    { texture },
    asGpuSource(data),
    { bytesPerRow: width * 4, rowsPerImage: height },
    { width, height },
  );
  return texture;
}

function weightTexture(device: GPUDevice, layer: PreparedLayer): GPUTexture {
  const data = new Float32Array(layer.outputCount * layer.inputCount);
  for (let c = 0; c < layer.inputCount; c += 1) {
    for (let r = 0; r < layer.outputCount; r += 1) {
      data[c * layer.outputCount + r] = layer.weights[c * layer.stride + r] ?? 0;
    }
  }
  return r32FloatTexture(device, layer.outputCount, layer.inputCount, data);
}

function biasTexture(device: GPUDevice, layer: PreparedLayer): GPUTexture {
  return r32FloatTexture(device, layer.outputCount, 1, Float32Array.from(layer.biases.subarray(0, layer.outputCount)));
}

function dummyBc1(device: GPUDevice): GPUTexture {
  const texture = device.createTexture({
    size: [4, 4],
    format: "bc1-rgba-unorm",
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  device.queue.writeTexture(
    { texture },
    new Uint8Array(8),
    { bytesPerRow: 8, rowsPerImage: 1 },
    { width: 4, height: 4 },
  );
  return texture;
}

function dummyRg32(device: GPUDevice): GPUTexture {
  const texture = device.createTexture({
    size: { width: 1, height: 1, depthOrArrayLayers: 1 },
    format: "rg32uint",
    dimension: "2d",
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  device.queue.writeTexture(
    { texture },
    new Uint32Array([0, 0]),
    { bytesPerRow: 8, rowsPerImage: 1 },
    { width: 1, height: 1, depthOrArrayLayers: 1 },
  );
  return texture;
}

export function createBc1LatentTexture(device: GPUDevice, latent: TsncLatent): GPUTexture {
  const texture = device.createTexture({
    size: [latent.width, latent.height],
    format: "bc1-rgba-unorm",
    mipLevelCount: latent.mipCount,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  for (const mip of latent.mips) {
    writeBc1Mip(device, texture, mip);
  }
  return texture;
}

export function createRg32LatentTexture(device: GPUDevice, latent: TsncLatent): GPUTexture {
  const mip0 = requiredAt(latent.mips, 0, "latent.mips");
  const texture = device.createTexture({
    size: { width: mip0.blocksX, height: mip0.blocksY, depthOrArrayLayers: latent.mipCount },
    format: "rg32uint",
    dimension: "2d",
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  for (const mip of latent.mips) {
    writeRg32Layer(device, texture, mip, mip.level);
  }
  return texture;
}

export function uploadBundleResources(
  device: GPUDevice,
  bundle: TsncBundle,
  prepared: PreparedNetwork,
  path: GpuDecodePath,
  uncaptured: string[],
): GpuTextureSet {
  const latentsBc1: GPUTexture[] = [];
  const latentsRg32: GPUTexture[] = [];
  const dummyBc1Tex = path === "bc1" ? dummyBc1(device) : dummyRg32(device);
  const dummyRg32Tex = path === "rg32uint" ? dummyRg32(device) : dummyBc1Tex;

  if (path === "bc1") {
    for (const latent of bundle.latents) {
      latentsBc1.push(createBc1LatentTexture(device, latent));
    }
  } else {
    for (const latent of bundle.latents) {
      latentsRg32.push(createRg32LatentTexture(device, latent));
    }
  }

  const weights = prepared.layers.map((layer) => weightTexture(device, layer));
  const biases = prepared.layers.map((layer) => biasTexture(device, layer));
  const sampler = device.createSampler({
    magFilter: "nearest",
    minFilter: "nearest",
    mipmapFilter: "nearest",
    addressModeU: "clamp-to-edge",
    addressModeV: "clamp-to-edge",
  });

  assertOk(device, uncaptured);
  return {
    latentsBc1,
    latentsRg32,
    dummyBc1: dummyBc1Tex,
    dummyRg32: dummyRg32Tex,
    weights,
    biases,
    sampler,
  };
}

export function destroyTextureSet(set: GpuTextureSet): void {
  const seen = new Set<GPUTexture>();
  for (const texture of [
    ...set.latentsBc1,
    ...set.latentsRg32,
    set.dummyBc1,
    set.dummyRg32,
    ...set.weights,
    ...set.biases,
  ]) {
    if (seen.has(texture)) {
      continue;
    }
    seen.add(texture);
    texture.destroy();
  }
}

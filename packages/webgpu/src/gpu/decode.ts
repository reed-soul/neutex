import type { TsncBundle } from "@neutex/format";
import { NeutexRuntimeError, NeutexRuntimeErrorCode } from "../errors";
import { requiredAt } from "../require";
import { generateComputeWgsl } from "./wgsl";
import { destroyTextureSet, uploadBundleResources, type GpuTextureSet } from "./resources";
import { networkGpuSpec, type GpuDecodePath } from "./spec";
import { findForbiddenWgslIdentifiers } from "../reserved-words";

export interface GpuCompileInfo {
  readonly messages: readonly { readonly type: string; readonly message: string; readonly lineNum: number }[];
  readonly hasError: boolean;
}

export interface GpuDecodeResult {
  readonly path: GpuDecodePath;
  readonly values: Float32Array;
  readonly gridWidth: number;
  readonly gridHeight: number;
  readonly mipLevel: number;
  readonly outputCount: number;
  readonly compile: GpuCompileInfo;
  readonly uncapturedErrors: readonly string[];
  readonly adapter: {
    readonly vendor: string;
    readonly architecture: string;
    readonly isSoftwareAdapter: boolean;
    readonly features: readonly string[];
  };
  readonly wgsl: string;
}

export interface GpuGridJob {
  readonly path: GpuDecodePath;
  readonly mipLevel: number;
  readonly gridWidth: number;
  readonly gridHeight: number;
}

async function compileModule(device: GPUDevice, code: string): Promise<{ module: GPUShaderModule; compile: GpuCompileInfo }> {
  const forbidden = findForbiddenWgslIdentifiers(code);
  if (forbidden.length > 0) {
    throw new NeutexRuntimeError(
      NeutexRuntimeErrorCode.SHADER_COMPILE_ERROR,
      `generated WGSL contains reserved identifiers: ${forbidden.join(", ")}`,
    );
  }
  const module = device.createShaderModule({ code });
  const info = await module.getCompilationInfo();
  const messages = info.messages.map((message) => ({
    type: message.type,
    message: message.message,
    lineNum: message.lineNum,
  }));
  const hasError = messages.some((message) => message.type === "error");
  if (hasError) {
    throw new NeutexRuntimeError(
      NeutexRuntimeErrorCode.SHADER_COMPILE_ERROR,
      messages
        .filter((message) => message.type === "error")
        .map((message) => `line ${message.lineNum}: ${message.message}`)
        .join("; "),
    );
  }
  return { module, compile: { messages, hasError } };
}

function viewOf(texture: GPUTexture, array = false): GPUTextureView {
  if (array) {
    return texture.createView({ dimension: "2d-array" });
  }
  return texture.createView();
}

function align256(bytes: number): number {
  return Math.ceil(bytes / 256) * 256;
}

function float16ToFloat32(bits: number): number {
  const sign = (bits & 0x8000) !== 0 ? -1 : 1;
  const exponent = (bits >> 10) & 0x1f;
  const fraction = bits & 0x3ff;
  if (exponent === 0) {
    return sign * 2 ** -14 * (fraction / 1024);
  }
  if (exponent === 31) {
    return fraction === 0 ? sign * Number.POSITIVE_INFINITY : Number.NaN;
  }
  return sign * 2 ** (exponent - 15) * (1 + fraction / 1024);
}

function writeJobUniform(device: GPUDevice, job: GpuGridJob): GPUBuffer {
  const jobBuffer = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const jobData = new ArrayBuffer(16);
  const jobView = new DataView(jobData);
  jobView.setUint32(0, job.gridWidth, true);
  jobView.setUint32(4, job.gridHeight, true);
  jobView.setFloat32(8, job.mipLevel, true);
  jobView.setFloat32(12, 0, true);
  device.queue.writeBuffer(jobBuffer, 0, jobData);
  return jobBuffer;
}

function latentBindEntries(resources: GpuTextureSet, path: GpuDecodePath): GPUBindGroupEntry[] {
  const latent0 =
    path === "bc1"
      ? (resources.latentsBc1[0] ?? resources.dummyBc1)
      : (resources.latentsRg32[0] ?? resources.dummyRg32);
  const latent1 =
    path === "bc1"
      ? (resources.latentsBc1[1] ?? resources.dummyBc1)
      : (resources.latentsRg32[1] ?? resources.dummyRg32);
  const latent2 =
    path === "bc1"
      ? (resources.latentsBc1[2] ?? resources.dummyBc1)
      : (resources.latentsRg32[2] ?? resources.dummyRg32);
  const latent3 =
    path === "bc1"
      ? (resources.latentsBc1[3] ?? resources.dummyBc1)
      : (resources.latentsRg32[3] ?? resources.dummyRg32);
  const entries: GPUBindGroupEntry[] = [
    { binding: 0, resource: viewOf(latent0, path === "rg32uint") },
    { binding: 1, resource: viewOf(latent1, path === "rg32uint") },
    { binding: 2, resource: viewOf(latent2, path === "rg32uint") },
    { binding: 3, resource: viewOf(latent3, path === "rg32uint") },
  ];
  if (path === "bc1") {
    entries.push({ binding: 4, resource: resources.sampler });
  }
  entries.push(
    { binding: 5, resource: viewOf(requiredAt(resources.weights, 0, "weights")) },
    { binding: 6, resource: viewOf(requiredAt(resources.biases, 0, "biases")) },
    { binding: 7, resource: viewOf(requiredAt(resources.weights, 1, "weights")) },
    { binding: 8, resource: viewOf(requiredAt(resources.biases, 1, "biases")) },
    { binding: 9, resource: viewOf(requiredAt(resources.weights, 2, "weights")) },
    { binding: 10, resource: viewOf(requiredAt(resources.biases, 2, "biases")) },
  );
  return entries;
}

async function readRgba16Attachment(
  device: GPUDevice,
  texture: GPUTexture,
  width: number,
  height: number,
): Promise<Float32Array> {
  const bytesPerPixel = 8;
  const bytesPerRow = align256(width * bytesPerPixel);
  const readBuffer = device.createBuffer({
    size: bytesPerRow * height,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  });
  const encoder = device.createCommandEncoder();
  encoder.copyTextureToBuffer({ texture }, { buffer: readBuffer, bytesPerRow, rowsPerImage: height }, { width, height });
  device.queue.submit([encoder.finish()]);
  await device.queue.onSubmittedWorkDone();
  await readBuffer.mapAsync(GPUMapMode.READ);
  const raw = new Uint16Array(readBuffer.getMappedRange().slice(0));
  readBuffer.unmap();
  readBuffer.destroy();
  const out = new Float32Array(width * height * 4);
  const u16PerRow = bytesPerRow / 2;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const src = y * u16PerRow + x * 4;
      const dst = (y * width + x) * 4;
      out[dst] = float16ToFloat32(raw[src] ?? 0);
      out[dst + 1] = float16ToFloat32(raw[src + 1] ?? 0);
      out[dst + 2] = float16ToFloat32(raw[src + 2] ?? 0);
      out[dst + 3] = float16ToFloat32(raw[src + 3] ?? 0);
    }
  }
  return out;
}

async function decodeBc1GridFragment(
  device: GPUDevice,
  module: GPUShaderModule,
  resources: GpuTextureSet,
  job: GpuGridJob,
  outputCount: number,
): Promise<Float32Array> {
  const jobBuffer = writeJobUniform(device, job);
  const targets = [0, 1, 2].map(() =>
    device.createTexture({
      size: [job.gridWidth, job.gridHeight],
      format: "rgba16float",
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    }),
  );
  const pipeline = device.createRenderPipeline({
    layout: "auto",
    vertex: { module, entryPoint: "neutexDecodeGridVs" },
    fragment: {
      module,
      entryPoint: "neutexDecodeGridFs",
      targets: [{ format: "rgba16float" }, { format: "rgba16float" }, { format: "rgba16float" }],
    },
    primitive: { topology: "triangle-list" },
  });
  const entries = [
    ...latentBindEntries(resources, "bc1"),
    { binding: 12, resource: { buffer: jobBuffer } },
  ];
  const bindGroup = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries,
  });
  const encoder = device.createCommandEncoder();
  const pass = encoder.beginRenderPass({
    colorAttachments: targets.map((texture) => ({
      view: texture.createView(),
      loadOp: "clear" as const,
      storeOp: "store" as const,
      clearValue: { r: 0, g: 0, b: 0, a: 0 },
    })),
  });
  pass.setPipeline(pipeline);
  pass.setBindGroup(0, bindGroup);
  pass.draw(3);
  pass.end();
  device.queue.submit([encoder.finish()]);
  await device.queue.onSubmittedWorkDone();

  const planes: Float32Array[] = [];
  for (const texture of targets) {
    planes.push(await readRgba16Attachment(device, texture, job.gridWidth, job.gridHeight));
    texture.destroy();
  }
  jobBuffer.destroy();
  const values = new Float32Array(job.gridWidth * job.gridHeight * outputCount);
  const plane0 = requiredAt(planes, 0, "bc1.mrt");
  const plane1 = requiredAt(planes, 1, "bc1.mrt");
  const plane2 = requiredAt(planes, 2, "bc1.mrt");
  for (let pixel = 0; pixel < job.gridWidth * job.gridHeight; pixel += 1) {
    const packed = [
      plane0[pixel * 4],
      plane0[pixel * 4 + 1],
      plane0[pixel * 4 + 2],
      plane0[pixel * 4 + 3],
      plane1[pixel * 4],
      plane1[pixel * 4 + 1],
      plane1[pixel * 4 + 2],
      plane1[pixel * 4 + 3],
      plane2[pixel * 4],
      plane2[pixel * 4 + 1],
      plane2[pixel * 4 + 2],
      plane2[pixel * 4 + 3],
    ];
    for (let channel = 0; channel < outputCount; channel += 1) {
      values[pixel * outputCount + channel] = packed[channel] ?? 0;
    }
  }
  return values;
}

async function decodeRg32GridCompute(
  device: GPUDevice,
  module: GPUShaderModule,
  resources: GpuTextureSet,
  job: GpuGridJob,
  outputCount: number,
): Promise<Float32Array> {
  const outFloats = job.gridWidth * job.gridHeight * outputCount;
  const outBuffer = device.createBuffer({
    size: Math.max(4, outFloats * 4),
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
  });
  const readBuffer = device.createBuffer({
    size: Math.max(4, outFloats * 4),
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  });
  const jobBuffer = writeJobUniform(device, job);
  const pipeline = device.createComputePipeline({
    layout: "auto",
    compute: { module, entryPoint: "neutexDecodeGrid" },
  });
  const entries = [
    ...latentBindEntries(resources, "rg32uint"),
    { binding: 11, resource: { buffer: outBuffer } },
    { binding: 12, resource: { buffer: jobBuffer } },
  ];
  const bindGroup = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries,
  });
  const encoder = device.createCommandEncoder();
  const pass = encoder.beginComputePass();
  pass.setPipeline(pipeline);
  pass.setBindGroup(0, bindGroup);
  pass.dispatchWorkgroups(Math.ceil(job.gridWidth / 8), Math.ceil(job.gridHeight / 8));
  pass.end();
  encoder.copyBufferToBuffer(outBuffer, 0, readBuffer, 0, outFloats * 4);
  device.queue.submit([encoder.finish()]);
  await device.queue.onSubmittedWorkDone();
  await readBuffer.mapAsync(GPUMapMode.READ);
  const values = new Float32Array(readBuffer.getMappedRange().slice(0));
  readBuffer.unmap();
  outBuffer.destroy();
  readBuffer.destroy();
  jobBuffer.destroy();
  return values;
}

export async function decodeGpuGrid(
  device: GPUDevice,
  bundle: TsncBundle,
  job: GpuGridJob,
  adapterMeta: GpuDecodeResult["adapter"],
): Promise<GpuDecodeResult> {
  const spec = networkGpuSpec(bundle, job.path);
  const wgsl = generateComputeWgsl(spec);
  const uncaptured: string[] = [];
  const onError = (event: GPUUncapturedErrorEvent): void => {
    uncaptured.push(String(event.error.message));
  };
  device.addEventListener("uncapturederror", onError);

  let resources: GpuTextureSet | undefined;
  try {
    const { module, compile } = await compileModule(device, wgsl);
    resources = uploadBundleResources(device, bundle, spec.prepared, job.path, uncaptured);

    const outputCount = spec.outputCount;
    const values =
      job.path === "bc1"
        ? await decodeBc1GridFragment(device, module, resources, job, outputCount)
        : await decodeRg32GridCompute(device, module, resources, job, outputCount);

    if (uncaptured.length > 0) {
      throw new NeutexRuntimeError(
        NeutexRuntimeErrorCode.GPU_ERROR,
        `uncapturederror: ${uncaptured.join(" | ")}`,
      );
    }

    return {
      path: job.path,
      values,
      gridWidth: job.gridWidth,
      gridHeight: job.gridHeight,
      mipLevel: job.mipLevel,
      outputCount,
      compile,
      uncapturedErrors: uncaptured,
      adapter: adapterMeta,
      wgsl,
    };
  } finally {
    device.removeEventListener("uncapturederror", onError);
    if (resources !== undefined) {
      destroyTextureSet(resources);
    }
  }
}

export async function requestWebgpuDevice(gpu: GPU): Promise<{
  adapter: GPUAdapter;
  device: GPUDevice;
  meta: GpuDecodeResult["adapter"];
}> {
  const adapter = await gpu.requestAdapter();
  if (adapter === null) {
    throw new NeutexRuntimeError(
      NeutexRuntimeErrorCode.NO_ADAPTER,
      "requestAdapter() returned null; WebGPU tests must not skip",
    );
  }
  const requiredFeatures: GPUFeatureName[] = [];
  if (adapter.features.has("texture-compression-bc")) {
    requiredFeatures.push("texture-compression-bc");
  }
  if (adapter.features.has("texture-compression-unaligned" as GPUFeatureName)) {
    requiredFeatures.push("texture-compression-unaligned" as GPUFeatureName);
  }
  const device = await adapter.requestDevice({
    requiredFeatures,
    requiredLimits: {
      maxStorageBufferBindingSize: Math.min(adapter.limits.maxStorageBufferBindingSize, 256 * 1024 * 1024),
    },
  });
  const info = adapter.info;
  const architecture = info?.architecture ?? "";
  const vendor = info?.vendor ?? "";
  return {
    adapter,
    device,
    meta: {
      vendor,
      architecture,
      isSoftwareAdapter:
        architecture.toLowerCase().includes("swiftshader") || vendor.toLowerCase().includes("swiftshader"),
      features: [...adapter.features],
    },
  };
}

import { parseTsnc } from "@neutex/format";
import {
  compareChannels,
  decodeCpuGrid,
  decodeGpuGrid,
  findForbiddenWgslIdentifiers,
  generateComputeWgsl,
  generateTslWgsl,
  networkGpuSpec,
  requestWebgpuDevice,
} from "../../src/index";
import { buildThreeLayerBundle } from "../helpers/build";

type Path = "bc1" | "rg32uint";

export interface HarnessJob {
  readonly sample: string;
  readonly path: Path;
  readonly mipLevel: number;
  readonly gridWidth: number;
  readonly gridHeight: number;
  readonly compileTsl?: boolean;
}

async function loadBundle(sample: string) {
  if (sample.startsWith("synthetic:")) {
    const kind = sample.slice("synthetic:".length);
    if (kind === "npot") {
      return buildThreeLayerBundle({
        latents: [
          { width: 6, height: 10, mipCount: 4, rgb: [180, 20, 40] },
          { width: 6, height: 10, mipCount: 4, rgb: [20, 180, 40] },
        ],
      });
    }
    return buildThreeLayerBundle({
      latents: [
        { width: 8, height: 8, mipCount: 4, rgb: [200, 30, 80] },
        { width: 8, height: 8, mipCount: 4, rgb: [30, 200, 80] },
        { width: 8, height: 8, mipCount: 4, rgb: [30, 80, 200] },
        { width: 8, height: 8, mipCount: 4, rgb: [200, 200, 30] },
      ],
    });
  }
  const response = await fetch(`/samples/${sample}`);
  if (!response.ok) {
    throw new Error(`fetch ${sample} ${response.status}`);
  }
  return parseTsnc(new Uint8Array(await response.arrayBuffer()));
}

async function compileStandalone(device: GPUDevice, code: string) {
  const module = device.createShaderModule({ code });
  const info = await module.getCompilationInfo();
  const messages = info.messages.map((message) => ({
    type: message.type,
    message: message.message,
    lineNum: message.lineNum,
  }));
  return {
    messages,
    hasError: messages.some((message) => message.type === "error"),
  };
}

async function runJob(job: HarnessJob) {
  const gpu = navigator.gpu;
  if (gpu === undefined) {
    throw new Error("NO_WEBGPU");
  }
  const { device, meta, adapter } = await requestWebgpuDevice(gpu);
  const bundle = await loadBundle(job.sample);
  const spec = networkGpuSpec(bundle, job.path);
  const tsl = generateTslWgsl(spec);
  const compute = generateComputeWgsl(spec);
  const reserved = [
    ...findForbiddenWgslIdentifiers(tsl),
    ...findForbiddenWgslIdentifiers(compute),
  ];
  const gpuResult = await decodeGpuGrid(device, bundle, job, meta);
  const cpu = decodeCpuGrid(bundle, {
    mipLevel: job.mipLevel,
    gridWidth: job.gridWidth,
    gridHeight: job.gridHeight,
    filter: "bilinear",
  });
  const compare = compareChannels(gpuResult.values, cpu, gpuResult.outputCount);
  let tslCompile = { messages: [] as { type: string; message: string; lineNum: number }[], hasError: false };
  if (job.compileTsl === true) {
    tslCompile = await compileStandalone(
      device,
      `${tsl}
@fragment fn neutexUnusedFragment() -> @location(0) vec4f {
  return vec4f(0.0);
}
`,
    );
  }
  const info = adapter.info as GPUAdapterInfo & { isFallbackAdapter?: boolean };
  return {
    adapter: {
      vendor: meta.vendor,
      architecture: meta.architecture,
      isSoftwareAdapter: meta.isSoftwareAdapter,
      features: meta.features,
      hasBc: adapter.features.has("texture-compression-bc"),
      isFallbackAdapter: info.isFallbackAdapter ?? false,
    },
    compile: gpuResult.compile,
    tslCompile,
    uncapturedErrors: gpuResult.uncapturedErrors,
    reserved,
    compare,
    outputCount: gpuResult.outputCount,
    values: Array.from(gpuResult.values),
    latentMips: bundle.latents.map((latent) => ({
      width: latent.width,
      height: latent.height,
      mipCount: latent.mipCount,
    })),
    wgslHasDecodeGrid: gpuResult.wgsl.includes("fn neutexDecodeGrid"),
    tslHasInferOnce: tsl.includes("fn neutexInferOnce"),
    tsl,
    computeWgsl: compute,
  };
}

declare global {
  interface Window {
    runNeutexJob: typeof runJob;
    __NEUTEX_HARNESS_READY__?: boolean;
  }
}

window.runNeutexJob = runJob;
window.__NEUTEX_HARNESS_READY__ = true;

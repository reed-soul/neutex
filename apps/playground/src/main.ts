import { parseTsnc, type TsncBundle } from "@neutex/format";
import { createNeutexAlbedoMaterial, createNeutexHeatmapMaterial, registerNeutexGltfPlugin } from "@neutex/three";
import { detectCapabilities, pathForTier, type GpuDecodePath } from "@neutex/webgpu";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshStandardMaterial, type Mesh, type WebGPURenderer } from "three/webgpu";
import { createView, type GeometryName, type ViewHandle } from "./scene";

const DEFAULT_CHANNELS = {
  baseColor: [0, 1, 2],
  metallicRoughness: [3, 4],
  normalXY: [6, 7],
} as const;

const DECODE_TITLES = {
  bc1: "BC1 hardware",
  soft: "rg32uint software",
  heat: "Difference heatmap",
} as const;

const FALLBACK_TITLE = "Tier 3 fallback (core texture)";

const statusEl = document.querySelector("#status");
const sampleEl = document.querySelector("#sample");
const geometryEl = document.querySelector("#geometry");
const pathEl = document.querySelector("#path");
const canvasBc1 = document.querySelector("#view-bc1");
const canvasSoft = document.querySelector("#view-soft");
const canvasHeat = document.querySelector("#view-heat");
const labelBc1 = document.querySelector("#label-bc1");
const labelSoft = document.querySelector("#label-soft");
const labelHeat = document.querySelector("#label-heat");

interface ShaderDump {
  readonly fragmentShader?: string;
  readonly vertexShader?: string;
}

interface RendererDebug {
  checkShaderErrors: boolean;
  getShaderAsync(scene: unknown, camera: unknown, object: unknown): Promise<ShaderDump>;
}

function isSelect(el: Element | null): el is HTMLSelectElement {
  return el instanceof HTMLSelectElement;
}

function isCanvas(el: Element | null): el is HTMLCanvasElement {
  return el instanceof HTMLCanvasElement;
}

function setStatus(message: string): void {
  if (statusEl) {
    statusEl.textContent = message;
  }
}

function setColumnTitles(kind: "decode" | "fallback"): void {
  if (!(labelBc1 instanceof HTMLElement) || !(labelSoft instanceof HTMLElement) || !(labelHeat instanceof HTMLElement)) {
    return;
  }
  if (kind === "fallback") {
    labelBc1.textContent = FALLBACK_TITLE;
    labelSoft.textContent = FALLBACK_TITLE;
    labelHeat.textContent = FALLBACK_TITLE;
    return;
  }
  labelBc1.textContent = DECODE_TITLES.bc1;
  labelSoft.textContent = DECODE_TITLES.soft;
  labelHeat.textContent = DECODE_TITLES.heat;
}

async function loadSample(name: string): Promise<TsncBundle> {
  const response = await fetch(`/samples/${name}`);
  if (!response.ok) {
    throw new Error(`failed to load ${name}: ${response.status}`);
  }
  return parseTsnc(new Uint8Array(await response.arrayBuffer()));
}

function selectedPath(force: string, auto: GpuDecodePath | "fallback"): GpuDecodePath | "fallback" {
  if (force === "bc1" || force === "rg32uint" || force === "fallback") {
    return force;
  }
  return auto;
}

async function shaderOf(view: ViewHandle): Promise<{ compiled: string; generated: string; error: string }> {
  const generated = !Array.isArray(view.mesh.material) ? String(view.mesh.material.userData.neutexWgsl ?? "") : "";
  try {
    const debug = (view.renderer as WebGPURenderer & { debug: RendererDebug }).debug;
    const dump = await debug.getShaderAsync(view.scene, view.camera, view.mesh);
    return { compiled: dump.fragmentShader ?? dump.vertexShader ?? "", generated, error: "" };
  } catch (error) {
    return { compiled: "", generated, error: String(error) };
  }
}

async function loadGltfFixture(b64: string): Promise<{ ok: boolean; materialName: string; path: string }> {
  const binary = Uint8Array.from(atob(b64), (char) => char.charCodeAt(0));
  const uri = URL.createObjectURL(new Blob([binary], { type: "application/octet-stream" }));
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const posBytes = new Uint8Array(positions.buffer);
  let posB64 = "";
  for (const byte of posBytes) {
    posB64 += String.fromCharCode(byte);
  }
  posB64 = btoa(posB64);
  const gltf = {
    asset: { version: "2.0" },
    extensionsUsed: ["NEUTEX_texture_neural"],
    extensions: {
      NEUTEX_texture_neural: {
        bundles: [{ uri, mimeType: "application/octet-stream" }],
      },
    },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    materials: [
      {
        name: "neutex-gltf-fixture",
        pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1] },
        extensions: {
          NEUTEX_texture_neural: { bundle: 0, channels: { baseColor: [0, 1, 2] } },
        },
      },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: 3,
        type: "VEC3",
        max: [1, 1, 0],
        min: [0, 0, 0],
      },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }],
    buffers: [{ uri: `data:application/octet-stream;base64,${posB64}`, byteLength: 36 }],
  };
  const loader = new GLTFLoader();
  registerNeutexGltfPlugin(loader, { forcePath: "rg32uint" });
  const parsed = await loader.parseAsync(JSON.stringify(gltf), "");
  const mesh = parsed.scene.getObjectByProperty("type", "Mesh") as Mesh | undefined;
  const userData = mesh !== undefined && !Array.isArray(mesh.material) ? mesh.material.userData : {};
  return {
    ok: true,
    materialName: "neutex-gltf-fixture",
    path: String(userData.neutexPath ?? ""),
  };
}

async function main(): Promise<void> {
  if (!isSelect(sampleEl) || !isSelect(geometryEl) || !isSelect(pathEl)) {
    throw new Error("controls missing");
  }
  if (!isCanvas(canvasBc1) || !isCanvas(canvasSoft) || !isCanvas(canvasHeat)) {
    throw new Error("canvases missing");
  }

  const lost: string[] = [];
  const pageErrors: string[] = [];
  window.addEventListener("error", (event) => {
    pageErrors.push(String(event.message));
    setStatus(`pageerror: ${event.message}`);
  });

  let viewBc1: ViewHandle | undefined;
  let viewSoft: ViewHandle | undefined;
  let viewHeat: ViewHandle | undefined;
  try {
    viewBc1 = await createView(canvasBc1);
    viewSoft = await createView(canvasSoft);
    viewHeat = await createView(canvasHeat);
  } catch (error) {
    setStatus(`WebGPU renderer failed: ${String(error)}`);
    return;
  }

  const bindLost = (view: ViewHandle, label: string): void => {
    const gpu = view.renderer.backend as { device?: GPUDevice } | undefined;
    const device = gpu?.device;
    if (device === undefined) {
      return;
    }
    void device.lost.then((info) => {
      lost.push(`${label}: ${info.reason} ${info.message}`);
      setStatus(`device.lost ${label}: ${info.message}`);
    });
  };
  bindLost(viewBc1, "bc1");
  bindLost(viewSoft, "soft");
  bindLost(viewHeat, "heat");

  const caps = await detectCapabilities();
  const autoPath = pathForTier(caps.selectedTier);
  const adapter = caps.adapter;
  const adapterLine = adapter
    ? `${adapter.vendor}/${adapter.architecture} software=${String(adapter.isSoftwareAdapter)} bc=${String(caps.hasTextureCompressionBc)}`
    : "no adapter";

  const apply = async (): Promise<void> => {
    const sample = sampleEl.value;
    const geometry = geometryEl.value as GeometryName;
    const force = pathEl.value;
    const path = selectedPath(force, autoPath);
    setStatus(`loading ${sample}…`);
    const bundle = await loadSample(sample);
    viewBc1.setGeometry(geometry);
    viewSoft.setGeometry(geometry);
    viewHeat.setGeometry(geometry);

    if (path === "fallback" || !caps.hasWebGPU) {
      const fallback = new MeshStandardMaterial({ color: 0x886644 });
      viewBc1.mesh.material = fallback;
      viewSoft.mesh.material = fallback;
      viewHeat.mesh.material = fallback;
      setColumnTitles("fallback");
      setStatus(`Tier 3 fallback (${adapterLine})`);
      return;
    }

    setColumnTitles("decode");

    if (caps.hasTextureCompressionBc) {
      viewBc1.mesh.material = createNeutexAlbedoMaterial({
        bundle,
        channels: DEFAULT_CHANNELS,
        path: "bc1",
      });
    } else {
      viewBc1.mesh.material = new MeshStandardMaterial({ color: 0x444444 });
    }
    viewSoft.mesh.material = createNeutexAlbedoMaterial({
      bundle,
      channels: DEFAULT_CHANNELS,
      path: "rg32uint",
    });
    viewHeat.mesh.material = createNeutexHeatmapMaterial(bundle, 0, caps.hasTextureCompressionBc);
    const errors =
      pageErrors.length === 0 && lost.length === 0
        ? "no pageerror/device.lost"
        : `errors page=${pageErrors.join(";")} lost=${lost.join(";")}`;
    setStatus(`${sample} layers=${bundle.network.layerCount} out=${bundle.outputChannelCount} adapter=${adapterLine} ${errors}`);
  };

  sampleEl.addEventListener("change", () => {
    void apply();
  });
  geometryEl.addEventListener("change", () => {
    void apply();
  });
  pathEl.addEventListener("change", () => {
    void apply();
  });

  window.__NEUTEX_PLAYGROUND__ = {
    status: () => statusEl?.textContent ?? "",
    lost: () => [...lost],
    pageErrors: () => [...pageErrors],
    compiledWgsl: async () => ({
      bc1: await shaderOf(viewBc1),
      soft: await shaderOf(viewSoft),
    }),
    loadGltfFixture,
  };

  await apply();

  const loop = (): void => {
    viewBc1.render();
    viewSoft.render();
    viewHeat.render();
    requestAnimationFrame(loop);
  };
  loop();
}

declare global {
  interface Window {
    __NEUTEX_PLAYGROUND__?: {
      status: () => string;
      lost: () => string[];
      pageErrors: () => string[];
      compiledWgsl: () => Promise<{
        bc1: { compiled: string; generated: string; error: string };
        soft: { compiled: string; generated: string; error: string };
      }>;
      loadGltfFixture: (b64: string) => Promise<{ ok: boolean; materialName: string; path: string }>;
    };
  }
}

void main().catch((error: unknown) => {
  setStatus(String(error));
});

import {
  NEUTEX_TEXTURE_NEURAL_EXTENSION,
  parseTsnc,
  type NeutexTextureNeuralChannels,
  type NeutexTextureNeuralMaterial,
} from "@neutex/format";
import { detectCapabilities, pathForTier, type GpuDecodePath, type NeutexPath } from "@neutex/webgpu";
import { MeshStandardNodeMaterial, MeshStandardMaterial } from "three/webgpu";
import { createNeutexNodeMaterial } from "./material";

interface GltfParserLike {
  readonly json: {
    readonly extensions?: Record<string, unknown>;
    readonly materials?: readonly Record<string, unknown>[];
    readonly buffers?: readonly { readonly uri?: string }[];
    readonly bufferViews?: readonly { readonly buffer: number; readonly byteOffset?: number; readonly byteLength: number }[];
  };
  getDependency(type: string, index: number): Promise<unknown>;
}

export interface NeutexGltfPluginOptions {
  readonly forcePath?: GpuDecodePath | "fallback";
  readonly mipLevel?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function asIntArray(value: unknown): number[] | undefined {
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "number")) {
    return undefined;
  }
  return value as number[];
}

function parseMaterialExt(value: unknown): NeutexTextureNeuralMaterial | undefined {
  if (!isRecord(value) || typeof value.bundle !== "number" || !isRecord(value.channels)) {
    return undefined;
  }
  const channels: {
    baseColor?: number[];
    metallicRoughness?: number[];
    occlusion?: number[];
    emissive?: number[];
    normalXY?: number[];
    normalXYZ?: number[];
  } = {};
  const baseColor = asIntArray(value.channels.baseColor);
  const metallicRoughness = asIntArray(value.channels.metallicRoughness);
  const occlusion = asIntArray(value.channels.occlusion);
  const emissive = asIntArray(value.channels.emissive);
  const normalXY = asIntArray(value.channels.normalXY);
  const normalXYZ = asIntArray(value.channels.normalXYZ);
  if (baseColor !== undefined) {
    channels.baseColor = baseColor;
  }
  if (metallicRoughness !== undefined) {
    channels.metallicRoughness = metallicRoughness;
  }
  if (occlusion !== undefined) {
    channels.occlusion = occlusion;
  }
  if (emissive !== undefined) {
    channels.emissive = emissive;
  }
  if (normalXY !== undefined) {
    channels.normalXY = normalXY;
  }
  if (normalXYZ !== undefined) {
    channels.normalXYZ = normalXYZ;
  }
  return { bundle: value.bundle, channels };
}

async function loadBundleBytes(parser: GltfParserLike, bundleIndex: number): Promise<Uint8Array | undefined> {
  const root = parser.json.extensions?.[NEUTEX_TEXTURE_NEURAL_EXTENSION];
  if (!isRecord(root) || !Array.isArray(root.bundles)) {
    return undefined;
  }
  const bundle = root.bundles[bundleIndex];
  if (!isRecord(bundle)) {
    return undefined;
  }
  if (typeof bundle.uri === "string") {
    const response = await fetch(bundle.uri);
    if (!response.ok) {
      return undefined;
    }
    return new Uint8Array(await response.arrayBuffer());
  }
  if (typeof bundle.bufferView === "number") {
    const bufferView = await parser.getDependency("bufferView", bundle.bufferView);
    if (bufferView instanceof ArrayBuffer) {
      return new Uint8Array(bufferView);
    }
    if (bufferView instanceof Uint8Array) {
      return bufferView;
    }
  }
  return undefined;
}

export class GLTFNeutexTextureNeuralExtension {
  readonly name = NEUTEX_TEXTURE_NEURAL_EXTENSION;
  private path: GpuDecodePath | "fallback";
  private ready: Promise<void>;

  constructor(
    private readonly parser: GltfParserLike,
    private readonly options: NeutexGltfPluginOptions = {},
  ) {
    this.path = this.options.forcePath ?? "rg32uint";
    this.ready = this.resolvePath();
  }

  private async resolvePath(): Promise<void> {
    if (this.options.forcePath !== undefined) {
      this.path = this.options.forcePath;
      return;
    }
    const caps = await detectCapabilities();
    this.path = pathForTier(caps.selectedTier);
  }

  getMaterialType(materialIndex: number): typeof MeshStandardNodeMaterial | typeof MeshStandardMaterial {
    const material = this.parser.json.materials?.[materialIndex];
    const ext = isRecord(material?.extensions)
      ? material.extensions[NEUTEX_TEXTURE_NEURAL_EXTENSION]
      : undefined;
    if (ext === undefined) {
      return MeshStandardMaterial;
    }
    return MeshStandardNodeMaterial;
  }

  async extendMaterialParams(materialIndex: number, materialParams: Record<string, unknown>): Promise<void> {
    await this.ready;
    if (this.path === "fallback") {
      return;
    }
    const material = this.parser.json.materials?.[materialIndex];
    const raw = isRecord(material?.extensions)
      ? material.extensions[NEUTEX_TEXTURE_NEURAL_EXTENSION]
      : undefined;
    const parsed = parseMaterialExt(raw);
    if (parsed === undefined) {
      return;
    }
    const bytes = await loadBundleBytes(this.parser, parsed.bundle);
    if (bytes === undefined) {
      return;
    }
    const bundle = parseTsnc(bytes);
    const nodeMaterial = createNeutexNodeMaterial({
      bundle,
      channels: parsed.channels,
      path: this.path,
      ...(this.options.mipLevel !== undefined ? { mipLevel: this.options.mipLevel } : {}),
    });
    materialParams.colorNode = nodeMaterial.colorNode;
    materialParams.metalnessNode = nodeMaterial.metalnessNode;
    materialParams.roughnessNode = nodeMaterial.roughnessNode;
    materialParams.aoNode = nodeMaterial.aoNode;
    materialParams.emissiveNode = nodeMaterial.emissiveNode;
    materialParams.normalNode = nodeMaterial.normalNode;
    materialParams.userData = {
      ...(isRecord(materialParams.userData) ? materialParams.userData : {}),
      neutexPath: this.path,
      neutexDecodeName: nodeMaterial.userData.neutexDecodeName,
      neutexWgsl: nodeMaterial.userData.neutexWgsl,
    };
  }
}

export function createNeutexGltfPlugin(options: NeutexGltfPluginOptions = {}) {
  return (parser: GltfParserLike): GLTFNeutexTextureNeuralExtension =>
    new GLTFNeutexTextureNeuralExtension(parser, options);
}

export function registerNeutexGltfPlugin(
  loader: { register(callback: (parser: GltfParserLike) => GLTFNeutexTextureNeuralExtension): unknown },
  options: NeutexGltfPluginOptions = {},
): void {
  loader.register(createNeutexGltfPlugin(options));
}

export type { NeutexPath };

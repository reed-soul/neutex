import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Document, Material, Texture } from "@gltf-transform/core";
import type { NeutexTextureNeuralChannels } from "@neutex/format";
import { fail } from "../errors";
import { createNeutexIO } from "../extension";
import { MAPPING_VERSION, serializeMapping, type MappingMaterial, type NeutexMapping } from "../mapping";

export interface PrepareOptions {
  readonly input: string;
  readonly outputDir: string;
}

export interface TextureRef {
  readonly semantic: keyof NeutexTextureNeuralChannels | "normal";
  readonly key: string;
  readonly mimeType: string;
  readonly uri: string;
  readonly fileName: string;
  readonly bytes: Uint8Array | null;
}

export interface AtlasPlan {
  readonly id: number;
  readonly key: string;
  readonly materialIndices: number[];
  readonly textures: TextureRef[];
  readonly channels: NeutexTextureNeuralChannels;
  readonly outputChannelCount: number;
  readonly encoderArgs: string[];
}

export interface PrepareResult {
  readonly mapping: NeutexMapping;
  readonly atlases: AtlasPlan[];
  readonly mappingPath: string;
  readonly layoutPath: string;
  readonly manifestsPath: string;
}

const SEMANTIC_ORDER: Array<{
  slot: "baseColor" | "metallicRoughness" | "occlusion" | "normal" | "emissive";
  channel: keyof NeutexTextureNeuralChannels;
  length: number;
}> = [
  { slot: "baseColor", channel: "baseColor", length: 4 },
  { slot: "metallicRoughness", channel: "metallicRoughness", length: 2 },
  { slot: "occlusion", channel: "occlusion", length: 1 },
  { slot: "normal", channel: "normalXY", length: 2 },
  { slot: "emissive", channel: "emissive", length: 3 },
];

function textureIdentity(texture: Texture | null): string {
  if (!texture) {
    return "";
  }
  const uri = texture.getURI();
  if (uri) {
    return `uri:${uri}`;
  }
  const image = texture.getImage();
  if (image) {
    return `sha256:${createHash("sha256").update(image).digest("hex")}`;
  }
  return `name:${texture.getName()}`;
}

function slotTexture(material: Material, slot: (typeof SEMANTIC_ORDER)[number]["slot"]): Texture | null {
  switch (slot) {
    case "baseColor":
      return material.getBaseColorTexture();
    case "metallicRoughness":
      return material.getMetallicRoughnessTexture();
    case "occlusion":
      return material.getOcclusionTexture();
    case "normal":
      return material.getNormalTexture();
    case "emissive":
      return material.getEmissiveTexture();
    default:
      return null;
  }
}

function atlasKeyFor(material: Material): string {
  return SEMANTIC_ORDER.map(({ slot }) => `${slot}=${textureIdentity(slotTexture(material, slot))}`).join("|");
}

function extensionForMime(mimeType: string): string {
  if (mimeType === "image/jpeg") {
    return "jpg";
  }
  if (mimeType === "image/webp") {
    return "webp";
  }
  return "png";
}

function collectTextures(material: Material, atlasId: number): TextureRef[] {
  const refs: TextureRef[] = [];
  for (const { slot, channel } of SEMANTIC_ORDER) {
    const texture = slotTexture(material, slot);
    if (!texture) {
      continue;
    }
    const mimeType = texture.getMimeType() || "image/png";
    const bytes = texture.getImage();
    const fileName = `atlas-${atlasId}-${channel}.${extensionForMime(mimeType)}`;
    refs.push({
      semantic: channel,
      key: textureIdentity(texture),
      mimeType,
      uri: texture.getURI(),
      fileName,
      bytes: bytes ? new Uint8Array(bytes) : null,
    });
  }
  return refs;
}

function assignChannels(refs: TextureRef[]): {
  channels: NeutexTextureNeuralChannels;
  outputChannelCount: number;
} {
  let next = 0;
  const channels: NeutexTextureNeuralChannels = {};
  const present = new Set(refs.map((ref) => ref.semantic));
  for (const { channel, length } of SEMANTIC_ORDER) {
    if (!present.has(channel)) {
      continue;
    }
    const indices = Array.from({ length }, (_, offset) => next + offset);
    next += length;
    (channels as Record<string, readonly number[]>)[channel] = indices;
  }
  return { channels, outputChannelCount: next };
}

function encoderArgsFor(atlas: AtlasPlan): string[] {
  const args = ["--force"];
  for (const texture of atlas.textures) {
    args.push("--input", `textures/${texture.fileName}`);
  }
  args.push("--output", `atlas-${atlas.id}.tsnc`);
  return args;
}

export function planPrepare(document: Document): { mapping: NeutexMapping; atlases: AtlasPlan[] } {
  const materials = document.getRoot().listMaterials();
  const atlasByKey = new Map<string, AtlasPlan>();
  const atlases: AtlasPlan[] = [];

  materials.forEach((material, materialIndex) => {
    const key = atlasKeyFor(material);
    const hasAny = SEMANTIC_ORDER.some(({ slot }) => slotTexture(material, slot) !== null);
    if (!hasAny) {
      return;
    }
    let atlas = atlasByKey.get(key);
    if (!atlas) {
      const id = atlases.length;
      const textures = collectTextures(material, id);
      const packed = assignChannels(textures);
      atlas = {
        id,
        key,
        materialIndices: [],
        textures,
        channels: packed.channels,
        outputChannelCount: packed.outputChannelCount,
        encoderArgs: [],
      };
      atlas.encoderArgs.push(...encoderArgsFor(atlas));
      atlasByKey.set(key, atlas);
      atlases.push(atlas);
    }
    atlas.materialIndices.push(materialIndex);
  });

  if (atlases.length === 0) {
    fail("prepare found no PBR textures to map");
  }

  const mappingMaterials: MappingMaterial[] = [];
  for (const atlas of atlases) {
    for (const materialIndex of atlas.materialIndices) {
      const material = materials[materialIndex];
      mappingMaterials.push({
        material: materialIndex,
        bundle: atlas.id,
        channels: atlas.channels,
        ...(material?.getName() ? { name: material.getName() } : {}),
      });
    }
  }

  const mapping: NeutexMapping = {
    version: MAPPING_VERSION,
    materials: mappingMaterials,
  };
  return { mapping, atlases };
}

export async function runPrepare(options: PrepareOptions): Promise<PrepareResult> {
  if (!options.input) {
    fail("prepare requires an input .glb or .gltf path");
  }
  if (!options.outputDir) {
    fail("prepare requires -o <out-dir>");
  }
  const io = createNeutexIO();
  let document: Document;
  try {
    document = await io.read(options.input);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    fail(`failed to read ${options.input}: ${detail}`);
  }

  const { mapping, atlases } = planPrepare(document);
  await mkdir(path.join(options.outputDir, "textures"), { recursive: true });

  for (const atlas of atlases) {
    for (const texture of atlas.textures) {
      if (!texture.bytes) {
        continue;
      }
      await writeFile(path.join(options.outputDir, "textures", texture.fileName), texture.bytes);
    }
  }

  const mappingPath = path.join(options.outputDir, "mapping.json");
  const layoutPath = path.join(options.outputDir, "channel-layout.json");
  const manifestsPath = path.join(options.outputDir, "encoder-manifests.json");

  const layout = {
    note: "Normalized PBR channel layout after merging materials that share the same texture set. Channel indices are packed for one .tsnc bundle per atlas. Official tsnc_encoder runs only on Windows 11 + D3D12; after encoding, pass mapping.json to `neutex pack --map`.",
    atlases: atlases.map((atlas) => ({
      id: atlas.id,
      materialIndices: atlas.materialIndices,
      outputChannelCount: atlas.outputChannelCount,
      channels: atlas.channels,
      textures: atlas.textures.map((texture) => ({
        semantic: texture.semantic,
        fileName: texture.fileName,
        mimeType: texture.mimeType,
        uri: texture.uri,
        extracted: texture.bytes !== null,
      })),
      encoderArgs: atlas.encoderArgs,
    })),
  };

  const manifests = {
    platform: "win32",
    encoder: "tsnc_encoder.exe",
    note: WINDOWS_NOTE,
    atlases: atlases.map((atlas) => ({
      id: atlas.id,
      cwd: ".",
      args: atlas.encoderArgs,
    })),
  };

  await writeFile(mappingPath, serializeMapping(mapping));
  await writeFile(layoutPath, `${JSON.stringify(layout, null, 2)}\n`);
  await writeFile(manifestsPath, `${JSON.stringify(manifests, null, 2)}\n`);

  process.stdout.write(
    `prepared ${atlases.length} atlas(es) and ${mapping.materials.length} material mapping(s) in ${options.outputDir}\n`,
  );
  return { mapping, atlases, mappingPath, layoutPath, manifestsPath };
}

const WINDOWS_NOTE =
  "Run each args array with official tsnc_encoder on Windows 11 + D3D12, then `neutex pack` the resulting .tsnc files on any platform.";

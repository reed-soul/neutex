import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { constants as fsConstants } from "node:fs";
import {
  parseTsnc,
  validateNeutexTextureNeuralExtension,
  type TsncBundle,
} from "@neutex/format";
import { validateBytes, validateString } from "gltf-validator";
import { fail } from "../errors";
import { createNeutexIO, getOrCreateExtension, type NeutexTextureNeuralExtension } from "../extension";
import { extractGltfJson } from "../glb-json";
import { loadMapping, type NeutexMapping } from "../mapping";
import { assertExtensionSchema } from "../schema";

export type PackStorage = "embed" | "uri";

export interface PackOptions {
  readonly input: string;
  readonly output: string;
  readonly bundles: readonly string[];
  readonly mapPath: string;
  readonly storage: PackStorage;
  readonly required: boolean;
  readonly force: boolean;
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function loadTsnc(filePath: string): Promise<{ bytes: Uint8Array; parsed: TsncBundle }> {
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await readFile(filePath));
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    fail(`failed to read bundle ${filePath}: ${detail}`);
  }
  const parsed = parseTsnc(bytes, { strict: true });
  return { bytes, parsed };
}

function coreTexturePresent(
  material: {
    getBaseColorTexture(): unknown;
    getMetallicRoughnessTexture(): unknown;
    getOcclusionTexture(): unknown;
    getEmissiveTexture(): unknown;
    getNormalTexture(): unknown;
  },
  semantic: string,
): boolean {
  switch (semantic) {
    case "baseColor":
      return material.getBaseColorTexture() !== null;
    case "metallicRoughness":
      return material.getMetallicRoughnessTexture() !== null;
    case "occlusion":
      return material.getOcclusionTexture() !== null;
    case "emissive":
      return material.getEmissiveTexture() !== null;
    case "normalXY":
    case "normalXYZ":
      return material.getNormalTexture() !== null;
    default:
      return false;
  }
}

function sidecarName(bundlePath: string, index: number): string {
  const base = path.basename(bundlePath);
  if (base.toLowerCase().endsWith(".tsnc")) {
    return base;
  }
  return `bundle-${index}.tsnc`;
}

async function writePackedDocument(
  options: PackOptions,
  document: import("@gltf-transform/core").Document,
  payloadByUri: ReadonlyMap<string, Uint8Array>,
): Promise<Uint8Array> {
  const io = createNeutexIO();
  const outputDir = path.dirname(path.resolve(options.output));
  await mkdir(outputDir, { recursive: true });
  const isGlb = options.output.toLowerCase().endsWith(".glb");

  if (options.storage === "uri") {
    for (const [uri, bytes] of payloadByUri) {
      await writeFile(path.join(outputDir, uri), bytes);
    }
  }

  if (isGlb) {
    return await io.writeBinary(document);
  }
  await io.write(options.output, document);
  return new Uint8Array(await readFile(options.output));
}

export async function runPack(options: PackOptions): Promise<void> {
  if (!options.input) {
    fail("pack requires an input .glb or .gltf path");
  }
  if (!options.output) {
    fail("pack requires -o <output.glb|output.gltf>");
  }
  if (options.bundles.length === 0) {
    fail("pack requires at least one --bundle");
  }
  if (!options.mapPath) {
    fail("pack requires --map <mapping.json>");
  }
  if (options.storage !== "embed" && options.storage !== "uri") {
    fail("--storage must be embed or uri");
  }

  if (!options.force && (await pathExists(options.output))) {
    fail(`output ${options.output} exists; pass --force to overwrite`);
  }

  const mapping: NeutexMapping = await loadMapping(options.mapPath);
  const loadedBundles = await Promise.all(options.bundles.map((filePath) => loadTsnc(filePath)));

  const io = createNeutexIO();
  let document;
  try {
    document = await io.read(options.input);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    fail(`failed to read ${options.input}: ${detail}`);
  }

  const materials = document.getRoot().listMaterials();
  for (const entry of mapping.materials) {
    if (entry.material >= materials.length) {
      fail(`mapping material index ${entry.material} is outside 0..${Math.max(materials.length - 1, 0)}`);
    }
    if (entry.bundle >= loadedBundles.length) {
      fail(`mapping bundle index ${entry.bundle} is outside 0..${Math.max(loadedBundles.length - 1, 0)}`);
    }
    const material = materials[entry.material];
    if (!material) {
      continue;
    }
    if (!options.required) {
      for (const semantic of Object.keys(entry.channels)) {
        if (!coreTexturePresent(material, semantic)) {
          fail(
            `material ${entry.material} maps ${semantic} but the core glTF texture slot is missing; add the fallback texture or pass --required`,
          );
        }
      }
    }
  }

  if (document.getRoot().listBuffers().length === 0) {
    document.createBuffer();
  }

  const previous = document
    .getRoot()
    .listExtensionsUsed()
    .find((extension) => extension.extensionName === "NEUTEX_texture_neural");
  previous?.dispose();

  const extension: NeutexTextureNeuralExtension = getOrCreateExtension(document);
  extension.setRequired(options.required);

  const payloadByUri = new Map<string, Uint8Array>();
  loadedBundles.forEach((loaded, index) => {
    const bundle = extension.createBundle(path.basename(options.bundles[index] ?? `bundle-${index}`));
    bundle.setData(loaded.bytes);
    bundle.setOutputChannelCount(loaded.parsed.outputChannelCount);
    if (options.storage === "uri") {
      const uri = sidecarName(options.bundles[index] ?? `bundle-${index}.tsnc`, index);
      bundle.setURI(uri);
      payloadByUri.set(uri, loaded.bytes);
    } else {
      bundle.setMimeType("application/octet-stream");
    }
  });

  for (const entry of mapping.materials) {
    const material = materials[entry.material];
    if (!material) {
      continue;
    }
    const binding = extension.createMaterial(entry.name ?? material.getName());
    binding.setBundleIndex(entry.bundle);
    binding.setChannels(entry.channels);
    material.setExtension("NEUTEX_texture_neural", binding);
  }

  const packedBytes = await writePackedDocument(options, document, payloadByUri);
  if (options.output.toLowerCase().endsWith(".glb")) {
    await writeFile(options.output, packedBytes);
  }

  const json = extractGltfJson(packedBytes);
  assertExtensionSchema(json);

  const parsedBundles = loadedBundles.map((loaded) => loaded.parsed);
  const semantic = validateNeutexTextureNeuralExtension(json, { bundles: parsedBundles });
  if (!semantic.valid) {
    const details = semantic.errors.map((error) => `${error.code}: ${error.message} (${error.path})`).join("; ");
    fail(`NEUTEX_texture_neural semantic validation failed: ${details}`);
  }

  const isGlb = options.output.toLowerCase().endsWith(".glb");
  const report = isGlb
    ? await validateBytes(packedBytes, { uri: path.basename(options.output) })
    : await validateString(new TextDecoder().decode(packedBytes), { uri: path.basename(options.output) });
  if (report.issues.numErrors > 0) {
    const details = report.issues.messages
      .filter((message) => message.severity === 0)
      .map((message) => message.message)
      .join("; ");
    fail(`gltf-validator reported ${report.issues.numErrors} error(s): ${details}`);
  }

  process.stdout.write(
    `packed ${options.output} (${loadedBundles.length} bundle(s), validator errors=${report.issues.numErrors} warnings=${report.issues.numWarnings})\n`,
  );
}

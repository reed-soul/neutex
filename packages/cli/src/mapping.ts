import { readFile } from "node:fs/promises";
import type { NeutexTextureNeuralChannels } from "@neutex/format";
import { fail } from "./errors";

export const MAPPING_VERSION = 1 as const;

export const CHANNEL_SEMANTICS = [
  "baseColor",
  "metallicRoughness",
  "occlusion",
  "emissive",
  "normalXY",
  "normalXYZ",
] as const;

export type ChannelSemantic = (typeof CHANNEL_SEMANTICS)[number];

const CHANNEL_LENGTH: Record<ChannelSemantic, { min: number; max: number }> = {
  baseColor: { min: 3, max: 4 },
  metallicRoughness: { min: 2, max: 2 },
  occlusion: { min: 1, max: 1 },
  emissive: { min: 3, max: 3 },
  normalXY: { min: 2, max: 2 },
  normalXYZ: { min: 3, max: 3 },
};

export interface MappingMaterial {
  readonly material: number;
  readonly name?: string;
  readonly bundle: number;
  readonly channels: NeutexTextureNeuralChannels;
}

export interface NeutexMapping {
  readonly version: typeof MAPPING_VERSION;
  readonly materials: readonly MappingMaterial[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asNonNegativeInt(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    fail(`${path} must be a non-negative integer`);
  }
  return value;
}

function parseChannels(raw: unknown, path: string): NeutexTextureNeuralChannels {
  if (!isRecord(raw)) {
    fail(`${path} must be an object`);
  }
  const unknownKeys = Object.keys(raw).filter(
    (key) => !CHANNEL_SEMANTICS.includes(key as ChannelSemantic),
  );
  if (unknownKeys.length > 0) {
    fail(
      `${path} has schema-undefined field(s): ${unknownKeys.join(", ")}. Allowed: ${CHANNEL_SEMANTICS.join(", ")}`,
    );
  }

  const channels: NeutexTextureNeuralChannels = {};
  let count = 0;
  for (const semantic of CHANNEL_SEMANTICS) {
    if (!(semantic in raw)) {
      continue;
    }
    const value = raw[semantic];
    if (!Array.isArray(value) || value.some((entry) => typeof entry !== "number" || !Number.isInteger(entry))) {
      fail(`${path}.${semantic} must be an integer array`);
    }
    const indices = value as number[];
    const bounds = CHANNEL_LENGTH[semantic];
    if (indices.length < bounds.min || indices.length > bounds.max) {
      fail(`${path}.${semantic} length ${indices.length} is outside ${bounds.min}..${bounds.max}`);
    }
    if (indices.some((index) => index < 0)) {
      fail(`${path}.${semantic} contains a negative channel index`);
    }
    (channels as Record<string, readonly number[]>)[semantic] = indices;
    count += 1;
  }
  if (count === 0) {
    fail(`${path} must list at least one channel semantic`);
  }
  if (channels.normalXY !== undefined && channels.normalXYZ !== undefined) {
    fail(`${path} cannot set both normalXY and normalXYZ`);
  }
  return channels;
}

export function parseMapping(value: unknown): NeutexMapping {
  if (!isRecord(value)) {
    fail("mapping.json must be an object");
  }
  const version = value.version;
  if (version !== MAPPING_VERSION) {
    fail(`mapping.json version must be ${MAPPING_VERSION}`);
  }
  if (!Array.isArray(value.materials) || value.materials.length === 0) {
    fail("mapping.json materials must be a non-empty array");
  }
  const materials = value.materials.map((entry, index) => {
    if (!isRecord(entry)) {
      fail(`mapping.json materials[${index}] must be an object`);
    }
    const material: MappingMaterial = {
      material: asNonNegativeInt(entry.material, `materials[${index}].material`),
      bundle: asNonNegativeInt(entry.bundle, `materials[${index}].bundle`),
      channels: parseChannels(entry.channels, `materials[${index}].channels`),
      ...(typeof entry.name === "string" ? { name: entry.name } : {}),
    };
    return material;
  });
  return { version: MAPPING_VERSION, materials };
}

export async function loadMapping(filePath: string): Promise<NeutexMapping> {
  let text: string;
  try {
    text = await readFile(filePath, "utf8");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    fail(`failed to read mapping file ${filePath}: ${detail}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    fail(`mapping file ${filePath} is not valid JSON: ${detail}`);
  }
  return parseMapping(parsed);
}

export function serializeMapping(mapping: NeutexMapping): string {
  return `${JSON.stringify(mapping, null, 2)}\n`;
}

import { NEUTEX_TEXTURE_NEURAL_EXTENSION } from "./constants";
import type { TsncBundle } from "./types";

export const NeutexExtensionIssueCode = {
  INVALID_DOCUMENT: "INVALID_DOCUMENT",
  MISSING_ROOT_EXTENSION: "MISSING_ROOT_EXTENSION",
  EXTENSION_NOT_IN_USED: "EXTENSION_NOT_IN_USED",
  BUNDLE_INDEX_OUT_OF_RANGE: "BUNDLE_INDEX_OUT_OF_RANGE",
  CHANNEL_INDEX_OUT_OF_RANGE: "CHANNEL_INDEX_OUT_OF_RANGE",
  CHANNEL_RANGE_UNCHECKED: "CHANNEL_RANGE_UNCHECKED",
  NORMAL_CHANNELS_MUTUALLY_EXCLUSIVE: "NORMAL_CHANNELS_MUTUALLY_EXCLUSIVE",
  FALLBACK_TEXTURE_REQUIRED: "FALLBACK_TEXTURE_REQUIRED",
  INVALID_BUFFER_VIEW: "INVALID_BUFFER_VIEW",
} as const;

export type NeutexExtensionIssueCode =
  (typeof NeutexExtensionIssueCode)[keyof typeof NeutexExtensionIssueCode];

export interface NeutexExtensionIssue {
  readonly code: NeutexExtensionIssueCode;
  readonly message: string;
  readonly path: string;
}

export interface NeutexExtensionValidationResult {
  readonly valid: boolean;
  readonly errors: readonly NeutexExtensionIssue[];
  readonly warnings: readonly NeutexExtensionIssue[];
}

export interface NeutexTextureNeuralChannels {
  readonly baseColor?: readonly number[];
  readonly metallicRoughness?: readonly number[];
  readonly occlusion?: readonly number[];
  readonly emissive?: readonly number[];
  readonly normalXY?: readonly number[];
  readonly normalXYZ?: readonly number[];
}

export interface NeutexTextureNeuralBundle {
  readonly uri?: string;
  readonly bufferView?: number;
  readonly name?: string;
  readonly mimeType?: string;
  readonly outputChannelCount?: number;
  readonly extras?: unknown;
  readonly extensions?: Record<string, unknown>;
}

export interface NeutexTextureNeuralRoot {
  readonly bundles: readonly NeutexTextureNeuralBundle[];
  readonly extras?: unknown;
  readonly extensions?: Record<string, unknown>;
}

export interface NeutexTextureNeuralMaterial {
  readonly bundle: number;
  readonly channels: NeutexTextureNeuralChannels;
  readonly extras?: unknown;
  readonly extensions?: Record<string, unknown>;
}

export interface NeutexExtensionValidateOptions {
  readonly bundles?: readonly TsncBundle[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((entry): entry is string => typeof entry === "string");
}

function asNonNegativeIntArray(value: unknown): number[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "number" || !Number.isInteger(entry))) {
    return undefined;
  }
  return value as number[];
}

function issue(
  code: NeutexExtensionIssueCode,
  message: string,
  path: string,
): NeutexExtensionIssue {
  return { code, message, path };
}

function coreTexturePresent(material: Record<string, unknown>, semantic: keyof NeutexTextureNeuralChannels): boolean {
  switch (semantic) {
    case "baseColor": {
      const pbr = isRecord(material.pbrMetallicRoughness) ? material.pbrMetallicRoughness : undefined;
      return pbr !== undefined && isRecord(pbr.baseColorTexture);
    }
    case "metallicRoughness": {
      const pbr = isRecord(material.pbrMetallicRoughness) ? material.pbrMetallicRoughness : undefined;
      return pbr !== undefined && isRecord(pbr.metallicRoughnessTexture);
    }
    case "occlusion":
      return isRecord(material.occlusionTexture);
    case "emissive":
      return isRecord(material.emissiveTexture);
    case "normalXY":
    case "normalXYZ":
      return isRecord(material.normalTexture);
    default:
      return false;
  }
}

function parseRootExtension(value: unknown): NeutexTextureNeuralRoot | undefined {
  if (!isRecord(value) || !Array.isArray(value.bundles)) {
    return undefined;
  }
  const bundles: NeutexTextureNeuralBundle[] = [];
  for (const entry of value.bundles) {
    if (!isRecord(entry)) {
      return undefined;
    }
    const bundle: NeutexTextureNeuralBundle = {
      ...(typeof entry.uri === "string" ? { uri: entry.uri } : {}),
      ...(typeof entry.bufferView === "number" ? { bufferView: entry.bufferView } : {}),
      ...(typeof entry.name === "string" ? { name: entry.name } : {}),
      ...(typeof entry.mimeType === "string" ? { mimeType: entry.mimeType } : {}),
      ...(typeof entry.outputChannelCount === "number" ? { outputChannelCount: entry.outputChannelCount } : {}),
    };
    bundles.push(bundle);
  }
  return { bundles };
}

function parseMaterialExtension(value: unknown): NeutexTextureNeuralMaterial | undefined {
  if (!isRecord(value) || typeof value.bundle !== "number" || !isRecord(value.channels)) {
    return undefined;
  }
  const baseColor = asNonNegativeIntArray(value.channels.baseColor);
  const metallicRoughness = asNonNegativeIntArray(value.channels.metallicRoughness);
  const occlusion = asNonNegativeIntArray(value.channels.occlusion);
  const emissive = asNonNegativeIntArray(value.channels.emissive);
  const normalXY = asNonNegativeIntArray(value.channels.normalXY);
  const normalXYZ = asNonNegativeIntArray(value.channels.normalXYZ);
  const channels: NeutexTextureNeuralChannels = {
    ...(baseColor ? { baseColor } : {}),
    ...(metallicRoughness ? { metallicRoughness } : {}),
    ...(occlusion ? { occlusion } : {}),
    ...(emissive ? { emissive } : {}),
    ...(normalXY ? { normalXY } : {}),
    ...(normalXYZ ? { normalXYZ } : {}),
  };
  return { bundle: value.bundle, channels };
}

export function validateNeutexTextureNeuralExtension(
  document: unknown,
  options?: NeutexExtensionValidateOptions,
): NeutexExtensionValidationResult {
  const errors: NeutexExtensionIssue[] = [];
  const warnings: NeutexExtensionIssue[] = [];
  if (!isRecord(document)) {
    return {
      valid: false,
      errors: [issue("INVALID_DOCUMENT", "glTF document must be an object", "")],
      warnings: [],
    };
  }

  const extensionsUsed = asStringArray(document.extensionsUsed);
  const extensionsRequired = asStringArray(document.extensionsRequired);
  const used = extensionsUsed.includes(NEUTEX_TEXTURE_NEURAL_EXTENSION);
  const required = extensionsRequired.includes(NEUTEX_TEXTURE_NEURAL_EXTENSION);

  const rootExtensions = isRecord(document.extensions) ? document.extensions : undefined;
  const rootExt = rootExtensions?.[NEUTEX_TEXTURE_NEURAL_EXTENSION];
  const parsedRoot = parseRootExtension(rootExt);

  const materials = Array.isArray(document.materials) ? document.materials : [];
  const bufferViews = Array.isArray(document.bufferViews) ? document.bufferViews : [];
  const materialsUsingExtension: Array<{
    index: number;
    material: Record<string, unknown>;
    extension: NeutexTextureNeuralMaterial;
  }> = [];

  materials.forEach((entry, index) => {
    if (!isRecord(entry)) {
      return;
    }
    const extensions = isRecord(entry.extensions) ? entry.extensions : undefined;
    const raw = extensions?.[NEUTEX_TEXTURE_NEURAL_EXTENSION];
    if (raw === undefined) {
      return;
    }
    const parsed = parseMaterialExtension(raw);
    if (!parsed) {
      errors.push(
        issue(
          "INVALID_DOCUMENT",
          "material extension must include integer bundle and channels object",
          `/materials/${index}/extensions/${NEUTEX_TEXTURE_NEURAL_EXTENSION}`,
        ),
      );
      return;
    }
    materialsUsingExtension.push({ index, material: entry, extension: parsed });
  });

  if (materialsUsingExtension.length > 0 || rootExt !== undefined) {
    if (!used) {
      errors.push(
        issue(
          "EXTENSION_NOT_IN_USED",
          `${NEUTEX_TEXTURE_NEURAL_EXTENSION} must be listed in extensionsUsed`,
          "/extensionsUsed",
        ),
      );
    }
  }

  if (materialsUsingExtension.length > 0 && parsedRoot === undefined) {
    errors.push(
      issue(
        "MISSING_ROOT_EXTENSION",
        `materials reference ${NEUTEX_TEXTURE_NEURAL_EXTENSION} but the glTF root has no bundles array`,
        `/extensions/${NEUTEX_TEXTURE_NEURAL_EXTENSION}`,
      ),
    );
  }

  const bundleCount = parsedRoot?.bundles.length ?? 0;

  if (parsedRoot) {
    parsedRoot.bundles.forEach((bundle, index) => {
      if (bundle.bufferView !== undefined && (bundle.bufferView < 0 || bundle.bufferView >= bufferViews.length)) {
        errors.push(
          issue(
            "INVALID_BUFFER_VIEW",
            `bundle ${index} bufferView ${bundle.bufferView} is out of range`,
            `/extensions/${NEUTEX_TEXTURE_NEURAL_EXTENSION}/bundles/${index}/bufferView`,
          ),
        );
      }
    });
  }

  for (const { index, material, extension } of materialsUsingExtension) {
    const path = `/materials/${index}/extensions/${NEUTEX_TEXTURE_NEURAL_EXTENSION}`;
    if (extension.bundle < 0 || extension.bundle >= bundleCount) {
      errors.push(
        issue(
          "BUNDLE_INDEX_OUT_OF_RANGE",
          `bundle index ${extension.bundle} is outside 0..${Math.max(bundleCount - 1, 0)}`,
          `${path}/bundle`,
        ),
      );
    }

    const { channels } = extension;
    if (channels.normalXY !== undefined && channels.normalXYZ !== undefined) {
      errors.push(
        issue(
          "NORMAL_CHANNELS_MUTUALLY_EXCLUSIVE",
          "normalXY and normalXYZ cannot both be set",
          `${path}/channels`,
        ),
      );
    }

    const parsedBundle = parsedRoot?.bundles[extension.bundle];
    const tsncBundle = options?.bundles?.[extension.bundle];
    const outputChannelCount = tsncBundle?.outputChannelCount ?? parsedBundle?.outputChannelCount;
    if (outputChannelCount === undefined && options?.bundles === undefined) {
      warnings.push(
        issue(
          "CHANNEL_RANGE_UNCHECKED",
          "channel indices were not range-checked because outputChannelCount is unknown and no parsed bundles were provided",
          `${path}/channels`,
        ),
      );
    }

    const channelEntries: Array<[keyof NeutexTextureNeuralChannels, readonly number[] | undefined]> = [
      ["baseColor", channels.baseColor],
      ["metallicRoughness", channels.metallicRoughness],
      ["occlusion", channels.occlusion],
      ["emissive", channels.emissive],
      ["normalXY", channels.normalXY],
      ["normalXYZ", channels.normalXYZ],
    ];

    for (const [semantic, indices] of channelEntries) {
      if (indices === undefined) {
        continue;
      }
      if (outputChannelCount !== undefined) {
        indices.forEach((channel, channelIndex) => {
          if (channel < 0 || channel >= outputChannelCount) {
            errors.push(
              issue(
                "CHANNEL_INDEX_OUT_OF_RANGE",
                `${semantic}[${channelIndex}]=${channel} is outside 0..${outputChannelCount - 1}`,
                `${path}/channels/${semantic}/${channelIndex}`,
              ),
            );
          }
        });
      }
      if (!required && !coreTexturePresent(material, semantic)) {
        errors.push(
          issue(
            "FALLBACK_TEXTURE_REQUIRED",
            `${semantic} is mapped but the core glTF texture slot is missing while the extension is not in extensionsRequired`,
            `${path}/channels/${semantic}`,
          ),
        );
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

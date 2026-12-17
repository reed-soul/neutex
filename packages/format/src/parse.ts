import {
  TSNC_CHANNELS_PER_OUTPUT_TEXTURE,
  TSNC_FORMAT_VERSION_V2,
  TSNC_HEADER_BASE_SIZE,
  TSNC_LATENT_META_SIZE,
  TSNC_LAYER_META_SIZE,
  TSNC_MAX_LATENTS,
  TSNC_MAX_LAYERS,
  TSNC_MAX_TEXTURE_DIM,
  TSNC_MIN_LAYERS,
  TSNC_NETWORK_HEADER_SIZE,
  TsncActivation,
  TsncLatentFormat,
  TsncValueType,
  bytesPerValue,
} from "./constants";
import { NeutexFormatError, NeutexFormatErrorCode, formatError } from "./errors";
import {
  createCursor,
  hasMagic,
  readU32,
  readU64,
  readU64AsNumber,
  readU8,
  subarray,
  type ByteCursor,
} from "./bytes";
import { decodeNumericArray } from "./fp16";
import {
  allowedMipCount,
  computeBC1MipMetrics,
  computeBC1PixelDataSize,
  findOverlaps,
  type ByteRange,
} from "./layout";
import type {
  TsncBundle,
  TsncLayer,
  TsncLatent,
  TsncMip,
  TsncNetwork,
  TsncParseOptions,
  TsncValidationResult,
  TsncWarning,
} from "./types";

function isValueType(value: number): value is TsncValueType {
  return value === TsncValueType.FLOAT32 || value === TsncValueType.FLOAT16;
}

function isActivation(value: number): value is TsncActivation {
  return (
    value === TsncActivation.RELU ||
    value === TsncActivation.SILU ||
    value === TsncActivation.GELU
  );
}

function isLatentFormat(value: number): value is TsncLatentFormat {
  return value === TsncLatentFormat.BC1 || value === TsncLatentFormat.UNCOMPRESSED;
}

function assertOffsetInRange(offset: number, byteLength: number, field: string): void {
  if (offset < 0 || offset >= byteLength) {
    throw formatError(
      NeutexFormatErrorCode.OFFSET_OUT_OF_BOUNDS,
      `${field} ${offset} is outside the ${byteLength}-byte buffer`,
      offset,
    );
  }
}

function parseNetwork(
  cursor: ByteCursor,
  networkOffset: number,
): { network: TsncNetwork; end: number } {
  assertOffsetInRange(networkOffset, cursor.byteLength, "network_offset");
  if (networkOffset + TSNC_NETWORK_HEADER_SIZE > cursor.byteLength) {
    throw formatError(
      NeutexFormatErrorCode.CHUNK_OUT_OF_BOUNDS,
      "network header exceeds buffer",
      networkOffset,
    );
  }

  const layerCount = readU32(cursor, networkOffset);
  if (layerCount < TSNC_MIN_LAYERS || layerCount > TSNC_MAX_LAYERS) {
    throw formatError(
      NeutexFormatErrorCode.INVALID_COUNT,
      `n_layers=${layerCount} is outside 1..${TSNC_MAX_LAYERS}`,
      networkOffset,
    );
  }

  const valuesTypeRaw = readU8(cursor, networkOffset + 4);
  if (!isValueType(valuesTypeRaw)) {
    throw formatError(
      NeutexFormatErrorCode.INVALID_ENUM,
      `valuesType=${valuesTypeRaw} is not FLOAT32(0) or FLOAT16(1)`,
      networkOffset + 4,
    );
  }
  const valuesType = valuesTypeRaw;
  const valueSize = bytesPerValue(valuesType);

  const activationRaw = readU8(cursor, networkOffset + 5);
  if (!isActivation(activationRaw)) {
    throw formatError(
      NeutexFormatErrorCode.INVALID_ENUM,
      `activationType=${activationRaw} is not RELU(0), SILU(1), or GELU(2)`,
      networkOffset + 5,
    );
  }
  const activation = activationRaw;

  const layers: TsncLayer[] = [];
  let cursorOffset = networkOffset + TSNC_NETWORK_HEADER_SIZE;

  for (let index = 0; index < layerCount; index += 1) {
    if (cursorOffset + TSNC_LAYER_META_SIZE > cursor.byteLength) {
      throw formatError(
        NeutexFormatErrorCode.CHUNK_OUT_OF_BOUNDS,
        `layer ${index} metadata exceeds buffer`,
        cursorOffset,
      );
    }

    const outputCount = readU32(cursor, cursorOffset);
    const inputCount = readU32(cursor, cursorOffset + 4);
    const weightCount = readU32(cursor, cursorOffset + 8);
    const biasCount = readU32(cursor, cursorOffset + 12);

    if (outputCount === 0 || inputCount === 0) {
      throw formatError(
        NeutexFormatErrorCode.INVALID_DIMENSIONS,
        `layer ${index} has width=${outputCount} height=${inputCount}`,
        cursorOffset,
      );
    }
    if (weightCount === 0 || biasCount === 0) {
      throw formatError(
        NeutexFormatErrorCode.INVALID_COUNT,
        `layer ${index} has weightCount=${weightCount} biasCount=${biasCount}`,
        cursorOffset + 8,
      );
    }
    if (weightCount % inputCount !== 0) {
      throw formatError(
        NeutexFormatErrorCode.INVALID_COUNT,
        `layer ${index} weightCount ${weightCount} is not divisible by inputCount ${inputCount}`,
        cursorOffset + 8,
      );
    }

    const weightColumnStride = weightCount / inputCount;
    if (weightColumnStride < outputCount) {
      throw formatError(
        NeutexFormatErrorCode.INVALID_COUNT,
        `layer ${index} weightColumnStride ${weightColumnStride} is smaller than outputCount ${outputCount}`,
        cursorOffset + 8,
      );
    }
    if (biasCount < outputCount) {
      throw formatError(
        NeutexFormatErrorCode.INVALID_COUNT,
        `layer ${index} biasCount ${biasCount} is smaller than outputCount ${outputCount}`,
        cursorOffset + 12,
      );
    }

    const weightBytesLength = weightCount * valueSize;
    const biasBytesLength = biasCount * valueSize;
    const payloadOffset = cursorOffset + TSNC_LAYER_META_SIZE;
    const layerEnd = payloadOffset + weightBytesLength + biasBytesLength;
    if (layerEnd > cursor.byteLength) {
      throw formatError(
        NeutexFormatErrorCode.CHUNK_OUT_OF_BOUNDS,
        `layer ${index} weight/bias payload exceeds buffer`,
        payloadOffset,
      );
    }

    const biasOffset = payloadOffset + weightBytesLength;
    const weightBytes = subarray(cursor, payloadOffset, weightBytesLength);
    const biasBytes = subarray(cursor, biasOffset, biasBytesLength);

    layers.push({
      index,
      outputCount,
      inputCount,
      weightCount,
      biasCount,
      weightOffset: payloadOffset,
      biasOffset,
      weightLayout: "column-major",
      weightColumnStride,
      weightBytes,
      biasBytes,
      decodeWeights: () => decodeNumericArray(weightBytes, valuesType),
      decodeBiases: () => decodeNumericArray(biasBytes, valuesType),
    });

    cursorOffset = layerEnd;
  }

  const firstLayer = layers[0];
  const lastLayer = layers[layers.length - 1];
  if (firstLayer === undefined || lastLayer === undefined) {
    throw formatError(NeutexFormatErrorCode.INVALID_COUNT, "network has no layers", networkOffset);
  }

  return {
    network: {
      offset: networkOffset,
      layerCount,
      valueType: valuesType,
      bytesPerValue: valueSize,
      activation,
      inputCount: firstLayer.inputCount,
      outputCount: lastLayer.outputCount,
      bytes: subarray(cursor, networkOffset, cursorOffset - networkOffset),
      layers,
    },
    end: cursorOffset,
  };
}

function parseLatent(cursor: ByteCursor, offset: number, index: number): { latent: TsncLatent; end: number } {
  assertOffsetInRange(offset, cursor.byteLength, `latent_offsets[${index}]`);
  if (offset + TSNC_LATENT_META_SIZE > cursor.byteLength) {
    throw formatError(
      NeutexFormatErrorCode.CHUNK_OUT_OF_BOUNDS,
      `latent ${index} metadata exceeds buffer`,
      offset,
    );
  }

  const width = readU32(cursor, offset);
  const height = readU32(cursor, offset + 4);
  const mipCount = readU32(cursor, offset + 8);
  const shiftX = readU32(cursor, offset + 12);
  const shiftY = readU32(cursor, offset + 16);
  const formatRaw = readU8(cursor, offset + 20);
  const sampler = readU8(cursor, offset + 21);

  if (width === 0 || height === 0 || width > TSNC_MAX_TEXTURE_DIM || height > TSNC_MAX_TEXTURE_DIM) {
    throw formatError(
      NeutexFormatErrorCode.INVALID_DIMENSIONS,
      `latent ${index} dimensions ${width}x${height} are outside 1..${TSNC_MAX_TEXTURE_DIM}`,
      offset,
    );
  }

  if (!isLatentFormat(formatRaw)) {
    throw formatError(
      NeutexFormatErrorCode.INVALID_ENUM,
      `latent ${index} format=${formatRaw} is not BC1(0) or UNCOMPRESSED(1)`,
      offset + 20,
    );
  }

  if (formatRaw === TsncLatentFormat.UNCOMPRESSED) {
    throw formatError(
      NeutexFormatErrorCode.UNSUPPORTED_LATENT_FORMAT,
      `latent ${index} UNCOMPRESSED(1) has no official on-disk pixel-size formula; only BC1(0) is parsed`,
      offset + 20,
    );
  }

  const maxMips = allowedMipCount(width, height);
  if (mipCount < 1 || mipCount > maxMips) {
    throw formatError(
      NeutexFormatErrorCode.INVALID_MIP_COUNT,
      `latent ${index} n_mips=${mipCount} is outside 1..${maxMips} for ${width}x${height}`,
      offset + 8,
    );
  }

  const pixelDataSize = computeBC1PixelDataSize(width, height, mipCount);
  const dataOffset = offset + TSNC_LATENT_META_SIZE;
  const end = dataOffset + pixelDataSize;
  if (end > cursor.byteLength) {
    throw formatError(
      NeutexFormatErrorCode.CHUNK_OUT_OF_BOUNDS,
      `latent ${index} pixel data exceeds buffer`,
      dataOffset,
    );
  }

  const data = subarray(cursor, dataOffset, pixelDataSize);
  const mips: TsncMip[] = [];
  let mipRel = 0;
  for (let level = 0; level < mipCount; level += 1) {
    const metrics = computeBC1MipMetrics(width, height, level);
    const mipOffset = dataOffset + mipRel;
    mips.push({
      level,
      width: metrics.width,
      height: metrics.height,
      blocksX: metrics.blocksX,
      blocksY: metrics.blocksY,
      rowPitch: metrics.rowPitch,
      byteLength: metrics.byteLength,
      offset: mipOffset,
      data: subarray(cursor, mipOffset, metrics.byteLength),
    });
    mipRel += metrics.byteLength;
  }

  return {
    latent: {
      index,
      width,
      height,
      mipCount,
      shiftX,
      shiftY,
      format: TsncLatentFormat.BC1,
      sampler,
      offset,
      dataOffset,
      pixelDataSize,
      data,
      mips,
    },
    end,
  };
}

function inspectLayout(args: {
  headerEnd: number;
  networkOffset: number;
  networkEnd: number;
  latentOffsets: readonly number[];
  latentEnds: readonly number[];
  byteLength: number;
  strict: boolean;
}): { warnings: TsncWarning[]; errors: NeutexFormatError[] } {
  const warnings: TsncWarning[] = [];
  const errors: NeutexFormatError[] = [];

  const push = (warning: TsncWarning): void => {
    if (args.strict) {
      errors.push(formatError(warning.code, warning.message, warning.offset));
      return;
    }
    warnings.push(warning);
  };

  if (args.networkOffset !== args.headerEnd) {
    push({
      code: "NON_CANONICAL_LAYOUT",
      message: `network_offset ${args.networkOffset} !== header end ${args.headerEnd}`,
      offset: args.networkOffset,
    });
  }

  let expected = args.networkEnd;
  for (let index = 0; index < args.latentOffsets.length; index += 1) {
    const latentOffset = args.latentOffsets[index];
    const latentEnd = args.latentEnds[index];
    if (latentOffset === undefined || latentEnd === undefined) {
      continue;
    }
    if (latentOffset !== expected) {
      push({
        code: "NON_CANONICAL_LAYOUT",
        message: `latent ${index} offset ${latentOffset} !== packed position ${expected}`,
        offset: latentOffset,
      });
    }
    expected = latentEnd;
  }

  if (expected < args.byteLength) {
    push({
      code: "TRAILING_BYTES",
      message: `last chunk ends at ${expected}, buffer is ${args.byteLength} bytes`,
      offset: expected,
    });
  }

  return { warnings, errors };
}

function inspectTsnc(
  input: ArrayBuffer | ArrayBufferView,
  options: TsncParseOptions | undefined,
): TsncValidationResult {
  const strict = options?.strict ?? true;
  const cursor = createCursor(input);

  try {
    if (cursor.byteLength < 5) {
      throw formatError(
        NeutexFormatErrorCode.BUFFER_TOO_SMALL,
        `buffer is ${cursor.byteLength} bytes, need at least 5 to read magic and version`,
      );
    }
    if (!hasMagic(cursor)) {
      throw formatError(NeutexFormatErrorCode.INVALID_MAGIC, "magic is not ASCII TSNC", 0);
    }

    const version = readU8(cursor, 4);
    if (version !== TSNC_FORMAT_VERSION_V2) {
      throw formatError(
        NeutexFormatErrorCode.UNSUPPORTED_VERSION,
        `version ${version} is not ${TSNC_FORMAT_VERSION_V2}`,
        4,
      );
    }

    if (cursor.byteLength < TSNC_HEADER_BASE_SIZE) {
      throw formatError(
        NeutexFormatErrorCode.BUFFER_TOO_SMALL,
        `buffer is ${cursor.byteLength} bytes, v2 header needs ${TSNC_HEADER_BASE_SIZE}`,
      );
    }

    const hash = readU64(cursor, 5);
    const networkOffset = readU64AsNumber(cursor, 13);
    const latentCount = readU32(cursor, 21);
    if (latentCount > TSNC_MAX_LATENTS) {
      throw formatError(
        NeutexFormatErrorCode.INVALID_COUNT,
        `n_latents=${latentCount} exceeds ${TSNC_MAX_LATENTS}`,
        21,
      );
    }

    const headerEnd = TSNC_HEADER_BASE_SIZE + 8 * latentCount;
    if (headerEnd > cursor.byteLength) {
      throw formatError(
        NeutexFormatErrorCode.BUFFER_TOO_SMALL,
        `header with ${latentCount} latent offsets needs ${headerEnd} bytes`,
        TSNC_HEADER_BASE_SIZE,
      );
    }

    const latentOffsets: number[] = [];
    for (let index = 0; index < latentCount; index += 1) {
      latentOffsets.push(readU64AsNumber(cursor, TSNC_HEADER_BASE_SIZE + 8 * index));
    }

    const { network, end: networkEnd } = parseNetwork(cursor, networkOffset);

    const outputChannelCount = network.outputCount;
    const outputTextureCount =
      outputChannelCount > 0 && outputChannelCount % TSNC_CHANNELS_PER_OUTPUT_TEXTURE === 0
        ? outputChannelCount / TSNC_CHANNELS_PER_OUTPUT_TEXTURE
        : null;

    const latents: TsncLatent[] = [];
    const latentEnds: number[] = [];
    for (let index = 0; index < latentCount; index += 1) {
      const latentOffset = latentOffsets[index];
      if (latentOffset === undefined) {
        throw formatError(NeutexFormatErrorCode.INVALID_COUNT, `missing latent offset ${index}`);
      }
      const parsed = parseLatent(cursor, latentOffset, index);
      latents.push(parsed.latent);
      latentEnds.push(parsed.end);
    }

    const ranges: ByteRange[] = [
      { name: "header", start: 0, end: headerEnd },
      { name: "network", start: networkOffset, end: networkEnd },
    ];
    for (let index = 0; index < latents.length; index += 1) {
      const latent = latents[index];
      const end = latentEnds[index];
      if (latent === undefined || end === undefined) {
        continue;
      }
      ranges.push({ name: `latent[${index}]`, start: latent.offset, end });
    }

    const overlap = findOverlaps(ranges);
    if (overlap) {
      const [left, right] = overlap;
      throw formatError(
        NeutexFormatErrorCode.CHUNK_OVERLAP,
        `${left?.name ?? "chunk"} [${left?.start ?? 0}, ${left?.end ?? 0}) overlaps ${right?.name ?? "chunk"} [${right?.start ?? 0}, ${right?.end ?? 0})`,
        right?.start,
      );
    }

    const layout = inspectLayout({
      headerEnd,
      networkOffset,
      networkEnd,
      latentOffsets,
      latentEnds,
      byteLength: cursor.byteLength,
      strict,
    });
    if (layout.errors.length > 0) {
      return {
        valid: false,
        errors: layout.errors,
        warnings: layout.warnings,
      };
    }

    const bundle: TsncBundle = {
      bytes: cursor.bytes,
      buffer: cursor.bytes.buffer,
      byteOffset: cursor.bytes.byteOffset,
      byteLength: cursor.byteLength,
      version: TSNC_FORMAT_VERSION_V2,
      hash,
      networkOffset,
      latentCount,
      latentOffsets,
      network,
      latents,
      outputChannelCount,
      outputTextureCount,
      warnings: layout.warnings,
    };

    return {
      valid: true,
      bundle,
      errors: [],
      warnings: layout.warnings,
    };
  } catch (error) {
    if (error instanceof NeutexFormatError) {
      return {
        valid: false,
        errors: [error],
        warnings: [],
      };
    }
    throw error;
  }
}

export function isTsnc(input: ArrayBuffer | ArrayBufferView): boolean {
  return hasMagic(createCursor(input));
}

export function validateTsnc(
  input: ArrayBuffer | ArrayBufferView,
  options?: TsncParseOptions,
): TsncValidationResult {
  return inspectTsnc(input, options);
}

export function parseTsnc(
  input: ArrayBuffer | ArrayBufferView,
  options?: TsncParseOptions,
): TsncBundle {
  const result = inspectTsnc(input, options);
  if (!result.valid || result.bundle === undefined) {
    const error = result.errors[0];
    if (error) {
      throw error;
    }
    throw formatError(NeutexFormatErrorCode.INVALID_COUNT, "parse failed without an error");
  }
  return result.bundle;
}

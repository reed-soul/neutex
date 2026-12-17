import { readFile } from "node:fs/promises";
import { parseTsnc, validateTsnc, TsncActivation, TsncLatentFormat, TsncValueType } from "@neutex/format";
import { fail } from "../errors";

const ACTIVATION_NAME: Record<number, string> = {
  [TsncActivation.RELU]: "RELU",
  [TsncActivation.SILU]: "SILU",
  [TsncActivation.GELU]: "GELU",
};

const VALUE_TYPE_NAME: Record<number, string> = {
  [TsncValueType.FLOAT32]: "FLOAT32",
  [TsncValueType.FLOAT16]: "FLOAT16",
};

const LATENT_FORMAT_NAME: Record<number, string> = {
  [TsncLatentFormat.BC1]: "BC1",
  [TsncLatentFormat.UNCOMPRESSED]: "UNCOMPRESSED",
};

export async function runInspect(filePath: string, stdout: NodeJS.WritableStream = process.stdout): Promise<void> {
  if (!filePath) {
    fail("inspect requires a .tsnc file path");
  }
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await readFile(filePath));
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    fail(`failed to read ${filePath}: ${detail}`);
  }
  const bundle = parseTsnc(bytes, { strict: true });
  const validation = validateTsnc(bytes, { strict: true });
  const lastLatent = bundle.latents[bundle.latents.length - 1];
  const lastChunkEnd = lastLatent
    ? lastLatent.dataOffset + lastLatent.pixelDataSize
    : bundle.network.offset + bundle.network.bytes.byteLength;
  const report = {
    file: filePath,
    byteLength: bundle.byteLength,
    version: bundle.version,
    hash: bundle.hash.toString(),
    hashHex: `0x${bundle.hash.toString(16)}`,
    networkOffset: bundle.networkOffset,
    latentCount: bundle.latentCount,
    latentOffsets: [...bundle.latentOffsets],
    activation: ACTIVATION_NAME[bundle.network.activation] ?? bundle.network.activation,
    valuesType: VALUE_TYPE_NAME[bundle.network.valueType] ?? bundle.network.valueType,
    layerCount: bundle.network.layerCount,
    inputCount: bundle.network.inputCount,
    outputChannelCount: bundle.outputChannelCount,
    outputTextureCount: bundle.outputTextureCount,
    layers: bundle.network.layers.map((layer) => ({
      index: layer.index,
      outputCount: layer.outputCount,
      inputCount: layer.inputCount,
      weightCount: layer.weightCount,
      biasCount: layer.biasCount,
      weightColumnStride: layer.weightColumnStride,
      weightOffset: layer.weightOffset,
      biasOffset: layer.biasOffset,
    })),
    latents: bundle.latents.map((latent) => ({
      index: latent.index,
      width: latent.width,
      height: latent.height,
      mipCount: latent.mipCount,
      shiftX: latent.shiftX,
      shiftY: latent.shiftY,
      format: LATENT_FORMAT_NAME[latent.format] ?? latent.format,
      sampler: latent.sampler,
      pixelDataSize: latent.pixelDataSize,
      dataOffset: latent.dataOffset,
    })),
    lastChunkEnd,
    trailingBytes: bundle.byteLength - lastChunkEnd,
    warnings: bundle.warnings,
    strictValidation: {
      valid: validation.valid,
      errors: validation.errors.map((error) => ({
        code: error.code,
        message: error.message,
        ...(error.offset !== undefined ? { offset: error.offset } : {}),
      })),
      warnings: validation.warnings,
    },
  };
  stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

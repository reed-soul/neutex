import { TSNC_MAGIC_BYTES, TsncActivation, TsncLatentFormat, TsncValueType } from "@neutex/format";

const TSNC_HEADER_BASE_SIZE = 25;
const TSNC_NETWORK_HEADER_SIZE = 6;
const TSNC_LAYER_META_SIZE = 16;
const TSNC_LATENT_META_SIZE = 22;

export interface TinyTsncOptions {
  outputCount?: number;
  inputCount?: number;
  hash?: bigint;
}

function bc1PixelBytes(width: number, height: number): number {
  const blocksX = Math.ceil(width / 4);
  const blocksY = Math.ceil(height / 4);
  return blocksX * blocksY * 8;
}

export function buildTinyTsnc(options: TinyTsncOptions = {}): Uint8Array {
  const outputCount = options.outputCount ?? 16;
  const inputCount = options.inputCount ?? 3;
  const hash = options.hash ?? 1n;
  const weightCount = outputCount * inputCount;
  const biasCount = outputCount;
  const latentCount = 1;
  const headerEnd = TSNC_HEADER_BASE_SIZE + 8 * latentCount;
  const networkOffset = headerEnd;
  const valueSize = 4;
  const networkSize =
    TSNC_NETWORK_HEADER_SIZE + TSNC_LAYER_META_SIZE + (weightCount + biasCount) * valueSize;
  const latentOffset = networkOffset + networkSize;
  const pixel = bc1PixelBytes(4, 4);
  const total = latentOffset + TSNC_LATENT_META_SIZE + pixel;
  const bytes = new Uint8Array(total);
  const view = new DataView(bytes.buffer);

  bytes.set(TSNC_MAGIC_BYTES, 0);
  view.setUint8(4, 2);
  view.setBigUint64(5, hash, true);
  view.setBigUint64(13, BigInt(networkOffset), true);
  view.setUint32(21, latentCount, true);
  view.setBigUint64(TSNC_HEADER_BASE_SIZE, BigInt(latentOffset), true);

  view.setUint32(networkOffset, 1, true);
  view.setUint8(networkOffset + 4, TsncValueType.FLOAT32);
  view.setUint8(networkOffset + 5, TsncActivation.RELU);

  const layerOffset = networkOffset + TSNC_NETWORK_HEADER_SIZE;
  view.setUint32(layerOffset, outputCount, true);
  view.setUint32(layerOffset + 4, inputCount, true);
  view.setUint32(layerOffset + 8, weightCount, true);
  view.setUint32(layerOffset + 12, biasCount, true);
  let cursor = layerOffset + TSNC_LAYER_META_SIZE;
  for (let index = 0; index < weightCount; index += 1) {
    view.setFloat32(cursor, index * 0.01, true);
    cursor += 4;
  }
  for (let index = 0; index < biasCount; index += 1) {
    view.setFloat32(cursor, 0.1, true);
    cursor += 4;
  }

  view.setUint32(latentOffset, 4, true);
  view.setUint32(latentOffset + 4, 4, true);
  view.setUint32(latentOffset + 8, 1, true);
  view.setUint32(latentOffset + 12, 0, true);
  view.setUint32(latentOffset + 16, 0, true);
  view.setUint8(latentOffset + 20, TsncLatentFormat.BC1);
  view.setUint8(latentOffset + 21, 0);
  return bytes;
}

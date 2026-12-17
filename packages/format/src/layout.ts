import {
  TSNC_BC1_BLOCK_BYTES,
  TSNC_BC1_BLOCK_TEXELS,
  TSNC_MAX_MIP_LEVELS,
} from "./constants";
import type { Bc1MipMetrics } from "./types";

export function maxMipCountForResolution(width: number, height: number): number {
  let dimension = Math.max(width, height);
  let levels = 0;
  while (dimension > 0) {
    levels += 1;
    dimension >>= 1;
  }
  return levels;
}

export function allowedMipCount(width: number, height: number): number {
  return Math.min(TSNC_MAX_MIP_LEVELS, maxMipCountForResolution(width, height));
}

export function computeBC1MipMetrics(
  width: number,
  height: number,
  level: number,
): Bc1MipMetrics {
  const mipWidth = Math.max(1, width >> level);
  const mipHeight = Math.max(1, height >> level);
  const blocksX = Math.ceil(mipWidth / TSNC_BC1_BLOCK_TEXELS);
  const blocksY = Math.ceil(mipHeight / TSNC_BC1_BLOCK_TEXELS);
  const rowPitch = blocksX * TSNC_BC1_BLOCK_BYTES;
  const byteLength = blocksX * blocksY * TSNC_BC1_BLOCK_BYTES;
  return {
    width: mipWidth,
    height: mipHeight,
    blocksX,
    blocksY,
    rowPitch,
    byteLength,
  };
}

export function computeBC1PixelDataSize(
  width: number,
  height: number,
  mipCount: number,
): number {
  let total = 0;
  for (let level = 0; level < mipCount; level += 1) {
    total += computeBC1MipMetrics(width, height, level).byteLength;
  }
  return total;
}

export interface ByteRange {
  readonly name: string;
  readonly start: number;
  readonly end: number;
}

export function findOverlaps(ranges: readonly ByteRange[]): ByteRange[] | undefined {
  const sorted = [...ranges].sort((left, right) => left.start - right.start);
  for (let index = 1; index < sorted.length; index += 1) {
    const previous = sorted[index - 1];
    const current = sorted[index];
    if (previous === undefined || current === undefined) {
      continue;
    }
    if (previous.end > current.start) {
      return [previous, current];
    }
  }
  return undefined;
}

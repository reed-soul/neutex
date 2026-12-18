import type { TsncLatent, TsncMip } from "@neutex/format";
import { decodeBc1Block } from "./bc1";
import { requiredAt } from "../require";

export type SampleFilter = "nearest" | "bilinear";

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function loadTexel(mip: TsncMip, x: number, y: number, channel: number): number {
  const px = clamp(x, 0, mip.width - 1);
  const py = clamp(y, 0, mip.height - 1);
  const bx = px >> 2;
  const by = py >> 2;
  const lx = px & 3;
  const ly = py & 3;
  const offset = by * mip.rowPitch + bx * 8;
  const block = decodeBc1Block(mip.data, offset);
  const value = block[(ly * 4 + lx) * 4 + channel];
  return (value ?? 0) / 255;
}

export function sampleLatentCpu(
  latent: TsncLatent,
  uvX: number,
  uvY: number,
  mipLevel: number,
  filter: SampleFilter,
  rgb: Float32Array,
  rgbOffset = 0,
): void {
  const level = clamp(Math.floor(mipLevel), 0, latent.mipCount - 1);
  const mip = requiredAt(latent.mips, level, "latent.mips");
  if (filter === "nearest") {
    const x = Math.floor(uvX * mip.width);
    const y = Math.floor(uvY * mip.height);
    rgb[rgbOffset] = loadTexel(mip, x, y, 0);
    rgb[rgbOffset + 1] = loadTexel(mip, x, y, 1);
    rgb[rgbOffset + 2] = loadTexel(mip, x, y, 2);
    return;
  }

  const fx = uvX * mip.width - 0.5;
  const fy = uvY * mip.height - 0.5;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  for (let channel = 0; channel < 3; channel += 1) {
    const s00 = loadTexel(mip, x0, y0, channel);
    const s10 = loadTexel(mip, x0 + 1, y0, channel);
    const s01 = loadTexel(mip, x0, y0 + 1, channel);
    const s11 = loadTexel(mip, x0 + 1, y0 + 1, channel);
    rgb[rgbOffset + channel] =
      s00 * (1 - tx) * (1 - ty) + s10 * tx * (1 - ty) + s01 * (1 - tx) * ty + s11 * tx * ty;
  }
}

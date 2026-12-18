/** Official intel/tsnc 36d994a BC1 decode (RGB565 bit-replicate, 3-color and 4-color). */

export interface Bc1Rgba {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

function expand5To8(value: number): number {
  return (value << 3) | (value >> 2);
}

function expand6To8(value: number): number {
  return (value << 2) | (value >> 4);
}

function expandRgb565(color: number): Bc1Rgba {
  const r5 = (color >> 11) & 0x1f;
  const g6 = (color >> 5) & 0x3f;
  const b5 = color & 0x1f;
  return {
    r: expand5To8(r5),
    g: expand6To8(g6),
    b: expand5To8(b5),
    a: 255,
  };
}

/**
 * Decode one 8-byte BC1 block into 16 RGBA8 pixels, row-major.
 * 4-color when color0 > color1; otherwise 3-color with index 3 = transparent black (0,0,0,0).
 */
export function decodeBc1Block(bytes: Uint8Array, byteOffset = 0): Uint8Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset + byteOffset, 8);
  const color0 = view.getUint16(0, true);
  const color1 = view.getUint16(2, true);
  const indices = view.getUint32(4, true);
  const e0 = expandRgb565(color0);
  const e1 = expandRgb565(color1);
  const fourColor = color0 > color1;

  const palette: Bc1Rgba[] = [
    e0,
    e1,
    fourColor
      ? {
          r: Math.floor((2 * e0.r + e1.r) / 3),
          g: Math.floor((2 * e0.g + e1.g) / 3),
          b: Math.floor((2 * e0.b + e1.b) / 3),
          a: 255,
        }
      : {
          r: (e0.r + e1.r) >> 1,
          g: (e0.g + e1.g) >> 1,
          b: (e0.b + e1.b) >> 1,
          a: 255,
        },
    fourColor
      ? {
          r: Math.floor((e0.r + 2 * e1.r) / 3),
          g: Math.floor((e0.g + 2 * e1.g) / 3),
          b: Math.floor((e0.b + 2 * e1.b) / 3),
          a: 255,
        }
      : { r: 0, g: 0, b: 0, a: 0 },
  ];

  const out = new Uint8Array(16 * 4);
  for (let i = 0; i < 16; i += 1) {
    const code = (indices >> (i * 2)) & 3;
    const pixel = palette[code] ?? palette[0];
    if (pixel === undefined) {
      continue;
    }
    const o = i * 4;
    out[o] = pixel.r;
    out[o + 1] = pixel.g;
    out[o + 2] = pixel.b;
    out[o + 3] = pixel.a;
  }
  return out;
}

export function decodeBc1Image(
  mipData: Uint8Array,
  width: number,
  height: number,
  blocksX: number,
  rowPitch: number,
): Uint8Array {
  const out = new Uint8Array(width * height * 4);
  const blocksY = Math.ceil(height / 4);
  for (let by = 0; by < blocksY; by += 1) {
    for (let bx = 0; bx < blocksX; bx += 1) {
      const offset = by * rowPitch + bx * 8;
      const block = decodeBc1Block(mipData, offset);
      for (let py = 0; py < 4; py += 1) {
        const y = by * 4 + py;
        if (y >= height) {
          continue;
        }
        for (let px = 0; px < 4; px += 1) {
          const x = bx * 4 + px;
          if (x >= width) {
            continue;
          }
          const src = (py * 4 + px) * 4;
          const dst = (y * width + x) * 4;
          out[dst] = block[src] ?? 0;
          out[dst + 1] = block[src + 1] ?? 0;
          out[dst + 2] = block[src + 2] ?? 0;
          out[dst + 3] = block[src + 3] ?? 0;
        }
      }
    }
  }
  return out;
}

export function encodeSolidBc1Block(r: number, g: number, b: number): Uint8Array {
  const r5 = Math.min(31, r >> 3);
  const g6 = Math.min(63, g >> 2);
  const b5 = Math.min(31, b >> 3);
  const color = (r5 << 11) | (g6 << 5) | b5;
  const out = new Uint8Array(8);
  const view = new DataView(out.buffer);
  view.setUint16(0, color, true);
  view.setUint16(2, color, true);
  view.setUint32(4, 0, true);
  return out;
}

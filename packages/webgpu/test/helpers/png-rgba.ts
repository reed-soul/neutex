import { deflateSync, inflateSync } from "node:zlib";

const PNG_SIGNATURE = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);

const CRC_TABLE = ((): Uint32Array => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let crc = n;
    for (let k = 0; k < 8; k += 1) {
      crc = (crc & 1) === 0 ? crc >>> 1 : 0xedb88320 ^ (crc >>> 1);
    }
    table[n] = crc >>> 0;
  }
  return table;
})();

export type PngColorType = 0 | 2 | 6;

export interface DecodedPngRgba {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8Array;
}

export interface EncodePngOptions {
  readonly colorType?: PngColorType;
  readonly filter?: 0 | 1 | 2 | 3 | 4;
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ (bytes[i] ?? 0)) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function readU32(bytes: Uint8Array, offset: number): number {
  const b0 = bytes[offset];
  const b1 = bytes[offset + 1];
  const b2 = bytes[offset + 2];
  const b3 = bytes[offset + 3];
  if (b0 === undefined || b1 === undefined || b2 === undefined || b3 === undefined) {
    throw new Error("truncated PNG integer");
  }
  return ((b0 << 24) | (b1 << 16) | (b2 << 8) | b3) >>> 0;
}

function writeU32(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = (value >>> 24) & 0xff;
  bytes[offset + 1] = (value >>> 16) & 0xff;
  bytes[offset + 2] = (value >>> 8) & 0xff;
  bytes[offset + 3] = value & 0xff;
}

function concat(parts: readonly Uint8Array[]): Uint8Array {
  let total = 0;
  for (const part of parts) {
    total += part.byteLength;
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  if (type.length !== 4) {
    throw new Error(`PNG chunk type must be 4 bytes, got ${type}`);
  }
  const typeBytes = new TextEncoder().encode(type);
  const payload = concat([typeBytes, data]);
  const out = new Uint8Array(8 + data.byteLength + 4);
  writeU32(out, 0, data.byteLength);
  out.set(payload, 4);
  writeU32(out, 8 + data.byteLength, crc32(payload));
  return out;
}

function samplesPerPixel(colorType: PngColorType): number {
  if (colorType === 0) {
    return 1;
  }
  if (colorType === 2) {
    return 3;
  }
  return 4;
}

function paethPredictor(left: number, up: number, upLeft: number): number {
  const p = left + up - upLeft;
  const pa = Math.abs(p - left);
  const pb = Math.abs(p - up);
  const pc = Math.abs(p - upLeft);
  if (pa <= pb && pa <= pc) {
    return left;
  }
  if (pb <= pc) {
    return up;
  }
  return upLeft;
}

function unfilter(
  scanlines: Uint8Array,
  width: number,
  height: number,
  bpp: number,
): Uint8Array {
  const stride = width * bpp;
  const raw = new Uint8Array(height * stride);
  let src = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = scanlines[src];
    src += 1;
    if (filter === undefined) {
      throw new Error("truncated PNG scanline filter");
    }
    const dstRow = y * stride;
    const prevRow = y === 0 ? undefined : (y - 1) * stride;
    for (let x = 0; x < stride; x += 1) {
      const encoded = scanlines[src + x];
      if (encoded === undefined) {
        throw new Error("truncated PNG scanline");
      }
      const left = x >= bpp ? (raw[dstRow + x - bpp] ?? 0) : 0;
      const up = prevRow === undefined ? 0 : (raw[prevRow + x] ?? 0);
      const upLeft = prevRow === undefined || x < bpp ? 0 : (raw[prevRow + x - bpp] ?? 0);
      let recon = encoded;
      if (filter === 1) {
        recon = (encoded + left) & 0xff;
      } else if (filter === 2) {
        recon = (encoded + up) & 0xff;
      } else if (filter === 3) {
        recon = (encoded + Math.floor((left + up) / 2)) & 0xff;
      } else if (filter === 4) {
        recon = (encoded + paethPredictor(left, up, upLeft)) & 0xff;
      } else if (filter !== 0) {
        throw new Error(`unsupported PNG filter ${filter}`);
      }
      raw[dstRow + x] = recon;
    }
    src += stride;
  }
  if (src !== scanlines.byteLength) {
    throw new Error("PNG IDAT has leftover bytes after scanlines");
  }
  return raw;
}

function filterRow(
  row: Uint8Array,
  prev: Uint8Array | undefined,
  bpp: number,
  filter: 0 | 1 | 2 | 3 | 4,
): Uint8Array {
  const out = new Uint8Array(1 + row.byteLength);
  out[0] = filter;
  for (let x = 0; x < row.byteLength; x += 1) {
    const value = row[x] ?? 0;
    const left = x >= bpp ? (row[x - bpp] ?? 0) : 0;
    const up = prev?.[x] ?? 0;
    const upLeft = prev === undefined || x < bpp ? 0 : (prev[x - bpp] ?? 0);
    let encoded = value;
    if (filter === 1) {
      encoded = (value - left) & 0xff;
    } else if (filter === 2) {
      encoded = (value - up) & 0xff;
    } else if (filter === 3) {
      encoded = (value - Math.floor((left + up) / 2)) & 0xff;
    } else if (filter === 4) {
      encoded = (value - paethPredictor(left, up, upLeft)) & 0xff;
    }
    out[x + 1] = encoded;
  }
  return out;
}

function toRgba(raw: Uint8Array, width: number, height: number, colorType: PngColorType): Uint8Array {
  const rgba = new Uint8Array(width * height * 4);
  if (colorType === 6) {
    rgba.set(raw);
    return rgba;
  }
  if (colorType === 2) {
    for (let i = 0, p = 0; i < raw.byteLength; i += 3, p += 4) {
      rgba[p] = raw[i] ?? 0;
      rgba[p + 1] = raw[i + 1] ?? 0;
      rgba[p + 2] = raw[i + 2] ?? 0;
      rgba[p + 3] = 255;
    }
    return rgba;
  }
  for (let i = 0, p = 0; i < raw.byteLength; i += 1, p += 4) {
    const gray = raw[i] ?? 0;
    rgba[p] = gray;
    rgba[p + 1] = gray;
    rgba[p + 2] = gray;
    rgba[p + 3] = 255;
  }
  return rgba;
}

function fromRgba(rgba: Uint8Array, colorType: PngColorType): Uint8Array {
  if (colorType === 6) {
    return rgba.slice();
  }
  if (colorType === 2) {
    const pixels = rgba.byteLength / 4;
    const rgb = new Uint8Array(pixels * 3);
    for (let i = 0, p = 0; i < pixels; i += 1, p += 3) {
      const o = i * 4;
      rgb[p] = rgba[o] ?? 0;
      rgb[p + 1] = rgba[o + 1] ?? 0;
      rgb[p + 2] = rgba[o + 2] ?? 0;
    }
    return rgb;
  }
  const gray = new Uint8Array(rgba.byteLength / 4);
  for (let i = 0; i < gray.byteLength; i += 1) {
    gray[i] = rgba[i * 4] ?? 0;
  }
  return gray;
}

export function decodePngRgba(png: Uint8Array): DecodedPngRgba {
  if (png.byteLength < PNG_SIGNATURE.byteLength) {
    throw new Error("PNG too small");
  }
  for (let i = 0; i < PNG_SIGNATURE.byteLength; i += 1) {
    if (png[i] !== PNG_SIGNATURE[i]) {
      throw new Error("not a PNG (bad signature)");
    }
  }

  let offset = PNG_SIGNATURE.byteLength;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType: number | undefined;
  const idatParts: Uint8Array[] = [];
  let sawIhdr = false;
  let sawIend = false;

  while (offset + 12 <= png.byteLength) {
    const length = readU32(png, offset);
    const type = String.fromCharCode(
      png[offset + 4] ?? 0,
      png[offset + 5] ?? 0,
      png[offset + 6] ?? 0,
      png[offset + 7] ?? 0,
    );
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    const crcOffset = dataEnd;
    if (crcOffset + 4 > png.byteLength) {
      throw new Error(`truncated PNG chunk ${type}`);
    }
    const data = png.subarray(dataStart, dataEnd);
    const expectedCrc = readU32(png, crcOffset);
    const actualCrc = crc32(png.subarray(offset + 4, dataEnd));
    if (expectedCrc !== actualCrc) {
      throw new Error(`PNG chunk ${type} CRC mismatch`);
    }

    if (type === "IHDR") {
      if (length !== 13) {
        throw new Error("invalid IHDR length");
      }
      width = readU32(data, 0);
      height = readU32(data, 4);
      bitDepth = data[8] ?? 0;
      colorType = data[9];
      const compression = data[10];
      const filter = data[11];
      const interlace = data[12];
      if (bitDepth !== 8) {
        throw new Error(`unsupported PNG bit depth ${bitDepth}`);
      }
      if (colorType !== 0 && colorType !== 2 && colorType !== 6) {
        throw new Error(`unsupported PNG color type ${String(colorType)}`);
      }
      if (compression !== 0 || filter !== 0) {
        throw new Error("unsupported PNG compression/filter method");
      }
      if (interlace !== 0) {
        throw new Error("interlaced PNG is not supported");
      }
      sawIhdr = true;
    } else if (type === "IDAT") {
      idatParts.push(data);
    } else if (type === "IEND") {
      sawIend = true;
      break;
    }

    offset = crcOffset + 4;
  }

  if (!sawIhdr || colorType === undefined) {
    throw new Error("PNG missing IHDR");
  }
  if (!sawIend) {
    throw new Error("PNG missing IEND");
  }
  if (idatParts.length === 0) {
    throw new Error("PNG missing IDAT");
  }
  if (width <= 0 || height <= 0) {
    throw new Error("invalid PNG dimensions");
  }

  const inflated = inflateSync(Buffer.from(concat(idatParts)));
  const bpp = samplesPerPixel(colorType);
  const expected = height * (1 + width * bpp);
  if (inflated.byteLength !== expected) {
    throw new Error(`PNG scanline size ${inflated.byteLength} != ${expected}`);
  }
  const raw = unfilter(inflated, width, height, bpp);
  return { width, height, rgba: toRgba(raw, width, height, colorType) };
}

export function encodePngRgba(
  width: number,
  height: number,
  rgba: Uint8Array,
  options: EncodePngOptions = {},
): Uint8Array {
  const colorType: PngColorType = options.colorType ?? 6;
  const filter = options.filter ?? 0;
  if (rgba.byteLength !== width * height * 4) {
    throw new Error("RGBA buffer size does not match width*height*4");
  }
  const raw = fromRgba(rgba, colorType);
  const bpp = samplesPerPixel(colorType);
  const stride = width * bpp;
  const rows: Uint8Array[] = [];
  for (let y = 0; y < height; y += 1) {
    const row = raw.subarray(y * stride, (y + 1) * stride);
    const prev = y === 0 ? undefined : raw.subarray((y - 1) * stride, y * stride);
    rows.push(filterRow(row, prev, bpp, filter));
  }
  const idat = deflateSync(Buffer.from(concat(rows)), { level: 9 });

  const ihdr = new Uint8Array(13);
  writeU32(ihdr, 0, width);
  writeU32(ihdr, 4, height);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return concat([PNG_SIGNATURE, chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", new Uint8Array(0))]);
}

export function encodeSolidPng(
  width: number,
  height: number,
  rgba: readonly [number, number, number, number],
  options: EncodePngOptions = {},
): Uint8Array {
  const pixels = new Uint8Array(width * height * 4);
  for (let i = 0; i < pixels.byteLength; i += 4) {
    pixels[i] = rgba[0];
    pixels[i + 1] = rgba[1];
    pixels[i + 2] = rgba[2];
    pixels[i + 3] = rgba[3];
  }
  return encodePngRgba(width, height, pixels, options);
}

/** Byte-level variance of the compressed PNG. Blank canvases still score high; do not use as a content check. */
export function pngCompressedByteVariance(png: Uint8Array): number {
  if (png.byteLength === 0) {
    return 0;
  }
  let sum = 0;
  let sq = 0;
  for (let i = 0; i < png.byteLength; i += 1) {
    const value = png[i] ?? 0;
    sum += value;
    sq += value * value;
  }
  const mean = sum / png.byteLength;
  return sq / png.byteLength - mean * mean;
}

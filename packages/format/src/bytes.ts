import { TSNC_MAGIC_BYTES } from "./constants";
import { NeutexFormatErrorCode, formatError } from "./errors";

export interface ByteCursor {
  readonly bytes: Uint8Array;
  readonly view: DataView;
  readonly byteLength: number;
}

export function asUint8View(input: ArrayBuffer | ArrayBufferView): Uint8Array {
  if (input instanceof ArrayBuffer) {
    return new Uint8Array(input);
  }
  return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
}

export function createCursor(input: ArrayBuffer | ArrayBufferView): ByteCursor {
  const bytes = asUint8View(input);
  return {
    bytes,
    view: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    byteLength: bytes.byteLength,
  };
}

export function subarray(cursor: ByteCursor, offset: number, length: number): Uint8Array {
  return new Uint8Array(cursor.bytes.buffer, cursor.bytes.byteOffset + offset, length);
}

export function hasMagic(cursor: ByteCursor): boolean {
  if (cursor.byteLength < TSNC_MAGIC_BYTES.byteLength) {
    return false;
  }
  return TSNC_MAGIC_BYTES.every((value, index) => cursor.bytes[index] === value);
}

export function requireSize(cursor: ByteCursor, size: number, offset = 0): void {
  if (cursor.byteLength < offset + size) {
    throw formatError(
      NeutexFormatErrorCode.BUFFER_TOO_SMALL,
      `buffer is ${cursor.byteLength} bytes, need at least ${offset + size}`,
      offset,
    );
  }
}

export function readU8(cursor: ByteCursor, offset: number): number {
  requireSize(cursor, 1, offset);
  return cursor.view.getUint8(offset);
}

export function readU32(cursor: ByteCursor, offset: number): number {
  requireSize(cursor, 4, offset);
  return cursor.view.getUint32(offset, true);
}

export function readU64AsNumber(cursor: ByteCursor, offset: number): number {
  requireSize(cursor, 8, offset);
  const value = cursor.view.getBigUint64(offset, true);
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw formatError(
      NeutexFormatErrorCode.OFFSET_OUT_OF_BOUNDS,
      `uint64 ${value} exceeds MAX_SAFE_INTEGER`,
      offset,
    );
  }
  return Number(value);
}

export function readU64(cursor: ByteCursor, offset: number): bigint {
  requireSize(cursor, 8, offset);
  return cursor.view.getBigUint64(offset, true);
}

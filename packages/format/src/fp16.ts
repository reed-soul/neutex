import { TsncValueType, bytesPerValue, type TsncValueType as TsncValueTypeValue } from "./constants";

/**
 * IEEE 754 binary16 → binary32, matching typical GPU/CPU half-float conversion.
 * The result is a copy; on-disk FP16 weights are often at odd byte offsets, so
 * this package never exposes a typed view over the file buffer.
 */
export function decodeFloat16(bits: number): number {
  const sign = (bits >> 15) & 0x1;
  const exponent = (bits >> 10) & 0x1f;
  const fraction = bits & 0x3ff;

  let value: number;
  if (exponent === 0) {
    value = fraction === 0 ? 0 : Math.pow(2, -14) * (fraction / 1024);
  } else if (exponent === 31) {
    value = fraction === 0 ? Infinity : Number.NaN;
  } else {
    value = Math.pow(2, exponent - 15) * (1 + fraction / 1024);
  }

  return sign === 1 ? -value : value;
}

export function decodeNumericArray(
  bytes: Uint8Array,
  valuesType: TsncValueTypeValue,
): Float32Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const stride = bytesPerValue(valuesType);
  if (bytes.byteLength % stride !== 0) {
    throw new RangeError(`value byte length ${bytes.byteLength} is not a multiple of ${stride}`);
  }
  const count = bytes.byteLength / stride;
  const out = new Float32Array(count);

  if (valuesType === TsncValueType.FLOAT32) {
    for (let index = 0; index < count; index += 1) {
      out[index] = view.getFloat32(index * 4, true);
    }
    return out;
  }

  for (let index = 0; index < count; index += 1) {
    out[index] = decodeFloat16(view.getUint16(index * 2, true));
  }
  return out;
}

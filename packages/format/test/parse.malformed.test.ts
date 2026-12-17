import { describe, expect, it } from "vitest";
import {
  NeutexFormatError,
  NeutexFormatErrorCode,
  TsncLatentFormat,
  isTsnc,
  parseTsnc,
  validateTsnc,
} from "../src/index.ts";
import { buildTsncV2, defaultTinyBundle, patchU8, patchU32, patchU64 } from "./helpers/build-tsnc.ts";

function expectCode(input: Uint8Array, code: (typeof NeutexFormatErrorCode)[keyof typeof NeutexFormatErrorCode]): void {
  const result = validateTsnc(input);
  expect(result.valid).toBe(false);
  expect(result.errors[0]?.code).toBe(code);
  expect(() => parseTsnc(input)).toThrow(NeutexFormatError);
}

describe("malformed and boundary inputs", () => {
  const valid = buildTsncV2(defaultTinyBundle());

  it("accepts a packed synthetic v2 bundle", () => {
    const bundle = parseTsnc(valid);
    expect(bundle.version).toBe(2);
    expect(bundle.network.layers).toHaveLength(1);
    expect(bundle.latents).toHaveLength(1);
    expect(bundle.warnings).toEqual([]);
  });

  it("rejects a truncated header", () => {
    expectCode(valid.slice(0, 3), NeutexFormatErrorCode.BUFFER_TOO_SMALL);
    expectCode(valid.slice(0, 20), NeutexFormatErrorCode.BUFFER_TOO_SMALL);
  });

  it("rejects an invalid magic", () => {
    expectCode(patchU8(valid, 0, 0x00), NeutexFormatErrorCode.INVALID_MAGIC);
    expect(isTsnc(valid)).toBe(true);
    expect(isTsnc(patchU8(valid, 0, 0x00))).toBe(false);
  });

  it("rejects version 1 and version 3", () => {
    expectCode(patchU8(valid, 4, 1), NeutexFormatErrorCode.UNSUPPORTED_VERSION);
    expectCode(patchU8(valid, 4, 3), NeutexFormatErrorCode.UNSUPPORTED_VERSION);
  });

  it("rejects n_latents greater than 4", () => {
    expectCode(patchU32(valid, 21, 5), NeutexFormatErrorCode.INVALID_COUNT);
  });

  it("rejects n_layers 0 and n_layers greater than 3", () => {
    const networkOffset = Number(new DataView(valid.buffer).getBigUint64(13, true));
    expectCode(patchU32(valid, networkOffset, 0), NeutexFormatErrorCode.INVALID_COUNT);
    expectCode(patchU32(valid, networkOffset, 4), NeutexFormatErrorCode.INVALID_COUNT);
  });

  it("rejects illegal valuesType including UINT8=2", () => {
    const networkOffset = Number(new DataView(valid.buffer).getBigUint64(13, true));
    expectCode(patchU8(valid, networkOffset + 4, 2), NeutexFormatErrorCode.INVALID_ENUM);
    expectCode(patchU8(valid, networkOffset + 4, 99), NeutexFormatErrorCode.INVALID_ENUM);
  });

  it("rejects illegal activation", () => {
    const networkOffset = Number(new DataView(valid.buffer).getBigUint64(13, true));
    expectCode(patchU8(valid, networkOffset + 5, 3), NeutexFormatErrorCode.INVALID_ENUM);
  });

  it("rejects illegal latent format", () => {
    const latentOffset = Number(new DataView(valid.buffer).getBigUint64(25, true));
    expectCode(patchU8(valid, latentOffset + 20, 2), NeutexFormatErrorCode.INVALID_ENUM);
  });

  it("rejects uncompressed latents as unsupported", () => {
    const uncompressed = buildTsncV2(
      defaultTinyBundle({
        latents: [{ width: 4, height: 4, mipCount: 1, format: TsncLatentFormat.UNCOMPRESSED }],
      }),
    );
    expectCode(uncompressed, NeutexFormatErrorCode.UNSUPPORTED_LATENT_FORMAT);
  });

  it("rejects an illegal mip count", () => {
    const latentOffset = Number(new DataView(valid.buffer).getBigUint64(25, true));
    expectCode(patchU32(valid, latentOffset + 8, 0), NeutexFormatErrorCode.INVALID_MIP_COUNT);
    expectCode(patchU32(valid, latentOffset + 8, 16), NeutexFormatErrorCode.INVALID_MIP_COUNT);
  });

  it("rejects a chunk that runs past the buffer", () => {
    const truncated = valid.slice(0, valid.byteLength - 4);
    expectCode(truncated, NeutexFormatErrorCode.CHUNK_OUT_OF_BOUNDS);
  });

  it("rejects overlapping latent chunks", () => {
    const overlapped = buildTsncV2(
      defaultTinyBundle({
        layers: [{ outputCount: 6, inputCount: 6, weightCount: 36, biasCount: 6 }],
        latents: [
          { width: 4, height: 4, mipCount: 1 },
          { width: 4, height: 4, mipCount: 1 },
        ],
        overlapLatents: true,
      }),
    );
    expectCode(overlapped, NeutexFormatErrorCode.CHUNK_OVERLAP);
  });

  it("reports NON_CANONICAL_LAYOUT in strict mode and warns when strict is false", () => {
    const gapped = buildTsncV2(defaultTinyBundle({ gapAfterHeader: 8 }));
    expectCode(gapped, NeutexFormatErrorCode.NON_CANONICAL_LAYOUT);
    const relaxed = validateTsnc(gapped, { strict: false });
    expect(relaxed.valid).toBe(true);
    expect(relaxed.warnings.some((warning) => warning.code === "NON_CANONICAL_LAYOUT")).toBe(true);
    const parsed = parseTsnc(gapped, { strict: false });
    expect(parsed.networkOffset).toBe(25 + 8 + 8);
  });

  it("reports TRAILING_BYTES in strict mode and warns when strict is false", () => {
    const trailing = buildTsncV2(defaultTinyBundle({ extraTrailingBytes: 16 }));
    expectCode(trailing, NeutexFormatErrorCode.TRAILING_BYTES);
    const relaxed = validateTsnc(trailing, { strict: false });
    expect(relaxed.valid).toBe(true);
    expect(relaxed.warnings.some((warning) => warning.code === "TRAILING_BYTES")).toBe(true);
  });

  it("rejects a latent offset past the end of the buffer", () => {
    expectCode(patchU64(valid, 25, valid.byteLength), NeutexFormatErrorCode.OFFSET_OUT_OF_BOUNDS);
  });

  it("parses from a non-zero host byteOffset view", () => {
    const host = new Uint8Array(valid.byteLength + 24);
    const byteOffset = 13;
    host.set(valid, byteOffset);
    const view = host.subarray(byteOffset, byteOffset + valid.byteLength);
    const bundle = parseTsnc(view);
    expect(bundle.version).toBe(2);
    expect(bundle.bytes.buffer).toBe(host.buffer);
    expect(bundle.buffer).toBe(host.buffer);
    expect(bundle.byteOffset).toBe(byteOffset);
    expect(bundle.latents[0]?.data.buffer).toBe(host.buffer);
    expect(bundle.latents[0]?.data.byteOffset).toBe(byteOffset + (bundle.latents[0]?.dataOffset ?? 0));
  });

  it("accepts a last-layer output count that is not a multiple of 3", () => {
    const bytes = buildTsncV2({
      layers: [{ outputCount: 4, inputCount: 3, weightCount: 12, biasCount: 4 }],
      latents: [{ width: 4, height: 4, mipCount: 1 }],
    });
    const bundle = parseTsnc(bytes);
    expect(bundle.outputChannelCount).toBe(4);
    expect(bundle.outputTextureCount).toBeNull();
  });
});

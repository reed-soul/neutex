export const NeutexFormatErrorCode = {
  BUFFER_TOO_SMALL: "BUFFER_TOO_SMALL",
  INVALID_MAGIC: "INVALID_MAGIC",
  UNSUPPORTED_VERSION: "UNSUPPORTED_VERSION",
  OFFSET_OUT_OF_BOUNDS: "OFFSET_OUT_OF_BOUNDS",
  INVALID_COUNT: "INVALID_COUNT",
  INVALID_ENUM: "INVALID_ENUM",
  INVALID_DIMENSIONS: "INVALID_DIMENSIONS",
  INVALID_MIP_COUNT: "INVALID_MIP_COUNT",
  CHUNK_OUT_OF_BOUNDS: "CHUNK_OUT_OF_BOUNDS",
  CHUNK_OVERLAP: "CHUNK_OVERLAP",
  UNSUPPORTED_LATENT_FORMAT: "UNSUPPORTED_LATENT_FORMAT",
  NON_CANONICAL_LAYOUT: "NON_CANONICAL_LAYOUT",
  TRAILING_BYTES: "TRAILING_BYTES",
} as const;

export type NeutexFormatErrorCode =
  (typeof NeutexFormatErrorCode)[keyof typeof NeutexFormatErrorCode];

export class NeutexFormatError extends Error {
  readonly code: NeutexFormatErrorCode;
  readonly offset?: number;

  constructor(code: NeutexFormatErrorCode, message: string, offset?: number) {
    super(message);
    this.name = "NeutexFormatError";
    this.code = code;
    if (offset !== undefined) {
      this.offset = offset;
    }
  }
}

export function formatError(
  code: NeutexFormatErrorCode,
  message: string,
  offset?: number,
): NeutexFormatError {
  return new NeutexFormatError(code, message, offset);
}

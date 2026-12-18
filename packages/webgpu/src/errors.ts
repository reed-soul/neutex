export const NeutexRuntimeErrorCode = {
  NO_WEBGPU: "NO_WEBGPU",
  NO_ADAPTER: "NO_ADAPTER",
  UNSUPPORTED_LAYER_COUNT: "UNSUPPORTED_LAYER_COUNT",
  UNSUPPORTED_NETWORK: "UNSUPPORTED_NETWORK",
  TIER2_NOT_IMPLEMENTED: "TIER2_NOT_IMPLEMENTED",
  GPU_ERROR: "GPU_ERROR",
  SHADER_COMPILE_ERROR: "SHADER_COMPILE_ERROR",
  DEVICE_LOST: "DEVICE_LOST",
} as const;

export type NeutexRuntimeErrorCode =
  (typeof NeutexRuntimeErrorCode)[keyof typeof NeutexRuntimeErrorCode];

export class NeutexRuntimeError extends Error {
  readonly code: NeutexRuntimeErrorCode;

  constructor(code: NeutexRuntimeErrorCode, message: string) {
    super(message);
    this.name = "NeutexRuntimeError";
    this.code = code;
  }
}

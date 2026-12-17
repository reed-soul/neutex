import { execFile as execFileCallback } from "node:child_process";
import { promisify } from "node:util";
import { fail } from "./errors";

const execFileDefault = promisify(execFileCallback);

export type EncodeQuality = "preview" | "low" | "medium" | "high";
export type EncodeActivation = "RELU" | "SILU" | "GELU";

export interface EncodeOptions {
  readonly inputs: readonly string[];
  readonly output: string;
  readonly quality?: EncodeQuality;
  readonly depth?: number;
  readonly iterations?: number;
  readonly activation?: EncodeActivation;
  readonly generateMipChain?: boolean;
  readonly encoderBin?: string;
}

export interface EncodeExecResult {
  readonly stdout: string;
  readonly stderr: string;
}

export type EncodeExecutor = (
  file: string,
  args: readonly string[],
) => Promise<EncodeExecResult>;

export interface EncodeRuntime {
  readonly platform: NodeJS.Platform;
  readonly execFile: EncodeExecutor;
}

export const WINDOWS_ENCODER_MESSAGE =
  "Official tsnc_encoder supports Windows 11 + D3D12 GPU only. The current platform cannot run it. Encode on Windows, then use `neutex pack` on any platform to attach the .tsnc payload. Neutex does not ship or emulate a cross-platform official encoder.";

const QUALITY_VALUES: readonly EncodeQuality[] = ["preview", "low", "medium", "high"];
const ACTIVATION_VALUES: readonly EncodeActivation[] = ["RELU", "SILU", "GELU"];

export function defaultEncodeRuntime(): EncodeRuntime {
  return {
    platform: process.platform,
    execFile: async (file, args) => {
      const result = await execFileDefault(file, [...args]);
      return { stdout: result.stdout, stderr: result.stderr };
    },
  };
}

export function assertEncodeOptions(options: EncodeOptions): void {
  if (options.inputs.length === 0) {
    fail("encode requires at least one --input image");
  }
  if (!options.output) {
    fail("encode requires -o / --output");
  }
  if (options.quality !== undefined && !QUALITY_VALUES.includes(options.quality)) {
    fail(`--quality must be one of ${QUALITY_VALUES.join(", ")}`);
  }
  if (options.activation !== undefined && !ACTIVATION_VALUES.includes(options.activation)) {
    fail(`--activation must be one of ${ACTIVATION_VALUES.join(", ")}`);
  }
  if (options.depth !== undefined && !Number.isInteger(options.depth)) {
    fail("--depth must be an integer");
  }
  if (options.iterations !== undefined && (!Number.isInteger(options.iterations) || options.iterations < 1)) {
    fail("--iterations must be an integer >= 1");
  }
}

/**
 * Arguments match intel/tsnc@36d994ae983f498a7c32dc63e65a80ea7866103b
 * tools/tsnc_encoder/tsnc_encoder.cpp lines 921–982.
 * `--force` is always included so the encoder does not prompt.
 */
export function buildEncoderArgs(options: EncodeOptions): string[] {
  const args: string[] = ["--force"];
  for (const input of options.inputs) {
    args.push("--input", input);
  }
  args.push("--output", options.output);
  if (options.quality !== undefined) {
    args.push("--quality", options.quality);
  }
  if (options.depth !== undefined) {
    args.push("--depth", String(options.depth));
  }
  if (options.iterations !== undefined) {
    args.push("--iterations", String(options.iterations));
  }
  if (options.activation !== undefined) {
    args.push("--activation", options.activation);
  }
  if (options.generateMipChain) {
    args.push("--generate-mip-chain");
  }
  return args;
}

export function resolveEncoderBin(encoderBin: string | undefined): string {
  return encoderBin && encoderBin.length > 0 ? encoderBin : "tsnc_encoder.exe";
}

export async function runEncode(options: EncodeOptions, runtime: EncodeRuntime): Promise<void> {
  assertEncodeOptions(options);
  if (runtime.platform !== "win32") {
    fail(WINDOWS_ENCODER_MESSAGE, 2);
  }
  const bin = resolveEncoderBin(options.encoderBin);
  const args = buildEncoderArgs(options);
  try {
    const result = await runtime.execFile(bin, args);
    if (result.stdout) {
      process.stdout.write(result.stdout);
    }
    if (result.stderr) {
      process.stderr.write(result.stderr);
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    fail(`tsnc_encoder failed: ${detail}`);
  }
}

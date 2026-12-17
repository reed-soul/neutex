import { parseArgs, type ParseArgsConfig } from "node:util";
import {
  defaultEncodeRuntime,
  runEncode,
  type EncodeActivation,
  type EncodeQuality,
  type EncodeRuntime,
} from "./encode";
import { CliError, fail } from "./errors";
import type { PackStorage } from "./commands/pack";

export interface CliRuntime {
  readonly encode: EncodeRuntime;
  readonly stdout: NodeJS.WritableStream;
  readonly stderr: NodeJS.WritableStream;
}

export const USAGE = `Usage: neutex <command> [options]

Commands:
  prepare <input.glb|input.gltf> -o <out-dir>
      Scan PBR materials, merge shared texture sets, write mapping.json
      and a Windows tsnc_encoder input manifest. Does not decode pixels
      with native image libraries; embedded images are copied as-is.

  pack <input.glb|input.gltf> -o <output.glb|output.gltf>
      --bundle <file.tsnc>     Repeatable; order is the root bundles index
      --map <mapping.json>     From \`neutex prepare\` or hand-written
      [--storage embed|uri]    Default embed
      [--required]             Also list NEUTEX_texture_neural in extensionsRequired
      [--force]                Overwrite the output file

  encode --input <img> [-I <img> ...] -o <out.tsnc>
      [--quality preview|low|medium|high]
      [--depth N] [--iterations N]
      [--activation RELU|SILU|GELU]
      [--generate-mip-chain]
      [--encoder-bin <path>]
      Windows only: execFile official tsnc_encoder.exe. Other platforms
      print an error and exit 2 without writing an output file.

  inspect <file.tsnc>
      Parse a .tsnc v2 file in strict mode and print a JSON summary.

Official tsnc_encoder requires Windows 11 + D3D12. Neutex does not
emulate that encoder on macOS or Linux. Encode on Windows, then pack
on any platform.
`;

function printUsage(runtime: CliRuntime): void {
  runtime.stdout.write(`${USAGE}\n`);
}

function parseCommandArgs(
  args: string[],
  config: ParseArgsConfig,
): { values: Record<string, unknown>; positionals: string[] } {
  try {
    const parsed = parseArgs({ args, allowPositionals: true, strict: true, ...config });
    return {
      values: parsed.values as Record<string, unknown>,
      positionals: parsed.positionals,
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    fail(detail);
  }
}

function asInteger(value: string | undefined, flag: string): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) {
    fail(`${flag} must be an integer`);
  }
  return parsed;
}

async function prepareCommand(args: string[]): Promise<void> {
  const parsed = parseCommandArgs(args, {
    options: {
      output: { type: "string", short: "o" },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  if (parsed.values.help) {
    process.stdout.write(`${USAGE}\n`);
    return;
  }
  const input = parsed.positionals[0];
  const output = parsed.values.output;
  if (!input || typeof output !== "string") {
    fail("prepare requires <input> and -o <out-dir>");
  }
  const { runPrepare } = await import("./commands/prepare");
  await runPrepare({ input, outputDir: output });
}

async function packCommand(args: string[]): Promise<void> {
  const parsed = parseCommandArgs(args, {
    options: {
      output: { type: "string", short: "o" },
      bundle: { type: "string", multiple: true },
      map: { type: "string" },
      storage: { type: "string", default: "embed" },
      required: { type: "boolean", default: false },
      force: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  if (parsed.values.help) {
    process.stdout.write(`${USAGE}\n`);
    return;
  }
  const input = parsed.positionals[0];
  const output = parsed.values.output;
  const mapPath = parsed.values.map;
  const bundles = Array.isArray(parsed.values.bundle)
    ? parsed.values.bundle.filter((entry): entry is string => typeof entry === "string")
    : [];
  const storage = parsed.values.storage;
  if (!input || typeof output !== "string" || typeof mapPath !== "string") {
    fail("pack requires <input> -o <output> --map <mapping.json> and at least one --bundle");
  }
  if (storage !== "embed" && storage !== "uri") {
    fail("--storage must be embed or uri");
  }
  const { runPack } = await import("./commands/pack");
  await runPack({
    input,
    output,
    bundles,
    mapPath,
    storage: storage as PackStorage,
    required: Boolean(parsed.values.required),
    force: Boolean(parsed.values.force),
  });
}

async function encodeCommand(args: string[], runtime: CliRuntime): Promise<void> {
  const parsed = parseCommandArgs(args, {
    options: {
      input: { type: "string", short: "I", multiple: true },
      output: { type: "string", short: "o" },
      quality: { type: "string" },
      depth: { type: "string" },
      iterations: { type: "string" },
      activation: { type: "string" },
      "generate-mip-chain": { type: "boolean", default: false },
      "encoder-bin": { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  if (parsed.values.help) {
    process.stdout.write(`${USAGE}\n`);
    return;
  }
  const output = parsed.values.output;
  const inputs = Array.isArray(parsed.values.input)
    ? parsed.values.input.filter((entry): entry is string => typeof entry === "string")
    : [];
  if (typeof output !== "string" || inputs.length === 0) {
    fail("encode requires --input <img> (repeatable) and -o <out.tsnc>");
  }
  const quality = parsed.values.quality;
  const activation = parsed.values.activation;
  const depth = asInteger(typeof parsed.values.depth === "string" ? parsed.values.depth : undefined, "--depth");
  const iterations = asInteger(
    typeof parsed.values.iterations === "string" ? parsed.values.iterations : undefined,
    "--iterations",
  );
  await runEncode(
    {
      inputs,
      output,
      ...(typeof quality === "string" ? { quality: quality as EncodeQuality } : {}),
      ...(typeof activation === "string" ? { activation: activation as EncodeActivation } : {}),
      ...(depth !== undefined ? { depth } : {}),
      ...(iterations !== undefined ? { iterations } : {}),
      generateMipChain: Boolean(parsed.values["generate-mip-chain"]),
      ...(typeof parsed.values["encoder-bin"] === "string"
        ? { encoderBin: parsed.values["encoder-bin"] }
        : {}),
    },
    runtime.encode,
  );
}

async function inspectCommand(args: string[], runtime: CliRuntime): Promise<void> {
  const parsed = parseCommandArgs(args, {
    options: {
      help: { type: "boolean", short: "h", default: false },
    },
  });
  if (parsed.values.help) {
    runtime.stdout.write(`${USAGE}\n`);
    return;
  }
  const filePath = parsed.positionals[0];
  if (!filePath) {
    fail("inspect requires a .tsnc file path");
  }
  const { runInspect } = await import("./commands/inspect");
  await runInspect(filePath, runtime.stdout);
}

export async function runCli(argv: string[], runtime?: Partial<CliRuntime>): Promise<number> {
  const resolved: CliRuntime = {
    encode: runtime?.encode ?? defaultEncodeRuntime(),
    stdout: runtime?.stdout ?? process.stdout,
    stderr: runtime?.stderr ?? process.stderr,
  };

  const command = argv[0];
  if (!command || command === "-h" || command === "--help" || command === "help") {
    printUsage(resolved);
    return command ? 0 : 1;
  }

  try {
    const rest = argv.slice(1);
    switch (command) {
      case "prepare":
        await prepareCommand(rest);
        return 0;
      case "pack":
        await packCommand(rest);
        return 0;
      case "encode":
        await encodeCommand(rest, resolved);
        return 0;
      case "inspect":
        await inspectCommand(rest, resolved);
        return 0;
      default:
        fail(`unknown command ${command}`);
    }
  } catch (error) {
    if (error instanceof CliError) {
      resolved.stderr.write(`${error.message}\n`);
      return error.exitCode;
    }
    const detail = error instanceof Error ? error.message : String(error);
    resolved.stderr.write(`${detail}\n`);
    return 1;
  }
}

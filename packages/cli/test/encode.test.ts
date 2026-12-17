import { access } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runCli } from "../src/cli.ts";
import { buildEncoderArgs, WINDOWS_ENCODER_MESSAGE } from "../src/encode.ts";
import { tempDir } from "./helpers/glb.ts";

describe("neutex encode", () => {
  it("builds official tsnc_encoder arguments including --force", () => {
    expect(
      buildEncoderArgs({
        inputs: ["a.png", "b.png"],
        output: "out.tsnc",
        quality: "medium",
        depth: 16,
        iterations: 100,
        activation: "GELU",
        generateMipChain: true,
      }),
    ).toEqual([
      "--force",
      "--input",
      "a.png",
      "--input",
      "b.png",
      "--output",
      "out.tsnc",
      "--quality",
      "medium",
      "--depth",
      "16",
      "--iterations",
      "100",
      "--activation",
      "GELU",
      "--generate-mip-chain",
    ]);
  });

  it("does not invoke an encoder on non-Windows and leaves no output file", async () => {
    const dir = await tempDir();
    const output = path.join(dir, "out.tsnc");
    let called = false;
    const chunks: Buffer[] = [];
    const stderr = new (await import("node:stream")).Writable({
      write(chunk, _encoding, callback) {
        chunks.push(Buffer.from(chunk));
        callback();
      },
    });
    const code = await runCli(["encode", "--input", "a.png", "-o", output], {
      encode: {
        platform: "linux",
        execFile: async () => {
          called = true;
          return { stdout: "", stderr: "" };
        },
      },
      stderr,
    });
    expect(code).toBe(2);
    expect(called).toBe(false);
    expect(Buffer.concat(chunks).toString("utf8")).toContain(WINDOWS_ENCODER_MESSAGE.slice(0, 40));
    await expect(access(output)).rejects.toThrow();
  });

  it("on Windows execFiles tsnc_encoder with injectable binary and --force", async () => {
    const calls: Array<{ file: string; args: readonly string[] }> = [];
    const code = await runCli(
      [
        "encode",
        "--input",
        "a.png",
        "--input",
        "b.png",
        "-o",
        "out.tsnc",
        "--quality",
        "high",
        "--depth",
        "32",
        "--iterations",
        "50",
        "--activation",
        "RELU",
        "--generate-mip-chain",
        "--encoder-bin",
        "C:\\tools\\tsnc_encoder.exe",
      ],
      {
        encode: {
          platform: "win32",
          execFile: async (file, args) => {
            calls.push({ file, args });
            return { stdout: "ok\n", stderr: "" };
          },
        },
      },
    );
    expect(code).toBe(0);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.file).toBe("C:\\tools\\tsnc_encoder.exe");
    expect(calls[0]?.args[0]).toBe("--force");
    expect(calls[0]?.args).toContain("--generate-mip-chain");
    expect(calls[0]?.args).toEqual([
      "--force",
      "--input",
      "a.png",
      "--input",
      "b.png",
      "--output",
      "out.tsnc",
      "--quality",
      "high",
      "--depth",
      "32",
      "--iterations",
      "50",
      "--activation",
      "RELU",
      "--generate-mip-chain",
    ]);
  });

  it("defaults the Windows binary name to tsnc_encoder.exe", async () => {
    const calls: string[] = [];
    const code = await runCli(["encode", "--input", "a.png", "-o", "out.tsnc"], {
      encode: {
        platform: "win32",
        execFile: async (file) => {
          calls.push(file);
          return { stdout: "", stderr: "" };
        },
      },
    });
    expect(code).toBe(0);
    expect(calls).toEqual(["tsnc_encoder.exe"]);
  });
});

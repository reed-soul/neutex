import { writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseTsnc } from "@neutex/format";
import { runCli } from "../src/cli.ts";
import { tempDir } from "./helpers/glb.ts";
import { buildTinyTsnc } from "./helpers/tsnc.ts";

describe("neutex inspect", () => {
  it("prints strict-mode bundle fields for a tiny v2 file", async () => {
    const dir = await tempDir();
    const filePath = path.join(dir, "tiny.tsnc");
    const bytes = buildTinyTsnc({ outputCount: 9, hash: 7n });
    await writeFile(filePath, bytes);
    expect(parseTsnc(bytes, { strict: true }).outputChannelCount).toBe(9);

    const chunks: Buffer[] = [];
    const stdout = new (await import("node:stream")).Writable({
      write(chunk, _encoding, callback) {
        chunks.push(Buffer.from(chunk));
        callback();
      },
    });
    const code = await runCli(["inspect", filePath], { stdout });
    expect(code).toBe(0);
    const report = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
      version: number;
      outputChannelCount: number;
      latentCount: number;
      strictValidation: { valid: boolean };
    };
    expect(report.version).toBe(2);
    expect(report.outputChannelCount).toBe(9);
    expect(report.latentCount).toBe(1);
    expect(report.strictValidation.valid).toBe(true);
  });
});

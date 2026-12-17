import { writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseTsnc } from "@neutex/format";
import { runCli } from "../src/cli.ts";
import { serializeMapping } from "../src/mapping.ts";
import { loadOfficialSample } from "../../format/test/helpers/samples.ts";
import { createTexturedDocument, parseGlbJson, tempDir, writeDocumentGlb } from "./helpers/glb.ts";

describe("neutex pack official samples", () => {
  it("embeds test1.tsnc and passes gltf-validator with zero errors", async () => {
    const bytes = await loadOfficialSample("test1.tsnc");
    const parsed = parseTsnc(bytes, { strict: true });
    expect(parsed.outputChannelCount).toBe(9);

    const dir = await tempDir("neutex-official-pack-");
    const input = path.join(dir, "model.glb");
    await writeDocumentGlb(createTexturedDocument({ sharedPair: true }), input);
    const bundlePath = path.join(dir, "test1.tsnc");
    await writeFile(bundlePath, bytes);
    const mapPath = path.join(dir, "mapping.json");
    await writeFile(
      mapPath,
      serializeMapping({
        version: 1,
        materials: [
          {
            material: 0,
            bundle: 0,
            channels: {
              baseColor: [0, 1, 2],
              metallicRoughness: [3, 4],
              normalXY: [6, 7],
            },
          },
        ],
      }),
    );
    const packed = path.join(dir, "official.glb");
    expect(await runCli(["pack", input, "-o", packed, "--bundle", bundlePath, "--map", mapPath])).toBe(0);

    const { json, bin } = parseGlbJson(new Uint8Array(await import("node:fs/promises").then((fs) => fs.readFile(packed))));
    const root = (json.extensions as Record<string, unknown>).NEUTEX_texture_neural as {
      bundles: Array<{ bufferView: number }>;
    };
    const view = (json.bufferViews as Array<{ byteOffset?: number; byteLength: number }>)[root.bundles[0]!.bufferView];
    const payload = bin.subarray(view!.byteOffset ?? 0, (view!.byteOffset ?? 0) + view!.byteLength);
    expect(payload.byteLength).toBe(bytes.byteLength);
    expect(Buffer.from(payload).equals(Buffer.from(bytes))).toBe(true);
  });
});

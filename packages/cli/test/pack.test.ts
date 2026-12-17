import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseTsnc, validateNeutexTextureNeuralExtension } from "@neutex/format";
import { runCli } from "../src/cli.ts";
import { createNeutexIO } from "../src/extension.ts";
import { serializeMapping, type NeutexMapping } from "../src/mapping.ts";
import { createTexturedDocument, parseGlbJson, tempDir, writeDocumentGlb } from "./helpers/glb.ts";
import { buildTinyTsnc } from "./helpers/tsnc.ts";

function mappingForShared(): NeutexMapping {
  return {
    version: 1,
    materials: [
      {
        material: 0,
        name: "MatA",
        bundle: 0,
        channels: {
          baseColor: [0, 1, 2, 3],
          metallicRoughness: [4, 5],
          occlusion: [6],
          normalXY: [7, 8],
        },
      },
      {
        material: 1,
        name: "MatB",
        bundle: 0,
        channels: {
          baseColor: [0, 1, 2, 3],
          metallicRoughness: [4, 5],
          occlusion: [6],
          normalXY: [7, 8],
        },
      },
    ],
  };
}

describe("neutex pack", () => {
  it("embeds a bundle, writes extensionsUsed only, and round-trips payload plus JSON", async () => {
    const dir = await tempDir();
    const input = path.join(dir, "model.glb");
    await writeDocumentGlb(createTexturedDocument({ sharedPair: true }), input);
    const tsnc = buildTinyTsnc({ outputCount: 16, hash: 99n });
    const bundlePath = path.join(dir, "atlas.tsnc");
    const mapPath = path.join(dir, "mapping.json");
    await writeFile(bundlePath, tsnc);
    await writeFile(mapPath, serializeMapping(mappingForShared()));

    const packed = path.join(dir, "packed.glb");
    expect(await runCli(["pack", input, "-o", packed, "--bundle", bundlePath, "--map", mapPath])).toBe(0);

    const packedBytes = new Uint8Array(await readFile(packed));
    const { json, bin } = parseGlbJson(packedBytes);
    expect(json.extensionsUsed).toEqual(["NEUTEX_texture_neural"]);
    expect(json.extensionsRequired).toBeUndefined();

    const root = (json.extensions as Record<string, unknown>).NEUTEX_texture_neural as {
      bundles: Array<Record<string, unknown>>;
    };
    expect(root.bundles).toHaveLength(1);
    expect(root.bundles[0]?.mimeType).toBe("application/octet-stream");
    expect(root.bundles[0]?.uri).toBeUndefined();
    expect(typeof root.bundles[0]?.bufferView).toBe("number");
    expect(root.bundles[0]).not.toHaveProperty("texCoord");

    const bufferViews = json.bufferViews as Array<{ byteOffset?: number; byteLength: number }>;
    const view = bufferViews[root.bundles[0]?.bufferView as number];
    expect(view).toBeDefined();
    const payload = bin.subarray(view?.byteOffset ?? 0, (view?.byteOffset ?? 0) + (view?.byteLength ?? 0));
    expect(Buffer.from(payload).equals(Buffer.from(tsnc))).toBe(true);
    expect(parseTsnc(payload, { strict: true }).outputChannelCount).toBe(16);

    const materials = json.materials as Array<Record<string, unknown>>;
    const materialExt = (materials[0]?.extensions as Record<string, unknown>).NEUTEX_texture_neural as {
      channels: Record<string, unknown>;
    };
    expect(materialExt.channels.baseColor).toEqual([0, 1, 2, 3]);
    expect(materialExt.channels).not.toHaveProperty("baseColorRGB");
    expect(materialExt.channels).not.toHaveProperty("texCoord");
    expect(materialExt.channels).not.toHaveProperty("colorSpace");

    const semantic = validateNeutexTextureNeuralExtension(json, {
      bundles: [parseTsnc(payload, { strict: true })],
    });
    expect(semantic.valid).toBe(true);

    const io = createNeutexIO();
    const again = path.join(dir, "roundtrip.glb");
    const document = await io.read(packed);
    await writeFile(again, await io.writeBinary(document));
    const roundTrip = parseGlbJson(new Uint8Array(await readFile(again)));
    const againRoot = (roundTrip.json.extensions as Record<string, unknown>).NEUTEX_texture_neural as {
      bundles: Array<Record<string, unknown>>;
    };
    const againView = (roundTrip.json.bufferViews as Array<{ byteOffset?: number; byteLength: number }>)[
      againRoot.bundles[0]?.bufferView as number
    ];
    const againPayload = roundTrip.bin.subarray(
      againView?.byteOffset ?? 0,
      (againView?.byteOffset ?? 0) + (againView?.byteLength ?? 0),
    );
    expect(Buffer.from(againPayload).equals(Buffer.from(tsnc))).toBe(true);
    expect(againRoot.bundles[0]?.mimeType).toBe("application/octet-stream");
    expect(roundTrip.json.extensionsUsed).toEqual(["NEUTEX_texture_neural"]);
  });

  it("writes uri bundles without bufferView", async () => {
    const dir = await tempDir();
    const input = path.join(dir, "model.glb");
    await writeDocumentGlb(createTexturedDocument({ sharedPair: true }), input);
    const bundlePath = path.join(dir, "brick.tsnc");
    await writeFile(bundlePath, buildTinyTsnc({ outputCount: 16 }));
    const mapPath = path.join(dir, "mapping.json");
    await writeFile(mapPath, serializeMapping(mappingForShared()));
    const packed = path.join(dir, "packed.glb");
    expect(
      await runCli([
        "pack",
        input,
        "-o",
        packed,
        "--bundle",
        bundlePath,
        "--map",
        mapPath,
        "--storage",
        "uri",
      ]),
    ).toBe(0);
    const { json } = parseGlbJson(new Uint8Array(await readFile(packed)));
    const root = (json.extensions as Record<string, unknown>).NEUTEX_texture_neural as {
      bundles: Array<Record<string, unknown>>;
    };
    expect(root.bundles[0]?.uri).toBe("brick.tsnc");
    expect(root.bundles[0]?.bufferView).toBeUndefined();
    const sidecar = new Uint8Array(await readFile(path.join(dir, "brick.tsnc")));
    expect(parseTsnc(sidecar, { strict: true }).version).toBe(2);
  });

  it("exits non-zero when a mapped semantic lacks a core texture without --required", async () => {
    const dir = await tempDir();
    const input = path.join(dir, "model.glb");
    await writeDocumentGlb(createTexturedDocument({ skipBaseColorOnSecond: true }), input);
    const bundlePath = path.join(dir, "atlas.tsnc");
    await writeFile(bundlePath, buildTinyTsnc({ outputCount: 16 }));
    const mapPath = path.join(dir, "mapping.json");
    await writeFile(
      mapPath,
      serializeMapping({
        version: 1,
        materials: [
          {
            material: 1,
            bundle: 0,
            channels: { baseColor: [0, 1, 2] },
          },
        ],
      }),
    );
    const packed = path.join(dir, "packed.glb");
    const code = await runCli(["pack", input, "-o", packed, "--bundle", bundlePath, "--map", mapPath]);
    expect(code).not.toBe(0);
  });

  it("rejects mapping fields that are not in the schema", async () => {
    const dir = await tempDir();
    const mapPath = path.join(dir, "bad.json");
    await writeFile(
      mapPath,
      JSON.stringify({
        version: 1,
        materials: [
          {
            material: 0,
            bundle: 0,
            channels: { baseColorRGB: [0, 1, 2], texCoord: 0 },
          },
        ],
      }),
    );
    const input = path.join(dir, "model.glb");
    await writeDocumentGlb(createTexturedDocument({ sharedPair: true }), input);
    const bundlePath = path.join(dir, "atlas.tsnc");
    await writeFile(bundlePath, buildTinyTsnc());
    const code = await runCli([
      "pack",
      input,
      "-o",
      path.join(dir, "out.glb"),
      "--bundle",
      bundlePath,
      "--map",
      mapPath,
    ]);
    expect(code).not.toBe(0);
  });

  it("writes extensionsRequired only when --required is passed", async () => {
    const dir = await tempDir();
    const input = path.join(dir, "model.glb");
    await writeDocumentGlb(createTexturedDocument({ sharedPair: true }), input);
    const bundlePath = path.join(dir, "atlas.tsnc");
    await writeFile(bundlePath, buildTinyTsnc({ outputCount: 16 }));
    const mapPath = path.join(dir, "mapping.json");
    await writeFile(mapPath, serializeMapping(mappingForShared()));
    const packed = path.join(dir, "packed.glb");
    expect(
      await runCli(["pack", input, "-o", packed, "--bundle", bundlePath, "--map", mapPath, "--required"]),
    ).toBe(0);
    const { json } = parseGlbJson(new Uint8Array(await readFile(packed)));
    expect(json.extensionsRequired).toEqual(["NEUTEX_texture_neural"]);
  });
});

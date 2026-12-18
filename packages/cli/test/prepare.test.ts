import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runCli } from "../src/cli.ts";
import { parseMapping } from "../src/mapping.ts";
import { createTexturedDocument, tempDir, writeDocumentGlb } from "./helpers/glb.ts";
import { buildTinyTsnc } from "./helpers/tsnc.ts";

describe("neutex prepare", () => {
  it("merges materials that share a texture set and keeps distinct atlases apart", async () => {
    const dir = await tempDir();
    const sharedPath = path.join(dir, "shared.glb");
    const splitPath = path.join(dir, "split.glb");
    await writeDocumentGlb(createTexturedDocument({ sharedPair: true, includeEmissive: true }), sharedPath);
    await writeDocumentGlb(createTexturedDocument({ sharedPair: false, includeEmissive: true }), splitPath);

    const sharedOut = path.join(dir, "shared-out");
    const splitOut = path.join(dir, "split-out");
    expect(await runCli(["prepare", sharedPath, "-o", sharedOut])).toBe(0);
    expect(await runCli(["prepare", splitPath, "-o", splitOut])).toBe(0);

    const sharedMapping = parseMapping(JSON.parse(await readFile(path.join(sharedOut, "mapping.json"), "utf8")));
    const splitMapping = parseMapping(JSON.parse(await readFile(path.join(splitOut, "mapping.json"), "utf8")));

    expect(sharedMapping.materials).toHaveLength(2);
    expect(new Set(sharedMapping.materials.map((entry) => entry.bundle)).size).toBe(1);
    expect(splitMapping.materials).toHaveLength(2);
    expect(new Set(splitMapping.materials.map((entry) => entry.bundle)).size).toBe(2);

    const first = sharedMapping.materials[0];
    expect(first?.channels.baseColor).toEqual([0, 1, 2, 3]);
    expect(first?.channels.metallicRoughness).toEqual([4, 5]);
    expect(first?.channels.occlusion).toEqual([6]);
    expect(first?.channels.normalXY).toEqual([7, 8]);
    expect(first?.channels.emissive).toEqual([9, 10, 11]);
    expect(first?.channels).not.toHaveProperty("texCoord");
    expect(first?.channels).not.toHaveProperty("colorSpace");
    expect(first?.channels).not.toHaveProperty("baseColorRGB");
  });

  it("writes mapping.json that pack accepts", async () => {
    const dir = await tempDir();
    const input = path.join(dir, "model.glb");
    await writeDocumentGlb(createTexturedDocument({ sharedPair: true }), input);
    const prepared = path.join(dir, "prepared");
    expect(await runCli(["prepare", input, "-o", prepared])).toBe(0);

    const mapping = parseMapping(JSON.parse(await readFile(path.join(prepared, "mapping.json"), "utf8")));
    const bundlePath = path.join(dir, "atlas.tsnc");
    await import("node:fs/promises").then(({ writeFile }) =>
      writeFile(bundlePath, buildTinyTsnc({ outputCount: 16 })),
    );

    const packed = path.join(dir, "packed.glb");
    const code = await runCli([
      "pack",
      input,
      "-o",
      packed,
      "--bundle",
      bundlePath,
      "--map",
      path.join(prepared, "mapping.json"),
    ]);
    expect(code).toBe(0);
    expect(mapping.materials[0]?.bundle).toBe(0);
  });
});

import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Document, type Material, NodeIO } from "@gltf-transform/core";
import { png1x1 } from "./png.ts";

export async function tempDir(prefix = "neutex-cli-"): Promise<string> {
  return mkdtemp(path.join(os.tmpdir(), prefix));
}

export function createTexturedDocument(options: {
  sharedPair?: boolean;
  includeNormal?: boolean;
  includeEmissive?: boolean;
  includeOcclusion?: boolean;
  skipBaseColorOnSecond?: boolean;
}): Document {
  const document = new Document();
  document.createBuffer();

  const colorA = document
    .createTexture("colorA")
    .setImage(png1x1(255, 0, 0))
    .setMimeType("image/png");
  const colorB = document
    .createTexture("colorB")
    .setImage(png1x1(0, 255, 0))
    .setMimeType("image/png");
  const orm = document
    .createTexture("orm")
    .setImage(png1x1(10, 20, 30))
    .setMimeType("image/png");
  const normal = document
    .createTexture("normal")
    .setImage(png1x1(128, 128, 255))
    .setMimeType("image/png");
  const emissive = document
    .createTexture("emissive")
    .setImage(png1x1(40, 0, 0))
    .setMimeType("image/png");

  const paint = (material: Material, color: typeof colorA, withExtras: boolean): void => {
    material.setBaseColorTexture(color);
    material.setMetallicRoughnessTexture(orm);
    if (withExtras) {
      if (options.includeOcclusion !== false) {
        material.setOcclusionTexture(orm);
      }
      if (options.includeNormal !== false) {
        material.setNormalTexture(normal);
      }
      if (options.includeEmissive) {
        material.setEmissiveTexture(emissive);
      }
    }
  };

  const matA = document.createMaterial("MatA");
  paint(matA, colorA, true);

  const matB = document.createMaterial("MatB");
  if (options.skipBaseColorOnSecond) {
    matB.setMetallicRoughnessTexture(orm);
  } else if (options.sharedPair) {
    paint(matB, colorA, true);
  } else {
    paint(matB, colorB, true);
  }

  return document;
}

export async function writeDocumentGlb(document: Document, filePath: string): Promise<void> {
  const io = new NodeIO();
  const bytes = await io.writeBinary(document);
  await writeFile(filePath, bytes);
}

export function parseGlbJson(bytes: Uint8Array): {
  json: Record<string, unknown>;
  bin: Uint8Array;
} {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const jsonLength = view.getUint32(12, true);
  const jsonBytes = bytes.subarray(20, 20 + jsonLength);
  const json = JSON.parse(new TextDecoder().decode(jsonBytes).replace(/\0+$/u, "")) as Record<
    string,
    unknown
  >;
  const binHeader = 20 + jsonLength;
  if (binHeader + 8 > bytes.byteLength) {
    return { json, bin: new Uint8Array(0) };
  }
  const binLength = view.getUint32(binHeader, true);
  const bin = bytes.subarray(binHeader + 8, binHeader + 8 + binLength);
  return { json, bin };
}

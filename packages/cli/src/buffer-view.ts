import { fail } from "./errors";

interface JsonDocLike {
  readonly json: {
    readonly bufferViews?: ReadonlyArray<{
      readonly buffer: number;
      readonly byteOffset?: number;
      readonly byteLength: number;
    }>;
    readonly buffers?: ReadonlyArray<{ readonly uri?: string }>;
  };
  readonly resources: Record<string, Uint8Array>;
}

const GLB_RESOURCE = "@glb.bin";

export function readBufferViewBytes(jsonDoc: JsonDocLike, bufferViewIndex: number): Uint8Array {
  const bufferViews = jsonDoc.json.bufferViews;
  if (!bufferViews || bufferViewIndex < 0 || bufferViewIndex >= bufferViews.length) {
    fail(`bufferView ${bufferViewIndex} is out of range`);
  }
  const bufferView = bufferViews[bufferViewIndex];
  if (!bufferView) {
    fail(`bufferView ${bufferViewIndex} is missing`);
  }
  const buffers = jsonDoc.json.buffers;
  const bufferDef = buffers?.[bufferView.buffer];
  if (!bufferDef) {
    fail(`buffer ${bufferView.buffer} referenced by bufferView ${bufferViewIndex} is missing`);
  }
  const resource =
    (bufferDef.uri !== undefined ? jsonDoc.resources[bufferDef.uri] : undefined) ??
    jsonDoc.resources[GLB_RESOURCE] ??
    jsonDoc.resources[Object.keys(jsonDoc.resources)[0] ?? ""];
  if (!resource) {
    fail(`buffer payload for bufferView ${bufferViewIndex} is missing`);
  }
  const offset = bufferView.byteOffset ?? 0;
  const length = bufferView.byteLength;
  if (offset < 0 || length < 0 || offset + length > resource.byteLength) {
    fail(`bufferView ${bufferViewIndex} is out of range of its buffer`);
  }
  return resource.subarray(offset, offset + length);
}

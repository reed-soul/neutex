import { fail } from "./errors";

const GLB_MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;

export function extractGltfJson(bytes: Uint8Array): unknown {
  if (bytes.byteLength >= 12) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (view.getUint32(0, true) === GLB_MAGIC) {
      const jsonLength = view.getUint32(12, true);
      const jsonType = view.getUint32(16, true);
      if (jsonType !== JSON_CHUNK) {
        fail("GLB JSON chunk type is not JSON");
      }
      const jsonStart = 20;
      const jsonEnd = jsonStart + jsonLength;
      if (jsonEnd > bytes.byteLength) {
        fail("GLB JSON chunk exceeds file length");
      }
      const jsonBytes = bytes.subarray(jsonStart, jsonEnd);
      const text = new TextDecoder().decode(jsonBytes).replace(/\0+$/u, "");
      return JSON.parse(text) as unknown;
    }
  }
  const text = new TextDecoder().decode(bytes);
  return JSON.parse(text) as unknown;
}

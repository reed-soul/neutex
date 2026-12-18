import { describe, expect, it } from "vitest";
import { NEUTEX_TEXTURE_NEURAL_EXTENSION } from "@neutex/format";
import { countDecodeCalls, createNeutexGltfPlugin } from "../src/index";

describe("NEUTEX_texture_neural GLTF plugin", () => {
  it("registers under the draft extension name and does not invent schema fields", () => {
    const loader = {
      plugins: [] as unknown[],
      register(callback: (parser: unknown) => unknown) {
        this.plugins.push(callback({ json: { materials: [] } }));
      },
    };
    const pluginFactory = createNeutexGltfPlugin({ forcePath: "fallback" });
    loader.register(pluginFactory as never);
    const plugin = loader.plugins[0] as { name: string };
    expect(plugin.name).toBe(NEUTEX_TEXTURE_NEURAL_EXTENSION);
    expect(JSON.stringify(plugin)).not.toContain("texCoord");
    expect(JSON.stringify(plugin)).not.toContain("colorSpace");
  });

  it("counts decode invocations excluding the function definition", () => {
    const wgsl = `
fn neutexInferOnce() -> mat3x4<f32> { return mat3x4<f32>(); }
fn unused() { let x = neutexInferOnce(); }
`;
    expect(countDecodeCalls(wgsl)).toBe(1);
  });
});

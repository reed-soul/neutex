import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(fileURLToPath(new URL(".", import.meta.url)), "../../..");

function readJson(relativePath: string): unknown {
  return JSON.parse(readFileSync(path.join(repoRoot, relativePath), "utf8")) as unknown;
}

function loadAjv(): Ajv2020 {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  ajv.addSchema(readJson("spec/schema/bundle.NEUTEX_texture_neural.schema.json"));
  ajv.addSchema(readJson("spec/schema/material.NEUTEX_texture_neural.schema.json"));
  ajv.addSchema(readJson("spec/schema/glTF.NEUTEX_texture_neural.schema.json"));
  return ajv;
}

describe("JSON Schema draft 2020-12", () => {
  const ajv = loadAjv();
  const validateRoot = ajv.getSchema("https://neutex.dev/spec/schema/glTF.NEUTEX_texture_neural.schema.json");
  const validateBundle = ajv.getSchema("https://neutex.dev/spec/schema/bundle.NEUTEX_texture_neural.schema.json");
  const validateMaterial = ajv.getSchema(
    "https://neutex.dev/spec/schema/material.NEUTEX_texture_neural.schema.json",
  );

  it("compiles the three extension schemas", () => {
    expect(validateRoot).toBeTypeOf("function");
    expect(validateBundle).toBeTypeOf("function");
    expect(validateMaterial).toBeTypeOf("function");
  });

  it("accepts every valid schema fragment", () => {
    expect(validateRoot?.(readJson("spec/examples/valid/root-bundle-uri.json"))).toBe(true);
    expect(validateRoot?.(readJson("spec/examples/valid/root-bundle-bufferView.json"))).toBe(true);
    expect(validateMaterial?.(readJson("spec/examples/valid/material-normalXY.json"))).toBe(true);
  });

  it("rejects empty bundles with minItems", () => {
    expect(validateRoot?.(readJson("spec/examples/invalid/root-empty-bundles.json"))).toBe(false);
    expect(validateRoot?.errors?.some((error) => error.keyword === "minItems")).toBe(true);
  });

  it("rejects a bundle that has both uri and bufferView with oneOf", () => {
    expect(validateBundle?.(readJson("spec/examples/invalid/bundle-both-uri-and-bufferView.json"))).toBe(false);
    expect(validateBundle?.errors?.some((error) => error.keyword === "oneOf")).toBe(true);
  });

  it("rejects a bundle that has neither uri nor bufferView with oneOf", () => {
    expect(validateBundle?.(readJson("spec/examples/invalid/bundle-neither-uri-nor-bufferView.json"))).toBe(false);
    expect(validateBundle?.errors?.some((error) => error.keyword === "oneOf")).toBe(true);
  });

  it("rejects a bufferView bundle that omits mimeType with required", () => {
    expect(validateBundle?.(readJson("spec/examples/invalid/bundle-bufferView-missing-mimeType.json"))).toBe(
      false,
    );
    expect(validateBundle?.errors?.some((error) => error.keyword === "required")).toBe(true);
  });

  it("rejects a material missing bundle with required", () => {
    expect(validateMaterial?.(readJson("spec/examples/invalid/material-missing-bundle.json"))).toBe(false);
    expect(validateMaterial?.errors?.some((error) => error.keyword === "required")).toBe(true);
  });

  it("rejects a negative channel index with minimum", () => {
    expect(validateMaterial?.(readJson("spec/examples/invalid/material-negative-channel.json"))).toBe(false);
    expect(validateMaterial?.errors?.some((error) => error.keyword === "minimum")).toBe(true);
  });

  it("rejects normalXY and normalXYZ together with not", () => {
    expect(validateMaterial?.(readJson("spec/examples/invalid/material-both-normals.json"))).toBe(false);
    expect(validateMaterial?.errors?.some((error) => error.keyword === "not")).toBe(true);
  });
});

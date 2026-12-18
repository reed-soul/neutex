import { readFileSync } from "node:fs";
import path from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import type { ErrorObject, SchemaObject, ValidateFunction } from "ajv";
import { fail } from "./errors";
import { specSchemaDir } from "./paths";

export interface SchemaValidationFailure {
  readonly path: string;
  readonly errors: readonly ErrorObject[];
}

let cached:
  | {
      validateRoot: ValidateFunction;
      validateBundle: ValidateFunction;
      validateMaterial: ValidateFunction;
    }
  | undefined;

function readSchema(fileName: string): SchemaObject {
  const filePath = path.join(specSchemaDir(), fileName);
  return JSON.parse(readFileSync(filePath, "utf8")) as SchemaObject;
}

function loadValidators(): NonNullable<typeof cached> {
  if (cached) {
    return cached;
  }
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  ajv.addSchema(readSchema("bundle.NEUTEX_texture_neural.schema.json"));
  ajv.addSchema(readSchema("material.NEUTEX_texture_neural.schema.json"));
  ajv.addSchema(readSchema("glTF.NEUTEX_texture_neural.schema.json"));
  const validateRoot = ajv.getSchema("https://neutex.dev/spec/schema/glTF.NEUTEX_texture_neural.schema.json");
  const validateBundle = ajv.getSchema(
    "https://neutex.dev/spec/schema/bundle.NEUTEX_texture_neural.schema.json",
  );
  const validateMaterial = ajv.getSchema(
    "https://neutex.dev/spec/schema/material.NEUTEX_texture_neural.schema.json",
  );
  if (!validateRoot || !validateBundle || !validateMaterial) {
    fail("failed to compile NEUTEX_texture_neural JSON Schema");
  }
  cached = { validateRoot, validateBundle, validateMaterial };
  return cached;
}

function formatErrors(errors: readonly ErrorObject[] | null | undefined): string {
  if (!errors || errors.length === 0) {
    return "unknown schema error";
  }
  return errors
    .map((error) => `${error.instancePath || "/"} ${error.message ?? error.keyword}`)
    .join("; ");
}

export function assertExtensionSchema(document: unknown): void {
  if (typeof document !== "object" || document === null) {
    fail("glTF document is not an object");
  }
  const json = document as Record<string, unknown>;
  const rootExtensions = json.extensions;
  if (typeof rootExtensions !== "object" || rootExtensions === null) {
    fail("packed glTF is missing extensions.NEUTEX_texture_neural");
  }
  const rootExt = (rootExtensions as Record<string, unknown>).NEUTEX_texture_neural;
  const validators = loadValidators();
  if (!validators.validateRoot(rootExt)) {
    fail(`root NEUTEX_texture_neural failed schema: ${formatErrors(validators.validateRoot.errors)}`);
  }
  const bundles = (rootExt as { bundles: unknown[] }).bundles;
  bundles.forEach((bundle, index) => {
    if (!validators.validateBundle(bundle)) {
      fail(`bundles[${index}] failed schema: ${formatErrors(validators.validateBundle.errors)}`);
    }
  });
  const materials = Array.isArray(json.materials) ? json.materials : [];
  materials.forEach((material, index) => {
    if (typeof material !== "object" || material === null) {
      return;
    }
    const extensions = (material as Record<string, unknown>).extensions;
    if (typeof extensions !== "object" || extensions === null) {
      return;
    }
    const materialExt = (extensions as Record<string, unknown>).NEUTEX_texture_neural;
    if (materialExt === undefined) {
      return;
    }
    if (!validators.validateMaterial(materialExt)) {
      fail(
        `materials[${index}].extensions.NEUTEX_texture_neural failed schema: ${formatErrors(validators.validateMaterial.errors)}`,
      );
    }
  });
}

import path from "node:path";
import { fileURLToPath } from "node:url";

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));

export function packageRoot(): string {
  return path.resolve(THIS_DIR, "..");
}

export function repoRoot(): string {
  return path.resolve(THIS_DIR, "../../..");
}

export function specSchemaDir(): string {
  return path.join(repoRoot(), "spec/schema");
}

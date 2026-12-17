import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const ts = require("typescript");

const FORMAT_ENTRY = join(dirname(fileURLToPath(import.meta.url)), "../../format/src/index.ts");

function tryTsUrl(url) {
  const path = fileURLToPath(url);
  if (existsSync(path)) {
    return pathToFileURL(path).href;
  }
  if (!extname(path) && existsSync(`${path}.ts`)) {
    return pathToFileURL(`${path}.ts`).href;
  }
  return undefined;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "@neutex/format") {
    return { url: pathToFileURL(FORMAT_ENTRY).href, shortCircuit: true, format: "module" };
  }
  if (specifier.startsWith(".") || specifier.startsWith("/")) {
    const resolved = new URL(specifier, context.parentURL);
    const tsUrl = tryTsUrl(resolved);
    if (tsUrl) {
      return { url: tsUrl, shortCircuit: true, format: "module" };
    }
  }
  try {
    return await nextResolve(specifier, context);
  } catch (error) {
    // TypeScript emits extensionless subpaths (`ajv/dist/2020`); Node ESM wants `.js`.
    if (typeof specifier === "string" && !specifier.endsWith(".js") && !specifier.endsWith(".json")) {
      try {
        return await nextResolve(`${specifier}.js`, context);
      } catch {
        throw error;
      }
    }
    throw error;
  }
}

export async function load(url, context, nextLoad) {
  if (url.endsWith(".ts")) {
    const source = readFileSync(fileURLToPath(url), "utf8");
    const result = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        esModuleInterop: true,
        isolatedModules: true,
        verbatimModuleSyntax: true,
      },
      fileName: fileURLToPath(url),
    });
    return { format: "module", source: result.outputText, shortCircuit: true };
  }
  return nextLoad(url, context);
}

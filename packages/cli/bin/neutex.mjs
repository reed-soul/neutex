#!/usr/bin/env node
import { register } from "node:module";
import { pathToFileURL } from "node:url";

register(new URL("./ts-loader.mjs", import.meta.url), import.meta.url);
await import(new URL("../src/bin.ts", import.meta.url).href);

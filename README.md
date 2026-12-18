# Neutex

Neutral Web3D and glTF toolchain for neural texture compression.

Neutex is an independent open-source project. It is **not an Intel product**, is not affiliated with Intel Corporation, and is not endorsed or sponsored by Intel. "TSNC" is mentioned only to describe compatibility with Intel's publicly documented `.tsnc` container.

## Compatibility

This repository targets the official Intel TSNC file format as published in [`intel/tsnc`](https://github.com/intel/tsnc) at commit [`36d994ae983f498a7c32dc63e65a80ea7866103b`](https://github.com/intel/tsnc/tree/36d994ae983f498a7c32dc63e65a80ea7866103b).

`@neutex/format` reads **version 2** `.tsnc` files only. Version 1 and version 3 are rejected with `UNSUPPORTED_VERSION`. Validation is stricter than the official C reader: chunks must stay in-bounds and must not overlap, and the default `strict: true` mode requires a packed canonical layout with no trailing bytes.

## This stage

This repository currently ships:

- a pnpm workspace skeleton and GitHub Actions CI
- `@neutex/format`: a pure TypeScript, zero-copy `.tsnc` v2 parser and validator
- `@neutex/webgpu`: capability tiers, official 3-layer MLP math, hardware BC1 and rg32uint software decode
- `@neutex/three`: TSL node materials and a `GLTFLoader` plugin for `NEUTEX_texture_neural`
- `apps/playground`: a Vite demo that compares the two decode paths on procedural geometry
- a **project draft** of the unregistered glTF extension `NEUTEX_texture_neural`

The extension is **not** a multi-vendor `EXT_*` extension, is **not** registered with Khronos, and is **not** an Intel specification.

Out of scope for this stage: `@neutex/cli`, GPU weight swizzling, 256-byte row padding, Zstd, and CRC32. Tier 2 compute-decode cache is detected but not implemented.

Official `.tsnc` sample binaries are **not** stored in git. Tests and CI download them from the pinned Intel commit via `media.githubusercontent.com` and verify sha256.

## Packages

| Package | Role |
| --- | --- |
| [`@neutex/format`](packages/format) | Parse / validate `.tsnc` v2; glTF extension types and semantic checks |
| [`@neutex/webgpu`](packages/webgpu) | WebGPU runtime, CPU reference, WGSL generators |
| [`@neutex/three`](packages/three) | Three.js TSL materials and `GLTFLoader` plugin |
| [`apps/playground`](apps/playground) | Local Vite comparison demo |

## Specification

See [`spec/README.md`](spec/README.md) for `NEUTEX_texture_neural`, [`spec/container-byte-layout.md`](spec/container-byte-layout.md) for the `.tsnc` v2 byte table, and [`spec/fallback.md`](spec/fallback.md) for core-texture fallback rules.

## Development

Requires Node.js `>=20.12` and pnpm `9.15.9`.

```bash
pnpm install
pnpm fetch-samples
pnpm -r typecheck
pnpm test
pnpm --filter @neutex/playground dev
```

WebGPU evidence tests need headless Chrome with SwiftShader Vulkan:

```bash
pnpm -s test:webgpu
```

The first line of that log is `# NEUTEX_EVIDENCE_META commit=<sha> dirty=<true|false>`. Use `pnpm -s` (or `node scripts/run-webgpu-tests.mjs`) so pnpm's script banner does not precede the header.

Playground screenshots written by that command go to a temp directory unless `UPDATE_SCREENSHOTS=1` is set (then they update `docs/delivery/t5-screenshots/`).

Launch flags (do **not** use `--use-angle=swiftshader`):

```
VK_DRIVER_FILES=<chrome>/vk_swiftshader_icd.json
--no-sandbox --enable-unsafe-webgpu --enable-features=Vulkan --use-angle=vulkan
```

## License

MIT. See [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE).

# T-4 delivery contract

This document is the implementation contract for the first Neutex pull request: repository skeleton, `@neutex/format`, and the `NEUTEX_texture_neural` draft.

## Task and output

Deliver a **draft pull request** against the default branch of the public GitHub repository `reed-soul/neutex`. Do not merge the pull request. Do not publish npm packages. Do not send outbound announcement messages.

The pull request must contain:

1. Root open-source files: `LICENSE` (MIT, copyright `reed-soul`, 2026), `NOTICE` (independent project; not Intel; TSNC named only for compatibility; reproduced Intel MIT notice `Copyright (C) 2026 Intel Corporation`), `README.md`, `.gitignore`.
2. pnpm workspace skeleton: root `package.json` (pinned `packageManager`, `engines.node >=20.12`, `typecheck` = `pnpm -r typecheck`, `test` = `vitest run`; **do not** use root `tsc -b --noEmit`), `pnpm-workspace.yaml` (`packages/*`), committed `pnpm-lock.yaml`, `tsconfig.base.json`, `vitest.config.ts`, `.npmrc` that keeps dependencies un-hoisted.
3. `.github/workflows/ci.yml`: Node 20 and 22, `pnpm install --frozen-lockfile`, `pnpm -r typecheck`, download and sha256-verify official samples with cache, `pnpm test`.
4. `packages/format` (`@neutex/format`): TypeScript sources, types, `test/`, `typecheck: tsc --noEmit`, zero runtime dependencies, browser and Node.
5. `spec/`: extension prose, container byte table, fallback rules, JSON Schema draft 2020-12, legal and illegal examples.
6. `docs/delivery/{contract,research,evidence,status}.md`. `status.md` and `evidence.md` must not hard-code perishable GitHub Actions run URLs.

## Boundaries

- Neutral names for the repository, packages, glTF extension, TypeScript types, and MIME type. Do not use `tsnc` or `intel` as a repository, package, or extension name. File-format magic `TSNC` and parser constants that describe the on-disk format are allowed.
- Do not use the historical Intel-shaped glTF extension identifier, the version-1 companion container suffix, or a vendor MIME subtype built from the Intel format name.
- Pure TypeScript parser for official `.tsnc` v2. No C++ bridge, no native build, no version-1 companion container. Only `version === 2`.
- Zero-copy `Uint8Array` views must share the input `ArrayBuffer` and preserve host `byteOffset`. Do not export typed views over odd FP16 offsets. Provide copy `decodeWeights()` / `decodeBiases()` in disk column-major order.
- Out of scope: `@neutex/webgpu`, `@neutex/three`, playground, `@neutex/cli`, GPU swizzle, 256-byte row padding, Zstd, CRC32.
- Official sample binaries are not committed. Tests and CI download from `intel/tsnc` commit `36d994ae983f498a7c32dc63e65a80ea7866103b` via `media.githubusercontent.com` (not `raw.githubusercontent.com`, which returns Git LFS pointers) and verify sha256.
- Do not import NVIDIA RTXNTC code or GameTechDev sample art.

## Official `.tsnc` v2 layout

Little-endian, packed, absolute offsets, no trailer, no checksum. Header `hash` is identity only.

See `spec/container-byte-layout.md` for the byte table. Latent `format` follows `tsnc_texture.h` (`0 = BC1`, `1 = UNCOMPRESSED`), which **corrects** `file_format.md` §10.3.

Default `strict: true` rejects non-canonical packing (`NON_CANONICAL_LAYOUT`) and unused tail bytes (`TRAILING_BYTES`). `strict: false` records those as warnings and still uses `network_offset` / `latent_offsets`.

### Official sample oracles

- `test1.tsnc`: 27,963,545 B, sha256 `af182671ec5dde2d54191a4ae42a8e6038ba5f5025989b209725ea645289a0fc`, `version=2`, `hash=3802940404160753131n` (`0x34C6C22613FB6DEBn`), `network_offset=57`, `n_latents=4`, `latent_offsets=[1377, 11186223, 22371069, 25167307]`, 3 layers FLOAT16 RELU, `16×12 (192/16)`, `16×16 (256/16)`, `9×16 (144/9)`, `outputChannelCount=9`, `outputTextureCount=3`, latents 0,1 = 4096² / 13 mips / 11184824 B / format 0, latents 2,3 = 2048² / 12 mips / 2796216 B / format 0, last chunk end `=== 27963545`.
- `test2.tsnc`: 27,965,817 B, sha256 `8cf1732b23e9d5177db2e410aa1a9d79485ef417858e433c4abd2cfa88eca3fd`, `hash=16941877233831113958n` (`0xEB1DA3950EC7F4E6n`), `network_offset=57`, `n_latents=4`, `latent_offsets=[3649, 11188495, 22373341, 25169579]`, layers `32×12 (384/32)`, `32×32 (1024/32)`, `9×32 (288/9)`, same latent geometry, last chunk end `=== 27965817`.

## `@neutex/format` stable API

`as const` objects plus union types. No `const enum`.

- Constants: `TSNC_MAGIC_BYTES`, `TSNC_FORMAT_VERSION_V2`, `TsncValueType`, `TsncActivation`, `TsncLatentFormat`
- Errors: `NeutexFormatErrorCode`, `NeutexFormatError`
- Functions: `parseTsnc`, `validateTsnc`, `isTsnc`, `computeBC1MipMetrics`
- Types: `TsncParseOptions`, `TsncWarning`, `TsncValidationResult`, `TsncBundle`, `TsncNetwork`, `TsncLayer`, `TsncLatent`, `TsncMip`
- glTF: `NeutexTextureNeuralRoot`, `NeutexTextureNeuralBundle`, `NeutexTextureNeuralMaterial`, `NeutexTextureNeuralChannels`, `validateNeutexTextureNeuralExtension`

Synchronous, zero runtime dependencies, browser and Node.

## Done when

All twelve evidence items in `docs/delivery/evidence.md` are present: public repo files, draft PR, typecheck, tests, malformed coverage, official field dumps and sha256, zero-copy tests, no committed `.tsnc`, JSON Schema tests, neutral-name scan, green CI (without a hard-coded run URL), delivery docs, and export inventory.

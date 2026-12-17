# T-4 research notes

Sources inspected while implementing this draft (2026-12-17):

- `intel/tsnc` commit `36d994ae983f498a7c32dc63e65a80ea7866103b`
  - `docs/programming_guide/file_format.md`
  - `include/host/tsnc_shared/tsnc_file_format.h`
  - `include/host/tsnc_shared/tsnc_texture.h`
  - `include/host/tsnc_shared/tsnc_texture_bundle.h`
  - `source/tsnc_shared/tsnc_texture_bundle.cpp`
  - `LICENSE.txt` (MIT, `Copyright (C) 2026 Intel Corporation`)
- Khronos glTF 2.0 extension schema conventions (`KHR_texture_basisu`, `KHR_materials_variants`)
- pnpm workspace docs, Vitest 3 config, Ajv 8 `Ajv2020` draft 2020-12

## Format facts that override the programming guide

| Topic | Fact | Why it matters |
| --- | --- | --- |
| Latent `format` | Header enum is `BC1=0`, `UNCOMPRESSED=1` | `file_format.md` §10.3 swaps the names. Official samples store `0` on BC1 latents. |
| `valuesType` | FLOAT32=0, FLOAT16=1. UINT8=2 is defined on the enum but `isValidValueFormat` rejects it | Parser rejects `2` with `INVALID_ENUM`. |
| Activation | RELU=0, SILU=1, GELU=2 only | No leaky-ReLU / linear. |
| Weights | Column-major, `index = c * (weightCount/inputCount) + r` | v2 `weightCount`/`biasCount` may include padding. |
| Hash | Read, never checksummed | Exposed as `bigint`. |
| Trailer | None | Last chunk end should equal `byteLength` in the canonical layout. |
| Alignment | None | Multi-byte fields are unaligned. Official FP16 weights in `test1.tsnc` start at odd offset `79`. |
| UNCOMPRESSED latents | SDK asserts BC1 when computing mip offsets; no sample; no bytes-per-texel | Parser returns `UNSUPPORTED_LATENT_FORMAT`. |
| Official reader | Continues sequentially after the header instead of seeking to `network_offset`; no overlap or trailing-byte checks | Neutex is stricter and always seeks. |
| Samples | Git LFS, ~28 MB each | `raw.githubusercontent.com` returns pointer text. CI uses `media.githubusercontent.com`. |

## Sample mip sizes

`tsncTextureGetMaximumMipLevelsForResolution` is `floor(log2(max(w,h)))+1`. BC1 mip `m` uses `ceil(dim/4)` blocks of 8 bytes. That yields 11,184,824 bytes for 4096² with 13 mips and 2,796,216 bytes for 2048² with 12 mips, matching the oracles.

## glTF draft choices

- Vendor prefix `NEUTEX_` rather than `EXT_` (reserved for multi-vendor Khronos extensions).
- Bundles live on the glTF root; channel maps live on materials.
- No extra fallback field: degrade through existing core texture slots (`spec/fallback.md`).
- JSON Schema draft 2020-12 with `Ajv2020`. Semantic checks cover index ranges and used-vs-required fallback rules that Schema cannot express.

## Tooling

- Root `tsc -b --noEmit` is avoided (`TS6310` when there is no solution-style build). Each package runs `tsc --noEmit`; the root script is `pnpm -r typecheck`.
- pnpm 9.15.9 is pinned so `.npmrc` hoist settings still apply (pnpm 11 moved those keys to `pnpm-workspace.yaml`).
- `@neutex/format` has zero runtime dependencies. `ajv` and `vitest` are development-only.

# T-4 evidence

Local commands were run on 2026-12-17 against branch `cursor/neutex-format-skeleton-3a77`. This file records commands, exit codes, and conclusions. It does **not** pin perishable GitHub Actions run URLs.

## 1. Public repository and draft PR

- Repository: https://github.com/reed-soul/neutex (public)
- Default branch: `master`
- Feature branch files include `LICENSE`, `NOTICE`, `README.md`, `.gitignore`
- Draft pull request: see `docs/delivery/status.md`
- Not merged

## 2. Typecheck

Command:

```bash
pnpm -r typecheck
```

Output:

```
> @neutex/format@0.0.0 typecheck /workspace/packages/format
> tsc --noEmit
```

Exit code: `0`

## 3. Tests

Command:

```bash
pnpm test
```

Result: Vitest v3.2.7 — **9 files, 44 tests, all passed**, exit code `0`.

Coverage includes `@neutex/format` unit tests, official sample field oracles, malformed inputs, zero-copy, JSON Schema (`Ajv2020`), semantic extension checks, neutral-name scan, and committed-binary scan.

## 4. Malformed / boundary coverage

`packages/format/test/parse.malformed.test.ts` (17 tests, passed) covers:

- truncated buffers (`BUFFER_TOO_SMALL`)
- invalid magic (`INVALID_MAGIC`)
- version 1 and version 3 (`UNSUPPORTED_VERSION`)
- `n_latents > 4` (`INVALID_COUNT`)
- `n_layers` 0 and > 3 (`INVALID_COUNT`)
- illegal `valuesType` including `2` (`INVALID_ENUM`)
- illegal activation (`INVALID_ENUM`)
- illegal latent format (`INVALID_ENUM`)
- uncompressed latent (`UNSUPPORTED_LATENT_FORMAT`)
- illegal mip count (`INVALID_MIP_COUNT`)
- chunk overflow (`CHUNK_OUT_OF_BOUNDS`)
- overlapping latents (`CHUNK_OVERLAP`)
- non-canonical layout: `strict: true` error / `strict: false` warning
- trailing bytes: `strict: true` error / `strict: false` warning
- parse from a non-zero host `byteOffset` view

## 5. Official samples

`pnpm fetch-samples` (media host, pinned commit `36d994ae983f498a7c32dc63e65a80ea7866103b`):

```
test1.tsnc: bytes=27963545 expected=27963545 sha256=af182671ec5dde2d54191a4ae42a8e6038ba5f5025989b209725ea645289a0fc OK
test2.tsnc: bytes=27965817 expected=27965817 sha256=8cf1732b23e9d5177db2e410aa1a9d79485ef417858e433c4abd2cfa88eca3fd OK
official sample sha256 verification passed
```

`sha256sum` of the cached files matches the catalog. Field dumps from `packages/format/test/parse.samples.test.ts` match the contract oracles (`hash`, `network_offset`, `latent_offsets`, layer `width×height (weightCount/biasCount)`, `outputChannelCount=9`, `outputTextureCount=3`, latent geometry, last chunk end, zero trailing bytes).

## 6. Zero-copy

`packages/format/test/zerocopy.test.ts` (3 tests, passed) asserts `latent.data`, `mip.data`, `layer.weightBytes`, and `layer.biasBytes` share the input `ArrayBuffer`, preserve host `byteOffset`, and that `decodeWeights()` / `decodeBiases()` return copies. Official `test1.tsnc` first weight payload starts at odd file offset `79`.

## 7. No committed `.tsnc` files

```bash
git ls-files '*.tsnc'
```

Output: empty. CI repeats this check. Samples live only in gitignored `.cache/tsnc-samples/`.

## 8. JSON Schema and semantic checks

- `packages/format/test/schema.test.ts` (8 tests, passed): compiles the three draft 2020-12 schemas with `Ajv2020` `{ allErrors: true, strict: true }`, accepts legal fragments, and asserts failing keywords (`minItems`, `oneOf`, `required`, `minimum`, `not`).
- `packages/format/test/extension.semantic.test.ts` (7 tests, passed): bundle index range, channel index range, mutually exclusive normals, used-vs-required fallback, missing `extensionsUsed`.

## 9. Neutral naming scan

`packages/format/test/naming.scan.test.ts` passed (0 hits). Equivalent git scan (tokens concatenated at runtime):

```bash
A=$(printf '%s' 'EXT_texture_'; printf '%s' 'tsnc')
B=$(printf '%s' '.tsnc'; printf '%s' 'b')
C=$(printf '%s' 'vnd.'; printf '%s' 'tsnc')
git grep -n -E "$A|$B|$C" || echo "neutral-name-scan: 0 hits"
```

Output: `neutral-name-scan: 0 hits`

## 10. GitHub Actions

Workflow: `.github/workflows/ci.yml` (Node 20 and 22 matrix: frozen lockfile, recursive typecheck, cached sample download + sha256, `pnpm test`). Conclusion lives in `docs/delivery/status.md` once the draft PR checks complete. No run URL is recorded here.

## 11. Delivery docs

This directory contains `contract.md`, `research.md`, `evidence.md`, and `status.md`.

## 12. Export inventory

`packages/format/src/index.ts` and `packages/format/test/exports.test.ts` cover:

| Kind | Names |
| --- | --- |
| Constants | `TSNC_MAGIC_BYTES`, `TSNC_FORMAT_VERSION_V2`, `TsncValueType`, `TsncActivation`, `TsncLatentFormat`, `NEUTEX_TEXTURE_NEURAL_EXTENSION` |
| Errors | `NeutexFormatErrorCode`, `NeutexFormatError` |
| Functions | `parseTsnc`, `validateTsnc`, `isTsnc`, `computeBC1MipMetrics`, `validateNeutexTextureNeuralExtension` |
| Types | `TsncParseOptions`, `TsncWarning`, `TsncValidationResult`, `TsncBundle`, `TsncNetwork`, `TsncLayer`, `TsncLatent`, `TsncMip`, `NeutexTextureNeuralRoot`, `NeutexTextureNeuralBundle`, `NeutexTextureNeuralMaterial`, `NeutexTextureNeuralChannels` |

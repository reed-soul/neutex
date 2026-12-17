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

Result: Vitest v3.2.7 — **9 files, 50 tests, all passed**, exit code `0`.

Coverage includes `@neutex/format` unit tests, official sample field oracles (magic, first/last weights and biases, latent `shiftX`/`shiftY`/`sampler`/`mipCount`), malformed inputs, zero-copy (including host `byteOffset` and bundle/network views), JSON Schema (`Ajv2020`, including `bufferView` missing `mimeType`), semantic extension checks (`CHANNEL_RANGE_UNCHECKED`), neutral-name scan, and committed-binary scan (git or tree walk).

## 4. Malformed / boundary coverage

`packages/format/test/parse.malformed.test.ts` (18 tests, passed) covers:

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
- parse from a non-zero host `byteOffset` view (bundle `bytes`/`buffer`/`byteOffset` preserved)
- last-layer output count not a multiple of 3 is **accepted**; `outputTextureCount` is `null`

## 5. Official samples

`pnpm fetch-samples` (media host, pinned commit `36d994ae983f498a7c32dc63e65a80ea7866103b`):

```
test1.tsnc: bytes=27963545 expected=27963545 sha256=af182671ec5dde2d54191a4ae42a8e6038ba5f5025989b209725ea645289a0fc OK
test2.tsnc: bytes=27965817 expected=27965817 sha256=8cf1732b23e9d5177db2e410aa1a9d79485ef417858e433c4abd2cfa88eca3fd OK
official sample sha256 verification passed
```

Dumps below come from `dumpBundle()` in `packages/format/test/helpers/dump.ts` (magic, per-layer first/last decoded weights and biases, per-latent `shiftX`/`shiftY`/`sampler`/`mipCount`). Tests pin the same numbers.

### test1.tsnc dump

```json
{
  "magic": "TSNC",
  "byteOffset": 0,
  "byteLength": 27963545,
  "version": 2,
  "hash": "3802940404160753131n",
  "hashHex": "0x34C6C22613FB6DEBn",
  "networkOffset": 57,
  "nLatents": 4,
  "latentOffsets": [1377, 11186223, 22371069, 25167307],
  "layerCount": 3,
  "valueType": 1,
  "bytesPerValue": 2,
  "activation": 0,
  "networkInputCount": 12,
  "networkOutputCount": 9,
  "layers": [
    {
      "outputCount": 16,
      "inputCount": 12,
      "weightCount": 192,
      "biasCount": 16,
      "weightColumnStride": 16,
      "weightOffset": 79,
      "biasOffset": 463,
      "weightsFirst": -1.6591796875,
      "weightsLast": 0.55859375,
      "biasesFirst": 0.85693359375,
      "biasesLast": 2.013671875
    },
    {
      "outputCount": 16,
      "inputCount": 16,
      "weightCount": 256,
      "biasCount": 16,
      "weightColumnStride": 16,
      "weightOffset": 511,
      "biasOffset": 1023,
      "weightsFirst": -0.185791015625,
      "weightsLast": 0.1279296875,
      "biasesFirst": -0.7333984375,
      "biasesLast": 0.58740234375
    },
    {
      "outputCount": 9,
      "inputCount": 16,
      "weightCount": 144,
      "biasCount": 9,
      "weightColumnStride": 9,
      "weightOffset": 1071,
      "biasOffset": 1359,
      "weightsFirst": 0.08184814453125,
      "weightsLast": 0,
      "biasesFirst": 1.8447265625,
      "biasesLast": -0.00010842084884643555
    }
  ],
  "outputChannelCount": 9,
  "outputTextureCount": 3,
  "latents": [
    {
      "width": 4096,
      "height": 4096,
      "mipCount": 13,
      "shiftX": 32766,
      "shiftY": 12,
      "sampler": 0,
      "pixelDataSize": 11184824,
      "format": 0,
      "dataOffset": 1399
    },
    {
      "width": 4096,
      "height": 4096,
      "mipCount": 13,
      "shiftX": 0,
      "shiftY": 591236320,
      "sampler": 0,
      "pixelDataSize": 11184824,
      "format": 0,
      "dataOffset": 11186245
    },
    {
      "width": 2048,
      "height": 2048,
      "mipCount": 12,
      "shiftX": 32,
      "shiftY": 2608,
      "sampler": 0,
      "pixelDataSize": 2796216,
      "format": 0,
      "dataOffset": 22371091
    },
    {
      "width": 2048,
      "height": 2048,
      "mipCount": 12,
      "shiftX": 0,
      "shiftY": 0,
      "sampler": 0,
      "pixelDataSize": 2796216,
      "format": 0,
      "dataOffset": 25167329
    }
  ],
  "lastChunkEnd": 27963545,
  "trailingBytes": 0
}
```

### test2.tsnc dump

```json
{
  "magic": "TSNC",
  "byteOffset": 0,
  "byteLength": 27965817,
  "version": 2,
  "hash": "16941877233831113958n",
  "hashHex": "0xEB1DA3950EC7F4E6n",
  "networkOffset": 57,
  "nLatents": 4,
  "latentOffsets": [3649, 11188495, 22373341, 25169579],
  "layerCount": 3,
  "valueType": 1,
  "bytesPerValue": 2,
  "activation": 0,
  "networkInputCount": 12,
  "networkOutputCount": 9,
  "layers": [
    {
      "outputCount": 32,
      "inputCount": 12,
      "weightCount": 384,
      "biasCount": 32,
      "weightColumnStride": 32,
      "weightOffset": 79,
      "biasOffset": 847,
      "weightsFirst": -1.1025390625,
      "weightsLast": -1.5146484375,
      "biasesFirst": 1.974609375,
      "biasesLast": 2.89453125
    },
    {
      "outputCount": 32,
      "inputCount": 32,
      "weightCount": 1024,
      "biasCount": 32,
      "weightColumnStride": 32,
      "weightOffset": 927,
      "biasOffset": 2975,
      "weightsFirst": -0.19140625,
      "weightsLast": 0.348388671875,
      "biasesFirst": -0.268798828125,
      "biasesLast": 0.853515625
    },
    {
      "outputCount": 9,
      "inputCount": 32,
      "weightCount": 288,
      "biasCount": 9,
      "weightColumnStride": 9,
      "weightOffset": 3055,
      "biasOffset": 3631,
      "weightsFirst": 0.21923828125,
      "weightsLast": 0,
      "biasesFirst": 0.69189453125,
      "biasesLast": -0.00007611513137817383
    }
  ],
  "outputChannelCount": 9,
  "outputTextureCount": 3,
  "latents": [
    {
      "width": 4096,
      "height": 4096,
      "mipCount": 13,
      "shiftX": 32766,
      "shiftY": 12,
      "sampler": 0,
      "pixelDataSize": 11184824,
      "format": 0,
      "dataOffset": 3671
    },
    {
      "width": 4096,
      "height": 4096,
      "mipCount": 13,
      "shiftX": 0,
      "shiftY": 591236320,
      "sampler": 0,
      "pixelDataSize": 11184824,
      "format": 0,
      "dataOffset": 11188517
    },
    {
      "width": 2048,
      "height": 2048,
      "mipCount": 12,
      "shiftX": 183,
      "shiftY": 2608,
      "sampler": 0,
      "pixelDataSize": 2796216,
      "format": 0,
      "dataOffset": 22373363
    },
    {
      "width": 2048,
      "height": 2048,
      "mipCount": 12,
      "shiftX": 0,
      "shiftY": 0,
      "sampler": 0,
      "pixelDataSize": 2796216,
      "format": 0,
      "dataOffset": 25169601
    }
  ],
  "lastChunkEnd": 27965817,
  "trailingBytes": 0
}
```

## 6. Zero-copy

`packages/format/test/zerocopy.test.ts` (3 tests, passed) asserts `bundle.bytes`, `bundle.network.bytes`, `latent.data`, `mip.data`, `layer.weightBytes`, and `layer.biasBytes` share the input `ArrayBuffer`, preserve host `byteOffset` (including non-zero views), and that `decodeWeights()` / `decodeBiases()` return copies. Official `test1.tsnc` first weight payload starts at odd file offset `79`.

## 7. No committed `.tsnc` files

When `.git` is present:

```bash
git ls-files '*.tsnc'
```

Output: empty. When `.git` is absent (source tarball), `repo-binaries.test.ts` walks the tree and skips `node_modules` and `.cache`. Samples live only in gitignored `.cache/tsnc-samples/`.

## 8. JSON Schema and semantic checks

- `packages/format/test/schema.test.ts` (9 tests, passed): compiles the three draft 2020-12 schemas with `Ajv2020` `{ allErrors: true, strict: true }`, accepts legal fragments, and asserts failing keywords (`minItems`, `oneOf`, `required`, `minimum`, `not`). `bufferView` without `mimeType` is rejected with keyword `required`.
- `packages/format/test/extension.semantic.test.ts`: bundle index range, channel index range, mutually exclusive normals, used-vs-required fallback, missing `extensionsUsed`, and `CHANNEL_RANGE_UNCHECKED` whenever `outputChannelCount` cannot be resolved (including `options.bundles = [{}]`).

## 9. Neutral naming scan

`packages/format/test/naming.scan.test.ts` passed (0 hits outside the delivery contract). `docs/delivery/contract.md` is the 108-line verbatim final contract (sha256 `519b9cbd87caf46bfeb64ca8b57199cabbe094cbbc7d219a2944bf39c7dce1d3`) and therefore names the scan targets; the walker skips that one file. Remaining tracked files have 0 hits for the concatenated tokens.

## 10. GitHub Actions

Workflow: `.github/workflows/ci.yml` (Node 20 and 22 matrix: frozen lockfile, recursive typecheck, cached sample download + sha256, `pnpm test`). Both matrix legs succeeded on the self-check patch. No run URL is recorded here. See `docs/delivery/status.md`.

## 11. Delivery docs

This directory contains `contract.md` (108-line final contract text, sha256 `519b9cbd87caf46bfeb64ca8b57199cabbe094cbbc7d219a2944bf39c7dce1d3`), `research.md`, `evidence.md`, and `status.md`.

## 12. Export inventory

`packages/format/src/index.ts` and `packages/format/test/exports.test.ts` cover:

| Kind | Names |
| --- | --- |
| Constants | `TSNC_MAGIC_BYTES`, `TSNC_FORMAT_VERSION_V2`, `TsncValueType`, `TsncActivation`, `TsncLatentFormat`, `NEUTEX_TEXTURE_NEURAL_EXTENSION` |
| Errors | `NeutexFormatErrorCode`, `NeutexFormatError` |
| Functions | `parseTsnc`, `validateTsnc`, `isTsnc`, `computeBC1MipMetrics`, `validateNeutexTextureNeuralExtension` |
| Types | `TsncParseOptions`, `TsncWarning`, `TsncValidationResult`, `TsncBundle` (`bytes`/`buffer`/`byteOffset`/`byteLength`, `outputTextureCount: number \| null`), `TsncNetwork` (`valueType`, `bytesPerValue`, `inputCount`, `outputCount`, `bytes`), `TsncLayer` (`weightOffset`, `biasOffset`), `TsncLatent` (`dataOffset`), `TsncMip`, `NeutexTextureNeuralRoot`, `NeutexTextureNeuralBundle`, `NeutexTextureNeuralMaterial`, `NeutexTextureNeuralChannels` |

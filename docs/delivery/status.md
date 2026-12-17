# T-4 status

- Repository: https://github.com/reed-soul/neutex (public)
- Branch: `cursor/neutex-format-skeleton-3a77`
- Pull request: https://github.com/reed-soul/neutex/pull/1 (**draft, not merged**)
- HEAD: the tip of `cursor/neutex-format-skeleton-3a77` on the draft PR (do not treat a SHA in this file as frozen)
- npm publish: not done (out of scope)
- Merge: not done (out of scope)

## CI

Workflow: `.github/workflows/ci.yml`

Required checks on the draft PR:

1. Node 20: `pnpm install --frozen-lockfile` → `pnpm -r typecheck` → cached official sample download + sha256 → `pnpm test`
2. Node 22: same

After the self-check patch on this draft, both Node 20 and Node 22 are expected green. Do not treat a single Actions run URL as part of this document. The draft PR checks are the source of truth.

## This round (self-check patch)

Closed four blockers and three polish items on the same draft PR:

1. Stable exports: `TsncBundle.bytes/buffer/byteOffset`, `TsncNetwork.valueType/bytesPerValue/inputCount/outputCount/bytes`, layer `weightOffset/biasOffset`, latent `dataOffset`, `outputTextureCount: number | null` (legal v2 files with a last-layer width not divisible by 3 parse; they are not rejected).
2. Official `test1.tsnc` / `test2.tsnc` assertions and dumps now include magic `TSNC`, first/last decoded weights and biases per layer, and each latent's `shiftX` / `shiftY` / `sampler` / `mipCount`.
3. `docs/delivery/contract.md` restored to the final contract text (all 12 DONE WHEN items, validation rules, stable export list, glTF rules). Neutral-name scan skips that file because it names the forbidden tokens as scan targets.
4. `bufferView` bundles require `mimeType` in Schema, spec prose, valid examples, and a new invalid example asserted with Ajv keyword `required`.
5. `repo-binaries.test.ts` walks the tree when `.git` is absent (skips `node_modules` and `.cache`).
6. `validateNeutexTextureNeuralExtension` emits `CHANNEL_RANGE_UNCHECKED` when channel range cannot be checked because `outputChannelCount` is unknown and `options.bundles` was not passed.

## Scope shipped in this draft

- MIT license and Intel-attribution NOTICE
- pnpm workspace + Vitest + GitHub Actions
- `@neutex/format` zero-copy `.tsnc` v2 parser/validator
- `NEUTEX_texture_neural` unregistered draft (prose, byte layout, fallback, JSON Schema, examples)

## Out of scope (later tasks)

`@neutex/webgpu`, `@neutex/three`, playground, `@neutex/cli`.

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

Both Node 20 and Node 22 succeeded on this draft. Do not treat a single Actions run URL as part of this document. The draft PR checks are the source of truth.

## This round (verbatim contract + warning)

1. `docs/delivery/contract.md` is the 108-line final contract text (sha256 `519b9cbd87caf46bfeb64ca8b57199cabbe094cbbc7d219a2944bf39c7dce1d3`). Neutral-name scan skips that file because it names the forbidden tokens as scan targets.
2. `CHANNEL_RANGE_UNCHECKED` fires whenever `outputChannelCount` cannot be resolved for the referenced bundle, including `options.bundles = [{}]`.

## Scope shipped in this draft

- MIT license and Intel-attribution NOTICE
- pnpm workspace + Vitest + GitHub Actions
- `@neutex/format` zero-copy `.tsnc` v2 parser/validator
- `NEUTEX_texture_neural` unregistered draft (prose, byte layout, fallback, JSON Schema, examples)

## Out of scope (later tasks)

`@neutex/webgpu`, `@neutex/three`, playground, `@neutex/cli`.

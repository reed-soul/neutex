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

Do not treat a single Actions run URL as part of this document. After this status file is committed, the draft PR checks are the source of truth for green/red.

## Scope shipped in this draft

- MIT license and Intel-attribution NOTICE
- pnpm workspace + Vitest + GitHub Actions
- `@neutex/format` zero-copy `.tsnc` v2 parser/validator
- `NEUTEX_texture_neural` unregistered draft (prose, byte layout, fallback, JSON Schema, examples)

## Out of scope (later tasks)

`@neutex/webgpu`, `@neutex/three`, playground, `@neutex/cli`.

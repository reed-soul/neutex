# T-4 status

- Repository: https://github.com/reed-soul/neutex
- Branch: `cursor/neutex-format-skeleton-3a77`
- Pull request: **draft, not merged** (URL filled after `ManagePullRequest`)
- HEAD: *(filled after push)*
- npm publish: not done (out of scope)
- Merge: not done (out of scope)

## CI

Workflow file: `.github/workflows/ci.yml`

Required checks:

1. Node 20: install with frozen lockfile, recursive typecheck, sample download + sha256, `pnpm test`
2. Node 22: same

Do not treat a single Actions run URL as part of this document. After the draft PR is open, the conclusion is: checks pending, then green or failing as reported on the pull request.

## Scope shipped in this draft

- MIT license and Intel-attribution NOTICE
- pnpm workspace + Vitest + GitHub Actions
- `@neutex/format` zero-copy `.tsnc` v2 parser/validator
- `NEUTEX_texture_neural` unregistered draft (prose, byte layout, fallback, JSON Schema, examples)

## Out of scope (later tasks)

`@neutex/webgpu`, `@neutex/three`, playground, `@neutex/cli`.

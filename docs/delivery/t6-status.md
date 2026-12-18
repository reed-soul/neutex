# T-6 状态

- 仓库：https://github.com/reed-soul/neutex
- 分支：`cursor/neutex-cli-encoder-prototype-3b59`
- Pull request：https://github.com/reed-soul/neutex/pull/3（ready for review；**不自行合并**）
- npm publish：未做（范围外）
- 合并：未做（范围外）

## 当前状态

**完成（B1/B2 已修）。** t6 日志绑定祖先 `b7b3584393c1288db57dda074f5f8be90dc77c22`。本提交仅改 `docs/delivery/**`。`docs/delivery/t5-*` 与 `cbb6318` 一致。

| 块 | 状态 |
| --- | --- |
| `@neutex/cli` prepare / pack / encode / inspect | 完成 |
| Linux 单测 + 门禁回归 | 完成：22 files / 105 tests（含 `verify-evidence-sha` 19 例） |
| 官方 `test1.tsnc` / `test2.tsnc` 各自 `neutex pack` | 完成：gltf-validator `numErrors=0` |
| 非 Windows `encode` exit 2 | 完成 |
| 原型 official round-trip | 完成：test1/test2 `identical=True delta=0` |
| 严格证据门禁 | 完成：白名单 + `dirty=true` 拦截 + squash 归档豁免（活跃 track 不豁免） |
| `t5-*` 相对 master | 零 diff |
| PR | https://github.com/reed-soul/neutex/pull/3 |
| CI Node 20 / 22 | 推送本提交后以 GitHub Actions 为准 |

## 已知局限

- 官方 `tsnc_encoder` 不能在 Linux/macOS 运行；CLI 拒绝而非模拟。
- 原型仅 64²、1 mip、1 latent、NumPy CPU。
- `neutex` bin 不在仓库根 `node_modules/.bin`。仓库内用 `node packages/cli/bin/neutex.mjs`。

## 自查记录

- [x] `git diff 07bef7be3ad7c673286469b7b52a93b6fe2445e9 -- packages/format spec` 为空
- [x] `git diff cbb63181e58cee973b580d07e2bf2fa7c27c1ad3...HEAD -- docs/delivery/t5-* packages/format spec packages/webgpu packages/three apps/playground` 为空
- [x] `git ls-files '*.tsnc'` 为空
- [x] 全部 `t6-logs/*.txt` META 为 `commit=b7b3584393c1288db57dda074f5f8be90dc77c22 dirty=false`
- [x] 本提交仅改 `docs/delivery/**`

## CI

- 提交 A SHA：`b7b3584393c1288db57dda074f5f8be90dc77c22`
- 最终 HEAD：本提交（仅 `docs/delivery/**`）。推送后以 PR head 的 Node 20 / Node 22 为准。

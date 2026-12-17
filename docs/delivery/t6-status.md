# T-6 状态

- 仓库：https://github.com/reed-soul/neutex
- 分支：`cursor/neutex-cli-encoder-prototype-3b59`
- Pull request：https://github.com/reed-soul/neutex/pull/3（**draft，不合并**）
- npm publish：未做（范围外）
- 合并：未做（范围外）

## 当前状态

**完成（草稿 PR）。** 日志与 CI 证据绑定祖先 `e1ae2ebaa599fd5bdc1a13c758416d8de76791d8`（代码等同提交 A `2e3c7ff4eef8fbe0a6f2ef9c7fb935e37f042808`，CI run `50048799324`）。本提交仅改 `docs/delivery/**`。

| 块 | 状态 |
| --- | --- |
| `@neutex/cli` prepare / pack / encode / inspect | 完成 |
| Linux 单测（合成 glb + 官方 test1 pack） | 完成：14 files / 63 tests |
| 官方 `test1.tsnc` / `test2.tsnc` 各自 `neutex pack` | 完成：gltf-validator `numErrors=0`，payload sha256 与输入相同 |
| 非 Windows `encode` exit 2 | 完成 |
| 原型写出器 official round-trip | 完成：test1/test2 `identical=True delta=0` |
| 原型 QAT/PTQ 实测 | 完成：文件 RGB PSNR 34.53 / 34.49 dB，浮点列单独标注 |
| 可行性 / 契约 / 调研 / 证据文档 | 完成 |
| 草稿 PR | https://github.com/reed-soul/neutex/pull/3 |
| CI Node 20 / 22（祖先 `e1ae2eb`） | 全绿，run `50048799324` |

## 已知局限

- 官方 `tsnc_encoder` 不能在 Linux/macOS 运行；CLI 拒绝而非模拟。
- 原型仅 64²、1 mip、1 latent、NumPy CPU；QAT 相对 PTQ 仅 +0.05 dB。
- 量化前 ~38 dB **不是**文件画质。
- 与 T-5 PR #2 可能在 `pnpm-lock.yaml` 上冲突。
- `neutex` bin 不在仓库根 `node_modules/.bin`（根 `package.json` 按契约未改）。仓库内用 `node packages/cli/bin/neutex.mjs`。

## 自查记录

- [x] `git diff 07bef7be3ad7c673286469b7b52a93b6fe2445e9 -- packages/format spec` 为空
- [x] 未修改 `docs/delivery/contract.md` / `research.md` / `evidence.md` / `status.md` 与任何 `t5-*`
- [x] 根目录除 `pnpm-lock.yaml` 外无改动
- [x] `git ls-files '*.tsnc'` 为空
- [x] 无 commander；`parseArgs` 解析 CLI
- [x] 命名扫描：不引入禁用串（vitest `naming.scan.test.ts` 通过）
- [x] pack 后 gltf-validator `numErrors = 0`（合成包与 official test1 **和** test2 包）
- [x] 原型 inspect `strictValidation.valid = true`
- [x] 祖先 `e1ae2eb` 的 Node 20 / Node 22 CI 全绿（run `50048799324`）
- [x] 全部 `t6-logs/*.txt` META 为 `commit=e1ae2ebaa599fd5bdc1a13c758416d8de76791d8 dirty=false`
- [x] 本提交仅改 `docs/delivery/**`；`git merge-base --is-ancestor e1ae2ebaa599fd5bdc1a13c758416d8de76791d8 HEAD` 为 0

## CI

- 提交 A SHA：`2e3c7ff4eef8fbe0a6f2ef9c7fb935e37f042808`
- 提交 A run：https://github.com/reed-soul/neutex/actions/runs/50048378411
- 证据祖先 SHA：`e1ae2ebaa599fd5bdc1a13c758416d8de76791d8`
- 证据祖先 run：https://github.com/reed-soul/neutex/actions/runs/50048799324
- Node 20（祖先）：https://github.com/reed-soul/neutex/actions/runs/50048799324/job/154289586311
- Node 22（祖先）：https://github.com/reed-soul/neutex/actions/runs/50048799324/job/154289587272
- 最终 HEAD：本提交（仅 `docs/delivery/**`）。推送后以 PR head 为准；该 SHA 上的 Node 20 / Node 22 应再次全绿。

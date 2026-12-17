# T-6 状态

- 仓库：https://github.com/reed-soul/neutex
- 分支：`cursor/neutex-cli-encoder-prototype-3b59`
- Pull request：https://github.com/reed-soul/neutex/pull/3（**draft，不合并**）
- npm publish：未做（范围外）
- 合并：未做（范围外）

## 当前状态

**完成（草稿 PR，CI 在提交 A 上已绿）。** 提交 B 仅更新 `docs/delivery/**` 以写入提交 A SHA 与 CI 链接。

| 块 | 状态 |
| --- | --- |
| `@neutex/cli` prepare / pack / encode / inspect | 完成 |
| Linux 单测（合成 glb + 官方 test1 pack） | 完成：14 files / 63 tests |
| 非 Windows `encode` exit 2 | 完成 |
| 原型写出器 official round-trip | 完成：test1/test2 `identical=True delta=0` |
| 原型 QAT/PTQ 实测 | 完成：文件 RGB PSNR 34.53 / 34.49 dB，浮点列单独标注 |
| 可行性 / 契约 / 调研 / 证据文档 | 完成 |
| 草稿 PR | https://github.com/reed-soul/neutex/pull/3 |
| CI Node 20 / 22（提交 A） | 全绿 |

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
- [x] pack 后 gltf-validator `numErrors = 0`（合成包与 official test1 包）
- [x] 原型 inspect `strictValidation.valid = true`
- [x] 提交 A 的 Node 20 / Node 22 CI 全绿
- [x] 提交 B 仅改 `docs/delivery/t6-evidence.md`、`t6-status.md`、`t6-logs/git-diff-stat.txt`

## CI

- 提交 A SHA：`2e3c7ff4eef8fbe0a6f2ef9c7fb935e37f042808`
- 提交 A run：https://github.com/reed-soul/neutex/actions/runs/50048378411
- Node 20：https://github.com/reed-soul/neutex/actions/runs/50048378411/job/154288174835
- Node 22：https://github.com/reed-soul/neutex/actions/runs/50048378411/job/154288175404
- 最终 HEAD：本提交（提交 B，仅 `docs/delivery/**`）。推送后以 PR head 为准；该 SHA 上的 Node 20 / Node 22 应再次全绿。

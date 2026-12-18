# T-6 状态

- 仓库：https://github.com/reed-soul/neutex
- 分支：`cursor/neutex-cli-encoder-prototype-3b59`
- Pull request：https://github.com/reed-soul/neutex/pull/3（ready for review；**不自行合并**）
- npm publish：未做（范围外）
- 合并：未做（范围外）

## 当前状态

**完成（冲突已解）。** 已合入 `origin/master`（PR #2 squash `cbb63181e58cee973b580d07e2bf2fa7c27c1ad3`）。t6 日志绑定祖先 `d7dbcee84517bbec8d8fc7140b6598e7fc08965c`。本提交仅改 `docs/delivery/**`。

| 块 | 状态 |
| --- | --- |
| `@neutex/cli` prepare / pack / encode / inspect | 完成 |
| Linux 单测（合成 glb + 官方 test1 pack + PR #2 webgpu/three） | 完成：21 files / 86 tests |
| 官方 `test1.tsnc` / `test2.tsnc` 各自 `neutex pack` | 完成：gltf-validator `numErrors=0`，payload sha256 与输入相同 |
| 非 Windows `encode` exit 2 | 完成 |
| 原型写出器 official round-trip | 完成：test1/test2 `identical=True delta=0` |
| 原型 QAT/PTQ 实测 | 完成：文件 RGB PSNR 34.53 / 34.49 dB，浮点列单独标注 |
| 可行性 / 契约 / 调研 / 证据文档 | 完成 |
| PR | https://github.com/reed-soul/neutex/pull/3 |
| 与 `master` 锁文件冲突 | 已解：取 master 锁文件后 `pnpm install` 重生成 |
| CI Node 20 / 22 | 推送本提交后以 GitHub Actions 为准 |

## 已知局限

- 官方 `tsnc_encoder` 不能在 Linux/macOS 运行；CLI 拒绝而非模拟。
- 原型仅 64²、1 mip、1 latent、NumPy CPU；QAT 相对 PTQ 仅 +0.05 dB。
- 量化前 ~38 dB **不是**文件画质。
- `neutex` bin 不在仓库根 `node_modules/.bin`（根 `package.json` 按契约未改）。仓库内用 `node packages/cli/bin/neutex.mjs`。

## 自查记录

- [x] `git diff 07bef7be3ad7c673286469b7b52a93b6fe2445e9 -- packages/format spec` 为空
- [x] 未改 T-4 `docs/delivery/{contract,research,evidence,status}.md`；T-5 仅重绑 squash 后的证据 SHA / META（未改 webgpu/three/playground 业务代码）
- [x] 根文件：合入 master 后重生成 `pnpm-lock.yaml`；扩展 `scripts/verify-evidence-sha.mjs`（未删弱门禁）
- [x] `git ls-files '*.tsnc'` 为空
- [x] 无 commander；`parseArgs` 解析 CLI
- [x] 命名扫描：不引入禁用串（vitest `naming.scan.test.ts` 通过）
- [x] pack 后 gltf-validator `numErrors = 0`（合成包与 official test1 **和** test2 包）
- [x] 原型 inspect `strictValidation.valid = true`
- [x] 全部 `t6-logs/*.txt` META 为 `commit=d7dbcee84517bbec8d8fc7140b6598e7fc08965c dirty=false`
- [x] 本提交仅改 `docs/delivery/**`；`git merge-base --is-ancestor d7dbcee84517bbec8d8fc7140b6598e7fc08965c HEAD` 为 0

## CI

- 提交 A SHA：`2e3c7ff4eef8fbe0a6f2ef9c7fb935e37f042808`
- 提交 A run：https://github.com/reed-soul/neutex/actions/runs/50048378411
- 证据祖先 SHA：`d7dbcee84517bbec8d8fc7140b6598e7fc08965c`
- 最终 HEAD：本提交（仅 `docs/delivery/**`）。推送后以 PR head 的 Node 20 / Node 22 为准。

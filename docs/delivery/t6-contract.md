# T-6 最终契约：`@neutex/cli` 与跨平台编码最小可运行原型

- 版本：调研后修正版，2026-12-17
- 基线：`reed-soul/neutex` `master` `07bef7be3ad7c673286469b7b52a93b6fe2445e9`
- 状态：契约已定并按本文件实现。本文件记录 T-6 的 TASK / OUTPUT / TOOLS / BOUNDARY / DONE WHEN，不是对 T-4 文档的覆盖。

## TASK

在 `reed-soul/neutex` 上基于上述 `master` SHA 交付：

1. workspace 包 `@neutex/cli`（bin `neutex`）：`prepare` / `pack` / `encode` / `inspect`。
2. 不加入 pnpm workspace 的跨平台 CPU 编码原型 `experiments/encoder-prototype/`。
3. 可行性报告与证据文档（仅 `docs/delivery/t6-*`）。
4. 以**草稿 PR**（`draft: true`，base `master`）交付。

不合并、不发 npm、不部署。

## OUTPUT

1. `packages/cli`（`@neutex/cli`，bin `neutex`）
   - dependencies：`@neutex/format: workspace:*`、`@gltf-transform/core@4.5.1`
   - devDependencies：`gltf-validator@2.0.0-dev.3.10`、`ajv`、`@types/node`、`typescript`
   - 参数解析：`node:util.parseArgs`（不用 commander 15.x；它要求 Node `>=22.12`，与仓库 `engines.node >=20.12` 冲突）
   - 包内 `declare module "gltf-validator"`
2. `experiments/encoder-prototype/`：Python CPU 训练（latent + 3 层 MLP）、BC1、`.tsnc` v2 写出器、解码评估、`README.md`。不加入 `pnpm-workspace.yaml`。
3. `docs/delivery/t6-contract.md`、`t6-research.md`、`t6-encoder-feasibility.md`、`t6-evidence.md`、`t6-status.md`、`t6-logs/*.txt`。
4. 草稿 PR，base `master`。

## TOOLS

- 实现：本仓库云端写入者（唯一代码写入者）。
- 官方事实来源：`intel/tsnc` commit `36d994ae983f498a7c32dc63e65a80ea7866103b`
  - `tools/tsnc_encoder/tsnc_encoder.cpp` 第 921–982 行（CLI 旗标）
  - `docs/programming_guide/file_format.md` 与 T-4 已固化的字节布局
- 官方样例（固定 commit，不入库）：
  - `test1.tsnc` 27,963,545 B，sha256 `af182671ec5dde2d54191a4ae42a8e6038ba5f5025989b209725ea645289a0fc`
  - `test2.tsnc` 27,965,817 B，sha256 `8cf1732b23e9d5177db2e410aa1a9d79485ef417858e433c4abd2cfa88eca3fd`
- 验证：pnpm 9.15.9、`tsc`、vitest、Ajv 2020-12、`gltf-validator` 2.0.0-dev.3.10、Python 3 + NumPy、`@neutex/format` 的 `parseTsnc` / `validateTsnc` / `validateNeutexTextureNeuralExtension`。

## BOUNDARY

1. **严禁修改** `packages/format/**` 和 `spec/**`。提交前 `git diff 07bef7b...HEAD -- packages/format spec` 必须为空。
2. 不覆盖 T-4 的 `docs/delivery/{contract,research,evidence,status}.md`，也不触碰 `t5-*`。
3. **根文件只允许改 `pnpm-lock.yaml`**。不改根 `package.json`、`README.md`、`pnpm-workspace.yaml`、`vitest.config.ts`、`tsconfig.base.json`、`.github/workflows/ci.yml`、`.gitignore`。
4. 不要 C++ bridge，不引入 Zstd，不生成第二容器格式。
5. 官方 `.tsnc` 和原型 `.tsnc` 均不入库（`git ls-files '*.tsnc'` 为空）。
6. 中性命名：包名、bin、文档用 `neutex`。TSNC 仅用于描述格式兼容和官方工具名。仓库文本不得出现命名扫描禁用串（`packages/format/test/naming.scan.test.ts`）。
7. 不合并、不发 npm、不部署。PR 保持 `draft: true`。
8. **绝不伪造跨平台官方编码**。`neutex encode` 在非 Windows 上必须拒绝执行。
9. 证据两步提交：提交 A = 代码 + 测试 + 原型 + 日志；提交 B = 仅 `t6-evidence.md`、`t6-status.md`、`t6-logs/git-diff-stat.txt`，填入提交 A SHA 与 CI `runs/<id>/job/<id>`（禁止 `/pull/<N>/checks`）。
10. 日志文件用 `.txt` 后缀（根 `.gitignore` 忽略 `*.log`）。

## 子命令契约

### `neutex prepare <input.glb|input.gltf> -o <out-dir>`

- 不引入原生 C++ 图像依赖。嵌入图像按原样拷贝。
- 扫描全部 PBR 材质，按纹理组合去重归并贴图集。
- 通道顺序：`baseColor`（RGBA 4）、`metallicRoughness`（2）、`occlusion`（1）、`normalXY`（2）、`emissive`（3）。缺槽省略。prepare 不写 `normalXYZ`。
- 产出：`mapping.json`、`channel-layout.json`、`encoder-manifests.json`、`textures/`。
- `mapping.json` 可直接作为 `neutex pack --map` 的输入。

### `neutex pack <input> -o <output> --bundle <file.tsnc> --map <mapping.json>`

- Linux / macOS / Windows 均可运行。
- `--bundle` 可重复，顺序即根 `bundles` 下标。每个文件先 `parseTsnc(bytes, { strict: true })`。
- 用 `@gltf-transform/core` 读写 glTF，完整实现 `NEUTEX_texture_neural` 的读和写（读回再写出不丢扩展与 payload）。
- 扩展 JSON 严格符合 `spec/schema/` 三份 schema（`additionalProperties: false`）：
  - 根 `bundles` 只能是 `{bufferView, mimeType:"application/octet-stream"}` 或 `{uri}`，可选 `name`、`outputChannelCount`。
  - 材质为 `{bundle, channels}`。
  - `channels` 只用 `baseColor`、`metallicRoughness`、`occlusion`、`emissive`、`normalXY`、`normalXYZ`（数组）。严禁 schema 未定义字段。
- 写入 `extensionsUsed`。默认不写 `extensionsRequired`（仅 `--required`）。
- 默认原样保留输入核心贴图作为降级。被映射的语义缺少核心贴图且未加 `--required` 时，报错并以非零码退出。
- 写出后：`gltf-validator`（`numErrors > 0` 失败）+ ajv schema + `validateNeutexTextureNeuralExtension`（传入解析出的 bundles）。
- `--storage embed|uri`，默认 `embed`。`--force` 覆盖已存在输出。

### `neutex encode --input <img> -o <out.tsnc>`

- Windows（`process.platform === "win32"`）：`execFile` 调用 `--encoder-bin` 或 PATH 中的 `tsnc_encoder.exe`，并加 `--force`。
- 官方旗标（`tsnc_encoder.cpp` 921–982）：`--input/-I` 可重复，`--output/-O` 只能一次，以及 `--quality/-Q`、`--depth/-D`、`--iterations/-IT`、`--activation/-A`、`--generate-mip-chain/-GMC`。
- 平台判断和执行器支持依赖注入，便于 Linux CI 单测 Windows 参数。
- 非 Windows：不查找、不调用、不模拟任何编码器。stderr 说明官方编码器仅支持 Windows 11 + D3D12 GPU，以非零码 2 退出，且不生成输出文件。

### `neutex inspect <file.tsnc>`（可选）

严格模式解析并打印 JSON 摘要，含 `validateTsnc(..., { strict: true })` 结果。

## 编码原型契约

- Python CPU：latent + 3 层 MLP，写出 `.tsnc` v2。
- 优先尝试 BC1 感知训练（QAT / STE），并在同一素材、同一分辨率下报告：
  - 文件解码后的分通道与整体 PSNR（这是文件画质）
  - 量化前浮点 latent 解码 PSNR（单独列出，明确不是文件画质）
  - 常数图基线 PSNR
  - `.tsnc` 输出大小 vs 源图 BMP / PNG
  - 训练步数与耗时
  - QAT vs 未启用 QAT（PTQ）
- 写出器必须通过 official `test1.tsnc` / `test2.tsnc` 的「解析 → 重写 → 逐字节相同」。
- 原型写出的 `.tsnc` 必须通过 `parseTsnc` / `validateTsnc` 严格模式。
- 若 QAT 不理想或受限，如实报告，绝不用量化前数值冒充文件画质。

## DONE WHEN（18）

| # | 完成条件 |
| --- | --- |
| 1 | `@neutex/cli` 存在，bin `neutex`，依赖与 `parseArgs` / `gltf-validator` 类型声明符合 OUTPUT |
| 2 | `prepare` 扫描 PBR、按纹理组合归并、写出 mapping / layout / encoder-manifests，无原生图像依赖 |
| 3 | Linux 单测：合成 `.glb` 多材质归并、通道映射、mapping 可喂 `pack` 通过校验 |
| 4 | `pack` 为纯 TypeScript，Linux / macOS / Windows 均可运行 |
| 5 | 每个 `--bundle` 先 `parseTsnc(..., { strict: true })` |
| 6 | `NEUTEX_texture_neural` 完整读写；round-trip 不丢扩展 JSON 与 payload |
| 7 | 扩展 JSON 符合三份 schema；`channels` 无未定义字段 |
| 8 | 默认只写 `extensionsUsed`；仅 `--required` 写 `extensionsRequired` |
| 9 | 保留核心贴图；缺降级贴图且未 `--required` 时非零退出 |
| 10 | 写出后 gltf-validator（`numErrors > 0` 失败）+ ajv + `validateNeutexTextureNeuralExtension` |
| 11 | `encode` 在 Windows 上 `execFile` 官方旗标并带 `--force`；平台/执行器可注入 |
| 12 | 非 Windows：不调用编码器，stderr 说明，exit 2，不写输出 |
| 13 | `inspect` + `packages/cli/README.md`（用法、mapping 格式、平台限制） |
| 14 | `experiments/encoder-prototype/` 不在 workspace：训练、BC1、v2 写出器、评估、README |
| 15 | 写出器对 official test1/test2 parse→rewrite 逐字节相同 |
| 16 | 原型 `.tsnc` 严格解析通过；QAT 已尝试；PSNR/体积诚实；`git ls-files '*.tsnc'` 为空 |
| 17 | `docs/delivery/t6-*` 与 `t6-logs/*.txt`；两步提交；草稿 PR |
| 18 | 硬边界全部成立：format/spec 无 diff；不覆盖 T-4/t5；根文件只改 lockfile；无 C++/Zstd；不合并不发 npm 不部署 |

## 补充修订

1. **禁用 commander 15.x**，改用 `node:util.parseArgs`，以兼容 Node 20.12。
2. CLI 在仓库内通过 `node packages/cli/bin/neutex.mjs` 运行（根 `package.json` 不得增加 bin 依赖）。
3. 证据日志首行：`# NEUTEX_EVIDENCE_META commit=<40位SHA> dirty=<true\|false>`。
4. PR 描述中的测试文件数与用例数必须引用 `pnpm test` 日志原文。
5. CI job 链接使用 `https://github.com/reed-soul/neutex/actions/runs/<run_id>/job/<job_id>`。
6. 量化前 PSNR 必须标明「不是文件画质」。

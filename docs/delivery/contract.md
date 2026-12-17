# T-4 最终契约：neutex 仓库骨架、格式解析与扩展规范

- 版本：调研后修正版，2026-12-17 17:10（UTC+8）
- 状态：草稿 PR 实现与自查中。本文件由工程闭环整理，不是独立评审。

## TASK
在 GitHub 公开仓库 `reed-soul/neutex` 交付 pnpm monorepo 骨架、CI、`@neutex/format`（纯 TypeScript 零拷贝解析并校验官方 Intel TSNC `.tsnc` v2 文件）以及 glTF 扩展 `NEUTEX_texture_neural` 的规范草案，以草稿 PR 交付，不合并。

## OUTPUT
1. GitHub 公开仓库 `reed-soul/neutex`：MIT LICENSE、README、.gitignore、NOTICE。
2. 一个草稿 PR（目标分支默认分支，不合并），内容：
   - 根配置：`package.json`（`packageManager` 固定 pnpm 版本、`engines.node >=20.12`）、`pnpm-workspace.yaml`（`packages/*`）、`pnpm-lock.yaml`、`tsconfig.base.json`、`vitest.config.ts`、`.npmrc`（保持不提升依赖）。
   - `.github/workflows/ci.yml`。
   - `packages/format`（`@neutex/format`），含 `test/`。
   - `spec/`：`README.md`（规范正文）、`container-byte-layout.md`（字节表）、`fallback.md`（降级规范）、`schema/glTF.NEUTEX_texture_neural.schema.json`、`schema/bundle.NEUTEX_texture_neural.schema.json`、`schema/material.NEUTEX_texture_neural.schema.json`（draft 2020-12）、`examples/` 合法与非法样例。
   - `docs/delivery/contract.md`、`research.md`、`evidence.md`、`status.md`。

## TOOLS
- 实现：Grok Build 云端 agent（唯一写入者）。
- 官方事实来源：intel/tsnc commit `36d994ae983f498a7c32dc63e65a80ea7866103b`（`file_format.md`、`tsnc_texture.h`、`tsnc_file_format.h`、`tsnc_texture_bundle.h`、`tsnc_texture_bundle.cpp`、`tsnc_test_shared.cpp`）。
- 官方样例下载地址（固定 commit，使用 `media.githubusercontent.com`）：
  - `test1.tsnc`（27,963,545 B，sha256 `af182671ec5dde2d54191a4ae42a8e6038ba5f5025989b209725ea645289a0fc`）
  - `test2.tsnc`（27,965,817 B，sha256 `8cf1732b23e9d5177db2e410aa1a9d79485ef417858e433c4abd2cfa88eca3fd`）
- 验证工具：pnpm、tsc、vitest、ajv（`Ajv2020`）。

## BOUNDARY
1. 命名：仓库名、包名、扩展名、类型名、MIME 一律中性，不用 `tsnc`/`intel` 作为仓库名、包名或扩展名。文件格式本身的 magic `TSNC` 是格式事实，解析时常量可以使用。
2. glTF 扩展名定为 `NEUTEX_texture_neural`。不用 `EXT_texture_neural`。
3. 只用纯 TypeScript 解析官方 `.tsnc` v2；不要 C++ bridge，不要 native 构建脚本。不支持旧会话自定的 `.tsncb`。
4. 只接受 version == 2；v1/v3 报 `UNSUPPORTED_VERSION`。
5. 零拷贝限定为：返回的 `Uint8Array` 视图与输入共享内存并保留宿主 `byteOffset`。不导出类型化权重视图，只提供拷贝解码的 `decodeWeights()`/`decodeBiases()`。
6. 不实现 `@neutex/webgpu`、`@neutex/three`、`playground`、`@neutex/cli`。不做 GPU 侧重排、256B 行填充、Zstd、CRC32。
7. 官方样例 `.tsnc` 不提交进仓库；测试与 CI 按固定 commit 下载并校验 sha256。
8. 不引入 RTXNTC 代码，不引入 GameTechDev 示例仓库的 models/geometry 素材。
9. 不合并 PR，不发布 npm，不对外宣传，不发消息。
10. 不把易过期的具体 CI run URL 写进交付文档。

## 校验规则（@neutex/format）
与官方一致：magic 为 `TSNC`；`n_latents <= 4`（允许 0）；`1 <= n_layers <= 3`；`activation ∈ {0,1,2}`；latent 宽高在 `(0, 16384]`；`1 <= n_mips <= 15` 且不超过该分辨率最大 mip 级数；latent `format ∈ {0,1}`。
比官方 Release 读端更严：version 必须等于 2；`valuesType ∈ {0,1}`；所有 chunk 不越界、不重叠；规范布局（`network_offset == 25 + 8*n_latents`，latent 按序紧接 network，最后 chunk 结束位置 == 文件大小），默认 `strict: true` 报错，`strict: false` 只记 warning。hash 原样读为 bigint，不校验。

## 稳定导出接口（@neutex/format，供 T-5/T-6）
- 常量与枚举（`as const` 对象 + 联合类型，不用 `const enum`）：`TSNC_MAGIC_BYTES`、`TSNC_FORMAT_VERSION_V2`、`TsncValueType`、`TsncActivation`、`TsncLatentFormat`。
- `NeutexFormatError`（带 `code`、可选 `offset`）与 `NeutexFormatErrorCode`。
- `parseTsnc`、`validateTsnc`、`isTsnc`、`TsncParseOptions { strict?: boolean }`。
- `TsncBundle`：`bytes`/`buffer`/`byteOffset`/`byteLength`、`version`、`hash(bigint)`、`networkOffset`、`latentOffsets`、`network`、`latents`、`outputChannelCount`、`outputTextureCount (number | null)`、`warnings`。
- `TsncNetwork`：`layerCount`、`valueType`、`bytesPerValue`、`activation`、`inputCount`、`outputCount`、`layers`、`bytes`。
- `TsncLayer`：`index`、`inputCount`、`outputCount`、`weightCount`、`biasCount`、`weightOffset`、`biasOffset`、`weightBytes`、`biasBytes`、`weightLayout: 'column-major'`、`weightColumnStride`、`decodeWeights()`、`decodeBiases()`。
- `TsncLatent`：`index`、`offset`、`width`、`height`、`mipCount`、`shiftX`、`shiftY`、`format`、`sampler`、`dataOffset`、`data`、`mips`。
- `TsncMip`：`level`、`width`、`height`、`blocksX`、`blocksY`、`rowPitch`、`byteLength`、`offset`、`data`。
- `computeBC1MipMetrics`。
- glTF 扩展类型与语义校验函数 `validateNeutexTextureNeuralExtension`。
- 同步 API、零运行时依赖、浏览器与 Node 通用。

## glTF 扩展规范要求
- 挂载：根扩展 `glTF.extensions.NEUTEX_texture_neural.bundles[]`；材质扩展 `material.extensions.NEUTEX_texture_neural`。
- bundle：`uri` 与 `bufferView` 恰好二选一（`oneOf`）；使用 `bufferView` 时 `mimeType` 必填。
- 降级：降级内容是材质原有的核心贴图，不设单独 fallback 字段。有降级时只列入 `extensionsUsed`；完全无降级时同时列入 `extensionsUsed` 和 `extensionsRequired`。
- 字节表按官方事实：`format` `BC1=0`/`UNCOMPRESSED=1`（以 `tsnc_texture.h` 为准，注明文档写反）、激活 `RELU=0`/`SILU=1`/`GELU=2`、权重列主序、`valuesType` `0=float32`/`1=float16`、小端、紧凑无对齐、无文件尾/校验和。

## DONE WHEN 与证据清单
1. 仓库 `reed-soul/neutex` 公开，含 MIT LICENSE、README、.gitignore、NOTICE；改动在草稿 PR 中，未合并。
2. `pnpm -r typecheck` 0 错（各包 `tsc --noEmit`）。
3. `pnpm test` 全部通过。
4. 边界/畸形输入测试全覆盖（截断、错误 magic、v1/v3、n_latents>4、n_layers=0/>3、非法 valuesType/activation/format、非法 mip、越界、重叠、非规范布局 strict true/false、尾部多余字节、非零 byteOffset 视图）。
5. 官方 test1/test2 逐字段与参考值一致（含 magic、每层首末权重偏置、每个 latent 的 shiftX/shiftY/sampler/n_mips、末尾关系）及 sha256 校验输出。
6. 零拷贝验证：四个 `.buffer === input.buffer` 且 `byteOffset` 正确。
7. 样例不入库；CI 无人干预下载并校验 sha256。
8. JSON Schema（draft 2020-12，Ajv2020）合法全过、非法全拒并断言错误关键字（含 bufferView 缺 mimeType）；语义校验测试覆盖 Schema 无法表达的约束。
9. spec 按官方事实修正，且全仓扫描 `EXT_texture_tsnc`、`.tsncb`、`vnd.tsnc` 0 命中。
10. GitHub Actions CI 绿灯，文档不写死 run URL。
11. `docs/delivery/{contract,research,evidence,status}.md` 齐全且 `status.md` 与 PR 实际状态一致。
12. `packages/format` 导出接口与契约一致。

# T-4 最终契约：neutex 仓库骨架、格式解析与扩展规范

- 版本：调研后修正版，2026-12-17 17:10（UTC+8）
- 调研依据：`/workspace/neutex-t4/research.md`
- 状态：契约已定，待交给 Grok Build 云端 agent 实现。本文件由调研协调员编写，不是独立评审。

## TASK
在 GitHub 公开仓库 `reed-soul/neutex` 交付 pnpm monorepo 骨架、CI、`@neutex/format`（纯 TypeScript 零拷贝解析并校验官方 Intel TSNC `.tsnc` v2 文件）以及 glTF 扩展 `NEUTEX_texture_neural` 的规范草案，以草稿 PR 交付，不合并。

## OUTPUT
1. GitHub 公开仓库 `reed-soul/neutex`：MIT LICENSE、README、.gitignore、NOTICE。
2. 一个草稿 PR（目标分支默认分支，不合并），内容：
   - 根配置：`package.json`（`packageManager` 固定 pnpm 版本、`engines.node >=20.12`）、`pnpm-workspace.yaml`（`packages/*`）、`pnpm-lock.yaml`、`tsconfig.base.json`、`vitest.config.ts`、`.npmrc`（保持不提升依赖）。
   - `.github/workflows/ci.yml`。
   - `packages/format`（`@neutex/format`），含 `test/`。
   - `spec/`：`README.md`（规范正文）、`container-byte-layout.md`（字节表）、`fallback.md`（降级规范，可并入 README）、`schema/glTF.NEUTEX_texture_neural.schema.json`、`schema/bundle.NEUTEX_texture_neural.schema.json`、`schema/material.NEUTEX_texture_neural.schema.json`（draft 2020-12）、`schema/` 下引用的 glTF 基础 schema 本地副本（若复制须注明 Khronos 来源）、`examples/` 合法与非法样例。
   - `docs/delivery/contract.md`、`research.md`、`evidence.md`、`status.md`。

## TOOLS
- 实现：Grok Build 云端 agent（唯一写入者）。
- 官方事实来源：intel/tsnc commit `36d994ae983f498a7c32dc63e65a80ea7866103b`
  - `docs/programming_guide/file_format.md`
  - `include/host/tsnc_shared/tsnc_texture.h`、`tsnc_file_format.h`、`tsnc_texture_bundle.h`
  - `source/tsnc_shared/tsnc_texture_bundle.cpp`
  - `tests/tsnc_shared/tsnc_test_shared.cpp`（官方期望值）
  - 布局与差异以 `/workspace/neutex-t4/research.md` 第 2 节为准。
- 官方样例下载地址（固定 commit）：
  - `https://media.githubusercontent.com/media/intel/tsnc/36d994ae983f498a7c32dc63e65a80ea7866103b/tests/data/test1.tsnc`（27,963,545 B，sha256 `af182671ec5dde2d54191a4ae42a8e6038ba5f5025989b209725ea645289a0fc`）
  - `https://media.githubusercontent.com/media/intel/tsnc/36d994ae983f498a7c32dc63e65a80ea7866103b/tests/data/test2.tsnc`（27,965,817 B，sha256 `8cf1732b23e9d5177db2e410aa1a9d79485ef417858e433c4abd2cfa88eca3fd`）
  - 注意：`raw.githubusercontent.com` 只返回 LFS 指针，不能用。
- 验证工具：pnpm、tsc、vitest、ajv（`Ajv2020`）；glTF Validator 可选作辅助。
- 参考但不照搬：`/workspace/tsnc-gemini/src-extracted/`、`trial/fixed/`。

## BOUNDARY
1. 命名：仓库名、包名、扩展名、类型名、MIME 一律中性，不用 `tsnc`/`intel` 作为仓库名、包名或扩展名。文件格式本身的 magic `TSNC` 是格式事实，解析时常量可以使用。
2. glTF 扩展名定为 `NEUTEX_texture_neural`。不用 `EXT_texture_neural`（EXT 前缀按注册表规则保留给多厂商扩展）。若用户另有决定，以其为准。
3. 只用纯 TypeScript 解析官方 `.tsnc` v2；不要 C++ bridge，不要 native 构建脚本。不支持旧会话自定的 `.tsncb`。
4. 只接受 version == 2；v1 报 `UNSUPPORTED_VERSION`。
5. 零拷贝的含义限定为：返回的数据视图是 `Uint8Array`，与输入共享内存并保留宿主 `byteOffset`。官方文件的 FP16 权重/偏置起点是奇数偏移，不导出类型化权重视图，只提供拷贝解码的 `decodeWeights()`/`decodeBiases()`。
6. 不实现 `@neutex/webgpu`、`@neutex/three`、`playground`、`@neutex/cli`（T-5、T-6 范围）。不做 GPU 侧重排、256B 行填充、Zstd、CRC32。
7. 官方样例 `.tsnc` 不提交进仓库；测试与 CI 按固定 commit 下载并校验 sha256，下载结果缓存。另提供代码生成的最小合法 v2 文件用于边界与畸形输入测试。
8. 不引入 RTXNTC 代码（专有许可），不引入 GameTechDev 示例仓库的 models/geometry 素材。
9. 不合并 PR，不发布 npm，不对外宣传，不发消息。
10. 不把易过期的具体 CI run URL 写进交付文档。

## 校验规则（@neutex/format）
与官方一致：
- magic 为 `TSNC`；
- n_latents ≤ 4（允许 0）；
- 1 ≤ n_layers ≤ 3；
- activation ∈ {0,1,2}；
- latent 宽高在 (0, 16384]；
- 1 ≤ n_mips ≤ 15，且不超过该分辨率的最大 mip 级数；
- latent format ∈ {0,1}。

比官方 Release 读端更严（须在 spec 与 README 中说明）：
- version 必须等于 2；
- valuesType ∈ {0,1}，拒绝 UINT8=2 和其他值；
- 所有 chunk（含 pixelData）不得超出文件；
- chunk 不得重叠；
- 规范布局：network 紧跟文件头（network_offset == 25 + 8×n_latents），latent 按索引顺序紧接 network，最后一个 chunk 结束位置 == 文件大小。默认 `strict: true` 时违反规范布局报错；`strict: false` 时只记 warning，并按 network_offset 与 latent_offsets 定位。

hash 原样读为 bigint，不做校验。shiftX/shiftY 原样保留为 uint32。sampler 读时忽略。

## 稳定导出接口（@neutex/format，供 T-5/T-6）
以 `/workspace/neutex-t4/research.md` 第 3.4 节的签名为准，必须导出：
- 常量与枚举（`as const` 对象 + 联合类型，不用 `const enum`）：`TSNC_MAGIC_BYTES`、`TSNC_FORMAT_VERSION_V2`、`TsncValueType`、`TsncActivation`、`TsncLatentFormat`。
- `NeutexFormatError`（带 `code`、可选 `offset`）与 `NeutexFormatErrorCode`。
- `parseTsnc`、`validateTsnc`（不抛异常，返回 errors/warnings）、`isTsnc`、`TsncParseOptions { strict?: boolean }`。
- `TsncBundle`：bytes/buffer/byteOffset/byteLength、version、hash(bigint)、networkOffset、latentOffsets、network、latents、outputChannelCount、outputTextureCount、warnings。
- `TsncNetwork`：layerCount、valueType、bytesPerValue、activation（整个网络一个）、inputCount、outputCount、layers、bytes。
- `TsncLayer`：inputCount、outputCount、weightCount、biasCount、weightOffset、biasOffset（绝对偏移）、weightBytes、biasBytes（零拷贝）、weightLayout: 'column-major'、weightColumnStride、decodeWeights()、decodeBiases()。
- `TsncLatent`：index、offset、width、height、mipCount、shiftX、shiftY、format、sampler、dataOffset、data、mips。
- `TsncMip`：level、width、height、blocksX、blocksY、rowPitch、byteLength、offset、data。
- `computeBC1MipMetrics`。
- glTF 扩展类型（中性名，如 `NeutexTextureNeuralRoot/Bundle/Material/Channels`）与语义校验函数 `validateNeutexTextureNeuralExtension`（bundle 索引范围、channels 索引 < 该 bundle 的 outputChannelCount、normalXY/normalXYZ 互斥、extensionsUsed/extensionsRequired 与降级一致性）。
- API 同步、零运行时依赖、浏览器与 Node 通用。
- 接口一旦在本 PR 定稿，T-5/T-6 不得为适配自身而修改这些导出的名称与语义；如需新增，只能追加。

## glTF 扩展规范要求
- 挂载：根扩展 `glTF.extensions.NEUTEX_texture_neural.bundles[]`（资源池）；材质扩展 `material.extensions.NEUTEX_texture_neural`（bundle 索引、texCoord、channels、colorSpace 等）。
- bundle：`uri` 与 `bufferView` 恰好二选一（oneOf）；使用 bufferView 时 `mimeType` 必填，mimeType 用 `const: "application/octet-stream"` 或不约束但描述说明，不能用失效的 anyOf。
- 降级：降级内容是材质原有的核心贴图，不设单独 fallback 字段。有降级时只列入 extensionsUsed；完全无降级时同时列入 extensionsUsed 和 extensionsRequired；channels 未列出的属性继续使用核心贴图。
- 字节表按官方事实：format BC1=0/UNCOMPRESSED=1（以 tsnc_texture.h 为准，注明文档写反）、激活 RELU=0/SILU=1/GELU=2、权重列主序、valuesType 0=float32/1=float16、小端、紧凑无对齐、无文件尾/校验和、hash 只作标识。
- 规范正文写明：扩展是项目草案，未在 Khronos 注册，不是多厂商 EXT 扩展；项目非 Intel 官方；TSNC 是 Intel 的名称。

## DONE WHEN 与证据清单
| # | 完成条件 | 必须带回的证据（写入 `docs/delivery/evidence.md`，日志文件放仓库内或 PR 附件） |
|---|---|---|
| 1 | 仓库 `reed-soul/neutex` 已存在且公开，含 MIT LICENSE、README、.gitignore、NOTICE；改动在草稿 PR 中，未合并 | 仓库可见性、默认分支、PR 编号与草稿状态、PR 文件清单 |
| 2 | `pnpm -r typecheck` 0 错，各包执行 `tsc --noEmit` | 完整命令输出与退出码 0 |
| 3 | `pnpm -r test`（或根 `pnpm test`）全部通过 | 测试日志，含用例数 |
| 4 | 边界/畸形输入测试覆盖：截断文件、错误 magic、version=1 与 version=3、n_latents>4、n_layers=0 或 >3、非法 valuesType、非法 activation、非法 format、mip 数非法、chunk 越界、chunk 重叠、非规范布局（strict true 报错 / false 警告）、尾部多余字节、从非零 byteOffset 的视图解析 | 测试名清单与通过结果；若采用先红后绿，附两次运行日志 |
| 5 | 官方 test1/test2 逐字段与调研摘要 2.6 参考值及官方测试期望一致：magic、version、hash、network_offset、n_latents、latent_offsets、n_layers、valuesType、activation、每层 width/height/weightCount/biasCount 与首末权重偏置、每个 latent 的 width/height/n_mips/shiftX/shiftY/format/sampler/pixelDataSize、最后一个 chunk 结束位置 == 文件大小 | 测试中的实测字段输出（dump），以及下载文件的 sha256 校验输出 |
| 6 | 零拷贝验证：latent data、mip data、weightBytes、biasBytes 的 `.buffer` 与输入 buffer 相同（`=== `），且 byteOffset 正确 | 对应测试及结果 |
| 7 | 样例不入库；CI 无人工干预即可下载并校验样例 | 仓库文件清单中无 `.tsnc`；CI 配置中下载与校验步骤；CI 日志显示 sha256 一致 |
| 8 | JSON Schema 测试：合法样例全部通过，非法样例全部被拒并断言错误关键字；语义校验测试覆盖 Schema 无法表达的约束 | ajv 测试日志与样例清单 |
| 9 | spec 三份文档与 Schema 按官方事实修正，且扩展名、类型名、MIME 中性 | spec 差异；对仓库文本扫描 `EXT_texture_tsnc`、`.tsncb`、`vnd.tsnc` 无命中（格式事实说明中提及 TSNC 除外） |
| 10 | GitHub Actions CI 绿灯：install --frozen-lockfile → typecheck → test（含样例下载与 Schema 测试） | CI 结论（绿/红）与检查项，文档不写死 run URL |
| 11 | `docs/delivery/{contract,research,evidence,status}.md` 齐全；status.md 与 PR 实际状态一致 | 文件清单；status.md 内容 |
| 12 | 导出接口与本契约「稳定导出接口」一致 | `packages/format` 的公开 `.d.ts` 或 index 导出清单 |

自查不等于独立评审；独立评审由「独立评审」根据契约、差异和测试输出另行进行。

## 待用户确认（按默认方案执行，不阻塞）
- 扩展名默认 `NEUTEX_texture_neural`（任务原文写「中性命名的 EXT_*」，此处按「中性、不用 tsnc/intel」理解）。
- LICENSE 版权人默认 `reed-soul`。
- 仓库目前不存在（2026-12-17 17:05 UTC+8 查询 404）。创建公开仓库是对外可见操作，需确认执行方。

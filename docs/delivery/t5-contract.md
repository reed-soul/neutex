# T-5 契约（草案）：neutex WebGPU 运行时、Three.js 集成与演示页

状态：草案，待交给 Grok Build 云端 agent。调研依据：`/workspace/neutex-t5/research.md`。

## TASK

基于 reed-soul/neutex 的 `cursor/neutex-format-skeleton-3a77` 分支（PR #1，HEAD `5c0fb7cb5285a204e3a47d2797da443cfa021afc`）新建分支，实现 `@neutex/webgpu`、`@neutex/three` 和 `apps/playground`，以草稿 PR 交付，不合并。

## OUTPUT

- `packages/webgpu`（`@neutex/webgpu`）：
  - 能力检测与四级运行时阶梯：Tier 0 硬件 BC1；Tier 1 rg32uint + WGSL 软解 + 软双线性；Tier 2 compute 解码缓存（可只做接口与检测，若实现需附证据）；Tier 3 无 WebGPU 时的降级（回退到 glTF 核心贴图）。
  - 桌面 BC1 硬件采样路径；移动 rg32uint 软解路径，mip 采用 `texture_2d_array` 每级一层。
  - 按官方 36d994a 数学实现 MLP：列主序权重、激活 0/1/2、只在隐层激活、GELU 用官方平方根近似、BC1 含三色模式。只支持 3 层网络，其他层数明确报错。
- `packages/three`（`@neutex/three`）：TSL 节点材质，单次推理缓存（解码结果 `.toVar()` 一次后分给各插槽）；`NEUTEX_texture_neural` 的 GLTFLoader 插件（`loader.register`）。
- `apps/playground`：Vite 演示页。程序化几何体（球、立方体、平面、圆环结），同屏对比硬件 BC1 路径、rg32uint 软解路径、对照视图（两路径差异热力图或降级视图），可切换官方 test1/test2 和强制路径。
- 文档：`docs/delivery/t5-contract.md`、`t5-research.md`、`t5-evidence.md`、`t5-status.md`（写明完成 / 进行中 / 卡住）。
- 草稿 PR，base 为 `cursor/neutex-format-skeleton-3a77` 或在其上开新分支后提 PR，PR 描述链接上述文档。

### 总控转来的 PR #1 评审意见（需处理）

PR #1 已通过独立评审，仍是草稿。评审提了三个不阻塞的问题：
1. 材质扩展 schema 设了 `additionalProperties: false`，但 T-4 契约提到的 texCoord、colorSpace 等字段 schema 里没有。**决定：T-5 不使用这些未定义字段**，texCoord 用 glTF 核心纹理信息的 texCoord，颜色空间按 research.md §2 的 neutex 约定处理。这样不需要改 spec。如果实现中发现确实需要新字段，先停下来报告，由用户决定是否改 spec，不要自行放宽 schema。
2. PR 描述和证据里的测试数要和实际结果一致。T-5 的证据里测试数直接引用测试日志原文，不手写。
3. 证据里要列出 PR 的文件清单，CI 证据要写明对应哪个提交。T-5 的 t5-evidence.md 同样要做到。

## TOOLS

- 写入者：Grok Build 云端 agent，唯一写入者。工程闭环不在本地改产品代码。
- 基线分支：`cursor/neutex-format-skeleton-3a77` @ `5c0fb7c`。
- 官方算法对照：intel/tsnc `36d994ae983f498a7c32dc63e65a80ea7866103b`。
- 官方样例：`pnpm fetch-samples`（intel/tsnc 同 commit 的 `tests/data/test1.tsnc`、`test2.tsnc`，校验 sha256）。
- 验证：pnpm 9.15.9、TypeScript 5.9.3、vitest；真实 WGSL 执行用 headless Chrome/Chromium + Playwright，或 Node `webgpu` + SwiftShader；浏览器启动参数：
  ```
  VK_DRIVER_FILES=<chrome 目录>/vk_swiftshader_icd.json   # 脚本自动探测路径
  --no-sandbox --enable-unsafe-webgpu --enable-features=Vulkan --use-angle=vulkan
  ```
  不要用 `--use-angle=swiftshader` 组合，它会导致 canvas 设备丢失、画面空白。
- 版本锁定：three 0.187.0、@types/three 0.187.0、@webgpu/types 0.1.74、vite 6.4.6。导入：`three/webgpu`、`three/tsl`、`three/addons/loaders/GLTFLoader.js`。

## BOUNDARY

- 原则上不修改 `packages/format/**` 和 `spec/**`，不改 `@neutex/format` 已有导出的名称、签名、枚举值和语义；`exports.test.ts` 必须继续通过。
- 不实现 `@neutex/cli`。
- 官方 `.tsnc` 不入库，不进构建产物；playground 运行时从本地缓存或用户选择文件加载。
- 不合并、不发 npm、不部署演示页。
- 中性命名：包名、导出、文档用 neutex；TSNC 只在描述格式兼容处出现。不覆盖 T-4 的 `docs/delivery/*.md`。
- 不引入 RTXNTC，不引入 GameTechDev 示例仓库的 models/geometry；外部素材只用 CC0 并写明来源与许可。
- 不照搬旧 trial WGSL（激活枚举、GELU、最后一层激活、权重主序、三色模式均与官方不符）。
- 测试不得在拿不到 WebGPU 适配器时静默跳过并算通过。

## DONE WHEN 与证据清单

证据统一放进 `docs/delivery/t5-evidence.md`（或仓库内证据目录并在其中链接）。

| # | 完成条件 | 必须带回的证据 |
|---|---|---|
| 1 | 类型检查与构建通过 | `pnpm install --frozen-lockfile`、`pnpm -r typecheck`、playground `vite build` 的完整日志 |
| 2 | 原有 format 测试不受影响 | `pnpm test` 日志，含 `exports.test.ts` 通过；`git diff 5c0fb7c -- packages/format spec` 为空 |
| 3 | WGSL 在真实 WebGPU 中执行 | 测试日志，含适配器信息（vendor/architecture、是否 fallback）、浏览器或 dawn 版本、启动参数；断言基于 GPU 读回数据；说明不是 TS 重写 |
| 4 | 两条路径重建误差 | test1、test2 各自：BC1 路径 vs CPU 参考、rg32uint 路径 vs CPU 参考、两条路径互比的最大绝对误差、平均绝对误差、PSNR（分通道和整体）；写明 mip 级与采样模式；同一模式下每通道最大绝对误差 ≤ 2/255，超出需说明原因 |
| 5 | 缺陷 1 回归：rg32uint mip 超限 | 用官方 4096² 样例（13 级）和 2048² latent（12 级）上传并解码成功的日志；另有非 2 的幂尺寸用例；修复前失败的说明或对照 |
| 6 | 缺陷 2 回归：保留字 `meta` | 扫描生成 WGSL 不含 WGSL 保留字的测试通过日志；着色器在真实设备上 `getCompilationInfo` 无 error |
| 7 | 缺陷 3 回归：尾部 mip 上传 | 完整 mip 链（含 2×2、1×1）上传后无校验错误的日志，监听 uncapturederror |
| 8 | 缺陷 4 回归：画布空白 | 用推荐参数打开 playground 的截图，断言画面非空白；`device.lost`、pageerror 监听记录为空 |
| 9 | Three.js TSL 编译与集成 | 浏览器中 WebGPURenderer + TSL 节点材质编译成功、无着色器错误的日志；GLTFLoader 插件加载带 `NEUTEX_texture_neural` 的 glTF 的测试；单次推理缓存的检查（生成的 WGSL 中解码调用只出现一次） |
| 10 | 阶梯与降级 | 能力检测选择 Tier 的单元测试；强制 Tier 1 的测试（模拟无 `texture-compression-bc`）；无 WebGPU 时降级行为的测试或截图 |
| 11 | playground 实际渲染 | test1、test2 各自的同屏对比截图；console 消息与 pageerror 记录，要求无 error；截图中能看出三条视图 |
| 12 | CI 绿灯 | 草稿 PR 上 Node 20 与 Node 22 的 CI 结果链接；若新增 WebGPU job，给出其日志。CI 跑不了 WebGPU 时，在 status 中写明"WebGPU 部分未在 CI 验证"，并附云端 VM 上的真实执行日志和截图 |
| 13 | 素材与许可 | 说明几何体为程序化生成；官方样例来源、commit、sha256；若用外部素材，列出来源与 CC0 许可；`git ls-files '*.tsnc'` 为空 |
| 14 | 评审意见 | t5-evidence.md 列出本 PR 的文件清单（`git diff --stat 5c0fb7c...HEAD` 原文）；CI 证据写明对应提交 SHA；测试数引用日志原文；说明未使用 schema 未定义字段，且 `spec/**` 未改 |
| 15 | 文档 | `t5-contract.md`、`t5-research.md`、`t5-evidence.md`、`t5-status.md` 的路径与 diff；写明 shiftX/shiftY 不应用、颜色空间与法线、`metallicRoughness` 顺序等 neutex 约定 |

任何一项缺证据，或只有"做好了"的表述，都不算完成。工程闭环收回结果后逐项自查；独立评审另做。

## 已知风险

- 推荐 headless 配置未在真实 GitHub runner 上验证，云端 agent 需先跑探针确认。
- SwiftShader 结果不代表真实 GPU 的 BC 过滤精度与性能，证据中注明软件适配器。
- 4096² 样例在软渲染下的耗时与内存未测，测试超时需按实测调整。

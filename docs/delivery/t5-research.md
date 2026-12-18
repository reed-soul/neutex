# T-5 调研与设计决定

基线：`origin/master` @ `07bef7be3ad7c673286469b7b52a93b6fe2445e9`（PR #1 squash 合入后的 tree，与旧分支 `5c0fb7c` 一致）。契约原文仍写在 `docs/delivery/t5-contract.md`，未改写。

官方算法对照：`intel/tsnc` `36d994ae983f498a7c32dc63e65a80ea7866103b`。

## 1. Workspace 与构建

- `pnpm-workspace.yaml` 必须包含 `packages/*` 和 `apps/*`。
- `.npmrc` 隔离依赖，`auto-install-peers=false`、`engine-strict=true`。每个包显式声明依赖和 `typecheck` 脚本；CI 跑 `pnpm -r typecheck`。
- `tsconfig.base.json`：`strict`、`noUncheckedIndexedAccess`、`exactOptionalPropertyTypes`、`verbatimModuleSyntax`、`lib: ["ES2022"]`（无 DOM）。`packages/webgpu`、`packages/three`、`apps/playground` 补充 `DOM` 与 `types: ["@webgpu/types"]`。
- 锁定：`three@0.187.0`、`@types/three@0.187.0`、`@webgpu/types@0.1.74`、`vite@6.4.6`。不要用 Vite 7/8（与 `engines.node >=20.12` + `engine-strict` 冲突）。
- 导入：`three/webgpu`、`three/tsl`、`three/addons/loaders/GLTFLoader.js`。
- 内部 TS 导入不带 `.ts` 后缀（与 `@neutex/format` 一致）。
- 默认 `pnpm test` 排除 `*.webgpu.test.ts`，以免 GitHub runner 没有 WebGPU 时静默跳过或失败。真实 WGSL 用 `pnpm test:webgpu`。

## 2. 官方 Intel TSNC（36d994a）精确数学

- 固定 3 层 MLP。其它层数明确报错。
- 输入 12 维 = 最多 4 张 latent 的 RGB（`latent*3+{0,1,2}`），不足 4 张补 0。
- 隐层 16/32/64；输出 6/9/12。
- 权重**列主序**：`index = c * stride + r`，`out_r = bias_r + Σ_c W[c*stride+r] * in_c`。
- 激活全网络共用，**只作用于前两个隐层，最后一层不加激活**：
  - `RELU (0)`: `max(x, 0)`
  - `SILU (1)`: `x / (1 + exp(-x))`
  - `GELU (2)`: `0.5 * x * (1 + x / sqrt(0.544790 + x * x))`（官方平方根近似，不用 tanh）
- BC1：RGB565 端点位复制扩展到 8-bit；`c0 > c1` 四色 `(2*c0+c1)/3`、`(c0+2*c1)/3`；否则三色 `(c0+c1)/2`，索引 3 为透明黑 `(0,0,0,0)`。
- Latent 按 `bc1-rgba-unorm` 上传，不做 sRGB 解码。输出截断到 `[0, 1]`。
- CPU 参考解码器与 WGSL 使用同一套公式。GPU 断言基于读回，不是 TS 重写。

## 3. Neutex 约定（不改 spec）

- `shiftX` / `shiftY`：解析后保留，**不应用**。
- 颜色空间：`baseColor` / `emissive` 按 sRGB 解释，着色时转线性；其余按线性。
- `normalXY`：`n = c * 2 - 1`，`z = sqrt(max(0, 1 - x² - y²))`。
- `metallicRoughness` 通道顺序：`[metallic, roughness]`。
- 不使用 schema 未定义字段（`texCoord`、`colorSpace` 等）。UV 用 glTF 核心纹理的 texCoord。若实现发现必须加字段，停下来报告，不自行放宽 schema。

## 4. 四个已知缺陷

### 缺陷 1：rg32uint mip 级数超限

`texture_2d` 的 mip 上限无法覆盖 4096²（13 级）和 2048²（12 级）。改为 `texture_2d_array<u32>`：每级 mip 占一层，层数 = mipCount，第 m 层左上角写 `blocksX_m × blocksY_m`，`textureLoad(tex, coord, layer=m, 0)`。覆盖 4096²、2048²、非 2 的幂尺寸。

### 缺陷 2：WGSL 保留字 `meta`

禁止生成 WGSL 保留字。元数据用 `latentInfo` 等。测试扫描生成源；真实设备 `getCompilationInfo()` 无 error。

### 缺陷 3：尾部 2×2 / 1×1 mip 上传

BC1 每级按物理块对齐 `blocksX*4 × blocksY*4` 上传，`bytesPerRow = rowPitch`。`writeTexture` 不需 256B 填充。官方样例 `mip.data` 可能有非 4 对齐 `byteOffset`（例如 1399），必须 `mip.data.slice()` 再构造 TypedArray。监听 `uncapturederror` 为空。

### 缺陷 4：playground 画布空白

推荐启动参数（不要 `--use-angle=swiftshader`）：

```
VK_DRIVER_FILES=<chrome>/vk_swiftshader_icd.json
--no-sandbox --enable-unsafe-webgpu --enable-features=Vulkan --use-angle=vulkan
```

Playground 提供 `favicon.svg`，避免 console 404。验证 `device.lost` 与 `pageerror` 为空，截图非空白。

探针（本 VM）：Chrome 157.0.8103.50，ICD `/opt/google/chrome/vk_swiftshader_icd.json`，adapter `google/swiftshader`，`texture-compression-bc` 可用。

## 5. 误差对照口径

- 主比对：显式 mip 级 + mip 内双线性。网格 16×16，mip 0。
- 报告 test1 / test2 的 BC1 vs CPU、rg32uint vs CPU、BC1 vs rg32uint 的 MaxAbsErr、MAE、PSNR（分通道与整体）。
- 同一模式下每通道 MaxAbsErr ≤ 2/255。超出必须说明原因。
- 本 VM 为 **SwiftShader 软件适配器**。rg32uint vs CPU 约 5e-7。BC1 网格读回必须与 CPU/`rg32uint` 使用同一套显式 mip + 纹素中心双线性：`neutexSampleBc1` 在 fragment 里 nearest 取 2×2 再 mix。Compute 里对 `bc1-rgba-unorm` 直接 `textureSampleLevel`（硬件双线性）曾得到 0.67/0.73 的假误差（playground 片元路径与软解几乎一致，说明不是「SwiftShader 解压本身不行」）。超限现在是硬断言。修复后 test1/test2 BC1 vs CPU / BC1 vs rg32uint 约 2.4e-4，均 ≤ 2/255。

## 6. Three.js 0.187 TSL 实现要点

- `wgslFn` 用 `WGSLNodeFunction` 解析，源必须从第一个 `fn` 开始。模块级 `const` 放在 `fn` 之前会导致解析失败、材质变黑。TSL 源以 `fn neutexInferOnce` 开头，层尺寸写在函数体内。
- 单次推理：`infer(args).toVar("neutexDecoded")`，再分到各插槽。
- 整数 `DataArrayTexture` 必须 `setSampler(false)`；过滤采样器不能绑 `rg32uint`。
- 不要设 `internalFormat: "RG32UI"`（WebGL 名）。Three WebGPU 会把它当成 GPU format，创建失败后落到 1×1 默认纹理，软解路径变成恒定色。应让 `RGIntegerFormat` + `UnsignedIntType` 映射到 `rg32uint`。
- 热力图不能把两套完整 TSL 图合成一张材质（采样纹理数超过 per-stage 16）。改为单一 `neutexHeatmap` WGSL：共享权重，两条 latent 路径各跑一次 MLP。
- Playground 对比视图用 `MeshBasicNodeMaterial` 显示 albedo，避免 PBR 金属度在无 IBL 时把球画黑。`GLTFLoader` 插件仍使用 `MeshStandardNodeMaterial`。

## 7. 素材与许可

- 几何体全部程序化：`SphereGeometry`、`BoxGeometry`、`PlaneGeometry`、`TorusKnotGeometry`。
- 官方样例通过 `pnpm fetch-samples` 下载到 `.cache/tsnc-samples/`，不入库。
  - commit `36d994ae983f498a7c32dc63e65a80ea7866103b`
  - `test1.tsnc` sha256 `af182671ec5dde2d54191a4ae42a8e6038ba5f5025989b209725ea645289a0fc`
  - `test2.tsnc` sha256 `8cf1732b23e9d5177db2e410aa1a9d79485ef417858e433c4abd2cfa88eca3fd`
- 无外部网格/贴图素材。不引入 RTXNTC 或 GameTechDev 示例仓库。

## 8. 基线变更

PR #1 已 squash 合入 `master`（`07bef7b`）。T-5 开发分支从该提交长出，草稿 PR 的 base 为 `master`，不再以 `cursor/neutex-format-skeleton-3a77` 为 base。`packages/format/**` 与 `spec/**` 相对 `07bef7b` 的 diff 为空。

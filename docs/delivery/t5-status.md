# T-5 状态

**完成。** 草稿 PR #2 以 `master` 为 base。B1 空白画布改为解码 canvas 像素并硬断言；B2 证据 SHA 由 CI `verify-evidence-sha` 约束。不合并、不发 npm、不部署演示页。

因 PR #1 已 squash 合入 master（`07bef7be3ad7c673286469b7b52a93b6fe2445e9`），本 PR 改以 `master` 为 base。

## 完成

- `@neutex/webgpu`：四级阶梯检测（Tier 2 仅接口/检测）、官方 3 层 MLP、BC1 硬件路径、rg32uint `texture_2d_array` 软解、CPU 参考、WGSL 生成、保留字扫描。
- `@neutex/three`：TSL `neutexInferOnce` 单次 `.toVar()`、`NEUTEX_texture_neural` 的 `GLTFLoader.register` 插件、同屏热力图。
- `apps/playground`：Vite 演示页，程序化球/立方体/平面/圆环结，test1/test2 与强制路径切换，三视图同屏。
- 文档：`docs/delivery/t5-contract.md`（契约原文）、`t5-research.md`、`t5-evidence.md`、`t5-status.md`。
- 云端 VM 上 Chrome 157 + SwiftShader Vulkan 探针与 `pnpm test:webgpu` 已通过。
- `packages/format/**` 与 `spec/**` 未改；`exports.test.ts` 通过。
- 草稿 PR https://github.com/reed-soul/neutex/pull/2。CI **不跑** WebGPU；WebGPU 部分未在 CI 验证，证据见本 VM 日志与截图。
- 提交 A（代码/测试/CI 校验）`c7a6a7d836efce002232ec58eb7e7146d1a3be10`。本提交在该 SHA 之后仅更新 `docs/delivery/` 文档，未改动代码与测试。
- 提交 A 的 GitHub Actions：[run 50041830665](https://github.com/reed-soul/neutex/actions/runs/50041830665) · [Node 20](https://github.com/reed-soul/neutex/actions/runs/50041830665/job/154265688978) · [Node 22](https://github.com/reed-soul/neutex/actions/runs/50041830665/job/154265688690)。

## 已知限制（写入证据，不是静默跳过）

- 适配器是软件 SwiftShader，不代表真实 GPU 的 BC 过滤精度与性能。
- BC1 vs CPU / BC1 vs rg32uint 约 2.4e-4（硬件纹素解码 + rgba16float 读回），低于 2/255。rg32uint vs CPU 约 5e-7。
- 官方 4096² 样例在本 VM 软渲染下每条 GPU job 约 0.7–1.0s，未超时。
- **rg32uint 显存**：`texture_2d_array<u32>` 每一层按 mip0 的 `blocksX×blocksY` 分配。官方 4096² latent 约 1024×1024 块 × 2 × 4 字节 ≈ 8MB/层，13 级合计约 104MB/张 latent；四张 latent 时移动端压力大。后续可按每级真实块数做稀疏层或 mip-chain 纹理，而不是用 mip0 铺满每一层。
- **无 WebGPU 的界面降级**：playground 与测试覆盖的是强制 `fallback` 路径（以及能力检测单测里 `hasWebGPU: false → Tier 3`）。本 CI/云端 VM 始终有 SwiftShader WebGPU，因此没有在「浏览器完全没有 `gpu`/`requestAdapter`」的真实环境里跑过 UI 降级。原因：云端探针和 GitHub runner 都拿不到这种设备；要补的话需要 mock `navigator.gpu` 或在无 WebGPU 的浏览器里再截一帧。

## 非阻塞项处置

1. **`pnpm test:webgpu` 覆盖已提交截图**：已修。默认写临时目录；仅 `UPDATE_SCREENSHOTS=1` 时更新 `docs/delivery/t5-screenshots/`。
2. **Tier 3 三列标题仍显示 BC1/rg32/heatmap**：已修。降级时三列标题均为 `Tier 3 fallback (core texture)`。
3. **球面上数字镜像**：已核对，**不改 UV**。`CompressedTexture.flipY` 在 Three.js 中只读且恒为 `false`（压缩纹理无法在上传时翻 Y）；`DataTexture.flipY` 默认 `false`；WebGPU `WGSLNodeBuilder.isFlipY()` 恒为 `false`。这与 GPU 侧 BC1/rg32 数据原点（左上）一致。截图里数字左右对调来自 `SphereGeometry` 默认 U（`1 - φ/2π`），不是贴图上传翻错。两条路径一致（热力图近黑）。若改球体 UV，会与 Three.js 默认几何以及 glTF 网格 UV 分叉。
4. **`three` 锁死 0.187.0**：`devDependencies` / playground 仍钉 `0.187.0` 与 `@types/three@0.187.0` 以保证可复现；`@neutex/three` 的 `peerDependencies` 已放宽为 `>=0.187.0 <1.0.0`。
5. **rg32uint 每层按 mip0 分配**：见上方已知限制，不在本 PR 改上传布局。
6. **界面层无 WebGPU 只测了强制降级**：见上方已知限制。

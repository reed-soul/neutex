# T-5 状态

**完成。** 草稿 PR #2 以 `master` 为 base。BC1 网格读回已与 CPU/`rg32uint` 对齐（≤ 2/255 硬断言）。不合并、不发 npm、不部署演示页。CI 以 PR checks 的 Node 20 / Node 22 为准。

因 PR #1 已 squash 合入 master（`07bef7be3ad7c673286469b7b52a93b6fe2445e9`），本 PR 改以 `master` 为 base。

## 完成

- `@neutex/webgpu`：四级阶梯检测（Tier 2 仅接口/检测）、官方 3 层 MLP、BC1 硬件路径、rg32uint `texture_2d_array` 软解、CPU 参考、WGSL 生成、保留字扫描。
- `@neutex/three`：TSL `neutexInferOnce` 单次 `.toVar()`、`NEUTEX_texture_neural` 的 `GLTFLoader.register` 插件、同屏热力图。
- `apps/playground`：Vite 演示页，程序化球/立方体/平面/圆环结，test1/test2 与强制路径切换，三视图同屏。
- 文档：`docs/delivery/t5-contract.md`（契约原文）、`t5-research.md`、`t5-evidence.md`、`t5-status.md`。
- 云端 VM 上 Chrome 157 + SwiftShader Vulkan 探针与 `pnpm test:webgpu` 已通过。
- `packages/format/**` 与 `spec/**` 未改；`exports.test.ts` 通过。
- 草稿 PR https://github.com/reed-soul/neutex/pull/2：Node 20 / Node 22 以 [PR checks](https://github.com/reed-soul/neutex/pull/2/checks) 为准。CI **不跑** WebGPU；WebGPU 部分未在 CI 验证，证据见本 VM 日志与截图。

## 已知限制（写入证据，不是静默跳过）

- 适配器是软件 SwiftShader，不代表真实 GPU 的 BC 过滤精度与性能。
- BC1 vs CPU / BC1 vs rg32uint 约 2.4e-4（硬件纹素解码 + rgba16float 读回），低于 2/255。rg32uint vs CPU 约 5e-7。
- 官方 4096² 样例在本 VM 软渲染下每条 GPU job 约 0.7–1.0s，未超时。

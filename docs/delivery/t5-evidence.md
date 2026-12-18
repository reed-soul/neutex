# T-5 证据

NEUTEX_EVIDENCE_COMMIT=cbb63181e58cee973b580d07e2bf2fa7c27c1ad3

基线：`07bef7be3ad7c673286469b7b52a93b6fe2445e9`（`origin/master`，PR #1 squash）。完整命令输出在 `docs/delivery/t5-logs/`。测试计数只引用日志原文，不手写。

`shiftX`/`shiftY` 不应用；`baseColor`/`emissive` 按 sRGB 转线性；`normalXY` 为 `*2-1` 并重建 Z；`metallicRoughness` 顺序为 `[metallic, roughness]`。未使用 schema 未定义字段。`spec/**` 未改。

## 1. 类型检查与构建

命令：`pnpm install --frozen-lockfile`、`pnpm -r typecheck`、`pnpm playground:build`。

`pnpm --version` 原文：`9.15.9`。`node -v` 原文：`v22.24.0`。

安装日志原文（`docs/delivery/t5-logs/pnpm-install-frozen.txt`）：

```
Scope: all 5 workspace projects
Lockfile is up to date, resolution step is skipped
Already up to date

Done in 589ms using pnpm v9.15.9
```

typecheck 原文（`docs/delivery/t5-logs/pnpm-typecheck.txt`）：

```
Scope: 4 of 5 workspace projects
packages/format typecheck$ tsc --noEmit
packages/format typecheck: Done
packages/webgpu typecheck$ tsc --noEmit
packages/webgpu typecheck: Done
packages/three typecheck$ tsc --noEmit
packages/three typecheck: Done
apps/playground typecheck$ tsc --noEmit
apps/playground typecheck: Done
```

playground `vite build` 原文（`docs/delivery/t5-logs/playground-vite-build.txt`）：

```
vite v6.4.6 building for production...
transforming...
✓ 41 modules transformed.
...
✓ built in 3.68s
```

## 2. 原有 format 测试不受影响

命令：`pnpm test`。完整日志：`docs/delivery/t5-logs/pnpm-test.txt`。

日志原文：

```
 ✓ packages/format/test/exports.test.ts (4 tests) 6ms
...
 Test Files  16 passed (16)
      Tests  73 passed (73)
   Start at  11:22:01
```

`git diff 07bef7b -- packages/format spec` 为空（`docs/delivery/t5-logs/format-spec.diff` 零字节）。

## 3. WGSL 在真实 WebGPU 中执行

完整日志：`docs/delivery/t5-logs/pnpm-test-webgpu.log`。断言基于 GPU 读回（`decodeGpuGrid` → storage buffer），不是 TS 重写。`compileTsl: true` 对生成 TSL WGSL 调用 `createShaderModule` + `getCompilationInfo`。

日志原文：

```
WEBGPU_ADAPTER {
  "chromeVersion": "Google Chrome 157.0.8103.50",
  "launch": [
    "--no-sandbox",
    "--enable-unsafe-webgpu",
    "--enable-features=Vulkan",
    "--use-angle=vulkan",
    "--headless=new",
    "--disable-dev-shm-usage"
  ],
  "icd": "/opt/google/chrome/vk_swiftshader_icd.json",
  "adapter": {
    "vendor": "google",
    "architecture": "swiftshader",
    "isSoftwareAdapter": true,
    ...
    "hasBc": true,
    "isFallbackAdapter": true
  }
}
```

```
 Test Files  2 passed (2)
      Tests  9 passed (9)
   Start at  11:25:49
```

测试不得在无适配器时跳过：`expect(result.adapter.features.length, "adapter must exist; tests must not skip").toBeGreaterThan(0)`。

## 4. 两条路径重建误差

口径：mipLevel 0，filter bilinear（CPU / rg32uint / BC1 网格读回均为「纹素中心 −0.5 + 2×2 mix」），grid 16×16。CPU 参考为官方列主序 MLP + BC1 三色模式。阈值 2/255 ≈ 0.007843。软件适配器：`google/swiftshader`。BC1 网格读回走片元着色器（与 playground 相同的 `textureSampleLevel` 阶段），不用 compute 里对压缩纹理做硬件双线性。超限硬断言，测试失败。

日志原文摘要（全文见 `pnpm-test-webgpu.log`）：

| 样本 | 对比 | maxAbsErr | mae | psnr |
| --- | --- | --- | --- | --- |
| test1 | rg32uint vs CPU | `5.178153514862061e-7` | `4.460485393388404e-8` | `142.5393083251058` |
| test1 | BC1 vs CPU | `0.00024402141571044922` | `0.0000761415010654471` | `79.52002372568737` |
| test1 | BC1 vs rg32uint | `0.00024402141571044922` | `0.00007614330388605595` | `79.51995351439297` |
| test2 | rg32uint vs CPU | `2.384185791015625e-7` | `3.0388441195504534e-8` | `146.1329551305288` |
| test2 | BC1 vs CPU | `0.00024330615997314453` | `0.0000729262125484335` | `79.9178827714792` |
| test2 | BC1 vs rg32uint | `0.00024330615997314453` | `0.00007292627479829307` | `79.91778603580279` |

两条路径每通道 maxAbsErr 均 ≤ 2/255。根因：先前 compute `textureSampleLevel` 对 `bc1-rgba-unorm` 做硬件双线性，与 CPU/`rg32uint` 的纹素中心双线性不是同一套采样；playground 片元路径本来就与软解接近。网格读回改为 `neutexSampleBc1`（nearest 纹素中心 + 与 CPU 相同的 bilinear）并在 fragment 执行。

## 5. 缺陷 1：rg32uint mip 超限

官方 test1 latent0：4096²、13 级；latent2：2048²、12 级。日志断言：

```
expect(soft.latentMips[0]).toMatchObject({ width: 4096, height: 4096, mipCount: 13 });
expect(soft.latentMips[2]).toMatchObject({ width: 2048, height: 2048, mipCount: 12 });
```

非 2 的幂：`synthetic:npot`（6×10，4 级）上传并解码，`maxAbsErr` ≤ 2/255。

修复前：`texture_2d<u32>` 无法容纳 13 级 mip。现为 `texture_2d_array<u32>`，每级一层。

## 6. 缺陷 2：保留字 `meta`

`packages/webgpu/test/reserved-words.test.ts` 日志原文：

```
 ✓ packages/webgpu/test/reserved-words.test.ts (1 test) 22ms
```

真实设备：`compile.hasError === false`，`tslCompile.hasError === false`，`reserved: []`。生成 TSL 以 `fn neutexInferOnce` 开头，不含 `meta`。

## 7. 缺陷 3：尾部 mip 上传

日志原文 `TEST1_TAIL_MIPS`：mip11（2×2）与 mip12（1×1）`uncapturedErrors: []`，rg32uint vs CPU maxAbsErr 分别为 `2.384185791015625e-7` 与 `5.960464477539063e-8`。

合成 8×8 的 mip 2/3（2×2、1×1）两条路径 `uncapturedErrors` 为空。BC1 上传尺寸为 `blocksX*4 × blocksY*4`；`mip.data.slice()` 处理非对齐 `byteOffset`。

## 8. 缺陷 4：画布空白

推荐参数打开 playground。整页截图（仅 `UPDATE_SCREENSHOTS=1` 时写入仓库）：

- `docs/delivery/t5-screenshots/playground-test1.png`
- `docs/delivery/t5-screenshots/playground-test2.png`
- `docs/delivery/t5-screenshots/playground-fallback.png`

空白断言不再用整页 PNG 压缩字节方差。测试对 `#view-bc1` / `#view-soft` 分别 `locator.screenshot()`，用无依赖 PNG 解码器得到 RGBA，统计相对场景背景 `rgb(7,11,22)` / CSS `#000` 的非背景像素占比，硬断言 `> 0.10`。空画布反例：`packages/webgpu/test/png-rgba.test.ts` 对纯背景 PNG 调用同一函数，断言 `nonBackgroundRatio < 0.10` 且 `assertCanvasNotBlank` 抛错。

日志原文（`docs/delivery/t5-logs/pnpm-test-webgpu.log`）：

```
CANVAS_PIXELS {"label":"test1 #view-bc1","width":488,"height":367,"background":{"r":7,"g":11,"b":22},"channelDelta":16,"pixelCount":179096,"nonBackgroundCount":80594,"nonBackgroundRatio":0.4500044668780989}
CANVAS_PIXELS {"label":"test1 #view-soft","width":488,"height":367,"background":{"r":7,"g":11,"b":22},"channelDelta":16,"pixelCount":179096,"nonBackgroundCount":80594,"nonBackgroundRatio":0.4500044668780989}
CANVAS_PIXELS {"label":"test2 #view-bc1","width":488,"height":367,"background":{"r":7,"g":11,"b":22},"channelDelta":16,"pixelCount":179096,"nonBackgroundCount":80583,"nonBackgroundRatio":0.44994304730423906}
CANVAS_PIXELS {"label":"test2 #view-soft","width":488,"height":367,"background":{"r":7,"g":11,"b":22},"channelDelta":16,"pixelCount":179096,"nonBackgroundCount":80583,"nonBackgroundRatio":0.44994304730423906}
PLAYGROUND_STATUS_TEST1 test1.tsnc layers=3 out=9 adapter=google/swiftshader software=true bc=true no pageerror/device.lost
PLAYGROUND_STATUS_TEST2 test2.tsnc layers=3 out=9 adapter=google/swiftshader software=true bc=true no pageerror/device.lost
```

`device.lost` 与 pageerror 为空。未使用 `--use-angle=swiftshader`。

## 9. Three.js TSL 编译与集成

浏览器 `WebGPURenderer` + TSL：`bc1CompiledLen: 6752`、`softCompiledLen: 8851`，`bc1Error`/`softError` 空。生成的 fragment 含 `neutexInferOnce`，`bc1Calls:1`、`softCalls:1`（定义除外只调用一次）。

GLTF 插件日志原文：

```
GLTF_PLUGIN {"ok":true,"materialName":"neutex-gltf-fixture","path":"rg32uint"}
```

`packages/three/test/plugin.test.ts`：插件名 `NEUTEX_texture_neural`，JSON 不含 `texCoord`/`colorSpace`。

## 10. 阶梯与降级

`packages/webgpu/test/capabilities.test.ts` 日志原文：

```
 ✓ packages/webgpu/test/capabilities.test.ts (5 tests) 3ms
```

覆盖：有 BC → Tier 0；无 BC → Tier 1；强制 Tier 1；无 WebGPU → Tier 3；强制 Tier 2 抛错。

Playground 强制 fallback 截图：`docs/delivery/t5-screenshots/playground-fallback.png`，状态原文 `Tier 3 fallback (google/swiftshader software=true bc=true)`。

## 11. playground 实际渲染

test1 / test2 同屏三视图截图见第 8 项。console GPUValidationError 列表原文为 `[]`。pageerror 空。三条视图：BC1 hardware、rg32uint software、Difference heatmap。

## 12. CI

草稿 PR https://github.com/reed-soul/neutex/pull/2（base `master`，draft）。禁止用会变的 `/pull/2/checks` 链接。

证据代码提交 / 提交 A：`cbb63181e58cee973b580d07e2bf2fa7c27c1ad3`（PR #2 squash 合入 `master` 的提交；pre-squash 对象 `c7a6a7d836efce002232ec58eb7e7146d1a3be10` 不在 `master` 祖先里）。

GitHub Actions（PR #2 原分支 CI，含 `verify-evidence-sha`）：

- run：https://github.com/reed-soul/neutex/actions/runs/50041830665
- Node 20：https://github.com/reed-soul/neutex/actions/runs/50041830665/job/154265688978
- Node 22：https://github.com/reed-soul/neutex/actions/runs/50041830665/job/154265688690

workflow：`.github/workflows/ci.yml`，job 名 `Node 20` 与 `Node 22`。CI 跑 `pnpm install --frozen-lockfile`、`pnpm -r typecheck`、`pnpm test`、`node scripts/verify-evidence-sha.mjs`，**不跑** `pnpm test:webgpu`。未新增 WebGPU job。

本提交在 `cbb63181e58cee973b580d07e2bf2fa7c27c1ad3` 之后仅更新 `docs/delivery/` 文档，未改动 WebGPU / Three / playground 实现。

**WebGPU 部分未在 CI 验证。** 云端 VM 真实执行见 `docs/delivery/t5-logs/pnpm-test-webgpu.log`（头行 `NEUTEX_EVIDENCE_META commit=cbb63181e58cee973b580d07e2bf2fa7c27c1ad3 dirty=false`）与 `docs/delivery/t5-screenshots/`。

## 13. 素材与许可

几何体为 Three.js 程序化生成（球、立方体、平面、圆环结）。无外部网格。

官方样例：`intel/tsnc` commit `36d994ae983f498a7c32dc63e65a80ea7866103b`。

- test1.tsnc sha256 `af182671ec5dde2d54191a4ae42a8e6038ba5f5025989b209725ea645289a0fc`
- test2.tsnc sha256 `8cf1732b23e9d5177db2e410aa1a9d79485ef417858e433c4abd2cfa88eca3fd`

`git ls-files '*.tsnc'` 为空（`docs/delivery/t5-logs/git-ls-files-tsnc.txt` 零字节）。

## 14. 评审意见

未使用 schema 未定义字段；`spec/**` 相对 `07bef7b` 未改。测试数引用日志原文：`Tests  73 passed (73)`、`Tests  9 passed (9)`。证据代码提交 `cbb63181e58cee973b580d07e2bf2fa7c27c1ad3`。本提交在该 SHA 之后仅更新 `docs/delivery/` 文档。

`git diff --stat 07bef7b...HEAD` 原文（完整副本 `docs/delivery/t5-logs/git-diff-stat.txt`）：

```
 .github/workflows/ci.yml                           |   5 +
 .gitignore                                         |   1 +
 README.md                                          |  30 +-
 apps/playground/index.html                         |  62 ++
 apps/playground/package.json                       |  29 +
 apps/playground/public/favicon.svg                 |   4 +
 apps/playground/src/main.ts                        | 297 +++++++++
 apps/playground/src/scene.ts                       |  95 +++
 apps/playground/src/style.css                      | 143 +++++
 apps/playground/tsconfig.json                      |  11 +
 apps/playground/vite.config.ts                     |  60 ++
 docs/delivery/t5-contract.md                       |  80 +++
 docs/delivery/t5-evidence.md                       | 324 ++++++++++
 docs/delivery/t5-logs/format-spec.diff             |   0
 docs/delivery/t5-logs/git-diff-stat.txt            |  77 +++
 docs/delivery/t5-logs/git-ls-files-tsnc.txt        |   0
 docs/delivery/t5-logs/playground-vite-build.txt    |  22 +
 docs/delivery/t5-logs/pnpm-install-frozen.txt      |   5 +
 docs/delivery/t5-logs/pnpm-test-webgpu.log         | 672 +++++++++++++++++++++
 docs/delivery/t5-logs/pnpm-test.txt                | 267 ++++++++
 docs/delivery/t5-logs/pnpm-typecheck.txt           |   9 +
 docs/delivery/t5-research.md                       |  93 +++
 .../t5-screenshots/playground-fallback.png         | Bin 0 -> 80149 bytes
 docs/delivery/t5-screenshots/playground-test1.png  | Bin 0 -> 221660 bytes
 docs/delivery/t5-screenshots/playground-test2.png  | Bin 0 -> 215586 bytes
 docs/delivery/t5-status.md                         |  34 ++
 package.json                                       |   4 +
 packages/three/README.md                           |   7 +
 packages/three/package.json                        |  38 ++
 packages/three/src/heatmap.ts                      |  93 +++
 packages/three/src/index.ts                        |  21 +
 packages/three/src/material.ts                     | 196 ++++++
 packages/three/src/plugin.ts                       | 188 ++++++
 packages/three/src/textures.ts                     | 159 +++++
 packages/three/test/plugin.test.ts                 |  28 +
 packages/three/tsconfig.json                       |  11 +
 packages/webgpu/README.md                          |  21 +
 packages/webgpu/package.json                       |  35 ++
 packages/webgpu/src/capabilities.ts                | 172 ++++++
 packages/webgpu/src/conventions.ts                 |  27 +
 packages/webgpu/src/cpu/bc1.ts                     | 132 ++++
 packages/webgpu/src/cpu/decode.ts                  |  65 ++
 packages/webgpu/src/cpu/mlp.ts                     | 157 +++++
 packages/webgpu/src/cpu/sample.ts                  |  58 ++
 packages/webgpu/src/errors.ts                      |  23 +
 packages/webgpu/src/gpu/chrome.ts                  |  76 +++
 packages/webgpu/src/gpu/decode.ts                  | 398 ++++++++++++
 packages/webgpu/src/gpu/resources.ts               | 205 +++++++
 packages/webgpu/src/gpu/spec.ts                    |  68 +++
 packages/webgpu/src/gpu/wgsl.ts                    | 462 ++++++++++++++
 packages/webgpu/src/index.ts                       |  61 ++
 packages/webgpu/src/metrics.ts                     |  73 +++
 packages/webgpu/src/require.ts                     |  14 +
 packages/webgpu/src/reserved-words.ts              | 203 +++++++
 packages/webgpu/test/bc1.test.ts                   |  34 ++
 packages/webgpu/test/browser/index.html            |  12 +
 packages/webgpu/test/browser/main.ts               | 136 +++++
 packages/webgpu/test/capabilities.test.ts          |  41 ++
 packages/webgpu/test/conventions.test.ts           |  33 +
 packages/webgpu/test/gpu.webgpu.test.ts            | 186 ++++++
 packages/webgpu/test/helpers/build.ts              | 155 +++++
 packages/webgpu/test/helpers/canvas-pixels.ts      | 102 ++++
 packages/webgpu/test/helpers/harness.ts            | 108 ++++
 packages/webgpu/test/helpers/png-rgba.ts           | 390 ++++++++++++
 packages/webgpu/test/mlp.test.ts                   |  65 ++
 packages/webgpu/test/playground.webgpu.test.ts     | 234 +++++++
 packages/webgpu/test/png-rgba.test.ts              | 106 ++++
 packages/webgpu/test/reserved-words.test.ts        |  34 ++
 packages/webgpu/tsconfig.json                      |  10 +
 pnpm-lock.yaml                                     | 383 ++++++++----
 pnpm-workspace.yaml                                |   1 +
 scripts/evidence-meta.mjs                          |  26 +
 scripts/run-webgpu-tests.mjs                       |  28 +
 scripts/verify-evidence-sha.mjs                    | 182 ++++++
 vitest.config.ts                                   |   1 +
 vitest.webgpu.config.ts                            |  12 +
 76 files changed, 7468 insertions(+), 126 deletions(-)
```


## 15. 文档

| 路径 | 说明 |
| --- | --- |
| `docs/delivery/t5-contract.md` | 契约原文，未改写 |
| `docs/delivery/t5-research.md` | 调研与设计决定 |
| `docs/delivery/t5-evidence.md` | 本文件 |
| `docs/delivery/t5-status.md` | 状态；记录 base 改为 master `07bef7b` |

未覆盖 T-4 的 `docs/delivery/{contract,research,evidence,status}.md`。

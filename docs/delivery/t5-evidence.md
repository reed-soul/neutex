# T-5 证据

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

Done in 568ms using pnpm v9.15.9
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
✓ built in 1.84s
```

## 2. 原有 format 测试不受影响

命令：`pnpm test`。完整日志：`docs/delivery/t5-logs/pnpm-test.txt`。

日志原文：

```
 ✓ packages/format/test/exports.test.ts (4 tests) 6ms
...
 Test Files  15 passed (15)
      Tests  68 passed (68)
   Start at  10:39:40
```

`git diff 07bef7b -- packages/format spec` 为空（`docs/delivery/t5-logs/format-spec.diff` 零字节）。

## 3. WGSL 在真实 WebGPU 中执行

完整日志：`docs/delivery/t5-logs/pnpm-test-webgpu.txt`。断言基于 GPU 读回（`decodeGpuGrid` → storage buffer），不是 TS 重写。`compileTsl: true` 对生成 TSL WGSL 调用 `createShaderModule` + `getCompilationInfo`。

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
   Start at  10:44:18
```

测试不得在无适配器时跳过：`expect(result.adapter.features.length, "adapter must exist; tests must not skip").toBeGreaterThan(0)`。

## 4. 两条路径重建误差

口径：mipLevel 0，filter bilinear，grid 16×16。CPU 参考为官方列主序 MLP + BC1 三色模式。阈值 2/255 ≈ 0.007843。软件适配器：`google/swiftshader`。

日志原文摘要（全文见 `pnpm-test-webgpu.txt`）：

| 样本 | 对比 | maxAbsErr | mae | psnr |
| --- | --- | --- | --- | --- |
| test1 | rg32uint vs CPU | `5.178153514862061e-7` | `4.460485393388404e-8` | `142.5393083251058` |
| test1 | BC1 vs CPU | `0.6676118038594723` | `0.10754977465290318` | `14.461202881938052` |
| test1 | BC1 vs rg32uint | `0.6676115393638611` | `0.10754977809523956` | `14.461202695526245` |
| test2 | rg32uint vs CPU | `2.384185791015625e-7` | `3.0388441195504534e-8` | `146.1329551305288` |
| test2 | BC1 vs CPU | `0.7298661191016436` | `0.08949979553209333` | `14.761246886730559` |
| test2 | BC1 vs rg32uint | `0.7298660837113857` | `0.0894997954520578` | `14.761246794279659` |

rg32uint 每通道 maxAbsErr 均 ≤ 2/255。

BC1 超出阈值，日志原文：

```
TEST1_BC1_OVER_LIMIT_REASON {
  "reason": "software SwiftShader BC1 hardware filtering vs CPU decode-then-bilinear; not a bit-identical path",
  "limit": 0.00784313725490196,
  "maxAbsErr": 0.6676118038594723
}
TEST2_BC1_OVER_LIMIT_REASON {
  "reason": "software SwiftShader BC1 hardware filtering vs CPU decode-then-bilinear; not a bit-identical path",
  "limit": 0.00784313725490196,
  "maxAbsErr": 0.7298661191016436
}
```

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
 ✓ packages/webgpu/test/reserved-words.test.ts (1 test) 7ms
```

真实设备：`compile.hasError === false`，`tslCompile.hasError === false`，`reserved: []`。生成 TSL 以 `fn neutexInferOnce` 开头，不含 `meta`。

## 7. 缺陷 3：尾部 mip 上传

日志原文 `TEST1_TAIL_MIPS`：mip11（2×2）与 mip12（1×1）`uncapturedErrors: []`，rg32uint vs CPU maxAbsErr 分别为 `2.384185791015625e-7` 与 `5.960464477539063e-8`。

合成 8×8 的 mip 2/3（2×2、1×1）两条路径 `uncapturedErrors` 为空。BC1 上传尺寸为 `blocksX*4 × blocksY*4`；`mip.data.slice()` 处理非对齐 `byteOffset`。

## 8. 缺陷 4：画布空白

推荐参数打开 playground。截图：

- `docs/delivery/t5-screenshots/playground-test1.png`
- `docs/delivery/t5-screenshots/playground-test2.png`
- `docs/delivery/t5-screenshots/playground-fallback.png`

日志原文：

```
PLAYGROUND_STATUS_TEST1 test1.tsnc layers=3 out=9 adapter=google/swiftshader software=true bc=true no pageerror/device.lost
PLAYGROUND_DEBUG_TEST1 {"lost":[],"pageErrors":[],"bc1Error":"","softError":"","bc1CompiledLen":6752,"softCompiledLen":8851,"bc1Calls":1,"softCalls":1,...,"consoleErrors":[]}
PLAYGROUND_STATUS_TEST2 test2.tsnc layers=3 out=9 adapter=google/swiftshader software=true bc=true no pageerror/device.lost
```

`device.lost` 与 pageerror 为空。截图非空白（三列球体可见）。未使用 `--use-angle=swiftshader`。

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

对应提交：`5eda3876480317575081ca3502cba1c7f5611de2`（草稿 PR https://github.com/reed-soul/neutex/pull/2，base `master`）。

工作流 run `CI`（event=`pull_request`，conclusion=`success`）：

https://github.com/reed-soul/neutex/actions/runs/50035044325

- Node 20（conclusion=`success`）：https://github.com/reed-soul/neutex/actions/runs/50035044325/job/154242358230
- Node 22（conclusion=`success`）：https://github.com/reed-soul/neutex/actions/runs/50035044325/job/154242358702

CI workflow（`.github/workflows/ci.yml`）跑 `pnpm install --frozen-lockfile`、`pnpm -r typecheck`、`pnpm test`，**不跑** `pnpm test:webgpu`。未新增 WebGPU job。

**WebGPU 部分未在 CI 验证。** 云端 VM 真实执行见 `docs/delivery/t5-logs/pnpm-test-webgpu.txt` 与 `docs/delivery/t5-screenshots/`。

## 13. 素材与许可

几何体为 Three.js 程序化生成（球、立方体、平面、圆环结）。无外部网格。

官方样例：`intel/tsnc` commit `36d994ae983f498a7c32dc63e65a80ea7866103b`。

- test1.tsnc sha256 `af182671ec5dde2d54191a4ae42a8e6038ba5f5025989b209725ea645289a0fc`
- test2.tsnc sha256 `8cf1732b23e9d5177db2e410aa1a9d79485ef417858e433c4abd2cfa88eca3fd`

`git ls-files '*.tsnc'` 为空（`docs/delivery/t5-logs/git-ls-files-tsnc.txt` 零字节）。

## 14. 评审意见

未使用 schema 未定义字段；`spec/**` 相对 `07bef7b` 未改。测试数引用日志原文：`Tests  68 passed (68)`、`Tests  9 passed (9)`。

`git diff --stat 07bef7b...HEAD` 原文（完整副本 `docs/delivery/t5-logs/git-diff-stat.txt`）：

```
 README.md                                          |  26 +-
 apps/playground/index.html                         |  62 ++
 apps/playground/package.json                       |  29 +
 apps/playground/public/favicon.svg                 |   4 +
 apps/playground/src/main.ts                        | 268 ++++++++
 apps/playground/src/scene.ts                       |  95 +++
 apps/playground/src/style.css                      | 143 +++++
 apps/playground/tsconfig.json                      |  11 +
 apps/playground/vite.config.ts                     |  60 ++
 docs/delivery/t5-contract.md                       |  80 +++
 docs/delivery/t5-evidence.md                       | 314 ++++++++++
 docs/delivery/t5-logs/format-spec.diff             |   0
 docs/delivery/t5-logs/git-diff-stat.txt            |  68 +++
 docs/delivery/t5-logs/git-ls-files-tsnc.txt        |   0
 docs/delivery/t5-logs/playground-vite-build.txt    |  22 +
 docs/delivery/t5-logs/pnpm-install-frozen.txt      |   5 +
 docs/delivery/t5-logs/pnpm-test-webgpu.txt         | 672 +++++++++++++++++++++
 docs/delivery/t5-logs/pnpm-test.txt                | 266 ++++++++
 docs/delivery/t5-logs/pnpm-typecheck.txt           |   9 +
 docs/delivery/t5-research.md                       |  93 +++
 .../t5-screenshots/playground-fallback.png         | Bin 0 -> 78637 bytes
 docs/delivery/t5-screenshots/playground-test1.png  | Bin 0 -> 221660 bytes
 docs/delivery/t5-screenshots/playground-test2.png  | Bin 0 -> 215586 bytes
 docs/delivery/t5-status.md                         |  24 +
 package.json                                       |   3 +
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
 packages/webgpu/src/gpu/decode.ts                  | 244 ++++++++
 packages/webgpu/src/gpu/resources.ts               | 205 +++++++
 packages/webgpu/src/gpu/spec.ts                    |  68 +++
 packages/webgpu/src/gpu/wgsl.ts                    | 391 ++++++++++++
 packages/webgpu/src/index.ts                       |  61 ++
 packages/webgpu/src/metrics.ts                     |  73 +++
 packages/webgpu/src/require.ts                     |  14 +
 packages/webgpu/src/reserved-words.ts              | 203 +++++++
 packages/webgpu/test/bc1.test.ts                   |  34 ++
 packages/webgpu/test/browser/index.html            |  12 +
 packages/webgpu/test/browser/main.ts               | 136 +++++
 packages/webgpu/test/capabilities.test.ts          |  41 ++
 packages/webgpu/test/conventions.test.ts           |  33 +
 packages/webgpu/test/gpu.webgpu.test.ts            | 190 ++++++
 packages/webgpu/test/helpers/build.ts              | 155 +++++
 packages/webgpu/test/helpers/harness.ts            | 108 ++++
 packages/webgpu/test/mlp.test.ts                   |  65 ++
 packages/webgpu/test/playground.webgpu.test.ts     | 206 +++++++
 packages/webgpu/test/reserved-words.test.ts        |  31 +
 packages/webgpu/tsconfig.json                      |  10 +
 pnpm-lock.yaml                                     | 383 ++++++++----
 pnpm-workspace.yaml                                |   1 +
 vitest.config.ts                                   |   1 +
 vitest.webgpu.config.ts                            |  12 +
 68 files changed, 6312 insertions(+), 126 deletions(-)
```

CI 证据对应提交 SHA `5eda3876480317575081ca3502cba1c7f5611de2`。本文件第 12 项与 `t5-status.md` 的后续提交只补 CI 链接，不改实现。

## 15. 文档

| 路径 | 说明 |
| --- | --- |
| `docs/delivery/t5-contract.md` | 契约原文，未改写 |
| `docs/delivery/t5-research.md` | 调研与设计决定 |
| `docs/delivery/t5-evidence.md` | 本文件 |
| `docs/delivery/t5-status.md` | 状态；记录 base 改为 master `07bef7b` |

未覆盖 T-4 的 `docs/delivery/{contract,research,evidence,status}.md`。

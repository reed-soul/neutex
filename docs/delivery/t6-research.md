# T-6 调研结论

基线：`intel/tsnc@36d994ae983f498a7c32dc63e65a80ea7866103b` 与已合入的 `@neutex/format` / `spec/`（`07bef7be3ad7c673286469b7b52a93b6fe2445e9`）。本文件不重复 T-4 的字节布局表，只记录 T-6 需要的打包、编码与冲突面结论。

## 1. 基线与打包验证

- `@neutex/format` 已能严格解析 official `test1.tsnc` / `test2.tsnc`，并导出 `parseTsnc`、`validateTsnc`、`validateNeutexTextureNeuralExtension` 与 `NEUTEX_texture_neural` 类型。T-6 **不得**改这些导出。
- glTF 扩展 JSON 以 `spec/schema/` 三份 draft 2020-12 schema 为准：`additionalProperties: false`；bundle 是 `uri` **或** `{bufferView, mimeType}` 二选一；材质只有 `bundle` + `channels`；通道名只有六种。
- `@gltf-transform/core@4.5.1` 的 `Extension.write()` 发生在 buffer packing **之后**。嵌入的 `.tsnc` payload 必须在 `prewrite(PropertyType.BUFFER)` 里写入 `context.otherBufferViews`，再在 `write()` 里用 `otherBufferViewsIndexMap` 取 `bufferView` 下标。文档若无 buffer，需要先 `createBuffer()`。
- `gltf-validator@2.0.0-dev.3.10` 把未注册扩展当 warning，不把合法的 `NEUTEX_texture_neural` 当 error。打包成功的判定是 `issues.numErrors === 0`，同时再跑 ajv 与语义校验。
- 降级规则与 T-4 `spec/fallback.md` 一致：未进 `extensionsRequired` 时，被映射的语义必须仍有核心 glTF 贴图。

实测（见 `t6-logs/official-pack-cli.txt` 与 `pnpm-test.txt`）：

- `neutex pack` 嵌入 `test1.tsnc`（27,963,545 B）后，CLI 打印 `validator errors=0 warnings=0`。
- 单测 round-trip：读回 GLB 再写出，payload 与输入 `.tsnc` 逐字节相同。

## 2. 跨平台编码实测结论

官方 `tsnc_encoder`（`tools/tsnc_encoder/tsnc_encoder.cpp` 921–982）只在 Windows 11 + D3D12 GPU 上训练/编码。本环境是 Linux。契约要求：**不查找、不调用、不模拟**该编码器。

`neutex encode` 在本机（`process.platform === "linux"`）的实测：

- 退出码 `2`
- stderr：说明官方编码器仅支持 Windows 11 + D3D12，请在 Windows 上编码后用任意平台的 `neutex pack`
- 不创建输出文件

见 `t6-logs/encode-linux.txt`。Windows 路径由单测注入 `execFile`，断言参数以 `--force` 开头，并包含可重复的 `--input` 与单次 `--output`。

跨平台**最小可运行**编码走的是 `experiments/encoder-prototype/`（NumPy CPU），不是官方编码器：

| 项目 | 结果 |
| --- | --- |
| official test1/test2 parse→rewrite | `identical=True delta=0` |
| 原型 `.tsnc` `parseTsnc`/`validateTsnc` strict | `valid: true` |
| 文件画质 RGB PSNR（QAT） | 34.53 dB |
| 量化前浮点 RGB PSNR（QAT） | 37.95 dB（**不是文件画质**） |
| 常数图基线 RGB PSNR | 17.51 dB |
| QAT vs PTQ 文件 RGB PSNR | 34.53 vs 34.49 dB（同素材 64²，QAT 略好） |
| 体积 | `.tsnc` 2169 B vs PNG 10856 B vs BMP 12342 B |

结论：格式写出与打包链路可跨平台；**官方质量的编码不能跨平台**。原型证明 CPU 能写出合法 v2 文件并超过常数基线，但不能替代 D3D12 官方编码器，也不能声称 4K / mip 链 / 官方率失真。

## 3. 冲突面分析

```mermaid
flowchart LR
  subgraph windowsOnly [Windows 11 + D3D12]
    encoder["official tsnc_encoder.exe"]
  end
  subgraph anyOS [Linux / macOS / Windows]
    prepare["neutex prepare"]
    pack["neutex pack"]
    inspect["neutex inspect"]
    proto["CPU prototype writer"]
  end
  glb["input glTF"] --> prepare
  prepare --> mapping["mapping.json"]
  prepare --> tex["extracted textures"]
  tex --> encoder
  encoder --> tsnc[".tsnc v2"]
  proto --> tsnc
  mapping --> pack
  tsnc --> pack
  glb --> pack
  pack --> out["NEUTEX_texture_neural glTF"]
  tsnc --> inspect
```

| 冲突 | 处理 |
| --- | --- |
| T-4 拥有 `packages/format` 与 `spec/` | T-6 零 diff |
| T-4 拥有 `docs/delivery/{contract,research,evidence,status}.md` | T-6 只写 `t6-*` |
| T-5 PR [#2](https://github.com/reed-soul/neutex/pull/2) 也改 `pnpm-lock.yaml` | 预期 lockfile 合并冲突；T-6 只为 `@neutex/cli` 增加 `@gltf-transform/core@4.5.1` 与 `gltf-validator@2.0.0-dev.3.10`。不改 CI / workspace / 根 `package.json` |
| 根 `.gitignore` 忽略 `*.log` | 证据用 `t6-logs/*.txt` |
| commander 15 需要 Node `>=22.12` | 改用 `parseArgs`，CI Node 20 可跑 |
| 命名扫描禁止特定 Intel 形串 | 文档与代码只用 `neutex` / `NEUTEX_texture_neural` / 格式事实 `TSNC` |
| 官方编码器不可移植 | `encode` 非 Windows 硬拒绝；原型单独放 `experiments/`，README 写明不是官方编码器 |

## 4. 实现要点（已验证）

- `NodeIO.registerExtensions([NeutexTextureNeuralExtension])` 才能读写扩展。
- 通道对象不能放进 gltf-transform 的 `LiteralKeys` 图属性（类型是结构对象），因此用 `WeakMap` 存 `channels` 与 bundle payload。
- CLI 源码是 TypeScript。仓库内用 `packages/cli/bin/neutex.mjs` + `register()` 的 TS loader 运行，避免引入 `tsx` 或改根依赖。
- Ajv 的 `ajv/dist/2020` 在 Node ESM 下需要 `.js` 后缀；loader 对扩展名缺失的 subpath 做 `.js` 回退。

# T-6 证据

基线 `07bef7be3ad7c673286469b7b52a93b6fe2445e9`。日志在 `docs/delivery/t6-logs/`，首行均为 `# NEUTEX_EVIDENCE_META commit=<sha> dirty=<true|false>`。

**提交 B 只改本文件、`t6-status.md`、`t6-logs/git-diff-stat.txt`。** 提交 A 之后没有改代码、测试或原型。

## 提交绑定

| 项 | 值 |
| --- | --- |
| 提交 A SHA | `2e3c7ff4eef8fbe0a6f2ef9c7fb935e37f042808` |
| 提交 A CI | [actions/runs/50048378411](https://github.com/reed-soul/neutex/actions/runs/50048378411)（`pull_request`，`conclusion=success`，`head_sha=2e3c7ff4eef8fbe0a6f2ef9c7fb935e37f042808`） |
| Node 20 job | https://github.com/reed-soul/neutex/actions/runs/50048378411/job/154288174835 |
| Node 22 job | https://github.com/reed-soul/neutex/actions/runs/50048378411/job/154288175404 |
| 最终 HEAD SHA | 本提交（提交 B）。推送后以 PR head 为准 |
| 提交 B 范围 | 仅 `docs/delivery/t6-evidence.md`、`docs/delivery/t6-status.md`、`docs/delivery/t6-logs/git-diff-stat.txt` |

日志 META 的 `commit=` 字段是提交 A 在 amend 日志首行之前的对象 `56fc1eba034d11668ec6909221346f56dfdde228`。CI 与 PR 使用的提交 A 是 amend 后推送的 `2e3c7ff4eef8fbe0a6f2ef9c7fb935e37f042808`。

## DONE WHEN 对照

### 1. `@neutex/cli` 包、bin、依赖、parseArgs

- `packages/cli/package.json`：`name` `@neutex/cli`，`"bin": { "neutex": "./bin/neutex.mjs" }`，dependencies `@neutex/format` workspace:* + `@gltf-transform/core` 4.5.1；devDependencies `gltf-validator` 2.0.0-dev.3.10、`ajv`、`@types/node`、`typescript`。
- `packages/cli/src/cli.ts` 使用 `node:util.parseArgs`。仓库内无 `commander`。
- `packages/cli/src/gltf-validator.d.ts`：`declare module "gltf-validator"`。
- 仓库内调用：`node packages/cli/bin/neutex.mjs`（根 `package.json` 未改，故不把 bin 链到仓库根）。

日志：`cli-help.txt`（`exit=0`）。

### 2–3. `prepare` 与合成 glb 单测 / CLI

单测 `packages/cli/test/prepare.test.ts`：共享纹理组合归并到 1 个 bundle；不同纹理保持 2 个 atlas；`baseColor=[0,1,2,3]` 等；无 `texCoord` / `colorSpace` / `baseColorRGB`；写出的 `mapping.json` 可被 `pack` 接受。

CLI（`t6-logs/prepare-pack-cli.txt`）：

```
prepared 1 atlas(es) and 2 material mapping(s) in /tmp/neutex-cli-evidence/prepared
prepare_exit=0
...
packed /tmp/neutex-cli-evidence/packed.glb (1 bundle(s), validator errors=0 warnings=0)
pack_exit=0
```

两材质 `bundle: 0`，通道 `baseColor` 4 + `metallicRoughness` 2 + `occlusion` 1 + `normalXY` 2 + `emissive` 3。`encoder-manifests` 参数以 `--force` 开头，随后重复 `--input`，最后一次 `--output`。

### 4–10. `pack` 跨平台读写、schema、降级、校验器

单测 `packages/cli/test/pack.test.ts`：embed round-trip payload 相同、默认无 `extensionsRequired`、`--required` 才写、`--storage uri` 无 `bufferView`、缺核心贴图非零退出、拒绝 `baseColorRGB`/`texCoord`。

官方样例 CLI（`t6-logs/official-pack-cli.txt`）：

```
packed /tmp/neutex-cli-evidence/official-packed.glb (1 bundle(s), validator errors=0 warnings=0)
pack_exit=0
```

输出 27,965,512 B（嵌入 27,963,545 B 的 test1.tsnc 加 glTF JSON/BIN 开销）。单测同样打印 `validator errors=0 warnings=0`（`pnpm-test.txt` 中 `pack.official.test.ts`）。

`pack` 实现：`parseTsnc(..., { strict: true })` → gltf-transform 扩展读写 → `assertExtensionSchema`（ajv）→ `validateNeutexTextureNeuralExtension` → `gltf-validator`。纯 TypeScript，无原生库，Linux/macOS/Windows 同源。

### 11–12. `encode` Windows 注入 vs 非 Windows 拒绝

单测 `packages/cli/test/encode.test.ts`：`buildEncoderArgs` 以 `--force` 开头；win32 + 注入 `execFile` 收到官方长旗标；linux 注入执行器**不被调用**。

本机 Linux CLI（`t6-logs/encode-linux.txt`）：

```
exit=2
Official tsnc_encoder supports Windows 11 + D3D12 GPU only. The current platform cannot run it. Encode on Windows, then use `neutex pack` on any platform to attach the .tsnc payload. Neutex does not ship or emulate a cross-platform official encoder.
OK no output file
platform=linux
```

### 13. `inspect` 与 README

`packages/cli/README.md` 记录命令、`mapping.json`、平台表。`inspect` 打印严格解析 JSON，含 `strictValidation.valid`。

原型文件（`t6-logs/prototype-inspect.txt`）：`version: 2`，`strictValidation.valid: true`。

### 14–16. 编码原型

- 目录 `experiments/encoder-prototype/` 不在 `pnpm-workspace.yaml`（仍为 `packages/*`）。
- official round-trip：`t6-logs/prototype-official-roundtrip.txt`，`identical=True delta=0`。
- 严格解析：`t6-logs/prototype-strict-parse.txt` / `prototype-inspect.txt`。
- QAT/PTQ 指标：`t6-logs/prototype-metrics.txt`，解读见 `t6-encoder-feasibility.md`。
- `git ls-files '*.tsnc'`：空（`t6-logs/git-ls-files-tsnc.txt`）。`.tsnc` 只写在 `/tmp` 与 gitignore 的 `experiments/encoder-prototype/*.tsnc`。

### 17. 文档与两步提交

本目录 `t6-*.md` + `t6-logs/*.txt`。提交 A 含代码/测试/原型/日志；提交 B 只更新本文件、`t6-status.md`、`git-diff-stat.txt`。

### 18. 硬边界

| 检查 | 日志 / 命令 |
| --- | --- |
| format/spec 无 diff | `t6-logs/git-diff-format-spec.txt`（空） |
| 未改 T-4 `docs/delivery/{contract,research,evidence,status}.md` | git 路径仅 `docs/delivery/t6-*` |
| 根文件只改 `pnpm-lock.yaml` | 见提交 A `git diff --stat` |
| 无 committed `.tsnc` | `git-ls-files-tsnc.txt` |
| 草稿 PR、不合并、不发 npm | `t6-status.md` |

## `pnpm test` 原文（必须与 PR 描述一致）

摘自 `t6-logs/pnpm-test.txt`：

```
 Test Files  14 passed (14)
      Tests  63 passed (63)
   Start at  12:01:22
   Duration  1.64s (transform 369ms, setup 0ms, collect 938ms, tests 1.30s, environment 2ms, prepare 830ms)
```

`pnpm install --frozen-lockfile`：`Lockfile is up to date` / `exit=0`（`pnpm-install.txt`）。

`pnpm -r typecheck`：`packages/format` 与 `packages/cli` 均为 `Done` / `exit=0`（`pnpm-typecheck.txt`）。

`pnpm fetch-samples`：test1/test2 sha256 与字节数匹配（`pnpm-fetch-samples.txt`）。

## 原型画质摘要（与可行性报告一致）

同一 64×64 素材、400 步、hidden=16：

| | RGB PSNR (dB) | 秒 |
| --- | ---: | ---: |
| 常数基线 | 17.51 | — |
| PTQ 浮点 latent（非文件画质） | 38.02 | 1.97 |
| PTQ 文件解码 | 34.49 | 1.97 |
| QAT 浮点 latent（非文件画质） | 37.95 | 7.17 |
| QAT 文件解码 | 34.53 | 7.17 |

体积：`.tsnc` 2169 B，PNG 10856 B，BMP 12342 B。

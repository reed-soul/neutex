# T-6 证据

基线 `07bef7be3ad7c673286469b7b52a93b6fe2445e9`。日志在 `docs/delivery/t6-logs/`，首行均为：

```
# NEUTEX_EVIDENCE_META commit=e1ae2ebaa599fd5bdc1a13c758416d8de76791d8 dirty=false
```

日志与 CI 证据来自祖先提交 `e1ae2ebaa599fd5bdc1a13c758416d8de76791d8`（代码等同提交 A `2e3c7ff4eef8fbe0a6f2ef9c7fb935e37f042808`，CI run `50048799324`）。本文件所在提交仅改动 `docs/delivery/**`。

## 提交绑定

| 项 | 值 |
| --- | --- |
| 提交 A SHA | `2e3c7ff4eef8fbe0a6f2ef9c7fb935e37f042808`（代码、测试、原型、初版文档/日志） |
| 提交 A CI | [actions/runs/50048378411](https://github.com/reed-soul/neutex/actions/runs/50048378411)（`pull_request`，`conclusion=success`，`head_sha=2e3c7ff4eef8fbe0a6f2ef9c7fb935e37f042808`） |
| Node 20 job（A） | https://github.com/reed-soul/neutex/actions/runs/50048378411/job/154288174835 |
| Node 22 job（A） | https://github.com/reed-soul/neutex/actions/runs/50048378411/job/154288175404 |
| 证据祖先 SHA | `e1ae2ebaa599fd5bdc1a13c758416d8de76791d8`（提交 B；相对 A 仅 `docs/delivery/**`；代码树与 A 相同） |
| 证据祖先 CI | [actions/runs/50048799324](https://github.com/reed-soul/neutex/actions/runs/50048799324)（`pull_request`，`conclusion=success`，`head_sha=e1ae2ebaa599fd5bdc1a13c758416d8de76791d8`） |
| Node 20 job（祖先） | https://github.com/reed-soul/neutex/actions/runs/50048799324/job/154289586311 |
| Node 22 job（祖先） | https://github.com/reed-soul/neutex/actions/runs/50048799324/job/154289587272 |
| 本提交范围 | 仅 `docs/delivery/**`（重绑日志 META、补齐 test1/test2 官方 pack） |
| 最终 HEAD | 本提交。`git merge-base --is-ancestor e1ae2ebaa599fd5bdc1a13c758416d8de76791d8 HEAD` 为 0 |

## DONE WHEN 对照

### 1. `@neutex/cli` 包、bin、依赖、parseArgs

- `packages/cli/package.json`：`name` `@neutex/cli`，`"bin": { "neutex": "./bin/neutex.mjs" }`，dependencies `@neutex/format` workspace:* + `@gltf-transform/core` 4.5.1；devDependencies `gltf-validator` 2.0.0-dev.3.10、`ajv`、`@types/node`、`typescript`。
- `packages/cli/src/cli.ts` 使用 `node:util.parseArgs`。仓库内无 `commander`。
- `packages/cli/src/gltf-validator.d.ts`：`declare module "gltf-validator"`。
- 仓库内调用：`node packages/cli/bin/neutex.mjs`（根 `package.json` 未改，故不把 bin 链到仓库根）。

日志：`cli-help.txt`（`exit=0`）。

### 2. 官方 `test1.tsnc` 的 `neutex pack`

在祖先 `e1ae2ebaa599fd5bdc1a13c758416d8de76791d8` 上对 intel/tsnc@36d994a `test1.tsnc` **单独**执行 `neutex pack`。全文：`t6-logs/official-pack-cli.txt`。

命令原文：

```
node packages/cli/bin/neutex.mjs pack /tmp/neutex-cli-evidence/test1.tsnc-model.glb -o /tmp/neutex-cli-evidence/test1.tsnc-packed.glb --bundle .cache/tsnc-samples/test1.tsnc --map /tmp/neutex-cli-evidence/test1.tsnc-map.json --force
```

CLI：`packed ... (1 bundle(s), validator errors=0 warnings=0)`，`pack_exit=0`。

ajv schema（`spec/schema`，`additionalProperties: false`）：`{"valid": true}`。

`validateNeutexTextureNeuralExtension`：`{"valid": true, "errors": [], "warnings": []}`。

gltf-validator `validateBytes` `report.issues` 原文：

```
{
  "numErrors": 0,
  "numWarnings": 0,
  "numInfos": 6,
  "numHints": 0,
  "messages": [
    {
      "code": "UNSUPPORTED_EXTENSION",
      "message": "Cannot validate an extension as it is not supported by the validator: 'NEUTEX_texture_neural'.",
      "severity": 2,
      "pointer": "/extensionsUsed/0"
    },
    {
      "code": "UNUSED_OBJECT",
      "message": "This object may be unused.",
      "severity": 2,
      "pointer": "/bufferViews/5"
    },
    {
      "code": "UNUSED_OBJECT",
      "message": "This object may be unused.",
      "severity": 2,
      "pointer": "/images/1"
    },
    {
      "code": "UNUSED_OBJECT",
      "message": "This object may be unused.",
      "severity": 2,
      "pointer": "/images/4"
    },
    {
      "code": "UNUSED_OBJECT",
      "message": "This object may be unused.",
      "severity": 2,
      "pointer": "/materials/0"
    },
    {
      "code": "UNUSED_OBJECT",
      "message": "This object may be unused.",
      "severity": 2,
      "pointer": "/materials/1"
    }
  ],
  "truncated": false
}
```

`gltf-validator numErrors=0 numWarnings=0 numInfos=6 numHints=0`。

按 `bufferView` 切出 payload 与输入 `.tsnc` 对比：

| | |
| --- | --- |
| inputBytes | 27,963,545 |
| payloadBytes | 27,963,545 |
| inputSha256 | `af182671ec5dde2d54191a4ae42a8e6038ba5f5025989b209725ea645289a0fc` |
| payloadSha256 | `af182671ec5dde2d54191a4ae42a8e6038ba5f5025989b209725ea645289a0fc` |
| identical | true |
| parseTsnc strict `outputChannelCount` | 9 |

### 3. 官方 `test2.tsnc` 的 `neutex pack`

同一祖先、同一 CLI，对 `test2.tsnc` **单独**执行。全文仍在 `t6-logs/official-pack-cli.txt`。

命令原文：

```
node packages/cli/bin/neutex.mjs pack /tmp/neutex-cli-evidence/test2.tsnc-model.glb -o /tmp/neutex-cli-evidence/test2.tsnc-packed.glb --bundle .cache/tsnc-samples/test2.tsnc --map /tmp/neutex-cli-evidence/test2.tsnc-map.json --force
```

CLI：`packed ... (1 bundle(s), validator errors=0 warnings=0)`，`pack_exit=0`。

ajv schema：`{"valid": true}`。

`validateNeutexTextureNeuralExtension`：`{"valid": true, "errors": [], "warnings": []}`。

gltf-validator `validateBytes` `report.issues` 原文：

```
{
  "numErrors": 0,
  "numWarnings": 0,
  "numInfos": 6,
  "numHints": 0,
  "messages": [
    {
      "code": "UNSUPPORTED_EXTENSION",
      "message": "Cannot validate an extension as it is not supported by the validator: 'NEUTEX_texture_neural'.",
      "severity": 2,
      "pointer": "/extensionsUsed/0"
    },
    {
      "code": "UNUSED_OBJECT",
      "message": "This object may be unused.",
      "severity": 2,
      "pointer": "/bufferViews/5"
    },
    {
      "code": "UNUSED_OBJECT",
      "message": "This object may be unused.",
      "severity": 2,
      "pointer": "/images/1"
    },
    {
      "code": "UNUSED_OBJECT",
      "message": "This object may be unused.",
      "severity": 2,
      "pointer": "/images/4"
    },
    {
      "code": "UNUSED_OBJECT",
      "message": "This object may be unused.",
      "severity": 2,
      "pointer": "/materials/0"
    },
    {
      "code": "UNUSED_OBJECT",
      "message": "This object may be unused.",
      "severity": 2,
      "pointer": "/materials/1"
    }
  ],
  "truncated": false
}
```

`gltf-validator numErrors=0 numWarnings=0 numInfos=6 numHints=0`。

按 `bufferView` 切出 payload 与输入 `.tsnc` 对比：

| | |
| --- | --- |
| inputBytes | 27,965,817 |
| payloadBytes | 27,965,817 |
| inputSha256 | `8cf1732b23e9d5177db2e410aa1a9d79485ef417858e433c4abd2cfa88eca3fd` |
| payloadSha256 | `8cf1732b23e9d5177db2e410aa1a9d79485ef417858e433c4abd2cfa88eca3fd` |
| identical | true |
| parseTsnc strict `outputChannelCount` | 9 |

Linux `prepare` 合成 glb（`t6-logs/prepare-pack-cli.txt`）仍作为旁证：`prepare_exit=0`，两材质 `bundle: 0`，通道 `baseColor` 4 + `metallicRoughness` 2 + `occlusion` 1 + `normalXY` 2 + `emissive` 3；`encoder-manifests` 以 `--force` 开头、重复 `--input`、最后一次 `--output`；随后 `pack_exit=0`，`validator errors=0 warnings=0`。单测 `packages/cli/test/prepare.test.ts` 覆盖共享纹理归并与 mapping 喂给 `pack`。

### 4–10. `pack` 跨平台读写、schema、降级、校验器

单测 `packages/cli/test/pack.test.ts`：embed round-trip payload 相同、默认无 `extensionsRequired`、`--required` 才写、`--storage uri` 无 `bufferView`、缺核心贴图非零退出、拒绝 `baseColorRGB`/`texCoord`。官方样例见第 2、3 项。

`pack` 实现：`parseTsnc(..., { strict: true })` → gltf-transform 扩展读写 → `assertExtensionSchema`（ajv）→ `validateNeutexTextureNeuralExtension` → `gltf-validator`。纯 TypeScript，无原生库，Linux/macOS/Windows 同源。

### 11–12. `encode` Windows 注入 vs 非 Windows 拒绝

单测 `packages/cli/test/encode.test.ts`：`buildEncoderArgs` 以 `--force` 开头；win32 + 注入 `execFile` 收到官方长旗标；linux 注入执行器**不被调用**。

本机 Linux CLI（`t6-logs/encode-linux.txt`）：

```
Official tsnc_encoder supports Windows 11 + D3D12 GPU only. The current platform cannot run it. Encode on Windows, then use `neutex pack` on any platform to attach the .tsnc payload. Neutex does not ship or emulate a cross-platform official encoder.
exit=2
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

### 17. 文档与提交

本目录 `t6-*.md` + `t6-logs/*.txt`。提交 A = 代码/测试/原型/日志；提交 B = 仅 docs 写入 A 的 SHA 与 CI；本提交 = 仅 `docs/delivery/**`，把日志 META 绑到真实祖先 `e1ae2ebaa599fd5bdc1a13c758416d8de76791d8` 并补齐 test2 pack。

### 18. 硬边界

| 检查 | 日志 / 命令 |
| --- | --- |
| format/spec 无 diff | `t6-logs/git-diff-format-spec.txt`（空） |
| 未改 T-4 `docs/delivery/{contract,research,evidence,status}.md` | git 路径仅 `docs/delivery/t6-*` |
| 根文件只改 `pnpm-lock.yaml` | 见提交 A `git diff --stat` |
| 无 committed `.tsnc` | `git-ls-files-tsnc.txt` |
| 草稿 PR、不合并、不发 npm | `t6-status.md` |

## `pnpm test` 原文（必须与 PR 描述一致）

摘自 `t6-logs/pnpm-test.txt`（在祖先 `e1ae2ebaa599fd5bdc1a13c758416d8de76791d8` 上重跑）：

```
 Test Files  14 passed (14)
      Tests  63 passed (63)
   Start at  12:14:22
   Duration  1.74s (transform 417ms, setup 0ms, collect 958ms, tests 1.39s, environment 2ms, prepare 878ms)
```

`pnpm install --frozen-lockfile`：`Lockfile is up to date` / `exit=0`（`pnpm-install.txt`）。

`pnpm -r typecheck`：`packages/format` 与 `packages/cli` 均为 `Done` / `exit=0`（`pnpm-typecheck.txt`）。

`pnpm fetch-samples`：test1/test2 sha256 与字节数匹配（`pnpm-fetch-samples.txt`）。

## 原型画质摘要（与可行性报告一致）

同一 64×64 素材、400 步、hidden=16、seed=7（在祖先树上重跑，数值与提交 A 相同）：

| | RGB PSNR (dB) | 秒 |
| --- | ---: | ---: |
| 常数基线 | 17.51 | — |
| PTQ 浮点 latent（非文件画质） | 38.02 | 1.93 |
| PTQ 文件解码 | 34.49 | 1.93 |
| QAT 浮点 latent（非文件画质） | 37.95 | 7.27 |
| QAT 文件解码 | 34.53 | 7.27 |

体积：`.tsnc` 2169 B，PNG 10856 B，BMP 12342 B。

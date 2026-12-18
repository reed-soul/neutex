# T-6 跨平台编码可行性报告

- 日期：2026-12-17
- 原型：`experiments/encoder-prototype/`
- 官方对照：`intel/tsnc@36d994ae983f498a7c32dc63e65a80ea7866103b` 的 `test1.tsnc` / `test2.tsnc`
- 环境：Linux x86_64，Python 3.12.3，NumPy（无 PyTorch / 无 GPU）

本报告只使用**实测**数字。量化前浮点 PSNR 单独成列，**不是**写出文件的画质。

## 1. 原型做了什么

最小闭环：

1. 合成 64×64 RGB 图（平滑渐变 + 色团，代表 albedo，而不是 4px 棋盘这种病理高频）。
2. 近恒等 3→16→16→3 ReLU MLP；latent 初始化为 2× 下采样。
3. 全图 MSE 训练 400 步。PTQ：浮点训练，导出时 BC1。QAT：每步前向 BC1 encode+decode，STE 反传。
4. 按官方 packed layout 写 `.tsnc` v2（1 latent，1 mip，FLOAT32，RELU，BC1）。
5. CPU 解码写出的文件，计算分通道 / 整体 PSNR。

复现：

```bash
python3 experiments/encoder-prototype/roundtrip.py --samples-dir .cache/tsnc-samples
python3 experiments/encoder-prototype/run_experiment.py --out /tmp/neutex-encoder-prototype --size 64 --steps 400 --hidden 16 --lr 0.02 --seed 7
node packages/cli/bin/neutex.mjs inspect /tmp/neutex-encoder-prototype/qat.tsnc
```

## 2. 写出器正确性（与画质无关）

官方样例 parse → rewrite → 逐字节相同（`t6-logs/prototype-official-roundtrip.txt`）：

```
OK test1.tsnc bytes=27963545 sha256=af182671ec5dde2d54191a4ae42a8e6038ba5f5025989b209725ea645289a0fc identical=True delta=0 layers=3 latents=4
OK test2.tsnc bytes=27965817 sha256=8cf1732b23e9d5177db2e410aa1a9d79485ef417858e433c4abd2cfa88eca3fd identical=True delta=0 layers=3 latents=4
```

原型文件严格模式（`t6-logs/prototype-inspect.txt`）：

- `parseTsnc(..., { strict: true })` 成功
- `validateTsnc(..., { strict: true })` → `strictValidation.valid: true`，errors/warnings 均为空
- `version=2`，`layerCount=3`，`latentCount=1`，`format=BC1`，`mipCount=1`，`trailingBytes=0`
- 自 rewrite 与原文件相同（`self_rewrite_identical: true`）

## 3. 同一素材、同一分辨率的画质与体积

素材：64×64 合成 albedo。PTQ 与 QAT 使用同一 RNG 种子、同一结构、同一 400 步。原始 JSON：`t6-logs/prototype-metrics.txt`。

### 3.1 文件画质（BC1 latent + MLP，这是 `.tsnc` 的画质）

| | R | G | B | RGB |
| --- | ---: | ---: | ---: | ---: |
| PTQ file PSNR (dB) | 32.68 | 34.76 | 37.10 | **34.49** |
| QAT file PSNR (dB) | 32.70 | 34.82 | 37.24 | **34.53** |
| 常数图基线 (dB) | 17.07 | 16.54 | 19.45 | **17.51** |

QAT 文件 RGB 比 PTQ 高约 **0.05 dB**。在这张平滑 64² 图上，32×32 BC1 latent 的量化损失已经很小，STE 没有带来实质性跃升。报告为「QAT 可跑通，收益有限」，而不是「QAT 明显更好」。

两者都明显高于常数基线（+17 dB），说明网络没有塌成均值。

### 3.2 量化前浮点 latent 解码（不是文件画质）

| | R | G | B | RGB |
| --- | ---: | ---: | ---: | ---: |
| PTQ float PSNR (dB) | 34.89 | 40.91 | 41.66 | **38.02** |
| QAT float PSNR (dB) | 34.90 | 40.85 | 41.22 | **37.95** |

浮点比文件大约高 3.5 dB。这是未写进容器的数。若把 38 dB 写成产品画质，属于虚报。

### 3.3 体积

| 文件 | 字节 |
| --- | ---: |
| source.png | 10,856 |
| source.bmp | 12,342 |
| ptq.tsnc / qat.tsnc | 2,169 |

相对 PNG 约 **5.0×**，相对 BMP 约 **5.7×**。这是 64²、单 mip、单 latent、3 通道的玩具体积，不能外推到 official 28 MB 的 4K 四 latent 文件。

### 3.4 训练步数与耗时

| | steps | seconds |
| --- | ---: | ---: |
| PTQ | 400 | 1.97 |
| QAT | 400 | 7.17 |
| wall（两者合计） | | 9.18 |

QAT 每步对 32×32 latent 做 CPU BC1（64 个 4×4 块 + 3×3 特征分解），大约比 PTQ 慢 3.6×。

## 4. QAT 实践结论

尝试了 BC1 感知训练（前向 encode+decode，反向 STE 恒等）。实现是 PCA 端点的朴素 BC1，不是官方 GPU codec。

| 观察 | 含义 |
| --- | --- |
| 随机 MLP + 随机 latent 的第一次试验塌到 ~12 dB，与常数基线持平 | 3 层 ReLU 从零训练在纯 NumPy SGD 下很容易学成常函数 |
| 近恒等初始化 + 下采样 latent 之后，文件 PSNR ~34.5 dB | 原型「能学」，但依赖良好初值 |
| QAT 相对 PTQ +0.05 dB | 在平滑低分辨率上收益可忽略 |
| 无 mip 链、无 4 latent、无官方 dual LR | 不能对标 `tsnc_encoder` 的率失真 |

**QAT 没有失败，也不理想。** 它证明 STE 环路可以接到合法 v2 写出器上；它没有证明能追上官方编码器。

## 5. 局限

1. **mip 链**：只写 `mipCount=1`。官方 test1/test2 是 4 个 latent、完整 mip。
2. **分辨率**：默认 64²。4K 的 CPU QAT 在本环境不现实（每步全图 BC1）。
3. **QAT**：STE + 朴素 BC1；无直通量化感知的官方核。
4. **依赖体积**：只有 NumPy。有意不引入 PyTorch/CUDA，保持实验可复制，代价是优化器与吞吐都弱。
5. **MLP**：3→16→16→3 FLOAT32 ReLU。官方网络更宽，且 weightCount 可含 padding。
6. **无官方超参**：没有 window、dual learning rate、四张 latent、hash 语义。
7. **哈希**：写入固定 `0x4E455554`，不做内容校验（与 `@neutex/format`「读 hash、不校验」一致）。

## 6. 完整工程量估算（按子系统，不按日历）

跨平台「能打包」与跨平台「能官方级编码」是两件体量完全不同的事。

| 子系统 | 本 PR 覆盖 | 做到可用产品还缺什么 |
| --- | --- | --- |
| `.tsnc` v2 解析 | `@neutex/format`（T-4，冻结） | 无 |
| `.tsnc` v2 写出（canonical packed） | 原型写出器已对 official 样例逐字节 round-trip | 生产写出器需要 padding / FP16 / 多 latent / mip 的官方排列，以及测试矩阵 |
| glTF 扩展读写 + CLI pack | `@neutex/cli` pack 已过 validator + schema + 语义校验 | 运行时解码器（WebGPU/three）属于 T-5，不在本任务 |
| prepare / mapping | 按纹理组合归并 PBR 通道 | 真正的 atlas 打包（像素合成、UV）需要图像库；本 prepare **故意**不解码像素 |
| 官方编码 | Windows `execFile tsnc_encoder.exe` 包装 | 机器必须是 Windows 11 + D3D12 GPU；Linux/macOS 无官方路径 |
| 跨平台训练 | NumPy CPU 原型，64²，1 mip | 要对标官方：GPU 训练（CUDA/Metal/Vulkan 之一）、可微或 STE 的 BC1、mip 监督、最多 4 latent、大分辨率、率失真扫描。这是**新的编码器产品**，不是 CLI 开关 |
| 运行时 | 不在 T-6 | 浏览器/引擎侧按 spec 采样 latent 并跑 MLP |

判断：

- **打包闭环已经可跨平台交付**：Windows 上用官方编码器出 `.tsnc`，任意平台 `neutex pack`。
- **跨平台官方编码不可行**（硬平台约束），伪造编码器会被契约直接否决。
- **跨平台自研编码可行但很浅**：本原型证明格式兼容 + CPU QAT 环路；距离可用纹理压缩还有：mip、多 latent、大图、可竞争的 PSNR、以及数量级更大的训练/推理工程。

不建议把原型 PSNR 写进对外 README 当产品指标。CLI README 已写明：原型不是官方编码器，也不属于 `@neutex/cli` 包。

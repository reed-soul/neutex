# Cross-platform encoder prototype

A **minimal, CPU-only** experiment: train a latent texture plus a 3-layer MLP, store the latent as BC1, and write an official-layout `.tsnc` v2 file that `@neutex/format` `parseTsnc(..., { strict: true })` accepts.

This is **not** Intel `tsnc_encoder`, is not D3D12, and does not claim official rate-distortion. Official encoding remains Windows 11 + D3D12 only.

## Layout

| File | Role |
| --- | --- |
| `tsnc_io.py` | Parse/write `.tsnc` v2 (canonical packed layout) |
| `bc1.py` | BC1 encode/decode used as the latent quantizer |
| `train.py` | Latent + 3-layer ReLU MLP, optional BC1 QAT (STE) |
| `image_io.py` | Synthetic source, PNG/BMP writers (stdlib zlib) |
| `roundtrip.py` | Official `test1.tsnc` / `test2.tsnc` parse → rewrite → byte-identical |
| `run_experiment.py` | PTQ vs QAT training, PSNR, size, timing |

Not part of the pnpm workspace. Do not publish.

## Install

Python 3.10+ with NumPy (no PyTorch; keeps the prototype small):

```bash
python3 -m pip install -r requirements.txt
```

Official samples (for the round-trip check) are downloaded by the repo script, not committed:

```bash
# from repository root
pnpm fetch-samples
```

## Reproduce

From this directory:

```bash
# 1. Official files: parse → rewrite must be byte-for-byte identical
python3 roundtrip.py --samples-dir ../../.cache/tsnc-samples

# 2. Train PTQ and BC1-QAT on the same 64² synthetic image
python3 run_experiment.py --out /tmp/neutex-encoder-prototype --size 64 --steps 400 --hidden 16 --lr 0.02

# 3. Strict parse of the written file (from repository root)
node packages/cli/bin/neutex.mjs inspect /tmp/neutex-encoder-prototype/qat.tsnc
```

`.tsnc` outputs stay under `/tmp` or `out/` (gitignored). `git ls-files '*.tsnc'` must stay empty.

## What the metrics mean

- **`file_decode_psnr_db`**: decode the written `.tsnc` (BC1 latent + MLP). This is file quality.
- **`float_latent_psnr_db`**: decode the unquantized latent. **Not** file quality.
- **`constant_baseline_psnr_db`**: PSNR of the image mean color.
- QAT vs PTQ uses the same source, resolution, step count, and architecture.

## Known limits of this prototype

- One latent, one mip (no mip chain).
- Tiny spatial size (default 64²) so CPU QAT finishes in this environment.
- MLP is 3→16→16→3 ReLU, float32 weights, no official padding/swizzle.
- BC1 QAT uses a straight-through estimator; the encoder is a simple PCA-endpoint method, not the official GPU codec.
- No Windows `tsnc_encoder` hyperparameters (window, dual learning rates, four latents).

#!/usr/bin/env python3
"""Train PTQ vs BC1-QAT prototypes, write .tsnc v2, and report honest PSNR/size."""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path
import sys

import numpy as np

from bc1 import decode_image as bc1_decode
from image_io import synthesize_target, write_bmp, write_png
from tsnc_io import parse_tsnc, write_tsnc
from train import (
    MLP,
    channel_psnr,
    decode_image,
    export_tsnc,
    psnr,
    train,
)


def mlp_from_tsnc(model) -> MLP:
    weights = []
    biases = []
    for layer in model.layers:
        weight = np.frombuffer(layer.weight_bytes, dtype=np.float32).reshape(
            (layer.output_count, layer.input_count),
            order="F",
        )
        bias = np.frombuffer(layer.bias_bytes, dtype=np.float32).reshape((layer.bias_count,))[: layer.output_count]
        weights.append(np.array(weight, dtype=np.float32, copy=True))
        biases.append(np.array(bias, dtype=np.float32, copy=True))
    return MLP(weights=weights, biases=biases)


def file_decode(tsnc_bytes: bytes, width: int, height: int) -> np.ndarray:
    parsed = parse_tsnc(tsnc_bytes)
    mlp = mlp_from_tsnc(parsed)
    latent = parsed.latents[0]
    decoded_latent = bc1_decode(latent.pixel_bytes, latent.width, latent.height)
    return decode_image(mlp, decoded_latent, width, height)


def run_one(
    target: np.ndarray,
    *,
    qat: bool,
    steps: int,
    hidden: int,
    latent_scale: int,
    lr: float,
    seed: int,
    out_dir: Path,
    label: str,
) -> dict:
    height, width, _ = target.shape
    latent_w = max(4, width // latent_scale)
    latent_h = max(4, height // latent_scale)
    mlp, latent, stats = train(
        target,
        latent_width=latent_w,
        latent_height=latent_h,
        hidden=hidden,
        steps=steps,
        lr=lr,
        qat=qat,
        seed=seed,
    )
    float_pred = decode_image(mlp, latent, width, height)
    tsnc_bytes = export_tsnc(mlp, latent, hash_value=0x4E455554)
    tsnc_path = out_dir / f"{label}.tsnc"
    tsnc_path.write_bytes(tsnc_bytes)
    parsed = parse_tsnc(tsnc_bytes)
    rewrite_bytes = write_tsnc(parsed)
    file_pred = file_decode(tsnc_bytes, width, height)
    float_psnr = channel_psnr(float_pred, target)
    file_psnr = channel_psnr(file_pred, target)
    mean = target.mean(axis=(0, 1), keepdims=True)
    constant = np.broadcast_to(mean, target.shape)
    constant_psnr = channel_psnr(constant, target)
    return {
        "label": label,
        "qat": qat,
        "width": width,
        "height": height,
        "latent_width": latent_w,
        "latent_height": latent_h,
        "hidden": hidden,
        "steps": steps,
        "seconds": stats["seconds"],
        "final_mse": stats["final_mse"],
        "float_latent_psnr_db": float_psnr,
        "file_decode_psnr_db": file_psnr,
        "constant_baseline_psnr_db": constant_psnr,
        "tsnc_bytes": len(tsnc_bytes),
        "self_rewrite_identical": rewrite_bytes == tsnc_bytes,
        "note_float_psnr": "Quantization-free latent decode. This is NOT file quality.",
        "tsnc_path": str(tsnc_path),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("/tmp/neutex-encoder-prototype"))
    parser.add_argument("--size", type=int, default=64)
    parser.add_argument("--steps", type=int, default=400)
    parser.add_argument("--hidden", type=int, default=16)
    parser.add_argument("--latent-scale", type=int, default=2)
    parser.add_argument("--lr", type=float, default=0.02)
    parser.add_argument("--seed", type=int, default=7)
    args = parser.parse_args(argv)

    out_dir = args.out
    out_dir.mkdir(parents=True, exist_ok=True)
    target = synthesize_target(args.size, args.size)
    png_path = out_dir / "source.png"
    bmp_path = out_dir / "source.bmp"
    png_bytes = write_png(png_path, target * 255.0)
    bmp_bytes = write_bmp(bmp_path, target * 255.0)

    started = time.perf_counter()
    ptq = run_one(
        target,
        qat=False,
        steps=args.steps,
        hidden=args.hidden,
        latent_scale=args.latent_scale,
        lr=args.lr,
        seed=args.seed,
        out_dir=out_dir,
        label="ptq",
    )
    qat = run_one(
        target,
        qat=True,
        steps=args.steps,
        hidden=args.hidden,
        latent_scale=args.latent_scale,
        lr=args.lr,
        seed=args.seed,
        out_dir=out_dir,
        label="qat",
    )
    report = {
        "source_png_bytes": png_bytes,
        "source_bmp_bytes": bmp_bytes,
        "source_png": str(png_path),
        "source_bmp": str(bmp_path),
        "wall_seconds": time.perf_counter() - started,
        "ptq": ptq,
        "qat": qat,
        "warning": "file_decode_psnr_db is the quality of the written .tsnc after BC1. float_latent_psnr_db is not file quality.",
    }
    metrics_path = out_dir / "metrics.json"
    metrics_path.write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report, indent=2))
    print(f"wrote {metrics_path}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

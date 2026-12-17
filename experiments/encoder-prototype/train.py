"""CPU latent + 3-layer MLP trainer with optional BC1 QAT (straight-through)."""

from __future__ import annotations

from dataclasses import dataclass
import time
from typing import Dict, List, Tuple

import numpy as np

from bc1 import encode_image, quantize_ste
from tsnc_io import (
    ACT_RELU,
    FORMAT_BC1,
    VALUE_FLOAT32,
    Latent,
    Layer,
    TsncFile,
    pack_f32_column_major,
    write_tsnc,
)


def relu(x: np.ndarray) -> np.ndarray:
    return np.maximum(x, 0.0)


def relu_grad(pre: np.ndarray, grad: np.ndarray) -> np.ndarray:
    return grad * (pre > 0.0)


@dataclass
class MLP:
    weights: List[np.ndarray]
    biases: List[np.ndarray]


def init_mlp(rng: np.random.Generator, sizes: Tuple[int, ...]) -> MLP:
    weights: List[np.ndarray] = []
    biases: List[np.ndarray] = []
    for fan_in, fan_out in zip(sizes[:-1], sizes[1:]):
        scale = np.sqrt(2.0 / fan_in)
        weights.append(rng.standard_normal((fan_out, fan_in)).astype(np.float32) * scale)
        biases.append(np.zeros((fan_out,), dtype=np.float32))
    return MLP(weights=weights, biases=biases)


def init_identity_mlp(hidden: int, rng: np.random.Generator) -> MLP:
    """3 → H → H → 3 ReLU MLP biased toward RGB identity.

    Extra hidden units start near zero so a positive RGB latent can pass through.
    Tiny noise keeps unused units from staying exactly dead.
    """
    noise = 0.01
    w0 = np.zeros((hidden, 3), dtype=np.float32)
    w0[:3, :3] = np.eye(3, dtype=np.float32)
    w0 += rng.standard_normal((hidden, 3)).astype(np.float32) * noise
    b0 = np.zeros((hidden,), dtype=np.float32)
    w1 = np.eye(hidden, dtype=np.float32)
    w1 += rng.standard_normal((hidden, hidden)).astype(np.float32) * noise
    b1 = np.zeros((hidden,), dtype=np.float32)
    w2 = np.zeros((3, hidden), dtype=np.float32)
    w2[:3, :3] = np.eye(3, dtype=np.float32)
    w2 += rng.standard_normal((3, hidden)).astype(np.float32) * noise
    b2 = np.zeros((3,), dtype=np.float32)
    return MLP(weights=[w0, w1, w2], biases=[b0, b1, b2])


def downsample_image(image: np.ndarray, width: int, height: int) -> np.ndarray:
    u, v = uv_grid(width, height)
    return bilinear_sample(image, u, v).reshape(height, width, -1)


def mlp_forward(mlp: MLP, x: np.ndarray) -> Tuple[np.ndarray, List[np.ndarray], List[np.ndarray]]:
    activations = [x]
    pres: List[np.ndarray] = []
    current = x
    last = len(mlp.weights) - 1
    for index, (weight, bias) in enumerate(zip(mlp.weights, mlp.biases)):
        pre = current @ weight.T + bias
        pres.append(pre)
        current = pre if index == last else relu(pre)
        activations.append(current)
    return current, activations, pres


def mlp_backward(
    mlp: MLP,
    activations: List[np.ndarray],
    pres: List[np.ndarray],
    grad_out: np.ndarray,
    lr: float,
) -> np.ndarray:
    grad = grad_out
    last = len(mlp.weights) - 1
    for index in range(last, -1, -1):
        if index != last:
            grad = relu_grad(pres[index], grad)
        x = activations[index]
        grad_w = grad.T @ x
        grad_b = grad.sum(axis=0)
        grad_x = grad @ mlp.weights[index]
        mlp.weights[index] -= lr * grad_w.astype(np.float32)
        mlp.biases[index] -= lr * grad_b.astype(np.float32)
        grad = grad_x
    return grad


def uv_grid(width: int, height: int) -> Tuple[np.ndarray, np.ndarray]:
    ys, xs = np.mgrid[0:height, 0:width]
    u = (xs.astype(np.float32) + 0.5) / width
    v = (ys.astype(np.float32) + 0.5) / height
    return u.reshape(-1), v.reshape(-1)


def bilinear_sample(image: np.ndarray, u: np.ndarray, v: np.ndarray) -> np.ndarray:
    height, width, channels = image.shape
    x = np.clip(u * (width - 1), 0.0, width - 1)
    y = np.clip(v * (height - 1), 0.0, height - 1)
    x0 = np.floor(x).astype(np.int32)
    y0 = np.floor(y).astype(np.int32)
    x1 = np.minimum(x0 + 1, width - 1)
    y1 = np.minimum(y0 + 1, height - 1)
    sx = (x - x0).astype(np.float32)[:, None]
    sy = (y - y0).astype(np.float32)[:, None]
    i00 = image[y0, x0]
    i10 = image[y0, x1]
    i01 = image[y1, x0]
    i11 = image[y1, x1]
    return (i00 * (1 - sx) * (1 - sy) + i10 * sx * (1 - sy) + i01 * (1 - sx) * sy + i11 * sx * sy).astype(np.float32)


def scatter_bilinear_grad(
    grad_sample: np.ndarray,
    u: np.ndarray,
    v: np.ndarray,
    height: int,
    width: int,
) -> np.ndarray:
    grad = np.zeros((height, width, grad_sample.shape[1]), dtype=np.float32)
    x = np.clip(u * (width - 1), 0.0, width - 1)
    y = np.clip(v * (height - 1), 0.0, height - 1)
    x0 = np.floor(x).astype(np.int32)
    y0 = np.floor(y).astype(np.int32)
    x1 = np.minimum(x0 + 1, width - 1)
    y1 = np.minimum(y0 + 1, height - 1)
    sx = (x - x0).astype(np.float32)[:, None]
    sy = (y - y0).astype(np.float32)[:, None]
    np.add.at(grad, (y0, x0), grad_sample * (1 - sx) * (1 - sy))
    np.add.at(grad, (y0, x1), grad_sample * sx * (1 - sy))
    np.add.at(grad, (y1, x0), grad_sample * (1 - sx) * sy)
    np.add.at(grad, (y1, x1), grad_sample * sx * sy)
    return grad


def psnr(pred: np.ndarray, target: np.ndarray) -> float:
    mse = float(np.mean((pred - target) ** 2))
    if mse <= 1e-12:
        return 99.0
    return float(10.0 * np.log10(1.0 / mse))


def channel_psnr(pred: np.ndarray, target: np.ndarray) -> Dict[str, float]:
    names = ("R", "G", "B")
    out = {names[i]: psnr(pred[..., i], target[..., i]) for i in range(3)}
    out["RGB"] = psnr(pred, target)
    return out


def decode_image(mlp: MLP, latent: np.ndarray, width: int, height: int) -> np.ndarray:
    u, v = uv_grid(width, height)
    sampled = bilinear_sample(latent, u, v)
    pred, _, _ = mlp_forward(mlp, sampled)
    return np.clip(pred.reshape(height, width, -1), 0.0, 1.0)


def train(
    target: np.ndarray,
    *,
    latent_width: int,
    latent_height: int,
    hidden: int,
    steps: int,
    lr: float,
    qat: bool,
    seed: int,
) -> Tuple[MLP, np.ndarray, Dict[str, float]]:
    height, width, _ = target.shape
    rng = np.random.Generator(np.random.PCG64(seed))
    mlp = init_identity_mlp(hidden, rng)
    latent = downsample_image(target, latent_width, latent_height)
    u, v = uv_grid(width, height)
    y = target.reshape(-1, 3)
    t0 = time.perf_counter()
    last_loss = 0.0
    for step in range(steps):
        decay = 0.3 + 0.7 * (1.0 - step / max(steps - 1, 1))
        weight_lr = lr * 0.15 * decay
        latent_lr = lr * 2.0 * decay
        latent_fwd = quantize_ste(latent) if qat else latent
        sampled = bilinear_sample(latent_fwd, u, v)
        pred, activations, pres = mlp_forward(mlp, sampled)
        err = pred - y
        last_loss = float(np.mean(err * err))
        grad = (2.0 / err.shape[0]) * err
        grad_x = mlp_backward(mlp, activations, pres, grad, weight_lr)
        latent_grad = scatter_bilinear_grad(grad_x, u, v, latent_height, latent_width)
        latent -= latent_lr * latent_grad
        np.clip(latent, 0.0, 1.0, out=latent)
    elapsed = time.perf_counter() - t0
    stats = {
        "steps": float(steps),
        "seconds": elapsed,
        "final_mse": last_loss,
        "qat": 1.0 if qat else 0.0,
    }
    return mlp, latent, stats


def mlp_to_layers(mlp: MLP) -> List[Layer]:
    layers: List[Layer] = []
    for weight, bias in zip(mlp.weights, mlp.biases):
        weight_bytes, bias_bytes = pack_f32_column_major(weight, bias)
        layers.append(
            Layer(
                output_count=int(weight.shape[0]),
                input_count=int(weight.shape[1]),
                weight_count=int(weight.size),
                bias_count=int(bias.size),
                weight_bytes=weight_bytes,
                bias_bytes=bias_bytes,
            )
        )
    return layers


def export_tsnc(mlp: MLP, latent: np.ndarray, *, hash_value: int) -> bytes:
    pixel = encode_image(np.clip(latent, 0.0, 1.0))
    height, width, _ = latent.shape
    model = TsncFile(
        hash=hash_value,
        values_type=VALUE_FLOAT32,
        activation=ACT_RELU,
        layers=mlp_to_layers(mlp),
        latents=[
            Latent(
                width=width,
                height=height,
                mip_count=1,
                shift_x=0,
                shift_y=0,
                format=FORMAT_BC1,
                sampler=0,
                pixel_bytes=pixel,
            )
        ],
    )
    return write_tsnc(model)

"""CPU BC1 (DXT1) encoder/decoder used as the latent quantizer.

The official container stores latents as BC1 (`format = 0`). Encoding is not
differentiable; training uses a straight-through estimator around encode+decode.
"""

from __future__ import annotations

import numpy as np

def _to_565(rgb: np.ndarray) -> np.ndarray:
    r = np.clip(np.rint(rgb[..., 0] * 31.0), 0, 31).astype(np.uint16)
    g = np.clip(np.rint(rgb[..., 1] * 63.0), 0, 63).astype(np.uint16)
    b = np.clip(np.rint(rgb[..., 2] * 31.0), 0, 31).astype(np.uint16)
    return (r << 11) | (g << 5) | b


def _from_565(c: np.ndarray) -> np.ndarray:
    r = ((c >> 11) & 31).astype(np.float32) / 31.0
    g = ((c >> 5) & 63).astype(np.float32) / 63.0
    b = (c & 31).astype(np.float32) / 31.0
    return np.stack([r, g, b], axis=-1)


def encode_block(block: np.ndarray) -> bytes:
    """Encode a (4, 4, 3) float32 RGB block in [0, 1] to 8 BC1 bytes (opaque)."""
    pixels = np.clip(block.reshape(16, 3), 0.0, 1.0)
    mean = pixels.mean(axis=0, keepdims=True)
    centered = pixels - mean
    cov = centered.T @ centered
    evals, evecs = np.linalg.eigh(cov)
    axis = evecs[:, int(np.argmax(evals))]
    proj = centered @ axis
    lo = pixels[int(np.argmin(proj))]
    hi = pixels[int(np.argmax(proj))]
    c0 = int(_to_565(hi)[()])
    c1 = int(_to_565(lo)[()])
    if c0 == c1:
        c0 = min(c0 + 1, 0xFFFF)
    if c0 < c1:
        c0, c1 = c1, c0
    palette = np.stack(
        [
            _from_565(np.array(c0, dtype=np.uint16)),
            _from_565(np.array(c1, dtype=np.uint16)),
            (2.0 * _from_565(np.array(c0, dtype=np.uint16)) + _from_565(np.array(c1, dtype=np.uint16))) / 3.0,
            (_from_565(np.array(c0, dtype=np.uint16)) + 2.0 * _from_565(np.array(c1, dtype=np.uint16))) / 3.0,
        ],
        axis=0,
    )
    dist = ((pixels[:, None, :] - palette[None, :, :]) ** 2).sum(axis=2)
    indices = np.argmin(dist, axis=1).astype(np.uint32)
    packed = 0
    for i, index in enumerate(indices.tolist()):
        packed |= int(index) << (2 * i)
    return struct_pack_block(c0, c1, packed)


def struct_pack_block(c0: int, c1: int, indices: int) -> bytes:
    return c0.to_bytes(2, "little") + c1.to_bytes(2, "little") + indices.to_bytes(4, "little")


def decode_block(data: bytes) -> np.ndarray:
    c0 = int.from_bytes(data[0:2], "little")
    c1 = int.from_bytes(data[2:4], "little")
    bits = int.from_bytes(data[4:8], "little")
    p0 = _from_565(np.array(c0, dtype=np.uint16))
    p1 = _from_565(np.array(c1, dtype=np.uint16))
    if c0 > c1:
        palette = np.stack([p0, p1, (2.0 * p0 + p1) / 3.0, (p0 + 2.0 * p1) / 3.0], axis=0)
    else:
        palette = np.stack([p0, p1, (p0 + p1) / 2.0, np.zeros(3, dtype=np.float32)], axis=0)
    out = np.empty((4, 4, 3), dtype=np.float32)
    for i in range(16):
        out[i // 4, i % 4] = palette[(bits >> (2 * i)) & 3]
    return out


def encode_image(rgb: np.ndarray) -> bytes:
    """Encode HxWx3 float RGB to concatenated BC1 mip0 blocks (row-major)."""
    height, width, _ = rgb.shape
    pad_h = (4 - (height % 4)) % 4
    pad_w = (4 - (width % 4)) % 4
    if pad_h or pad_w:
        padded = np.pad(rgb, ((0, pad_h), (0, pad_w), (0, 0)), mode="edge")
    else:
        padded = rgb
    blocks_y = padded.shape[0] // 4
    blocks_x = padded.shape[1] // 4
    out = bytearray()
    for by in range(blocks_y):
        for bx in range(blocks_x):
            block = padded[by * 4 : by * 4 + 4, bx * 4 : bx * 4 + 4]
            out.extend(encode_block(block))
    return bytes(out)


def decode_image(payload: bytes, width: int, height: int) -> np.ndarray:
    blocks_x = (width + 3) // 4
    blocks_y = (height + 3) // 4
    expected = blocks_x * blocks_y * 8
    if len(payload) < expected:
        raise ValueError(f"BC1 payload {len(payload)} < expected {expected}")
    padded_w = blocks_x * 4
    padded_h = blocks_y * 4
    image = np.zeros((padded_h, padded_w, 3), dtype=np.float32)
    offset = 0
    for by in range(blocks_y):
        for bx in range(blocks_x):
            image[by * 4 : by * 4 + 4, bx * 4 : bx * 4 + 4] = decode_block(payload[offset : offset + 8])
            offset += 8
    return image[:height, :width]


def quantize_ste(rgb: np.ndarray) -> np.ndarray:
    """Forward BC1 round-trip. Caller applies STE by using this as the forward value."""
    height, width, _ = rgb.shape
    encoded = encode_image(rgb)
    return decode_image(encoded, width, height)

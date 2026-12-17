"""Minimal BMP/PNG writers (stdlib + zlib). Images are HxWx3 uint8."""

from __future__ import annotations

import struct
import zlib
from pathlib import Path
import numpy as np


def write_bmp(path: Path, rgb: np.ndarray) -> int:
    rgb_u8 = np.clip(rgb, 0, 255).astype(np.uint8)
    height, width, _ = rgb_u8.shape
    row_stride = (width * 3 + 3) & ~3
    pixel = bytearray(row_stride * height)
    for y in range(height):
        src = rgb_u8[height - 1 - y]
        dest = y * row_stride
        for x in range(width):
            pixel[dest + x * 3] = int(src[x, 2])
            pixel[dest + x * 3 + 1] = int(src[x, 1])
            pixel[dest + x * 3 + 2] = int(src[x, 0])
    file_size = 54 + len(pixel)
    header = struct.pack(
        "<2sIHHIIiiHHIIiiii",
        b"BM",
        file_size,
        0,
        0,
        54,
        40,
        width,
        height,
        1,
        24,
        0,
        len(pixel),
        2835,
        2835,
        0,
        0,
    )
    data = header + bytes(pixel)
    path.write_bytes(data)
    return len(data)


def _crc32(data: bytes) -> int:
    crc = 0xFFFFFFFF
    for byte in data:
        crc ^= byte
        for _ in range(8):
            crc = (crc >> 1) ^ (0xEDB88320 * (crc & 1))
    return crc ^ 0xFFFFFFFF


def _png_chunk(tag: bytes, payload: bytes) -> bytes:
    return struct.pack(">I", len(payload)) + tag + payload + struct.pack(">I", _crc32(tag + payload))


def write_png(path: Path, rgb: np.ndarray) -> int:
    rgb_u8 = np.clip(rgb, 0, 255).astype(np.uint8)
    height, width, _ = rgb_u8.shape
    raw = bytearray()
    for y in range(height):
        raw.append(0)
        raw.extend(rgb_u8[y].reshape(-1).tobytes())
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    data = (
        b"\x89PNG\r\n\x1a\n"
        + _png_chunk(b"IHDR", ihdr)
        + _png_chunk(b"IDAT", zlib.compress(bytes(raw), 9))
        + _png_chunk(b"IEND", b"")
    )
    path.write_bytes(data)
    return len(data)


def synthesize_target(width: int, height: int) -> np.ndarray:
    """Deterministic albedo-like test image: gradients + blobs, not a constant.

    Frequencies are intentionally below the 2× latent Nyquist so a 3-layer MLP
    plus bilinear upsample can represent the signal. This is closer to a PBR
    baseColor map than a 4px checkerboard, which is a pathological stress case.
    """
    ys, xs = np.mgrid[0:height, 0:width].astype(np.float32)
    x = xs / max(width - 1, 1)
    y = ys / max(height - 1, 1)
    r = 0.42 + 0.28 * x + 0.18 * np.sin(2 * np.pi * x)
    g = 0.38 + 0.26 * y + 0.16 * np.cos(2 * np.pi * y)
    b = 0.32 + 0.22 * (x * y) + 0.14 * np.sin(2 * np.pi * (x + y) * 0.5)
    blob_a = np.exp(-((x - 0.33) ** 2 + (y - 0.38) ** 2) / 0.045)
    blob_b = np.exp(-((x - 0.72) ** 2 + (y - 0.64) ** 2) / 0.03)
    r = r + 0.38 * blob_a
    g = g + 0.42 * blob_b
    b = b + 0.28 * blob_a + 0.12 * blob_b
    image = np.stack([r, g, b], axis=-1)
    return np.clip(image, 0.0, 1.0).astype(np.float32)

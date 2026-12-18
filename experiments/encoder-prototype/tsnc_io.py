"""Parse and write official Intel TSNC .tsnc v2 (canonical packed layout).

Byte layout matches spec/container-byte-layout.md and intel/tsnc@36d994a.
This writer copies layer weight/bias bytes and latent pixel bytes as stored.
A parse → rewrite of official test1.tsnc / test2.tsnc must be byte-identical.
"""

from __future__ import annotations

from dataclasses import dataclass
import struct
from typing import List

MAGIC = b"TSNC"
VERSION = 2
HEADER_BASE = 25
NETWORK_HEADER = 6
LAYER_META = 16
LATENT_META = 22
MAX_LATENTS = 4
MAX_LAYERS = 3

VALUE_FLOAT32 = 0
VALUE_FLOAT16 = 1
ACT_RELU = 0
ACT_SILU = 1
ACT_GELU = 2
FORMAT_BC1 = 0

STRUCT_U64 = struct.Struct("<Q")
STRUCT_U32 = struct.Struct("<I")


def _u8(buf: bytes, offset: int) -> int:
    return buf[offset]


def _u32(buf: bytes, offset: int) -> int:
    return STRUCT_U32.unpack_from(buf, offset)[0]


def _u64(buf: bytes, offset: int) -> int:
    return STRUCT_U64.unpack_from(buf, offset)[0]


def bc1_mip_bytes(width: int, height: int, level: int) -> int:
    mip_w = max(1, width >> level)
    mip_h = max(1, height >> level)
    blocks_x = (mip_w + 3) // 4
    blocks_y = (mip_h + 3) // 4
    return blocks_x * blocks_y * 8


def bc1_pixel_data_size(width: int, height: int, mip_count: int) -> int:
    return sum(bc1_mip_bytes(width, height, level) for level in range(mip_count))


def bytes_per_value(values_type: int) -> int:
    if values_type == VALUE_FLOAT32:
        return 4
    if values_type == VALUE_FLOAT16:
        return 2
    raise ValueError(f"unsupported valuesType {values_type}")


@dataclass
class Layer:
    output_count: int
    input_count: int
    weight_count: int
    bias_count: int
    weight_bytes: bytes
    bias_bytes: bytes


@dataclass
class Latent:
    width: int
    height: int
    mip_count: int
    shift_x: int
    shift_y: int
    format: int
    sampler: int
    pixel_bytes: bytes


@dataclass
class TsncFile:
    hash: int
    values_type: int
    activation: int
    layers: List[Layer]
    latents: List[Latent]


def parse_tsnc(data: bytes) -> TsncFile:
    if data[:4] != MAGIC:
        raise ValueError(f"bad magic {data[:4]!r}")
    version = _u8(data, 4)
    if version != VERSION:
        raise ValueError(f"unsupported version {version}")
    file_hash = _u64(data, 5)
    network_offset = _u64(data, 13)
    n_latents = _u32(data, 21)
    if n_latents > MAX_LATENTS:
        raise ValueError(f"n_latents {n_latents} > {MAX_LATENTS}")
    latent_offsets = [_u64(data, HEADER_BASE + 8 * index) for index in range(n_latents)]

    n_layers = _u32(data, network_offset)
    values_type = _u8(data, network_offset + 4)
    activation = _u8(data, network_offset + 5)
    stride = bytes_per_value(values_type)
    cursor = network_offset + NETWORK_HEADER
    layers: List[Layer] = []
    for _ in range(n_layers):
        output_count = _u32(data, cursor)
        input_count = _u32(data, cursor + 4)
        weight_count = _u32(data, cursor + 8)
        bias_count = _u32(data, cursor + 12)
        payload = cursor + LAYER_META
        weight_n = weight_count * stride
        bias_n = bias_count * stride
        layers.append(
            Layer(
                output_count=output_count,
                input_count=input_count,
                weight_count=weight_count,
                bias_count=bias_count,
                weight_bytes=data[payload : payload + weight_n],
                bias_bytes=data[payload + weight_n : payload + weight_n + bias_n],
            )
        )
        cursor = payload + weight_n + bias_n

    latents: List[Latent] = []
    for offset in latent_offsets:
        width = _u32(data, offset)
        height = _u32(data, offset + 4)
        mip_count = _u32(data, offset + 8)
        shift_x = _u32(data, offset + 12)
        shift_y = _u32(data, offset + 16)
        fmt = _u8(data, offset + 20)
        sampler = _u8(data, offset + 21)
        if fmt != FORMAT_BC1:
            raise ValueError(f"only BC1 latents are written; got format={fmt}")
        pixel = bc1_pixel_data_size(width, height, mip_count)
        start = offset + LATENT_META
        latents.append(
            Latent(
                width=width,
                height=height,
                mip_count=mip_count,
                shift_x=shift_x,
                shift_y=shift_y,
                format=fmt,
                sampler=sampler,
                pixel_bytes=data[start : start + pixel],
            )
        )

    return TsncFile(
        hash=file_hash,
        values_type=values_type,
        activation=activation,
        layers=layers,
        latents=latents,
    )


def write_tsnc(model: TsncFile) -> bytes:
    if not (1 <= len(model.layers) <= MAX_LAYERS):
        raise ValueError("layer count must be 1..3")
    if len(model.latents) > MAX_LATENTS:
        raise ValueError("latent count must be <= 4")
    stride = bytes_per_value(model.values_type)
    n_latents = len(model.latents)
    header_end = HEADER_BASE + 8 * n_latents
    network_offset = header_end

    network_size = NETWORK_HEADER
    for layer in model.layers:
        if len(layer.weight_bytes) != layer.weight_count * stride:
            raise ValueError("weight byte length does not match weightCount")
        if len(layer.bias_bytes) != layer.bias_count * stride:
            raise ValueError("bias byte length does not match biasCount")
        network_size += LAYER_META + len(layer.weight_bytes) + len(layer.bias_bytes)

    cursor = network_offset + network_size
    latent_offsets: List[int] = []
    for latent in model.latents:
        expected = bc1_pixel_data_size(latent.width, latent.height, latent.mip_count)
        if len(latent.pixel_bytes) != expected:
            raise ValueError(
                f"latent pixel bytes {len(latent.pixel_bytes)} != expected {expected} for {latent.width}x{latent.height} mips={latent.mip_count}"
            )
        latent_offsets.append(cursor)
        cursor += LATENT_META + len(latent.pixel_bytes)

    out = bytearray(cursor)
    out[0:4] = MAGIC
    out[4] = VERSION
    STRUCT_U64.pack_into(out, 5, model.hash)
    STRUCT_U64.pack_into(out, 13, network_offset)
    STRUCT_U32.pack_into(out, 21, n_latents)
    for index, offset in enumerate(latent_offsets):
        STRUCT_U64.pack_into(out, HEADER_BASE + 8 * index, offset)

    STRUCT_U32.pack_into(out, network_offset, len(model.layers))
    out[network_offset + 4] = model.values_type
    out[network_offset + 5] = model.activation
    pos = network_offset + NETWORK_HEADER
    for layer in model.layers:
        STRUCT_U32.pack_into(out, pos, layer.output_count)
        STRUCT_U32.pack_into(out, pos + 4, layer.input_count)
        STRUCT_U32.pack_into(out, pos + 8, layer.weight_count)
        STRUCT_U32.pack_into(out, pos + 12, layer.bias_count)
        pos += LAYER_META
        out[pos : pos + len(layer.weight_bytes)] = layer.weight_bytes
        pos += len(layer.weight_bytes)
        out[pos : pos + len(layer.bias_bytes)] = layer.bias_bytes
        pos += len(layer.bias_bytes)

    for latent, offset in zip(model.latents, latent_offsets):
        STRUCT_U32.pack_into(out, offset, latent.width)
        STRUCT_U32.pack_into(out, offset + 4, latent.height)
        STRUCT_U32.pack_into(out, offset + 8, latent.mip_count)
        STRUCT_U32.pack_into(out, offset + 12, latent.shift_x)
        STRUCT_U32.pack_into(out, offset + 16, latent.shift_y)
        out[offset + 20] = latent.format
        out[offset + 21] = latent.sampler
        start = offset + LATENT_META
        out[start : start + len(latent.pixel_bytes)] = latent.pixel_bytes

    return bytes(out)


def pack_f32_column_major(weight: object, bias: object) -> tuple[bytes, bytes]:
    """Pack a (out, in) numpy matrix as column-major float32 (index = c * out + r)."""
    import numpy as np

    matrix = np.asarray(weight, dtype=np.float32)
    col_major = np.asfortranarray(matrix).reshape(-1, order="F")
    bias_bytes = np.asarray(bias, dtype=np.float32).ravel().tobytes()
    return col_major.tobytes(), bias_bytes

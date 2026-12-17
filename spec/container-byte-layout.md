# `.tsnc` v2 byte layout

All multi-byte fields are little-endian. Chunks are packed with **no alignment padding**. Offsets are absolute from byte 0 of the file (the first magic byte). There is **no file trailer and no checksum**. The 64-bit header `hash` is an identifier only and is **not** validated against the payload.

Compatibility target: `intel/tsnc` commit `36d994ae983f498a7c32dc63e65a80ea7866103b` (`docs/programming_guide/file_format.md`, `include/host/tsnc_shared/tsnc_texture.h`, `source/tsnc_shared/tsnc_texture_bundle.cpp`).

`@neutex/format` accepts **version 2 only**.

## File header (offset 0)

Size = `25 + 8 * n_latents`.

| Offset | Size | Type | Field |
| --- | --- | --- | --- |
| 0 | 4 | `uint8[4]` | `magic` = ASCII `TSNC` (`0x54 0x53 0x4E 0x43`) |
| 4 | 1 | `uint8` | `version` = `2` |
| 5 | 8 | `uint64` | `hash` (identity only; read as `bigint`; not checksummed) |
| 13 | 8 | `uint64` | `network_offset` (must be `< byteLength`) |
| 21 | 4 | `uint32` | `n_latents` (`0 <= n_latents <= 4`) |
| 25 | `8 * n_latents` | `uint64[]` | `latent_offsets[i]` |

## Network header (`network_offset`, 6 bytes)

| Rel | Size | Type | Field |
| --- | --- | --- | --- |
| 0 | 4 | `uint32` | `n_layers` (`1 <= n_layers <= 3`) |
| 4 | 1 | `uint8` | `valuesType`: `0 = FLOAT32`, `1 = FLOAT16`. `UINT8 = 2` and all other values are rejected (`INVALID_ENUM`). |
| 5 | 1 | `uint8` | `activationType` for the whole network: `0 = RELU`, `1 = SILU`, `2 = GELU` |

## Network layer (repeated `n_layers` times, packed after the network header)

Size = `16 + (weightCount + biasCount) * bytesPerValue`.

| Rel | Size | Type | Field |
| --- | --- | --- | --- |
| 0 | 4 | `uint32` | `width` = logical output count `M` |
| 4 | 4 | `uint32` | `height` = logical input count `K` |
| 8 | 4 | `uint32` | `weightCount` (v2, includes padding) |
| 12 | 4 | `uint32` | `biasCount` (v2, includes padding) |
| 16 | `weightCount * sizeof(T)` | `T[]` | `weights` |
| 16 + weight bytes | `biasCount * sizeof(T)` | `T[]` | `bias` |

`sizeof(T)` is 4 for FLOAT32 and 2 for FLOAT16.

Weights are **column-major**. For output row `r` (`0 <= r < width`) and input column `c` (`0 <= c < height`):

```
index = c * weightColumnStride + r
```

`weightColumnStride = weightCount / inputCount` and must divide evenly. For an unpadded layer this equals `width`. Bias follows immediately and is a vector of `biasCount` elements (`biasCount >= width`).

Official FP16 weight and bias payloads often start at **odd** file offsets. Typed `Float16Array` / `Float32Array` views over the file buffer are therefore not part of the API. `@neutex/format` exposes zero-copy `Uint8Array` slices plus copy-decoding `decodeWeights()` / `decodeBiases()`.

`outputChannelCount` is the last layer's `width`. `outputTextureCount` is `outputChannelCount / 3` when that count is a positive multiple of 3; otherwise it is `null`. A last-layer width that is not a multiple of 3 does not make a v2 file invalid.

## Latent surface (`latent_offsets[i]`, 22-byte header + payload)

| Rel | Size | Type | Field |
| --- | --- | --- | --- |
| 0 | 4 | `uint32` | `width` (`0 < width <= 16384`) |
| 4 | 4 | `uint32` | `height` (`0 < height <= 16384`) |
| 8 | 4 | `uint32` | `n_mips` (`1 <= n_mips <= min(15, floor(log2(max(w,h)))+1)`) |
| 12 | 4 | `uint32` | `shiftX` (preserved) |
| 16 | 4 | `uint32` | `shiftY` (preserved) |
| 20 | 1 | `uint8` | `format` |
| 21 | 1 | `uint8` | `sampler` (reserved; ignored on read, preserved) |
| 22 | `pixelDataSize` | `uint8[]` | concatenated mips, mip 0 first |

### Latent `format` (header wins over `file_format.md`)

`include/host/tsnc_shared/tsnc_texture.h` defines:

| Value | Name |
| --- | --- |
| `0` | `TSNC_TEXTURE_FORMAT_BC1` |
| `1` | `TSNC_TEXTURE_FORMAT_UNCOMPRESSED` |

The programming guide `file_format.md` §10.3 **swaps these two names**. That table is wrong. Official samples store `format = 0` on BC1 latents. This project follows the header.

### BC1 mip bytes (`format === 0`)

For mip `m`:

- `mipW = max(1, width >> m)`
- `mipH = max(1, height >> m)`
- `blocksX = ceil(mipW / 4)`
- `blocksY = ceil(mipH / 4)`
- `rowPitch = blocksX * 8`
- `byteLength = blocksX * blocksY * 8`

`pixelDataSize` is the sum over `n_mips`. Blocks are row-major within a mip.

### UNCOMPRESSED (`format === 1`)

The SDK accepts the enum and then **asserts BC1** when computing mip offsets (`calculateMipOffsets` in `tsnc_texture_bundle.cpp`). No official sample uses uncompressed latents, and the headers do not define bytes-per-texel for this payload. `@neutex/format` therefore rejects `format === 1` with `UNSUPPORTED_LATENT_FORMAT`. Other values are `INVALID_ENUM`.

## Canonical packed layout

A canonical file satisfies:

1. `network_offset === 25 + 8 * n_latents`
2. Each latent follows the previous chunk with no gap, in index order, starting immediately after the network
3. The last chunk's end offset `=== byteLength` (zero trailing bytes)

Default `strict: true` reports `NON_CANONICAL_LAYOUT` or `TRAILING_BYTES` as errors. `strict: false` records them as warnings and still locates chunks from `network_offset` / `latent_offsets`.

## Stricter validation than the official reader

The official `tsncTextureBundleCreateFromBuffer` does not require a packed layout, does not reject trailing bytes, does not seek to `network_offset` (it continues sequentially after the header), and does not check chunk overlap. This parser always:

- seeks to `network_offset` and each `latent_offsets[i]`
- rejects out-of-range counts and enums listed above
- rejects overlapping or out-of-bounds chunks
- applies the canonical-layout rule according to `strict`

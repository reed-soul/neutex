# `@neutex/webgpu`

WebGPU runtime for neutex neural textures.

This package is not an Intel product. It implements the official 3-layer MLP and BC1 math from `intel/tsnc` commit `36d994ae983f498a7c32dc63e65a80ea7866103b` under the names used by Neutex.

## Tiers

| Tier | Path |
| --- | --- |
| 0 | Hardware `bc1-rgba-unorm` sampling when `texture-compression-bc` is present |
| 1 | `rg32uint` `texture_2d_array` software BC1 decode, one mip per layer, software bilinear |
| 2 | Compute-decode cache: capability flag only (not implemented) |
| 3 | No WebGPU: fall back to glTF core textures |

## Conventions

- `shiftX` / `shiftY` are preserved and not applied.
- `baseColor` / `emissive` are sRGB; convert to linear when shading.
- `normalXY` uses `* 2 - 1` and reconstructs Z.
- `metallicRoughness` channel order is `[metallic, roughness]`.

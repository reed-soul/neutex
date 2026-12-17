# `NEUTEX_texture_neural`

**Status:** unregistered project draft. This is not a Khronos `EXT_*` multi-vendor extension, is not listed in the glTF extension registry, and is not an Intel specification. Neutex is not affiliated with Intel Corporation.

The extension attaches neural texture bundles (official Intel TSNC `.tsnc` v2 payloads) to glTF 2.0 assets and maps decoded output channels onto material semantics.

Compatibility target: `intel/tsnc` commit `36d994ae983f498a7c32dc63e65a80ea7866103b`.

```mermaid
flowchart TD
  asset[glTF 2.0 asset] --> used[extensionsUsed includes NEUTEX_texture_neural]
  used --> root[Root extension: bundles]
  root --> payload[".tsnc v2 buffer or URI"]
  asset --> mat[Material]
  mat --> core[Core glTF texture slots]
  mat --> ext[Material extension: bundle index + channels]
  ext --> payload
  core --> fallback[Clients without the extension]
  ext --> decode[Clients that implement the extension]
```

## Objects

### glTF root (`extensions.NEUTEX_texture_neural`)

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `bundles` | array of bundle objects | yes | At least one bundle |

### Bundle

A bundle is **either** an external URI **or** a `bufferView` index, never both.

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `uri` | string | one of `uri` / `bufferView` | Relative URI to a `.tsnc` v2 file |
| `bufferView` | integer ≥ 0 | one of `uri` / `bufferView` | Index into `bufferViews` |
| `name` | string | no | |
| `mimeType` | string | required when `bufferView` | Required with `bufferView`. Use `application/octet-stream`. Do not invent a vendor MIME type. |
| `outputChannelCount` | integer ≥ 1 | no | Optional metadata for semantic checks when the binary is not loaded |

The payload **must** be an official `.tsnc` v2 object as defined in [`container-byte-layout.md`](container-byte-layout.md).

### Material (`materials[n].extensions.NEUTEX_texture_neural`)

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `bundle` | integer ≥ 0 | yes | Index into the root `bundles` array |
| `channels` | object | yes | Maps decoded channels onto PBR semantics |

There is **no** fallback URI, extra image, or extra texture index. Fallback always uses the material's existing core glTF texture slots. See [`fallback.md`](fallback.md).

### Channels

Every index is an integer ≥ 0 and **must** be `< outputChannelCount` of the referenced bundle (last network layer `width`). Official sample networks pack RGB into groups of three channels (`outputTextureCount = outputChannelCount / 3`).

| Field | Length | Core fallback slot |
| --- | --- | --- |
| `baseColor` | 3 or 4 | `pbrMetallicRoughness.baseColorTexture` |
| `metallicRoughness` | 2 | `pbrMetallicRoughness.metallicRoughnessTexture` |
| `occlusion` | 1 | `occlusionTexture` |
| `emissive` | 3 | `emissiveTexture` |
| `normalXY` | 2 | `normalTexture` |
| `normalXYZ` | 3 | `normalTexture` |

`normalXY` and `normalXYZ` are mutually exclusive.

## JSON Schema

Draft 2020-12 schemas live in [`schema/`](schema/):

- [`schema/glTF.NEUTEX_texture_neural.schema.json`](schema/glTF.NEUTEX_texture_neural.schema.json)
- [`schema/bundle.NEUTEX_texture_neural.schema.json`](schema/bundle.NEUTEX_texture_neural.schema.json)
- [`schema/material.NEUTEX_texture_neural.schema.json`](schema/material.NEUTEX_texture_neural.schema.json)

Schema cannot express bundle-index range relative to `bundles.length`, channel indices relative to a binary's `outputChannelCount`, or `extensionsUsed` / `extensionsRequired` fallback consistency. Those checks are implemented by `validateNeutexTextureNeuralExtension` in `@neutex/format`.

## Implementation

`@neutex/format` is the reference parser for the binary container and the semantic validator for this draft. GPU decode, engine loaders, and a CLI are out of scope for this stage.

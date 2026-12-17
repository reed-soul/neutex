# Fallback for `NEUTEX_texture_neural`

This extension does **not** add a fallback image, fallback texture index, or fallback URI. Clients that cannot decode a `.tsnc` bundle **must** use the material's existing core glTF 2.0 texture slots.

## `extensionsUsed` versus `extensionsRequired`

| Listing | Meaning |
| --- | --- |
| In `extensionsUsed` only | The asset remains loadable without the extension. Core texture slots for every mapped semantic **must** be present. |
| In `extensionsRequired` (and therefore also `extensionsUsed`) | Clients that do not implement the extension **must** reject the asset. Core texture slots **may** be omitted. |

glTF already requires every used extension to appear in `extensionsUsed`. `validateNeutexTextureNeuralExtension` reports `EXTENSION_NOT_IN_USED` when a root or material object carries `NEUTEX_texture_neural` without that listing.

## Core slots

| Channel mapping | Required core slot when the extension is used-but-not-required |
| --- | --- |
| `baseColor` | `pbrMetallicRoughness.baseColorTexture` |
| `metallicRoughness` | `pbrMetallicRoughness.metallicRoughnessTexture` |
| `occlusion` | `occlusionTexture` |
| `emissive` | `emissiveTexture` |
| `normalXY` or `normalXYZ` | `normalTexture` |

A supporting implementation **should** ignore those core slots when it successfully decodes the referenced bundle, and **must** still keep them in the file when the extension is not required so that other loaders can render.

## Semantic checks Schema cannot express

JSON Schema can constrain shapes (required fields, integer minima, `normalXY` / `normalXYZ` exclusivity). It cannot:

- prove `bundle` is `< bundles.length`
- prove each channel index is `< outputChannelCount` of the binary (or of optional JSON metadata)
- prove `extensionsUsed` / `extensionsRequired` agree with missing core textures

Those rules are enforced by `validateNeutexTextureNeuralExtension`.

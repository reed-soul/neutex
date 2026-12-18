# `@neutex/cli`

Command-line tools for preparing PBR channel maps and packing official Intel TSNC `.tsnc` v2 payloads into the unregistered `NEUTEX_texture_neural` glTF extension.

This package is **not** an Intel product. The `neutex` binary never pretends to run the official encoder on macOS or Linux.

Compatibility target: `intel/tsnc` commit `36d994ae983f498a7c32dc63e65a80ea7866103b`.

## Install (workspace)

From the repository root, after `pnpm install`. The CLI is a workspace package and is **not** listed in the root `package.json`, so the binary is invoked through the package (Node `>=20.12`):

```bash
node packages/cli/bin/neutex.mjs --help
# equivalent:
pnpm --filter @neutex/cli exec node ./bin/neutex.mjs --help
```

`packages/cli/bin/neutex.mjs` registers a TypeScript loader (using the package's `typescript` devDependency) and runs `src/bin.ts`. After a published install of `@neutex/cli`, the `neutex` bin from `package.json` `"bin"` is on `PATH`.

## Commands

### `neutex prepare <input.glb|input.gltf> -o <out-dir>`

Scans every PBR material, groups materials that share the same texture set, and writes:

| File | Role |
| --- | --- |
| `mapping.json` | Channel map consumed by `neutex pack --map` |
| `channel-layout.json` | Normalized packed-channel inventory |
| `encoder-manifests.json` | Argument lists for Windows `tsnc_encoder.exe` |
| `textures/` | Copied embedded images (PNG/JPEG bytes as stored; no native C++ decoder) |

Packed semantics, in order: `baseColor` (RGBA, 4), `metallicRoughness` (2), `occlusion` (1), `normalXY` (2), `emissive` (3). Missing slots are omitted. `normalXYZ` is never emitted by prepare.

### `neutex pack <input> -o <output> --bundle <file.tsnc> --map <mapping.json>`

Runs on Linux, macOS, and Windows.

- Each `--bundle` is parsed with `parseTsnc(bytes, { strict: true })`. Repeatable; order is the root `bundles[]` index.
- Reads and writes glTF through `@gltf-transform/core` with a full `NEUTEX_texture_neural` extension implementation. Read-back then write must keep the extension JSON and `.tsnc` payload.
- `--storage embed` (default): `{ bufferView, mimeType: "application/octet-stream" }` plus optional `name` / `outputChannelCount`.
- `--storage uri`: `{ uri }` plus optional `name` / `outputChannelCount`; sidecar `.tsnc` files are written next to the output.
- Always writes `extensionsUsed`. Writes `extensionsRequired` only with `--required`.
- Core PBR textures are left in place as fallback. If a mapped semantic has no core texture and `--required` was not passed, pack exits non-zero.
- After write: `gltf-validator` (`numErrors > 0` fails), Ajv draft 2020-12 schema checks (`additionalProperties: false`), and `validateNeutexTextureNeuralExtension` with the parsed bundles.

```bash
neutex pack model.glb -o model.neutex.glb \
  --bundle atlas-0.tsnc --bundle atlas-1.tsnc \
  --map mapping.json
```

### `neutex encode --input <img> -o <out.tsnc>`

Windows (`process.platform === "win32"`): `execFile` of `--encoder-bin` or `tsnc_encoder.exe` on `PATH`, always with `--force`. Flags follow `tsnc_encoder.cpp` lines 921–982 at the pinned commit: `--input`/`-I` (repeatable), `--output`/`-O` (once), `--quality`/`-Q`, `--depth`/`-D`, `--iterations`/`-IT`, `--activation`/`-A`, `--generate-mip-chain`/`-GMC`.

Any other platform: does not search for, invoke, or emulate an encoder. Prints the Windows-only limitation to stderr, exits `2`, and does not create the output file.

### `neutex inspect <file.tsnc>`

Strict-mode parse of a `.tsnc` v2 file; prints a JSON summary (layers, latents, offsets).

## `mapping.json`

```json
{
  "version": 1,
  "materials": [
    {
      "material": 0,
      "name": "Brick",
      "bundle": 0,
      "channels": {
        "baseColor": [0, 1, 2, 3],
        "metallicRoughness": [4, 5],
        "occlusion": [6],
        "normalXY": [7, 8],
        "emissive": [9, 10, 11]
      }
    }
  ]
}
```

`channels` may only use `baseColor`, `metallicRoughness`, `occlusion`, `emissive`, `normalXY`, and `normalXYZ` (arrays of integers). Schema-undefined names are rejected. `normalXY` and `normalXYZ` are mutually exclusive. `bundle` is an index into the `--bundle` list.

## Platform limits

| Step | Linux / macOS | Windows 11 + D3D12 |
| --- | --- | --- |
| `prepare` | yes | yes |
| `pack` | yes | yes |
| `inspect` | yes | yes |
| `encode` (official `tsnc_encoder`) | no (exit 2) | yes |

A CPU training prototype that writes strict-mode `.tsnc` v2 files lives in `experiments/encoder-prototype/`. It is not a substitute for the official encoder and is not part of this package.

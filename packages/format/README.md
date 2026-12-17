# `@neutex/format`

Zero-copy TypeScript parser and validator for official Intel TSNC `.tsnc` v2 files, plus types and semantic checks for the unregistered `NEUTEX_texture_neural` glTF extension.

This package is not an Intel product and has no runtime dependencies. It runs in browsers and Node.js.

Compatibility target: `intel/tsnc` commit `36d994ae983f498a7c32dc63e65a80ea7866103b`.

Only format version `2` is accepted. Version `1` and version `3` fail with `UNSUPPORTED_VERSION`. The parser is stricter than the official C reader: chunks must not overlap or run past the buffer, and the default `strict: true` option rejects non-canonical layouts and trailing bytes.

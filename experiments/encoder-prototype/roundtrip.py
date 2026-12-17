#!/usr/bin/env python3
"""Parse official test1.tsnc / test2.tsnc and rewrite; require byte identity."""

from __future__ import annotations

import argparse
import hashlib
from pathlib import Path
import sys

from tsnc_io import parse_tsnc, write_tsnc

DEFAULT_SAMPLES = Path(__file__).resolve().parents[2] / ".cache" / "tsnc-samples"


def roundtrip_file(path: Path) -> dict:
    original = path.read_bytes()
    parsed = parse_tsnc(original)
    rewritten = write_tsnc(parsed)
    identical = original == rewritten
    return {
        "path": str(path),
        "bytes": len(original),
        "sha256": hashlib.sha256(original).hexdigest(),
        "rewrite_sha256": hashlib.sha256(rewritten).hexdigest(),
        "identical": identical,
        "delta": 0 if identical else sum(a != b for a, b in zip(original, rewritten)) + abs(len(original) - len(rewritten)),
        "n_layers": len(parsed.layers),
        "n_latents": len(parsed.latents),
        "hash": parsed.hash,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--samples-dir", type=Path, default=DEFAULT_SAMPLES)
    parser.add_argument("--files", nargs="+", default=["test1.tsnc", "test2.tsnc"])
    args = parser.parse_args(argv)
    failed = False
    for name in args.files:
        path = args.samples_dir / name
        if not path.is_file():
            print(f"FAIL missing {path}", file=sys.stderr)
            failed = True
            continue
        result = roundtrip_file(path)
        status = "OK" if result["identical"] else "FAIL"
        print(
            f"{status} {name} bytes={result['bytes']} sha256={result['sha256']} "
            f"identical={result['identical']} delta={result['delta']} "
            f"layers={result['n_layers']} latents={result['n_latents']}"
        )
        if not result["identical"]:
            failed = True
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())

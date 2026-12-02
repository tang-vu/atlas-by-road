"""Compress the bundled font masters for the web. Requires fonttools and brotli."""

from pathlib import Path
from fontTools.ttLib.woff2 import compress


if __name__ == "__main__":
    fonts = Path(__file__).resolve().parents[1] / "dist/assets/fonts"
    for family in ("dm", "barlow", "plex"):
        source = fonts / (family + ".ttf")
        target = source.with_suffix(".woff2")
        compress(source, target)
        print(f"{family}: {source.stat().st_size:,} to {target.stat().st_size:,} bytes")

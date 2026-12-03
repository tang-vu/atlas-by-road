"""Build two periodic, RGB-packed relief maps from CC0 Poly Haven displacement scans.

Run: python build_surface_materials.py OUTPUT_DIRECTORY
Requires Pillow. Supply an existing directory, e.g. expedition/dist/assets/materials.
The RGB channels are independent scalar fields, sampled as linear data.
"""
from concurrent.futures import ThreadPoolExecutor
from hashlib import md5
from io import BytesIO
from pathlib import Path
import sys
from urllib.request import Request, urlopen

from PIL import Image, ImageFilter

SIZE = 512
# Scans, ordered by output channel R, G, B. Hashes correspond to Poly Haven's
# published 1k displacement JPGs at https://api.polyhaven.com/files/<asset>.
GROUPS = {
    "ground-relief.webp": [
        ("leafy_grass", "df6cb89fb7072d00f2de804bf9e4584d"),
        ("dry_ground_01", "19f4ceadb51e1e08bcc82690309fb779"),
        ("damp_beach_sand_02", "4730e01f691a5dfc7c924911f01d0476"),
    ],
    "cliff-relief.webp": [
        ("snow_floor", "b84d78c11600f3c2f7b13edbaf1b5a2d"),
        ("marble_cliff_04", "b24d6c15a25750efd924f85af56c594d"),
        ("rock_face_03", "9d51d6b2496de79f97b80d43ff1dd7fb"),
    ],
}


def percentile(image, fraction):
    target = fraction * image.width * image.height
    total = 0
    for level, count in enumerate(image.histogram()):
        total += count
        if total >= target:
            return level
    return 255


def channel(source):
    asset, expected = source
    filename = f"{asset}_disp_1k.jpg"
    url = f"https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/{asset}/{filename}"
    with urlopen(Request(url, headers={"User-Agent": "Atlas-by-Road/1.0 material preparation"}), timeout=45) as response:
        data = response.read()
    if md5(data).hexdigest() != expected:
        raise RuntimeError(f"Source checksum changed for {asset}")
    with Image.open(BytesIO(data)) as original:
        # JPEG's Y component retains the scalar scan. All three source channels are equal.
        height = original.convert("L").resize((SIZE, SIZE), Image.Resampling.LANCZOS)

    # Balance microrelief against variation across the tile. Pad by wrapping so
    # the low-pass filter doesn't introduce a boundary in the repeated surface.
    tiled = Image.new("L", (SIZE * 3, SIZE * 3))
    for y in range(3):
        for x in range(3):
            tiled.paste(height, (x * SIZE, y * SIZE))
    smooth = tiled.filter(ImageFilter.GaussianBlur(8)).crop((SIZE, SIZE, SIZE * 2, SIZE * 2))
    height = Image.frombytes("L", height.size, bytes(
        max(0, min(255, round(127.5 + value - .64 * low - .36 * 127.5)))
        for value, low in zip(height.tobytes(), smooth.tobytes())
    ))
    lo, mid, hi = [percentile(height, q) for q in (.02, .5, .98)]
    def normalize(value):
        span = (mid - lo) if value < mid else (hi - mid)
        centered = 127.5 + (value - mid) * 84 / max(1, span)
        return max(0, min(255, 5 * round(centered / 5)))
    return height.point([normalize(value) for value in range(256)])


def main(output):
    if not output.is_dir():
        raise SystemExit(f"Output directory does not exist: {output}")
    with ThreadPoolExecutor(max_workers=3) as pool:
        for name, sources in GROUPS.items():
            channels = list(pool.map(channel, sources))
            packed = Image.merge("RGB", tuple(channels))
            # Lossy WebP uses chroma subsampling, which mixes independent fields.
            packed.save(output / name, lossless=True, quality=88, method=6)
            print(name, (output / name).stat().st_size, flush=True)


if __name__ == "__main__":
    main(Path(sys.argv[1]))

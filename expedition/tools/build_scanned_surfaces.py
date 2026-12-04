"""Bake CC0 albedo and roughness scans for the terrain material array (Pillow)."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import md5
from io import BytesIO
from pathlib import Path
from urllib.request import Request, urlopen

from PIL import Image, ImageStat

SIZE = 512
SCANS = [
    ("leafy_grass", "0dbc071e91d6905edfcfbe8eb785a1ab", "05f6bb1383e12b327727d313c5899cf2"),
    ("dry_ground_01", "f928726e24cf06765877ae77b9a04b4a", "63b583296c606971ce605e5b160a21bc"),
    ("damp_beach_sand_02", "b00c2c1d1c4bc9169ba0ec6bf6d8e2dd", "e63768a1b0b0415d25bbd20a2d7fba04"),
    ("snow_floor", "47e32b0128c41d3c8f7bffbc32377a47", "5983a636ba0aee1e667d3a26d4a99901"),
    ("marble_cliff_04", "9ecd75e972387f05ff6d0b4583c5f38f", "2bec03aef35d102e8324621fcf423c06"),
    ("rock_face_03", "e4c34abb1aad5befe12754fad507147a", "bbb2c7dafde3f81808fa7404d4527a56"),
]


def image(asset, kind, checksum):
    url = f"https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/{asset}/{asset}_{kind}_1k.jpg"
    request = Request(url, headers={"User-Agent": "AtlasByRoad/1.0 (atlas.tangvu.dev)"})
    with urlopen(request, timeout=45) as response:
        data = response.read()
    if md5(data).hexdigest() != checksum:
        raise ValueError(f"Unexpected scan for {asset} {kind}")
    with Image.open(BytesIO(data)) as source:
        return source.resize((SIZE, SIZE), Image.Resampling.LANCZOS)


def layer(scan):
    asset, diffuse_hash, rough_hash = scan
    diffuse = image(asset, "diff", diffuse_hash).convert("RGB")
    # Store linear reflectance relative to the tile mean. The actual local hue
    # and large-scale illumination are supplied by the georeferenced image.
    channels = []
    for channel in diffuse.split():
        linear = channel.point([round(255 * (i / 255) ** 2.2) for i in range(256)])
        mean = max(1, ImageStat.Stat(linear).mean[0])
        channels.append(linear.point(lambda x: min(255, round(102 * x / mean))))
    return Image.merge("RGB", channels), image(asset, "rough", rough_hash).convert("L")


if __name__ == "__main__":
    with ThreadPoolExecutor(max_workers=4) as pool:
        maps = list(pool.map(layer, SCANS))
    sheet = Image.new("RGB", (SIZE, 8 * SIZE))
    roughness = [rough for _, rough in maps]
    tiles = [colour for colour, _ in maps] + [
        Image.merge("RGB", roughness[:3]), Image.merge("RGB", roughness[3:]),
    ]
    for i, tile in enumerate(tiles):
        sheet.paste(tile.transpose(Image.Transpose.FLIP_TOP_BOTTOM), (0, i * SIZE))
    sheet.save(Path(__file__).resolve().parents[1] / "dist/assets/materials/survey-scans.webp",
               quality=90, method=6)

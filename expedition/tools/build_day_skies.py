"""Rebuild two day skies from CC0 linear Radiance panoramas by photographer Greg Zaal.

python build_day_skies.py OUTPUT_DIRECTORY
Requires Pillow and FFmpeg. The horizon stays level. The sun azimuth follows the
renderer daylight convention. Each LDR panorama uses a fixed exposure over the sphere.
"""
from array import array
from hashlib import md5
from io import BytesIO
import math
from pathlib import Path
import subprocess
import sys
from urllib.request import Request, urlopen

from PIL import Image, ImageChops

WIDTH, HEIGHT = 2048, 1024
SUN_AZIMUTH = math.atan2(-0.39, -0.49)
SKIES = (
    # slug, filename, source MD5, target sky median in display-referred sRGB
    ("kloofendal_43d_clear_puresky", "clear-sky.webp", "62f7cb7b1dac5a90a5bbde728606773b", 140),
    ("kloofendal_overcast_puresky", "overcast-sky.webp", "26462123fc5ce757a331553d05e4db37", 154),
)


def radiance(slug, checksum):
    url = f"https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/{slug}_2k.hdr"
    with urlopen(Request(url, headers={"User-Agent": "Atlas-by-Road offline texture preparation"}), timeout=45) as response:
        hdr = response.read()
    if md5(hdr).hexdigest() != checksum:
        raise ValueError(f"Source checksum changed for {slug}")
    raw = subprocess.check_output(
        ["ffmpeg", "-v", "error", "-f", "hdr_pipe", "-i", "pipe:0", "-frames:v", "1",
         "-f", "rawvideo", "-pix_fmt", "gbrpf32le", "pipe:1"], input=hdr
    )
    pixels = array("f")
    pixels.frombytes(raw)
    if sys.byteorder != "little":
        pixels.byteswap()
    size = WIDTH * HEIGHT
    if len(pixels) != 3 * size:
        raise ValueError("Expected a full 2K equirectangular panorama")
    return pixels[2 * size:], pixels[:size], pixels[size:2 * size]


def linear_to_display(x):
    return 12.92 * x if x < .0031308 else 1.055 * x ** (1/2.4) - .055


def build(output, slug, filename, checksum, target):
    red, green, blue = radiance(slug, checksum)
    luminance = array("f", (.2126 * r + .7152 * g + .0722 * b for r, g, b in zip(red, green, blue)))
    sky = sorted(luminance[: WIDTH * HEIGHT // 2 : 7])
    med = sky[len(sky) // 2]
    linear_target = ((target / 255 + .055) / 1.055) ** 2.4
    exposure = linear_target / (1 - linear_target) / med
    # Radiance stores unbounded linear viewing values. Normalize by one sky median;
    # compress the highlights evenly so the original colour ratios survive.
    rgb = bytearray(3 * len(luminance))
    for i, lum in enumerate(luminance):
        scalar = exposure / (1 + exposure * lum)
        channels = (red[i] * scalar, green[i] * scalar, blue[i] * scalar)
        # Draw out-of-gamut highlights back toward their mapped luminance.
        mapped = lum * scalar
        peak = max(channels)
        chroma = (1 - mapped) / (peak - mapped) if peak > 1 else 1
        for j, c in enumerate(channels):
            v = max(0, min(1, mapped + chroma * (c - mapped)))
            rgb[i * 3 + j] = round(255 * linear_to_display(v))
    # Bright-source centroid with solid-angle weighting. For an overcast dome this
    # estimates the brightest broad cloud opening, not the location of a solar disc.
    max_sky = max(luminance[:WIDTH * HEIGHT // 2])
    weight = [0.] * WIDTH
    weighted_y = 0.
    for y in range(0, HEIGHT // 2, 2):
        angle = math.pi * (0.5 - (y + .5) / HEIGHT)
        area = math.cos(angle)
        for x in range(0, WIDTH, 2):
            lum = luminance[y * WIDTH + x]
            power = area * (lum / max_sky) ** 10
            weight[x] += power
            weighted_y += power * (y + .5)
    az = [2 * math.pi * ((x + .5) / WIDTH - .5) for x in range(WIDTH)]
    yaw = math.atan2(sum(w * math.sin(a) for w, a in zip(weight, az)),
                     sum(w * math.cos(a) for w, a in zip(weight, az)))
    shift = round(WIDTH * (SUN_AZIMUTH - yaw) / (2 * math.pi))
    image = ImageChops.offset(Image.frombytes("RGB", (WIDTH, HEIGHT), bytes(rgb)), shift, 0)
    image.save(output / filename, quality=89, method=6)
    print(filename, (output / filename).stat().st_size,
          f"source {math.degrees(yaw):.2f} deg azimuth, {90 - 180 * weighted_y / sum(weight) / HEIGHT:.2f} deg elevation, shift {shift} px")


if __name__ == "__main__":
    if len(sys.argv) != 2 or not Path(sys.argv[1]).is_dir():
        raise SystemExit("Usage: python build_day_skies.py OUTPUT_DIRECTORY")
    for params in SKIES:
        build(Path(sys.argv[1]), *params)

"""Build atlas card photos with `python expedition/tools/build_place_cards.py` (Pillow).

Use a centered, undistorted 3:2 crop to match the grid's object-fit framing.
480 × 320 keeps a typical 240 CSS-pixel card sharp on a double-density display.
The catalog retains the credited, full-size photographs for destination details.
"""

import json
from pathlib import Path

from PIL import Image, ImageOps

DIST = Path(__file__).resolve().parents[1] / "dist"
CARD_SIZE = (480, 320)


def main():
    places = json.loads((DIST / "data/places.json").read_text(encoding="utf-8"))
    output = DIST / "assets/place-cards"
    output.mkdir(exist_ok=True)
    for place in places:
        with Image.open(DIST / place["image"]) as original:
            card = ImageOps.fit(original.convert("RGB"), CARD_SIZE, Image.Resampling.LANCZOS)
            card.save(output / f"{place['id']}.webp", format="WEBP", quality=78, method=6)


if __name__ == "__main__":
    main()

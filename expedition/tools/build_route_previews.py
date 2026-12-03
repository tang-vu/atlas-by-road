"""Build small georeferenced map textures from the bundled originals (Pillow)."""

import json
from pathlib import Path

from PIL import Image


def set_overview(dist, scene):
    source = dist / scene["texture"]
    if source.stat().st_size <= 256 * 1024:
        scene.pop("overviewTexture", None)
        return
    target = source.parent / "overviews" / (source.stem + ".webp")
    target.parent.mkdir(exist_ok=True)
    with Image.open(source) as image:
        image.thumbnail((768, 768), Image.Resampling.LANCZOS)
        image.save(target, "WEBP", quality=80, method=6)
    scene["overviewTexture"] = target.relative_to(dist).as_posix()


if __name__ == "__main__":
    dist = Path(__file__).resolve().parents[1] / "dist"
    manifest = dist / "assets/terrain/scenes.json"
    scenes = json.loads(manifest.read_text(encoding="utf-8"))
    for scene in scenes.values():
        set_overview(dist, scene)
    manifest.write_text(json.dumps(scenes, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

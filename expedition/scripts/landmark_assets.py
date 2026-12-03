"""Restore the photo collection or rebuild its credits from the shipped catalogue.

Run with Python 3.10+. Only the 'photos' command needs Pillow.
"""

import argparse
from concurrent.futures import ThreadPoolExecutor
from html import escape
import io
import json
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.parse import urlencode
from urllib.request import Request, urlopen


DIST = Path(__file__).resolve().parents[1] / "dist"
USER_AGENT = "AtlasByRoad/1.0 (https://github.com/tang-vu/atlas-by-road)"


def download(url):
    request = Request(url, headers={"User-Agent": USER_AGENT})
    with urlopen(request, timeout=40) as response:
        return response.read()


def restore_photo(place):
    from PIL import Image, ImageOps

    is_hero = place["id"] == "ha-long-bay"
    width = 1920 if is_hero else 1280
    if "sphereWidth" in place:
        width = place["sphereWidth"]
    params = urlencode({
        "action": "query",
        "format": "json",
        "formatversion": 2,
        "prop": "imageinfo",
        "iiprop": "url",
        "iiurlwidth": width,
        "titles": "File:" + place["photo"]["title"],
    })
    if "crop" in place:
        url = place["photo"]["originalUrl"]
    else:
        result = json.loads(download("https://commons.wikimedia.org/w/api.php?" + params))
        info = result["query"]["pages"][0]["imageinfo"][0]
        url = info.get("thumburl", info["url"])
    destination = DIST / place["image"]
    destination.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(io.BytesIO(download(url))) as image:
        image = ImageOps.exif_transpose(image).convert("RGB")
        if "crop" in place:
            left, top, right, bottom = place["crop"]
            bounds = (round(left * image.width), round(top * image.height),
                      round(right * image.width), round(bottom * image.height))
            image = ImageOps.fit(image.crop(bounds), (760, 390), method=Image.Resampling.LANCZOS)
        elif "sphereWidth" in place:
            if image.width != image.height * 2:
                raise ValueError("The panorama source no longer contains a full 2:1 sphere")
            image.thumbnail((width, width // 2), Image.Resampling.LANCZOS)
        else:
            image.thumbnail((width, 1500 if is_hero else 1200))
        # Do not leave a damaged file in the collection if encoding fails.
        with NamedTemporaryFile(dir=destination.parent, delete=False) as output:
            temporary = Path(output.name)
        try:
            quality = 84 if "sphereWidth" in place else (86 if is_hero else 82)
            image.save(temporary, "WEBP", quality=quality, method=5 if "sphereWidth" in place else 4)
            temporary.replace(destination)
        finally:
            temporary.unlink(missing_ok=True)


def credit_card(place):
    photo = place["photo"]
    metadata = "Vehicle"
    detail_links = ""
    if "country" in place:
        metadata = escape(place['country']) + " · " + escape(place['continent'])
        detail_links = (f'<a href="{escape(place["source"])}">Coordinates</a> '
                        f'<a href="{escape(place["article"])}">Learn more</a>')
    elif "sphereWidth" in place:
        metadata = "360° × 180° panorama"
        if "coordinateSourceUrl" in place:
            detail_links = f'<a href="{escape(place["coordinateSourceUrl"])}">Camera location</a>'
    return f"""
    <article id="{escape(place['id'])}">
      <img src="{escape(place['image'])}" loading="lazy" alt="">
      <div>
        <h2>{escape(place['name'])}</h2>
        <p class="meta">{metadata}</p>
        <p>{escape(photo['title'])} <span>— {escape(photo['author'])}</span></p>
        <nav aria-label="Sources for {escape(place['name'])}">
          <a href="{escape(photo['url'])}">Original photo</a>
          <a href="{escape(photo['licenseUrl'])}">{escape(photo['license'])}</a>
          {detail_links}
        </nav>
      </div>
    </article>"""


def build_credits(places):
    names = json.loads((DIST / "data" / "challenge-en.json").read_text(encoding="utf-8"))
    vehicles = {"car": "Car", "boat": "Boat", "plane": "Plane"}
    continents = {"Châu Á": "Asia", "Châu Âu": "Europe", "Châu Phi": "Africa",
                  "Bắc Mỹ": "North America", "Nam Mỹ": "South America",
                  "Châu Đại Dương": "Oceania", "Nam Cực": "Antarctica"}
    cards = []
    for place in places:
        details = names.get(place["id"].removeprefix("pano-"), {})
        record = dict(place, name=details.get("name") or vehicles.get(place["id"], place["name"]))
        if "country" in place:
            record.update(country=details["country"], continent=continents[place["continent"]])
        cards.append(credit_card(record))
    document = """<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#111a19">
<title>Photography and geographic sources · Atlas by Road</title>
<style>
*{box-sizing:border-box}
html{color-scheme:dark;scroll-padding-top:2rem;background:#111a19;color:#f2f0e8;font:100%/1.55 system-ui,sans-serif}
body{margin:auto;padding:2rem clamp(1rem,5vw,5rem) 4rem;max-width:80rem}
a{color:#a7e4ce;text-decoration-thickness:.08em;text-underline-offset:.19em}
a:hover{color:#fff}
a:focus-visible{outline:2px solid #effaab;outline-offset:4px}
header{max-width:54rem;padding:3.5rem 0 2rem}
h1,h2{line-height:1.14}
h1{font-size:clamp(2.4rem,7vw,4.7rem);margin:0 0 1.25rem;letter-spacing:-.045em}
h2{font-size:1.3rem;margin:.2rem 0}
p{margin:.55rem 0}
header p{color:#d1dcd6}
main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,28rem),1fr));gap:0 2rem}
article{display:flex;align-items:flex-start;gap:1rem;border-top:1px solid #43524c;padding:1.45rem 0;overflow-wrap:anywhere}
article:target{border-top:2px solid #a7e4ce}
article img{width:6rem;aspect-ratio:1;object-fit:cover;border-radius:.35rem}
article p{font-size:.94rem}
article span,.meta{color:#bcc9c0}
nav{display:flex;flex-wrap:wrap;gap:.35rem 1rem;font-size:.92rem}
@media(max-width:34rem){article img{width:4.65rem}}
</style>
<nav aria-label="Navigation"><a href="./">Back to the atlas</a>
  <a href="data-credits.html">Terrain and model credits</a></nav>
<header>
  <h1>Photography and geographic sources</h1>
  <p>Landmark coordinates come from Wikidata under
    <a href="https://www.wikidata.org/wiki/Wikidata:Licensing">CC0</a>.
    Atlas by Road provides the clues and field notes.</p>
  <p>Photos are resized, converted to WebP and sometimes cropped for display. The licence for each image appears below its credit.
    <a href="data/places.json">Destination catalog</a> ·
    <a href="data/fleet-photos.json">Vehicle photos</a>.</p>
  <p><a href="data/panoramas.json">The panorama catalog</a>
    lists the camera coordinates and sources for the spherical images. Each panorama retains its full field of view.</p>
</header>
<main>""" + "\n".join(cards) + """
<section><h2>QR codes</h2>
<p>Atlas creates and reads QR codes on the device using
<a href="https://github.com/kazuhikoarase/qrcode-generator">Kazuhiko Arase’s QR Code Generator</a>
(<a href="vendor/qrcode-LICENSE.txt">MIT</a>) and
<a href="https://github.com/cozmo/jsQR">jsQR</a> (<a href="vendor/jsQR-LICENSE.txt">Apache 2.0</a>).</p></section>
</main>
</html>
"""
    (DIST / "credits.html").write_text(document, encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("photos", "credits"))
    parser.add_argument("ids", nargs="*", help="Optional landmark IDs for photo downloads")
    args = parser.parse_args()
    places = json.loads((DIST / "data" / "places.json").read_text(encoding="utf-8"))
    fleet = json.loads((DIST / "data" / "fleet-photos.json").read_text(encoding="utf-8"))
    spheres = json.loads((DIST / "data" / "panoramas.json").read_text(encoding="utf-8"))
    names = {place["id"]: place["name"] for place in places}
    for sphere in spheres:
        record = {
            "id": "pano-" + sphere["placeId"],
            "name": names[sphere["placeId"]],
            "sphereWidth": sphere["width"],
            "image": sphere["image"],
            "photo": {"title": sphere["title"], "author": sphere["credit"],
                      "license": sphere["license"], "licenseUrl": sphere["licenseUrl"],
                      "url": sphere["source"]},
        }
        if sphere.get("coordinateSourceUrl"):
            record["coordinateSourceUrl"] = sphere["coordinateSourceUrl"]
        places.append(record)
    places += fleet
    if args.command == "credits":
        build_credits(places)
        return
    requested = set(args.ids)
    missing = requested.difference(place["id"] for place in places)
    if missing:
        parser.error("Unknown landmark IDs: " + ", ".join(sorted(missing)))
    selected = [place for place in places if not requested or place["id"] in requested]
    with ThreadPoolExecutor(max_workers=2) as executor:
        list(executor.map(restore_photo, selected))


if __name__ == "__main__":
    main()

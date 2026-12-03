"""Build five-footprint-wide, georeferenced distant scenery from the source COGs.

Run from tools with the same dependencies as build_terrain.py plus scipy:
    python build_horizons.py
Use --ids ha-long-bay,grand-canyon to regenerate selected destinations.
"""

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from io import BytesIO
import json
import os
from pathlib import Path
import time

import certifi
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter
import rasterio
import requests

from build_terrain import DIST, geographic_crop, height_grid, reflectance_to_rgb, sentinel_visual

GRID = 121
PIXELS = 384
SPAN = 5
TERRAIN = DIST / "assets" / "terrain"
NASA_WMS = "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi"


def backdrop_bounds(bounds):
    west, south, east, north = bounds
    pad_x = (east - west) * (SPAN - 1) / 2
    pad_y = (north - south) * (SPAN - 1) / 2
    return [west - pad_x, south - pad_y, east + pad_x, north + pad_y]


def blue_marble(box):
    params = dict(service="WMS", request="GetMap", version="1.1.1",
                  layers="BlueMarble_NextGeneration", styles="", srs="EPSG:4326",
                  bbox=",".join(str(c) for c in box), width=PIXELS, height=PIXELS,
                  format="image/jpeg")
    for attempt in range(3):
        try:
            response = requests.get(NASA_WMS, params=params, timeout=32)
            response.raise_for_status()
            with Image.open(BytesIO(response.content)) as image:
                return np.array(image.convert("RGB")), response.url
        except (requests.RequestException, OSError):
            if attempt == 2:
                raise
            time.sleep(1 + attempt)


def fill_imagery(image, valid, source, source_valid, sea_level):
    """Feather radiometric differences across tile gaps using overlapping measured pixels."""
    if not np.any((~valid) & source_valid):
        return image, valid
    if not valid.any():
        return source.copy(), source_valid.copy()
    inside = distance_transform_edt(valid)
    overlap = (inside >= 5) & source_valid
    target = source.astype(np.float32)
    if overlap.any():
        delta = image.astype(np.float32)-target
        # Nearby overlap estimates compensate for independently exposed composites.
        # Median filtering at this stage would introduce false bands at coastlines.
        smooth = gaussian_filter(overlap.astype(np.float32), 3)
        local = gaussian_filter(delta*overlap[:, :, None], (3, 3, 0))/np.maximum(.01,smooth[:, :, None])
        nearest = distance_transform_edt(~overlap, return_distances=False, return_indices=True)
        correction = gaussian_filter(local[tuple(nearest)], (7, 7, 0))
        ocean = (sea_level & (target[:, :, 2] > target[:, :, 0]*1.05) &
                 (target.max(axis=-1) < 180))
        sea_samples = overlap & ocean
        if np.count_nonzero(sea_samples) > 100:
            # Offshore, do not carry a bright coral reef or beach colour far beyond
            # its measured footprint. Keep large-scale open-water satellite colour.
            offshore = np.clip(distance_transform_edt(~overlap)/16, 0, 1)
            weight = (offshore*gaussian_filter(ocean.astype(np.float32), 2))[:, :, None]
            correction += weight*(np.median(delta[sea_samples], axis=0)-correction)
        target += correction
    original = np.clip((inside-1)/5, 0, 1)
    original[~source_valid] = 1
    rgb = image*original[:, :, None] + np.clip(target,0,255)*(1-original[:, :, None])
    return np.rint(rgb).astype(np.uint8), valid | source_valid


def rgb_surface(box, scene, elevation):
    sea_level = np.asarray(Image.fromarray(elevation).resize((PIXELS, PIXELS),
                                                       Image.Resampling.BILINEAR)) < 1.5
    raw, urls = geographic_crop(box, PIXELS, PIXELS, "color")
    good = np.any(raw > 0, axis=0)
    rgb = np.array(reflectance_to_rgb(raw))
    for source in scene["sources"]:
        if "Sentinel-2 Level-2A true colour" not in source["name"] or good.all():
            continue
        for url in source["tiles"]:
            fill = np.asarray(sentinel_visual(url, box, PIXELS))
            use = np.any(fill > 0, axis=-1)
            if ((~good) & use).any():
                rgb, good = fill_imagery(rgb, good, fill, use, sea_level)
                urls.append(url)
    if not good.all():
        fallback, url = blue_marble(box)
        rgb, _ = fill_imagery(rgb, good, fallback, np.ones_like(good), sea_level)
        urls.append(url)
    return Image.fromarray(rgb), urls



def build(slug, scene, target):
    box = backdrop_bounds(scene["bounds"])
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CURL_CA_BUNDLE=certifi.where(),
                      GDAL_HTTP_TIMEOUT="30", GDAL_HTTP_CONNECTTIMEOUT="12", GDAL_CACHEMAX=128*1024*1024):
        elevation, dem_urls = height_grid(box, GRID)
        if not dem_urls:
            raise ValueError(f"{slug}: no elevation sources")
        h = elevation[0]
        if not np.isfinite(h).all() or float(h.min()) < -1000 or float(h.max()) > 8900:
            raise ValueError(f"{slug}: DEM contains unmasked no-data values")
        rgb, imagery_urls = rgb_surface(box, scene, h)
    height_data = np.rint(h).astype("<i2")
    rgb.save(target / (slug+".webp"), format="WEBP", quality=83, method=6)
    height_data.tofile(target / (slug+".i16"))
    return dict(elevation=dem_urls, imagery=imagery_urls, bounds=box,
                min=int(height_data.min()), max=int(height_data.max()))


def main():
    parser = argparse.ArgumentParser(__doc__)
    parser.add_argument("--catalog", type=Path, default=TERRAIN / "scenes.json")
    parser.add_argument("--output", type=Path, default=DIST / "assets" / "horizons")
    parser.add_argument("--workers", type=int, default=6)
    parser.add_argument("--ids", help="Comma-separated destinations")
    args = parser.parse_args()
    scenes = json.loads(args.catalog.read_text(encoding="utf-8"))
    sites = list(scenes) if not args.ids else args.ids.split(",")
    args.output.mkdir(parents=True, exist_ok=True)
    report_file = args.output / "sources.json"
    report = json.loads(report_file.read_text(encoding="utf-8")) if report_file.exists() else {}
    errors = []
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        jobs = {pool.submit(build, site, scenes[site], args.output):site for site in sites}
        for future in as_completed(jobs):
            site = jobs[future]
            try:
                data = future.result()
            except Exception as err:
                errors.append(site)
                print("FAILED", site, str(err)[:360], flush=True)
                continue
            report[site] = data
            print(site, data["min"], data["max"], flush=True)
            tmp = args.output / "sources.tmp"
            tmp.write_text(json.dumps(report, ensure_ascii=False, sort_keys=True, indent=2)+"\n", encoding="utf-8")
            os.replace(tmp, report_file)
    if errors:
        raise SystemExit("Unable to build " + ", ".join(errors))


if __name__ == "__main__":
    main()

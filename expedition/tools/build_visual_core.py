"""Sample the visual detail missed by the coarser navigation mesh.

Run beside build_terrain.py with its dependencies and scipy. Signed-byte residuals
are relative to bilinear interpolation of the original signed-metre grid, with
the same geographical bounds and north-west first sample. Distances remain metres.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
import math
from pathlib import Path

import certifi
import numpy as np
import rasterio
from rasterio.enums import Resampling
from scipy.ndimage import binary_propagation

from build_terrain import DIST, height_grid, read_cog


def nominal_count(span, native_spacing, legacy):
    samples = round(abs(span/native_spacing)/16)*16+1
    return max(legacy, min(513, samples))


def low_grid_at(high_nx, high_ny, old):
    rows, cols = old.shape
    x = np.linspace(0, cols-1, high_nx)
    y = np.linspace(0, rows-1, high_ny)[:, None]
    i, j = x.astype(int), y.astype(int)
    fx, fy = x-i, y-j
    i1, j1 = np.minimum(i+1, cols-1), np.minimum(j+1, rows-1)
    return ((1-fy)*(old[j, i]*(1-fx)+old[j, i1]*fx) +
            fy*(old[j1, i]*(1-fx)+old[j1, i1]*fx))


def endpoint_bounds(box, nx, ny):
    west, south, east, north = box
    half_x, half_y = (east-west)/(nx-1)/2, (north-south)/(ny-1)/2
    return [west-half_x, south-half_y, east+half_x, north+half_y]


def water_footprint(box, nx, ny, cover_url, fine):
    # This run is confined to a single Hạ Long ESA WorldCover COG. Pixels on
    # inland lakes are excluded by requiring a connected route to boundary sea.
    water = read_cog(cover_url, endpoint_bounds(box, nx, ny), nx, ny, [1], Resampling.nearest)[0] == 80
    seed = np.zeros_like(water)
    seed[0, :] = water[0, :] & (fine[0, :] < 2)
    seed[-1, :] = water[-1, :] & (fine[-1, :] < 2)
    seed[:, 0] |= water[:, 0] & (fine[:, 0] < 2)
    seed[:, -1] |= water[:, -1] & (fine[:, -1] < 2)
    return binary_propagation(seed, mask=water)


def build(slug, scene, dist, out):
    tx, ty = scene['grid']
    old = np.fromfile(dist / scene['heightmap'], '<i2').reshape(ty, tx).astype(float)
    west, south, east, north = scene['bounds']
    dem = next(s for s in scene['sources'] if s['name'] == 'Copernicus Digital Elevation Model')
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CURL_CA_BUNDLE=certifi.where(),
                      GDAL_HTTP_TIMEOUT='30', GDAL_HTTP_CONNECTTIMEOUT='12'):
        # Copernicus alters angular spacing at high latitudes; use the real COG transform.
        with rasterio.open(dem['tiles'][0]) as src:
            nx = nominal_count(east-west, src.transform.a, tx)
            ny = nominal_count(north-south, src.transform.e, ty)
            spacing = [abs(src.transform.a)*3600, abs(src.transform.e)*3600]
        if slug == 'ha-long-bay':
            nx = ny = 513
        if [nx, ny] == [tx, ty]:
            print(slug, 'already at native DEM spacing', flush=True)
            return None
        fine3, urls = height_grid(scene['bounds'], nx) if nx==ny else sample_grid(scene['bounds'], nx, ny)
        fine = fine3[0]
        if not urls or not np.isfinite(fine).all() or fine.min() < -1000 or fine.max() > 8900:
            raise ValueError(f'{slug}: unexpected elevation bounds')
        shore = {}
        if slug == 'ha-long-bay':
            cover = next(s for s in scene['sources'] if 'land cover' in s['name'])
            sea = water_footprint(scene['bounds'], nx, ny, cover['tiles'][0], fine)
            shore = dict(waterSource=cover['tiles'][0], connectedWaterCells=int(sea.sum()),
                         correctedMixedCoastCells=int(np.count_nonzero(sea & (np.abs(fine)>1))))
            fine[sea] = 0
    residual = fine-low_grid_at(nx, ny, old)
    maximum = np.max(np.abs(residual))
    scale = 2.0**max(-2, math.ceil(math.log2(max(maximum, .1)/127)))
    encoded = np.rint(residual/scale).astype('i1')
    assert np.max(np.abs(encoded.astype(float)*scale-residual)) <= scale*.5001
    encoded.tofile(out/(slug+'.i8'))
    print(slug, [nx, ny], scale, [round(float(x),2) for x in np.percentile(abs(residual), [50, 95, 99.9, 100])], flush=True)
    return dict(grid=[nx, ny], scale=scale, sourceArcSeconds=spacing,
                meanAbsoluteMetres=round(float(np.mean(np.abs(residual))),2),
                p95AbsoluteMetres=round(float(np.percentile(np.abs(residual), 95)),2),
                maxAbsoluteMetres=round(float(maximum),2), sources=urls, **shore)


def sample_grid(box, nx, ny):
    from build_terrain import geographic_crop
    return geographic_crop(endpoint_bounds(box, nx, ny), nx, ny, 'height')


def main():
    parser = argparse.ArgumentParser(__doc__)
    parser.add_argument('--dist', type=Path, default=DIST)
    parser.add_argument('--output', type=Path, default=DIST/'assets'/'visual-core')
    parser.add_argument('--workers', type=int, default=6)
    parser.add_argument('--ids')
    args = parser.parse_args()
    scenes = json.loads((args.dist/'assets/terrain/scenes.json').read_text(encoding='utf-8'))
    which = args.ids.split(',') if args.ids else list(scenes)
    out = args.output
    out.mkdir(exist_ok=True,parents=True)
    path = out/'index.json'
    manifest = json.loads(path.read_text()) if path.exists() else {}
    failed = []
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        jobs = {pool.submit(build, k, scenes[k], args.dist, out):k for k in which}
        for fut in as_completed(jobs):
            slug=jobs[fut]
            try:
                data=fut.result()
            except Exception as err:
                failed.append(slug)
                print('FAILED', slug, str(err)[:300], flush=True)
                continue
            if data:
                manifest[slug]=data
            else:
                manifest.pop(slug,None)
            path.write_text(json.dumps(manifest, ensure_ascii=False, sort_keys=True, indent=2)+'\n',encoding='utf-8')
    if failed:
        raise SystemExit('Failed: '+', '.join(failed))


if __name__=='__main__':
    main()

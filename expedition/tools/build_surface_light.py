"""Bake terrain visibility and coastal water colour from the existing georeferenced sources.
Run with Python, NumPy, SciPy and Pillow. Input elevations are metres, north at row zero.
"""
from pathlib import Path
import json
import numpy as np
from PIL import Image
from scipy import ndimage

DIST = Path(__file__).resolve().parents[1] / "dist"
OUT = DIST / "assets" / "surface"
OUT.mkdir(parents=True, exist_ok=True)


def obstruction(height, spacing, dx, dz):
    """Largest uphill gradient along a ray. Reuse the border where a ray leaves the survey."""
    rows, cols = height.shape
    y, x = np.ogrid[:rows, :cols]
    highest = np.zeros_like(height)
    for cells in (1, 2, 3, 5, 8, 12, 18, 27, 40, 60):
        ox, oz = round(dx*cells), round(dz*cells)
        distance = np.hypot(ox*spacing[0], oz*spacing[1])
        if not distance:
            continue
        sample = height[np.clip(y+oz, 0, rows-1), np.clip(x+ox, 0, cols-1)]
        highest = np.maximum(highest, (sample-height)/distance)
    return highest


def sunlight(height, spacing, direction):
    x,y,z = direction
    reach = np.hypot(x,z)
    slope = obstruction(height, spacing, x/reach, z/reach)
    # Encode the local skyline angle. The shader compares it with the sun in its chosen panorama.
    return np.arctan(slope)/(np.pi/2)


def illumination(scene, name):
    cols, rows = scene["grid"]
    h = np.fromfile(DIST/scene["heightmap"], dtype="<i2").reshape(rows,cols).astype(np.float32)
    spacing = np.array(scene["size"])/[cols-1,rows-1]
    sky = np.zeros_like(h)
    for angle in np.arange(12)*(np.pi/6):
        slope = obstruction(h, spacing, np.cos(angle), np.sin(angle))
        sky += 1/(1+slope*slope)
    day = sunlight(h, spacing, [-.784,.75,-.620])
    evening = sunlight(h, spacing, [-.789,.168,.591])
    rgb = np.stack([sky/12,day,evening],axis=-1)
    Image.fromarray(np.rint(rgb*255).astype("uint8")).save(OUT/(name+".png"),optimize=True)


def coast(scene, name):
    resolution = (256,256)
    cover = np.asarray(Image.open(DIST/scene["landcover"]).resize(resolution, Image.Resampling.NEAREST))
    water = cover == 80
    if not water.any() or water.all():
        raise ValueError("Water and land required in "+name)
    photo = np.asarray(Image.open(DIST/scene["texture"]).convert("RGB").resize(resolution,Image.Resampling.LANCZOS),dtype=float)/255
    # Ignore surrounding forests and beaches when estimating the water-leaving colour.
    weights = ndimage.gaussian_filter(water.astype(float),2.0)
    channels = [ndimage.gaussian_filter(photo[:,:,i]*water,2.0)/np.maximum(.00001,weights) for i in range(3)]
    rgb = np.stack(channels,axis=-1)
    nearest = ndimage.distance_transform_edt(~water,return_distances=False,return_indices=True)
    rgb = rgb[tuple(nearest)]
    pixelSize=np.array(scene["size"])[::-1]/resolution[0]
    distance=ndimage.distance_transform_edt(water,sampling=pixelSize)
    # Keep non-zero alpha even on land, so browser PNG decoders retain the coastline colour.
    alpha=.25+.75*np.clip(distance/180,0,1)
    rgba=np.dstack([rgb,alpha])
    Image.fromarray(np.rint(np.clip(rgba,0,1)*255).astype("uint8")).save(OUT/(name+"-coast.png"),optimize=True)


if __name__=="__main__":
    for name,scene in json.loads((DIST/"assets/terrain/scenes.json").read_text(encoding="utf8")).items():
        illumination(scene,name)
        if scene["vehicle"]=="boat":
            coast(scene,name)

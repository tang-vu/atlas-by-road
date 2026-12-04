import * as T from "three";

// Render the higher-resolution survey over its original base. Preserve boundaries
// that the horizon strip, road grading and explicitly modelled foundations share.
export function refineTerrain(scene, coarse, ground, delta, foundations) {
  if (!delta) return null;
  const [nx, nz] = scene.grid,
    [w, d] = scene.size,
    [rx, rz] = scene.visualCore.grid,
    step = scene.visualCore.scale;
  if (delta.length !== rx * rz)
    throw Error("Unexpected terrain residual dimensions");
  const cellWidth = nx - 1,
    cellHeight = nz - 1,
    keep = new Uint8Array(cellWidth * cellHeight);
  const index = coarse.index.array;
  for (let i = 0; i < index.length; i += 6) {
    const first = index[i];
    keep[Math.floor(first / nx) * cellWidth + (first % nx)] = 1;
  }
  const canMove = new Uint8Array(nx * nz);
  canMove.fill(1);
  for (let z = 0; z < nz; z++)
    for (let x = 0; x < nx; x++) {
      if (x === 0 || z === 0 || x === nx - 1 || z === nz - 1)
        canMove[z * nx + x] = 0;
      if (x >= cellWidth || z >= cellHeight || keep[z * cellWidth + x])
        continue;
      for (let j = Math.max(0, z - 1); j <= Math.min(nz - 1, z + 2); j++)
        for (let i = Math.max(0, x - 1); i <= Math.min(nx - 1, x + 2); i++)
          canMove[j * nx + i] = 0;
    }
  if (foundations) {
    for (const building of foundations.parts ?? []) {
      const ring = building.ring ?? building.points;
      if (!ring?.length) continue;
      const [west, south, east, north] = scene.bounds;
      const xs = ring.map((p) => ((p[0] - west) / (east - west)) * cellWidth),
        zs = ring.map((p) => ((north - p[1]) / (north - south)) * cellHeight);
      for (
        let j = Math.max(0, Math.floor(Math.min(...zs)) - 2);
        j <= Math.min(nz - 1, Math.ceil(Math.max(...zs)) + 2);
        j++
      )
        for (
          let i = Math.max(0, Math.floor(Math.min(...xs)) - 2);
          i <= Math.min(nx - 1, Math.ceil(Math.max(...xs)) + 2);
          i++
        )
          canMove[j * nx + i] = 0;
    }
  }
  function sample(a, cols, rows, u, v) {
    const fx = Math.min(cols - 1, Math.max(0, u * (cols - 1))),
      fz = Math.min(rows - 1, Math.max(0, v * (rows - 1)));
    const x = Math.min(cols - 2, Math.floor(fx)),
      z = Math.min(rows - 2, Math.floor(fz)),
      dx = fx - x,
      dz = fz - z,
      k = z * cols + x;
    return (
      (a[k] * (1 - dx) + a[k + 1] * dx) * (1 - dz) +
      (a[k + cols] * (1 - dx) + a[k + cols + 1] * dx) * dz
    );
  }
  function residual(u, v) {
    return sample(delta, rx, rz, u, v) * step * sample(canMove, nx, nz, u, v);
  }
  function surveyHeight(x, z) {
    return ground(x, z) + residual(x / w + 0.5, z / d + 0.5);
  }
  const doubling = 2,
    fx = cellWidth * doubling + 1,
    fz = cellHeight * doubling + 1;
  const corrections = new Float32Array(fx * fz),
    fineCells = new Uint8Array(cellWidth * cellHeight);
  for (let j = 0; j < fz; j++)
    for (let i = 0; i < fx; i++)
      corrections[j * fx + i] = residual(i / (fx - 1), j / (fz - 1));
  const pos = [],
    uv = [],
    tris = [],
    cache = new Int32Array(fx * fz);
  cache.fill(-1);
  function vertex(x, z) {
    const k = z * fx + x;
    if (cache[k] !== -1) return cache[k];
    const u = x / (fx - 1),
      v = z / (fz - 1),
      wx = (u - 0.5) * w,
      wz = (v - 0.5) * d;
    cache[k] = pos.length / 3;
    pos.push(wx, ground(wx, wz) + corrections[k], wz);
    uv.push(u, 1 - v);
    return cache[k];
  }
  const faceStart = new Uint32Array(cellWidth * cellHeight + 1);
  for (let j = 0; j < cellHeight; j++)
    for (let i = 0; i < cellWidth; i++) {
      const k = j * cellWidth + i;
      if (!keep[k]) continue;
      const p = j * 2 * fx + i * 2;
      const mid = corrections[p + fx + 1],
        mean =
          (corrections[p] +
            corrections[p + 2] +
            corrections[p + fx * 2] +
            corrections[p + fx * 2 + 2]) *
          0.25;
      const dx = Math.abs(
        corrections[p + 1] - (corrections[p] + corrections[p + 2]) * 0.5,
      );
      const dz = Math.abs(
        corrections[p + fx] - (corrections[p] + corrections[p + fx * 2]) * 0.5,
      );
      fineCells[k] =
        Math.max(dx, dz, Math.abs(mid - mean)) >
        (scene.vehicle === "boat" ? 0.65 : 1.1)
          ? 1
          : 0;
    }
  for (let j = 0; j < cellHeight; j++)
    for (let i = 0; i < cellWidth; i++) {
      const k = j * cellWidth + i;
      faceStart[k] = tris.length;
      if (!keep[k]) continue;
      const x = 2 * i,
        z = 2 * j,
        a = vertex(x, z),
        b = vertex(x, z + 2),
        c = vertex(x + 2, z + 2),
        e = vertex(x + 2, z);
      const refined = fineCells[k];
      const n = refined || (j > 0 && fineCells[k - cellWidth]),
        s = refined || (j + 1 < cellHeight && fineCells[k + cellWidth]);
      const west = refined || (i > 0 && fineCells[k - 1]),
        east = refined || (i + 1 < cellWidth && fineCells[k + 1]);
      if (!(n || s || west || east)) {
        tris.push(a, b, e, b, c, e);
        continue;
      }
      const ring = [a];
      if (west) ring.push(vertex(x, z + 1));
      ring.push(b);
      if (s) ring.push(vertex(x + 1, z + 2));
      ring.push(c);
      if (east) ring.push(vertex(x + 2, z + 1));
      ring.push(e);
      if (n) ring.push(vertex(x + 1, z));
      const center = vertex(x + 1, z + 1);
      for (let m = 0; m < ring.length; m++)
        tris.push(center, ring[m], ring[(m + 1) % ring.length]);
    }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(tris);
  geometry.computeVertexNormals();
  faceStart[faceStart.length-1] = tris.length;
  const coords = geometry.attributes.position, faces = geometry.index.array;
  function meshHeight(x,z) {
    const i = T.MathUtils.clamp(Math.floor((x/w+.5)*cellWidth),0,cellWidth-1);
    const j = T.MathUtils.clamp(Math.floor((z/d+.5)*cellHeight),0,cellHeight-1);
    const cell = j*cellWidth+i;
    for(let f=faceStart[cell]; f<faceStart[cell+1]; f+=3) {
      const a=faces[f], b=faces[f+1], c=faces[f+2];
      const px=x-coords.getX(a), pz=z-coords.getZ(a);
      const bx=coords.getX(b)-coords.getX(a), bz=coords.getZ(b)-coords.getZ(a);
      const cx=coords.getX(c)-coords.getX(a), cz=coords.getZ(c)-coords.getZ(a);
      const det=bx*cz-bz*cx, u=(px*cz-pz*cx)/det, v=(bx*pz-bz*px)/det;
      if(u>=-.00001 && v>=-.00001 && u+v<=1.00001)
        return coords.getY(a)*(1-u-v)+coords.getY(b)*u+coords.getY(c)*v;
    }
    return surveyHeight(x,z);
  }
  return { geometry, height: surveyHeight, meshHeight };
}

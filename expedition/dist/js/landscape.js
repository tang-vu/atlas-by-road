import * as T from "three";
import { Water } from "../vendor/Water.js";
import { rippleNormals } from "./water-surface.js";
import { addVegetation } from "./scenic-detail.js";
import { installMonuments } from "./monuments.js";
import {roadDeck} from "./road-deck.js";

import {loadSurface,landscapeMaterial,roadMaterial} from "./terrain-surface.js";
import {surroundingTerrain} from "./terrain-horizon.js";
import {refineTerrain} from "./terrain-refinement.js";
import {daylight} from "./daylight.js";
import {setCoastalWater} from "./coastal-water.js";
import {addFootprints} from "./mapped-buildings.js";

const clamp = T.MathUtils.clamp;
function surfaceRevision(raster, buildings) {
  let hash = 2166136261;
  for (const byte of new Uint8Array(raster)) hash = Math.imul(hash ^ byte,16777619);
  const features = JSON.stringify(buildings || []);
  for (let i=0; i<features.length; i++) hash = Math.imul(hash ^ features.charCodeAt(i),16777619);
  return (hash >>> 0).toString(36);
}
export async function landscape(s, renderer, light = "day", signal) {
  const loader = new T.TextureLoader();
  let golden = light === "golden";
  const id=s.heightmap.split("/").pop().replace(/\.i16$/,"");
  const skyTexture = golden
    ? loader.loadAsync("assets/golden-sky.webp").catch(() => {
        golden = false;
        return loader.loadAsync("assets/sky.webp");
      })
    : loader.loadAsync("assets/"+daylight(id,false).sky);
  const [raw, texture, sky, buildings, surface, context, detailRaster] = await Promise.all([
    fetch(s.heightmap,{signal}).then((r) => {
      if (!r.ok) throw Error("Không tải được địa hình.");
      return r.arrayBuffer();
    }),
    loader.loadAsync(s.texture),
    skyTexture,
    s.buildings &&
      fetch(s.buildings,{signal}).then((response) => {
        if (!response.ok) throw Error("Không tải được dữ liệu công trình.");
        return response.json();
      }),
    loadSurface(loader,s),
    s.footprints && fetch(s.footprints,{signal}).then(r=>r.ok?r.json():null).catch(()=>null),
    s.visualCore && fetch("assets/visual-core/"+id+".i8",{signal}).then(r=>r.ok?r.arrayBuffer():null).catch(()=>null),
  ]);
  const heights = new Int16Array(raw),
    [cols, rows] = s.grid,
    [width, depth] = s.size;
  if (heights.length !== cols * rows)
    throw Error("Dữ liệu độ cao không đầy đủ.");
  const group = new T.Group(),
    anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  sky.colorSpace = T.SRGBColorSpace;
  sky.mapping = T.EquirectangularReflectionMapping;
  function ground(x, z) {
    const u = clamp((x / width + 0.5) * (cols - 1), 0, cols - 1),
      v = clamp((z / depth + 0.5) * (rows - 1), 0, rows - 1),
      i = Math.min(cols - 2, Math.floor(u)),
      j = Math.min(rows - 2, Math.floor(v)),
      fx = u - i,
      fz = v - j;
    return T.MathUtils.lerp(
      T.MathUtils.lerp(heights[j * cols + i], heights[j * cols + i + 1], fx),
      T.MathUtils.lerp(
        heights[(j + 1) * cols + i],
        heights[(j + 1) * cols + i + 1],
        fx,
      ),
      fz,
    );
  }
  const revision = surfaceRevision(raw,buildings);
  const structureTop = installMonuments(group, s, buildings, heights, ground);
  const geom = new T.PlaneGeometry(width, depth, cols - 1, rows - 1);
  geom.rotateX(-Math.PI / 2);
  for (let i = 0; i < heights.length; i++)
    geom.attributes.position.setY(i, heights[i]);
  geom.computeVertexNormals();
  const mat = new T.MeshStandardMaterial({
    map: texture,
    roughness: 1,
    metalness: 0,
  });
  const illumination=daylight(id,golden);
  landscapeMaterial(mat,surface,illumination,golden);
  const coreMesh=new T.Mesh(geom,mat);group.add(coreMesh);
  const horizon=surroundingTerrain(loader,s,texture,geom,id,signal).then(mesh=>group.add(mesh)).catch(error=>{
    if(signal?.aborted)throw error;
    // A missing outer tile should not prevent exploring the core survey.
    console.warn("Surrounding terrain unavailable",id,error.message);
  });
  const [west, south, east, north] = s.bounds;
  const project = ([lon, lat]) =>
    new T.Vector3(
      ((lon - west) / (east - west) - 0.5) * width,
      0,
      ((north - lat) / (north - south) - 0.5) * depth,
    );
  const route = s.route.map(project);
  let water;
  if (s.vehicle === "boat") {
    const normal = rippleNormals();
    water = new Water(new T.PlaneGeometry(width * 5, depth * 5), {
      textureWidth: 768,
      textureHeight: 512,
      waterNormals: normal,
      sunDirection: new T.Vector3(-0.5, 0.65, -0.4).normalize(),
      sunColor: 0xffeac3,
      waterColor: 0x376959,
      distortionScale: 1.05,
      alpha: 1,
      fog: true,
    });
    setCoastalWater(water,surface.coast,s,illumination);
    water.rotation.x = -Math.PI / 2;
    water.position.y = 1.15;
    water.material.uniforms.size.value = 1;
    group.add(water);
  }
  const road =
    s.vehicle === "car"
      ? buildRoad(
          group,
          route,
          ground,
          geom,
          s,
          (s.roadApproach || []).map(project),surface,illumination,golden,
        )
      : null;
  const fine=refineTerrain(s,geom,ground,detailRaster&&new Int8Array(detailRaster),buildings);
  const visibleGround=fine?.height??ground;
  if(fine)coreMesh.geometry=fine.geometry;
  addFootprints(group,context?.features,s,visibleGround,texture.image);
  await Promise.all([
    horizon,
    addVegetation(group, s, texture, loader, route, geom, surface, illumination, golden, fine?.height),
  ]);
  if(fine)geom.dispose();
  const haze=illumination.haze;
  return {
    group,
    revision,
    ground:s.vehicle==="plane"?visibleGround:ground,
    structureTop,
    surface,
    illumination,
    route,
    road,
    sky,
    golden,
    water,
    haze,
    normal: water?.material.uniforms.normalSampler?.value,
  };
}
// Refine only the DEM cells touched by a road. A narrow bench supports the asphalt,
// with a smooth cut or embankment that rejoins the measured hillside on both sides.
function gradeRoadbed(group, terrain, spec, points, ground) {
  const [cols, rows] = spec.grid,
    [width, depth] = spec.size,
    dx = width / (cols - 1),
    dz = depth / (rows - 1);
  const cells = new Map(),
    radius = 14;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      loX = clamp(
        Math.floor((Math.min(a.x, b.x) - radius + width / 2) / dx),
        0,
        cols - 2,
      ),
      hiX = clamp(
        Math.floor((Math.max(a.x, b.x) + radius + width / 2) / dx),
        0,
        cols - 2,
      );
    const loZ = clamp(
        Math.floor((Math.min(a.z, b.z) - radius + depth / 2) / dz),
        0,
        rows - 2,
      ),
      hiZ = clamp(
        Math.floor((Math.max(a.z, b.z) + radius + depth / 2) / dz),
        0,
        rows - 2,
      );
    for (let j = loZ; j <= hiZ; j++)
      for (let x = loX; x <= hiX; x++) {
        const id = j * (cols - 1) + x;
        if (!cells.has(id)) cells.set(id, []);
        cells.get(id).push(i);
      }
  }
  const base = terrain.index.array,
    keep = [];
  for (let cell = 0; cell < base.length / 6; cell++)
    if (!cells.has(cell))
      for (let k = 0; k < 6; k++) keep.push(base[cell * 6 + k]);
  terrain.setIndex(keep);
  const vertices = [],
    uv = [],
    index = [],
    sx = clamp(Math.ceil(dx / 2.4), 4, 19),
    sz = clamp(Math.ceil(dz / 2.4), 4, 19);
  for (const [id, candidates] of cells) {
    const col = id % (cols - 1),
      row = Math.floor(id / (cols - 1)),
      begin = vertices.length / 3;
    for (let j = 0; j <= sz; j++)
      for (let i = 0; i <= sx; i++) {
        const u = (col + i / sx) / (cols - 1),
          v = (row + j / sz) / (rows - 1),
          x = (u - 0.5) * width,
          z = (v - 0.5) * depth,
          h = ground(x, z);
        let distance = radius,
          bed = h;
        for (const k of candidates) {
          const a = points[k - 1],
            b = points[k],
            vx = b.x - a.x,
            vz = b.z - a.z,
            f = clamp(
              ((x - a.x) * vx + (z - a.z) * vz) / (vx * vx + vz * vz || 1),
              0,
              1,
            ),
            px = a.x + f * vx,
            pz = a.z + f * vz,
            d = Math.hypot(x - px, z - pz);
          if (d < distance) {
            distance = d;
            bed = ground(px, pz) + 0.32;
          }
        }
        const blend = T.MathUtils.smoothstep(distance, 5.2, radius);
        vertices.push(x, T.MathUtils.lerp(bed, h, blend), z);
        uv.push(u, 1 - v);
        if (i < sx && j < sz) {
          const n = begin + j * (sx + 1) + i;
          index.push(n, n + sx + 1, n + 1, n + 1, n + sx + 1, n + sx + 2);
        }
      }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  const material = group.children.find((o) => o.geometry === terrain).material;
  group.add(new T.Mesh(g, material));
}
function buildRoad(group, route, ground, terrain, spec, approach, surface, illumination, golden) {
  const edge = 4.25,
    pts = [];
  route = [...approach, ...route];
  let startIndex = 0;
  for (let i = 1; i < route.length; i++) {
    if (i === approach.length + 1) startIndex = pts.length;
    const from = route[i - 1],
      to = route[i],
      len = from.distanceTo(to),
      n = Math.max(1, Math.ceil(len / 4));
    for (let k = 0; k < n; k++) pts.push(from.clone().lerp(to, k / n));
  }
  pts.push(route.at(-1).clone());
  gradeRoadbed(group, terrain, spec, pts, ground);
  const deck=roadDeck(pts,ground,edge),posts=deck.posts;
  const loader = new T.TextureLoader(),
    asphalt = loader.load("assets/materials/asphalt.jpg"),
    normal = loader.load("assets/materials/asphalt-normal.jpg");
  asphalt.colorSpace = T.SRGBColorSpace;
  for (const t of [asphalt, normal]) {
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = 8;
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute(deck.positions,3));
  geometry.setAttribute("uv",new T.Float32BufferAttribute(deck.uv,2));
  geometry.setAttribute("lanePosition",new T.Float32BufferAttribute(deck.lane,2));
  const colors={shoulder:0x88816a,asphalt:0xa3a4a2,edgeLine:0xd6d2bc,centreLine:0xe8e1be};
  const indices=[],materials=[];
  for(const [name,faces] of Object.entries(deck.faces)){
    const material=new T.MeshStandardMaterial({color:colors[name],side:T.DoubleSide,roughness:1});
    if(name==="asphalt"){
      material.map=asphalt;material.normalMap=normal;material.normalScale.set(.4,.4);
    }
    roadMaterial(material,name,asphalt,surface,spec,illumination,golden);
    geometry.addGroup(indices.length,faces.length,materials.length);
    for(const index of faces)indices.push(index);
    materials.push(material);
  }
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  group.add(new T.Mesh(geometry,materials));
  function markers(h, width, yOffset, color) {
    const mesh = new T.InstancedMesh(
      new T.BoxGeometry(width, h, width),
      new T.MeshStandardMaterial({ color }),
      posts.length,
    );
    posts.forEach(([x, y, z], i) =>
      mesh.setMatrixAt(i, new T.Matrix4().makeTranslation(x, y + yOffset, z)),
    );
    group.add(mesh);
  }
  if(surface.id==="sella-pass"){
    markers(0.78, 0.13, 0.38, 0xedecdc);
    markers(0.21, 0.143, 0.55, 0x242925);
  }
  return pts.slice(startIndex);
}

import * as T from "three";

const segments = 120,
  innerStart = 47,
  innerEnd = 73,
  extent = 5;

// Join the measured fine edge to the coarser ring with a triangle strip. The two
// polylines can have different numbers of vertices and still share a watertight seam.
function stitch(inner, outer, indices) {
  let i = 0,
    j = 0;
  while (i < inner.length - 1 || j < outer.length - 1) {
    if (
      j === outer.length - 1 ||
      (i < inner.length - 1 &&
        (i + 1) / (inner.length - 1) <= (j + 1) / (outer.length - 1))
    ) {
      indices.push(inner[i], outer[j], inner[i + 1]);
      i++;
    } else {
      indices.push(inner[i], outer[j], outer[j + 1]);
      j++;
    }
  }
}

export async function surroundingTerrain(
  loader,
  scene,
  core,
  terrainGeometry,
  id,
  signal,
) {
  const stem = "assets/horizons/" + id;
  const [raster, distant] = await Promise.all([
    fetch(stem + ".i16", { signal }).then((r) => {
      if (!r.ok) throw Error(stem);
      return r.arrayBuffer();
    }),
    loader.loadAsync(stem + ".webp"),
  ]);
  const data = new Int16Array(raster),
    stride = segments + 1;
  if (data.length !== stride * stride) {
    distant.dispose();
    throw Error("Invalid outer elevation grid");
  }
  distant.colorSpace = T.SRGBColorSpace;
  distant.anisotropy = 4;
  const pos = [],
    uv = [],
    weights = [],
    indices = [];
  const [width, depth] = scene.size,
    [cols, rows] = scene.grid;
  function vertex(x, y, z, w) {
    pos.push(x, y, z);
    uv.push(0.5 + x / (width * extent), 0.5 - z / (depth * extent));
    weights.push(w);
    return weights.length - 1;
  }
  for (let row = 0; row < stride; row++)
    for (let col = 0; col < stride; col++) {
      const a = row * stride + col;
      vertex(
        (col / segments - 0.5) * width * extent,
        data[a],
        (row / segments - 0.5) * depth * extent,
        0,
      );
      if (
        row === segments ||
        col === segments ||
        (col >= innerStart &&
          col < innerEnd &&
          row >= innerStart &&
          row < innerEnd)
      )
        continue;
      indices.push(a, a + stride, a + 1, a + 1, a + stride, a + stride + 1);
    }
  const src = terrainGeometry.attributes.position;
  // Clockwise viewed from above in map coordinates: west to east along the north edge.
  for (let side = 0; side < 4; side++) {
    const edges = [],
      outer = [],
      count = side % 2 ? rows : cols;
    for (let i = 0; i < count; i++) {
      const idx = [
        i,
        i * cols + cols - 1,
        (rows - 1) * cols + cols - 1 - i,
        (rows - 1 - i) * cols,
      ][side];
      edges.push(vertex(src.getX(idx), src.getY(idx), src.getZ(idx), 1));
    }
    for (let i = 0; i <= innerEnd - innerStart; i++) {
      const c = innerStart + i,
        r = innerEnd - i;
      outer.push(
        [
          innerStart * stride + c,
          c * stride + innerEnd,
          innerEnd * stride + r,
          r * stride + innerStart,
        ][side],
      );
    }
    // stitch() winds the north-to-east corner strip towards the ground. Reverse it once.
    const bridge = [];
    stitch(edges, outer, bridge);
    for (let k = 0; k < bridge.length; k += 3)
      indices.push(bridge[k], bridge[k + 2], bridge[k + 1]);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setAttribute("coreBlend", new T.Float32BufferAttribute(weights, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat = new T.MeshStandardMaterial({ map: distant, roughness: 1, transparent:true });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.corePhoto = { value: core };
    shader.vertexShader =
      "attribute float coreBlend; varying float edgeBlend;\n" +
      shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nedgeBlend=coreBlend;",
    );
    shader.fragmentShader =
      "uniform sampler2D corePhoto; varying float edgeBlend;\n" +
      shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `
      #include <map_fragment>
      float surveyEdge=2.*max(abs(vMapUv.x-.5),abs(vMapUv.y-.5));
      diffuseColor.a*=1.-smoothstep(.76,1.,surveyEdge);
      if(edgeBlend>.001){vec2 coreUv=clamp((vMapUv-.5)*5.+.5,0.,1.);
        diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(corePhoto,coreUv).rgb,smoothstep(0.,1.,edgeBlend));}
    `,
    );
  };
  const mesh = new T.Mesh(geo, mat);
  mesh.name = "Surveyed surrounding landscape";
  return mesh;
}

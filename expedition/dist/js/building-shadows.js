import * as T from "three";

// Surveyed buildings are static. Bake their depth from the sun once, independently
// of the small moving shadow camera that resolves the vehicle's interior.
export function buildingShadows(renderer, group, buildings, sun, floor) {
  if (!buildings.length) return;
  const casters = new T.Scene();
  const depthOnly = new T.MeshBasicMaterial({ colorWrite: false, side: T.DoubleSide });
  const bounds = new T.Box3();
  for (const item of buildings) {
    item.updateWorldMatrix(true, true);
    item.traverse(mesh => {
      if (!mesh.isMesh || mesh.material.transparent) return;
      const copy = new T.Mesh(mesh.geometry, depthOnly);
      copy.matrixAutoUpdate = false;
      copy.matrix.copy(mesh.matrixWorld);
      casters.add(copy);
      bounds.expandByObject(copy);
    });
  }
  if (bounds.isEmpty()) {
    depthOnly.dispose();
    return;
  }
  const centre = bounds.getCenter(new T.Vector3());
  const radius = bounds.getSize(new T.Vector3()).length() * .5 + 5;
  const direction = new T.Vector3(...sun).normalize();
  const eye = new T.OrthographicCamera();
  eye.position.copy(centre).addScaledVector(direction, radius + 20);
  eye.lookAt(centre);
  eye.updateMatrixWorld();
  const projected = new T.Box3();
  for (const mesh of casters.children) {
    const box = mesh.geometry.boundingBox;
    for (const x of [box.min.x, box.max.x])
      for (const y of [box.min.y, box.max.y])
        for (const z of [box.min.z, box.max.z])
          projected.expandByPoint(new T.Vector3(x,y,z).applyMatrix4(mesh.matrix).applyMatrix4(eye.matrixWorldInverse));
  }
  eye.left = projected.min.x - 3;
  eye.right = projected.max.x + 3;
  eye.bottom = projected.min.y - 3;
  eye.top = projected.max.y + 3;
  eye.near = Math.max(.1, -projected.max.z - 5);
  eye.far = -projected.min.z + (bounds.max.y - Math.min(floor,bounds.min.y)) / direction.y + 10;
  eye.updateProjectionMatrix();
  const size = matchMedia("(pointer:coarse)").matches ? 768 : 1536;
  const target = new T.WebGLRenderTarget(size,size);
  target.depthTexture = new T.DepthTexture(size,size,T.UnsignedIntType);
  const previous = renderer.getRenderTarget();
  try {
    renderer.setRenderTarget(target);
    renderer.render(casters,eye);
  } catch (error) {
    target.dispose();
    throw error;
  } finally {
    renderer.setRenderTarget(previous);
    depthOnly.dispose();
  }
  const matrix = new T.Matrix4().multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse);
  const materials = new Set();
  group.traverse(mesh => {
    for (const mat of [].concat(mesh.material || []))
      if (mat.isMeshStandardMaterial) materials.add(mat);
  });
  for (const mat of materials) {
    const compile = mat.onBeforeCompile.bind(mat);
    const cacheKey = mat.customProgramCacheKey();
    mat.customProgramCacheKey = () => cacheKey + "-survey-shadow";
    mat.onBeforeCompile = (shader, context) => {
      compile(shader, context);
      shader.uniforms.buildingDepth = {value: target.depthTexture};
      shader.uniforms.sunProjection = {value: matrix};
      shader.uniforms.depthBias = {value: .23 / (eye.far - eye.near)};
      shader.vertexShader = "uniform mat4 sunProjection; varying vec3 lightPoint;\n" + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace("#include <project_vertex>", `
        #include <project_vertex>
        vec4 samplePoint = vec4(transformed,1.);
        #ifdef USE_INSTANCING
          samplePoint = instanceMatrix * samplePoint;
        #endif
        lightPoint = (sunProjection * modelMatrix * samplePoint).xyz * .5 + .5;
      `);
      shader.fragmentShader = `
        uniform sampler2D buildingDepth;
        uniform float depthBias;
        varying vec3 lightPoint;
        float buildingSun() {
          if(any(lessThan(lightPoint,vec3(0.))) || any(greaterThan(lightPoint,vec3(1.)))) return 1.;
          vec2 texel = 1./vec2(textureSize(buildingDepth,0));
          float visible = 0.;
          float bias = depthBias + min(.003, fwidth(lightPoint.z));
          for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) {
            visible += step(lightPoint.z-bias, texture2D(buildingDepth,lightPoint.xy+vec2(x,y)*texel).r);
          }
          return visible/9.;
        }
      ` + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace("#include <lights_fragment_end>", `
        #include <lights_fragment_end>
        float buildingVisibility = buildingSun();
        reflectedLight.directDiffuse *= buildingVisibility;
        reflectedLight.directSpecular *= buildingVisibility;
        reflectedLight.indirectDiffuse *= mix(.82,1.,buildingVisibility);
      `);
    };
  }
  return target;
}

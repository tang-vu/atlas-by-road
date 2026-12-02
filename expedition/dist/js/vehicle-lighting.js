import * as T from "three";

// Capture the starting landscape so paint, glazing and metal reflect the ground and
// horizon as well as the sky. Only the selected vehicle receives this reflection map.
export function lightVehicle(renderer, scene, model, env, sun, origin, mode) {
  const vehicle = model.parent;
  const view = new T.CubeCamera(0.2, 30000, new T.WebGLCubeRenderTarget(128));
  view.position.copy(origin);
  view.position.y += mode === "plane" ? 0.3 : 1.4;
  const water = env.water;
  const waterMaterial = water?.material,
    mirror = water?.onBeforeRender;
  const waterColor = water && new T.MeshBasicMaterial({
    color: env.golden ? waterMaterial.uniforms.waterColor.value : 0x36736e,
  });
  let reflection;
  vehicle.visible = false;
  try {
    if (water) {
      water.material = waterColor;
      water.onBeforeRender = () => {};
    }
    view.update(renderer, scene);
    const filter = new T.PMREMGenerator(renderer);
    try {
      reflection = filter.fromCubemap(view.renderTarget.texture);
    } finally {
      filter.dispose();
    }
  } finally {
    view.renderTarget.dispose();
    vehicle.visible = true;
    if (water) {
      water.material = waterMaterial;
      water.onBeforeRender = mirror;
      waterColor.dispose();
    }
  }
  const box = new T.Box3().setFromObject(model),
    size = box.getSize(new T.Vector3());
  const radius = Math.max(3.5, size.length() * 0.62),
    center = box.getCenter(new T.Vector3());
  const direction = sun.position
    .clone()
    .normalize()
    .multiplyScalar(radius * 2.7);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(
    matchMedia("(pointer:coarse)").matches ? 512 : 1024,
  );
  const shadowCamera = sun.shadow.camera;
  Object.assign(shadowCamera, {
    left: -radius,
    right: radius,
    top: radius,
    bottom: -radius,
    near: 0.1,
    far: radius * 5.5,
  });
  shadowCamera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.015;
  sun.shadow.bias = -0.00032;
  scene.add(sun.target);
  model.traverse((obj) => {
    if (!obj.isMesh) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    obj.castShadow = mats.some(
      (m) => (!m.transparent || m.opacity > 0.85) && !(m.transmission > 0.2),
    );
    obj.receiveShadow = true;
    for (const material of mats) {
      if (material.isMeshStandardMaterial && !material.envMap) {
        material.envMap = reflection.texture;
        material.needsUpdate = true;
      }
    }
  });
  if (mode === "car") {
    env.group.traverse((o) => {
      if (o.isMesh && !o.isInstancedMesh) o.receiveShadow = true;
    });
  }
  return {
    follow() {
      sun.target.position.copy(vehicle.position);
      sun.target.position.y += center.y;
      sun.position.copy(sun.target.position).add(direction);
    },
    dispose() {
      sun.shadow.dispose();
      reflection.dispose();
    },
  };
}

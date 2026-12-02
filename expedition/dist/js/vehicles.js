import { GLTFLoader } from "../vendor/GLTFLoader.js";
import { DRACOLoader } from "../vendor/DRACOLoader.js";

const builders = {
  car: () => import("./touring-car.js").then((module) => module.carModel),
  boat: () => import("./motorboat.js").then((module) => module.boatModel),
  plane: () => import("./aircraft.js").then((module) => module.aircraftModel),
};

export async function vehicleModel(mode, signal) {
  const build = await builders[mode]();
  signal?.throwIfAborted();
  const draco = new DRACOLoader().setDecoderPath("vendor/draco/");
  const loader = new GLTFLoader().setDRACOLoader(draco);
  try {
    return await build(async path => {
      const url = new URL(path, document.baseURI);
      const response = await fetch(url, {signal});
      if (!response.ok) throw Error("Chưa tải được mô hình phương tiện.");
      const bytes = await response.arrayBuffer();
      signal?.throwIfAborted();
      return loader.parseAsync(bytes, new URL(".", url).href);
    });
  } finally {
    draco.dispose();
  }
}

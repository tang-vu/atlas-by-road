import { GLTFLoader } from "../vendor/GLTFLoader.js";
import { DRACOLoader } from "../vendor/DRACOLoader.js";

const builders = {
  car: () => import("./touring-car.js").then((module) => module.carModel),
  boat: () => import("./motorboat.js").then((module) => module.boatModel),
  plane: () => import("./aircraft.js").then((module) => module.aircraftModel),
};

export async function vehicleModel(mode) {
  const build = await builders[mode]();
  const draco = new DRACOLoader().setDecoderPath("vendor/draco/");
  const loader = new GLTFLoader().setDRACOLoader(draco);
  try {
    return await build((path) => loader.loadAsync(path));
  } finally {
    draco.dispose();
  }
}

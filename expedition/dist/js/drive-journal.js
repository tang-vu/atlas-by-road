import { routeMeters } from './maps.js';

export const checkpointPrefix = 'atlas.free-drive.v1/';
export const voyageCheckpointPrefix = 'atlas.voyage-drive.v1/';
export const gateSpacing = Object.freeze({ car:160, boat:240, plane:750 });
export function nextRouteGate(distance,total,spacing) {
  return Math.min(Math.ceil(total/spacing),Math.floor(distance/spacing)+1);
}
const finiteBetween = (value, low, high) => Number.isFinite(value) && value >= low && value <= high;
const signatures = new WeakMap();

export function sceneSignature(scene) {
  if (signatures.has(scene)) return signatures.get(scene);
  const geometry = JSON.stringify([scene.vehicle, scene.route, scene.bounds, scene.size,
    scene.roadApproach, scene.startAltitude, scene.heightmap, scene.grid, scene.elevationRange]);
  let hash = 2166136261;
  for (let i = 0; i < geometry.length; i++) hash = Math.imul(hash ^ geometry.charCodeAt(i), 16777619);
  const value = 'route1-' + (hash >>> 0).toString(36);
  signatures.set(scene, value);
  return value;
}

function validView(view) {
  return view && ['chase','cockpit','mount'].includes(view.camera) &&
    Number.isFinite(view.yaw) && finiteBetween(view.pitch,-0.65,1.05) && finiteBetween(view.zoom,0.64,1.8);
}

// Camera orientation crosses engines. A parked cockpit's exact pose survives a stationary map visit.
export function tripCheckpoint(current, origin, light, preferredEngine) {
  const stationary = origin && current.engine !== origin.engine && current.travelled === origin.travelled;
  const result = {...(stationary ? origin : current), elapsed:current.elapsed, light, preferredEngine};
  const overview = current.overview ?? origin?.overview;
  if (typeof overview === 'boolean') result.overview = overview;
  if (result.engine === 'map') {
    const view = current.pose ?? origin?.pose ?? origin?.view;
    if (view) result.view = {camera:view.camera, yaw:view.yaw, pitch:view.pitch, zoom:view.zoom};
  }
  return result;
}

function validState(s, scene, voyage) {
  if (!s || !['map','3d'].includes(s.engine) || !finiteBetween(s.fraction,0,1) ||
      !finiteBetween(s.elapsed,0,Number.MAX_SAFE_INTEGER) || !finiteBetween(s.travelled,0,Number.MAX_SAFE_INTEGER) ||
      !Number.isInteger(s.gate) || s.gate < 1 || !['day','golden'].includes(s.light)) return false;
  if (voyage ? s.travelled === 0 : s.travelled < 3) return false;
  if (voyage && (typeof s.guided !== 'boolean' || !finiteBetween(s.survey?.frontier,0,1) ||
      !finiteBetween(s.survey.meters,0,s.travelled+1e-6) || !finiteBetween(s.survey.manual,0,s.survey.meters))) return false;
  const gateStep = gateSpacing[scene.vehicle];
  if (!gateStep || s.gate > Math.ceil(routeMeters(scene)/gateStep)) return false;
  if (s.preferredEngine !== undefined && !['map','3d'].includes(s.preferredEngine)) return false;
  if (s.engine === 'map') return typeof s.overview === 'boolean' && (!s.view || validView(s.view));
  const p = s.pose;
  return p && finiteBetween(p.x,-scene.size[0]/2,scene.size[0]/2) &&
    finiteBetween(p.z,-scene.size[1]/2,scene.size[1]/2) && Number.isFinite(p.heading) &&
    Number.isFinite(p.altitude) && typeof p.surface === 'string' && /^[a-z0-9]{1,7}$/.test(p.surface) &&
    validView(p);
}

export function createDriveJournal(storage, prefix = checkpointPrefix) {
  const voyage = prefix === voyageCheckpointPrefix;
  const temporary = new Map();
  function raw(key) {
    try {
      const disk = storage.getItem(key), local = temporary.get(key);
      if (!local) return disk;
      // A different tab has changed the durable record since our local write failed.
      if (local.disk === disk) return local.value;
      temporary.delete(key);
      return disk;
    } catch { return temporary.get(key)?.value ?? null; }
  }
  function replace(key,value) {
    try {
      if (value === null) storage.removeItem(key); else storage.setItem(key,value);
      temporary.delete(key);
      return true;
    } catch {
      let disk = null;
      try { disk = storage.getItem(key); } catch {}
      temporary.set(key,{value,disk});
      return false;
    }
  }
  function read(id,scene) {
    const key = prefix + id;
    try {
      const record = JSON.parse(raw(key));
      if (record?.signature === sceneSignature(scene) && Number.isFinite(record.updated) && validState(record.state,scene,voyage))
        return {...record, durable: !temporary.has(key)};
    } catch {}
    return null;
  }
  function begin(id,scene) {
    const key = prefix + id;
    let expected = raw(key), lastState, closed = false;
    return {
      save(state) {
        if (closed) return null;
        if (!validState(state,scene,voyage)) return;
        if (raw(key) !== expected) { closed = true; return null; }
        const contents = JSON.stringify(state);
        if (contents === lastState && !temporary.has(key)) return true;
        const value = JSON.stringify({signature:sceneSignature(scene), updated:Date.now(), state});
        const durable = replace(key,value);
        expected = value;
        lastState = contents;
        return durable;
      },
      finish() {
        if (!closed && raw(key) === expected) replace(key,null);
        closed = true;
      },
    };
  }
  return {read,begin};
}

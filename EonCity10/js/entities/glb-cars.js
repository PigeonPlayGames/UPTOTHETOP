// entities/glb-cars.js — loading the .glb vehicle models (SUV1, VauxhallVivaro)
// Code moved verbatim from the single-file EonCity.html (former section 09_models)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { hooks, defineHooks } from '../core/hooks.js';
import { V3, dist2 } from '../core/utils.js';
import { game } from '../core/state.js';
import { camera } from '../core/renderer.js';
import { BLOCK, LANE, ROAD } from '../world/grid.js';
import { specialPos } from '../world/city.js';
import { CAR_TYPES, TRAFFIC_TYPES } from '../data/vehicles.js';
import { Vehicle, vehicles } from './vehicle.js';
import { player } from '../gameplay/player.js';
// =====================================================================
//  IMPORTED CAR MODELS (.glb)
//  The model is loaded as-is. At load time its wheels are found, the
//  posed (pre-steered) front wheels are straightened, and every wheel is
//  split into its own mesh so it can spin and steer in the game.
// =====================================================================
const GLB_CARS = {
  // forward: which way the model's nose points in its own file (SUV1.glb faces -X)
  suv: { url: 'SUV1.glb', forward: [-1, 0, 0], scale: 1.15 },
  // VauxhallVivaro.glb faces +Z; it replaces the boxy Mule Van once it has loaded
  van: { url: 'VauxhallVivaro.glb', forward: [0, 0, 1], scale: 1.04, replaces: true, colors: [0xffffff, 0xffffff, 0xdbe5f5, 0xf3ddd2, 0xdfe8d2, 0xbfc4ca] },
};
const glbParts = {};
const glbMatCache = new Map();
function glbMat(type, color) {
  const key = type + ':' + color; let m = glbMatCache.get(key);
  if (!m) { m = glbParts[type].mat.clone(); m.color.setHex(color); hooks.glbLampShader(m); glbMatCache.set(key, m); }
  return m;
}
function loadGlbCars() {
  let loader;
  try { loader = new GLTFLoader(); } catch (e) { return; }
  for (const [type, cfg] of Object.entries(GLB_CARS)) {
    loader.load(cfg.url, gltf => {
      try { glbParts[type] = prepareCarGLB(gltf, cfg); onGlbReady(type); }
      catch (e) { console.warn('Eon City: could not prepare ' + cfg.url, e); }
    }, undefined, () => console.warn('Eon City: ' + cfg.url + ' not found next to the game; that car will be skipped.'));
  }
}
function prepareCarGLB(gltf, cfg) {
  gltf.scene.updateMatrixWorld(true);
  let mesh = null; gltf.scene.traverse(o => { if (o.isMesh && !mesh) mesh = o; });
  if (!mesh) throw new Error('no mesh');
  const g = mesh.geometry.clone(); g.applyMatrix4(mesh.matrixWorld);
  if (!g.attributes.normal) g.computeVertexNormals();
  const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv, n = pos.count;
  const idx = g.index ? g.index.array : Uint32Array.from({ length: n }, (_, i) => i);
  // 1. connected parts (vertices welded by position)
  const keyMap = new Map(), weld = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const k = Math.round(pos.getX(i) * 1e4) + ',' + Math.round(pos.getY(i) * 1e4) + ',' + Math.round(pos.getZ(i) * 1e4);
    let w = keyMap.get(k); if (w === undefined) { w = keyMap.size; keyMap.set(k, w); } weld[i] = w;
  }
  const par = Int32Array.from({ length: keyMap.size }, (_, i) => i);
  const find = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (let t = 0; t < idx.length; t += 3) { const a = find(weld[idx[t]]); par[find(weld[idx[t + 1]])] = a; par[find(weld[idx[t + 2]])] = a; }
  const parts = new Map(), root = new Int32Array(n), tv = new V3();
  for (let i = 0; i < n; i++) {
    const r = find(weld[i]); root[i] = r; let p = parts.get(r);
    if (!p) { p = { id: r, verts: [], min: new V3(1e9, 1e9, 1e9), max: new V3(-1e9, -1e9, -1e9) }; parts.set(r, p); }
    p.verts.push(i); tv.fromBufferAttribute(pos, i); p.min.min(tv); p.max.max(tv);
  }
  const box = new THREE.Box3().setFromBufferAttribute(pos), size = box.getSize(new V3());
  // axes in model space: F = forward, S = sideways (axle direction)
  const F = new V3(...cfg.forward).normalize(), S = new V3(-F.z, 0, F.x);
  const along = v => v.x * F.x + v.z * F.z, side = v => v.x * S.x + v.z * S.z;
  // 2. wheels: parts that touch the ground and are roughly wheel-sized
  const all = [...parts.values()];
  const wheels = all.filter(p => p.min.y < box.min.y + size.y * 0.03 && (p.max.y - p.min.y) > size.y * 0.25 && (p.max.y - p.min.y) < size.y * 0.6 && p.verts.length > 40);
  if (wheels.length !== 4) throw new Error('expected 4 wheels, found ' + wheels.length);
  const owner = new Map();   // part id -> {wheel, role:'tire'|'hub'}
  for (const w of wheels) {
    owner.set(w.id, { w, role: 'tire' });
    const D = w.max.y - w.min.y; w.D = D;
    const wc = w.min.clone().add(w.max).multiplyScalar(0.5);
    // hubs, brakes and knuckles tucked inside the wheel move with it (but don't spin)
    for (const p of all) {
      if (owner.has(p.id) || wheels.includes(p)) continue;
      const c = p.min.clone().add(p.max).multiplyScalar(0.5), sz = p.max.clone().sub(p.min);
      if (Math.abs(along(c) - along(wc)) < D * 0.45 && c.y < w.max.y && Math.abs(side(c) - side(wc)) < D * 0.7 && Math.max(sz.x, sz.y, sz.z) < D * 1.1) owner.set(p.id, { w, role: 'hub' });
    }
  }
  // 3. straighten each wheel: find the yaw that makes it thinnest along the axle, rotate it back
  const P = pos.array, NR = nor.array;
  for (const w of wheels) {
    let best = 0, bestW = Infinity;
    for (let d = -40; d <= 40; d += 0.25) {
      const t = d * Math.PI / 180, c = Math.cos(t), s = Math.sin(t); let lo = Infinity, hi = -Infinity;
      for (const i of w.verts) { const x = P[i * 3], z = P[i * 3 + 2], rx = x * c - z * s, rz = x * s + z * c; const sd = rx * S.x + rz * S.z; if (sd < lo) lo = sd; if (sd > hi) hi = sd; }
      if (hi - lo < bestW - 1e-6) { bestW = hi - lo; best = t; }
    }
    w.yaw = best;
    const cx = (w.min.x + w.max.x) / 2, cz = (w.min.z + w.max.z) / 2;
    if (Math.abs(best) > 0.03) {
      const c = Math.cos(best), s = Math.sin(best);
      const members = [w.verts]; for (const [id, o] of owner) if (o.w === w && o.role === 'hub') members.push(parts.get(id).verts);
      const done = new Set();
      for (const list of members) for (const i of list) {
        if (done.has(i)) continue; done.add(i);
        const x = P[i * 3] - cx, z = P[i * 3 + 2] - cz; P[i * 3] = cx + x * c - z * s; P[i * 3 + 2] = cz + x * s + z * c;
        const nx = NR[i * 3], nz = NR[i * 3 + 2]; NR[i * 3] = nx * c - nz * s; NR[i * 3 + 2] = nx * s + nz * c;
      }
    }
    // exact centre after straightening
    let lo = new V3(1e9, 1e9, 1e9), hi = new V3(-1e9, -1e9, -1e9);
    for (const i of w.verts) { tv.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); lo.min(tv); hi.max(tv); }
    w.radius = (hi.y - lo.y) / 2; w.center = lo.add(hi).multiplyScalar(0.5);
  }
  pos.needsUpdate = true; nor.needsUpdate = true;
  // 4. split triangles into body / per-wheel tire / per-wheel hub geometry
  const bodyIdx = [], buckets = new Map();
  for (const w of wheels) buckets.set(w, { tire: [], hub: [] });
  for (let t = 0; t < idx.length; t += 3) {
    const o = owner.get(root[idx[t]]);
    if (!o) bodyIdx.push(idx[t], idx[t + 1], idx[t + 2]); else buckets.get(o.w)[o.role].push(idx[t], idx[t + 1], idx[t + 2]);
  }
  // game frame: nose to +Z, centred, scaled, sitting on the ground
  const toGame = new THREE.Matrix4().makeRotationY(-Math.atan2(F.x, F.z));
  const ctr = box.getCenter(new V3()); ctr.y = box.min.y;
  const M = new THREE.Matrix4().makeScale(cfg.scale, cfg.scale, cfg.scale).multiply(toGame).multiply(new THREE.Matrix4().makeTranslation(-ctr.x, -ctr.y, -ctr.z));
  const sub = (list, offset) => {
    const map = new Map(), p2 = [], n2 = [], u2 = [], ix = [];
    for (const i of list) {
      let j = map.get(i);
      if (j === undefined) { j = map.size; map.set(i, j); p2.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); n2.push(NR[i * 3], NR[i * 3 + 1], NR[i * 3 + 2]); if (uv) u2.push(uv.getX(i), uv.getY(i)); }
      ix.push(j);
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(p2, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(n2, 3));
    if (uv) out.setAttribute('uv', new THREE.Float32BufferAttribute(u2, 2));
    out.setIndex(ix); out.applyMatrix4(M); if (offset) out.translate(-offset.x, -offset.y, -offset.z);
    out.computeBoundingSphere(); return out;
  };
  const body = sub(bodyIdx);
  const outWheels = wheels.map(w => {
    const c = w.center.clone().applyMatrix4(M), b = buckets.get(w);
    return { pos: c, tire: sub(b.tire, c), hub: b.hub.length ? sub(b.hub, c) : null, front: c.z > 0, r: w.radius * cfg.scale };
  });
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const lamps = hooks.glbLampZones(body, mat);
  if (mat.metalnessMap || mat.metalness > 0.5) { mat.metalness = 0.35; mat.roughness = Math.max(mat.roughness, 0.55); }
  const sz2 = new THREE.Box3().setFromBufferAttribute(body.attributes.position).getSize(new V3());
  return { lamps, body, wheels: outWheels, mat, wheelR: outWheels[0].r, length: sz2.z, width: sz2.x, height: sz2.y, straightened: wheels.map(w => +(w.yaw * 180 / Math.PI).toFixed(1)) };
}
let showcaseDone = false;
function onGlbReady(type) {
  const gp = glbParts[type], t = CAR_TYPES[type], cfg = GLB_CARS[type];
  t.L = +gp.length.toFixed(2); t.W = +gp.width.toFixed(2);
  if (cfg.replaces) {
    // swap the old box model out: new spawns use the imported model, unseen old ones are cleared
    t.glb = true; if (cfg.colors) t.colors = cfg.colors;
    for (let k = vehicles.length - 1; k >= 0; k--) {
      const v = vehicles[k];
      if (v.type === type && !v.glb && v !== player.car && !v.persistent && !v.mission && camera.position.distanceTo(v.pos) > 45) v.dispose();
    }
  } else if (!TRAFFIC_TYPES.includes(type)) TRAFFIC_TYPES.push(type, type);
  if (typeof hooks.refreshDealerDisplay === 'function' && hooks.DEALER.b) hooks.refreshDealerDisplay();
  if (game.state === 'play') spawnShowcase();
}
// park one outside the safehouse so it's easy to find
function spawnShowcase() {
  if (showcaseDone || !glbParts.suv) return;
  showcaseDone = true;
  const sh = specialPos('safehouse'), x = sh.cx + 12, z = sh.cz - BLOCK / 2 - ROAD / 2 + LANE;
  if (dist2(player.pos.x, player.pos.z, x, z) > 200 * 200) return;
  for (let k = vehicles.length - 1; k >= 0; k--) if (vehicles[k] !== player.car && dist2(vehicles[k].pos.x, vehicles[k].pos.z, x, z) < 8 * 8) vehicles[k].dispose();
  new Vehicle('suv', x, z, -Math.PI / 2, 0xffffff);
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get glbMat() { return glbMat; }, get glbParts() { return glbParts; }, get spawnShowcase() { return spawnShowcase; } });

export { glbParts, loadGlbCars };

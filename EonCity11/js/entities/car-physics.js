// entities/car-physics.js — road surfaces, off-road dust, skid marks
// Code moved verbatim from the single-file EonCity.html (former section 25_physics)
import * as THREE from 'three';
import { hooks, defineHooks } from '../core/hooks.js';
import { dist2, rand } from '../core/utils.js';
import { camera } from '../core/renderer.js';
import { worldGroup } from '../world/grid.js';
import { smoke } from '../core/particles.js';
import { player } from '../gameplay/player.js';
import { inIslandZone, islRoadW, islandH, onBridge } from '../world/island.js';
import { coastX, inCity, mainlandRoadW } from '../world/mainland.js';
import { AP, onPavement } from '../world/airport.js';
// =====================================================================
//  PHYSICS & FEEL — surfaces (asphalt vs grass/dirt: grip, rolling drag,
//  dust), tyre skid marks that stay on the road, and a chase camera that
//  tips with the hill you're driving on.
// =====================================================================
const CAR_G = 24;          // vertical gravity for cars (a touch heavier than real: cars feel planted, jumps stay punchy)
const SURF_ROAD = { off: false, grip: 1, drag: 0 }, SURF_OFF = { off: true, grip: 0.7, drag: 0.32 }, SURF_SAND = { off: true, grip: 0.6, drag: 0.55 };
function carSurface(v) {
  if ((v._sfT = (v._sfT || 0) - 1) > 0 && v._sf) return v._sf;
  v._sfT = 5;
  const x = v.pos.x, z = v.pos.z;
  let s = SURF_ROAD;
  if (!inCity(x, z) && !onBridge(x, z)) {
    if (inIslandZone(x, z)) s = islRoadW(x, z) > 0.55 ? SURF_ROAD : (islandH(x, z) < 2.2 ? SURF_SAND : SURF_OFF);
    else if (mainlandRoadW(x, z) < 0.55 && !(AP.built && onPavement(x, z))) s = x > coastX(z) - 34 ? SURF_SAND : SURF_OFF;
  }
  return (v._sf = s);
}
function offroadFx(v, dt) {
  const s = v._sf; if (!s || !s.off || v.air || v.dead || v.water) return;
  const sp = Math.abs(v.vF || 0) + Math.abs(v.vR || 0) * 1.5; if (sp < 5 || dist2(v.pos.x, v.pos.z, camera.position.x, camera.position.z) > 120 * 120) return;
  if (Math.random() < dt * sp * 0.9) {
    const [fx, fz] = v.fwd(), side = Math.random() < 0.5 ? -1 : 1, bx = v.pos.x - fx * v.t.L * 0.38 + fz * side * v.t.W * 0.4, bz = v.pos.z - fz * v.t.L * 0.38 - fx * side * v.t.W * 0.4;
    const sand = s === SURF_SAND;
    smoke.emit(bx, v.pos.y + 0.25, bz, { vx: -v.vel.x * 0.12 + rand(-0.6, 0.6), vy: rand(0.6, 1.6), vz: -v.vel.y * 0.12 + rand(-0.6, 0.6), life: rand(0.9, 1.8), size: rand(0.6, 1.1), end: rand(2.2, 3.6), drag: 1.2, color: sand ? 0xd8c8a0 : 0x9a8a68, color2: sand ? 0xe8dcc0 : 0xb8aa88 });
  }
}
// ---------------------------------------------------------------- skid marks
const SKID = { n: 700, i: 0, mesh: null };
function buildSkids() {
  const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const m = new THREE.MeshBasicMaterial({ color: 0x0c0c0c, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
  SKID.mesh = new THREE.InstancedMesh(g, m, SKID.n); SKID.mesh.count = 0; SKID.mesh.frustumCulled = false; SKID.mesh.renderOrder = 1;
  worldGroup.add(SKID.mesh); SKID.o = new THREE.Object3D();
}
function addSkid(ax, ay, az, bx, by, bz, w) {
  if (!SKID.mesh) buildSkids();
  const o = SKID.o, L = Math.hypot(bx - ax, bz - az); if (L < 0.05) return;
  o.position.set((ax + bx) / 2, (ay + by) / 2 + 0.03, (az + bz) / 2); o.rotation.set(Math.atan2(by - ay, L) * 0, Math.atan2(bx - ax, bz - az), 0); o.scale.set(w, 1, L + 0.04); o.updateMatrix();
  SKID.mesh.setMatrixAt(SKID.i, o.matrix); SKID.i = (SKID.i + 1) % SKID.n; SKID.mesh.count = Math.max(SKID.mesh.count, SKID.i === 0 ? SKID.n : SKID.i); SKID.mesh.instanceMatrix.needsUpdate = true;
}
function skidMarks(v) {
  if (v.dead || v.water || v.air) { v.skidP = null; return; }
  if (v !== player.car && dist2(v.pos.x, v.pos.z, camera.position.x, camera.position.z) > 70 * 70) { v.skidP = null; return; }
  const slide = Math.abs(v.vR || 0), vF = Math.abs(v.vF || 0);
  const on = (slide > 3.2 && vF > 4) || (v.handbrake && vF > 6) || (v.brake > 0.5 && (v.vF || 0) > 14 && v !== player.car ? false : v.brake > 0.5 && (v.vF || 0) > 12) || (v.throttle > 0.9 && vF < 8 && vF > 1.5 && v.t.acc > 18);
  if (!on || (v._sf && v._sf.off)) { v.skidP = null; return; }
  const [fx, fz] = v.fwd(), back = v.t.L * 0.33, side = v.t.W * 0.42;
  const pts = [-1, 1].map(s => [v.pos.x - fx * back + fz * s * side, v.pos.y, v.pos.z - fz * back - fx * s * side]);
  if (v.skidP) for (let k = 0; k < 2; k++) { const a = v.skidP[k], b = pts[k]; if (dist2(a[0], a[2], b[0], b[2]) > 0.35 * 0.35) { addSkid(a[0], a[1], a[2], b[0], b[1], b[2], 0.24); v.skidP[k] = b; } }
  else v.skidP = pts;
}
// called once per vehicle step (from Vehicle.visuals)
function vehicleFeel(v, dt) { offroadFx(v, dt); skidMarks(v); }

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get CAR_G() { return CAR_G; }, get carSurface() { return carSurface; }, get vehicleFeel() { return vehicleFeel; } });

export { SKID };

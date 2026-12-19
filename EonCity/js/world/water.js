// world/water.js — sea, splashes, floating/sinking cars and swimming
// Code moved verbatim from the single-file EonCity.html (former section 23_vehicles2)
import { hooks, defineHooks } from '../core/hooks.js';
import { clamp, dist2, lerp, rand } from '../core/utils.js';
import { game } from '../core/state.js';
import { camera } from '../core/renderer.js';
import { I, buzz } from '../core/input.js';
import { AC, att, noise, tone, verbIn } from '../audio/audio-core.js';
import { collideCircle, groundAt } from './city.js';
import { smoke } from '../core/particles.js';
import { _cp, vehicles } from '../entities/vehicle.js';
import { cam, camShake, enterVehicle, lerpAngle, player } from '../gameplay/player.js';
import { copCarLocked } from '../gameplay/police.js';
import { inCity } from './mainland.js';
// =====================================================================
//  VEHICLES II — real water (splash, float, sink, swim), glowing lamps
//  on the imported .glb vehicles, working indicators (AI traffic signals
//  its turns; the player uses Z / X, B for hazards), and police cars that
//  are properly hard to take.
// =====================================================================
const WATER_Y = -0.7;
let WATER_OK = false;                 // the player (or their car) may enter the sea this step
const waterAt = (x, z) => !inCity(x, z) && groundAt(x, z) < WATER_Y - 0.02;
const waterDepth = (x, z) => inCity(x, z) ? 0 : Math.max(0, WATER_Y - groundAt(x, z));
// ---------------------------------------------------------------- splashes
function splashFx(x, z, s, n) {
  n = n || Math.round(10 + s * 26);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, r = rand(0.2, 1.4) * (0.6 + s), up = rand(3, 7) * (0.5 + s);
    smoke.emit(x + Math.cos(a) * r, WATER_Y + 0.1, z + Math.sin(a) * r, { vx: Math.cos(a) * rand(1, 4) * s, vy: up, vz: Math.sin(a) * rand(1, 4) * s, life: rand(0.6, 1.2), size: rand(0.5, 1.2) * (0.6 + s), end: rand(1.5, 3), drag: 1.2, color: 0xeaf6ff, color2: 0xcfe6f2 });
  }
}
function splashSound(x, y, z, s) {
  if (!AC) return;
  const d = camera.position.distanceTo(_cp.set(x, y, z)), v = att(d * 0.7, 0.9) * clamp(s, 0.15, 1.2); if (v < 0.004) return;
  const t = AC.currentTime;
  noise(t, 0.35 + s * 0.5, v * 0.9, 'lowpass', 3200, null, 300, 0.7);                    // the slap
  noise(t + 0.03, 0.9 + s * 0.8, v * 0.45, 'bandpass', 900, null, 220, 1.2);            // the wash
  tone('sine', 75, t, 0.3, v * 0.6, null, 300);                                          // body thump
  for (let k = 0; k < 4 + s * 6; k++) { const tt = t + 0.15 + Math.random() * (0.5 + s * 0.6); tone('sine', rand(260, 700), tt, 0.07, v * 0.12, null, 2000, 0.004); }   // bubbles
  if (verbIn) noise(t, 0.6, v * 0.3, 'highpass', 1500, verbIn, 600);
}
function bubbleSound(x, z) { if (!AC) return; const d = camera.position.distanceTo(_cp.set(x, WATER_Y, z)), v = att(d, 0.08); if (v < 0.003) return; const t = AC.currentTime; for (let k = 0; k < 3; k++) tone('sine', rand(180, 420), t + k * rand(0.05, 0.15), 0.08, v, null, 1500, 0.004); }
function swimSound(s) { if (!AC) return; const t = AC.currentTime; noise(t, 0.35, 0.05 * s, 'bandpass', 1200, null, 500, 1.0); }
// ---------------------------------------------------------------- vehicles in water (called from Vehicle.rideHeight)
// returns true when the car is being handled by the water
function vehicleWater(v, dt, gy) {
  const deep = gy < WATER_Y - 0.4;
  v.shallow = !deep && gy < WATER_Y - 0.02;
  if (v.shallow && v.speed > 3 && Math.random() < dt * v.speed * 1.5) { const s = Math.random() < 0.5 ? 1 : -1, c = Math.cos(v.heading), sn = Math.sin(v.heading); splashFx(v.pos.x + c * s * v.t.W * 0.5, v.pos.z - sn * s * v.t.W * 0.5, 0.2, 3); }
  if (!deep) { if (v.water) { v.water = false; v.sinkT = 0; } return false; }
  if (!v.water && v.pos.y > WATER_Y + 0.15) return false;           // still flying above the water
  if (!v.water) {
    const s = clamp((v.speed + Math.max(0, -(v.vy || 0)) * 1.5) / 25, 0.25, 1.3);
    v.water = true; v.sinkT = 0; v.air = false; v.vy = 0; v.vel.multiplyScalar(0.5);
    splashFx(v.pos.x, v.pos.z, s); splashSound(v.pos.x, WATER_Y, v.pos.z, s);
    if (v === player.car) { camShake(0.35 * s); buzz(60); }
  }
  v.sinkT += dt;
  const float = WATER_Y - 0.55 - Math.max(0, v.sinkT - 3) * 0.5;        // bobs for a few seconds, then goes down nose first
  const target = Math.max(gy, float), bob = v.sinkT < 3 ? Math.sin(game.elapsed * 2.2) * 0.05 : 0;
  v.pos.y = lerp(v.pos.y, target + bob, 1 - Math.exp(-3 * dt));
  v.pitch = lerp(v.pitch, -0.22 * clamp((v.sinkT - 2) / 3, 0, 1), dt * 1.5);
  if (v.sinkT > 3.5 && !v.drowned) { v.drowned = true; v.siren = false; }
  if (v.drowned && v.pos.y > gy + 0.2 && Math.random() < dt * 4) { bubbleSound(v.pos.x, v.pos.z); smoke.emit(v.pos.x + rand(-1, 1), WATER_Y + 0.05, v.pos.z + rand(-1, 1), { vy: 0.4, life: 0.7, size: 0.35, end: 0.8, color: 0xeaf6ff }); }
  if (v.speed > 2 && Math.random() < dt * 10) { const [fx, fz] = v.fwd(); splashFx(v.pos.x + fx * v.t.L * 0.5, v.pos.z + fz * v.t.L * 0.5, 0.15, 2); }
  if (v.headM) v.headM.visible = !v.drowned;
  return true;
}
function vehicleWaterDrag(v, dt) {
  if (v.water) { v.vel.multiplyScalar(Math.exp(-1.5 * dt)); }
  else if (v.shallow) v.vel.multiplyScalar(Math.exp(-0.45 * dt));
}
// ---------------------------------------------------------------- swimming
function updateSwim(p, h, dt) {
  const g = groundAt(p.pos.x, p.pos.z), deep = g < WATER_Y - 1.35;
  if (!deep) { if (p.swim) { p.swim = false; p.swimK = 0; } return false; }
  if (!p.swim) {
    if (p.pos.y > WATER_Y + 0.05) return false;                     // still falling towards the water
    const s = clamp(-p.vel.y / 14, 0.25, 1.2); p.swim = true; p.swimK = 0;
    if (p.vel.y < -4) { splashFx(p.pos.x, p.pos.z, s); splashSound(p.pos.x, WATER_Y, p.pos.z, s); }
    else { splashFx(p.pos.x, p.pos.z, 0.25, 8); swimSound(1); }
  }
  const yaw = cam.yaw, fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx;
  const mx = fx * I.my + rx * I.mx, mz = fz * I.my + rz * I.mx, ml = Math.hypot(mx, mz), spd = I.sprint ? 3.6 : 2.3;
  const k = 1 - Math.exp(-3 * dt);
  p.vel.x = lerp(p.vel.x, mx * spd, k); p.vel.z = lerp(p.vel.z, mz * spd, k); p.vel.y = 0;
  p.pos.x += p.vel.x * dt; p.pos.z += p.vel.z * dt;
  p.pos.y = lerp(p.pos.y, WATER_Y, 1 - Math.exp(-4 * dt));
  collideCircle(p.pos, 0.38, p.pos.y);
  p.onGround = false; p.airT = 0;
  const sp = Math.hypot(p.vel.x, p.vel.z);
  if (ml > 0.1) p.heading = lerpAngle(p.heading, Math.atan2(mx, mz), 1 - Math.exp(-5 * dt));
  p.swimK = lerp(p.swimK || 0, clamp(sp / 1.6, 0, 1), 1 - Math.exp(-3 * dt));
  h.g.position.copy(p.pos); h.g.rotation.y = p.heading; h.g.visible = true; h.gun.visible = false;
  // pose: treading water upright, or a front crawl when moving
  h.relax(0); h.phase += dt * (2.2 + sp * 1.6); const ph = h.phase, K = p.swimK;
  h.body.rotation.set(1.3 * K, 0, 0); h.body.position.set(0, lerp(-1.5, -0.35, K), -0.8 * K);
  const tread = Math.sin(ph * 1.3);
  h.armL.rotation.set(lerp(-0.4 + tread * 0.3, -1.6 + Math.sin(ph) * 1.6, K), 0, lerp(0.9, 0.2, K)); h.armR.rotation.set(lerp(-0.4 - tread * 0.3, -1.6 - Math.sin(ph) * 1.6, K), 0, -lerp(0.9, 0.2, K));
  h.foreL.rotation.x = lerp(-0.9, -0.3 - Math.max(0, Math.cos(ph)) * 0.8, K); h.foreR.rotation.x = lerp(-0.9, -0.3 - Math.max(0, -Math.cos(ph)) * 0.8, K);
  h.legL.rotation.x = lerp(Math.sin(ph * 1.3) * 0.35, Math.sin(ph * 3) * 0.35, K); h.legR.rotation.x = lerp(-Math.sin(ph * 1.3) * 0.35, -Math.sin(ph * 3) * 0.35, K);
  h.kneeL.rotation.x = lerp(0.6 + Math.max(0, tread) * 0.5, 0.2, K); h.kneeR.rotation.x = lerp(0.6 + Math.max(0, -tread) * 0.5, 0.2, K);
  h.headG.rotation.set(-0.9 * K, 0, 0); h.hips.rotation.set(0, Math.sin(ph) * 0.2 * K, 0); h.chest.rotation.set(0, -Math.sin(ph) * 0.25 * K, 0);
  // little splashes and sounds as he swims
  p.swimT = (p.swimT || 0) - dt;
  if (p.swimT <= 0) { p.swimT = sp > 0.5 ? 0.55 - Math.min(0.25, sp * 0.05) : 1.3; splashFx(p.pos.x + Math.sin(p.heading) * 0.6, p.pos.z + Math.cos(p.heading) * 0.6, 0.12, sp > 0.5 ? 4 : 2); swimSound(sp > 0.5 ? 1 : 0.5); }
  if (I.enter) { let best = null, bd = 4.5 * 4.5; for (const v of vehicles) { if (v.dead || v.water) continue; const d = dist2(v.pos.x, v.pos.z, p.pos.x, p.pos.z); if (d < bd) { bd = d; best = v; } } if (best && !copCarLocked(best)) enterVehicle(best); }
  return true;
}
// keep the camera above the waves
function waterCamFloor(x, z) { return waterAt(x, z) ? WATER_Y + 0.35 : -1e9; }
// keep swimmers inside the playable sea
function clampSea(p) {
  if (!WATER_OK || !waterAt(p.x, p.z)) return;
  p.z = clamp(p.z, -880, 880); p.x = Math.min(p.x, 1350);
}

// setters: other modules cannot assign to an imported variable
function setWATER_OK(v) { return (WATER_OK = v); }

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get WATER_OK() { return WATER_OK; }, get WATER_Y() { return WATER_Y; }, get clampSea() { return clampSea; }, get setWATER_OK() { return setWATER_OK; }, get splashFx() { return splashFx; }, get swimSound() { return swimSound; }, get updateSwim() { return updateSwim; }, get vehicleWater() { return vehicleWater; }, get vehicleWaterDrag() { return vehicleWaterDrag; }, get waterCamFloor() { return waterCamFloor; }, get waterDepth() { return waterDepth; } });

export { WATER_OK, WATER_Y, setWATER_OK };

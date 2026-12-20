// gameplay/car-entry.js — opening doors and getting into / out of vehicles
// Code moved verbatim from the single-file EonCity.html (former section 22_avatar)
import * as THREE from 'three';
import { hooks, defineHooks } from '../core/hooks.js';
import { V3, dist2, smooth } from '../core/utils.js';
import { game } from '../core/state.js';
import { SFX } from '../audio/sfx.js';
import { collideCircle, groundAt } from '../world/city.js';
import { _cp, vehicles } from '../entities/vehicle.js';
import { enterVehicle, lerpAngle, player } from './player.js';
import { copCarLocked, tryCopCar, updateBreakIn } from './police.js';
import { surfaceAt } from '../world/interiors.js';
import { _av } from '../entities/avatar.js';

// ---------------------------------------------------------------- vehicle doors
const _doorCol = {};
function doorColour(v) {
  if (!v.glb) return v.color;
  if (_doorCol[v.type] === undefined) {
    let c = 0x6a6d72;
    try { const img = v.paint.material.map && v.paint.material.map.image; if (img) { const cv = document.createElement('canvas'); cv.width = cv.height = 8; const g = cv.getContext('2d'); g.drawImage(img, 0, 0, 8, 8); const d = g.getImageData(0, 0, 8, 8).data; let r = 0, gg = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; } c = (Math.round(r / 64) << 16) | (Math.round(gg / 64) << 8) | Math.round(b / 64); } } catch (e) { }
    _doorCol[v.type] = c;
  }
  const a = new THREE.Color(_doorCol[v.type]).multiply(new THREE.Color(v.color)); return a.getHex();
}
function carDoor(v) {
  if (v.doorFx) return v.doorFx;
  const t = v.t, dl = Math.min(1.25, t.L * 0.26), low = t.van ? t.H * 0.62 : t.H - 0.02, win = t.van ? t.H * 0.33 : (t.cabH || 0.5) * 0.88, zf = t.van ? t.L * 0.3 : t.L * 0.12;
  const g = new THREE.Group(); g.position.set(t.W / 2 - 0.03, 0.32, zf);
  const pm = new THREE.MeshStandardMaterial({ color: doorColour(v), roughness: 0.35, metalness: 0.35 });
  const lower = new THREE.Mesh(new THREE.BoxGeometry(0.06, low, dl).translate(0, low / 2, -dl / 2), pm); lower.castShadow = true; g.add(lower);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.05, win, dl * 0.9).translate(0, low + win / 2, -dl * 0.47), new THREE.MeshStandardMaterial({ color: 0x141a22, roughness: 0.1, metalness: 0.5, transparent: true, opacity: 0.7 }));
  g.add(frame);
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.14).translate(0.03, low * 0.78, -dl + 0.18), new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.8, roughness: 0.3 })); g.add(handle);
  g.visible = false; v.body.add(g);
  v.doorFx = { g, dl, zf, open: 0, target: 0 }; return v.doorFx;
}
function setDoor(v, a) { const d = carDoor(v); d.open = a; d.g.visible = a > 0.02 && !v.dead; d.g.rotation.y = -a * 1.15; }
const DOORS = new Set();
function updateDoors(dt) {
  for (const v of DOORS) {
    const d = v.doorFx; if (!d) { DOORS.delete(v); continue; }
    if (d.closeT !== undefined) { d.closeT -= dt; if (d.closeT <= 0) { const a = Math.max(0, d.open - dt * 3.2); setDoor(v, a); if (a <= 0) { delete d.closeT; DOORS.delete(v); SFX.door(false); } } }
    if (!vehicles.includes(v)) DOORS.delete(v);
  }
}
// world position of a point given in a car's local frame
function carLocal(v, x, z, out) { const c = Math.cos(v.heading), s = Math.sin(v.heading); out.set(v.pos.x + x * c + z * s, v.pos.y, v.pos.z - x * s + z * c); return out; }
function startEnter(v) {
  const p = player;
  if (v.speed > 2.5 || v.dead || p.knockT > 0 || game.state !== 'play' || v.water) return false;
  if (v.t.police && v.copsInside > 0 && !v.stolen) { tryCopCar(v); return true; }
  const d = carDoor(v), t = v.t;
  const spot = carLocal(v, t.W / 2 + 0.72, d.zf - d.dl - 0.2, new V3());
  _cp.set(spot.x, 0, spot.z); const hit = collideCircle(_cp, 0.35, 0.5); if (hit && hit.depth > 0.25) return false;
  // route (in the car's frame: +x is the driver's side, +z the front) so we never walk through the car
  const c = Math.cos(v.heading), sn = Math.sin(v.heading), dx = p.pos.x - v.pos.x, dz = p.pos.z - v.pos.z;
  const lx = dx * c - dz * sn, lz = dx * sn + dz * c, hw = t.W / 2 + 0.95, hl = t.L / 2 + 0.95, sz = d.zf - d.dl - 0.2;
  const way = [];
  if (lx < t.W / 2 + 0.25) {
    const zc = Math.abs(lz) > t.L / 2 + 0.2 ? Math.sign(lz) * hl : (lz > sz ? hl : -hl);
    if (lx < -t.W / 2 + 0.3 || Math.abs(lz) <= t.L / 2 + 0.2) way.push([-hw, zc]);
    way.push([hw, zc]);
  }
  way.push([t.W / 2 + 0.72, sz]);
  p.entering = { v, t: 0, phase: 'run', lockBreak: copCarLocked(v), way, wi: 0, runT: 0, seat: carLocal(v, t.W / 2 - 0.45, d.zf - d.dl * 0.55, new V3()), handle: carLocal(v, t.W / 2 + 0.05, d.zf - d.dl + 0.18, new V3()) };
  return true;
}
function stepEnter(dt) {
  const p = player, h = p.human, E = p.entering, v = E.v;
  if (v.dead || game.state !== 'play') { p.entering = null; return; }
  v.vel.set(0, 0); v.throttle = 0; if (v.driver === 'ai' && v.ai) v.brake = 1;
  if (E.phase === 'break') { updateBreakIn(dt); return; }
  if (E.phase === 'run') {
    E.runT += dt;
    if (dist2(p.pos.x, p.pos.z, v.pos.x, v.pos.z) > 15 * 15 || E.runT > 6) { p.entering = null; return; }
    const w = E.way[E.wi], tg = carLocal(v, w[0], w[1], _av.a), dx = tg.x - p.pos.x, dz = tg.z - p.pos.z, L = Math.hypot(dx, dz);
    const last = E.wi === E.way.length - 1, spd = last && L < 1.6 ? Math.max(2.2, L * 3.2) : 6.4;
    if (L < (last ? 0.12 : 0.45)) { if (last) { E.spot = tg.clone(); p.vel.set(0, 0, 0); if (E.lockBreak && copCarLocked(v)) { E.phase = 'break'; E.bt = 0; E.hits = -1; E.hp = p.health; } else { E.phase = 'door'; E.t = 0.3; } } else E.wi++; }
    else {
      const st = Math.min(L, spd * dt); p.vel.set(dx / L * spd, 0, dz / L * spd);
      p.pos.x += dx / L * st; p.pos.z += dz / L * st; collideCircle(p.pos, 0.38, p.pos.y + 0.1);
      p.pos.y = surfaceAt(p.pos.x, p.pos.z, p.pos.y + 0.5); p.onGround = true;
      p.heading = lerpAngle(p.heading, Math.atan2(dx, dz), 1 - Math.exp(-14 * dt));
      h.g.position.copy(p.pos); h.g.rotation.y = p.heading; h.animate(spd, dt);
      p.stats.dist += st;
      return;
    }
  }
  E.t += dt; const t = E.t;
  // reach, pull the door open, climb in
  if (t > 0.78) { const k = smooth(0.78, 1.05, t); p.pos.lerpVectors(E.spot, E.seat, k); }
  p.pos.y = groundAt(p.pos.x, p.pos.z);
  const face = t < 0.78 ? Math.atan2(E.handle.x - p.pos.x, E.handle.z - p.pos.z) : v.heading;
  p.heading = lerpAngle(p.heading, face, 1 - Math.exp(-14 * dt));
  h.g.position.copy(p.pos); h.g.rotation.y = p.heading;
  h.animate(t < 0.3 ? 3 : 0, dt);
  const reach = smooth(0.18, 0.4, t), pull = smooth(0.42, 0.7, t), inK = smooth(0.78, 1.05, t);
  h.armR.rotation.set(-1.15 * reach + 0.55 * pull - 0.3 * inK, 0.3 * reach, -0.15 * reach);
  h.foreR.rotation.set(-0.25 - 0.9 * pull, 0, 0);
  h.chest.rotation.y = -0.25 * pull; h.body.rotation.x = 0.12 * reach - 0.05 * pull + 0.15 * inK;
  h.legL.rotation.x = -0.9 * inK; h.kneeL.rotation.x = 1.0 * inK; h.body.position.y = -0.25 * inK;
  if (t > 0.42) { if (!E.opened) { E.opened = true; SFX.door(true); } setDoor(v, pull); }
  if (t >= 1.05) {
    p.entering = null; h.relax(0); h.body.position.y = 0; h.body.rotation.x = 0;
    enterVehicle(v);
    if (p.car === v) { const d = carDoor(v); d.closeT = 0.15; DOORS.add(v); }
    else setDoor(v, 0);
  }
}
function startExitDoor(v, ok) {
  const p = player; if (!ok || p.knockT > 0) return;
  const d = carDoor(v); setDoor(v, 0.85); d.closeT = 0.55; DOORS.add(v);
  const spot = carLocal(v, v.t.W / 2 + 0.75, d.zf - d.dl - 0.25, new V3()); _cp.set(spot.x, 0, spot.z); const hit = collideCircle(_cp, 0.4, 0.5);
  if (!hit || hit.depth < 0.2) { p.pos.set(_cp.x, groundAt(_cp.x, _cp.z), _cp.z); p.heading = v.heading + Math.PI / 2; }
  p.exiting = { t: 0 };
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get startEnter() { return startEnter; }, get startExitDoor() { return startExitDoor; } });

export { stepEnter, updateDoors };

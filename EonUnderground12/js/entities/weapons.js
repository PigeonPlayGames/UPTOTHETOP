// Weapons: original designs, hitscan ballistics, reloads and melee.
import * as THREE from 'three';
import { Kit } from '../world/props.js';
import { propMaterial } from '../render/materials.js';
import { rand, sat } from '../core/util.js';
import { shootGlass } from './damage.js';

export const WEAPONS = {
  fists: { name: 'Fists', slot: 0, dmg: 15, rate: 0.4, range: 1.5, melee: true },
  pistol: { name: 'Kestrel 9', slot: 1, dmg: 26, rate: 0.2, mag: 12, reload: 1.3, spread: 0.012, range: 90, hold: 'pistol', price: 350, ammo: 60, pack: 40, kick: 0.6, snd: 'pistol' },
  smg: { name: 'Stoat SMG', slot: 2, dmg: 17, rate: 0.082, mag: 30, reload: 1.8, spread: 0.028, range: 75, hold: 'pistol', auto: true, price: 1200, ammo: 120, pack: 110, kick: 0.35, snd: 'smg' },
  shotgun: { name: 'Drake Pump', slot: 3, dmg: 15, pellets: 9, rate: 0.85, mag: 6, reload: 2.4, spread: 0.075, range: 32, hold: 'long', price: 1800, ammo: 24, pack: 90, kick: 1.5, snd: 'shotgun' },
  rifle: { name: 'Heron Carbine', slot: 4, dmg: 34, rate: 0.115, mag: 25, reload: 2.1, spread: 0.011, range: 160, hold: 'long', auto: true, price: 3600, ammo: 100, pack: 180, kick: 0.5, snd: 'rifle' },
};
const geo = {}; let mat = null;
/** Low-poly guns with the grip at the origin and the barrel along +z. */
export function gunMesh(id) {
  if (id === 'fists') return null; mat ??= propMaterial({ roughness: 0.38, metalness: 0.7 }, 'gun'); const D = 0x1b1d20, G = 0x3a3e43, B = 0x5a3a22;
  if (!geo[id]) { const k = new Kit(); if (id === 'pistol') k.box(0.03, 0.105, 0.042, D, 0, -0.05, -0.005, 0.2).box(0.03, 0.036, 0.19, G, 0, 0.022, 0.055).box(0.022, 0.02, 0.15, D, 0, -0.004, 0.05).box(0.006, 0.01, 0.008, D, 0, 0.044, 0.142); if (id === 'smg') k.box(0.032, 0.1, 0.042, D, 0, -0.05, -0.005, 0.16).box(0.044, 0.062, 0.27, G, 0, 0.026, 0.07).box(0.028, 0.17, 0.036, D, 0, -0.08, 0.1).cyl(0.012, 0.012, 0.13, D, 0, 0.028, 0.26, Math.PI / 2).box(0.02, 0.03, 0.18, D, 0, 0.03, -0.15); if (id === 'shotgun') k.box(0.034, 0.09, 0.044, B, 0, -0.035, -0.02, 0.5).box(0.042, 0.06, 0.24, G, 0, 0.022, 0.08).cyl(0.014, 0.014, 0.56, D, 0, 0.038, 0.46, Math.PI / 2).cyl(0.015, 0.015, 0.42, D, 0, 0.006, 0.4, Math.PI / 2).box(0.046, 0.046, 0.17, B, 0, 0.006, 0.34).box(0.036, 0.075, 0.27, B, 0, -0.01, -0.19, 0.14); if (id === 'rifle') k.box(0.032, 0.095, 0.042, D, 0, -0.05, -0.01, 0.3).box(0.046, 0.075, 0.3, G, 0, 0.02, 0.08).box(0.03, 0.15, 0.052, D, 0, -0.075, 0.13, -0.22).box(0.044, 0.05, 0.24, D, 0, 0.022, 0.34).cyl(0.011, 0.011, 0.24, D, 0, 0.026, 0.55, Math.PI / 2).box(0.034, 0.085, 0.2, D, 0, -0.002, -0.17).box(0.03, 0.04, 0.1, D, 0, 0.082, 0.07); geo[id] = k.geometry(); }
  const m = new THREE.Mesh(geo[id], mat); m.castShadow = true; m.userData.muzzle = new THREE.Vector3(0, 0.03, { pistol: 0.16, smg: 0.33, shotgun: 0.75, rifle: 0.68 }[id]); return m;
}
const v = new THREE.Vector3(), dir = new THREE.Vector3(), o2 = new THREE.Vector3();
/** Ray against people: head, body and legs as spheres and capsules. */
function rayPerson(e, o, d, max) {
  const r = e.root.position; const dx = r.x - o.x, dz = r.z - o.z, t0 = dx * d.x + dz * d.z + (r.y + 1 - o.y) * d.y; if (t0 < -1 || t0 > max + 1) return null; let best = null; const h = e.crouched ? 0.7 : 1;
  for (const [y, rad, zone] of [[1.66 * h, 0.15, 'head'], [1.35 * h, 0.24, 'body'], [1.08 * h, 0.23, 'body'], [0.75 * h, 0.2, 'legs'], [0.35 * h, 0.18, 'legs']]) { const cx = dx, cy = r.y + y - o.y, cz = dz, t = cx * d.x + cy * d.y + cz * d.z, q = cx * cx + cy * cy + cz * cz - t * t; if (t < 0 || q > rad * rad) continue; const th = t - Math.sqrt(rad * rad - q); if (th < max && (!best || th < best.t || zone === 'head')) best = { t: th, zone }; } return best;
}
/** Fire one round (or shell). Returns the nearest thing hit. */
export function fire(g, shooter, w, origin, aim, spreadK = 1) {
  let first = null; for (let p = 0; p < (w.pellets || 1); p++) {
    const s = w.spread * spreadK; dir.copy(aim); dir.x += rand(-s, s); dir.y += rand(-s, s) * 0.8; dir.z += rand(-s, s); dir.normalize(); let best = g.city.raycast(origin, dir, w.range), hit = { type: best < w.range ? 'world' : 'none' }; const nrm = g.city.hitNormal, wall = g.city.hitSolid;
    for (const c of g.vehicles) { if (c === shooter.vehicle) continue; const dd = v.copy(c.pos).sub(origin), al = dd.dot(dir); if (al < -4 || al > best + 4 || dd.lengthSq() - al * al > 30) continue; const lo = c.local(origin, new THREE.Vector3()), ld = dir.clone().applyQuaternion(c.quat.clone().invert()); let t0 = 0, t1 = best, ok = true; for (const [a, b, mn, mx] of [[lo.x, ld.x, -c.spec.W / 2, c.spec.W / 2], [lo.y, ld.y, c.spec.sill, c.spec.H], [lo.z, ld.z, -c.spec.L / 2, c.spec.L / 2]]) { if (Math.abs(b) < 1e-6) { if (a < mn || a > mx) ok = false; continue; } let q0 = (mn - a) / b, q1 = (mx - a) / b; if (q0 > q1) [q0, q1] = [q1, q0]; t0 = Math.max(t0, q0); t1 = Math.min(t1, q1); if (t0 > t1) ok = false; } if (ok && t0 < best && t0 > 0) { best = t0; hit = { type: 'car', car: c, lp: lo.addScaledVector(ld, t0) }; } }
    for (const e of g.targets()) { if (e === shooter || e.dead || e.inCar) continue; const h = rayPerson(e.person, origin, dir, best); if (h) { best = h.t; hit = { type: 'person', e, zone: h.zone }; } }
    const end = o2.copy(origin).addScaledVector(dir, best).clone(); hit.t = best; hit.point = end; if (p < 3) g.fx.tracer(shooter.muzzle || origin, end); const fall = 1 - 0.45 * sat(best / w.range);
    if (hit.type === 'person') { const k = hit.zone === 'head' ? 3 : hit.zone === 'legs' ? 0.7 : 1; hit.e.hurt(w.dmg * fall * k * (shooter.dmgK || 1), shooter, dir, hit.zone); g.fx.blood(end, dir); } else if (hit.type === 'car') { hit.car.damage(w.dmg * fall * 1.5 * (shooter.dmgK || 1), hit.lp, shooter); hit.car.poke = true; if (shootGlass(hit.car, hit.lp, dir)) g.fx.glass(end, 6); else g.fx.sparks(end, 5); g.audio?.impact(end, 0.35, 'metal'); for (const wh of hit.car.wheels) if (Math.abs(hit.lp.z - wh.z) < hit.car.spec.wheelR && hit.lp.y < hit.car.spec.wheelR * 1.7 && Math.sign(hit.lp.x) === Math.sign(wh.x) && !wh.burst && !hit.car.god) { wh.burst = true; g.audio?.impact(end, 0.8, 'pop'); } g.onCarShot(hit.car, shooter); } else if (hit.type === 'world') { if (wall?.kind === 'glass' && g.rooms?.smash(end, shooter)) { if (p < 4) { const o3 = end.clone().addScaledVector(dir, 0.3), on = fire(g, shooter, { ...w, pellets: 1, spread: 0, range: w.range - best }, o3, dir.clone(), 0); if (on.type === 'person') hit = on; } } else if (wall?.kind === 'door' && shooter === g.player) g.indoors?.strike(wall.door, 1.4); if (nrm && end.y > -0.5) { g.fx.dust(end, 3, [0.55, 0.52, 0.48], 0.18); if (Math.random() < 0.4) g.fx.sparks(end, 3); } else g.fx.splash(end, 0.2); g.city.props.near(end.x, end.z, 1.1, (it) => { if (it.kind === 'barrel' && Math.abs(it.y + 0.45 - end.y) < 0.9) { g.physics.knock(it, { x: dir.x * 2, z: dir.z * 2 }); } }); } if (!first || hit.type !== 'world') first = hit;
    if (shooter === g.player) g.rooms?.shot(origin, dir, best);
    // barrels stop bullets too
    g.city.props.near(origin.x + dir.x * Math.min(best, 12), origin.z + dir.z * Math.min(best, 12), 13, (it) => { if (it.kind !== 'barrel') return; const bx = it.x - origin.x, bz = it.z - origin.z, t = bx * dir.x + bz * dir.z; if (t < 0 || t > best) return; const y = origin.y + dir.y * t - it.y; if (y > 0 && y < 0.95 && Math.hypot(bx - dir.x * t, bz - dir.z * t) < 0.34) g.physics.knock(it, { x: dir.x * 3, z: dir.z * 3 }); });
  } return first;
}

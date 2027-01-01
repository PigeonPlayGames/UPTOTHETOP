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
  rifle: { name: 'Heron Carbine', slot: 4, dmg: 34, rate: 0.115, mag: 25, reload: 2.1, spread: 0.011, range: 160, hold: 'long', auto: true, price: 3600, ammo: 100, pack: 180, kick: 0.5, snd: 'rifle', zoom: 1.3 },
};
const geo = {}; let mat = null;
/** A side view cut out of metal or wood. points: [forward, up]; w: thickness; b: how far the edges are rounded off. */
const cut = (k, col, points, w, b = 0.0025, x = 0) => { const g = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y))), { depth: w - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 4 }); g.translate(0, 0, b - w / 2); g.rotateY(-Math.PI / 2); return k.add(g, col, [x, 0, 0]); };
const tube = (k, r, z0, z1, col, y = 0, x = 0, r2 = r, seg = 14) => k.cyl(r, r2, z1 - z0, col, x, y, (z0 + z1) / 2, Math.PI / 2, 0, 0, seg);
const STEEL = 0x4a4f55, DARK = 0x1c1e21, POLY = 0x24272b, EDGE = 0x70767d, WOOD = 0x6b4226, HOLE = 0x050506;
/** Trigger, guard and grip: the same hand fits all four. */
const grip = (k, col = POLY, w = 0.029) => {
  cut(k, col, [[-0.037, 0.008], [0.017, 0.008], [0.013, -0.02], [0.002, -0.056], [-0.011, -0.1], [-0.062, -0.1], [-0.055, -0.056], [-0.047, -0.016]], w, 0.005); for (let i = 0; i < 6; i++) k.box(w + 0.0012, 0.0024, 0.03, DARK, 0, -0.03 - i * 0.0095, -0.026 - i * 0.0029, -0.27);
  k.box(0.009, 0.004, 0.05, col, 0, -0.035, 0.036).box(0.009, 0.034, 0.004, col, 0, -0.018, 0.061).box(0.006, 0.02, 0.0045, STEEL, 0, -0.016, 0.034, -0.25);
};
const MAKE = {
  pistol(k, m) {
    grip(k); cut(k, POLY, [[-0.05, 0.012], [0.14, 0.012], [0.14, -0.003], [0.07, -0.008], [0.02, -0.004], [-0.04, 0.0]], 0.025).box(0.03, 0.008, 0.054, DARK, 0, -0.103, -0.037, -0.05).box(0.004, 0.014, 0.007, EDGE, 0, 0.022, -0.05, -0.4).box(0.0265, 0.006, 0.014, STEEL, 0, 0.004, 0.02);
    cut(m, STEEL, [[-0.046, 0.011], [0.146, 0.011], [0.151, 0.017], [0.151, 0.036], [0.144, 0.042], [-0.041, 0.042], [-0.046, 0.036]], 0.0265, 0.0035); for (let i = 0; i < 7; i++) m.box(0.0274, 0.021, 0.0018, DARK, 0, 0.026, -0.039 + i * 0.0044); m.box(0.0272, 0.011, 0.034, EDGE, -0.0004, 0.034, 0.047).box(0.0035, 0.007, 0.008, DARK, 0, 0.044, 0.138); for (const x of [-0.0072, 0.0072]) m.box(0.0052, 0.007, 0.006, DARK, x, 0.0445, -0.036); tube(m, 0.0068, 0.146, 0.153, STEEL, 0.028); tube(m, 0.0046, 0.15, 0.1535, HOLE, 0.028);
  },
  smg(k) {
    grip(k); cut(k, STEEL, [[-0.1, 0.004], [-0.09, -0.004], [0.2, -0.004], [0.212, 0.008], [0.212, 0.05], [0.2, 0.058], [-0.092, 0.058], [-0.1, 0.05]], 0.042, 0.004); cut(k, POLY, [[0.078, -0.002], [0.128, -0.002], [0.13, -0.05], [0.074, -0.05]], 0.034, 0.003); cut(k, DARK, [[0.083, -0.045], [0.122, -0.045], [0.127, -0.12], [0.139, -0.185], [0.1, -0.19], [0.088, -0.12]], 0.023, 0.003);
    tube(k, 0.019, 0.205, 0.292, POLY, 0.03); for (const z of [0.226, 0.25, 0.274]) k.box(0.0395, 0.012, 0.012, HOLE, 0, 0.03, z).box(0.012, 0.0395, 0.012, HOLE, 0, 0.03, z); tube(k, 0.0105, 0.29, 0.332, STEEL, 0.03); tube(k, 0.0062, 0.33, 0.3335, HOLE, 0.03); k.box(0.0425, 0.014, 0.055, EDGE, -0.0006, 0.04, 0.06).box(0.018, 0.006, 0.26, DARK, 0, 0.061, 0.055); for (let i = 0; i < 12; i++) k.box(0.021, 0.004, 0.009, DARK, 0, 0.0655, -0.06 + i * 0.021); k.box(0.012, 0.02, 0.006, DARK, 0, 0.074, 0.19).box(0.02, 0.018, 0.008, DARK, 0, 0.073, -0.05);
    for (const x of [-0.015, 0.015]) tube(k, 0.0046, -0.255, -0.095, STEEL, 0.034, x); cut(k, DARK, [[-0.268, 0.055], [-0.252, 0.055], [-0.252, -0.035], [-0.268, -0.04]], 0.04, 0.004);
  },
  shotgun(k, m) {
    cut(k, STEEL, [[-0.075, -0.006], [-0.02, -0.016], [0.165, -0.016], [0.192, -0.004], [0.192, 0.05], [0.18, 0.056], [-0.03, 0.056], [-0.08, 0.034]], 0.038, 0.004); cut(k, WOOD, [[-0.072, 0.034], [-0.03, 0.0], [0.004, -0.004], [-0.004, -0.028], [-0.045, -0.06], [-0.09, -0.052], [-0.15, -0.034], [-0.33, -0.082], [-0.335, 0.01], [-0.17, 0.016], [-0.105, 0.026]], 0.034, 0.008); cut(k, DARK, [[-0.33, 0.01], [-0.348, 0.009], [-0.344, -0.085], [-0.328, -0.082]], 0.035, 0.004);
    k.box(0.009, 0.004, 0.056, DARK, 0, -0.044, 0.036).box(0.009, 0.03, 0.004, DARK, 0, -0.03, 0.063).box(0.006, 0.02, 0.0045, EDGE, 0, -0.027, 0.032, -0.25).box(0.0386, 0.016, 0.062, EDGE, -0.0006, 0.036, 0.085); tube(k, 0.0122, 0.185, 0.752, STEEL, 0.041); tube(k, 0.0092, 0.75, 0.7535, HOLE, 0.041); tube(k, 0.0128, 0.185, 0.64, DARK, 0.011); tube(k, 0.0145, 0.63, 0.655, STEEL, 0.011); k.box(0.012, 0.04, 0.012, STEEL, 0, 0.026, 0.6).ball(0.0036, 0xd8b45a, 0, 0.056, 0.742); k.box(0.007, 0.004, 0.55, DARK, 0, 0.0545, 0.46);
    tube(m, 0.0225, 0.29, 0.46, WOOD, 0.009, 0, 0.0225, 16); for (let i = 0; i < 9; i++) tube(m, 0.0238, 0.302 + i * 0.0175, 0.309 + i * 0.0175, 0x57351e, 0.009, 0, 0.0238, 16);
  },
  rifle(k) {
    grip(k); cut(k, STEEL, [[-0.084, 0.012], [-0.07, -0.004], [0.05, -0.008], [0.064, -0.02], [0.15, -0.024], [0.158, 0.0], [0.196, 0.006], [0.196, 0.05], [0.186, 0.055], [-0.078, 0.055], [-0.084, 0.048]], 0.036, 0.004); cut(k, DARK, [[0.076, -0.018], [0.138, -0.018], [0.148, -0.08], [0.168, -0.15], [0.112, -0.166], [0.093, -0.09]], 0.024, 0.003); for (const y of [-0.05, -0.08, -0.11]) k.box(0.0252, 0.003, 0.05, POLY, 0, y, 0.108 - (y + 0.05) * 0.28, 0.12);
    cut(k, POLY, [[0.196, 0.003], [0.45, 0.008], [0.456, 0.014], [0.456, 0.044], [0.45, 0.05], [0.196, 0.053]], 0.044, 0.006); for (let i = 0; i < 5; i++) k.box(0.0452, 0.01, 0.028, HOLE, 0, 0.029, 0.23 + i * 0.046); k.box(0.019, 0.007, 0.5, DARK, 0, 0.0575, 0.19); for (let i = 0; i < 20; i++) k.box(0.022, 0.0045, 0.0105, DARK, 0, 0.0625, -0.048 + i * 0.0248);
    tube(k, 0.0085, 0.45, 0.625, STEEL, 0.03); tube(k, 0.0122, 0.618, 0.682, DARK, 0.03); for (const a of [0, 1.05, 2.1]) k.box(0.0255, 0.003, 0.034, HOLE, 0, 0.03, 0.655, 0, 0, a); tube(k, 0.0058, 0.68, 0.6835, HOLE, 0.03); k.box(0.0365, 0.014, 0.05, EDGE, -0.0006, 0.036, 0.075).box(0.03, 0.007, 0.012, DARK, 0, 0.046, -0.086);
    tube(k, 0.0145, -0.2, -0.082, STEEL, 0.03); cut(k, POLY, [[-0.13, 0.052], [-0.3, 0.056], [-0.31, 0.05], [-0.316, -0.076], [-0.292, -0.08], [-0.236, -0.01], [-0.13, 0.006]], 0.034, 0.005); cut(k, DARK, [[-0.31, 0.052], [-0.324, 0.05], [-0.328, -0.078], [-0.314, -0.078]], 0.036, 0.004);
    k.box(0.026, 0.014, 0.05, DARK, 0, 0.069, 0.04); tube(k, 0.0185, -0.02, 0.085, DARK, 0.09); tube(k, 0.0215, 0.07, 0.092, POLY, 0.09); tube(k, 0.0215, -0.03, -0.012, POLY, 0.09); tube(k, 0.0165, 0.091, 0.0932, 0x27466b, 0.09); tube(k, 0.0165, -0.0312, -0.029, 0x10233a, 0.09); k.box(0.012, 0.012, 0.012, POLY, 0, 0.112, 0.03).box(0.012, 0.012, 0.012, POLY, -0.022, 0.09, 0.03).box(0.006, 0.026, 0.008, DARK, 0, 0.073, 0.436);
  },
};
/** The four guns, with the grip at the origin and the barrel along +z. The slide or pump is a part of its own, so it can move. */
export function gunMesh(id) {
  if (id === 'fists') return null; mat ??= propMaterial({ roughness: 0.42, metalness: 0.55 }, 'gun'); if (!geo[id]) { const k = new Kit(), m = new Kit(); MAKE[id](k, m); geo[id] = [k.geometry(), m.p.length ? m.geometry() : null]; }
  const [a, b] = geo[id], o = new THREE.Mesh(a, mat); o.castShadow = true; o.userData.muzzle = new THREE.Vector3(0, { pistol: 0.028, smg: 0.03, shotgun: 0.041, rifle: 0.03 }[id], { pistol: 0.16, smg: 0.34, shotgun: 0.76, rifle: 0.69 }[id]); if (b) { const s = (o.userData.slide = new THREE.Mesh(b, mat)); s.castShadow = true; o.add(s); } return o;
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

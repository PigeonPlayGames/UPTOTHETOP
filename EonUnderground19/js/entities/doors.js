// Car doors that open, and everybody getting in and out through them: Cal, drivers, police, paramedics and firefighters.
import * as THREE from 'three';
import { carMaterial, carGlassMaterial } from '../render/materials.js';
import { ownGlass } from './damage.js';
import { clamp, damp, lerp, sat, smooth, wrapAngle, dampAngle } from '../core/util.js';

const V = () => new THREE.Vector3(), v = V(), v2 = V(), v3 = V(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
/** Outline of the front door of each car, seen from the side: [along, up] in metres, starting at the bottom rear corner. `belt` is where the window starts. */
const saloon = { belt: 0.96, p: [[-0.365, 0.27], [0.98, 0.285], [1.03, 0.62], [1.0, 0.985], [0.72, 1.152], [0.38, 1.3], [-0.05, 1.38], [-0.365, 1.386]] };
const OUTLINE = {
  marlow: saloon, taxi: saloon, police: saloon,
  wren: { belt: 0.97, p: [[-0.355, 0.27], [0.93, 0.28], [0.98, 0.6], [0.94, 0.995], [0.66, 1.166], [0.34, 1.315], [-0.1, 1.398], [-0.355, 1.4]] },
  vesper: { belt: 0.89, p: [[-0.68, 0.23], [0.62, 0.24], [0.7, 0.55], [0.62, 0.895], [0.34, 1.045], [0.02, 1.17], [-0.4, 1.23], [-0.8, 1.202], [-0.8, 0.5]] },
  stiletto: { belt: 0.79, p: [[-0.36, 0.2], [0.74, 0.22], [1.0, 0.81], [0.7, 0.93], [0.26, 1.05], [-0.1, 1.085], [-0.47, 1.052], [-0.5, 0.5]] },
  moorland: { belt: 1.12, p: [[-0.265, 0.41], [1.05, 0.42], [1.1, 0.75], [1.06, 1.15], [0.76, 1.378], [0.44, 1.583], [0.04, 1.684], [-0.265, 1.695]] },
  haulier: { belt: 1.14, p: [[0.29, 0.38], [1.36, 0.4], [1.62, 0.7], [1.62, 1.19], [1.3, 1.522], [1.02, 1.82], [0.88, 1.94], [0.29, 1.96]] },
  tor: { belt: 1.14, p: [[0.075, 0.46], [1.26, 0.47], [1.32, 0.8], [1.27, 1.185], [0.96, 1.418], [0.66, 1.618], [0.28, 1.718], [0.075, 1.724]] },
  drayman: { belt: 1.38, p: [[-0.42, 0.96], [0.92, 0.98], [0.9, 1.4], [0.84, 1.98], [0.7, 2.33], [-0.42, 2.34]] },
  ambulance: { belt: 1.14, p: [[-1.01, 0.38], [0.06, 0.4], [0.32, 0.7], [0.32, 1.19], [0, 1.522], [-0.28, 1.82], [-0.42, 1.94], [-1.01, 1.96]] },
  engine: { belt: 1.46, p: [[0.07, 0.6], [0.98, 0.9], [1.44, 1.06], [1.42, 1.5], [1.36, 2.1], [1.2, 2.53], [0.07, 2.54]] },
};
const kits = {};
/** Measure the bodywork once per model: how thick the door is, where its hinge goes, and the edges that show when it is open. */
function kit(c) {
  const id = c.id; if (kits[id] !== undefined) return kits[id]; const o = OUTLINE[id], geo = c.vis.geo?.body; if (!o || !geo) return (kits[id] = null);
  const sh = c.spec.artShift || 0, p = o.p.map(([z, y]) => [z + sh, y]), P = geo.attributes.position, S = geo.attributes.aSurf, I = geo.index, zs = p.map((e) => e[0]), ys = p.map((e) => e[1]), z0 = Math.min(...zs), z1 = Math.max(...zs), y0 = Math.min(...ys), y1 = Math.max(...ys), tri = [];
  const n = I ? I.count : P.count, at = (i) => (I ? I.getX(i) : i); for (let i = 0; i < n; i += 3) { const a = at(i), b = at(i + 1), d = at(i + 2), T = [a, b, d].map((k) => [P.getZ(k), P.getY(k), P.getX(k)]); if (T.some((e) => e[2] < 0.15) || T.every((e) => e[0] < z0 - 0.05) || T.every((e) => e[0] > z1 + 0.05) || T.every((e) => e[1] < y0 - 0.05) || T.every((e) => e[1] > y1 + 0.05)) continue; tri.push([T, Math.round(S.getW(a) * 16)]); }
  /** Everything a line from the side goes through at this spot, outermost first. */
  const hits = (z, y, skin) => { const out = []; for (const [[a, b, d], s] of tri) { if (skin && s < 12) continue; const D = (b[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b[1] - a[1]); if (Math.abs(D) < 1e-9) continue; const u = ((z - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (y - a[1])) / D, w = ((b[0] - a[0]) * (y - a[1]) - (z - a[0]) * (b[1] - a[1])) / D; if (u < -0.001 || w < -0.001 || u + w > 1.001) continue; out.push(a[2] + (b[2] - a[2]) * u + (d[2] - a[2]) * w); } return out.sort((a, b) => b - a); };
  const cz = zs.reduce((a, b) => a + b, 0) / p.length, skin = (z, y) => { for (let k = 0; k < 6; k++) { const h = hits(lerp(z, cz, k * 0.02), lerp(y, o.belt, k * 0.02), true); if (h.length) return h[0]; } return c.spec.W / 2 - 0.05; };
  const zm = lerp(z0, z1, 0.45), sb = skin(zm, o.belt - 0.03), card = [y0 + 0.14, o.belt - 0.12].map((y) => { const s = skin(zm, y); return hits(zm, y).find((x) => x < s - 0.05 && x > s - 0.3) ?? s - 0.14; }), xb = Math.min(...card, sb - 0.09) - 0.008, xt = skin(zm, y1 - 0.03) - 0.055, lean = Math.max(0, (xb - xt) / (y1 - o.belt)), inner = (y) => xb - Math.max(0, y - o.belt) * lean;
  // the edges: painted metal outside, dark trim inside; once facing into the opening and once facing out of the door
  const strip = (dir) => { const pos = [], nor = [], col = [], sf = [], ix = []; p.forEach((a, i) => { const b = p[(i + 1) % p.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.round(len / 0.07)), nz = (-(b[1] - a[1]) / len) * dir, ny = ((b[0] - a[0]) / len) * dir, base = pos.length / 3; let gap = true; for (let k = 0; k <= m; k++) { const z = lerp(a[0], b[0], k / m), y = lerp(a[1], b[1], k / m), xo = skin(z, y) - 0.003, xi = Math.min(xo - 0.02, inner(y) - 0.004); for (const [x, paint] of [[xo, 1], [lerp(xo, xi, 0.4), 1], [lerp(xo, xi, 0.4), 0], [xi, 0]]) { pos.push(x, y, z); nor.push(0, ny, nz); const g = paint ? 0.75 : 0.16; col.push(g, g, g, 0.62); sf.push(paint ? 0.35 : 0.8, 0, paint, 0); } const bare = [c.spec.zf, c.spec.zr].some((w) => Math.hypot(z - w, y - c.spec.wheelR) < (c.spec.Ra || 0) - 0.01) || !hits(z, y, true).length, was = gap; gap = bare; if (k && !was && !bare) for (const j of [0, 2]) { const u = base + (k - 1) * 4 + j, w = base + k * 4 + j; if (dir > 0) ix.push(u, w, u + 1, w, w + 1, u + 1); else ix.push(u, u + 1, w, w, u + 1, w + 1); } } });
    if (dir > 0) for (let i = 1; i < p.length - 1 && p[i][1] < o.belt - 0.05; i++) { const [a, b] = [p[i], p[i + 1]], n = pos.length / 3, X = xb + 0.03, l = Math.hypot(b[0] - a[0], b[1] - a[1]); for (const [x, e] of [[-X, a], [X, a], [X, b], [-X, b]]) { pos.push(x, Math.min(e[1], o.belt), e[0] - 0.012); nor.push(0, (b[0] - a[0]) / l, -(b[1] - a[1]) / l); col.push(0.17, 0.17, 0.18, 0.5); sf.push(0.9, 0, 0, 0); } ix.push(n, n + 2, n + 1, n, n + 3, n + 2); } /* the panel by the driver's feet */ const g = new THREE.BufferGeometry(), A = (k, l, s) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(l), s)); A('position', pos, 3); A('normal', nor, 3); A('aCol', col, 4); A('aSurf', sf, 4); A('aUv', new Array((pos.length / 3) * 2).fill(0), 2); A('aHurt', Array.from({ length: (pos.length / 3) * 2 }, (_, i) => (i % 2 ? 0 : -1)), 2); g.setIndex(ix); return g; };
  const flip = (g) => { const h = g.clone(), a = h.attributes.position, b = h.attributes.normal, i = h.index; for (let k = 0; k < a.count; k++) a.setX(k, -a.getX(k)); void b; for (let k = 0; k < i.count; k += 3) { const t = i.getX(k); i.setX(k, i.getX(k + 1)); i.setX(k + 1, t); } return h; };
  const jamb = strip(1), edge = strip(-1), hz = Math.max(...p.filter((e) => e[1] < o.belt + 0.1).map((e) => e[0])) - 0.02, most = Math.max(...[0.3, 0.5, 0.7].map((k) => skin(zm, lerp(y0, o.belt, k))));
  return (kits[id] = { p: Array.from({ length: 9 }, (_, i) => new THREE.Vector2(...p[Math.min(i, p.length - 1)])), x: new THREE.Vector4(o.belt, xb, lean, most + 0.035), hx: skin(hz - 0.03, lerp(y0, o.belt, 0.5)) - 0.03, hz, len: z1 - z0, jamb: { [1]: jamb, [-1]: flip(jamb) }, edge: { [1]: edge, [-1]: flip(edge) } });
}
export const hasDoors = (c) => !c.spec.bike && !!OUTLINE[c.id];
/** Ask for a door to be opened or shut. It swings over the next moments; `side` is -1 for the driver's. */
export function door(c, side, open) {
  if (!hasDoors(c)) { if (!c.spec.bike && !open) c.g.audio?.door(c.pos); return; } const d = ((c.doors ??= {})[side] ??= { k: 0, v: 0, want: 0 }); if (open && !d.want) c.g.audio?.latch(c.pos); d.want = open ? 1 : 0; d.t = c.g.time;
}
export const doorOpen = (c, side) => (hasDoors(c) ? c.doors?.[side]?.k ?? 0 : 1);
/** Where an open door stands, on the ground plane: from its hinge to its far edge. */
export function doorLine(c, side, out) {
  const k = c.doors?.[side]?.k || 0; if (k < 0.3) return null; const K = kit(c); if (!K) return null; const a = 1.12 * k, x0 = side * K.hx, x1 = side * (K.hx + Math.sin(a) * K.len), z1 = K.hz - Math.cos(a) * K.len, fx = c.fwd.x, fz = c.fwd.z;
  out[0] = c.pos.x + fz * x0 + fx * K.hz; out[1] = c.pos.z - fx * x0 + fz * K.hz; out[2] = c.pos.x + fz * x1 + fx * z1; out[3] = c.pos.z - fx * x1 + fz * z1; return out;
}
const scrap = (d) => { d.hinge?.removeFromParent(); d.jamb?.removeFromParent(); d.mat?.dispose(); d.glassMat?.dispose(); };
/** Once a frame for a car with a door on the move. */
export function swing(c, dt) {
  const K = kit(c), vis = c.vis; let any = false, sides = []; for (const s of [-1, 1]) {
    const d = c.doors[s]; if (!d) continue; if (d.want && c.speed > 2.5 && c.g.time - d.t > 0.4) d.want = 0; const was = d.k, w = d.want ? 1 : 0; d.v = damp(d.v, (w - d.k) * (w ? 9 : 11), 12, dt); d.k = clamp(d.k + d.v * dt, 0, 1.04); if (!w && d.k < 0.035) { d.k = 0; if (was > 0) c.g.audio?.shut(c.pos); }
    if (!d.k && !w) { scrap(d); delete c.doors[s]; continue; } any = true; if (!K || !c.near || c.dead) { if (d.hinge) d.hinge.visible = d.jamb.visible = false; continue; } sides.push(s);
    if (!d.hinge) { // draw the door by itself, turning about its front edge
      const m = (d.mat = carMaterial(0xffffff, vis.art, c.spec)), u = m.userData.u; for (const k in vis.u) if (k !== 'uDoor') u[k] = vis.u[k]; u.uDoor.value.set(-1, s, K.len + 0.1, 0); const gm = (d.glassMat = carGlassMaterial(c.id, vis.art, true)), gu = gm.userData.u, own = ownGlass(c); gu.uCrk = own.uCrk; gu.uGone = own.uGone; gu.uFrost = own.uFrost; gu.uPost = own.uPost; gu.uDoor.value.copy(u.uDoor.value);
      for (const e of [vis.u, gu]) { e.uDoorX.value.copy(K.x); e.uDoorP.value.forEach((o, i) => o.copy(K.p[i])); } const H = (d.hinge = new THREE.Group()), B = (d.body = new THREE.Mesh(vis.body.geometry, m)), G = (d.glass = new THREE.Mesh(vis.glass.geometry, gm)), E = new THREE.Mesh(K.edge[s], m), J = (d.jamb = new THREE.Mesh(K.jamb[s], vis.mat)); G.renderOrder = 8; H.position.set(s * K.hx, 0, K.hz); for (const o of [B, G, E]) { o.position.set(-s * K.hx, 0, -K.hz); H.add(o); } vis.cab.add(H, J);
    }
    d.hinge.visible = true; d.hinge.rotation.y = -s * 1.12 * d.k; d.jamb.visible = true; if (d.body.geometry !== vis.body.geometry) d.body.geometry = vis.body.geometry; if (d.glass.geometry !== vis.glass.geometry) d.glass.geometry = vis.glass.geometry; d.glass.visible = vis.glass.visible;
  }
  const cut = K && sides.length && c.near && !c.dead ? 1 : 0, side = sides.length > 1 ? 0 : sides[0] || 1; vis.u.uDoor.value.set(cut, side, K ? K.len + 0.1 : 9, 0);
  if (c.glassOwn || cut) { const gu = ownGlass(c); gu.uDoor.value.copy(vis.u.uDoor.value); if (cut) { gu.uDoorX.value.copy(K.x); gu.uDoorP.value.forEach((o, i) => o.copy(K.p[i])); } } if (!any) c.doors = null;
}
/** The car is going away. */
export function dropDoors(c) { for (const s in c.doors) scrap(c.doors[s]); c.doors = null; }

// ---- in and out -----------------------------------------------------------------------------------------
/** The seat on this side of the car. */
export const seatOf = (c, side) => { const s = c.spec.seat; return [s[0] ? Math.abs(s[0]) * side : 0, s[1] - 0.52, s[2]]; };
/** Where somebody stands to get in: beside the seat, clear of the open door. */
export function stand(c, side, out, far = 0) { const s = c.spec; return c.world(side * (s.W / 2 + 0.42 + far), 0.2, seatOf(c, side)[2] - 0.16, out); }
/** Put a body part of the way between the road (0) and the seat (1), ducking under the roof. Returns true while it should be sitting. */
export function perch(a, c, side, k, from = side, stance = 1) {
  const s = seatOf(c, side), e = smooth(0, 1, k), g = a.g.city; v.set(from * (c.spec.W / 2 + 0.42), 0, s[2] - 0.16); c.world(v.x, 0.2, v.z, v2); const gy = g.ground(v2.x, v2.z); v2.y = gy; v3.set(s[0], s[1], s[2]); c.world(v3.x, v3.y, v3.z, v3); const p = a.root.position; p.lerpVectors(v2, v3, e); p.y = lerp(gy, v3.y, smooth(0.12, 0.8, k)); // a foot in first, then up on to the seat
  const turn = -from * 1.5708 * stance, h = turn * (1 - smooth(0.25, 0.95, k)); q.setFromAxisAngle(Y, c.heading + h); q.slerp(q2.copy(c.quat), smooth(0.7, 1, k)); a.root.quaternion.copy(q); if (k > 0 && k < 1) a.root.quaternion.multiply(q2.setFromAxisAngle(Z, -from * stance * Math.sin(k * Math.PI) * (c.spec.H < 1.9 ? 0.34 : 0.12) * Math.cos(h))); a.heading = c.heading + h; a.root.updateMatrixWorld(true); return k > 0.42;
}
/** Somebody other than Cal walks to a car and gets in. `then` runs once they are sitting and the door is shutting. */
export function getIn(a, c, side, then) {
  let k = -1, t = 0; a.speed = 0; a.act = (dt) => { t += dt; if (c.gone || c.dead || c.speed > 4) { upright(a); return false; } if (k < 0) { stand(c, side, v); const dx = v.x - a.pos.x, dz = v.z - a.pos.z, d = Math.hypot(dx, dz), m = Math.min(d, 1.4 * dt); if (d > 0.04 && t < 1.2) { a.pos.x += (dx / d) * m; a.pos.z += (dz / d) * m; } a.heading = dampAngle(a.heading, c.heading - side * 1.5708, 9, dt); a.root.rotation.set(0, a.heading, 0); if (t > 0.1) door(c, side, true); if (!a.person.reach && t < 0.2) a.person.reach = { k: 'ring', t: 0.2 }; a.person.animate(dt, { move: d > 0.06 && t < 1.2 ? 'walk' : 'idle', speed: d > 0.06 ? 0.9 : 0 }); if (doorOpen(c, side) > 0.75 && t > 0.45) k = 0; return true; }
    k = Math.min(1, k + dt / 0.75); const sit = perch(a, c, side, k); a.person.animate(dt, sit ? { move: 'drive', steer: 0 } : { move: 'idle', speed: 0, crouch: k > 0.08 }); if (k < 1) return true; door(c, side, false); then?.(); return false; };
}
/** Somebody in a car opens the door, climbs out and shuts it behind them. */
export function getOut(a, c, side, then, { leave = false, wait = 0 } = {}) {
  let k = 1, t = -wait; perch(a, c, side, 1); a.act = (dt) => { t += dt; if (c.gone) { upright(a); return false; } if (t < 0) { perch(a, c, side, 1); a.person.animate(dt, { move: 'drive', steer: 0 }); return true; } door(c, side, true); if (doorOpen(c, side) > 0.6) k = Math.max(0, k - dt / 0.7); const sit = perch(a, c, side, k, side, -1); a.person.animate(dt, sit ? { move: 'drive', steer: 0 } : { move: 'idle', speed: 0, crouch: k > 0.12 }); if (k > 0) return true; upright(a); if (!leave) setTimeout(() => door(c, side, false), 420); then?.(); return false; };
}
export function upright(a) { a.root.rotation.set(0, a.heading, 0); a.pos.y = a.g.city.ground(a.pos.x, a.pos.z); a.speed = 0; }

/**
 * One person pulls another out of the driver's seat. Both stay on their feet: a hand on the collar, backwards out
 * of the door, then a shove towards the back of the car. With a gun on them the driver climbs out alone, hands up.
 * Call step(dt) each frame; it returns true when it is over.
 */
export class Haul {
  constructor(g, c, puller, victim, { side = -1, gun = false } = {}) { this.g = g; this.c = c; this.a = puller; this.b = victim; this.side = side; this.gun = gun; this.t = 0; this.k = 1; this.stage = 0; this.start = puller.heading; }
  /** A spot beside the car: metres out from the door and back towards the boot. */
  spot(out, back, o) { const c = this.c; return c.world(this.side * (c.spec.W / 2 + out), 0.2, seatOf(c, this.side)[2] - 0.16 - back, o); }
  put(a, p, h, dt, st) { const ox = a.pos.x, oz = a.pos.z; a.pos.set(p.x, this.g.city.ground(p.x, p.z), p.z); if (a.collideWalls !== false) this.g.city.resolveCircle(a.pos, 0.3, a.pos.y); a.heading = h; a.root.rotation.set(0, h, 0); const dx = a.pos.x - ox, dz = a.pos.z - oz, sp = Math.min(4, Math.hypot(dx, dz) / Math.max(1e-3, dt)); a.speed = damp(a.speed || 0, sp, 14, dt); a.person.animate(dt, { speed: a.speed, dir: a.speed > 0.15 ? wrapAngle(Math.atan2(dx, dz) - h) : 0, move: a.speed > 0.2 ? 'walk' : 'idle', ...st }); }
  step(dt) {
    const { c, a, b, side, gun } = this, t = (this.t += dt), H = c.heading, faceCar = H - side * 1.5708, faceOut = H + side * 1.5708; if (c.gone || c.dead || a.rag || b.rag || a.dead || b.dead) return this.end();
    // the door
    if (t > (gun ? 0.35 : 0.12)) door(c, side, true); const open = doorOpen(c, side); if (t < 0.12 && !a.person.reach) a.person.reach = { k: 'ring', t: 0.2 };
    if (this.stage === 0 && (open > 0.72 || t > 1.2) && t > (gun ? 0.7 : 0.42)) { this.stage = 1; this.t1 = t; if (!gun) { a.g.audio?.grunt(a, 'try', 0.7); } }
    const s1 = this.stage ? t - this.t1 : 0, out = gun ? 0.95 : 0.72, k = this.stage ? 1 - sat(s1 / out) : 1; this.k = k;
    // whoever is in the seat
    if (k > 0) { const sit = perch(b, c, side, k, side, -1); b.person.animate(dt, gun ? { move: k < 0.45 ? 'hands' : 'drive', steer: 0, speed: 0 } : { move: sit ? 'drive' : 'idle', steer: 0, crouch: true, speed: 0 }); if (!gun && s1 > 0.1 && !this.felt) { this.felt = true; b.person.hit(side, 0, 0.7); } }
    else { const s2 = s1 - out, T = gun ? 1.1 : 0.72, e = sat(s2 / T), w = e * (2 - e); if (!this.free) { this.free = true; b.root.rotation.set(0, b.heading, 0); if (!gun) { b.person.hit(0, side, 0.9); a.g.audio?.grunt(b, 'hit', 0.6); } } this.spot(0.42 + w * (gun ? 1.0 : 0.75), w * (gun ? 1.7 : 2.05), v3); const face = Math.atan2(a.pos.x - v3.x, a.pos.z - v3.z); this.bh ??= b.heading; this.bh = dampAngle(this.bh, face, gun ? 5 : 3.5, dt); this.put(b, v3, this.bh, dt, gun ? { move: 'hands' } : { crouch: e < 0.55 }); if (e >= 1) return this.end(); }
    // whoever is doing the pulling
    if (a.isPlayer || !a.dead) { const back = gun ? 0.95 : 0.35 + 0.62 * smooth(0.0, 0.55, s1) - 0.35 * smooth(out + 0.25, out + 0.72, s1), lean = this.stage ? 0 : smooth(0.2, 0.42, t) * 0.12; this.spot(0.42 + (gun ? 0.8 : back - 0.35 - lean), gun ? -0.35 : -0.12, v); const f = Math.atan2(b.root.position.x - v.x, b.root.position.z - v.z), h = dampAngle(a.heading, t < 0.3 ? faceCar : f, 11, dt); v.lerpVectors(v2.copy(a.pos), v, 1 - Math.exp(-13 * dt)); this.put(a, v, h, dt, gun ? { move: 'aim', gun: a.w?.hold, pitch: -0.12 } : { grab: t > 0.3 && s1 < out + 0.35 ? 1 : 0 }); } void faceOut; return false;
  }
  end() { const b = this.b; if (!b.rag) { if (this.k > 0) { stand(this.c, this.side, v); b.pos.x = v.x; b.pos.z = v.z; } b.root.rotation.set(0, b.heading, 0); b.pos.y = this.g.city.ground(b.pos.x, b.pos.z); } this.over = true; return true; }
}

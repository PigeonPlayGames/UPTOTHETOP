// Crash damage. Bodywork folds up smoothly from the point of impact, paint scrapes off, lamps and glass break,
// and buildings keep the marks of whatever drove into them.
import * as THREE from 'three';
import { clamp, sat, rand, smooth, pick } from '../core/util.js';
import { carGlassMaterial, U } from '../render/materials.js';

const V = () => new THREE.Vector3(), a1 = V(), a2 = V(), a3 = V(), q1 = new THREE.Quaternion();
const o = new Float32Array(5), oa = new Float32Array(5), ob = new Float32Array(5);
/** The most a car can fold at one end before the metal meets the tyre. */
const room = (s, front) => clamp((s.L / 2 - Math.abs(front ? s.zf : s.zr) - s.wheelR) * 0.66 + 0.05, 0.13, 0.36);

/**
 * How far one point of the untouched body has moved. Everything is a smooth function of where the point started,
 * so panels bend together and nothing tears: out = x, y, z, crumple, scrape.
 */
function field(c, x, y, z, out, flat = false) {
  out[0] = out[1] = out[2] = out[3] = out[4] = 0; const s0 = c.spec;
  for (const h of c.hits) {
    const s = Math.max(0, x * h.dx + y * h.dy + z * h.dz - h.s0); if (s > h.Lc * 1.25) continue;
    const t = (x - h.x) * h.ax + (z - h.z) * h.az, k0 = h.top ? Math.hypot(x - h.x, z - h.z) : Math.abs(t); if (k0 > h.w * 1.9 && !flat) continue;
    const A = flat ? 1 : Math.exp(-Math.pow(k0 / h.w, 2.6)), B = h.top || flat ? 1 : 1 - smooth(h.y0, h.y1, y) * h.fade, k = h.D * A * B; if (k < 0.001) continue;
    // long, soft waves: the shape of folded sheet steel, never finer than the mesh can carry
    const n1 = Math.sin(x * 7.3 + h.seed) * Math.cos(y * 6.1 - h.seed * 2) + Math.sin(z * 6.7 + h.seed * 3) * 0.6, n2 = Math.sin(x * 15.1 - h.seed) * Math.sin(y * 13.3 + z * 14.2 + h.seed), u = 1 - s / h.Lc, sh = u > 0 ? k * Math.pow(u, 1.55) * (1 + 0.1 * n1 + 0.05 * n2) : 0;
    out[0] += h.dx * sh; out[1] += h.dy * sh; out[2] += h.dz * sh;
    if (h.end) {
      // the bonnet or boot lid hinges up along a crease, and the wings are squeezed outwards
      const r = (s - h.Lc * (0.6 + 0.05 * n1)) / (h.Lc * 0.42), rise = Math.max(0, 1.04 - Math.sqrt(r * r + 0.006)) * k; out[1] += rise * 0.4 * smooth(h.y0 - 0.16, h.y0 + 0.04, y); const sd = x / (s0.W / 2), m = (s - h.Lc * 0.4) / (h.Lc * 0.34); out[0] += sd * Math.abs(sd) * Math.exp(-m * m) * k * 0.2; out[1] -= k * 0.1 * sat(u) * (1 - smooth(0.2, 0.6, y));
    }
    out[3] += sat(k * 7) * sat(1.12 - s / h.Lc); out[4] += h.scr * A * B * (1 - smooth(0.03, 0.2 + h.D * 0.3, s));
  }
}
/** A stiff piece stays flat: it moves and swivels with the panel at its two ends, and sits proud of whatever bulges between them. */
function firm(c, b, x) {
  if (b.of !== c || b.at !== c.dents) {
    b.of = c; b.at = c.dents; b.L ??= new Float32Array(5); b.R ??= new Float32Array(5); const y = (b[1] + b[4]) / 2, z = (b[2] + b[5]) / 2; field(c, b[0], y, z, b.L); field(c, b[3], y, z, b.R); let m = 0;
    for (const u of [0.25, 0.5, 0.75]) for (const v of [0.05, 0.5, 0.95]) { field(c, b[0] + (b[3] - b[0]) * u, b[1] + (b[4] - b[1]) * v, z, ob); m = Math.max(m, Math.abs(b.L[2] + (b.R[2] - b.L[2]) * u) - Math.abs(ob[2])); } m = Math.min(m, 0.07) * (z > 0 ? 1 : -1); b.L[2] += m; b.R[2] += m;
  }
  const u = b[3] - b[0] > 0.02 ? (x - b[0]) / (b[3] - b[0]) : 0; for (let k = 0; k < 5; k++) o[k] = b.L[k] + (b.R[k] - b.L[k]) * u;
}
/** Bend one mesh from its original points. The normals follow the bend, so shared edges stay smooth. */
function bend(c, geo, src, only = null) {
  const P = geo.attributes.position, p = P.array, N = geo.attributes.normal, n = P.count, hurt = geo.attributes.aHurt?.array, Q = src.p, M = src.n, e = 0.02;
  const nd = N && (N.isInterleavedBufferAttribute ? N.data.array : N.array), st = N && (N.isInterleavedBufferAttribute ? N.data.stride : N.itemSize), of = N?.offset || 0, sc = nd instanceof Int8Array ? 127 : 1;
  for (let i = 0; i < n; i++) {
    const j = i * 3; if (only) { const s = Q[j] * only.dx + Q[j + 1] * only.dy + Q[j + 2] * only.dz - only.s0; if (s > only.Lc * 1.3 + 0.25) continue; if (!only.top && !src.big?.[i] && Math.abs((Q[j] - only.x) * only.ax + (Q[j + 2] - only.z) * only.az) > only.w * 1.9 + 0.35) continue; } const r = src.rigid?.[i], x = Q[j], y = Q[j + 1], z = Q[j + 2]; const flat = !!src.big?.[i]; if (r) firm(c, r, x); else field(c, x, y, z, o, flat); if (flat) { o[3] = 0; o[4] *= 0.3; }
    p[j] = Q[j] + o[0]; p[j + 1] = Q[j + 1] + o[1]; p[j + 2] = Q[j + 2] + o[2]; if (hurt) { hurt[i * 2] = sat(o[3]) * 255; hurt[i * 2 + 1] = sat(o[4]) * 255; } if (!nd) continue;
    let nx = M[j], ny = M[j + 1], nz = M[j + 2];
    if (!r && !flat && Math.abs(o[0]) + Math.abs(o[1]) + Math.abs(o[2]) + o[3] > 0.002) {
      let tx = -nz, ty = 0, tz = nx, l = Math.hypot(tx, tz); if (l < 0.1) { tx = 0; ty = nz; tz = -ny; l = Math.hypot(ty, tz) || 1; } tx /= l; ty /= l; tz /= l; const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
      field(c, x + tx * e, y + ty * e, z + tz * e, oa); field(c, x + bx * e, y + by * e, z + bz * e, ob); const ux = tx + (oa[0] - o[0]) / e, uy = ty + (oa[1] - o[1]) / e, uz = tz + (oa[2] - o[2]) / e, vx = bx + (ob[0] - o[0]) / e, vy = by + (ob[1] - o[1]) / e, vz = bz + (ob[2] - o[2]) / e;
      nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx; const m = Math.hypot(nx, ny, nz) || 1; nx /= m; ny /= m; nz /= m;
    }
    const w = i * st + of; nd[w] = nx * sc; nd[w + 1] = ny * sc; nd[w + 2] = nz * sc;
  }
  P.needsUpdate = true; if (nd) (N.isInterleavedBufferAttribute ? N.data : N).needsUpdate = true; if (hurt) geo.attributes.aHurt.needsUpdate = true;
}
/** One number for a position, to half a millimetre, to find corners that belong together. */
const spot = (P, i) => Math.round(P.getX(i) * 2000) + 8192 + (Math.round(P.getY(i) * 2000) + 4096) * 16384 + (Math.round(P.getZ(i) * 2000) + 32768) * 268435456;
/** Bulkheads and floors are a few large flat faces: they have to move back as a whole, or they show through the crushed skin. */
const wide = new WeakMap();
function broad(geo) {
  if (wide.has(geo)) return wide.get(geo); const P = geo.attributes.position, I = geo.index, S = geo.attributes.aSurf, n = P.count, m = new Uint8Array(n), at = new Map(); if (I && S) for (let i = 0; i < I.count; i += 3) { const v = [I.getX(i), I.getX(i + 1), I.getX(i + 2)]; if (Math.round(S.getW(v[0]) * 16) > 0) continue; let e = 0; for (let j = 0; j < 3; j++) { const a = v[j], b = v[(j + 1) % 3]; e = Math.max(e, Math.hypot(P.getX(a) - P.getX(b), P.getY(a) - P.getY(b), P.getZ(a) - P.getZ(b))); } if (e > 0.32) for (const a of v) m[a] = 1; }
  for (let i = 0; i < n; i++) if (m[i]) at.set(spot(P, i), 1); for (let i = 0; i < n; i++) if (!m[i] && S && Math.round(S.getW(i) * 16) === 0 && at.has(spot(P, i))) m[i] = 1; wide.set(geo, m); return m;
}
/** Pieces that must keep their shape, such as number plates and badges: each moves as one. Found once per model. */
const loose = new WeakMap();
function rigid(geo) {
  if (loose.has(geo)) return loose.get(geo); const P = geo.attributes.position, I = geo.index, n = P.count, par = new Int32Array(n).map((_, i) => i), find = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; }, seen = new Map(), out = new Array(n); if (!I) return out;
  for (let i = 0; i < n; i++) { const k = spot(P, i), f = seen.get(k); if (f === undefined) seen.set(k, i); else par[find(i)] = find(f); }
  for (let i = 0; i < I.count; i += 3) { const a = find(I.getX(i)); par[find(I.getX(i + 1))] = a; par[find(I.getX(i + 2))] = a; } const box = new Map();
  for (let i = 0; i < n; i++) { const r = find(i), x = P.getX(i), y = P.getY(i), z = P.getZ(i); let b = box.get(r); if (!b) box.set(r, (b = [x, y, z, x, y, z])); b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.min(b[2], z); b[3] = Math.max(b[3], x); b[4] = Math.max(b[4], y); b[5] = Math.max(b[5], z); }
  for (const b of box.values()) b.ok = Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) < 0.6; const small = [...box.values()].filter((b) => b.ok); for (const b of small) for (const e of small) { if (b === e || b.use === e || (b[3] - b[0]) * (b[4] - b[1]) > (e[3] - e[0]) * (e[4] - e[1])) continue; if (b[0] > e[0] - 0.02 && b[3] < e[3] + 0.02 && b[1] > e[1] - 0.02 && b[4] < e[4] + 0.02 && Math.abs(b[2] - e[2]) < 0.05) b.use = e; } for (const b of small) { let k = 0; while (b.use?.use && k++ < 6) b.use = b.use.use; } for (let i = 0; i < n; i++) { const b = box.get(find(i)); if (b.ok) out[i] = b.use || b; } loose.set(geo, out); return out;
}
const keep = (geo, firm) => { const N = geo.attributes.normal, n = geo.attributes.position.count, m = new Float32Array(n * 3); if (N) for (let i = 0; i < n; i++) { m[i * 3] = N.getX(i); m[i * 3 + 1] = N.getY(i); m[i * 3 + 2] = N.getZ(i); } return { p: geo.attributes.position.array.slice(), n: m, rigid: firm ? rigid(geo) : null, big: firm ? broad(geo) : null }; };
const own = (geo, hurt) => { const g = geo.clone(); if (hurt) g.setAttribute('aHurt', new THREE.BufferAttribute(new Uint8Array(g.attributes.position.count * 2), 2, true)); return g; };

/** Something hit the car: `at` is the point and `dir` the push, both in the car's own space; dv the change in speed. */
export function hurtCar(c, at, dir, dv, wide = 0) {
  const s = c.spec, v = c.vis, bike = s.bike; c.detail(true); if (!c.hits) { c.hits = []; c.dents = 0; c.dentGeo = v.body.geometry = own(v.geo.body, true); c.srcB = keep(v.geo.body, true); if (!bike) { v.glass.geometry = own(v.geo.glass, false); c.srcG = keep(v.geo.glass, false); } }
  const top = Math.abs(dir.y) > 0.7, l = Math.hypot(dir.x, top ? dir.y : 0, dir.z) || 1, dx = dir.x / l, dy = top ? dir.y / l : 0, dz = dir.z / l, end = !top && Math.abs(dz) > 0.72, cap = top ? 0.22 : bike ? 0.09 : Math.abs(dz) * room(s, dz < 0) + (1 - Math.abs(dz)) * 0.2;
  const add = clamp((dv - 2) * 0.026, 0.012, cap) * (bike ? 0.4 : 1); let all = false, h = c.hits.find((b) => b.dx * dx + b.dy * dy + b.dz * dz > 0.86 && Math.abs((b.x - at.x) * b.ax + (b.z - at.z) * b.az) < 0.45);
  if (h) { h.D = Math.min(h.cap, Math.hypot(h.D, add) + add * 0.15); h.w = Math.max(h.w, 0.42 + wide + h.D * 0.7); h.scr = Math.min(1, h.scr + 0.25 + dv * 0.02); }
  else {
    const al = Math.hypot(dx, dz) || 1; h = { x: at.x, y: at.y, z: at.z, dx, dy, dz, ax: top ? 1 : dz / al, az: top ? 0 : -dx / al, top, end, cap, D: add, w: 0.42 + wide + add * 0.7, scr: clamp(0.25 + dv * 0.045, 0.3, 1), seed: rand(0, 6), y0: end ? (s.headY ?? 0.65) + 0.1 : 0.8, y1: end ? (s.headY ?? 0.65) + 0.75 : Math.min(1.25, s.H * 0.8), fade: 1 };
    // the skin nearest the blow, so the crush is measured from the panel and not from the middle of the car
    const Q = c.srcB.p; let lo = 1e9; for (let i = 0; i < Q.length; i += 3) { if (!top && Q[i + 1] > h.y0 + 0.1) continue; const t = Math.abs((Q[i] - h.x) * h.ax + (Q[i + 2] - h.z) * h.az); if (t > h.w * 0.6) continue; const k = Q[i] * dx + Q[i + 1] * dy + Q[i + 2] * dz; if (k < lo) lo = k; } h.s0 = lo > 1e8 ? -s.L / 2 : lo; c.hits.push(h); if (c.hits.length > 7) { all = true; c.hits.splice(c.hits.reduce((m, b, i, L) => (b.D < L[m].D && b !== h ? i : m), 0), 1); }
  }
  h.Lc = top ? 0.9 : end ? Math.max(0.42, h.D * 2.5 + 0.16) : Math.max(0.3, h.D * 2.4 + 0.12); c.dents++;
  bend(c, c.dentGeo, c.srcB, all ? null : h); c.farOld = true; if (!bike) bend(c, v.glass.geometry, c.srcG, all ? null : h); if (c.near) v.body.geometry = c.dentGeo;
  // lamps go out at a crushed corner, and the wheel behind it is knocked askew
  const br = v.u.uBroke.value, lx = s.headX ?? s.W * 0.36, ly = s.headY ?? 0.65; [[lx, 1], [-lx, 1], [lx, -1], [-lx, -1]].forEach(([x, f], i) => { field(c, x, ly, f > 0 ? s.L / 2 - 0.12 : -s.L / 2 + 0.12, o); if (Math.hypot(o[0], o[2]) > 0.085) br.setComponent(i, 1); });
  if (!bike) c.wheels.forEach((w, i) => { field(c, w.x, s.wheelR, w.z + (w.front ? 0.1 : -0.1), o); const m = Math.hypot(o[0], o[2]); if (m > 0.05) { w.bent = { toe: clamp(-o[0] * 1.1 + (w.x > 0 ? 1 : -1) * m * 0.35, -0.16, 0.16), camber: clamp((w.x > 0 ? 1 : -1) * m * 0.9, -0.14, 0.14) }; v.wheels[i].hub.position.x = w.x + o[0] * 0.5; v.wheels[i].hub.position.z = w.z + o[2] * 0.45; } });
  if (!bike && !c.dead) crackBy(c, at, h, dv);
  return h;
}
/** The light model used in the distance is bent to match only when it is about to be seen. */
export function farCar(c) { const f = c.vis.geo.far; if (!c.hits || !f) return f; if (!c.farGeo) { c.farGeo = own(f, true); c.srcF = keep(f, false); } if (c.farOld) { c.farOld = false; bend(c, c.farGeo, c.srcF); } return c.farGeo; }
/** Work out the slow, once-only parts of a model before anyone crashes it. */
export function readyCar(geo) { rigid(geo); broad(geo); }
/** Back to new. */
export function mendCar(c) {
  const v = c.vis; c.wheels.forEach((w, i) => { if (!w.bent) return; w.bent = null; const h = v.wheels[i].hub; h.position.x = w.x; h.position.z = w.z; h.rotation.set(0, 0, 0); }); v.u.uBroke?.value.set(0, 0, 0, 0); if (c.glassOwn) { v.glass.material = c.glassWas; c.glassOwn.dispose(); c.glassOwn = null; }
  if (c.hits) { c.detail(true); v.body.geometry = v.geo.body; if (!c.spec.bike) { v.glass.geometry.dispose(); v.glass.geometry = v.geo.glass; } c.dentGeo.dispose(); c.farGeo?.dispose(); c.hits = c.dentGeo = c.farGeo = c.srcB = c.srcF = c.srcG = null; } c.dents = 0;
}
export function dropCar(c) { if (c.hits) { c.dentGeo.dispose(); c.farGeo?.dispose(); if (!c.spec.bike) c.vis.glass.geometry.dispose(); } c.glassOwn?.dispose(); }

// ---- glass
export const ownGlass = (c) => { if (c.glassOwn) return c.glassOwn.userData.u; c.glassWas = c.vis.glass.material; c.glassOwn = c.vis.glass.material = carGlassMaterial(c.id, c.vis.art, true); c.glassOwn.userData.u.uPost.value = (c.spec.seat?.[2] ?? 0) - 0.32; return c.glassOwn.userData.u; };
/** Where a line across the car meets the windscreen (or the rear window), from its own mesh. */
function screenPoint(c, x, y, back) { const P = (c.srcG?.p) || c.vis.geo.glass.attributes.position.array; let b = null, bd = 1e9; for (let i = 0; i < P.length; i += 3) { if (back ? P[i + 2] > -0.2 : P[i + 2] < 0.1) continue; const d = Math.hypot(P[i] - x, (P[i + 1] - y) * 1.6); if (d < bd && Math.abs(P[i]) < c.spec.W * 0.36) { bd = d; b = i; } } return b === null ? null : a3.set(P[b], P[b + 1], P[b + 2]); }
/** A star in the windscreen: strength is roughly how far it runs, in metres. */
export function starGlass(c, x, y, size = 0.35) {
  if (c.spec.bike || c.dead) return; const p = screenPoint(c, x, y, false); if (!p) return; const u = ownGlass(c), L = u.uCrk.value; c.stars = c.stars || 0; for (const k of L) if (k.w > 0 && Math.hypot(k.x - p.x, k.y - p.y) < 0.16) { k.w = Math.min(1.1, k.w + size * 0.5); u.uFrost.value = Math.min(1, u.uFrost.value + size * 0.2); return; } L[c.stars % 4].set(p.x, p.y, p.z, size); c.stars++; u.uFrost.value = Math.min(1, u.uFrost.value + size * size * 0.35);
}
/** Toughened glass bursts into crumbs. i = front left, front right, rear left, rear right, tailgate. */
export function burstPane(c, i) {
  if (c.spec.bike || c.dead) return; const u = ownGlass(c), g = u.uGone.value; if (g[i]) return; g[i] = 1; const s = c.spec, p = i < 4 ? c.world((i % 2 ? -1 : 1) * s.W * 0.44, s.H * 0.76, s.seat[2] + (i < 2 ? 0.15 : -0.75), a1) : c.world(0, s.H * 0.76, -s.L * 0.32, a1); c.g.fx.glass(p, 16); c.g.audio?.impact(p, 0.55, 'glass'); crumbs(c, p, 5);
}
function crackBy(c, at, h, dv) {
  const s = c.spec; if (h.top) { starGlass(c, rand(-0.3, 0.3), s.H * 0.85, 0.7); for (let i = 0; i < 5; i++) if (Math.random() < 0.7) burstPane(c, i); return; }
  if (h.end && h.dz < 0) { if (dv > 4.4) starGlass(c, clamp(at.x * 0.55 + rand(-0.12, 0.12), -0.55, 0.55), s.H * rand(0.66, 0.78), clamp(dv * 0.045, 0.16, 0.85)); if (dv > 9) starGlass(c, (s.seat?.[0] ?? -0.35) + rand(-0.06, 0.06), s.H * 0.8, clamp(dv * 0.04, 0.3, 0.7)); if (dv > 13) burstPane(c, at.x > 0 ? 0 : 1); }
  else if (h.end) { if (dv > 5 || h.D > 0.17) burstPane(c, 4); }
  else if (dv > 4.6 || h.D > 0.12) { const L = h.dx < 0 ? 0 : 1, z = at.z - (s.seat?.[2] ?? 0); if (z > -1 && z < 1.6) burstPane(c, L); if (z < 0.1 && (dv > 7 || z < -0.7)) burstPane(c, L + 2); if (dv > 8) starGlass(c, (L ? -1 : 1) * 0.5, s.H * 0.72, 0.45); }
}
/** A bullet: a hole and a star in the windscreen, or a side window gone. Returns true if it met glass. */
export function shootGlass(c, lp, dir) {
  const s = c.spec; if (s.bike || lp.y < s.H * 0.6 || lp.y > s.H * 0.97) return false; const z = lp.z - s.seat[2]; if (Math.abs(lp.x) > s.W * 0.36) { if (Math.random() < 0.7) burstPane(c, (lp.x > 0 ? 0 : 1) + (z < -0.25 ? 2 : 0)); return true; } if (lp.z > 0) starGlass(c, lp.x, lp.y, rand(0.1, 0.2)); else if (Math.random() < 0.6) burstPane(c, 4); void dir; return true;
}

// ---- pieces that fly off
let bitGeo = null, crumbG = null; const bitMat = new Map(), matOf = (col, rough, metal) => { const k = col + ',' + rough; if (!bitMat.has(k)) { if (bitMat.size > 24) bitMat.clear(); bitMat.set(k, new THREE.MeshStandardMaterial({ color: col, roughness: rough, metalness: metal, side: THREE.DoubleSide })); } return bitMat.get(k); };
/** Torn, slightly curved shards of trim. */
const shards = () => (bitGeo ??= [0, 1, 2, 3].map((k) => { const g = new THREE.PlaneGeometry(1, 1, 4, 2), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), e = Math.abs(x) > 0.4 || Math.abs(y) > 0.4; P.setXYZ(i, x + (e ? Math.sin(i * 7.7 + k * 3) * 0.13 : 0), y + (e ? Math.cos(i * 5.3 + k) * 0.16 : 0), x * x * 0.35 + Math.sin(i * 3.1 + k) * 0.05); } g.computeVertexNormals(); return g; }));
const near = (g, p) => g.camera.position.distanceTo(p) < 70;
function crumbs(c, p, n) { const g = c.g; if (!near(g, p)) return; crumbG ??= new THREE.BoxGeometry(0.018, 0.01, 0.016); const m = matOf(0xbfd8d4, 0.12, 0); for (let i = 0; i < n; i++) g.physics.chunk(crumbG, m, p, q1.identity(), a2.copy(c.vel).multiplyScalar(0.5).add({ x: rand(-1.6, 1.6), y: rand(0.4, 2), z: rand(-1.6, 1.6) }), rand(9, 16), [0.01, 0.006, 0.01], 0.05); }
export function shed(c, p, dv) {
  const g = c.g; if (!near(g, p) || dv < 4.5) return; const n = Math.min(5, Math.floor(dv / 3)), S = shards(); for (let i = 0; i < n; i++) { const paint = Math.random() < 0.4, w = rand(0.1, 0.34), h = rand(0.06, 0.15), geo = (shedGeo[i % 4] ??= {}), k = Math.round(w * 10) + (paint ? 'p' : ''); geo[k] ??= S[i % 4].clone().scale(w, h, w); g.physics.chunk(geo[k], paint ? matOf(c.paint, 0.35, 0.1) : matOf(pick([0x15171a, 0x23262a]), 0.7, 0), a1.copy(p).add({ x: rand(-0.3, 0.3), y: rand(0, 0.3), z: rand(-0.3, 0.3) }), q1.setFromAxisAngle(a3.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize(), rand(0, 3)), a2.copy(c.pre || c.vel).multiplyScalar(rand(0.15, 0.55)).add({ x: rand(-2, 2), y: rand(1, 3.4), z: rand(-2, 2) }), rand(14, 26), [w / 2, 0.012, h / 2], 0.8); }
}
const shedGeo = [];

// ---- marks on buildings
const MAX = 96, SHOWN = 14, list = [], tmp = [];
/** Walls remember: `p` on the surface, `n` out of it, size in metres, how hard, and the paint left behind. */
export function scarWall(g, p, n, dv, { along = 0, paint = 0x888888, soft = false } = {}) {
  const R = clamp(0.35 + dv * 0.075, 0.4, 1.5); for (const s of list) if (s.p.distanceTo(p) < s.r * 0.45 && s.n.dot(n) > 0.8) { s.r = Math.min(1.8, s.r + dv * 0.012); s.k = Math.min(1, s.k + dv * 0.022); s.len = Math.max(s.len, along); s.t = g.time; return s; }
  const s = { p: p.clone(), n: V().set(n.x, n.y, n.z).normalize(), r: R, k: soft ? sat(dv * 0.02) : sat(0.12 + dv * 0.055), len: along, seed: rand(0, 40), col: new THREE.Color(paint), t: g.time }; list.push(s); if (list.length > MAX) list.shift(); return s;
}
export const scars = list;
/** Hand the nearest marks to the wall shader. */
export function showScars(cam) {
  if (!list.length) { U.uScarN.value = 0; return; } tmp.length = 0; for (const s of list) { const d = s.p.distanceTo(cam); if (d < 95) { s.d = d; tmp.push(s); } } tmp.sort((a, b) => a.d - b.d); const n = Math.min(SHOWN, tmp.length); for (let i = 0; i < n; i++) { const s = tmp[i]; U.uScarA.value[i].set(s.p.x, s.p.y, s.p.z, s.r); U.uScarB.value[i].set(s.n.x, s.n.z, s.len, s.k); U.uScarC.value[i].set(s.col.r, s.col.g, s.col.b, s.seed); } U.uScarN.value = n;
}
/** Bits of wall knocked loose: chunks and a puff of dust. */
let rubG = null; const RUB = { brick: 0x8a4a38, stone: 0xa39b8a, metal: 0x3a3f42, wood: 0x6b5238 };
export function rubble(g, p, n, dv, kind = 'stone') {
  if (dv < 4 || !near(g, p)) return; rubG ??= [0, 1, 2].map((k) => { const b = new THREE.DodecahedronGeometry(1, 0), P = b.attributes.position; for (let i = 0; i < P.count; i++) P.setXYZ(i, P.getX(i) * (0.7 + 0.3 * Math.sin(P.getY(i) * 5 + k)), P.getY(i) * (0.55 + 0.1 * k), P.getZ(i) * (0.8 + 0.2 * Math.cos(P.getX(i) * 4 + k))); b.computeVertexNormals(); return b; });
  const c = Math.min(9, Math.floor(dv * 0.7)), m = matOf(RUB[kind] ?? RUB.stone, 0.95, 0); for (let i = 0; i < c; i++) { const z = rand(0.02, 0.06) * (Math.random() < 0.25 ? 1.7 : 1), key = Math.round(z * 100), k = i % 3; (rubS[k] ??= {})[key] ??= rubG[k].clone().scale(key / 100, key / 100, key / 100); g.physics.chunk(rubS[k][key], m, a1.set(p.x + n.x * 0.12 + rand(-0.4, 0.4) * n.z, p.y + rand(-0.2, 0.5), p.z + n.z * 0.12 - rand(-0.4, 0.4) * n.x), q1.setFromAxisAngle(a3.set(0, 1, 0), rand(0, 6)), a2.set(n.x * rand(0.4, 2.4) + rand(-0.8, 0.8), rand(0.2, 2.2), n.z * rand(0.4, 2.4) + rand(-0.8, 0.8)), rand(16, 30), [z * 0.7, z * 0.5, z * 0.7], z * 40); }
  if (kind !== 'metal') g.fx.dust(a1.set(p.x + n.x * 0.2, p.y, p.z + n.z * 0.2), Math.min(12, 3 + dv), [0.66, 0.62, 0.56], 0.45);
}
const rubS = [];

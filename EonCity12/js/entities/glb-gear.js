// Fitted gear for the GLB people: crossbody bags, backpacks, ties and scarves shaped to each model's own body.
// A strap follows the convex hull of a slice through the body (so it bridges hollows the way a real strap does,
// over the chest, the shoulder and the shoulder blades) and every vertex is skinned like the nearest body vertex,
// so straps move with the chest, shoulders and hips. Bags and packs are rigid, on the hips / chest bone.
// Shapes are cached per body variant; colours are added per person.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clamp } from '../core/utils.js';
import { shade } from './human.js';
import { hq, mergeI, peopleMat } from './people.js';

const V3 = THREE.Vector3;

// trunk vertices (neck, chest, back, hips) — not the head, arms or legs
function trunkMask(base, V) {
  if (V.gearMask) return V.gearMask;
  const n = base.n, A = base.cA, B = base.cB, m = new Uint8Array(n);
  for (let k = 0; k < n; k++) { const trunk = A[k * 4 + 1] + A[k * 4 + 2] + B[k * 4 + 2], limb = A[k * 4] + A[k * 4 + 3] + B[k * 4] + B[k * 4 + 1] + B[k * 4 + 3]; m[k] = trunk > 0.6 && limb < 0.3 ? 1 : 0; }
  return (V.gearMask = m);
}
const bonePos = (V, i) => new V3().setFromMatrixPosition(V.W[i]);

// convex hull (monotone chain), counter-clockwise
function hull2(P) {
  P = P.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (P.length < 3) return P;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
  for (const p of P) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  lo.pop(); up.pop(); return lo.concat(up);
}
// a plane holding the z axis and the in-plane direction U (in xy) through point o: slice the trunk, hull it in (u, z)
function slice(base, V, o, U, half, keep) {
  const pos = V.geo.attributes.position.array, M = trunkMask(base, V), N = new V3(U.y, -U.x, 0), pts = [], ids = [];
  for (let k = 0; k < base.n; k++) {
    if (!M[k]) continue;
    const x = pos[k * 3] - o.x, y = pos[k * 3 + 1] - o.y, z = pos[k * 3 + 2];
    if (Math.abs(x * N.x + y * N.y) > half) continue;
    const u = x * U.x + y * U.y; if (keep && !keep(u, z)) continue;
    pts.push([u, z]); ids.push(k);
  }
  return { hull: hull2(pts), ids, o, U, N };
}
// the part of the hull, from its vertex with the best score both ways, while inside(u, z) holds — cut exactly at the edge
function arc(hull, score, inside) {
  const n = hull.length; if (n < 3) return null;
  let s = -1; for (let i = 0; i < n; i++) if (inside(hull[i]) && (s < 0 || score(hull[i]) > score(hull[s]))) s = i;
  if (s < 0) return null;
  const walk = dir => {
    const out = []; let i = s;
    for (let c = 0; c < n; c++) {
      const j = (i + dir + n) % n, a = hull[i], b = hull[j];
      if (!inside(b)) { let lo = 0, hi = 1; for (let it = 0; it < 18; it++) { const m = (lo + hi) / 2; if (inside([a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m])) lo = m; else hi = m; } out.push([a[0] + (b[0] - a[0]) * lo, a[1] + (b[1] - a[1]) * lo]); break; }
      out.push(b); i = j;
    }
    return out;
  };
  const A = walk(-1).reverse(), B = walk(1);
  return A.concat([hull[s]], B);
}
// smooth (Chaikin, ends kept) and resample at an even spacing
function smoothLine(L, step = 0.012, it = 3) {
  for (let r = 0; r < it; r++) { const o = [L[0]]; for (let i = 0; i < L.length - 1; i++) { const a = L[i], b = L[i + 1]; if (i > 0) o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]); if (i < L.length - 2) o.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } o.push(L[L.length - 1]); L = o; }
  const d = [0]; for (let i = 1; i < L.length; i++) d.push(d[i - 1] + Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]));
  const tot = d[d.length - 1], n = Math.max(2, Math.round(tot / step) + 1), out = []; let j = 0;
  for (let k = 0; k < n; k++) { const t = tot * k / (n - 1); while (j < L.length - 2 && d[j + 1] < t) j++; const f = (t - d[j]) / Math.max(1e-6, d[j + 1] - d[j]); out.push([L[j][0] + (L[j + 1][0] - L[j][0]) * f, L[j][1] + (L[j + 1][1] - L[j][1]) * f]); }
  return out;
}
// a flat band along a 2D line of a slice: outer face plus both edges, offset off the body; width may vary (w(t), t 0..1)
function band(S, line, w, off = 0.006, th = 0.004) {
  let cu = 0, cz = 0; for (const p of S.hull) { cu += p[0]; cz += p[1]; } cu /= S.hull.length; cz /= S.hull.length;
  const n = line.length, P = [], Nn = [], idx = [];
  const at = (u, z, nu, nz, d, s) => new V3(S.o.x + S.U.x * (u + nu * d) + S.N.x * s, S.o.y + S.U.y * (u + nu * d) + S.N.y * s, z + nz * d);
  for (let i = 0; i < n; i++) {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(n - 1, i + 1)], tu = b[0] - a[0], tz = b[1] - a[1], tl = Math.hypot(tu, tz) || 1;
    let nu = tz / tl, nz = -tu / tl; if (nu * (line[i][0] - cu) + nz * (line[i][1] - cz) < 0) { nu = -nu; nz = -nz; }
    const hw = (typeof w === 'function' ? w(i / (n - 1)) : w) / 2, [u, z] = line[i], n3 = new V3(S.U.x * nu, S.U.y * nu, nz);
    for (const [d, s, nr] of [[off + th, -hw, n3], [off + th, hw, n3], [off + th, -hw, S.N.clone().negate()], [off, -hw, S.N.clone().negate()], [off + th, hw, S.N], [off, hw, S.N]]) { P.push(at(u, z, nu, nz, d, s)); Nn.push(nr); }
  }
  for (let i = 0; i < n - 1; i++) { const a = i * 6, b = a + 6; for (const [p, q] of [[0, 1], [3, 2], [4, 5]]) idx.push(a + p, b + p, a + q, a + q, b + p, b + q); }
  return geoOf(P, Nn, idx);
}
function geoOf(P, Nn, idx) {
  const g = new THREE.BufferGeometry(), pa = new Float32Array(P.length * 3), na = new Float32Array(P.length * 3);
  P.forEach((p, i) => p.toArray(pa, i * 3)); Nn.forEach((p, i) => p.toArray(na, i * 3));
  g.setAttribute('position', new THREE.BufferAttribute(pa, 3)); g.setAttribute('normal', new THREE.BufferAttribute(na, 3)); g.setIndex(idx); return g;
}
// skin a fitted piece like the nearest body vertices of its slice
function skinNear(V, S, g) {
  const pos = V.geo.attributes.position.array, SI = V.geo.attributes.skinIndex, SW = V.geo.attributes.skinWeight, p = g.attributes.position.array, n = p.length / 3;
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) {
    let best = -1, bd = 1e9; const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2];
    for (const k of S.ids) { const dx = pos[k * 3] - x, dy = pos[k * 3 + 1] - y, dz = pos[k * 3 + 2] - z, d = dx * dx + dy * dy + dz * dz; if (d < bd) { bd = d; best = k; } }
    for (let j = 0; j < 4; j++) { si[v * 4 + j] = best < 0 ? 0 : SI.getComponent(best, j); sw[v * 4 + j] = best < 0 ? (j ? 0 : 1) : SW.getComponent(best, j); }
  }
  return { si, sw };
}
function skinRigid(g, bone) { const n = g.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4); for (let v = 0; v < n; v++) { si[v * 4] = bone; sw[v * 4] = 1; } return { si, sw }; }
// a soft-cornered box
function boxAt(w, h, d, x, y, z, r = 0.012, ry = 0) { const g = new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.2, h / 2.2, d / 2.2)); if (g.attributes.uv) g.deleteAttribute('uv'); if (ry) g.rotateY(ry); g.translate(x, y, z); return g; }

// ---------------------------------------------------------------- the shapes (per variant)
function shapes(base, V, item, chestI) {
  const key = item; V.gear = V.gear || new Map(); if (V.gear.has(key)) return V.gear.get(key);
  const I = base.idx, L = bonePos(V, I.LeftArm), sL = Math.sign(L.x) || 1, sR = -sL, neck = bonePos(V, I.Neck), hipsP = bonePos(V, I.Hips);
  const cx = (L.x + bonePos(V, I.RightArm).x) / 2, tb = V.torso, hb = V.hips, czT = (tb.min.z + tb.max.z) / 2, czH = (hb.min.z + hb.max.z) / 2;
  const parts = [];
  const strapPart = (S, line, w, kind, tone, off) => { if (!line || line.length < 2) return; const g = band(S, smoothLine(line), w, off); parts.push({ g, ...skinNear(V, S, g), kind, tone }); };
  if (item === 'bag') {
    // over the right shoulder, across the chest and back, to a bag on the left hip
    const hipX = sL > 0 ? hb.max.x : hb.min.x, A = new V3(cx + sR * 0.07, neck.y + 0.06, 0), B = new V3(hipX, hipsP.y + 0.07, 0);
    const d = new V3(B.x - A.x, B.y - A.y, 0), len = d.length(), U = d.normalize(), uEnd = len - 0.01;
    const S = slice(base, V, A, U, 0.016, u => u < len + 0.03);
    strapPart(S, arc(S.hull, p => -p[0], p => p[0] < uEnd), 0.03, 'leather', 0.78, 0.004);
    const bw = 0.06, bz = czH + 0.025, g = boxAt(bw, 0.19, 0.25, hipX + sL * (bw / 2 + 0.004), B.y - 0.095, bz, 0.018), g2 = boxAt(bw + 0.01, 0.08, 0.254, hipX + sL * (bw / 2 + 0.006), B.y - 0.035, bz, 0.012);
    parts.push({ g, ...skinRigid(g, I.Hips), kind: 'leather', tone: 1 }, { g: g2, ...skinRigid(g2, I.Hips), kind: 'leather', tone: 0.82 });   // the bag and its flap
  } else if (item === 'backpack') {
    // the pack on the shoulder blades, a strap over each shoulder down to the armpits
    const shY = V.shY, top = shY - 0.04, bot = Math.max(V.waistY - 0.06, top - 0.42);
    let backZ = 1e9; { const pos = V.geo.attributes.position.array, M = trunkMask(base, V); for (let k = 0; k < base.n; k++) if (M[k] && Math.abs(pos[k * 3] - cx) < 0.12 && pos[k * 3 + 1] > bot + 0.05 && pos[k * 3 + 1] < top - 0.05) backZ = Math.min(backZ, pos[k * 3 + 2]); }
    if (backZ > 1e8) backZ = tb.min.z;
    const ph = top - bot, pw = clamp((tb.max.x - tb.min.x) * 0.62, 0.26, 0.33), pd = 0.12, pz = backZ - pd / 2 + 0.014, py = (top + bot) / 2;
    const g = boxAt(pw, ph, pd, cx, py, pz, 0.045), g2 = boxAt(pw * 0.76, ph * 0.4, 0.055, cx, bot + ph * 0.25, pz - pd / 2 - 0.018, 0.022), g3 = boxAt(0.07, 0.02, 0.03, cx, top + 0.006, pz + 0.01, 0.009);   // pack, front pocket, grab loop
    for (const x of [g, g2, g3]) parts.push({ g: x, ...skinRigid(x, chestI), kind: 'worn', tone: x === g ? 1 : 0.85 });
    for (const s of [-1, 1]) {
      const xs = cx + s * 0.085, S = slice(base, V, new V3(xs, 0, 0), new V3(0, 1, 0), 0.022, u => u > bot);
      strapPart(S, arc(S.hull, p => p[0], p => p[1] > czT ? p[0] > shY - 0.17 : p[0] > top - 0.03), 0.045, 'worn', 0.7, 0.005);
    }
  } else if (item === 'tie') {
    // down the shirt front from the collar, wider towards the tip
    const S = slice(base, V, new V3(cx, 0, 0), new V3(0, 1, 0), 0.036, u => u > V.waistY - 0.1 && u < neck.y + 0.04), y1 = neck.y - 0.03, y0 = V.waistY + 0.02;
    const line = arc(S.hull, p => p[1] - Math.abs(p[0] - (y0 + y1) / 2) * 0.2, p => p[1] > czT && p[0] > y0 && p[0] < y1);
    if (line) { if (line[0][0] < line[line.length - 1][0]) line.reverse(); strapPart(S, line, t => t < 0.06 ? 0.032 : t > 0.93 ? 0.075 * (1 - (t - 0.93) / 0.07 * 0.85) : 0.04 + 0.035 * (t - 0.06) / 0.87, 'cloth', 1, 0.003); }
  } else if (item === 'scarf') {
    // a thick band round the neck where it meets the shoulders, and one end hanging down the chest
    const yN = neck.y + 0.02, S = slice(base, V, new V3(0, yN, 0), new V3(1, 0, 0), 0.016, (u, z) => Math.abs(u - cx) < 0.085 && z > V.neckZ - 0.085);   // not a hood or ponytail behind
    if (S.hull.length > 3) { const loop = S.hull.concat([S.hull[0]]), g = band(S, smoothLine(loop, 0.012, 2), 0.06, 0.008, 0.022); parts.push({ g, ...skinNear(V, S, g), kind: 'cloth', tone: 1 }); }
    const S2 = slice(base, V, new V3(cx + sL * 0.035, 0, 0), new V3(0, 1, 0), 0.034, u => u > yN - 0.4 && u < yN + 0.02);
    strapPart(S2, arc(S2.hull, p => p[1], p => p[1] > czT && p[0] < yN - 0.01 && p[0] > yN - 0.3), 0.07, 'cloth', 0.92, 0.018);
  }
  V.gear.set(key, parts); return parts;
}

// ---------------------------------------------------------------- per person
const ITEMS = ['bag', 'backpack', 'tie', 'scarf'];
function glbGear(base, V, o, skeleton, chestI) {
  const list = [], si = [], sw = [];
  for (const it of ITEMS) {
    if (o[it] === undefined || o[it] === null || o[it] === false) continue;
    const col = typeof o[it] === 'number' ? o[it] : 0x333333;
    for (const p of shapes(base, V, it, chestI)) { list.push(hq(p.g.clone(), p.tone === 1 ? col : shade(col, p.tone), p.kind, 0, 0, 0, 0, 0, 0, 1, 1, 1, p.kind === 'leather' ? 0.6 : 0)); si.push(p.si); sw.push(p.sw); }
  }
  if (!list.length) return null;
  const g = mergeI(list), n = g.attributes.position.count, SI = new Uint16Array(n * 4), SW = new Float32Array(n * 4);
  let o2 = 0; for (let i = 0; i < si.length; i++) { SI.set(si[i], o2); SW.set(sw[i], o2); o2 += si[i].length; }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(SI, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(SW, 4));
  g.setAttribute('pp', g.attributes.position.clone());
  const m = new THREE.SkinnedMesh(g, peopleMat); m.castShadow = false; m.boundingSphere = new THREE.Sphere(new V3(0, 0.9, 0), 1.8);
  m.bind(skeleton, new THREE.Matrix4()); m.name = 'glbGear';
  return m;
}
export { glbGear, ITEMS as GEAR_ITEMS };

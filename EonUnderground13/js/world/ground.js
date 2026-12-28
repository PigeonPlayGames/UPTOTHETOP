// Roads, junctions, pavements and block interiors. The open country around the towns is in county.js.
import { P, U, V, NU, NV, NU2, NV2, LO, nodes, edges, blocks, nodeAt, corner, blockRing, blockPoint, edgePoint, terrain, deckAt, invP, halfU, halfV, PAVE, PLATFORMS, PAVED, COAST_X, COAST_Z, RB_IN, RB_R } from './layout.js';
import { Mask, land } from './county.js';
import { maskRail } from './railway.js';
import { L } from './builder.js';
import { rng, lerp } from '../core/util.js';

export const KERB = 0.13;
const UNDER = 0.1; // how far a road runs on beneath the kerb stones
const T = (x, z) => (x > 700 && z < COAST_Z ? Math.max(terrain(x, z), deckAt(x, z)) : terrain(x, x > 900 ? z : Math.min(z, COAST_Z - 0.01)));
/** What covers the middle of each kind of block: [layer, tint, tile size]. */
const FLOOR = { V: ['grass', [1, 1, 1], 5], P: ['grass', [1.0, 1.05, 0.95], 5], T: ['grass', [0.92, 0.95, 0.9], 5], I: ['concrete', [0.72, 0.71, 0.69], 6], G: ['dirt', [1, 1, 1], 6], Y: ['dirt', [0.9, 0.86, 0.8], 6], S: ['asphalt', [1.25, 1.22, 1.18], 7], F: ['grass', [0.9, 0.92, 0.85], 5], O: ['paving', [0.95, 0.96, 1], 3], K: ['grass', [1, 1, 1], 5], Q: ['paving', [1, 0.98, 0.94], 3], W: ['concrete', [0.75, 0.73, 0.7], 6], M: ['cobble', [0.95, 0.92, 0.88], 4], D: ['concrete', [0.8, 0.79, 0.77], 6], H: ['asphalt', [1.3, 1.27, 1.22], 7], N: ['grass', [1.02, 1.05, 0.95], 5] };
/** The kerb line of a country roundabout, ex metres back: round between the roads, straight where one comes in. */
export function roundOutline(n, ex, joints = false) {
  const arms = n.way.map((d, k) => ({ a: Math.atan2(d[1], d[0]), h: n.out[k].e.half + ex })).sort((p, q) => p.a - q.a), R = RB_R + ex, cut = RB_R + 6, out = [], at = (a, along, off) => [n.x + Math.cos(a) * along - Math.sin(a) * off, n.z + Math.sin(a) * along + Math.cos(a) * off]; // off: metres round to the next arm
  arms.forEach((p, k) => { const q = arms[(k + 1) % arms.length]; if (joints) for (const f of [-0.5, 0, 0.5]) out.push(at(p.a, cut, f * p.h)); const m0 = p.a + Math.asin(Math.min(0.9, p.h / R)) + 0.2; let m1 = q.a - Math.asin(Math.min(0.9, q.h / R)) - 0.2; while (m1 < m0) m1 += Math.PI * 2; const turn = (((q.a - p.a) % 6.28319) + 6.28319) % 6.28319 || 6.28319, s = Math.max(2, Math.ceil(turn / 0.15)) /* the same count whatever ex is, so rings pair up */, arc = [at(p.a, cut, p.h), at(p.a, cut - 3.4 + ex * 0.4, p.h + 0.5)]; for (let i = 0; i <= s; i++) { const a = m0 + ((m1 - m0) * i) / s; arc.push([n.x + Math.cos(a) * R, n.z + Math.sin(a) * R]); } arc.push(at(q.a, cut - 3.4 + ex * 0.4, -q.h - 0.5), at(q.a, cut, -q.h)); arc.k = k; out.push(...arc); (out.arcs ??= []).push(arc); }); return out;
}

export function buildGround(b) {
  const R = rng(9);
  const g3 = (p, dy) => [p[0], T(p[0], p[1]) + dy, p[1]];
  /** Terrain-draped quad with per-vertex normals pointing up (smooth shading on hills). */
  const drape = (a, c, d, e, layer, uva, uvc, uvd, uve, tint, aos = [1, 1, 1, 1]) => {
    b.at(a[0], a[2]); const nn = (p) => { const h = 1.5, x = T(p[0] - h, p[2]) - T(p[0] + h, p[2]), z = T(p[0], p[2] - h) - T(p[0], p[2] + h), l = Math.hypot(x, 2 * h, z); return [x / l, (2 * h) / l, z / l]; };
    const i = [[a, uva], [c, uvc], [d, uvd], [e, uve]].map(([p, uv], k) => b.vert(...p, ...nn(p), uv[0], uv[1], tint, aos[k], layer, 0.99)); b.tri(i[0], i[1], i[2]); b.tri(i[0], i[2], i[3]);
  };
  const wuv = (p, t) => [p[0] / t, -p[2] / t];

  // Carriageways
  for (const e of edges) {
    const n = Math.max(5, Math.round(e.len / 4)), lay = e.main ? L.mainroad : L.street, LAT = [-1, -0.5, 0, 0.5, 1]; let prev = null, run = 0, pc = edgePoint(e, 0, 0);
    const zeb = (nd) => nd.signal || (nd.arms > 2 && (nd.i + nd.j) % 3 === 0 && !nd.rb);
    for (let k = 0; k <= n; k++) {
      const c = edgePoint(e, k / n, 0); run += Math.hypot(c[0] - pc[0], c[1] - pc[1]); pc = c;
      const row = LAT.map((o) => g3(edgePoint(e, k / n, o * (e.half + UNDER)), 0));
      if (prev) for (let q = 0; q < 4; q++) {
        let layer = lay, v0 = prev.run / 8, v1 = run / 8; const first = k === 1, last = k === n;
        const seg = run - prev.run;
        if ((first && zeb(e.a)) || (last && zeb(e.b))) { layer = e.main ? L.zebraM : L.zebraS; v0 = 0; v1 = 1; }
        else if ((k === 2 && zeb(e.a)) || (first && !zeb(e.a) && e.a.arms > 2)) { layer = e.main ? L.stopM : L.stopS; v0 = 1; v1 = 1 - seg / 8; }
        else if ((k === n - 1 && zeb(e.b)) || (last && !zeb(e.b) && e.b.arms > 2)) { layer = e.main ? L.stopM : L.stopS; v0 = seg / 8; v1 = 0; v0 = 1 - (1 - v0); v1 = 1; v0 = 1 - seg / 8; }
        const flip = v0 > v1 && (layer === L.stopM || layer === L.stopS), u0 = q / 4, u1 = (q + 1) / 4, uu = (u) => (flip ? 1 - u : u);
        if (e.line === 'v') drape(row[q], prev.row[q], prev.row[q + 1], row[q + 1], layer, [uu(u0), v1], [uu(u0), v0], [uu(u1), v0], [uu(u1), v1], [1, 1, 1]); else drape(row[q], row[q + 1], prev.row[q + 1], prev.row[q], layer, [uu(u0), v1], [uu(u1), v1], [uu(u1), v0], [uu(u0), v0], [1, 1, 1]);
      }
      prev = { row, run };
    }
  }
  // Junctions: a fan from the centre out to the kerb corners. Every point of a road's last row is a point of the junction too.
  const outline = (n, ex, joints) => {
    if (n.free) { const q = roundOutline(n, ex, joints); return q.sort((a, c) => Math.atan2(a[1] - n.z, a[0] - n.x) - Math.atan2(c[1] - n.z, c[0] - n.x)); } const ring = [], hu = halfU(n.i) + ex, hv = halfV(n.j) + ex, straight = (fn, a, c) => { for (let k = 0; k <= 6; k++) ring.push(fn(lerp(a, c, k / 6))); };
    const push = (arr) => ring.push(...arr);
    if (n.n && n.e) push(corner(n, 1, -1, ex)); else if (!n.n && n.e && n.w) straight((u) => [u, V(n.j, u, -hv)], n.uW, n.uE);
    if (n.e && n.s) push(corner(n, 1, 1, ex).reverse()); else if (!n.e && n.n && n.s) straight((v) => [U(n.i, v, hu), v], n.vN, n.vS);
    if (n.s && n.w) push(corner(n, -1, 1, ex)); else if (!n.s && n.e && n.w) straight((u) => [u, V(n.j, u, hv)], n.uE, n.uW);
    if (n.w && n.n) push(corner(n, -1, -1, ex).reverse()); else if (!n.w && n.n && n.s) straight((v) => [U(n.i, v, -hu), v], n.vS, n.vN);
    if (n.arms === 2 && ring.length) { // outer elbow of a bend
      if (!n.n && !n.w) push([[U(n.i, n.vS, -hu), n.vS], [U(n.i, n.j, -hu), V(n.j, n.i, -hv)], [n.uE, V(n.j, n.uE, -hv)]]);
      if (!n.n && !n.e) push([[n.uW, V(n.j, n.uW, -hv)], [U(n.i, n.j, hu), V(n.j, n.i, -hv)], [U(n.i, n.vS, hu), n.vS]]);
      if (!n.s && !n.w) push([[n.uE, V(n.j, n.uE, hv)], [U(n.i, n.j, -hu), V(n.j, n.i, hv)], [U(n.i, n.vN, -hu), n.vN]]);
      if (!n.s && !n.e) push([[U(n.i, n.vN, hu), n.vN], [U(n.i, n.j, hu), V(n.j, n.i, hv)], [n.uW, V(n.j, n.uW, hv)]]);
    }
    if (joints) for (const o of [-0.5, 0, 0.5]) { if (n.n) ring.push([U(n.i, n.vN, o * hu), n.vN]); if (n.s) ring.push([U(n.i, n.vS, o * hu), n.vS]); if (n.w) ring.push([n.uW, V(n.j, n.uW, o * hv)]); if (n.e) ring.push([n.uE, V(n.j, n.uE, o * hv)]); }
    return ring.map(([u, v]) => P(u, v)).sort((p, q) => Math.atan2(p[1] - n.z, p[0] - n.x) - Math.atan2(q[1] - n.z, q[0] - n.x));
  };
  for (const n of nodes) {
    n.ring = outline(n, 0, false); const pts = outline(n, UNDER, true);
    const c = g3([n.x, n.z], 0);
    for (let k = 0; k < pts.length; k++) {
      const p = pts[k], q = pts[(k + 1) % pts.length]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.02) continue;
      const mp = g3([(p[0] + n.x) / 2, (p[1] + n.z) / 2], 0), mq = g3([(q[0] + n.x) / 2, (q[1] + n.z) / 2], 0), a = g3(p, 0), d = g3(q, 0), t = 8;
      drape(a, mp, mq, d, L.asphalt, wuv(a, t), wuv(mp, t), wuv(mq, t), wuv(d, t), [1, 1, 1]); drape(mp, c, c, mq, L.asphalt, wuv(mp, t), wuv(c, t), wuv(c, t), wuv(mq, t), [1, 1, 1]);
    }
    if (n.rb) { // planted island
      const seg = 32; for (let k = 0; k < seg; k++) { const at = (a, r, y) => { const x = n.x + Math.cos(a) * r, z = n.z + Math.sin(a) * r; return [x, T(x, z) + y, z]; }, a0 = (k / seg) * 6.28319, a1 = ((k + 1) / seg) * 6.28319; b.at(n.x, n.z);
        b.quad(at(a1, RB_IN, -0.05), at(a0, RB_IN, -0.05), at(a0, RB_IN, 0.22), at(a1, RB_IN, 0.22), L.kerb, [0, 0, 1, 0.2]); b.quad(at(a1, RB_IN, 0.22), at(a0, RB_IN, 0.22), at(a0, RB_IN - 1.4, 0.26), at(a1, RB_IN - 1.4, 0.26), L.cobble, [0, 0, 0.5, 0.4]);
        for (const [r0, y0, r1, y1] of [[RB_IN - 1.4, 0.26, 2, 0.75], [2, 0.75, 0.01, 0.8]]) { const q = [at(a1, r0, y0), at(a0, r0, y0), at(a0, r1, y1), at(a1, r1, y1)]; drape(...q, L.grass, ...q.map((c) => wuv(c, 5)), [1, 1, 1]); } }
    }
  }
  // Pavements around a closed ring of kerb points
  const pave = (kerbRing, backRing, closed = true) => {
    const n = kerbRing.length; let run = 0;
    for (let k = 0; k < (closed ? n : n - 1); k++) {
      const a = kerbRing[k], c = kerbRing[(k + 1) % n], a2 = backRing[k], c2 = backRing[(k + 1) % n], d = Math.hypot(a[0] - c[0], a[1] - c[1]); if (d < 0.01) continue;
      const ka = g3(a, -0.06), kc = g3(c, -0.06), ta = g3(a, KERB), tc = g3(c, KERB), l = (p, q, f) => [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f], wa = Math.max(0.5, Math.hypot(a[0] - a2[0], a[1] - a2[1])), wc = Math.max(0.5, Math.hypot(c[0] - c2[0], c[1] - c2[1]));
      const sa = g3(l(a, a2, 0.16 / wa), KERB), sc = g3(l(c, c2, 0.16 / wc), KERB), ba = g3(a2, KERB), bc = g3(c2, KERB); b.at(a[0], a[1]);
      b.quad(kc, ka, ta, tc, L.kerb, [0.2, (run + d) / 3.6, 0.35, run / 3.6]); drape(tc, ta, sa, sc, L.kerb, [0, (run + d) / 3.6], [0, run / 3.6], [0.16, run / 3.6], [0.16, (run + d) / 3.6], [1, 1, 1]);
      drape(sc, sa, ba, bc, L.paving, wuv(sc, 2.6), wuv(sa, 2.6), wuv(ba, 2.6), wuv(bc, 2.6), [0.98, 0.96, 0.93]); run += d;
      const la = g3(l(a, a2, 1 + 0.16 / wa), KERB - 0.052), lc = g3(l(c, c2, 1 + 0.16 / wc), KERB - 0.052); drape(bc, ba, la, lc, L.paving, wuv(bc, 2.6), wuv(ba, 2.6), wuv(la, 2.6), wuv(lc, 2.6), [0.98, 0.96, 0.93]); // its back edge dips under whatever comes next, so no gap can show
    }
  };
  /** A plain kerb with nothing behind it. */
  const rim = (kerb, back) => { let run = 0; for (let k = 0; k < kerb.length - 1; k++) { const a = kerb[k], c = kerb[k + 1], d = Math.hypot(a[0] - c[0], a[1] - c[1]); if (d < 0.01) continue; const ka = g3(a, -0.06), kc = g3(c, -0.06), ta = g3(a, KERB), tc = g3(c, KERB), ba = g3(back[k], KERB), bc = g3(back[k + 1], KERB); b.at(a[0], a[1]); b.quad(kc, ka, ta, tc, L.kerb, [0.2, (run + d) / 3.6, 0.35, run / 3.6]); drape(tc, ta, ba, bc, L.kerb, [0, (run + d) / 3.6], [0, run / 3.6], [0.16, run / 3.6], [0.16, (run + d) / 3.6], [0.9, 0.9, 0.88]); run += d; } }, vergeTint = [0.95, 0.97, 0.86];
  const W2 = (ring) => ring.map(([u, v]) => P(u, v));
  for (const n of nodes) if (n.rb && !n.free) { const e = 1e-3, a = P(n.i + e, n.j), c = P(n.i - e, n.j), d = P(n.i, n.j + e), f = P(n.i, n.j - e); n.lu = Math.hypot(a[0] - c[0], a[1] - c[1]) / (2 * e); n.lv = Math.hypot(d[0] - f[0], d[1] - f[1]) / (2 * e); } // metres per lattice step
  for (const bl of blocks) {
    pave(W2(blockRing(bl, 0)), W2(blockRing(bl, PAVE)));
    const [ln, tint, tile] = FLOOR[bl.type], cols = Math.round(bl.w * 20), rows = Math.round(bl.h * 18), lip = 0.8 / 105, axis = (n, k) => { const e = lip / k; return [0, e, ...Array.from({ length: n - 1 }, (_, q) => (q + 1) / n), 1 - e, 1]; }, S = axis(cols, bl.w), Q = axis(rows, bl.h), grid = [];
    const rbs = [[bl.c, bl.r, 1, 1], [bl.c + bl.w, bl.r, -1, 1], [bl.c, bl.r + bl.h, 1, -1], [bl.c + bl.w, bl.r + bl.h, -1, -1]].map(([i, j, su, sv]) => ({ n: nodeAt(i, j), su, sv })).filter((q) => q.n?.rb), last = [S.length - 1, Q.length - 1];
    for (let j = 0; j <= last[1]; j++) { grid.push([]); for (let i = 0; i <= last[0]; i++) { let p = blockPoint(bl, S[i], Q[j], PAVE - 0.1), low = i === 0 || j === 0 || i === last[0] || j === last[1]; for (const { n } of rbs) { if (Math.hypot(p[0] - n.x, p[1] - n.z) > 40) continue; const [u, v] = invP(...p), du = (u - n.i) * n.lu, dv = (v - n.j) * n.lv, d = Math.hypot(du, dv), m = RB_R + PAVE - 0.14; if (d < m) { p = P(n.i + (du / d) * m / n.lu, n.j + (dv / d) * m / n.lv); low = true; } } grid[j].push(g3(p, KERB - (low ? 0.035 : 0.006))); } }
    for (let j = 0; j < last[1]; j++) for (let i = 0; i < last[0]; i++) { const a = grid[j + 1][i], c = grid[j + 1][i + 1], d = grid[j][i + 1], e = grid[j][i]; drape(a, c, d, e, L[ln], wuv(a, tile), wuv(c, tile), wuv(d, tile), wuv(e, tile), tint); }
    // beside a roundabout the pavement swings away from the straight edge of the block: fill the wedge at either end of the curve
    for (const { n, su, sv } of rbs) { const back = corner(n, su, sv, PAVE).map(([u, v]) => P(u, v)), m = back.length, wedge = (pts, hub) => { for (let k = 0; k < pts.length - 1; k++) { const q = [hub, pts[k], pts[k + 1]].map((p, z) => g3(p, KERB - (z ? 0.012 : 0.03))); if ((q[1][0] - q[0][0]) * (q[2][2] - q[0][2]) - (q[1][2] - q[0][2]) * (q[2][0] - q[0][0]) > 0) q.reverse(); drape(q[0], q[1], q[2], q[2], L[ln], wuv(q[0], tile), wuv(q[1], tile), wuv(q[2], tile), wuv(q[2], tile), tint); } }, h = Math.ceil(m / 2), v0 = sv > 0 ? n.vS : n.vN, u0 = su > 0 ? n.uE : n.uW, far = 0.9;
      wedge(back.slice(0, h), P(U(n.i, v0, su * (halfU(n.i) + PAVE + far)), v0)); wedge(back.slice(h - 1), P(u0, V(n.j, u0, sv * (halfV(n.j) + PAVE + far)))); }
  }
  // Outer edges of each town: a pavement that opens where a country road leaves, and a strip of verge to meet the fields
  const grass = [0.95, 0.97, 0.88], verge = (kerb, back, tint = grass, lay = L.grass) => { for (let k = 0; k < kerb.length - 1; k++) { const a = kerb[k], c = kerb[k + 1], d = back[k + 1], e = back[k]; if (Math.hypot(a[0] - c[0], a[1] - c[1]) + Math.hypot(d[0] - e[0], d[1] - e[1]) < 0.02) continue; b.at(a[0], a[1]); const q = [g3(c, KERB - 0.03), g3(a, KERB - 0.03), g3(e, KERB - 0.03), g3(d, KERB - 0.03)]; drape(q[0], q[1], q[2], q[3], lay, ...q.map((p) => wuv(p, 7)), tint); } };
  const span = (fn, a, c, n) => { const o = []; for (let k = 0; k <= n; k++) o.push(fn(lerp(a, c, k / n))); return o; }, mask = new Mask(), town = (o, nu, nv, coast) => {
    const i0 = o, i1 = o + nu, j0 = o, j1 = o + nv, uL = (e) => U(i0, j0, -(halfU(i0) + e)), uR = (e) => U(i1, j0, halfU(i1) + e), vT = (i, e) => V(j0, i, -(halfV(j0) + e)), vB = (i, e) => (coast ? j1 + 0.06 : V(j1, i, halfV(j1) + e)), uLs = (e) => U(i0, j1, -(halfU(i0) + e)), uRs = (e) => U(i1, j1, halfU(i1) + e);
    const N = (e) => (u) => P(u, V(j0, u, -(halfV(j0) + e))), S = (e) => (u) => P(u, V(j1, u, halfV(j1) + e)), Wd = (e) => (v) => P(U(i0, v, -(halfU(i0) + e)), v), Ed = (e) => (v) => P(U(i1, v, halfU(i1) + e), v), pt = (r) => r.map(([u, v]) => P(u, v));
    /* each side as pieces of [points at any distance back], walked with the town on the left */
    const side = (fn, ends, arms, far, near) => { const l = []; let from = 0; for (const n of arms) { const f0 = from; l.push((e) => span(fn(e), f0 ? near(f0) : ends(e)[0], far(n), 40)); l.push((e) => pt(far.c(n, e)), null, (e) => pt(near.c(n, e))); from = n; } l.push((e) => span(fn(e), from ? near(from) : ends(e)[0], ends(e)[1], arms.length ? 60 : 150)); return l.filter(Boolean); }, K = (get, c) => Object.assign(get, { c }), arm = (d) => nodes.filter((n) => !n.free && n[d] && ((d === 'n' && n.j === j0) || (d === 's' && n.j === j1 && !coast) || (d === 'w' && n.i === i0) || (d === 'e' && n.i === i1)));
    const sides = [side(N, (e) => [uR(0), uL(0)], arm('n').sort((a, c) => c.i - a.i), K((n) => n.uE, (n, e) => corner(n, 1, -1, e).reverse()), K((n) => n.uW, (n, e) => corner(n, -1, -1, e))), side(Wd, (e) => [vT(i0, e), vB(i0, e)], arm('w').sort((a, c) => a.j - c.j), K((n) => n.vN, (n, e) => corner(n, -1, -1, e)), K((n) => n.vS, (n, e) => corner(n, -1, 1, e).reverse())), side(Ed, (e) => [vB(i1, e), vT(i1, e)], arm('e').sort((a, c) => c.j - a.j), K((n) => n.vS, (n, e) => corner(n, 1, 1, e)), K((n) => n.vN, (n, e) => corner(n, 1, -1, e).reverse()))];
    if (!coast) sides.push(side(S, (e) => [uLs(0), uRs(0)], arm('s').sort((a, c) => a.i - c.i), K((n) => n.uW, (n, e) => corner(n, -1, 1, e).reverse()), K((n) => n.uE, (n, e) => corner(n, 1, 1, e))));
    for (const l of sides) for (const g of l) { pave(g(0), g(PAVE), false); verge(g(PAVE - 0.1), g(PAVE + 3.8)); }
    const flat = (lift, lay, tint, tile, ...p) => { const q = p.map((c) => g3(c, KERB - lift)); if ((q[1][0] - q[0][0]) * (q[2][2] - q[0][2]) - (q[1][2] - q[0][2]) * (q[2][0] - q[0][0]) > 0) q.reverse(); b.at(q[0][0], q[0][2]); drape(q[0], q[1], q[2], q[3] || q[2], lay, ...[0, 1, 2, 3].map((k) => wuv(q[k] || q[2], tile)), tint); };
    for (const [row, col, u, v] of [[N, Wd, uL(0), (e) => vT(i0, e)], [N, Ed, uR(0), (e) => vT(i1, e)], ...(coast ? [] : [[S, Wd, uLs(0), (e) => vB(i0, e)], [S, Ed, uRs(0), (e) => vB(i1, e)]])]) { flat(0.004, L.paving, [0.98, 0.96, 0.93], 2.6, row(0)(u), row(PAVE)(u), col(PAVE)(v(PAVE))); flat(0.03, L.grass, grass, 7, row(PAVE - 0.1)(u), row(PAVE + 3.8)(u), col(PAVE + 3.8)(v(PAVE + 3.8))); flat(0.03, L.grass, grass, 7, row(PAVE - 0.1)(u), col(PAVE + 3.8)(v(PAVE + 3.8)), col(PAVE - 0.1)(v(PAVE - 0.1))); } // the outer corners
    const line = (fn, a, c) => span(fn(PAVE - 0.3), a, c, 120), poly = [...line(N, uL(PAVE), uR(PAVE)), ...line(Ed, vT(i1, PAVE), vB(i1, PAVE)), ...(coast ? [] : line(S, uRs(PAVE), uLs(PAVE))), ...line(Wd, vB(i0, PAVE), vT(i0, PAVE))]; mask.poly(poly);
    if (coast) { const zq = 440 + halfV(NV) + 0.05; for (const e of [Wd, Ed]) { const a = e(-0.05)(NV + 0.055), c = e(PAVE)(NV + 0.055); flat(0.004, L.paving, [0.98, 0.96, 0.93], 2.6, a, c, [c[0], zq], [a[0], zq]); const g = e(PAVE + 3.8)(NV + 0.055); flat(0.03, L.grass, grass, 7, c, g, [g[0], zq], [c[0], zq]); } } // where the side roads meet the promenade
  };
  town(0, NU, NV, true); town(LO, NU2, NV2, false);
  // Country roads: a kerb, then verge, on both sides; and round the outside of their roundabouts
  for (const e of edges) { mask.edge(e, 0.4); if (e.line !== 'c') continue; const n = Math.round(e.len / 5); for (const s of [-1, 1]) { const l = (o) => { const q = []; for (let k = 0; k <= n; k++) q.push(edgePoint(e, k / n, s * (e.half + o))); return s < 0 ? q.reverse() : q; }, dry = (p) => deckAt(p[0], p[1]) < terrain(p[0], p[1]) - 0.05, A = l(0), B = l(0.22), C = l(3.9); for (let k = 0; k < n; k++) { if (!dry(A[k]) || !dry(A[k + 1])) continue; rim([A[k + 1], A[k]], [B[k + 1], B[k]]); verge([B[k + 1], B[k]], [C[k + 1], C[k]], vergeTint); } } }
  for (const n of nodes) { mask.poly(n.ring); if (!n.free) continue; const [a, c, d] = [0, 0.22, 3.9].map((x) => roundOutline(n, x).arcs); a.forEach((p, k) => { rim(p.slice().reverse(), c[k].slice().reverse()); verge(c[k].slice().reverse(), d[k].slice().reverse(), vergeTint); }); }
  for (const [x0, z0, x1, z1, lay, tint, tile] of Object.values(PAVED)) { mask.rect(x0, z0, x1, z1); const nx = Math.ceil((x1 - x0) / 24), nz = Math.ceil((z1 - z0) / 24); for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const X = [lerp(x0, x1, i / nx), lerp(x0, x1, (i + 1) / nx)], Z = [lerp(z0, z1, j / nz), lerp(z0, z1, (j + 1) / nz)], q = [[X[0], Z[1]], [X[1], Z[1]], [X[1], Z[0]], [X[0], Z[0]]].map((p) => g3(p, 0)); b.at((X[0] + X[1]) / 2, (Z[0] + Z[1]) / 2); drape(...q, L[lay], ...q.map((p) => wuv(p, tile)), tint); } }
  mask.rect(-760, 440, COAST_X, COAST_Z); maskRail(mask); mask.done(); land(b, mask);
  // Promenade / quay strip along the south, full width of the map
  const zK = 440 + halfV(NV); for (let x = -760; x < COAST_X; x += 8) { const x1 = Math.min(x + 8, COAST_X), y = KERB; const q = (px, pz, dy = y) => [px, T(px, pz) + dy, pz], tl = x < 400 ? L.paving : L.concrete; b.at(x, 450); b.quad(q(x1, zK, -0.06), q(x, zK, -0.06), q(x, zK), q(x1, zK), L.kerb, [0.2, x1 / 3.6, 0.35, x / 3.6]); for (const [z0, z1] of [[zK, 454], [454, COAST_Z]]) drape(q(x, z1), q(x1, z1), q(x1, z0), q(x, z0), tl, wuv(q(x, z1), 3), wuv(q(x1, z1), 3), wuv(q(x1, z0), 3), wuv(q(x, z0), 3), x < -248 ? [1.0, 0.93, 0.85] : [0.92, 0.92, 0.92]);
    b.quad(q(x, COAST_Z, -10), q(x1, COAST_Z, -10), q(x1, COAST_Z, y), q(x, COAST_Z, y), L.stone, [x / 4, 0, x1 / 4, 2.6], [0.62, 0.6, 0.56], 0.5, 1); }
  const field = (xs, zs, pt, layerFn, tile = 7) => { const g = zs.map((zz) => xs.map((xx) => pt(xx, zz))); for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) { const a = g[j + 1][i], c = g[j + 1][i + 1], d = g[j][i + 1], e = g[j][i], [lay, tint] = layerFn((a[0] + d[0]) / 2, (a[2] + d[2]) / 2, (a[1] + d[1]) / 2); drape(a, c, d, e, L[lay], wuv(a, tile), wuv(c, tile), wuv(d, tile), wuv(e, tile), tint); } };
  const lin = (a, c, n) => Array.from({ length: n + 1 }, (_, k) => lerp(a, c, k / n)), g4 = (x, z) => [x, terrain(x, z) + KERB - 0.01, z], top = P(U(0, 0, -halfU(0)), V(0, 0, -halfV(0)))[1];
  for (let z = -1484; z < COAST_Z; z += 10) { b.at(COAST_X, z); const z1 = Math.min(z + 10, COAST_Z), y0 = terrain(COAST_X, z) + KERB, y1 = terrain(COAST_X, z1) + KERB; b.quad([COAST_X, -8, z1], [COAST_X, -8, z], [COAST_X, y0, z], [COAST_X, y1, z1], L.stone, [z1 / 4, 0, z / 4, 3], [0.6, 0.58, 0.55], 0.5, 1); }
  for (let x = -960; x < -760; x += 10) { b.at(x, COAST_Z); const y = (px) => terrain(px, COAST_Z) + KERB - 0.01; b.quad([x, -10, COAST_Z], [x + 10, -10, COAST_Z], [x + 10, y(x + 10), COAST_Z], [x, y(x), COAST_Z], L.stone, [x / 4, 0, (x + 10) / 4, 2.6], [0.62, 0.6, 0.56], 0.5, 1); }
  // bedrock: one unbroken sheet just below the streets, so that nothing can ever show the sea underneath
  field(lin(-716, COAST_X - 0.5, 122), lin(top - 20, COAST_Z - 0.5, 90), (x, z) => [x, terrain(x, z) - 0.16, z], () => ['asphalt', [1, 1, 1]], 8);
  // beach
  field(lin(-960, -248, 70), lin(COAST_Z + 0.02, 640, 22), (x, z) => g4(x, z), (x, z, y) => ['sand', y < 0.35 ? [0.62, 0.58, 0.54] : [1, 1, 1]], 6);
  // piers and quays
  for (const p of PLATFORMS) {
    const f = { x: 0, y: 0, z: 0, cos: 1, sin: 0 }, timber = p.id.startsWith('pier') || p.id === 'finger', lay = timber ? L.deck : L.concrete, depth = timber ? 0.5 : 10, col = timber ? [0.95, 0.92, 0.88] : [0.82, 0.8, 0.78];
    for (let x = p.x0; x < p.x1 - 0.01; x += 20) for (let z = Math.abs(p.y - 3.33) < 0.1 ? COAST_Z : p.z0, first = z; z < p.z1 - 0.01; z += 20) { const x1 = Math.min(p.x1, x + 20), z1 = Math.min(p.z1, z + 20); b.at(x, z); const s = (x === p.x0 ? 'l' : '') + (x1 === p.x1 ? 'r' : '') + (z === first ? 'b' : '') + (z1 === p.z1 ? 'f' : ''); b.box(f, x, p.y - depth, z, x1, p.y, z1, lay, col, { sides: s, tile: timber ? 3 : 5, top: lay, bottom: timber }); }
    if (timber) for (let x = p.x0 + 1.5; x <= p.x1 - 1; x += (p.x1 - p.x0 - 3) / Math.round((p.x1 - p.x0) / 8)) for (let z = p.z0 + 4; z < p.z1; z += 9) { b.at(x, z); b.cyl(x, -9, z, 0.32, 0.3, p.y + 8.6, 8, L.rust, [0.55, 0.55, 0.55], { cap: false }); }
  }
  return mask;
}

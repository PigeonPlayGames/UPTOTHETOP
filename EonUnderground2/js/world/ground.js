// Roads, junctions, pavements, block interiors and the open country around the town.
import { P, U, V, NU, NV, nodes, edges, blocks, nodeAt, corner, blockRing, blockPoint, edgePoint, terrain, halfU, halfV, isMainU, isMainV, PAVE, PLATFORMS, COAST_X, COAST_Z, RB_IN, RB_R } from './layout.js';
import { L } from './builder.js';
import { rng, lerp } from '../core/util.js';

export const KERB = 0.13;
const T = (x, z) => terrain(x, Math.min(z, COAST_Z - 0.01));
/** What covers the middle of each kind of block: [layer, tint, tile size]. */
const FLOOR = { V: ['grass', [1, 1, 1], 5], P: ['grass', [1.0, 1.05, 0.95], 5], T: ['grass', [0.92, 0.95, 0.9], 5], I: ['concrete', [0.72, 0.71, 0.69], 6], G: ['dirt', [1, 1, 1], 6], Y: ['dirt', [0.9, 0.86, 0.8], 6], S: ['asphalt', [1.25, 1.22, 1.18], 7], F: ['grass', [0.9, 0.92, 0.85], 5], O: ['paving', [0.95, 0.96, 1], 3], K: ['grass', [1, 1, 1], 5], Q: ['paving', [1, 0.98, 0.94], 3], W: ['concrete', [0.75, 0.73, 0.7], 6], M: ['cobble', [0.95, 0.92, 0.88], 4], D: ['concrete', [0.8, 0.79, 0.77], 6], H: ['asphalt', [1.3, 1.27, 1.22], 7] };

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
      const row = LAT.map((o) => g3(edgePoint(e, k / n, o * e.half), 0));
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
  // Junctions: a fan from the centre out to the kerb corners
  for (const n of nodes) {
    const ring = [], straight = (fn, a, c) => { for (let k = 0; k <= 6; k++) ring.push(fn(lerp(a, c, k / 6))); };
    const push = (arr) => ring.push(...arr);
    if (n.n && n.e) push(corner(n, 1, -1, 0)); else if (!n.n && n.e && n.w) straight((u) => [u, V(n.j, u, -halfV(n.j))], n.uW, n.uE);
    if (n.e && n.s) push(corner(n, 1, 1, 0).reverse()); else if (!n.e && n.n && n.s) straight((v) => [U(n.i, v, halfU(n.i)), v], n.vN, n.vS);
    if (n.s && n.w) push(corner(n, -1, 1, 0)); else if (!n.s && n.e && n.w) straight((u) => [u, V(n.j, u, halfV(n.j))], n.uE, n.uW);
    if (n.w && n.n) push(corner(n, -1, -1, 0).reverse()); else if (!n.w && n.n && n.s) straight((v) => [U(n.i, v, -halfU(n.i)), v], n.vS, n.vN);
    if (n.arms === 2 && ring.length) { // outer elbow of a bend
      if (!n.n && !n.w) push([[U(n.i, n.vS, -halfU(n.i)), n.vS], [U(n.i, n.j, -halfU(n.i)), V(n.j, n.i, -halfV(n.j))], [n.uE, V(n.j, n.uE, -halfV(n.j))]]);
      if (!n.n && !n.e) push([[n.uW, V(n.j, n.uW, -halfV(n.j))], [U(n.i, n.j, halfU(n.i)), V(n.j, n.i, -halfV(n.j))], [U(n.i, n.vS, halfU(n.i)), n.vS]]);
      if (!n.s && !n.w) push([[n.uE, V(n.j, n.uE, halfV(n.j))], [U(n.i, n.j, -halfU(n.i)), V(n.j, n.i, halfV(n.j))], [U(n.i, n.vN, -halfU(n.i)), n.vN]]);
      if (!n.s && !n.e) push([[U(n.i, n.vN, halfU(n.i)), n.vN], [U(n.i, n.j, halfU(n.i)), V(n.j, n.i, halfV(n.j))], [n.uW, V(n.j, n.uW, halfV(n.j))]]);
    }
    const pts = ring.map(([u, v]) => P(u, v)); n.ring = pts;
    pts.sort((p, q) => Math.atan2(p[1] - n.z, p[0] - n.x) - Math.atan2(q[1] - n.z, q[0] - n.x));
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
    }
  };
  const W2 = (ring) => ring.map(([u, v]) => P(u, v));
  for (const bl of blocks) {
    pave(W2(blockRing(bl, 0)), W2(blockRing(bl, PAVE)));
    const [ln, tint, tile] = FLOOR[bl.type], s = Math.round(bl.w * 14), t = Math.round(bl.h * 12), grid = [];
    const rbs = [[bl.c, bl.r], [bl.c + bl.w, bl.r], [bl.c, bl.r + bl.h], [bl.c + bl.w, bl.r + bl.h]].map(([i, j]) => nodeAt(i, j)).filter((n) => n?.rb);
    for (let j = 0; j <= t; j++) { grid.push([]); for (let i = 0; i <= s; i++) { let p = blockPoint(bl, i / s, j / t, PAVE - 0.12); for (const n of rbs) { const d = Math.hypot(p[0] - n.x, p[1] - n.z), m = RB_R + PAVE - 0.4; if (d < m) p = [n.x + ((p[0] - n.x) / d) * m, n.z + ((p[1] - n.z) / d) * m]; } grid[j].push(g3(p, KERB - 0.015)); } }
    for (let j = 0; j < t; j++) for (let i = 0; i < s; i++) { const a = grid[j + 1][i], c = grid[j + 1][i + 1], d = grid[j][i + 1], e = grid[j][i]; drape(a, c, d, e, L[ln], wuv(a, tile), wuv(c, tile), wuv(d, tile), wuv(e, tile), tint); }
  }
  // Outer edges of the ring road: pavement, then open ground
  const outer = [];
  const run = (fn, a, c, n) => { const r = []; for (let k = 0; k <= n; k++) r.push(fn(lerp(a, c, k / n))); return r; };
  const north = (e) => (u) => P(u, V(0, u, -(halfV(0) + e))), west = (e) => (v) => P(U(0, v, -(halfU(0) + e)), v), east = (e) => (v) => P(U(NU, v, halfU(NU) + e), v), south = (e) => (u) => P(u, V(NV, u, halfV(NV) + e));
  const uL = U(0, 0, -(halfU(0))), uR = U(NU, 0, halfU(NU)), vT = V(0, 0, -halfV(0));
  pave(run(north(0), uR, uL, 150), run(north(PAVE), uR, uL, 150), false); pave(run(west(0), V(0, 0, -halfV(0)), NV + 0.06, 110), run(west(PAVE), V(0, 0, -halfV(0) - PAVE), NV + 0.06, 110), false);
  pave(run(east(0), NV + 0.06, V(0, NU, -halfV(0)), 110), run(east(PAVE), NV + 0.06, V(0, NU, -halfV(0) - PAVE), 110), false);
  // Promenade / quay strip along the south, full width of the map
  const zK = 440 + halfV(NV); for (let x = -760; x < COAST_X; x += 8) { const x1 = Math.min(x + 8, COAST_X), y = KERB; const q = (px, pz, dy = y) => [px, T(px, pz) + dy, pz], tl = x < 400 ? L.paving : L.concrete; b.at(x, 450); b.quad(q(x1, zK, -0.06), q(x, zK, -0.06), q(x, zK), q(x1, zK), L.kerb, [0.2, x1 / 3.6, 0.35, x / 3.6]); for (const [z0, z1] of [[zK, 454], [454, COAST_Z]]) drape(q(x, z1), q(x1, z1), q(x1, z0), q(x, z0), tl, wuv(q(x, z1), 3), wuv(q(x1, z1), 3), wuv(q(x1, z0), 3), wuv(q(x, z0), 3), x < -248 ? [1.0, 0.93, 0.85] : [0.92, 0.92, 0.92]);
    b.quad(q(x, COAST_Z, -10), q(x1, COAST_Z, -10), q(x1, COAST_Z, y), q(x, COAST_Z, y), L.stone, [x / 4, 0, x1 / 4, 2.6], [0.62, 0.6, 0.56], 0.5, 1); }
  const field = (xs, zs, pt, layerFn, tile = 7) => { const g = zs.map((zz) => xs.map((xx) => pt(xx, zz))); for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) { const a = g[j + 1][i], c = g[j + 1][i + 1], d = g[j][i + 1], e = g[j][i], [lay, tint] = layerFn((a[0] + d[0]) / 2, (a[2] + d[2]) / 2, (a[1] + d[1]) / 2); drape(a, c, d, e, L[lay], wuv(a, tile), wuv(c, tile), wuv(d, tile), wuv(e, tile), tint); } };
  const lin = (a, c, n) => Array.from({ length: n + 1 }, (_, k) => lerp(a, c, k / n)), g4 = (x, z) => [x, terrain(x, z) + KERB - 0.02, z];
  const moor = (x, z, y) => (y < 0.9 ? ['stone', [0.55, 0.52, 0.48]] : y > 60 ? ['grass', [0.95, 0.85, 0.72]] : ['grass', [0.95, 0.97, 0.88]]);
  // north moor: from the ring road up into the hills
  field(lin(-1300, 1300, 104), lin(0, 1, 26), (x, t) => { const uu = lin(-0.06, NU + 0.06, 300); let zr = -600; if (north.cache === undefined) { north.cache = uu.map((u) => north(PAVE - 0.1)(u)); } const c = north.cache; if (x <= c[0][0]) zr = c[0][1]; else if (x >= c[c.length - 1][0]) zr = c[c.length - 1][1]; else for (let k = 0; k < c.length - 1; k++) if (x >= c[k][0] && x <= c[k + 1][0]) { zr = lerp(c[k][1], c[k + 1][1], (x - c[k][0]) / (c[k + 1][0] - c[k][0])); break; } const z = lerp(-1500, zr, 1 - Math.pow(1 - t, 1.8)); return g4(x, z); }, moor);
  const edgeX = (fn) => { const c = lin(-0.12, NV + 0.15, 300).map(fn); return (z) => { for (let k = 0; k < c.length - 1; k++) if (z >= c[k][1] && z <= c[k + 1][1]) return lerp(c[k][0], c[k + 1][0], (z - c[k][1]) / (c[k + 1][1] - c[k][1] || 1)); return z < c[0][1] ? c[0][0] : c[c.length - 1][0]; }; };
  const wx = edgeX(west(PAVE - 0.1)), ex = edgeX(east(PAVE - 0.1)), zs = lin(-660, COAST_Z, 96);
  field(lin(0, 1, 22), zs, (t, z) => g4(lerp(-960, wx(z), t), z), moor); field(lin(0, 1, 6), zs, (t, z) => g4(lerp(ex(z), COAST_X, t), z), (x, z) => (z > 60 ? ['concrete', [0.75, 0.74, 0.7]] : ['grass', [0.9, 0.92, 0.82]]));
  for (let z = -700; z < 640; z += 10) { b.at(COAST_X, z); const y0 = terrain(COAST_X, Math.min(z, COAST_Z)) + KERB, y1 = terrain(COAST_X, Math.min(z + 10, COAST_Z)) + KERB; b.quad([COAST_X, -8, z + 10], [COAST_X, -8, z], [COAST_X, y0, z], [COAST_X, y1, z + 10], L.stone, [z / 4, 0, z / 4 - 2.5, 3], [0.6, 0.58, 0.55], 0.5, 1); }
  // beach
  field(lin(-960, -248, 70), lin(COAST_Z + 0.02, 640, 22), (x, z) => g4(x, z), (x, z, y) => ['sand', y < 0.35 ? [0.62, 0.58, 0.54] : [1, 1, 1]], 6);
  // piers and quays
  for (const p of PLATFORMS) {
    const f = { x: 0, y: 0, z: 0, cos: 1, sin: 0 }, timber = p.id.startsWith('pier') || p.id === 'finger', lay = timber ? L.deck : L.concrete, depth = timber ? 0.5 : 10, col = timber ? [0.95, 0.92, 0.88] : [0.82, 0.8, 0.78];
    for (let x = p.x0; x < p.x1 - 0.01; x += 20) for (let z = p.z0; z < p.z1 - 0.01; z += 20) { const x1 = Math.min(p.x1, x + 20), z1 = Math.min(p.z1, z + 20); b.at(x, z); const s = (x === p.x0 ? 'l' : '') + (x1 === p.x1 ? 'r' : '') + (z === p.z0 ? 'b' : '') + (z1 === p.z1 ? 'f' : ''); b.box(f, x, p.y - depth, z, x1, p.y, z1, lay, col, { sides: s, tile: timber ? 3 : 5, top: lay, bottom: timber }); }
    if (timber) for (let x = p.x0 + 1.5; x <= p.x1 - 1; x += (p.x1 - p.x0 - 3) / Math.round((p.x1 - p.x0) / 8)) for (let z = p.z0 + 4; z < p.z1; z += 9) { b.at(x, z); b.cyl(x, -9, z, 0.32, 0.3, p.y + 8.6, 8, L.rust, [0.55, 0.55, 0.55], { cap: false }); }
  }
}

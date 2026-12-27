// The master plan of Harrowmouth.
// The street network is a lattice of named roads bent by a smooth warp, so streets curve
// naturally while junctions stay clean. Everything (roads, pavements, blocks, traffic lanes,
// the minimap) is generated from this file.
import { clamp, lerp, sat, smooth } from '../core/util.js';

const XS = [-700, -560, -430, -310, -195, -85, 25, 150, 285, 420, 560, 690];
const ZS = [-590, -455, -330, -215, -105, 0, 105, 215, 330, 440];
export const NU = XS.length - 1, NV = ZS.length - 1;     // number of columns / rows of cells
export const COAST_Z = 462, COAST_X = 748;               // sea walls
export const PAVE = 3.6;                                  // pavement width

export const ROADS_U = ['Western Approach', 'Gull Street', 'Tannery Road', 'Chapel Street', 'Lantern Street', 'Ropewalk', 'Commercial Road', 'Mercer Street', 'Foundry Lane', 'Gasworks Road', 'Dock Road', 'Eastern Way'];
export const ROADS_V = ['Moor Road', 'Beacon Rise', 'Signal Street', 'Hope Street', 'Station Road', 'High Street', 'Fish Street', 'Customs Row', 'Bonded Lane', 'Marine Parade'];
const MAIN_U = new Set([6]), MAIN_V = new Set([5, 9]);
export const HALF_MAIN = 7.2, HALF_STREET = 5.2;
export const halfU = (i) => (MAIN_U.has(i) ? HALF_MAIN : HALF_STREET);
export const halfV = (j) => (MAIN_V.has(j) ? HALF_MAIN : HALF_STREET);
export const isMainU = (i) => MAIN_U.has(i), isMainV = (j) => MAIN_V.has(j);

// District of each cell, north to south.
const MAP = [
  'VVPPVTTTIII',
  'VVPPVTTGGIY',
  'TVVTTSTFFII',
  'TTTTSOOFFFI',
  'TTKTSOOOSWW',
  'TTTSSOOQSWW',
  'TTSSMMSSWWW',
  'HTSSSSSSWDD',
  'HHHSSSSSDDD',
];
export const DISTRICT_NAMES = { V: 'Beacon Hill', P: 'Beacon Park', T: 'Millbank', I: 'Gasworks', G: 'Gasworks', Y: 'Breaker Row', S: 'Old Town', F: 'Harrow Heights', O: 'The Exchange', K: 'St Brannoc’s', Q: 'The Exchange', W: 'Bonded Docks', M: 'Market Square', D: 'Container Port', H: 'Marine Parade' };
// Cells merged into bigger blocks (column, row, width, height). Merging removes the street between.
const MERGE = [
  [2, 0, 2, 2], [7, 1, 2, 1], [4, 6, 2, 1], [9, 7, 2, 2], [7, 2, 2, 2], [0, 0, 1, 2],
  [0, 2, 1, 2], [3, 2, 1, 2], [5, 0, 2, 1], [5, 3, 1, 2], [9, 4, 1, 2], [10, 5, 1, 2], [2, 6, 2, 1], [0, 4, 1, 2], [9, 0, 1, 2], [6, 7, 1, 2],
];
export const ROUNDABOUTS = [[6, 5], [2, 5], [8, 5]];
export const RB_R = 19;       // roundabout outer kerb radius
export const RB_IN = 8.5;     // central island radius
const FIL = 6.5;              // kerb corner radius

// ---- smooth interpolation through the lattice lines -------------------------------------------
function spline(arr, t) {
  const n = arr.length - 1;
  if (t <= 0) return arr[0] + t * (arr[1] - arr[0]);
  if (t >= n) return arr[n] + (t - n) * (arr[n] - arr[n - 1]);
  const i = Math.floor(t), f = t - i;
  const p1 = arr[i], p2 = arr[i + 1], p0 = i ? arr[i - 1] : 2 * p1 - p2, p3 = i + 2 <= n ? arr[i + 2] : 2 * p2 - p1;
  return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f * f * f);
}
/** Lattice (u,v) to world (x,z). */
export function P(u, v) {
  const flat = 1 - smooth(6.6, 9, v), cu = clamp(u, -1, NU + 1), cv = clamp(v, -1, NV + 1);
  const wx = 26 * Math.sin(cv * 0.75 + 0.6) * flat + 9 * Math.sin(cu * 1.1 + cv * 0.5) * flat;
  const wz = (22 * Math.sin(cu * 0.62 + 0.9) + 8 * Math.sin(cu * 0.3 - cv * 0.9)) * flat;
  return [spline(XS, u) + wx, spline(ZS, v) + wz];
}
const E = 1e-3;
function jac(u, v) {
  const a = P(u + E, v), b = P(u - E, v), c = P(u, v + E), d = P(u, v - E);
  return [(a[0] - b[0]) / (2 * E), (a[1] - b[1]) / (2 * E), (c[0] - d[0]) / (2 * E), (c[1] - d[1]) / (2 * E)];
}
/** Lattice u of a point `o` metres east of column road i, at height v. */
export function U(i, v, o) { const [a, b, c, d] = jac(i, v); return i + (o * Math.hypot(c, d)) / Math.abs(a * d - b * c); }
/** Lattice v of a point `o` metres south of row road j, at u. */
export function V(j, u, o) { const [a, b, c, d] = jac(u, j); return j + (o * Math.hypot(a, b)) / Math.abs(a * d - b * c); }
/** World to lattice by Newton iteration. */
export function invP(x, z) {
  let u = clamp((x + 700) / 126, -3, NU + 3), v = clamp((z + 590) / 114, -3, NV + 3);
  for (let k = 0; k < 12; k++) {
    const p = P(u, v), [a, b, c, d] = jac(u, v), det = a * d - b * c, ex = x - p[0], ez = z - p[1];
    const du = (d * ex - c * ez) / det, dv = (-b * ex + a * ez) / det;
    u += clamp(du, -1, 1); v += clamp(dv, -1, 1);
    if (Math.abs(du) + Math.abs(dv) < 1e-5) break;
  }
  return [u, v];
}

// ---- terrain ----------------------------------------------------------------------------------
const gauss = (x, z, cx, cz, s) => Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (2 * s * s));
/** Natural ground height, before kerbs and platforms. Mirrored in GLSL in materials.js. */
export function terrain(x, z) {
  let h = 3.2 + smooth(380, -560, z) * 15 + 50 * gauss(x, z, -312, -470, 150) + 9 * gauss(x, z, 400, -330, 190);
  if (z < -600) h += Math.pow((-600 - z) / 100, 1.3) * 7.5 * (0.62 + 0.2 * Math.sin(x * 0.0043 + 1.2) + 0.12 * Math.sin(x * 0.0117 + z * 0.006) + 0.07 * Math.sin(x * 0.027 - z * 0.013));
  if (x < -735) h = lerp(h, -7, smooth(-735, -900, x));
  if (z > COAST_Z || x > COAST_X) {
    if (x < -248 && z > COAST_Z) return x < -735 ? Math.min(h, 1.7 - (z - COAST_Z) * 0.045) : 1.7 - (z - COAST_Z) * 0.045;
    return -7;
  }
  return h;
}
export const TERRAIN_GLSL = /* glsl */`
float tGauss(vec2 p, vec2 c, float s){ vec2 d=p-c; return exp(-dot(d,d)/(2.*s*s)); }
float terrainH(vec2 p){
  float h = 3.2 + smoothstep(380.,-560.,p.y)*15. + 50.*tGauss(p,vec2(-312.,-470.),150.) + 9.*tGauss(p,vec2(400.,-330.),190.);
  if(p.y>${COAST_Z.toFixed(1)}||p.x>${COAST_X.toFixed(1)}) h = 3.2;
  return h;
}`;
/** Flat decks standing over the water or ground. */
export const PLATFORMS = [
  { id: 'pier', x0: -392, x1: -368, z0: 460, z1: 662, y: 4.3 },
  { id: 'pierhead', x0: -412, x1: -348, z0: 600, z1: 672, y: 4.3 },
  { id: 'finger', x0: 52, x1: 68, z0: 460, z1: 566, y: 3.3 },
  { id: 'breakwater', x0: 226, x1: 238, z0: 460, z1: 720, y: 3.6 },
  { id: 'terminal', x0: 420, x1: 748, z0: 460, z1: 628, y: 3.33 },
];
export function platformAt(x, z) {
  let y = -99;
  for (const p of PLATFORMS) if (x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1 && p.y > y) y = p.y;
  return y;
}

// ---- blocks, nodes and edges ---------------------------------------------------------------------
const owner = Array.from({ length: NV }, () => new Array(NU).fill(-1));
/** Blocks: rectangles of merged cells. */
export const blocks = [];
for (const [c, r, w, h] of MERGE) {
  const id = blocks.length;
  blocks.push({ id, c, r, w, h, type: MAP[r][c] });
  for (let j = r; j < r + h; j++) for (let i = c; i < c + w; i++) owner[j][i] = id;
}
for (let r = 0; r < NV; r++) for (let c = 0; c < NU; c++) if (owner[r][c] < 0) {
  owner[r][c] = blocks.length;
  blocks.push({ id: blocks.length, c, r, w: 1, h: 1, type: MAP[r][c] });
}
const own = (c, r) => (c < 0 || r < 0 || c >= NU || r >= NV ? -1 : owner[r][c]);
export const cellType = (c, r) => (c < 0 || r < 0 || c >= NU || r >= NV ? null : MAP[r][c]);
/** Is there a road along column line i between rows j and j+1? */
const hasU = (i, j) => j >= 0 && j < NV && i >= 0 && i <= NU && own(i - 1, j) !== own(i, j);
const hasV = (j, i) => i >= 0 && i < NU && j >= 0 && j <= NV && own(i, j - 1) !== own(i, j);

/** Junctions. arms: n,s,e,w booleans; uW,uE,vN,vS are the lattice coordinates where the arms start. */
export const nodes = [];
const nodeGrid = Array.from({ length: NV + 1 }, () => new Array(NU + 1).fill(null));
for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
  const n = { i, j, n: hasU(i, j - 1), s: hasU(i, j), w: hasV(j, i - 1), e: hasV(j, i) };
  const arms = n.n + n.s + n.w + n.e;
  if (arms < 2) continue;
  n.id = nodes.length; n.arms = arms;
  n.rb = ROUNDABOUTS.some(([a, b]) => a === i && b === j);
  const ru = halfU(i), rv = halfV(j), cut = n.rb ? RB_R + 6 : 0;
  n.uW = U(i, j, -(n.rb ? cut : ru + FIL)); n.uE = U(i, j, n.rb ? cut : ru + FIL);
  n.vN = V(j, i, -(n.rb ? cut : rv + FIL)); n.vS = V(j, i, n.rb ? cut : rv + FIL);
  [n.x, n.z] = P(i, j); n.y = terrain(n.x, n.z);
  n.out = [];
  n.signal = !n.rb && arms === 4 && (isMainU(i) || isMainV(j) || (i === 4 && j === 4) || (i === 7 && j === 3));
  if (!n.rb && arms === 3 && (isMainU(i) || isMainV(j)) && i > 2 && i < 9 && j < 9) n.signal = true;
  nodes.push(n); nodeGrid[j][i] = n;
}
export const nodeAt = (i, j) => nodeGrid[j]?.[i] || null;

/** Road segments between neighbouring junctions. */
export const edges = [];
function addEdge(line, idx, a, b) {
  const main = line === 'u' ? isMainU(idx) : isMainV(idx);
  const e = { id: edges.length, line, idx, a, b, main, half: main ? HALF_MAIN : HALF_STREET, name: line === 'u' ? ROADS_U[idx] : ROADS_V[idx] };
  e.t0 = line === 'u' ? a.vS : a.uE; e.t1 = line === 'u' ? b.vN : b.uW;
  let len = 0, p = edgePoint(e, 0, 0);
  for (let k = 1; k <= 12; k++) { const q = edgePoint(e, k / 12, 0); len += Math.hypot(q[0] - p[0], q[1] - p[1]); p = q; }
  e.len = len; e.speed = main ? 14.5 : 11.5;
  edges.push(e); a.out.push({ e, to: b, dir: 1 }); b.out.push({ e, to: a, dir: -1 });
}
/** Point on an edge: s in 0..1 along it, o metres to the right-hand (east/south) side. */
export function edgePoint(e, s, o) {
  const t = e.t0 + (e.t1 - e.t0) * s;
  return e.line === 'u' ? P(U(e.idx, t, o), t) : P(t, V(e.idx, t, o));
}
for (let i = 0; i <= NU; i++) { let last = null; for (let j = 0; j <= NV; j++) { const n = nodeAt(i, j); if (n) { if (last && hasU(i, j - 1)) addEdge('u', i, last, n); last = n; } if (!hasU(i, j)) last = null; else if (n) last = n; } }
for (let j = 0; j <= NV; j++) { let last = null; for (let i = 0; i <= NU; i++) { const n = nodeAt(i, j); if (n) { if (last && hasV(j, i - 1)) addEdge('v', j, last, n); last = n; } if (!hasV(j, i)) last = null; else if (n) last = n; } }

/**
 * Kerb corner of a junction as lattice points, from the column road to the row road.
 * su/sv pick the quadrant (+1 = east / south), ext pushes the curve back from the kerb.
 */
export function corner(n, su, sv, ext, steps = 7) {
  const { i, j } = n, ru = halfU(i) + ext, rv = halfV(j) + ext, out = [];
  const v0 = sv > 0 ? n.vS : n.vN, u0 = su > 0 ? n.uE : n.uW;
  if (n.rb) {
    const [a, b, c, d] = jac(i, j), lu = Math.hypot(a, b), lv = Math.hypot(c, d);
    for (let k = 0; k <= steps * 2; k++) {
      if (k === 0) { out.push([U(i, v0, su * ru), v0]); continue; }
      if (k === steps * 2) { out.push([u0, V(j, u0, sv * rv)]); continue; }
      const m = 0.22, th = (Math.PI / 2) * (m + (1 - 2 * m) * ((k - 1) / (steps * 2 - 2)));
      const R = RB_R + ext;
      out.push([i + (su * Math.sin(th) * R) / lu, j + (sv * Math.cos(th) * R) / lv]);
    }
    return out;
  }
  let uc = i, vc = j;
  for (let k = 0; k < 3; k++) { uc = U(i, vc, su * ru); vc = V(j, uc, sv * rv); }
  const A = [U(i, v0, su * ru), v0], B = [u0, V(j, u0, sv * rv)], w = 0.7071;
  // Behind the pavement the corner tightens to a point so building plots stay square.
  const tight = ext > 1 ? 1 : 0;
  for (let k = 0; k <= steps; k++) {
    const t = k / steps, b0 = (1 - t) * (1 - t), b1 = 2 * t * (1 - t) * w, b2 = t * t, s = b0 + b1 + b2;
    let x = (A[0] * b0 + uc * b1 + B[0] * b2) / s, y = (A[1] * b0 + vc * b1 + B[1] * b2) / s;
    if (tight && k > 0 && k < steps) { x = uc; y = vc; }
    out.push([x, y]);
  }
  return out;
}

/** Closed ring of lattice points around a block, `ext` metres behind its kerb, clockwise from the north-west. */
export function blockRing(b, ext, spacing = 9) {
  const { c, r, w, h } = b, i1 = c + w, j1 = r + h, ring = [];
  const nw = nodeAt(c, r), ne = nodeAt(i1, r), se = nodeAt(i1, j1), sw = nodeAt(c, j1);
  const side = (fn, t0, t1) => { const n = Math.max(3, Math.round((Math.abs(t1 - t0) * 120) / spacing)); /* same count whatever ext is, so rings pair up */ for (let k = 1; k < n; k++) ring.push(fn(t0 + (t1 - t0) * k / n)); };
  ring.push(...corner(nw, 1, 1, ext));
  side((u) => [u, V(r, u, halfV(r) + ext)], nw.uE, ne.uW);
  ring.push(...corner(ne, -1, 1, ext).reverse());
  side((v) => [U(i1, v, -(halfU(i1) + ext)), v], ne.vS, se.vN);
  ring.push(...corner(se, -1, -1, ext));
  side((u) => [u, V(j1, u, -(halfV(j1) + ext))], se.uW, sw.uE);
  ring.push(...corner(sw, 1, -1, ext).reverse());
  side((v) => [U(c, v, halfU(c) + ext), v], sw.vN, nw.vS);
  return ring;
}
/** Bilinear-style patch over a block interior. s,t in 0..1. */
export function blockPoint(b, s, t, ext) {
  const { c, r, w, h } = b; let u = c + w * s, v = r + h * t;
  for (let k = 0; k < 3; k++) {
    const u0 = U(c, v, halfU(c) + ext), u1 = U(c + w, v, -(halfU(c + w) + ext));
    const v0 = V(r, u, halfV(r) + ext), v1 = V(r + h, u, -(halfV(r + h) + ext));
    u = lerp(u0, u1, s); v = lerp(v0, v1, t);
  }
  return P(u, v);
}
export function districtAt(x, z) {
  if (z > COAST_Z + 2) { if (platformAt(x, z) > 0) return x < -300 ? 'Harrow Pier' : x > 400 ? 'Container Port' : 'Old Harbour'; return x < -248 && z < 505 ? 'Harrow Sands' : 'The Channel'; }
  const [u, v] = invP(x, z), t = cellType(Math.floor(u), Math.floor(v));
  return t ? DISTRICT_NAMES[t] : v < 0 ? 'The Moor' : v > NV ? 'Marine Parade' : u < 0 ? 'West Shore' : 'East Quay';
}
/** Nearest road name for the HUD. */
export function streetAt(x, z) {
  const [u, v] = invP(x, z), i = Math.round(u), j = Math.round(v);
  const du = Math.abs(u - i) * 126, dv = Math.abs(v - j) * 114;
  if (du < dv && du < 14 && ROADS_U[i]) return ROADS_U[i];
  if (dv < 16 && ROADS_V[j]) return ROADS_V[j];
  return null;
}

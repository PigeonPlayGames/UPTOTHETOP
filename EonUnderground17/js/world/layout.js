// The master plan of Harrowmouth and of Eastholm across the water.
// Each town's streets are a lattice of named roads bent by a smooth warp, so they curve naturally while junctions
// stay clean. The second town, Saltmere, is the same kind of lattice with its numbers starting at 100. Country roads
// and the bridge are free curves strung between the two. Everything (roads, pavements, blocks, traffic lanes,
// the minimap) is generated from this file.
import { clamp, lerp, sat, smooth } from '../core/util.js';

const XS = [-700, -560, -430, -310, -195, -85, 25, 150, 285, 420, 560, 690];
const ZS = [-590, -455, -330, -215, -105, 0, 105, 215, 330, 440];
export const NU = XS.length - 1, NV = ZS.length - 1;     // number of columns / rows of cells
export const COAST_Z = 462, COAST_X = 748;               // sea walls
export const PAVE = 3.6;                                  // pavement width

export const EAST = 900, CENTRE = [2080, -60];             // everything east of this line is Eastholm, and its middle
const O = 100;                                            // where Saltmere's lattice numbers start
export const ROADS_U = ['Western Approach', 'Gull Street', 'Tannery Road', 'Chapel Street', 'Lantern Street', 'Ropewalk', 'Commercial Road', 'Mercer Street', 'Foundry Lane', 'Gasworks Road', 'Dock Road', 'Eastern Way'];
export const ROADS_V = ['Moor Road', 'Beacon Rise', 'Signal Street', 'Hope Street', 'Station Road', 'High Street', 'Fish Street', 'Customs Row', 'Bonded Lane', 'Marine Parade'];
['Strait Road', 'Lime Street', 'Cooper Street', 'Station Approach', 'Alma Road', 'Orchard Road', 'Hill Road'].forEach((n, k) => (ROADS_U[O + k] = n));
['North Row', 'Wesley Street', 'Eastgate', 'Saltpan Lane', 'Bridge Street', 'Airport Way'].forEach((n, k) => (ROADS_V[O + k] = n));
const MAIN_U = new Set([6, O + 3]), MAIN_V = new Set([5, 9, O + 4]);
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
/** Saltmere: six columns by five rows. N is the Green in the middle. */
const XS2 = [1290, 1402, 1512, 1626, 1744, 1860, 1974], ZS2 = [-476, -362, -250, -136, -20, 94], MAP2 = ['TTSSVV', 'TTSSVV', 'FSSOST', 'FSNSTT', 'WWSSTT'];
const MERGE2 = [[4, 0, 1, 2], [0, 4, 2, 1], [0, 2, 1, 2]];
export const NU2 = XS2.length - 1, NV2 = ZS2.length - 1, LO = O;
export const DISTRICT_NAMES = { V: 'Beacon Hill', P: 'Beacon Park', T: 'Millbank', I: 'Gasworks', G: 'Gasworks', Y: 'Breaker Row', S: 'Old Town', F: 'Harrow Heights', O: 'The Exchange', K: 'St Brannoc’s', Q: 'The Exchange', W: 'Bonded Docks', M: 'Market Square', D: 'Container Port', H: 'Marine Parade', N: 'Saltmere Green' };
const NAMES2 = { T: 'Saltmere', S: 'Saltmere', V: 'Orchard Hill', F: 'Limehouse', O: 'Saltmere', W: 'Saltmere Wharves', N: 'Saltmere Green' };
// Cells merged into bigger blocks (column, row, width, height). Merging removes the street between.
const MERGE = [
  [2, 0, 2, 2], [7, 1, 2, 1], [4, 6, 2, 1], [9, 7, 2, 2], [7, 2, 2, 2], [0, 0, 1, 2],
  [0, 2, 1, 2], [3, 2, 1, 2], [5, 0, 2, 1], [5, 3, 1, 2], [9, 4, 1, 2], [10, 5, 1, 2], [2, 6, 2, 1], [0, 4, 1, 2], [9, 0, 1, 2], [6, 7, 1, 2],
];
export const ROUNDABOUTS = [[6, 5], [2, 5], [8, 5], [O + 3, O + 4]];
/** Junctions at the edge of a town where a country road or the bridge joins on, and which way it leaves. */
const JOINS = [[11, 5, 'e'], [O, O + 4, 'w'], [O + 3, O + 5, 's'], [O + 3, O, 'n'], [O + 6, O + 2, 'e']], joined = (i, j, d) => JOINS.some((q) => q[0] === i && q[1] === j && q[2] === d);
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
  if (u > 50) { const a = u - O, c = v - O, cu = clamp(a, -1, NU2 + 1), cv = clamp(c, -1, NV2 + 1); return [spline(XS2, a) + 13 * Math.sin(cv * 0.9 + 1) + 6 * Math.sin(cu * 1.2 + cv * 0.4), spline(ZS2, c) + 13 * Math.sin(cu * 0.8 + 0.5) + 5 * Math.sin(cv * 1.1 + cu * 0.3)]; }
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
  let u = clamp((x + 700) / 126, -3, NU + 3), v = clamp((z + 590) / 114, -3, NV + 3); if (x > EAST) { u = O + clamp((x - 1290) / 114, -2, NU2 + 2); v = O + clamp((z + 476) / 114, -2, NV2 + 2); }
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
export const RAIL_Z = -650, PORTALS = [-504, -96];         // the railway along the edge of the moor, and the two mouths of Beacon Tunnel
/** Height of the ground the track is laid on, along the north side of Harrowmouth. */
export const railHeight = (x) => 20.4 + 1.2 * smooth(-660, 60, x);
/** Metres in from Eastholm's shore; less than nothing out at sea. */
export function inland(x, z) { const a = Math.abs(x - CENTRE[0]) / 985, c = Math.abs(z - CENTRE[1]) / 985; /* the second half is ground made up for the airfield */ return Math.max((1 - Math.pow(Math.pow(a, 2.6) + Math.pow(c, 2.6), 1 / 2.6)) * 960 + 26 * Math.sin(x * 0.0061 + z * 0.0043) + 20 * Math.sin(z * 0.0091 - x * 0.0032), 150 - Math.hypot(Math.max(0, Math.abs(x - 2130) - 660), Math.max(0, Math.abs(z - 640) - 130))); }
/** Eastholm: a beach all round, flat land for the town and the airport, hills in the north-east. */
function isle(x, z) { const e = inland(x, z); return -7 + 7 * smooth(-150, 0, e) + 5.6 * smooth(-8, 105, e) + (48 * gauss(x, z, 2560, -500, 190) + 24 * gauss(x, z, 2290, -720, 130) + 17 * gauss(x, z, 2760, -170, 130) + 4 * gauss(x, z, 1620, -260, 190)) * smooth(0, 160, e); }
/** Harrowmouth's shoreline, clockwise from the rocky point beside the Old Harbour. Between the last few points and the first the water comes right up to the quays. */
const OUTLINE = [[-150, 494], [-205, 516], [-262, 508], [-330, 528], [-420, 553], [-520, 567], [-620, 572], [-720, 555], [-800, 520], [-858, 462], [-888, 390], [-880, 310], [-860, 220], [-872, 120], [-906, 20], [-938, -80], [-952, -180], [-930, -280], [-892, -370], [-884, -460], [-912, -560], [-952, -660], [-962, -750], [-935, -835], [-868, -888], [-785, -902], [-700, -942], [-625, -1008], [-540, -1052], [-440, -1058], [-355, -1010], [-280, -950], [-190, -933], [-100, -968], [-15, -1028], [85, -1062], [195, -1054], [295, -1005], [385, -950], [475, -934], [565, -958], [650, -974], [730, -934], [790, -862], [816, -780], [808, -715], [824, -640], [858, -565], [884, -480], [872, -390], [844, -300], [838, -215], [862, -130], [882, -40], [872, 50], [848, 130], [840, 195], [812, 258], [756, 304], [690, 334], [560, 380], [400, 400], [200, 405], [60, 408], [-60, 414], [-112, 452]];
/** The same, as a table of distances to the shore every ten metres, so that asking costs next to nothing. */
const NEARBY = (() => {
  const n = OUTLINE.length, p = []; for (let k = 0; k < n; k++) { const [a, b, c, d] = [-1, 0, 1, 2].map((q) => OUTLINE[(k + q + n) % n]); for (let i = 0; i < 5; i++) { const t = i / 5; p.push([0, 1].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t))); } }
  const S = 10, x0 = -1240, z0 = -1300, w = 216, h = 212, D = new Float32Array(w * h), m = p.length, X = p.map((q) => q[0]), Z = p.map((q) => q[1]); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const x = x0 + i * S, z = z0 + j * S; let best = 1e9, odd = false; for (let k = 0, l = m - 1; k < m; l = k++) { const ax = X[l], az = Z[l], bx = X[k] - ax, bz = Z[k] - az, t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz))), dx = x - ax - bx * t, dz = z - az - bz * t, d = dx * dx + dz * dz; if (d < best) best = d; if (Z[k] > z !== Z[l] > z && x < ((X[l] - X[k]) * (z - Z[k])) / (Z[l] - Z[k]) + X[k]) odd = !odd; } D[j * w + i] = Math.sqrt(best) * (odd ? 1 : -1); }
  return { S, x0, z0, w, h, D };
})();
/** Metres in from Harrowmouth's shore; less than nothing out at sea. */
export function coast(x, z) { const { S, x0, z0, w, h, D } = NEARBY, u = clamp((x - x0) / S, 0, w - 1.001), v = clamp((z - z0) / S, 0, h - 1.001), i = u | 0, j = v | 0, f = u - i, g = v - j, o = j * w + i; return (D[o] * (1 - f) + D[o + 1] * f) * (1 - g) + (D[o + w] * (1 - f) + D[o + w + 1] * f) * g + 6 * Math.sin(x * 0.037 + 1.7 * Math.sin(z * 0.021)) + 4 * Math.sin(z * 0.061 - x * 0.043); }
/** Stacks of rock standing in the sea off the headlands: [x, z, radius, height]. */
export const STACKS = [[872, -838, 7, 15], [893, -812, 4.5, 8], [858, -872, 3.4, 4.5], [-1006, -812, 6.4, 12], [-1022, -790, 3.6, 5], [-392, -1092, 5, 8], [128, -1100, 6, 10.5], [146, -1112, 3, 4], [1240, -1010, 5, 7], [3104, -420, 6, 11]];
/** Metres in from the nearer shore, on either island. */
export const shore = (x, z) => (x > EAST ? inland(x, z) : coast(x, z));
/** The part of Harrowmouth that is streets, where the ground is simply the ground whatever the sea is doing. */
const built = (x, z) => x > -716 && x <= COAST_X && z > -560 && z <= COAST_Z;
/** Ground that would be h metres up, once the sea has had its say: a beach, a slope or a cliff. */
function washed(h, x, z, e) {
  if (e <= 0) return Math.max(-7, e * 0.07); if (e > 150) return h; const c = sat((h - 6) / 9) * smooth(0.42, 0.66, 0.5 + 0.5 * Math.sin(x * 0.0115 + z * 0.008 + 1.4 * Math.sin(z * 0.0127 - x * 0.004))), foot = lerp(12, 5, c); if (c > 0) e = Math.max(0.2, e + c * smooth(3, 14, e) * (3.4 * Math.sin(x * 0.17 + 2 * Math.sin(z * 0.06)) + 3.4 * Math.sin(z * 0.19 - 1.7 * Math.sin(x * 0.07)) + 1.5 * Math.sin(x * 0.47 + z * 0.39) + 1.1 * Math.sin(z * 0.83 - x * 0.61))); /* gullies and buttresses */ return lerp(Math.min(h, 2.3, e * 0.055), h, smooth(foot, foot + lerp(44 + Math.max(0, h - 2) * 2.1, 17 + h * 0.4, c), e));
}
/** Natural ground height, before kerbs and platforms. */
export function terrain(x, z) {
  if (x > EAST) return isle(x, z); const town = built(x, z), e = town ? 1e3 : coast(x, z); if (e < -20 && (z > COAST_Z || x < -716 || x > COAST_X || z < -600)) return x > -100 && z > COAST_Z ? -7 : Math.max(-7, e * 0.07);
  if (z > COAST_Z) return x > -96 && x < COAST_X ? -7 : washed(1.7, x, z, e); // the sands lie a step below the promenade
  let h = 3.2 + smooth(380, -560, z) * 15 + 50 * gauss(x, z, -312, -470, 150) + 9 * gauss(x, z, 400, -330, 190);
  if (z < -600) h += Math.pow((-600 - z) / 100, 1.3) * 7.5 * (0.62 + 0.2 * Math.sin(x * 0.0043 + 1.2) + 0.12 * Math.sin(x * 0.0117 + z * 0.006) + 0.07 * Math.sin(x * 0.027 - z * 0.013)) * lerp(0.42, 1, smooth(30, 260, e));
  if (z < -600 && z > -700 && x > -690 && x < COAST_X && (x < PORTALS[0] || x > PORTALS[1])) { const y = railHeight(x), k = 1 - smooth(5.5, 25, Math.abs(z - RAIL_Z)); if (h > y) h -= (h - y) * k; } // the railway's cuttings, either side of the tunnel
  if (town) return h; if (x < -745 && z > 365) h = lerp(h, Math.min(h, 1.7), smooth(-745, -800, x) * smooth(365, 455, z)); if (x > COAST_X && Math.abs(z - 15) < 17) h -= 1.5 * smooth(COAST_X, 757, x) * (1 - smooth(11.5, 17, Math.abs(z - 15))); // room for the bridge to set off
  return washed(h, x, z, e);
}
export const TERRAIN_GLSL = /* glsl */`
float tGauss(vec2 p, vec2 c, float s){ vec2 d=p-c; return exp(-dot(d,d)/(2.*s*s)); }
float isleH(vec2 p){
  vec2 q=abs(p-vec2(${CENTRE[0].toFixed(1)},${CENTRE[1].toFixed(1)}))/985.; float e=(1.-pow(pow(q.x,2.6)+pow(q.y,2.6),1./2.6))*960.+26.*sin(p.x*.0061+p.y*.0043)+20.*sin(p.y*.0091-p.x*.0032); e=max(e,150.-length(max(abs(p-vec2(2130.,640.))-vec2(660.,130.),0.)));
  return -7.+7.*smoothstep(-150.,0.,e)+5.6*smoothstep(-8.,105.,e)+(48.*tGauss(p,vec2(2560.,-500.),190.)+24.*tGauss(p,vec2(2290.,-720.),130.)+17.*tGauss(p,vec2(2760.,-170.),130.)+4.*tGauss(p,vec2(1620.,-260.),190.))*smoothstep(0.,160.,e);
}
float terrainH(vec2 p){
  if(p.x>${EAST.toFixed(1)}) return isleH(p);
  float h = 3.2 + smoothstep(380.,-560.,p.y)*15. + 50.*tGauss(p,vec2(-312.,-470.),150.) + 9.*tGauss(p,vec2(400.,-330.),190.);
  if(p.y>${COAST_Z.toFixed(1)}) h = 3.2;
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
/**
 * Decks: the bridge, the viaduct, station platforms and their ramps. Each is a strip lying any way round, a the way it
 * runs, hx half its width, hz half its length, and its height going from ya at the near end to yb at the far one.
 */
export const DECKS = []; const deckGrid = new Map(), GK = (x, z) => Math.floor(x / 32) * 4096 + Math.floor(z / 32);
export function addDeck(d) { d.cos = Math.cos(d.a); d.sin = Math.sin(d.a); DECKS.push(d); const r = Math.hypot(d.hx, d.hz); for (let x = Math.floor((d.x - r) / 32); x <= Math.floor((d.x + r) / 32); x++) for (let z = Math.floor((d.z - r) / 32); z <= Math.floor((d.z + r) / 32); z++) { const k = x * 4096 + z; if (!deckGrid.has(k)) deckGrid.set(k, []); deckGrid.get(k).push(d); } return d; }
export function deckAt(x, z) { let y = -99; const l = deckGrid.get(GK(x, z)); if (l) for (const d of l) { const dx = x - d.x, dz = z - d.z, lx = dx * d.cos - dz * d.sin, lz = dx * d.sin + dz * d.cos; if (Math.abs(lx) <= d.hx && Math.abs(lz) <= d.hz) { const h = d.ya + ((d.yb - d.ya) * (lz + d.hz)) / (2 * d.hz); if (h > y) y = h; } } return y; }
export function platformAt(x, z) {
  let y = deckAt(x, z);
  for (const p of PLATFORMS) if (x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1 && p.y > y) y = p.y;
  return y;
}

/** Big flat paved places that belong to no road: [x0, z0, x1, z1, layer, tint, tile]. Tyres and feet treat them as road. */
export const PAVED = {
  runway: [1500, 698, 2760, 742, 'asphalt', [0.72, 0.72, 0.74], 8], taxi: [1520, 644, 2740, 666, 'asphalt', [0.9, 0.9, 0.9], 8], linkW: [1520, 666, 1546, 698, 'asphalt', [0.9, 0.9, 0.9], 8], linkA: [1896, 666, 1922, 698, 'asphalt', [0.9, 0.9, 0.9], 8], linkB: [2290, 666, 2316, 698, 'asphalt', [0.9, 0.9, 0.9], 8], linkE: [2714, 666, 2740, 698, 'asphalt', [0.9, 0.9, 0.9], 8],
  apron: [1800, 562, 2420, 644, 'concrete', [0.86, 0.85, 0.82], 6], light: [1536, 604, 1722, 644, 'concrete', [0.8, 0.79, 0.77], 6], service: [1722, 604, 1800, 622, 'asphalt', [1, 1, 1], 8], gate: [1800, 512, 1816, 562, 'asphalt', [1, 1, 1], 8], carpark: [1800, 484, 1978, 512, 'asphalt', [1.05, 1.05, 1.05], 8], sands: [-748, 172, -728, 232, 'asphalt', [1.05, 1.05, 1.05], 8],
};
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
const owner2 = Array.from({ length: NV2 }, () => new Array(NU2).fill(-1)); // the same again for Saltmere
for (const [c, r, w, h] of [...MERGE2, ...MAP2.flatMap((row, r) => [...row].map((_, c) => [c, r, 1, 1]))]) { if (owner2[r][c] >= 0) continue; const id = blocks.length; blocks.push({ id, c: O + c, r: O + r, w, h, type: MAP2[r][c] }); for (let j = r; j < r + h; j++) for (let i = c; i < c + w; i++) owner2[j][i] = id; }
const own = (c, r) => (c > 50 ? owner2[r - O]?.[c - O] ?? -1 : c < 0 || r < 0 || c >= NU || r >= NV ? -1 : owner[r][c]);
export const cellType = (c, r) => (c > 50 ? MAP2[r - O]?.[c - O] ?? null : c < 0 || r < 0 || c >= NU || r >= NV ? null : MAP[r][c]);
/** Is there a road along column line i between rows j and j+1? */
const hasU = (i, j) => own(i - 1, j) !== own(i, j);
const hasV = (j, i) => own(i, j - 1) !== own(i, j);

/** Junctions. arms: n,s,e,w booleans; uW,uE,vN,vS are the lattice coordinates where the arms start. */
export const nodes = [];
const nodeGrid = new Map(), LATTICES = [[0, NU, NV], [O, NU2, NV2]];
for (const [o, nu, nv] of LATTICES) for (let j = o; j <= o + nv; j++) for (let i = o; i <= o + nu; i++) {
  const n = { i, j, n: hasU(i, j - 1) || joined(i, j, 'n'), s: hasU(i, j) || joined(i, j, 's'), w: hasV(j, i - 1) || joined(i, j, 'w'), e: hasV(j, i) || joined(i, j, 'e') };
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
  if (!n.rb && arms === 3 && (isMainU(i) || isMainV(j)) && ((i > 2 && i < 9 && j < 9) || (i > O && i < O + NU2 && j > O && j < O + NV2))) n.signal = true;
  nodes.push(n); nodeGrid.set(j * 1000 + i, n);
}
export const nodeAt = (i, j) => nodeGrid.get(j * 1000 + i) || null;
/** Roundabouts out in the country, where any number of roads can meet at any angle. */
const ROUNDS = { airport: [1690, 372], terminal: [2010, 478], hill: [2392, -222], cape: [2716, -738], shore: [2768, 352], north: [1652, -806] };
export const rounds = {}; for (const [id, [x, z]] of Object.entries(ROUNDS)) { const n = (rounds[id] = { id: nodes.length, key: id, free: true, rb: true, x, z, y: terrain(x, z), arms: 0, out: [], signal: false }); nodes.push(n); }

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
/** Point on an edge: s in 0..1 along it, o metres to the east or south side; on a free curve, o metres to the left of the way it runs. */
export function edgePoint(e, s, o) {
  if (e.line === 'c') { const C = e.pts, f = clamp(s, 0, 1) * (C.length - 1), k = Math.min(C.length - 2, Math.floor(f)), a = C[k], b = C[k + 1], g = f - k, nx = lerp(a[2], b[2], g), nz = lerp(a[3], b[3], g), l = Math.hypot(nx, nz); return [lerp(a[0], b[0], g) + (nz / l) * o, lerp(a[1], b[1], g) - (nx / l) * o]; }
  const t = e.t0 + (e.t1 - e.t0) * s;
  return e.line === 'u' ? P(U(e.idx, t, o), t) : P(t, V(e.idx, t, o));
}
for (const [o, nu, nv] of LATTICES) {
  for (let i = o; i <= o + nu; i++) { let last = null; for (let j = o; j <= o + nv; j++) { const n = nodeAt(i, j); if (n) { if (last && hasU(i, j - 1)) addEdge('u', i, last, n); last = n; } if (!hasU(i, j)) last = null; else if (n) last = n; } }
  for (let j = o; j <= o + nv; j++) { let last = null; for (let i = o; i <= o + nu; i++) { const n = nodeAt(i, j); if (n) { if (last && hasV(j, i - 1)) addEdge('v', j, last, n); last = n; } if (!hasV(j, i)) last = null; else if (n) last = n; } }
}

// ---- country roads -------------------------------------------------------------------------------------
/** Smooth curve through [x, z] points, sampled about every `gap` metres as [x, z, way x, way z]. */
export function curve(pts, gap = 3) {
  const q = [], n = pts.length, at = (k) => (k < 0 ? [2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1]] : k >= n ? [2 * pts[n - 1][0] - pts[n - 2][0], 2 * pts[n - 1][1] - pts[n - 2][1]] : pts[k]);
  for (let k = 0; k < n - 1; k++) { const p0 = at(k - 1), p1 = at(k), p2 = at(k + 1), p3 = at(k + 2), d = (a, b) => Math.sqrt(Math.hypot(a[0] - b[0], a[1] - b[1])) || 1e-3, t1 = d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3), m = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 1.5)); for (let i = k ? 1 : 0; i <= m; i++) { const t = lerp(t1, t2, i / m), out = [0, 1].map((c) => { const a1 = ((t1 - t) * p0[c] + t * p1[c]) / t1, a2 = ((t2 - t) * p1[c] + (t - t1) * p2[c]) / (t2 - t1), a3 = ((t3 - t) * p2[c] + (t - t2) * p3[c]) / (t3 - t2), b1 = ((t2 - t) * a1 + t * a2) / t2, b2 = ((t3 - t) * a2 + (t - t1) * a3) / (t3 - t1); return ((t2 - t) * b1 + (t - t1) * b2) / (t2 - t1); }); q.push(out); } }
  const c = [0]; for (let k = 1; k < q.length; k++) c.push(c[k - 1] + Math.hypot(q[k][0] - q[k - 1][0], q[k][1] - q[k - 1][1])); const len = c[c.length - 1], m = Math.max(2, Math.round(len / gap)), r = []; let i = 0; for (let k = 0; k <= m; k++) { const s = (len * k) / m; while (i < c.length - 2 && c[i + 1] < s) i++; const f = (s - c[i]) / (c[i + 1] - c[i] || 1); r.push([lerp(q[i][0], q[i + 1][0], f), lerp(q[i][1], q[i + 1][1], f)]); }
  for (let k = 0; k <= m; k++) { const a = r[Math.max(0, k - 1)], b = r[Math.min(m, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; r[k].push((b[0] - a[0]) / l, (b[1] - a[1]) / l); } r.len = len; return r;
}
/** Where a road leaves a junction: the point, the way out, and which of the junction's two axes it belongs to. */
function mouth(n, to) {
  if (n.free) { const l = Math.hypot(to[0] - n.x, to[1] - n.z), dx = (to[0] - n.x) / l, dz = (to[1] - n.z) / l, r = RB_R + 6; return { p: [n.x + dx * r, n.z + dz * r], d: [dx, dz], ax: 'u' }; }
  const w = JOINS.find((q) => q[0] === n.i && q[1] === n.j)[2], f = { e: (t) => P(n.uE + t, n.j), w: (t) => P(n.uW - t, n.j), n: (t) => P(n.i, n.vN - t), s: (t) => P(n.i, n.vS + t) }[w], p = f(0), q = f(0.01), l = Math.hypot(q[0] - p[0], q[1] - p[1]); return { p, d: [(q[0] - p[0]) / l, (q[1] - p[1]) / l], ax: w === 'e' || w === 'w' ? 'v' : 'u' };
}
/** Free roads: name, the two junctions, the points between, and what sort. */
const FREE = [
  ['Channel Bridge', nodeAt(11, 5), nodeAt(O, O + 4), [[760, 16], [900, 14], [1060, 0], [1196, -24]], { main: true, bridge: true }],
  ['Airport Way', nodeAt(O + 3, O + 5), rounds.airport, [[1640, 214], [1676, 290]], { main: true }],
  ['Terminal Road', rounds.airport, rounds.terminal, [[1790, 430], [1900, 476]], {}],
  ['Coast Road', rounds.airport, rounds.shore, [[1850, 332], [2010, 322], [2160, 322], [2330, 336], [2520, 380], [2660, 384]], {}],
  ['Hill Road', nodeAt(O + 6, O + 2), rounds.hill, [[2070, -256], [2150, -246], [2270, -222]], {}],
  ['Vale Road', rounds.hill, rounds.shore, [[2440, -90], [2470, 40], [2590, 150], [2700, 250]], {}],
  ['Gannet Pass', rounds.hill, rounds.cape, [[2420, -330], [2400, -450], [2452, -560], [2570, -650]], {}],
  ['North Road', nodeAt(O + 3, O), rounds.north, [[1628, -560], [1632, -640], [1640, -720]], {}],
  ['Cliff Road', rounds.north, rounds.cape, [[1800, -838], [1960, -862], [2130, -882], [2330, -880], [2540, -830]], {}],
  ['Coast Road', rounds.cape, rounds.shore, [[2812, -620], [2872, -440], [2916, -230], [2908, -20], [2850, 190]], {}],
];
for (const [name, a, b, mid, o] of FREE) {
  const A = mouth(a, mid[0]), B = mouth(b, mid[mid.length - 1]), st = (m, k) => [m.p[0] + m.d[0] * k, m.p[1] + m.d[1] * k], pts = curve([A.p, st(A, 16), ...mid, st(B, 16), B.p]), e = { id: edges.length, line: 'c', idx: -1, a, b, main: !!o.main, half: o.main ? HALF_MAIN : HALF_STREET, name, pts, len: pts.len, speed: 17, bridge: !!o.bridge, ax: [A.ax, B.ax] };
  edges.push(e); a.out.push({ e, to: b, dir: 1 }); b.out.push({ e, to: a, dir: -1 }); if (a.free) { a.arms++; (a.way ??= []).push(A.d); } if (b.free) { b.arms++; (b.way ??= []).push(B.d); }
}
export const country = edges.filter((e) => e.line === 'c');
/** Which of a junction's axes ('u' north-south, 'v' east-west) a road arrives on. */
export const axisAt = (e, n) => (e.line !== 'c' ? e.line : n === e.a ? e.ax[0] : e.ax[1]);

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
  if (x > EAST) return eastAt(x, z); const [u, v] = invP(x, z), t = cellType(Math.floor(u), Math.floor(v)), e = coast(x, z); if (z <= COAST_Z && x <= COAST_X && t) return DISTRICT_NAMES[t];
  if (z > COAST_Z || x > COAST_X || e < 0) { if (platformAt(x, z) > 0) return x > COAST_X ? 'Channel Bridge' : x < -300 ? 'Harrow Pier' : x > 400 ? 'Container Port' : 'Old Harbour'; if (e < 0) return 'The Channel'; }
  if (z > COAST_Z) return x > -240 ? 'Gull Point' : 'Harrow Sands'; if (z < -600 || v < 0) return e < 70 ? (x > 500 ? 'Raven Head' : x < -700 ? 'Beacon Cliffs' : 'Moor Cliffs') : 'The Moor'; return x > 600 ? (z > 60 ? 'East Quay' : 'East Shore') : v > NV ? 'Marine Parade' : 'West Shore';
}
/** Places on Eastholm. */
export const FIELD = { x0: 1478, x1: 2786, z0: 524, z1: 786 }; // the airfield, inside its fence
function eastAt(x, z) {
  const e = inland(x, z); if (e < 0) return platformAt(x, z) > 0 ? 'Channel Bridge' : 'The Channel'; const [u, v] = invP(x, z), t = cellType(Math.floor(u), Math.floor(v)); if (t) return NAMES2[t];
  if (z > 505 && z < 800 && x > 1470 && x < 2790) return 'Eastholm Airport'; if (z > 400 && x > 1780 && x < 2180) return 'Eastholm Airport'; if (e < 45) return x < 1500 ? 'Strait Sands' : z < -500 ? 'Cape Eastholm' : 'Eastholm Shore'; if (x > 2300 && z < -330) return 'Gannet Hill'; return 'Eastholm';
}
/** Nearest road name for the HUD. */
export function streetAt(x, z) {
  for (const e of country) { const C = e.pts; for (let k = 0; k < C.length; k += 5) if (Math.abs(C[k][0] - x) < 14 && Math.abs(C[k][1] - z) < 14) return e.name; }
  if (x > EAST) { const [u, v] = invP(x, z), i = Math.round(u), j = Math.round(v); if (u < O - 0.2 || u > O + NU2 + 0.2 || v < O - 0.2 || v > O + NV2 + 0.2) return null; const du = Math.abs(u - i) * 114, dv = Math.abs(v - j) * 114; return du < dv && du < 14 ? ROADS_U[i] : dv < 16 ? ROADS_V[j] : null; }
  const [u, v] = invP(x, z), i = Math.round(u), j = Math.round(v);
  const du = Math.abs(u - i) * 126, dv = Math.abs(v - j) * 114;
  if (du < dv && du < 14 && ROADS_U[i]) return ROADS_U[i];
  if (dv < 16 && ROADS_V[j]) return ROADS_V[j];
  return null;
}

// ---- Route finding over the road graph, used by the sat-nav, the emergency services and mission drivers
const ROUND = nodes.filter((n) => n.rb), ALONG = []; for (const e of edges) { const n = Math.max(12, Math.round(e.len / 11)); for (let k = 0; k <= n; k++) { const p = edgePoint(e, k / n, 0); ALONG.push([p[0], p[1], e, k / n]); } }
export function nearestRoad(x, z) { let b = null, bd = 1e9; for (const s of ALONG) { const d = (s[0] - x) ** 2 + (s[1] - z) ** 2; if (d < bd) { bd = d; b = s; } } return { x: b[0], z: b[1], e: b[2], t: b[3], d: Math.sqrt(bd) }; }
/** Polyline [x, z] from one place to another along the roads. */
export function route(x0, z0, x1, z1) {
  return bend(raw(x0, z0, x1, z1));
}
/** Send the line round roundabouts clockwise instead of over the island. */
function bend(p) { const out = []; for (let i = 0; i < p.length; i++) { const n = ROUND.find((r) => Math.hypot(r.x - p[i][0], r.z - p[i][1]) < 1); if (!n || !i || i === p.length - 1) { if (!n) out.push(p[i]); continue; } const ang = (q) => Math.atan2(q[1] - n.z, q[0] - n.x); const a0 = ang(p[i - 1]) + 0.3; let a1 = ang(p[i + 1]) - 0.3; while (a1 < a0 + 0.05) a1 += Math.PI * 2; if (a1 - a0 > Math.PI * 2) a1 -= Math.PI * 2; const m = Math.max(2, Math.ceil((a1 - a0) / 0.3)); for (let k = 0; k <= m; k++) { const a = a0 + ((a1 - a0) * k) / m; out.push([n.x + Math.cos(a) * 13.6, n.z + Math.sin(a) * 13.6]); } } return out; }
function raw(x0, z0, x1, z1) {
  const A = nearestRoad(x0, z0), B = nearestRoad(x1, z1), dist = new Float64Array(nodes.length).fill(1e9), prev = new Array(nodes.length).fill(null), open = new Set(), done = new Uint8Array(nodes.length);
  if (A.e === B.e) return [[A.x, A.z], ...seg(A.e, A.t, B.t), [x1, z1]];
  const near = (e) => e.len * (e.main ? 0.86 : 1); /* counted the same way as every other stretch, or it can look quicker to turn round */ for (const [n, t] of [[A.e.a, A.t], [A.e.b, 1 - A.t]]) { dist[n.id] = t * near(A.e); open.add(n); } const goal = new Map([[B.e.a.id, B.t * near(B.e)], [B.e.b.id, (1 - B.t) * near(B.e)]]); let end = null, ed = 1e9;
  while (open.size) { let c = null, cd = 1e9; for (const n of open) { const f = dist[n.id] + Math.hypot(n.x - x1, n.z - z1) * 0.9; if (f < cd) { cd = f; c = n; } } open.delete(c); if (done[c.id]) continue; done[c.id] = 1; if (dist[c.id] > ed) break; if (goal.has(c.id)) { const t = dist[c.id] + goal.get(c.id); if (t < ed) { ed = t; end = c; } } for (const o of c.out) { const nd = dist[c.id] + (o.e.len + 14) * (o.e.main ? 0.86 : 1); if (nd < dist[o.to.id]) { dist[o.to.id] = nd; prev[o.to.id] = { n: c, e: o.e, dir: o.dir }; open.add(o.to); } } }
  if (!end) return [[x0, z0], [x1, z1]]; const chain = []; let n = end; while (prev[n.id]) { chain.unshift(prev[n.id]); n = prev[n.id].n; } const out = [[A.x, A.z], ...seg(A.e, A.t, n === A.e.a ? 0 : 1)]; out.push([n.x, n.z]); for (const c of chain) { out.push(...seg(c.e, c.dir > 0 ? 0 : 1, c.dir > 0 ? 1 : 0)); const m = c.dir > 0 ? c.e.b : c.e.a; out.push([m.x, m.z]); } out.push(...seg(B.e, end === B.e.a ? 0 : 1, B.t), [B.x, B.z]); return out;
}
function seg(e, a, b) { const n = Math.max(1, Math.round((Math.abs(b - a) * e.len) / 11)), r = []; for (let k = 0; k <= n; k++) r.push(edgePoint(e, a + ((b - a) * k) / n, 0)); return r; }

// A person on screen: a skinned body, a wardrobe, and an animator that blends motion capture with
// a few solved poses (aiming, driving, phoning) on top. The recording says where each shoe should be; the legs are
// then solved to it, so a shoe on the floor stays exactly where it was put down until the next step.
import * as THREE from 'three';
import { people, wardrobe, BONES, PARENT } from './people.js';
import { personMaterial, propMaterial } from '../render/materials.js';
import { S as SH, mouthAt } from './face.js';
import { Fists } from './fists.js';
import { Hold } from './hold.js';
import { clamp, lerp, sat, smooth, damp, follow, wrapAngle, pick } from '../core/util.js';

// ==== moves ============================================================
// Motion-captured movement. Strides are stored as one loop from left heel to left heel, so a walk, a jog
// and a sprint can be mixed at any speed and always keep step. Distances are in leg lengths.
// One frame of a clip, once unpacked, holds 104 numbers:
//   0-91   a quaternion for each of the 23 animated bones
//   92-94  hips: sideways, height of the hip joints above the floor, forwards; 95 the height to measure rise and fall from: the top of the stride, or the average of a standing clip
//   96-103 for each foot: ankle sideways, ankle forwards, height of the shoe off the floor, weight on it (0-1)
export const moves = {}; let BN = [];
export const ROOT = 92, FEET = 96, SIZE = 104;
export async function loadMoves(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(`Could not load ${url} (${r.status})`); const buf = await r.arrayBuffer(), n = new DataView(buf).getUint32(4, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))); BN = h.bones;
  for (const [name, c] of Object.entries(h.clips)) {
    const D = new Int16Array(buf, 8 + n + c.o, c.n * h.stride), F = new Float32Array(c.n * SIZE); let mean = 0, top = 0;
    for (let i = 0; i < c.n; i++) { const a = i * h.stride, o = i * SIZE; for (let q = 0; q < 23; q++) { const x = D[a + q * 3] / 32767, y = D[a + q * 3 + 1] / 32767, z = D[a + q * 3 + 2] / 32767; let s = 1; const w = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z)), p = o + q * 4; if (i && F[p - SIZE] * x + F[p - SIZE + 1] * y + F[p - SIZE + 2] * z + F[p - SIZE + 3] * w < 0) s = -1; F[p] = x * s; F[p + 1] = y * s; F[p + 2] = z * s; F[p + 3] = w * s; } for (let k = 0; k < 12; k++) F[o + ROOT + k] = D[a + 69 + k] / 8192; mean += F[o + ROOT + 1] / c.n; top = Math.max(top, F[o + ROOT + 1]); }
    for (let i = 0; i < c.n; i++) F[i * SIZE + 95] = c.speed ? top : mean; moves[name] = { ...c, name, data: F, mean };
  }
  return moves;
}
export const moveBones = () => BN;
export const newPose = () => new Float32Array(SIZE);
/** Add a moment of a clip (t from 0 to 1) into a pose with a weight. Call finish() after the last one. The curve through
 *  the recorded frames is smooth, so slow playback on a fast screen shows no corners. */
export function add(out, clip, t, w) {
  const n = clip.n, D = clip.data, f = clip.loop ? (t - Math.floor(t)) * n : Math.min(0.9999, Math.max(0, t)) * (n - 1), i = Math.floor(f), u = f - i, u2 = u * u, u3 = u2 * u; const at = clip.loop ? (k) => ((i + k + n) % n) * SIZE : (k) => Math.min(n - 1, Math.max(0, i + k)) * SIZE;
  const a = at(-1), b = at(0), c = at(1), d = at(2), wa = (-u3 + 2 * u2 - u) * 0.5 * w, wb = (3 * u3 - 5 * u2 + 2) * 0.5 * w, wc = (-3 * u3 + 4 * u2 + u) * 0.5 * w, wd = (u3 - u2) * 0.5 * w;
  for (let q = 0; q < ROOT; q += 4) {
    const x = D[a + q] * wa + D[b + q] * wb + D[c + q] * wc + D[d + q] * wd, y = D[a + q + 1] * wa + D[b + q + 1] * wb + D[c + q + 1] * wc + D[d + q + 1] * wd, z = D[a + q + 2] * wa + D[b + q + 2] * wb + D[c + q + 2] * wc + D[d + q + 2] * wd, r = D[a + q + 3] * wa + D[b + q + 3] * wb + D[c + q + 3] * wc + D[d + q + 3] * wd;
    const s = out[q] * x + out[q + 1] * y + out[q + 2] * z + out[q + 3] * r < 0 ? -1 : 1; out[q] += x * s; out[q + 1] += y * s; out[q + 2] += z * s; out[q + 3] += r * s;
  }
  for (let q = ROOT; q < SIZE; q++) out[q] += D[a + q] * wa + D[b + q] * wb + D[c + q] * wc + D[d + q] * wd;
}
export function finish(p) { for (let o = 0; o < ROOT; o += 4) { const l = 1 / (Math.hypot(p[o], p[o + 1], p[o + 2], p[o + 3]) || 1); p[o] *= l; p[o + 1] *= l; p[o + 2] *= l; p[o + 3] *= l; } return p; }
/** Move pose a toward pose b. Only bones listed in the mask change when one is given; feet can be left where they are. */
export function mix(a, b, w, mask = null, feet = true) { for (let q = 0; q < 23; q++) { if (mask && !mask[q]) continue; const o = q * 4, s = a[o] * b[o] + a[o + 1] * b[o + 1] + a[o + 2] * b[o + 2] + a[o + 3] * b[o + 3] < 0 ? -w : w, v = 1 - w; let l = 0; for (let i = 0; i < 4; i++) { a[o + i] = a[o + i] * v + b[o + i] * s; l += a[o + i] ** 2; } l = 1 / Math.sqrt(l || 1); for (let i = 0; i < 4; i++) a[o + i] *= l; } if (!mask) for (let i = ROOT; i < (feet ? SIZE : FEET); i++) a[i] += (b[i] - a[i]) * w; }

// ==== person ============================================================
// ==== looks ============================================================
// Who wears what. Colours: top, legs, shoes, shirt, accent, hair, sole.
const L = (model, g, c, o = {}) => ({ model, g, c, walk: g === 'f' ? 'walkF' : 'walk', idle: 'idle', ...o });
export const LOOKS = {
  hero: [L('cal', 'm', ['#4a3122', '#2b3344', '#33231a', '#73787c', '#22242a', '#2c1c12', '#17120f'], { walk: 'walk', idle: 'idle2', eyes: 1 })],
  josie: [L('josie', 'f', ['#2f5a55', '#2e3a4e', '#5a4636', '#d6cdb8', '#2a1c12', '#8a3c1c', '#221c18'], { walk: 'walkF', idle: 'idle2', eyes: 2 })],
  fitch: [L('fitch', 'm', ['#2a3444', '#37342f', '#241d18', '#b9b1a0', '#3a4438', '#a7a39c', '#111'], { walk: 'walkStroll', idle: 'idleBus', eyes: 1 })],
  vane: [L('vane', 'm', ['#23262e', '#23262e', '#141212', '#dfe0de', '#6e1420', '#a9a7a2', '#0c0c0c'], { walk: 'walkCalm', idle: 'idle2', eyes: 1 })],
  odile: [L('odile', 'f', ['#8a2c22', '#1c1d22', '#17141a', '#e2ddd2', '#17120f', '#1a1412', '#0c0c0c'], { walk: 'walkF2', idle: 'idle' })],
  thug: [
    L('thug1', 'm', ['#20242b', '#2a2e36', '#1a191a', '#3a3e44', '#15181c', '#241a13', '#d8d5cc'], { walk: 'walkBig', idle: 'idleBus', eyes: 1 }),
    L('thug2', 'm', ['#2a211c', '#20242c', '#1f1815', '#7c2a24', '#121315', '#0d0b0a', '#0c0c0c'], { walk: 'walkLoose', idle: 'idle' }),
    L('thug3', 'm', ['#1b1e22', '#24282e', '#d5d2ca', '#333', '#121417', '#1a1410', '#e8e6e0'], { walk: 'walkEven', idle: 'idleBus', eyes: 2 }),
    L('thug4', 'm', ['#5d5a50', '#2b3140', '#2c2019', '#333', '#1b2b24', '#5a3a20', '#111'], { walk: 'walkBig', idle: 'idle2', eyes: 1 }),
  ],
  police: [L('cop1', 'm', ['#c9d41f', '#171a22', '#101012', '#dfe4e8', '#141821', '#2c1c12', '#0c0c0c'], { hivis: 1, eyes: 1, walk: 'walkEven', idle: 'idle2' }), L('cop2', 'm', ['#c9d41f', '#171a22', '#101012', '#dfe4e8', '#141821', '#0d0b0a', '#0c0c0c'], { hivis: 1, walk: 'walkCalm', idle: 'idleBus' }), L('cop3', 'f', ['#c9d41f', '#171a22', '#101012', '#dfe4e8', '#141821', '#2c1c12', '#0c0c0c'], { hivis: 1, eyes: 2 })],
  armed: [L('swat', 'm', ['#1b2028', '#1a1e26', '#121113', '#1b2028', '#12151a', '#2c1c12', '#12151a'], { eyes: 1 })],
  medic: [L('medic1', 'm', ['#c9d41f', '#16352a', '#141416', '#17392c', '#141821', '#4a3420', '#0c0c0c'], { hivis: 1, eyes: 1, walk: 'walkEven', idle: 'idle2' }), L('medic2', 'f', ['#17392c', '#16352a', '#141416', '#17392c', '#141821', '#15100e', '#0c0c0c'], { walk: 'walkF3', idle: 'idle' })],
  fire: [L('fire1', 'm', ['#b08a4c', '#a88448', '#141416', '#22262c', '#141821', '#3a2616', '#101214'], { hivis: 2, eyes: 1, walk: 'walkBig', idle: 'idle2', metal: '#e6c21c' }), L('fire2', 'm', ['#b08a4c', '#a88448', '#141416', '#22262c', '#141821', '#0d0b0a', '#101214'], { hivis: 2, walk: 'walkEven', idle: 'idleBus', metal: '#e6c21c' })],
  worker: [L('dock1', 'm', ['#8a8f94', '#33507a', '#4a3222', '#777', '#e0b020', '#4a3a2c', '#1a1a1a'], { walk: 'walkLoose', metal: '#e0b428' }), L('dock2', 'm', ['#e2571b', '#2b3140', '#4a3222', '#3a4048', '#20313d', '#17110d', '#1a1a1a'], { hivis: 1, walk: 'walkCalm', metal: '#e8e6de' })],
};
/** Two different people from one list. */
export const pairOf = (L) => { const a = pick(L); return [a, pick(L.filter((q) => q !== a)) || a]; };
const TOP = ['#23364d', '#5b2430', '#2f4a3a', '#6b6456', '#7d3522', '#3b3d44', '#a87c36', '#a9a394', '#4c5d73', '#23252a', '#5f7050', '#75465c', '#8b8f94', '#294a52'], TEE = [...TOP, '#d9d6cc', '#c8cfd4', '#b03a2e', '#2c5f8a'], COAT = ['#2b2d33', '#3a3029', '#4a4a4e', '#26303f', '#5a4632', '#6b6152', '#3d2226'], DENIM = ['#2b3648', '#3a4a63', '#23272f', '#53647c', '#1d2027'], PLAIN = ['#2b2c30', '#4b4234', '#1b1b1d', '#5b5a54', '#343a48'], SHIRT = ['#d9d6cc', '#b9c4cc', '#8a9aa6', '#c0a59a', '#3a3f48', '#7f8a78'], SHOE = ['#201a1c', '#3a2a1e', '#5a3a26', '#22252b'], TRAIN = ['#d5d2ca', '#25272c', '#7a7f86', '#3a4a63', '#8a2f2a'], ACC = ['#7a2323', '#1f2023', '#2d4f63', '#a39d8e', '#6b5a2c', '#40304a'];
const FAIR = ['#2a1b12', '#4a2f1b', '#6d4a2a', '#8f6236', '#14100e', '#6a2c14'], DARK = ['#14100e', '#1f1510', '#2a1b12'];
// model, sex, tops, legs, shoes, hair, walks, areas it suits
const CIV = [
  ['m_suit', 'm', COAT, COAT, SHOE, DARK, ['walk', 'walkBrisk'], 'city'], ['m_suit2', 'm', COAT, COAT, SHOE, FAIR, ['walkCalm', 'walkEven'], 'city'], ['m_shirt', 'm', SHIRT, DENIM, TRAIN, DARK, ['walkLoose', 'walk'], ''], ['m_tee', 'm', TEE, DENIM, TRAIN, FAIR, ['walk', 'walkStroll'], ''], ['m_big', 'm', TEE, DENIM, TRAIN, ['#3a2717', '#2a1b12', '#4a2f1b'], ['walkBig', 'walkSlow'], ''], ['m_old', 'm', COAT, PLAIN, SHOE, ['#c9c6bf', '#a9a59d'], ['walkOld'], ''], ['m_hood', 'm', TOP, DENIM, TRAIN, DARK, ['walkLoose', 'walkStroll', 'walkEven'], ''], ['m_coat', 'm', COAT, DENIM, SHOE, DARK, ['walkBrisk', 'walk', 'walkCalm'], 'city'],
  ['f_tee', 'f', TEE, DENIM, TRAIN, FAIR, ['walkF', 'walkF3'], ''], ['f_afro', 'f', TOP, PLAIN, TRAIN, DARK, ['walkF', 'walkF2'], ''], ['f_office', 'f', SHIRT, COAT, SHOE, DARK, ['walkF2', 'walkF3'], 'city'], ['f_old', 'f', TOP, PLAIN, SHOE, ['#cfccc6', '#b9b2a6'], ['walkOld'], ''], ['f_run', 'f', TEE, ['#1d2027', '#23252a', '#2d2434'], TRAIN, DARK, ['walkF3', 'walkF'], ''], ['f_short', 'f', TEE, DENIM, TRAIN, DARK, ['walkF2', 'walkF'], ''], ['f_coat', 'f', COAT, COAT, SHOE, ['#8a6a3a', '#5a3a1e', '#9a7a4a'], ['walkF', 'walkF2'], 'city'], ['f_dress', 'f', TOP, TOP, SHOE, DARK, ['walkF2', 'walkF'], ''],
];
const IDLES = ['idle', 'idle2', 'idleBus'];
let bag = [];
export function randomLook(area = '') {
  if (/Docks|Port|Gasworks|Breaker/.test(area) && Math.random() < 0.6) { const w = pick(LOOKS.worker); return { ...w, scale: 0.97 + Math.random() * 0.06, tone: 0.94 + Math.random() * 0.12, quick: 0.93 + Math.random() * 0.1, walk: w.hivis ? pick(['walkCalm', 'walkEven']) : pick(['walkLoose', 'walk', 'walkBig']), idle: pick(IDLES) }; }
  let list = CIV; if (area === 'The Exchange' && Math.random() < 0.8) list = CIV.filter((c) => c[7] === 'city');
  // deal from a shuffled bag so the same person never turns up twice in a row
  let c = null; for (let i = 0; i < bag.length; i++) if (list.includes(bag[i])) { c = bag.splice(i, 1)[0]; break; } if (!c) { bag = CIV.map((x) => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]); c = bag.splice(bag.findIndex((x) => list.includes(x)), 1)[0]; }
  const suit = /suit|coat/.test(c[0]) && c[0] !== 'm_coat', top = pick(c[2]); return L(c[0], c[1], [top, suit ? top : c[0] === 'f_dress' ? top : pick(c[3]), pick(c[4]), pick(SHIRT), pick(ACC), pick(c[5]), pick(['#1a1715', '#1a1715', '#d8d5cc'])], { walk: pick(c[6]), quick: /old/.test(c[0]) ? 0.68 + Math.random() * 0.12 : 0.93 + Math.random() * 0.12, idle: pick(IDLES), eyes: pick([0, 0, 3, 1, 2]), scale: 0.965 + Math.random() * 0.07, tone: 0.93 + Math.random() * 0.13 });
}

// ==== person ============================================================
const Q = () => new THREE.Quaternion(), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), SIDES = ['L', 'R'];
const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1), q1 = Q(), q2 = Q(), q3 = Q(), v1 = V(), v2 = V(), v3 = V(), v4 = V(), v5 = V(), p1 = V(), p2 = V(), ank = V(), qa = Q(), qb = Q(), qc = Q(), qw = Q(), qt = Q(), m1 = new THREE.Matrix4();
const ARM = { L: V(0.165, -0.23, -0.01).normalize(), R: V(-0.165, -0.23, -0.01).normalize() }, FORE = { L: V(0.15, -0.2, 0.035).normalize(), R: V(-0.15, -0.2, 0.035).normalize() };
// how the hand sits in the bind stance: along the fingers, then out of the palm
const PALM = { L: V(-0.8, -0.6, -0.02), R: V(0.8, -0.6, -0.02) }, HANDQ = {};
const frame = (d, n, out) => { v4.copy(d).normalize(); v5.copy(n).addScaledVector(v4, -n.dot(v4)).normalize(); v3.crossVectors(v4, v5); return out.setFromRotationMatrix(m1.makeBasis(v4, v5, v3)); };
for (const s of SIDES) HANDQ[s] = frame(FORE[s], PALM[s], Q()).clone().invert();
const MW = new Float32Array(9), E1 = new THREE.Euler(); let UP = null; // which animated bones belong to the upper body
const CARRY = { drop: 0.05, pull: 0.02, fore: 0.05, bend: 0.3 }, qh = Q(); // how far shoulders sink and arms bend when they hang
const HEEL0 = 0.0823; // ankle height in the recordings, in leg lengths
const rx = (a) => q3.setFromAxisAngle(X, a), ry = (a) => q3.setFromAxisAngle(Y, a), rz = (a) => q3.setFromAxisAngle(Z, a);
const BOUND = new THREE.Sphere(V(0, 0.9, 0), 1.9);

/** How a colour of cloth comes out under the game's light: a little darker and less bright than the swatch. */
const dye = (h, k = 0.62) => { const o = new THREE.Color(h), l = o.r * 0.3 + o.g * 0.59 + o.b * 0.11; return o.setRGB(lerp(l, o.r, 0.86) * k, lerp(l, o.g, 0.86) * k, lerp(l, o.b, 0.86) * k); };
const DYE = [0.72, 0.7, 0.62, 0.75, 0.62, 0.7];
const SITB = ['hips', 'spine', 'chest', 'neck', 'head', 'clavL', 'clavR'], ARMB = ['arm', 'fore', 'twist', 'hand'];
export class Person {
  /** Change the colour of one thing they wear: 0 top, 1 legs, 2 shoes, 3 shirt, 4 trim, 5 hair. */
  recolour(slot, h) { this.mat.userData.u.uPal.value[slot + 2] = dye(h, DYE[slot]); }
  constructor(look, far = false) {
    const P = (this.P = people[look.model] || people.cal); this.look = look; this.root = new THREE.Group(); this.inner = new THREE.Group(); this.root.add(this.inner); this.size = look.scale || 1; this.inner.scale.setScalar(this.size);
    const b = (this.b = {}), list = BONES.map((n) => { const o = new THREE.Bone(); o.name = n; b[n] = o; return o; }); for (const n of BONES) { const p = PARENT[n]; if (p) { b[p].add(b[n]); b[n].position.copy(P.J[n]).sub(P.J[p]); } else { this.inner.add(b[n]); b[n].position.copy(P.J[n]); } }
    this.skeleton = new THREE.Skeleton(list, P.inv); const c = look.c, C = (h) => new THREE.Color(h), D = (h, k = 0.62) => { const o = C(h), l = o.r * 0.3 + o.g * 0.59 + o.b * 0.11; return o.setRGB(lerp(l, o.r, 0.86) * k, lerp(l, o.g, 0.86) * k, lerp(l, o.b, 0.86) * k); }, W = C('#fff'), t = look.tone || 1;
    this.mat = personMaterial({ pal: [W, W, D(c[0], look.hivis ? 0.9 : 0.72), D(c[1], 0.7), D(c[2]), D(c[3], 0.75), D(c[4]), D(c[5], 0.7), W, W, D(look.metal || '#8a8d90', 0.85), D(c[6]), W], head: P.head, det: wardrobe.det, skin: wardrobe.skin, skinTone: C('#fff').multiplyScalar(t), tone: P.tone, eyes: look.eyes || 0, face: wardrobe.face, faceScale: wardrobe.faceScale }); this.mat.userData.u.uHiVis.value = +look.hivis || 0;
    this.lods = P.lods.map((g) => { const m = new THREE.SkinnedMesh(g, this.mat); m.castShadow = m.receiveShadow = true; m.boundingSphere = BOUND; m.userData.small = true; m.visible = false; m.bind(this.skeleton, new THREE.Matrix4()); this.inner.add(m); return m; }); this.lod = -1; this.setLOD(far);
    // measurements used by the leg and arm solvers
    const J = P.J, len = (x, y) => J[x].distanceTo(J[y]); this.leg = len('thighL', 'shinL') + len('shinL', 'footL'); this.l1 = len('thighL', 'shinL'); this.l2 = len('shinL', 'footL'); this.a1 = len('armL', 'foreL'); this.a2 = len('foreL', 'twistL') + len('twistL', 'handL'); this.hipY = J.hips.y; this.legM = this.leg * this.size; this.heel = J.footL.y; this.ball = J.toeL.y; this.hipGap = J.hips.y - J.thighL.y;
    if (!UP) { UP = moveBones().map((n) => (/hips|thigh|shin|foot|toe/.test(n) ? 0 : 1)); } this.q = {}; this.from = {}; for (const n of BONES) { this.q[n] = Q(); this.from[n] = Q(); } this.fromHip = V(); this.hip = V(0, this.hipY, 0);
    this.a = newPose(); this.c = newPose(); this.t = Math.random() * 60; this.phase = Math.random(); this.sp = 0; this.key = ''; this.mix = 1; this.mixT = 0.2; this.recoil = 0; this.fists = new Fists(); this.balled = { L: 0, R: 0 }; this.flinch = 0; this.jolt = [0, 0, 0, 0, 0, 0]; this.joltC = [0, 0, 0]; this.crouch = 0; this.lean = 0; this.push = 0; this.go = 0; this.ik = 0; this.still = 0; this.fv = [0, 0]; this.squash = 0; this.squashV = 0; this.sway = [0, 0]; this.sag = 0; this.lift = 0; this.trail0 = null; this.turnR = 0; this.legs = SIDES.map(() => ({ ox: 0, oz: 0, oa: 0, tx: 0, tz: 0, ta: 0, y: 0, step: 0, up: 0, sx: 0, sz: 0, sa: 0, dur: 0.3, hx: 0, hz: 0, bx: 0, bz: 0, new: true, w: Q(), toe: Q(), T: V(), c: 1, clr: 0, piv: 0, hl: 0 })); this.gazeY = 0; this.blink = 2 + Math.random() * 3; this.shot = null; this.jaw = 0; this.speaking = false; this.speech = null; this.face = new Float32Array(14); this.mood = {}; this.nod = 0; this.nodV = 0; this.tiltT = 0; this.effort = 0; this.grip = null;
    this.gunSlot = new THREE.Group(); b.handR.add(this.gunSlot); this.gunSlot.position.copy(FORE.R).multiplyScalar(0.082).addScaledVector(PALM.R, 0.03).addScaledVector(Z, 0.012); v1.copy(FORE.R); v2.copy(Z).addScaledVector(v1, -Z.dot(v1)).normalize(); this.gunSlot.quaternion.setFromRotationMatrix(m1.makeBasis(v3.crossVectors(v2, v1), v2, v1));
  }
  /** Natural walking pace of this person's gait, in metres a second. */
  get pace() { return (moves[this.look.walk] || moves.walk).speed * this.legM * (this.look.quick || 1); }
  /** Height of the eyes above the floor when standing. */
  get eye() { return this.P.J.lids.y * this.size; }
  setLOD(l) { l = l === true ? 1 : +l || 0; if (this.lod === l) return; this.lod = l; this.lods.forEach((m, i) => (m.visible = i === l)); }
  setDist(d, low = false) { const k = low ? 0.55 : 1, l = this.lod, a = 12 * k, b = 34 * k; this.setLOD(l <= 0 ? (d < a * 1.18 ? 0 : d < b ? 1 : 2) : l === 1 ? (d < a ? 0 : d < b * 1.15 ? 1 : 2) : d < a ? 0 : d < b ? 1 : 2); }
  get far() { return this.lod > 0; }
  setVisible(v) { this.root.visible = v; }
  dispose() { this.hold?.clear(); this.mat.dispose(); this.root.removeFromParent(); this.skeleton.dispose(); }
  /** Put a crash helmet on, or take it off with null. */
  setHelmet(col) { if (this.lid) { this.lid.removeFromParent(); this.lid = null; } if (col == null) return; this.lid = helmet(col); this.b.head.add(this.lid); const J = this.P.J; this.lid.position.copy(J.top).sub(J.head).multiplyScalar(0.5); this.lid.position.z += 0.014; this.lid.position.y -= 0.012; this.lid.scale.setScalar(Math.max(0.93, (J.top.y - J.head.y) / 0.21)); }
  /** What this person has in their hands. Made the first time it is needed. */
  get hands() { return (this.hold ??= new Hold(this)); }
  setGun(mesh) { this.gunSlot.clear(); if (mesh) this.gunSlot.add(mesh); }
  /** Take a blow. x, z: which way it pushes, seen from this person; the head goes first and the shoulders follow. */
  hit(x = 0, z = -1, power = 1, up = 0) { this.flinch = Math.min(1, 0.55 + power * 0.45); const j = this.jolt; j[3] += (z * 5.2 - up * 4.4) * power; j[4] += x * 6.4 * power + (Math.random() - 0.5) * 1.6; j[5] += -x * 4.2 * power + (Math.random() - 0.5) * 1.2; }
  /** Throw the next punch of the combination at someone. Returns which one it is. */
  startPunch(foe = null, kind = null) { this.effort = 1; return this.fists.start(foe, this.t, kind); }
  worldPos(bone, out) { return this.b[bone].getWorldPosition(out); }
  /** Kept for callers: the left hand is solved together with the rest of the pose. */
  support() {}
  /** Play a clip once, whole body. */
  play(name, o = {}) { const c = moves[name]; if (!c) return 0; this.shot = { c, t: o.from || 0, rate: o.rate || 1, to: o.to ?? 1, name }; this.key = ''; return (c.dur * (this.shot.to - this.shot.t)) / this.shot.rate; }
  /**
   * Get up from where a tumble ended. Turns the body so the recorded get-up starts exactly as it lies,
   * then blends from the ragdoll into it. Moves pos; returns the new heading and how long it takes.
   */
  rise(rag, pos, ground, quick = false) {
    const h = rag.s[0], c = rag.s[2], lie = Math.atan2(c.x - h.x, c.z - h.z), B = this.b, hipQ = B.hips.quaternion.clone(), face = v1.set(0, 0, 1).applyQuaternion(hipQ).y < 0, clip = moves[face ? 'upFront' : 'upBack'], from = quick ? 0.36 : 0.14, a = this.c; a.fill(0); add(a, clip, from, 1); finish(a);
    q1.fromArray(a, 0); v1.set(0, 1, 0).applyQuaternion(q1); const heading = lie - Math.atan2(v1.x, v1.z), sn = Math.sin(heading), cs = Math.cos(heading), k = this.legM, ox = a[92] * k, oz = a[94] * k;
    pos.set(h.x - (ox * cs + oz * sn), 0, h.z - (oz * cs - ox * sn)); pos.y = ground(pos.x, pos.z); this.root.rotation.set(0, heading, 0); this.shot = { c: clip, t: from, rate: quick ? 2.5 : 1.7, to: 0.94, name: clip.name }; q2.setFromAxisAngle(Y, heading).invert(); for (const n of BONES) this.from[n].copy(B[n].quaternion); this.from.hips.copy(q2).multiply(hipQ); this.fromHip.set(ox, h.y - pos.y, oz).divideScalar(this.size); this.key = 'rise'; this.settle = 0; this.mix = 0; this.mixT = 0.5; this.hd = heading;
    return { heading, time: (clip.dur * (this.shot.to - from)) / this.shot.rate };
  }

  // ---- walking and running ----
  /** Mix the recorded gaits for a speed and move the stride on. The distance covered by a stride always matches the ground covered. */
  stride(out, sp, dt, st) {
    const s = sp / this.legM, g = (this.gs = damp(this.gs ?? s, s, 6, dt)), M = moves, st0 = M[this.look.walk] || M.walk, back = Math.abs(st.dir || 0) > 1.9; out.fill(0); let D = 0, T = 0; const W = this.gaits ??= [];
    if (back) { W.length = 1; W[0] = [M.back, 1]; this.runK = 0; }
    else { const j = st.crouch ? 0 : smooth(1.95, 2.95, g), k = smooth(3.2, 4.2, g), z = smooth(4.6, 6.4, g), b = smooth(st0.speed * 1.2, Math.max(1.9, st0.speed * 1.5), g) * (1 - j); W.length = 5; W[0] = [st0, (1 - j) - b]; W[1] = [M.walkBrisk, b]; W[2] = [M.jog, j * (1 - k)]; W[3] = [M.run, j * k * (1 - z)]; W[4] = [M.sprint, j * k * z]; this.runK = j; }
    for (const [c, w] of W) { D += c.speed * c.dur * w; T += c.dur * w; }
    const want = (s * T) / D, amp = clamp(want / Math.max(0.68, Math.sqrt(want)), 0, 1.3), rate = amp > 0.001 ? want / amp : 0.68; this.amp = amp; this.phase += (dt * Math.min(rate, 2.4)) / T; if (this.phase > 1) this.phase -= Math.floor(this.phase); for (const [c, w] of W) if (w > 0.005) add(out, c, this.phase, w); return finish(out);
  }

  /**
   * st.move: idle | walk | drive | aim | hands | phone | text | sit | fall | swim | talk | cower | kneel (st.cpr: pressing on a chest) | lie
   * st.tool: 'bed' (hands on a stretcher's rail) | 'hose', while standing or walking
   * st.speed (m/s), st.dir (movement angle relative to facing), st.pitch, st.gun ('pistol' | 'long'), st.steer, st.look, st.crouch, st.guard, st.reload (0-1), st.aimYaw
   */
  animate(dt, st) {
    dt = Math.min(dt, 0.12); this.t += dt; if (this.reach && (this.reach.t += dt) > 1.35) this.reach = null; const T = this.t, q = this.q, a = this.a, M = moves, mv = st.move || 'idle', near = this.lod === 0, low = this.lod > 1, P = this.P, sp = st.speed || 0; this.recoil = damp(this.recoil, 0, 12, dt); this.flinch = damp(this.flinch, 0, 6, dt); this.mat.userData.u.uHit.value = this.flinch * 0.05;
    { const m = low ? null : mv === 'phone' || st.phone ? 'ear' : mv === 'text' || st.screen ? 'look' : null; if (m || this.hold?.ph) this.hands.phone(m, { style: st.phoneStyle ?? this.look.model.length + (this.look.c?.[0]?.charCodeAt?.(2) || 0), two: st.two !== false && (mv === 'text' || st.screen), now: this.t0 === undefined || (this.key === '' && !this.sp) }); this.t0 = 1; } const HO = this.hold; if (HO) { HO.step(dt); HO.show(!low); }
    const ride = mv === 'ride' ? st.ride : null, seated = mv === 'drive' || mv === 'sit' || !!ride, free = seated || mv === 'fall' || mv === 'swim' || mv === 'lie', low2 = mv === 'cower' || mv === 'kneel', hd = this.root.rotation.y; this.sp = sp;
    // how the body is being pushed about: smoothed acceleration, felt as a lean
    { const va = hd + (st.dir || 0), vx = free ? 0 : Math.sin(va) * sp, vz = free ? 0 : Math.cos(va) * sp, k = 7, e = 1 - Math.exp(-k * dt), F = this.fv; F[0] += (vx - F[0]) * e; F[1] += (vz - F[1]) * e; const ax = (vx - F[0]) * k, az = (vz - F[1]) * k, sn = Math.sin(hd), cs = Math.cos(hd), f = ax * sn + az * cs, l = ax * cs - az * sn; this.push = damp(this.push, clamp(f * 0.016, -0.13, 0.15), 9, dt); this.lean = damp(this.lean, clamp(-l * 0.02, -0.2, 0.2), 8, dt); const tr = clamp(wrapAngle(hd - (this.hd ?? hd)) / Math.max(dt, 0.001), -6, 6); this.turnR = damp(this.turnR, free ? 0 : tr, 9, dt); this.hd = hd; }
    this.crouch = damp(this.crouch, st.crouch && !free ? 1 : 0, 9, dt);
    // 1. choose the base performance: a standing one, a striding one, or a mix of both while setting off and stopping
    let key = mv, rootY = null; const moving = !free && sp > 0.12 && !low2, pace0 = this.pace; let wantGo = moving ? smooth(0.05, 0.5, sp / Math.min(pace0, st.crouch ? 0.9 : 1.3)) : 0; this.runK = 0; this.amp = 1;
    const F = this.fists; if (F.busy && wantGo < 0.35) wantGo = 0;
    if (this.go < 0.03 && wantGo > 0.03) this.setOff(st); this.go = this.shot || free ? 0 : damp(this.go, wantGo, wantGo > this.go ? 13 : 9, dt); if (this.go < 0.004) this.go = 0; const go = this.go;
    if (this.shot) { const s = this.shot; s.t += (dt * s.rate) / s.c.dur; if (s.t >= s.to || (moving && s.name[0] !== 'u')) this.shot = null; else { a.fill(0); add(a, s.c, s.t, 1); finish(a); if (s.name[0] === 'u') rootY = a[93]; else this.stand(a, M.idle); } }
    if (!this.shot) {
      const rest = (st.calm || HO?.on) && this.look.idle === 'idleBus' ? 'idle2' : this.look.idle; /* one of the standing clips lifts a hand to the face: not with a cup in it */ let c = M[rest] || M.idle; if (free) c = M.idle; else if (mv === 'talk') { if (this.speech && this.speech.L !== this.lastLine) { this.lastLine = this.speech.L; this.talkN = ((this.talkN ?? this.look.model.length) + 1 + (Math.random() < 0.4 ? 1 : 0)) % 4; } c = [M.talk1, M.talk2, M.talk3, M.talk4][(this.speech ? this.talkN ?? 0 : Math.floor(T / 6) + this.look.model.length) % 4]; key = 'talk' + c.name; } else if (st.crouch) { c = M.ready; key = 'low'; } else if (st.gun && mv === 'aim') { c = M.ready; key = 'aim'; } else if (mv === 'walk' || mv === 'phone' || mv === 'text') key = 'idle';
      a.fill(0); if (go < 0.996) { add(a, c, T / c.dur, 1); finish(a); } if (c === M.ready && go < 0.996) { const c2 = M.idle; this.c.fill(0); add(this.c, c2, T / c2.dur, 1); finish(this.c); mix(a, this.c, st.crouch ? 0.3 : 0.7); } /* feet set for it, but standing up straight */ if (mv === 'talk' && go < 0.5) { const c2 = M[rest] || M.idle; this.c.fill(0); add(this.c, c2, T / c2.dur, 1); finish(this.c); mix(a, this.c, 0.42, UP); }
      if (go > 0) { this.stride(this.c, sp, dt, st); if (go < 0.996) mix(a, this.c, go); else a.set(this.c); }
    }
    F.step(dt, (st.guard || F.busy) && !st.gun && !free && !this.shot && !low2, go);
    const names = moveBones(); for (let i = 0; i < 23; i++) q[names[i]].fromArray(a, i * 4); this.shoes(st, a); const hx = a[92] * this.leg, hz = a[94] * this.leg;
    // 2. shape it: stride length, direction of travel, leaning, breathing, looking
    if (go > 0.01 && !this.shot) {
      let d = st.dir || 0; if (Math.abs(d) > 1.9) d = wrapAngle(d + Math.PI); const hy = clamp(d, -0.65, 0.65) * go, r = d * go - hy; if (Math.abs(d) > 0.01) { q.hips.premultiply(ry(hy)); if (Math.abs(r) > 0.02) for (const s of SIDES) { const t = q['thigh' + s]; q1.setFromAxisAngle(Y, r); t.premultiply(q1).multiply(q1.invert()); } q.spine.premultiply(ry(-hy * 0.5)); q.chest.premultiply(ry(-hy * 0.5)); }
      if (this.runK > 0.01) q.spine.multiply(rx(this.runK * go * 0.03));
    }
    if (!free) { q.hips.premultiply(rx(this.push)).premultiply(rz(this.lean)); q.head.premultiply(rz(-this.lean * 0.7)); if (Math.abs(this.push) > 0.004) q.neck.premultiply(rx(-this.push * 0.6)); }
    q.chest.multiply(rx(Math.sin(T * 1.6) * 0.011)); if (this.crouch > 0.01) { q.spine.multiply(rx((st.gun && mv === 'aim' ? 0.06 : 0.2) * this.crouch)); q.chest.multiply(rx(0.12 * this.crouch)); q.head.multiply(rx(-0.26 * this.crouch)); }
    for (const s of SIDES) { v1.copy(ARM[s]).applyQuaternion(q['arm' + s]); const hang = smooth(-0.78, -0.99, v1.y); const dz = (s === 'L' ? -1 : 1) * CARRY.drop * hang; q['clav' + s].multiply(rz(dz)); q['arm' + s].premultiply(rz(-dz)); this.b['arm' + s].position.copy(P.J['arm' + s]).sub(P.J['clav' + s]).multiplyScalar(1 - CARRY.pull * hang); }
    const sitK = mv === 'sit' ? st.sit ?? 1 : 1; if ((!free || sitK < 1) && !this.shot) this.carry(q, go);
    const look = clamp(st.look ?? (free ? 0 : this.turnR * 0.13), -1.2, 1.2); this.gazeY = damp(this.gazeY, look, 6, dt); if (Math.abs(this.gazeY) > 0.01) { q.neck.multiply(ry(this.gazeY * 0.32)); q.head.multiply(ry(this.gazeY * 0.5)); }
    // 3. poses that are solved rather than recorded
    if (mv === 'cower' && !this.shot) { q.hips.copy(rx(0.35)); q.spine.copy(rx(0.38)); q.chest.copy(rx(0.36)); q.neck.copy(rx(0.2)); q.head.copy(rx(0.3)).multiply(ry(Math.sin(T * 9) * 0.02)); }
    if (mv === 'kneel' && !this.shot) { const b = st.cpr ? Math.max(0, Math.sin(T * 11.5)) * 0.05 : Math.sin(T * 0.9) * 0.03; q.hips.copy(rx(0.14)); q.spine.copy(rx(0.3 + b)); q.chest.copy(rx(0.26 + b)); q.neck.copy(rx(0.12)); q.head.copy(rx(0.24)).multiply(ry(st.cpr ? 0 : Math.sin(T * 0.7) * 0.2)); }
    const up = sitK < 1 ? SITB.map((n) => q[n].clone()) : null;
    if (seated) { q.hips.copy(rx(-0.2)); q.spine.copy(rx(0.1)); q.chest.copy(rx(0.06 + Math.sin(T * 1.6) * 0.01)); q.neck.copy(rx(0.06)).multiply(ry(this.gazeY * 0.4)); q.head.copy(rx(-0.02)).multiply(ry(this.gazeY * 0.6)); q.clavL.identity(); q.clavR.identity(); }
    if (up) { SITB.forEach((n, i) => q[n].slerpQuaternions(up[i], q[n].clone(), sitK)); const b = Math.sin(sitK * Math.PI); q.hips.multiply(rx(b * 0.3)); q.spine.multiply(rx(b * 0.24)); q.neck.multiply(rx(-b * 0.3)); } // bend forward on the way down and on the way up
    if (ride) { const l = ride.lean + (st.duck || 0), lk = this.gazeY; q.hips.copy(rx(l * 0.42 - 0.06)); q.spine.copy(rx(l * 0.34 + 0.05)); q.chest.copy(rx(l * 0.24 + 0.04 + Math.sin(T * 1.6) * 0.01)).multiply(rz(-(st.steer || 0) * 0.05)); q.neck.copy(rx(-l * 0.42)).multiply(ry(lk * 0.4)); q.head.copy(rx(-l * 0.42)).multiply(ry(lk * 0.6)); }
    if (mv === 'swim') { const w = T * 3.6, go = sat(sp); q.hips.copy(rx(lerp(0.35, 1.05, go))); q.spine.copy(rx(-0.1)); q.chest.copy(rx(-0.12)).multiply(ry(Math.sin(w) * 0.16)); q.neck.copy(rx(lerp(-0.1, -0.4, go))); q.head.copy(rx(lerp(-0.15, -0.5, go))); SIDES.forEach((s, i) => { const o = i ? Math.PI : 0, e = i ? -1 : 1; q['clav' + s].identity(); q['arm' + s].setFromEuler(new THREE.Euler(-lerp(1.25, 2.15, go) + Math.sin(w + o) * lerp(0.25, 0.7, go), 0, e * (0.1 + Math.cos(w + o) * 0.3))); q['fore' + s].copy(rx(-0.55 - Math.cos(w + o) * 0.35)); q['twist' + s].identity(); q['hand' + s].identity(); q['thigh' + s].copy(rx(-0.1 + Math.sin(w * 1.7 + o) * 0.42)); q['shin' + s].copy(rx(0.45 + Math.cos(w * 1.7 + o) * 0.3)); q['foot' + s].copy(rx(0.7)); q['toe' + s].identity(); }); }
    if (mv === 'fall') { const v = st.fall ?? 0, t = (this.tuck = damp(this.tuck ?? 0, v > -2.5 ? 1 : 0.25, 9, dt)), w = Math.sin(T * 7) * 0.06 * (1 - t); q.thighL.premultiply(rx(lerp(-0.3, -0.8, t))); q.shinL.multiply(rx(lerp(0.45, 1.1, t))); q.thighR.premultiply(rx(lerp(-0.12, 0.1, t))); q.shinR.multiply(rx(lerp(0.3, 0.85, t))); q.footL.multiply(rx(0.3)); q.footR.multiply(rx(0.4)); q.armL.multiply(rz(lerp(0.95, 0.5, t) + w)); q.armR.multiply(rz(-lerp(0.95, 0.5, t) + w)); q.armR.premultiply(rx(-0.35 * t)); q.armL.premultiply(rx(0.3 * t)); q.foreL.multiply(rx(-0.7)); q.foreR.multiply(rx(-0.8)); q.spine.multiply(rx(lerp(0.04, 0.14, t))); q.head.multiply(rx(-0.1)); } else this.tuck = 0;
    const aiming = mv === 'aim' && st.gun, W = (!low || ride) && !this.shot && (aiming || st.gun || seated || mv === 'hands' || low2 || (this.toolK = damp(this.toolK || 0, st.tool && !st.gun ? 1 : 0, 8, dt)) > 0.01 || this.reach || HO?.on || (this.palmK = damp(this.palmK || 0, st.palm && !st.gun ? 1 : 0, 7, dt)) > 0.01 || this.grabK > 0.01); this.grabK = damp(this.grabK || 0, st.grab && !st.gun ? 1 : 0, 9, dt); if (HO && !low && !this.shot) HO.body(dt, q, st); if (W) this.arms(st, mv, aiming, T, dt); else this.fist = 0;
    if (F.k > 0) { F.pose(q, this, go, T); this.fist = smooth(0.05, 0.5, F.k); }
    this.shaken(dt, q, free);
    // 4. settle into the new pose from the old one
    if (go > 0 && Math.abs(st.dir || 0) > 1.9) key += '-'; key = this.shot ? this.shot.name : key + (st.gun ? (aiming ? '+aim' : '+' + st.gun) : ''); if (key !== this.key && this.key !== 'rise') { if (this.key) { for (const n of BONES) this.from[n].copy(this.b[n].quaternion); this.fromHip.copy(this.b.hips.position); this.mix = 0; this.mixT = aiming ? 0.14 : /drive|sit|ride/.test(key + this.key) && st.sit == null ? 0.01 : this.key.startsWith('up') ? 0.4 : this.shot ? 0.35 : this.key === 'fall' ? 0.14 : 0.3; if (!free) this.shift(); } } this.key = key; this.rising = this.shot && key.startsWith('up'); this.mix = Math.min(1, this.mix + dt / this.mixT);
    const k = this.mix, e = k * k * (3 - 2 * k), B = this.b; for (const n of names) { const o = B[n].quaternion; o.copy(q[n]); if (k < 1) o.slerpQuaternions(this.from[n], q[n], e); }
    // 5. where the hips are
    const hip = B.hips.position; if (seated) { hip.set(0, 0.52 / this.size, 0); this.legTo('L', v1.set(0.11, 0.17, 0.58), 0.25); this.legTo('R', v1.set(-0.11, mv === 'drive' ? 0.17 : 0.17, mv === 'drive' ? 0.6 : 0.56), mv === 'drive' ? 0.25 - (st.throttle || 0) * 0.3 : 0.2); if (mv === 'sit') { if (sitK < 1) { hip.y = lerp((a[93] - HEEL0) * this.leg + this.heel + P.J.hips.y - P.J.thighL.y, hip.y, sitK); hip.z = -0.07 * Math.sin(sitK * Math.PI); } const z = sitK, sd = (st.sitX || 0) * (1 - z); this.legTo('L', v1.set(lerp(0.1, 0.13, z) + sd * 0.5, 0.09, 0.4 * z), 0); this.legTo('R', v1.set(-lerp(0.1, 0.13, z) + sd * 0.5, 0.09, 0.42 * z), 0); } if (ride) { const [px, py, pz] = ride.peg, y0 = ride.y, z0 = ride.z, d = (this.foot0 = damp(this.foot0 ?? 0, st.down || 0, 7, dt)), hy = py - y0 + 0.095; this.legTo('L', v1.set(lerp(px, 0.27, d), lerp(hy, -y0 + 0.1, d), lerp(pz - z0 - 0.045, pz * 0.3 - z0 + 0.12, d)).divideScalar(this.size), lerp(ride.lean > 0.5 ? 0.35 : 0.06, 0.04, d)); this.legTo('R', v1.set(-px, hy, pz - z0 - 0.045).divideScalar(this.size), ride.lean > 0.5 ? 0.35 : 0.06); } }
    else if (mv === 'swim') hip.set(0, lerp(0.33, 0.66, sat(sp)), 0); else if (mv === 'fall' || mv === 'lie') hip.set(0, P.J.hips.y * 0.98, 0);
    else {
      const hj = (this.rising ? rootY : a[95] + (a[93] - a[95]) * lerp(1, lerp(this.amp * this.amp, this.amp, this.runK), go)) - HEEL0, gap = P.J.hips.y - P.J.thighL.y; let y = hj * this.leg + this.heel + gap; hip.set(hx, y, hz); if (F.legs > 0) F.hips(hip, this);
      if (this.rising) { this.settle = damp(this.settle || 0, clamp(this.lowest(), -0.12, 0.2) * smooth(0.45, 0.75, hj), 14, dt); hip.y -= this.settle; if (k < 1) hip.lerpVectors(this.fromHip, v1.copy(hip), e); } else if (mv === 'cower') this.squat(0.42, true); else if (mv === 'kneel') { hip.set(0, this.l1 * 1.13 + gap, 0); this.legTo('L', v1.set(0.13, this.heel, 0.27), 0); this.legTo('R', v1.set(-0.12, 0.12, -0.33), 1.15); if (k < 1) hip.lerpVectors(this.fromHip, v1.copy(hip), e); }
    }
    const solve = !free && !this.rising && !low2; this.ik = solve ? Math.min(1, this.ik + dt * (this.shot ? 4 : 9)) : 0; if (solve) this.walkOn(dt, sp, go, k < 1 ? e : 1); else { for (const f of this.legs) f.new = true; this.trail0 = null; this.sag = this.lift = 0; }
    // 6. small things that only matter up close
    if (!low) { const u = this.mat.userData.u, g = st.gun || mv === 'drive' ? 1 : 0, f = this.fist || 0, cr = 0.32 + Math.sin(T * 0.5) * 0.05 + this.runK * go * 0.62; for (const s of SIDES) { const e2 = s === 'L' ? -1 : 1, h = s === 'R' ? Math.max(g, f) : Math.max(aiming || st.gun === 'long' ? 0.8 : 0, f); const ball = this.balled[s] = damp(this.balled[s], g ? 0 : h, 22, dt), o = g ? h : 0; u.uFist.value[s === 'L' ? 'x' : 'y'] = ball; const cu = cr * (1 - ball); B['fing' + s].quaternion.copy(rz(e2 * lerp(cu, 1.16, o))); B['tips' + s].quaternion.copy(rz(e2 * lerp(cu * 1.2, 1.45, o))); B['thumb' + s].quaternion.setFromAxisAngle(v1.set(0.882, -0.095 * e2, -0.461 * e2), lerp(0.14 * (1 - ball), 0.78, o)); } }
    if (!low && HO?.on) HO.fingers(B, 0.32);
    if (near) {
      const dn = HO?.eyes || 0; this.blink -= dt; if (this.blink < -0.16) this.blink = 1.6 + Math.random() * 4.5; const bl = this.blink < 0 ? 1 - Math.abs(this.blink + 0.08) / 0.08 : 0; B.lids.quaternion.copy(rx(dn * 0.17 + (HO?.breath ? 0.4 : 0) + bl * 0.62 + this.flinch * 0.35)); if ((this.dart = (this.dart ?? 0) - dt) < 0) { this.dart = 0.5 + Math.random() * 2.2; this.ey = (Math.random() - 0.5) * 0.24; this.ex = (Math.random() - 0.5) * 0.1; } const ey = clamp((this.ey || 0) + this.gazeY * 0.25, -0.4, 0.4); q1.setFromAxisAngle(Y, ey).multiply(rx(this.ex * (1 - dn * 0.7) + dn * 0.24)); B.eyeL.quaternion.slerp(q1, sat(dt * 25)); B.eyeR.quaternion.copy(B.eyeL.quaternion);
      this.features(dt, mv, bl);
    }
    if (HO?.on && !low) HO.after(dt);
  }

  /**
   * How the arms hang. Recordings come from slim people in tight suits, so on a body with a jacket the arms would sink into
   * the ribs. Here the upper arm is held clear of the clothes, the elbow points a little out and back, the forearm comes in
   * again towards the thigh and the palm faces the leg, which is how people really stand and walk.
   */
  carry(q, go) {
    const C = qa.copy(q.hips).multiply(q.spine).multiply(q.chest), out = this.P.arms ?? 0.2;
    for (const s of SIDES) {
      const e = s === 'L' ? 1 : -1, W0 = qb.copy(C).multiply(q['clav' + s]), A = qc.copy(W0).multiply(q['arm' + s]), u = v1.copy(ARM[s]).applyQuaternion(A), w = smooth(0.35, 0.8, -u.y); if (w < 0.01) continue;
      const Fq = qw.copy(A).multiply(q['fore' + s]), f0 = v2.copy(FORE[s]).applyQuaternion(Fq);
      // upper arm: never closer to the ribs than the clothes allow, easing in rather than stopping dead
      const lat = Math.atan2(u.x * e, -u.y), k = 0.09, a = lat + k * Math.log(1 + Math.exp((out - lat) / k)), da = (a - lat) * w * e; q1.setFromAxisAngle(Z, da); A.premultiply(q1); u.applyQuaternion(q1);
      // forearm: a relaxed bend, coming back in
      const f = f0.clone(), fl = Math.atan2(f.x * e, -f.y), ft = lerp(fl, CARRY.fore + (fl - CARRY.fore) * 0.45, w * smooth(0.3, 0.75, -f.y)); q1.setFromAxisAngle(Z, (ft - fl) * e); f.applyQuaternion(q1); const bend = Math.acos(clamp(u.dot(f), -1, 1)), more = Math.max(0, lerp(CARRY.bend, CARRY.bend * 1.1, go) - bend) * w; if (more > 0.001) { v3.crossVectors(X, f).normalize(); f.applyQuaternion(q2.setFromAxisAngle(X, -more)); }
      const Fn = qt.setFromUnitVectors(f0, f).multiply(Fq);
      // palm towards the thigh
      const Hq = q1.copy(Fq).multiply(q['twist' + s]).multiply(q['hand' + s]), hw = q2.setFromUnitVectors(f0, f).multiply(Hq), n = v3.copy(PALM[s]).applyQuaternion(hw); n.addScaledVector(f, -n.dot(f)).normalize(); const want = v4.set(-e * 0.97, 0, -0.22); want.addScaledVector(f, -want.dot(f)).normalize(); const ang = Math.atan2(v5.crossVectors(n, want).dot(f), n.dot(want)), turn = ang * 0.88 * w * smooth(0.45, 0.8, -f.y);
      const roll = q3.setFromAxisAngle(f, turn); hw.premultiply(roll); // the wrist lies along the forearm again
      const hd = v5.copy(FORE[s]).applyQuaternion(hw), al = new THREE.Quaternion().setFromUnitVectors(hd, v4.copy(hd).lerp(f, 0.45 * w).normalize()); hw.premultiply(al);
      q['arm' + s].copy(W0).invert().multiply(A); q['fore' + s].copy(A).invert().multiply(Fn); const r = qh.copy(Fn).invert().multiply(hw); if (r.w < 0) r.set(-r.x, -r.y, -r.z, -r.w); const ax = FORE[s], pr = r.x * ax.x + r.y * ax.y + r.z * ax.z, an = clamp(2 * Math.atan2(pr, r.w), -2.6, 2.6) * 0.55, tw = q3.setFromAxisAngle(ax, an); q['twist' + s].copy(tw); q['hand' + s].copy(tw).invert().multiply(r);
    }
  }

  /** A blow travels through the neck as a spring: quick to snap, quick to come back. */
  shaken(dt, q, free) {
    const j = this.jolt, c = this.joltC; if (Math.abs(j[0]) + Math.abs(j[1]) + Math.abs(j[2]) + Math.abs(j[3]) + Math.abs(j[4]) + Math.abs(j[5]) + Math.abs(c[0]) + Math.abs(c[1]) < 0.002) return; const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n;
    for (let k = 0; k < n; k++) for (let i = 0; i < 3; i++) { j[i + 3] += (-190 * j[i] - 17 * j[i + 3]) * h; j[i] = clamp(j[i] + j[i + 3] * h, -0.75, 0.75); c[i] += (j[i] - c[i]) * (1 - Math.exp(-13 * h)); }
    const m = free ? 0.6 : 1; q.head.multiply(q1.setFromEuler(E1.set(j[0] * 0.75 * m, j[1] * 0.7 * m, j[2] * 0.6 * m))); q.neck.multiply(q1.setFromEuler(E1.set(j[0] * 0.35 * m, j[1] * 0.35 * m, j[2] * 0.3 * m))); q.chest.multiply(q1.setFromEuler(E1.set(c[0] * 0.55 * m, c[1] * 0.6 * m, c[2] * 0.4 * m)));
  }

  // ---- face ----
  /** Start following a recorded line. now() gives the seconds into it, so lips and sound can never drift apart. */
  speak(track, now, force = 1) { this.speech = { L: track, now, force, i: 0 }; this.speaking = true; }
  hushFace() { this.speech = null; this.speaking = false; }
  /** Lips, jaw, brows and lids for this moment: speech first, then feeling, then effort. */
  features(dt, mv, blink) {
    const F = this.face, B = this.b, sp = this.speech, u = this.mat.userData.u, near = this.lod === 0; let on = 0;
    if (sp) { const t = sp.now(); on = mouthAt(sp.L, t + 0.035, MW, sp.force); const b = sp.L.beats[sp.i]; if (b && t > b.t - 0.1) { sp.i++; if (t < b.t + 0.2) { this.nodV += 0.55 + b.k * 0.75; this.lift2 = b.k; this.tiltT = (Math.random() - 0.5) * 0.14; this.turnT = (Math.random() - 0.5) * 0.16; } } if (t > sp.L.end + 0.25) this.hushFace(); } else { MW.fill(0); this.hold?.mouth(MW); }
    const k = 1 - Math.exp(-dt * (sp ? 48 : 13)); for (let i = 0; i < 9; i++) F[i] += (MW[i] - F[i]) * k;
    // feeling: a steady look, plus pain, strain and fear
    const m = this.mood, hurt = this.flinch, str = (this.effort = Math.max(0, this.effort - dt * 3)), cow = mv === 'cower' ? 1 : 0, dn = 1 - Math.exp(-dt * 7); this.lift2 = Math.max(0, (this.lift2 || 0) - dt * 2.6);
    const E = [(m.smile || 0) * (sp ? 0.6 : 1), Math.max(m.frown || 0, cow * 0.5, hurt * 0.3), Math.max(m.browUp || 0, cow, (this.lift2 || 0) * 0.75 * (1 - (m.browDown || 0))), Math.max(m.browDown || 0, hurt, str, 0), Math.max(m.squint || 0, hurt * 0.8, str * 0.5)]; for (let i = 0; i < 5; i++) F[9 + i] += (E[i] - F[9 + i]) * (hurt > 0.3 || str > 0.3 ? 1 - Math.exp(-dt * 24) : dn);
    if (hurt + str + cow > 0.02 && !sp) { F[SH.teeth] = Math.max(F[SH.teeth], hurt * 0.8, str * 0.7); F[SH.wide] = Math.max(F[SH.wide], hurt * 0.5, str * 0.45); F[SH.open] = Math.max(F[SH.open], hurt * 0.12, cow * 0.16); }
    if (near) { const w = u.uFaceW.value; w.set(F); u.uFaceOn.value = 1; u.uMouth.value = sat(F[0] * 3.2 + F[1] * 2.2 + F[4] * 1.1 + F[7] * 1.3 + F[2] * 0.25 - F[5] * 0.6); B.jaw.quaternion.identity(); } else { u.uFaceOn.value = 0; B.jaw.quaternion.copy(rx(F[0] * 0.34 + F[1] * 0.1 + F[4] * 0.06)); }
    // the head goes with the voice: a dip on stressed words, slow tilts between them
    this.nodV += (-95 * this.nod - 13 * this.nodV) * Math.min(dt, 0.033); this.nod += this.nodV * Math.min(dt, 0.033); this.tilt = damp(this.tilt || 0, sp ? this.tiltT : 0, 3.2, dt); this.turnS = damp(this.turnS || 0, sp ? this.turnT || 0 : 0, 3, dt); if (Math.abs(this.nod) + Math.abs(this.tilt) + Math.abs(this.turnS) > 0.0005) B.head.quaternion.multiply(rx(this.nod)).multiply(rz(this.tilt * 0.6)).multiply(ry(this.turnS)); this.jaw = F[0]; void on; void blink;
  }

  // ---- legs --------------------------------------------------------------------------------------------
  /** Use the shoes of a standing clip under a performance that has none of its own. */
  stand(a, c) { const D = c.data; for (let i = FEET; i < 104; i++) a[i] = D[i]; }
  /** Begin a walk with the foot that is further behind, or the outside foot when turning. */
  setOff(st) { this.gs = Math.min(1.2, (st.speed || 0) / this.legM); const L = this.legs, h = this.root.rotation.y + (st.dir || 0), sn = Math.sin(h), cs = Math.cos(h), z = (f) => f.ox * sn + f.oz * cs, d = z(L[0]) - z(L[1]), left = Math.abs(d) > 0.05 ? d < 0 : Math.abs(this.turnR) > 0.6 ? this.turnR < 0 : Math.random() < 0.5; this.phase = left ? 0.63 : 0.13; }
  /** Landing from a jump or a drop: the knees take it. v is the speed of the fall. */
  land(v) { this.squashV = Math.min(3.4, this.squashV + v * 0.42); }
  /** Read this moment's shoes from the pose: where they should be, how high, how they are tilted and whether they carry weight. */
  shoes(st, a) {
    const q = this.q, k = this.amp, go = this.go; let d = (st.dir || 0) * go; if (Math.abs(st.dir || 0) > 1.9) d = wrapAngle(st.dir + Math.PI) * go; const sn = Math.sin(d), cs = Math.cos(d), am = lerp(1, k, go), flat = lerp(1, Math.min(1, k * 1.15), go) * lerp(1, cs, 0.5);
    SIDES.forEach((s, i) => { const f = this.legs[i], o = FEET + i * 4, z = a[o + 1] * am * this.leg; f.T.set(this.P.J['thigh' + s].x + a[o] * this.leg + z * sn, a[o + 2] * this.leg * lerp(1, Math.min(1.1, 0.35 + 0.65 * k), go), z * cs); f.c = a[o + 3]; f.w.copy(q.hips).multiply(q['thigh' + s]).multiply(q['shin' + s]).multiply(q['foot' + s]); f.toe.copy(q['toe' + s]); if (flat < 0.995) { v1.set(0, 0, 1).applyQuaternion(f.w); q1.setFromAxisAngle(Y, Math.atan2(v1.x, v1.z)); f.w.slerp(q1, 1 - flat); f.toe.slerp(q1.identity(), 1 - flat); } if (Math.abs(d) > 0.01) f.w.premultiply(q1.setFromAxisAngle(Y, clamp(d, -0.65, 0.65))); if (this.fists.legs > 0.001) this.fists.shoe(i, f, this, q2); else f.piv = f.hl = 0; });
  }
  /** The stance is about to change: keep both shoes exactly where they are now. */
  shift() { for (const f of this.legs) f.jump = true; }
  /** Put each shoe on the ground under it, hold it there while it carries weight, and solve the legs to match. */
  walkOn(dt, sp, go, e) {
    const B = this.b, H = B.hips.quaternion, hip = B.hips.position, r = this.root.position, h = this.root.rotation.y, sn = Math.sin(h), cs = Math.cos(h), z = this.size, near = this.lod < 2, L = this.legs, gr = near && Person.ground, J = this.P.J, fw = this.fists.legs; let busy = L[0].step > 0 || L[1].step > 0;
    // the body rides over kerbs and slopes instead of copying every bump
    const t0 = this.trail0; if (!t0 || Math.abs(t0.x - r.x) + Math.abs(t0.z - r.z) > 1.5 || Math.abs(t0.y - r.y) > 0.9) { this.trail0 = { x: r.x, y: r.y, z: r.z, s: r.y }; for (const f of L) f.new = true; } else { t0.s = follow(t0.s, t0.y, r.y, 13, dt); t0.x = r.x; t0.y = r.y; t0.z = r.z; this.lift = clamp(t0.s - r.y, -0.22, 0.22); }
    this.still = go < 0.03 ? this.still + dt : 0;
    for (let i = 0; i < 2; i++) {
      const f = L[i], T = f.T, tx = r.x + (T.x * cs + T.z * sn) * z, tz = r.z + (T.z * cs - T.x * sn) * z;
      // the part of the sole that is pressing down: heel first, then the ball
      v1.set(0, 0, 1).applyQuaternion(f.w); const ta = h + Math.atan2(v1.x, v1.z), u = smooth(-0.035, 0.035, -v1.y); v2.set(0, -this.heel, -0.045).applyQuaternion(f.w); const hx = tx + (v2.x * cs + v2.z * sn) * z, hz = tz + (v2.z * cs - v2.x * sn) * z; v3.copy(J['toe' + SIDES[i]]).sub(J['foot' + SIDES[i]]); v3.y -= this.ball; v3.applyQuaternion(f.w); const bx = tx + (v3.x * cs + v3.z * sn) * z, bz = tz + (v3.z * cs - v3.x * sn) * z;
      if (f.new || !near) { f.ox = f.oz = f.oa = f.step = f.up = 0; f.new = f.jump = false; f.y = gr ? clamp(gr(tx, tz) - r.y, -0.3, 0.3) : 0; }
      else if (f.jump) { f.jump = false; f.ox += f.tx - tx; f.oz += f.tz - tz; f.oa = wrapAngle(f.oa + f.ta - ta); }
      else {
        const c = f.step > 0 ? 0 : f.c; f.ox -= ((hx - f.hx) * (1 - u) + (bx - f.bx) * u) * c; f.oz -= ((hz - f.hz) * (1 - u) + (bz - f.bz) * u) * c; f.oa = wrapAngle(f.oa - wrapAngle(ta - f.ta) * c);
        if (f.step > 0) { f.step = Math.min(1, f.step + dt / f.dur); const k = f.step, s = 1 - k * k * (3 - 2 * k); f.ox = f.sx * s; f.oz = f.sz * s; f.oa = f.sa * s; f.up = Math.sin(Math.PI * k) * Math.min(0.075, 0.03 + Math.hypot(f.sx, f.sz) * 0.14) * (1 - 0.45 * fw); if (k >= 1 || go > 0.35) { f.step = 0; this.footfall = 0.5; } }
        else { f.up = damp(f.up, 0, 16, dt); const k = Math.exp(-dt * (1 - f.c) * (7 + sp * 1.6)); f.ox *= k; f.oz *= k; f.oa *= k; const l = Math.hypot(f.ox, f.oz), m = lerp(0.4, 0.13 + sp * 0.012, go); if (l > m) { f.ox *= m / l; f.oz *= m / l; } f.oa = clamp(f.oa, -0.85, 0.85);
          // standing with a foot out of place: take a small step
          const off = l / (0.1 - 0.035 * fw) + Math.abs(f.oa) / 0.4; if (go < 0.12 && !busy && off > (this.still > 0.3 ? 0.55 : 1) && off >= this.want(L[1 - i])) { busy = true; f.step = 0.001; f.sx = f.ox; f.sz = f.oz; f.sa = f.oa; f.dur = lerp(clamp(0.24 + l * 0.35, 0.24, 0.38), clamp(0.13 + l * 0.22, 0.13, 0.2), fw); } }
      }
      if (f.c > 0.5 && f.pc <= 0.5 && go > 0.25) this.footfall = 1; f.pc = f.c; f.tx = tx; f.tz = tz; f.ta = ta; f.hx = hx; f.hz = hz; f.bx = bx; f.bz = bz;
      if (gr) f.y = damp(f.y, clamp(gr(tx + f.ox, tz + f.oz) - r.y, -0.32, 0.32), 22, dt); else f.y = 0;
    }
    // hips: settle over the feet, ride out bumps, take landings and crouches
    const mx = (L[0].ox + L[1].ox) * 0.25, mz = (L[0].oz + L[1].oz) * 0.25; this.sway[0] = damp(this.sway[0], clamp((mx * cs - mz * sn) / z, -0.07, 0.07), 10, dt); this.sway[1] = damp(this.sway[1], clamp((mz * cs + mx * sn) / z, -0.09, 0.09), 10, dt);
    { let n = Math.max(1, Math.ceil(dt / 0.012)), g = dt / n; while (n--) { this.squashV += (-210 * this.squash - 23 * this.squashV) * g; this.squash += this.squashV * g; } this.squash = clamp(this.squash, -0.03, 0.36); }
    hip.x += this.sway[0] - Math.sin(this.lean) * 0.45; hip.z += this.sway[1] + Math.sin(this.push) * 0.3; hip.y += this.lift / z - this.sag - this.squash - this.crouch * lerp(0.2, 0.16, go) * this.leg - (1 - Math.cos(this.lean * 1.4)) * 0.4;
    if (e < 1) hip.lerpVectors(this.fromHip, v1.copy(hip), e);
    // legs
    const R = (this.l1 + this.l2) * 0.9997, S = R * 0.9955; let need = 0;
    for (let i = 0; i < 2; i++) {
      const s = SIDES[i], f = L[i], th = B['thigh' + s], sh = B['shin' + s], ft = B['foot' + s], tb = B['toe' + s]; qa.copy(H).multiply(th.quaternion); qb.copy(qa).multiply(sh.quaternion); qc.copy(qb).multiply(ft.quaternion);
      qw.setFromAxisAngle(Y, f.oa).multiply(f.w); const top = p1.copy(th.position).applyQuaternion(H).add(hip); ank.set(f.T.x + (f.ox * cs - f.oz * sn) / z, 0, f.T.z + (f.oz * cs + f.ox * sn) / z);
      // turning on the ball of the foot: the ball stays where it is, the heel comes up and round
      if (f.hl > 0.001 || Math.abs(f.piv) > 0.001) { v2.copy(J['toe' + s]).sub(J['foot' + s]); v1.copy(v2).applyQuaternion(qw); ank.x += v1.x; ank.z += v1.z; qw.premultiply(q1.setFromAxisAngle(Y, f.piv)).multiply(q1.setFromAxisAngle(X, f.hl)); f.toe.multiply(q1.setFromAxisAngle(X, -f.hl)); v1.copy(v2).applyQuaternion(qw); ank.x -= v1.x; ank.z -= v1.z; }
      // height of the ankle over the lowest point of the shoe, eased where the heel hands over to the ball
      qt.copy(qw).multiply(f.toe); v1.set(0, -this.heel, -0.045).applyQuaternion(qw); const a0 = -v1.y; v2.copy(J['toe' + s]).sub(J['foot' + s]).applyQuaternion(qw); v1.set(0, -this.ball, 0.02).applyQuaternion(qt); const a1 = -v1.y - v2.y; v1.set(0, -this.ball, 0.07).applyQuaternion(qt); const a2 = -v1.y - v2.y, m = Math.max(a0, a1, a2), K = 0.006; ank.y = m + K * Math.log((Math.exp((a0 - m) / K) + Math.exp((a1 - m) / K) + Math.exp((a2 - m) / K)) / 1.6) + (f.y + f.up) / z + f.T.y;
      const d = v3.copy(ank).sub(top); let D = d.length(); if (f.c > 0.5 || f.step > 0) { const l = R * 0.9995; need = Math.max(need, top.y + this.sag - ank.y - Math.sqrt(Math.max(0, l * l - d.x * d.x - d.z * d.z))); } d.multiplyScalar(1 / Math.max(D, 1e-4)); if (D > S) D = S + (R - S) * (1 - Math.exp(-(D - S) / (R - S))); D = Math.max(D, 0.25);
      const d1 = v4.set(0, -1, 0).applyQuaternion(qa), d2 = v5.set(0, -1, 0).applyQuaternion(qb), pole = v1.set(0, 0, 0.14).applyQuaternion(qa).add(d1); pole.addScaledVector(d, -pole.dot(d)); if (pole.lengthSq() < 1e-7) pole.set(0, 0, 1).addScaledVector(d, -d.z); pole.normalize();
      if (fw > 0.001) { v2.set(0, 0, 1).applyQuaternion(qw); this.fists.knee(i, Math.atan2(v2.x, v2.z), pf); pf.addScaledVector(d, -pf.dot(d)).normalize(); pole.lerp(pf, fw).normalize(); }
      const c = clamp((this.l1 * this.l1 + D * D - this.l2 * this.l2) / (2 * this.l1 * D), -1, 1), k1 = v2.copy(d).multiplyScalar(this.l1 * c).addScaledVector(pole, this.l1 * Math.sqrt(1 - c * c)), k2 = p2.copy(d).multiplyScalar(D).sub(k1).normalize(); k1.normalize();
      const w = this.ik; q1.setFromUnitVectors(d1, k1).multiply(qa); q2.setFromUnitVectors(d2, k2).multiply(qb); if (fw > 0.001) { q1.slerp(limb(k1, pole, qf), fw); q2.slerp(limb(k2, pole, qf), fw); } if (w < 1) { q1.slerpQuaternions(qa, q3.copy(q1), w); q2.slerpQuaternions(qb, q3.copy(q2), w); qw.slerpQuaternions(qc, q3.copy(qw), w); }
      th.quaternion.copy(H).invert().multiply(q1); sh.quaternion.copy(q1).invert().multiply(q2); ft.quaternion.copy(q2).invert().multiply(qw); if (w < 1) tb.quaternion.slerp(f.toe, w); else tb.quaternion.copy(f.toe);
    }
    // how far the hips must drop for the lower foot to reach: worked out afresh each time, so it settles instead of hunting up and down
    this.sag = Math.max(0, this.sag + clamp((need - this.sag) * (1 - Math.exp(-(need > this.sag ? 15 : 4.5) * dt)), -0.6 * dt, 1.4 * dt));
  }
  want(f) { return f.step > 0 ? 0 : Math.hypot(f.ox, f.oz) / 0.1 + Math.abs(f.oa) / 0.4; }
  /** Height of the lowest shoe in the current pose. */
  lowest() { const B = this.b, H = B.hips.quaternion; let l = 1; for (const s of SIDES) { qa.copy(H).multiply(B['thigh' + s].quaternion); v1.copy(B['thigh' + s].position).applyQuaternion(H).add(B.hips.position).addScaledVector(v2.set(0, -1, 0).applyQuaternion(qa), this.l1); qa.multiply(B['shin' + s].quaternion); v1.addScaledVector(v2.set(0, -1, 0).applyQuaternion(qa), this.l2); qa.multiply(B['foot' + s].quaternion); l = Math.min(l, v1.y + v2.set(0, -this.heel, -0.045).applyQuaternion(qa).y); v1.add(v2.copy(B['toe' + s].position).applyQuaternion(qa)); qa.multiply(B['toe' + s].quaternion); l = Math.min(l, v1.y + v2.set(0, -this.ball, 0.04).applyQuaternion(qa).y); } return l; }
  /** Lower the hips while both ankles stay where the recording put them. */
  squat(d, wide) {
    const B = this.b, hip = B.hips.position, spots = SIDES.map((s) => { q1.copy(B.hips.quaternion).multiply(B['thigh' + s].quaternion); const p = B['thigh' + s].position.clone().applyQuaternion(B.hips.quaternion).add(hip).addScaledVector(v2.set(0, -1, 0).applyQuaternion(q1), this.l1); q1.multiply(B['shin' + s].quaternion); p.addScaledVector(v2.set(0, -1, 0).applyQuaternion(q1), this.l2); q1.multiply(B['foot' + s].quaternion); v2.set(0, 0, 1).applyQuaternion(q1); return [p, -Math.asin(clamp(v2.y, -1, 1))]; });
    if (wide) { spots[0][0].set(0.12, this.heel, 0.16); spots[1][0].set(-0.12, this.heel + 0.05, -0.2); spots[0][1] = 0; spots[1][1] = 0.55; } hip.y -= d; SIDES.forEach((s, i) => this.legTo(s, spots[i][0], spots[i][1]));
  }
  /** Two-bone leg solve: ankle to a point in body space, foot pitched (positive = toes down). */
  legTo(s, p, pitch) {
    const B = this.b, H = B.hips.quaternion, hipP = v2.copy(B['thigh' + s].position).applyQuaternion(H).add(B.hips.position), d = v3.copy(p).sub(hipP), D = clamp(d.length(), 0.2, this.l1 + this.l2 - 0.003); d.normalize(); const pole = v4.set(s === 'L' ? 0.14 : -0.14, 0.12, 1); pole.addScaledVector(d, -pole.dot(d)).normalize(); const c = clamp((this.l1 ** 2 + D * D - this.l2 ** 2) / (2 * this.l1 * D), -1, 1), k = v5.copy(d).multiplyScalar(this.l1 * c).addScaledVector(pole, this.l1 * Math.sqrt(1 - c * c)), up = V().copy(k).normalize().negate(), ax = V().crossVectors(d, pole).negate().normalize(), lo = V().copy(d).multiplyScalar(D).sub(k).normalize().negate();
    ax.negate(); const sgn = V().crossVectors(ax, up).z < 0 ? -1 : 1; ax.multiplyScalar(sgn); q1.setFromRotationMatrix(m1.makeBasis(ax, up, V().crossVectors(ax, up))); q2.setFromRotationMatrix(m1.makeBasis(ax, lo, V().crossVectors(ax, lo))); B['thigh' + s].quaternion.copy(H).invert().multiply(q1); B['shin' + s].quaternion.copy(q1).invert().multiply(q2); q3.setFromAxisAngle(X, pitch); B['foot' + s].quaternion.copy(q2).invert().multiply(q3); B['toe' + s].quaternion.identity().premultiply(q3.setFromAxisAngle(X, -Math.max(0, pitch) * 0.8));
  }

  /** Put hands where they belong: on a weapon, a wheel, a phone, or in the air. */
  arms(st, mv, aiming, T, dt) {
    const q = this.q, J = this.P.J, R = -1; const Wh = q.hips, Wc = Q().copy(Wh).multiply(q.spine).multiply(q.chest); let turn = 0;
    if (aiming) { const long = st.gun === 'long', pit = st.pitch || 0; turn = long ? -0.5 : -0.16; // square the chest to the target whatever the hips are doing
      const f = V(0, 0, 1).applyQuaternion(Wc), yaw = Math.atan2(f.x, f.z), pt = Math.asin(clamp(-f.y, -1, 1)); q1.setFromAxisAngle(Y, (turn - yaw) * 0.92); Wc.premultiply(q1); q2.setFromAxisAngle(X, clamp(-pit * 0.4 - (pt - 0.05 - this.crouch * 0.12) * 0.85, -0.5, 0.5)); Wc.premultiply(q2); q3.copy(Wh).multiply(q.spine).invert(); q.chest.copy(q3).multiply(Wc); q1.setFromAxisAngle(Y, 0); q3.copy(Wc).invert(); q1.setFromEuler(new THREE.Euler(-pit * 0.75 + (long ? 0.13 : 0.06), long ? -0.04 : 0, long ? 0.13 : 0.03)); /* cheek down to the sights */ q.neck.copy(q3).multiply(q1).slerp(Q(), 0.45); q.head.copy(q.neck).invert().multiply(q3).multiply(q1); q.clavL.identity(); q.clavR.identity(); }
    // everything below is measured from the point between the shoulders
    const base = V().copy(J.chest).sub(J.spine).applyQuaternion(Q().copy(Wh).multiply(q.spine)), sh = {}, mid = V(); for (const s of SIDES) { const Wcl = Q().copy(Wc).multiply(q['clav' + s]); sh[s] = V().copy(J['clav' + s]).sub(J.chest).applyQuaternion(Wc).add(V().copy(J['arm' + s]).sub(J['clav' + s]).applyQuaternion(Wcl)).add(base); sh['q' + s] = Wcl; mid.addScaledVector(sh[s], 0.5); }
    const to = (s, p, dir, palm, pole) => this.armTo(s, sh[s], sh['q' + s], p, dir, palm, pole); this.fist = 0;
    if (aiming || st.gun) {
      const long = st.gun === 'long', pit = st.pitch || 0, rc = this.recoil, rl = st.reload || 0, sway = V(Math.sin(T * 1.1) * 0.004, Math.sin(T * 1.7) * 0.004, 0); let aim, r;
      if (aiming && !rl) { aim = V(0, Math.sin(pit + rc * (long ? 0.06 : 0.16)), Math.cos(pit + rc * (long ? 0.06 : 0.16))); r = long ? V(-0.085, 0.046, 0.215 - rc * 0.05) : V(-0.04, 0.175, 0.43 - rc * 0.06); const y = r.y, z = r.z; r.y = y * Math.cos(pit) + z * Math.sin(pit); r.z = z * Math.cos(pit) - y * Math.sin(pit); r.add(mid).add(sway); }
      else if (long || rl) { aim = rl ? V(0.35, 0.35, 0.85).normalize() : V(0.7, -0.3, 0.64).normalize(); r = V(long ? -0.17 : -0.09, rl ? -0.2 : -0.27, long ? 0.17 : 0.3).add(mid).add(sway); }
      else { this.fist = 0; return this.trail(q); }
      const up = V(0, 1, 0).addScaledVector(aim, -aim.y).normalize(), right = V().crossVectors(aim, up); to('R', V().copy(r).addScaledVector(aim, -0.082).addScaledVector(up, long ? -0.012 : -0.012).addScaledVector(right, 0.03), aim, V().copy(right).negate(), long ? V(-0.5, -1, -0.12) : V(-0.34, -1, -0.05));
      if (rl) { const u = Math.sin(sat(rl * 1.15) * Math.PI * 2 - 0.6) * 0.5 + 0.5, hold = V().copy(r).addScaledVector(up, -0.12).addScaledVector(aim, 0.06), belt = V(0.17, -0.44, 0.1).add(mid); hold.lerp(belt, u); to('L', hold, V(-0.6, 0.35, 0.6), V(-0.3, 0.7, -0.6), V(0.8, -1, -0.2)); }
      else if (long) { const g = V().copy(r).addScaledVector(aim, aiming ? 0.3 : 0.25).addScaledVector(up, -0.045).addScaledVector(right, -0.02), d = V().copy(aim).multiplyScalar(0.55).addScaledVector(right, 0.75).addScaledVector(up, 0.25).normalize(); g.addScaledVector(d, -0.085); to('L', g, d, V().copy(up).addScaledVector(right, 0.2), V(0.28, -1, -0.05)); }
      else { const d = V().copy(aim).multiplyScalar(0.8).addScaledVector(right, 0.55).addScaledVector(up, 0.12).normalize(), g = V().copy(r).addScaledVector(right, -0.018).addScaledVector(up, -0.04).addScaledVector(d, -0.085); to('L', g, d, V().copy(right).addScaledVector(up, 0.25), V(0.4, -1, -0.05)); }
    } else if (mv === 'drive') {
      const a = (st.steer || 0) * 0.9, c = V(0, -0.3, 0.39).add(mid), n = V(0, 0.42, -0.9), ux = V(1, 0, 0), uy = V().crossVectors(n, ux).normalize().negate(); if (uy.y < 0) uy.negate(); for (const s of SIDES) { if (s === 'R' && st.aimYaw != null) { const y = st.aimYaw, d = V(Math.sin(y), 0.03, Math.cos(y)); to('R', V().copy(sh.R).addScaledVector(d, 0.5), d, V(Math.cos(y), 0, -Math.sin(y)), V(-0.3, -1, -0.2)); this.fist = 1; continue; } const h = (s === 'L' ? 0.32 : Math.PI - 0.32) - a, p = V().copy(c).addScaledVector(ux, Math.cos(h) * 0.175).addScaledVector(uy, Math.sin(h) * 0.175), t = V().copy(uy).multiplyScalar(Math.cos(h)).addScaledVector(ux, -Math.sin(h)).multiplyScalar(s === 'L' ? 1 : -1), d = V(0, 0.25, 0.8).addScaledVector(t, 0.45).normalize(); to(s, p.addScaledVector(d, -0.07), d, V().copy(n).negate(), V(s === 'L' ? 0.55 : -0.55, -1, -0.05)); } this.fist = 1;
    } else if (mv === 'ride') {
      // both hands on the bars, which swing with the steering
      const o = V().copy(J.spine).sub(J.hips).applyQuaternion(Wh); o.y += 0.52 / this.size; const [bx, by, bz] = st.ride.bar, a = st.steer || 0, sz = this.size; for (const s of SIDES) { const e = s === 'L' ? 1 : -1; if (s === 'R' && st.aimYaw != null) { const y = st.aimYaw, d = V(Math.sin(y), 0.03, Math.cos(y)); to('R', V().copy(sh.R).addScaledVector(d, 0.5), d, V(Math.cos(y), 0, -Math.sin(y)), V(-0.3, -1, -0.2)); continue; } const g = V(e * bx * Math.cos(a), by - st.ride.y, bz - st.ride.z - e * bx * Math.sin(a)).divideScalar(sz).sub(o), d = V(-e * 0.16, -0.5, 0.86).applyAxisAngle(Y, a).normalize(), u = V(0, -0.86, -0.5).applyAxisAngle(Y, a); to(s, g.addScaledVector(d, -0.082).addScaledVector(u, -0.028), d, u, V(e * (st.ride.lean > 0.5 ? 0.9 : 0.75), -0.7, -0.3)); } this.fist = 0.92;
    } else if (mv === 'sit') for (const s of SIDES) { const e = s === 'L' ? 1 : -1, z = st.sit ?? 1, was = z < 1 ? ARMB.map((n) => q[n + s].clone()) : null; to(s, V(e * 0.12, -0.43, 0.27).add(mid), V(-e * 0.15, -0.25, 1), V(0, -1, -0.2), V(e, -0.6, -0.5)); if (was) ARMB.forEach((n, i) => q[n + s].slerpQuaternions(was[i], q[n + s].clone(), z)); }
    else if (this.reach) { // a hand to the bell, or knuckles on the door
      const o = this.reach, k = Math.sin(sat(o.t / 0.3) * 1.5708) * (1 - smooth(o.k === 'ring' ? 0.75 : 1.0, o.k === 'ring' ? 1.05 : 1.3, o.t)), rap = o.k === 'ring' ? 0 : Math.max(0, Math.sin((o.t - 0.28) * 21)) * smooth(0.26, 0.32, o.t) * (1 - smooth(0.98, 1.02, o.t)); to('R', V(lerp(-0.1, -0.05, k), lerp(-0.42, -0.02, k), lerp(0.1, 0.4 + rap * 0.07, k)).add(mid), V(0.05, lerp(-0.8, o.k === 'ring' ? 0.1 : 0.75, k), 1), o.k === 'ring' ? V(0, -1, 0.1) : V(0.1, 0.3, -1), V(-0.6, -1, -0.2)); if (o.k !== 'ring') this.fist = k; }
    else if ((mv === 'walk' || mv === 'idle') && (this.palmK > 0.01 || this.grabK > 0.01)) { // 'stop there', and then a hand on the arm
      const blend = (s, k, f) => { const was = ARMB.map((n) => q[n + s].clone()); f(); ARMB.forEach((n, i) => q[n + s].slerpQuaternions(was[i], q[n + s].clone(), k)); }, P = this.palmK * (1 - this.grabK), G = this.grabK;
      if (P > 0.01) blend('R', P, () => to('R', V(-0.1, 0.0 + Math.sin(T * 2.1) * 0.008, 0.47).add(mid), V(0.1, 1, 0.16), V(0.12, -0.1, 1), V(-0.7, -1, -0.1)));
      if (G > 0.01) { blend('R', G, () => to('R', V(-0.09, -0.13, 0.43).add(mid), V(0.22, 0.12, 1), V(0.8, -0.6, 0), V(-0.75, -1, -0.1))); blend('L', G, () => to('L', V(0.13, -0.24, 0.37).add(mid), V(-0.25, 0.1, 1), V(-0.8, -0.6, 0), V(0.75, -1, -0.1))); this.fist = 0.35 * G; }
    }
    else if (mv === 'hands') for (const s of SIDES) { const e = s === 'L' ? 1 : -1; to(s, V(e * (0.17 + Math.sin(T * 1.3) * 0.006), 0.29, 0.1).add(sh[s]), V(e * 0.12, 1, 0.05), V(-e * 0.15, 0, 1), V(e * 1, -0.5, -0.1)); }
    else if (mv === 'cower') { const top = V().copy(J.top).sub(J.chest).multiplyScalar(0.92).applyQuaternion(Q().copy(Wc).multiply(q.neck).slerp(Wc, 0.3)).add(base); for (const s of SIDES) { const e = s === 'L' ? 1 : -1; to(s, V(e * 0.115, 0.02, 0.09).add(top), V(-e * 0.65, 0.35, -0.6), V(-e * 0.5, -0.8, 0), V(e * 0.7, -0.6, 0.8)); } }
    else if (mv === 'kneel') for (const s of SIDES) { const e = s === 'L' ? 1 : -1, w = st.cpr ? 0 : Math.sin(T * 1.7 + e) * 0.04, z = st.cpr ? 0.27 : 0.31; to(s, V(e * (st.cpr ? 0.025 : 0.11) + w * 0.6, -0.4 - (st.cpr ? Math.max(0, Math.sin(T * 11.5)) * 0.05 : Math.max(0, w)), z + w * 0.5).add(mid), V(-e * 0.12, -0.75, 0.55), V(-e * 0.5, -0.5, -0.6), V(e * 0.8, -0.3, -0.5)); }
    else if ((mv === 'walk' || mv === 'idle' || mv === 'talk') && this.toolK > 0.01) { const K = this.toolK, L = (this.toolW = st.tool || this.toolW); for (const s of SIDES) { const e = s === 'L' ? 1 : -1, was = ARMB.map((n) => q[n + s].clone()); if (L === 'bed') to(s, V(e * 0.25, -0.46, 0.17).add(mid), V(-e * 0.05, -0.75, 0.6), V(-e * 1, 0, 0.1), V(e * 0.5, -0.2, -1)); else if (s === 'R') to(s, V(-0.13, -0.34, 0.19).add(mid), V(0.55, 0.05, 0.85), V(0.4, 0.8, -0.3), V(-0.8, -0.7, -0.5)); else to(s, V(0.09, -0.2, 0.43).add(mid), V(-0.5, 0.15, 0.85), V(-0.2, 0.9, 0.2), V(0.8, -0.9, -0.1)); ARMB.forEach((n, i) => q[n + s].slerpQuaternions(was[i], q[n + s].clone(), K)); } this.fist = 0.86 * K; }
    if (this.hold?.on && !aiming && !st.gun) this.hold.arms({ q, base, mid, sh, Wc, to, T, sit: mv === 'sit' });
  }
  /** A pistol carried by the side: keep the recorded swing but quieter. */
  trail(q) { q.armR.slerp(q1.setFromAxisAngle(Z, 0.46), 0.45); q.foreR.slerp(q1.setFromAxisAngle(X, -0.32), 0.5); }
  /** Two-bone arm solve. p: wrist, dir: along the fingers, palm: out of the palm, pole: which way the elbow points. */
  armTo(s, S, Wcl, p, dir, palm, pole) {
    const q = this.q, d = V().copy(p).sub(S), D = clamp(d.length(), 0.1, this.a1 + this.a2 - 0.004); d.normalize(); const pl = V().copy(pole).addScaledVector(d, -pole.dot(d)).normalize(), c = clamp((this.a1 ** 2 + D * D - this.a2 ** 2) / (2 * this.a1 * D), -1, 1), E = V().copy(d).multiplyScalar(this.a1 * c).addScaledVector(pl, this.a1 * Math.sqrt(1 - c * c)), F = V().copy(d).multiplyScalar(D).sub(E).normalize(); E.normalize();
    const wa = Q().setFromUnitVectors(V().copy(ARM[s]).applyQuaternion(Wcl), E).multiply(Wcl), wf = Q().setFromUnitVectors(V().copy(FORE[s]).applyQuaternion(wa), F).multiply(wa), wh = frame(dir, palm, Q()).multiply(HANDQ[s]); q['arm' + s].copy(Wcl).invert().multiply(wa); q['fore' + s].copy(wa).invert().multiply(wf);
    // half of the wrist's roll is carried by the forearm
    const r = Q().copy(wf).invert().multiply(wh); if (r.w < 0) r.set(-r.x, -r.y, -r.z, -r.w); const ax = FORE[s], pr = r.x * ax.x + r.y * ax.y + r.z * ax.z, an = clamp(2 * Math.atan2(pr, r.w), -2.6, 2.6) * 0.55, tw = Q().setFromAxisAngle(ax, an); q['twist' + s].copy(tw); q['hand' + s].copy(tw).invert().multiply(r);
  }
}
const lids = new Map();
/** Full-face helmet: shell, chin bar and dark visor. */
function helmet(col) {
  let k = lids.get(col); if (!k) { const shell = new THREE.SphereGeometry(0.148, 28, 20), p = shell.attributes.position; for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const f = sat(z / 0.13); if (y < -0.03) { const t = Math.min(1, (-0.03 - y) / 0.08); x *= 1 + t * 0.3; z *= 1 + t * (0.12 + 0.34 * f); y = -0.03 - t * lerp(0.098, 0.142, f); if (t > 0.98) { x *= 0.62; z *= 0.7; } } x *= 0.92; z *= 1.05; p.setXYZ(i, x, y, z); } shell.computeVertexNormals(); const vis = new THREE.SphereGeometry(0.1505, 20, 8, Math.PI * 0.5 - 1.12, 2.24, 1.22, 0.66); vis.scale(0.94, 1.02, 1.085); k = [shell, propMaterial({ color: col, vertexColors: false, roughness: 0.18, metalness: 0.05, envMapIntensity: 1.2 }, 'lid'), vis, propMaterial({ color: 0x06080a, vertexColors: false, roughness: 0.05, metalness: 0.3, envMapIntensity: 1.6 }, 'lid')]; lids.set(col, k); }
  const g = new THREE.Group(), a = new THREE.Mesh(k[0], k[1]), v = new THREE.Mesh(k[2], k[3]); a.castShadow = true; g.add(a, v); return g;
}
const pf = V(), qf = Q(), ly = V(), lz = V(), lx = V();
/** A leg bone lying along k with its front turned to the pole: this is what keeps the kneecap facing forwards. */
const limb = (k, pole, out) => { ly.copy(k).negate(); lz.copy(pole).addScaledVector(ly, -pole.dot(ly)).normalize(); lx.crossVectors(ly, lz); return out.setFromRotationMatrix(m1.makeBasis(lx, ly, lz)); };
/** Height of the ground at a point, set by the game once the city exists. */
Person.ground = null;
export { BONES, CARRY };

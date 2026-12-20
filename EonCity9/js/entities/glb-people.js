// entities/glb-people.js — civilians built from humanoid base models (data/people-models: Mixamo-rigged .glb files).
// One base model becomes a whole crowd:
//  • body: the bind pose is reshaped per variant (man / woman; slim, average, heavy, athletic) by scaling and moving
//    the bones and carrying the skinned vertices with them; every person also gets their own height and face shape
//    (jaw, cheeks, nose, chin, head length — done in the vertex shader)
//  • look: a recolouring shader keeps the texture's shading and detail but swaps skin tone, hair and beard colour
//    (or shaves it), clothes colours and fabric patterns, short sleeves, shorts and bare legs, lipstick
//  • extras from entities/people: hair styles the model's own hair can't do, hats, glasses, earrings, ties, scarves,
//    bags, backpacks, skirts, dresses and coat hems, hand props
//  • animation: the procedural Human rig stays the "pose brain" (walk cycles, stances, gestures, reactions, crowd
//    scenes all keep working) and its pose is retargeted onto the model's skeleton every frame.
import * as THREE from 'three';
import { hooks, defineHooks } from '../core/hooks.js';
import { clamp, pick, rand, smooth } from '../core/utils.js';
import { HQ, camera } from '../core/renderer.js';
import { game } from '../core/state.js';
import { loadGLTF } from '../core/gltf.js';
import { PEOPLE_MODELS } from '../data/people-models.js';
import { peds } from '../gameplay/peds.js';
import { SKINS2, buildGlbExtras, peopleMat } from './people.js';

const GP = { bases: [], ready: false, failed: 0, dbg: { value: 0 } };   // dbg.value = 1: show the colour classes
const V3 = THREE.Vector3, Q = THREE.Quaternion, M4 = THREE.Matrix4;
const BN = n => n.replace(/^mixamorig\d*[:_]?/, '');
// vertex classes: 0 head 1 neck 2 top (spine, shoulders) 3 upper arm 4 forearm 5 hand 6 hips 7 thigh 8 shin 9 foot
function boneClass(names, parent, i) {
  for (let j = i; j >= 0; j = parent[j]) {
    const n = names[j];
    if (/Head$/i.test(n)) return 0; if (/Neck/i.test(n)) return j === i ? 1 : 0;
    if (/Hand/i.test(n)) return 5; if (/ForeArm/i.test(n)) return 4; if (/Arm$/i.test(n)) return 3; if (/Shoulder/i.test(n) || /Spine/i.test(n)) return 2;
    if (/Foot|Toe/i.test(n)) return 9; if (/UpLeg/i.test(n)) return 7; if (/Leg$/i.test(n)) return 8; if (/Hips/i.test(n)) return 6;
  }
  return 2;
}
// ---------------------------------------------------------------- loading a base model
function loadGlbPeople() {
  for (const meta of PEOPLE_MODELS) {
    loadGLTF(meta.url).then(g => { try { const b = prepareBase(g, meta); if (b) { GP.bases.push(b); GP.ready = true; } } catch (e) { GP.failed++; console.warn('Eon City: could not use ' + meta.url + ' for civilians', e); } },
      () => { GP.failed++; console.warn('Eon City: ' + meta.url + ' not found; civilians use the built-in models.'); });
  }
}
function prepareBase(gltf, meta) {
  let mesh = null; gltf.scene.traverse(o => { if (o.isSkinnedMesh && !mesh) mesh = o; });
  if (!mesh) { console.warn('Eon City: ' + meta.url + ' has no skinned mesh'); return null; }
  const sk = mesh.skeleton, names = sk.bones.map(b => BN(b.name)), idx = {}; names.forEach((n, i) => { idx[n] = i; });
  for (const r of ['Hips', 'Spine', 'Neck', 'Head', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot']) if (idx[r] === undefined) { console.warn('Eon City: ' + meta.url + ' is missing bone ' + r); return null; }
  const parent = sk.bones.map(b => sk.bones.indexOf(b.parent));
  const bindW = sk.boneInverses.map(m => m.clone().invert());
  const g0 = mesh.geometry, n = g0.attributes.position.count, bm = mesh.bindMatrix;
  // bind-space positions / normals
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), v = new V3(), nm = new THREE.Matrix3().getNormalMatrix(bm);
  for (let k = 0; k < n; k++) { v.fromBufferAttribute(g0.attributes.position, k).applyMatrix4(bm); pos.set([v.x, v.y, v.z], k * 3); v.fromBufferAttribute(g0.attributes.normal, k).applyMatrix3(nm).normalize(); nor.set([v.x, v.y, v.z], k * 3); }
  const SI = g0.attributes.skinIndex, SW = g0.attributes.skinWeight;
  // per-vertex class weights
  const bcls = names.map((_, i) => boneClass(names, parent, i)), cA = new Float32Array(n * 4), cB = new Float32Array(n * 4), cC = new Float32Array(n * 4);
  const C = [cA, cA, cA, cA, cB, cB, cB, cB, cC, cC], CO = [0, 1, 2, 3, 0, 1, 2, 3, 0, 1];
  for (let k = 0; k < n; k++) for (let j = 0; j < 4; j++) { const w = SW.getComponent(k, j); if (w <= 0) continue; const c = bcls[SI.getComponent(k, j)]; C[c][k * 4 + CO[c]] += w; }
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const base = { meta, names, idx, parent, bindW, n, pos, nor, SI, SW, bcls, cA, cB, cC, g0, mat, variants: new Map() };
  base.pal = learnPalette(base);
  if (meta.gear) hideGear(base);   // only for models wearing kit on the hips (e.g. the player's model)
  base.h0 = 0; for (let k = 0; k < n; k++) base.h0 = Math.max(base.h0, pos[k * 3 + 1]);
  return base;
}
// ---------------------------------------------------------------- learning a base model's colours
// The texture is sampled at every vertex. Skin is learned from the hands; then, per body part (head, top, trousers,
// shoes), the other colours are grouped into up to 3 clusters (largest first): e.g. hoodie / T-shirt / drawstrings,
// jeans / belt, sneaker / sole, hair / eyes. The shader re-maps each cluster separately (recolour, tint or keep).
const pfeat = (r, g, b, L) => { const s = r + g + b + 1e-4; return [r / s * 30, g / s * 30, Math.log2(L + 0.002) * 1.2]; };
const fd2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
function kmeans(S, k) {
  if (S.length < 6) return [];
  k = Math.min(k, S.length);
  const C = [S[(S.length / 2) | 0].f.slice()];
  while (C.length < k) { let best = null, bd = -1; for (const s of S) { let d = 1e9; for (const c of C) d = Math.min(d, fd2(s.f, c)); if (d > bd) { bd = d; best = s; } } if (bd < 0.4) break; C.push(best.f.slice()); }
  let G = [];
  for (let it = 0; it < 14; it++) {
    G = C.map(() => ({ f: [0, 0, 0], rgb: [0, 0, 0], L: 0, n: 0 }));
    for (const s of S) { let bi = 0, bd = 1e9; C.forEach((c, i) => { const d = fd2(s.f, c); if (d < bd) { bd = d; bi = i; } }); const g = G[bi]; g.n++; for (let j = 0; j < 3; j++) { g.f[j] += s.f[j]; g.rgb[j] += s.rgb[j]; } g.L += s.L; }
    G.forEach((g, i) => { if (g.n) C[i] = g.f.map(v => v / g.n); });
  }
  return G.filter(g => g.n >= Math.max(3, S.length * 0.03)).map(g => ({ f: g.f.map(v => v / g.n), rgb: g.rgb.map(v => v / g.n), L: g.L / g.n, n: g.n })).sort((a, b) => b.n - a.n);
}
function learnPalette(base) {
  const img = base.mat.map && base.mat.map.image, uv = base.g0.attributes.uv; if (!img || !uv) return null;
  const S = 512, cv = document.createElement('canvas'); cv.width = cv.height = S; const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0, S, S);
  const d = cx.getImageData(0, 0, S, S).data, flip = base.mat.map.flipY, lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const smp = [];
  for (let k = 0; k < base.n; k++) {
    let u = uv.getX(k) % 1, w = uv.getY(k) % 1; if (u < 0) u += 1; if (w < 0) w += 1; if (flip) w = 1 - w;
    const p = (Math.min(S - 1, (w * S) | 0) * S + Math.min(S - 1, (u * S) | 0)) * 4, r = lin(d[p]), g = lin(d[p + 1]), b = lin(d[p + 2]), L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    smp.push({ f: pfeat(r, g, b, L), rgb: [r, g, b], L });
  }
  // skin from the hands (the middle of their brightness range, to skip nails and shadows)
  const hand = []; for (let k = 0; k < base.n; k++) if (base.cB[k * 4 + 1] > 0.8) hand.push(smp[k]);
  hand.sort((a, b) => a.L - b.L); const mid = hand.slice((hand.length * 0.2) | 0, Math.max(1, (hand.length * 0.8) | 0));
  const avg = (L, key) => L.reduce((a, s) => key === 'L' ? a + s.L : a.map((v, j) => v + s[key][j]), key === 'L' ? 0 : [0, 0, 0]);
  const n = Math.max(1, mid.length), skinRGB = avg(mid, 'rgb').map(v => v / n), skinL = avg(mid, 'L') / n, skinF = pfeat(...skinRGB, skinL);
  // body parts by bone weight: head, top (+neck, arms), trousers, shoes
  const A = base.cA, B = base.cB, C = base.cC, part = [k => A[k * 4], k => A[k * 4 + 1] + A[k * 4 + 2] + A[k * 4 + 3] + B[k * 4], k => B[k * 4 + 2] + B[k * 4 + 3] + C[k * 4], k => C[k * 4 + 1]];
  const regions = part.map((wf, ri) => { const L = []; for (let k = 0; k < base.n; k++) if (wf(k) > 0.7 && fd2(smp[k].f, skinF) > 1.4) L.push(smp[k]); return kmeans(L, ri === 1 ? 4 : 3); });
  const pal = { skinRGB, skinL, skinF, regions, faceRGB: skinRGB };
  pal.E = paletteEntries(pal);
  // where a jacket or cardigan hangs over the hips, the bone weights can't say which garment a vertex is on:
  // ask the texture (3×3 texels around the vertex), then smooth over the mesh. gTop: 1 = top, 0 = trousers, −1 = n/a
  {
    const n = base.n, g = new Float32Array(n).fill(-1), TOPK = ['top', 'top2'], dmin = (f, kinds) => E0(f, kinds);
    const E0 = (f, kinds) => { let d = 1e9; for (const e of pal.E) if (kinds.includes(e.kind) || (e.kind === 'keep' && (kinds === TOPK ? e.mask[1] > 0.5 : e.mask[2] > 0.5))) d = Math.min(d, fd2(f, e.f)); return d; };
    for (let k = 0; k < n; k++) {
      if (base.cB[k * 4 + 2] < 0.05 && !(base.cA[k * 4 + 2] > 0.05 && base.cB[k * 4 + 3] > 0.05)) continue;
      let u = uv.getX(k) % 1, w = uv.getY(k) % 1; if (u < 0) u += 1; if (w < 0) w += 1; if (flip) w = 1 - w;
      const x0 = Math.min(S - 1, (u * S) | 0), y0 = Math.min(S - 1, (w * S) | 0); let r = 0, gg = 0, b = 0, c = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const x = clamp(x0 + dx, 0, S - 1), y = clamp(y0 + dy, 0, S - 1), p = (y * S + x) * 4; r += lin(d[p]); gg += lin(d[p + 1]); b += lin(d[p + 2]); c++; }
      r /= c; gg /= c; b /= c; const f = pfeat(r, gg, b, 0.2126 * r + 0.7152 * gg + 0.0722 * b);
      g[k] = 1 / (1 + Math.exp((dmin(f, TOPK) - dmin(f, ['pants'])) * 0.5));
    }
    // smooth (vertices that share a triangle; seams: vertices at the same position)
    const idx = base.g0.index ? base.g0.index.array : null;
    if (idx) for (let it = 0; it < 3; it++) {
      const acc = new Float32Array(n), cnt = new Float32Array(n);
      for (let t = 0; t < idx.length; t += 3) { const a = idx[t], b = idx[t + 1], c = idx[t + 2]; if (g[a] < 0 || g[b] < 0 || g[c] < 0) continue; const m = (g[a] + g[b] + g[c]) / 3; for (const v of [a, b, c]) { acc[v] += m; cnt[v]++; } }
      for (let k = 0; k < n; k++) if (cnt[k]) g[k] = g[k] * 0.4 + acc[k] / cnt[k] * 0.6;
    }
    base.gTop = g;
  }
  { const fs = regions[0].filter(c => !pal.E.some(e => e.kind === 'hair' && e.f === c.f) && chroma2(c.f, skinF) < 9).sort((a, b) => b.n - a.n)[0]; if (fs) pal.faceRGB = fs.rgb; }
  return pal;
}
// the colour classes the shader sorts every texel into. kind: skin | hair | top (main garment) | top2 (layer under
// it, e.g. the T-shirt under a hoodie) | pants | shoe (dark leather or canvas) | keep (belts, prints, soles, eyes …).
// mask: how strongly the class belongs to each body part (head, top, trousers, shoes); L: brightness reference
const chroma2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
function paletteEntries(P) {
  const E = [], add = (c, kind, mask, L) => E.push({ f: c.f, L: L || c.L, kind, mask });
  const near = (c, kinds, d = 1.5) => E.some(e => kinds.includes(e.kind) && fd2(e.f, c.f) < d);
  add({ f: P.skinF, L: P.skinL }, 'skin', [1, 1, 0, 0]);
  const [H, T, B, Sh] = P.regions;
  // hair: the head colour furthest from skin (weighted by how much of the head it covers)
  let hair = null, best = 0; for (const c of H) { const sc = fd2(c.f, P.skinF) * c.n; if (sc > best) { best = sc; hair = c; } }
  for (const c of H) add(c, c === hair ? 'hair' : 'skin', c === hair ? [1, 0.6, 0, 0] : [1, 0.5, 0, 0]);
  const skinLike = c => E.some(e => e.kind === 'skin' && chroma2(e.f, c.f) < 9) && c.f[0] - c.f[1] > 4;
  T.forEach((c, i) => {
    if (i === 0) return add(c, 'top', [0.2, 1, 0.2, 0]);
    if (near(c, ['skin', 'hair'], 1)) return;
    if (skinLike(c)) return add(c, 'skin', [0.5, 1, 0, 0]);
    if (hair && fd2(c.f, hair.f) < 2) return add(c, 'hair', [0.5, 1, 0, 0]);
    if (chroma2(c.f, T[0].f) < 4 && Math.abs(Math.log2(c.L / T[0].L)) < 1.2) return add(c, 'top', [0.2, 1, 0.2, 0], T[0].L);   // same garment, lit or shaded
    add(c, E.some(e => e.kind === 'top2') ? 'keep' : 'top2', [0.2, 1, 0, 0]);
  });
  B.forEach((c, i) => {
    if (i > 0 && near(c, ['top', 'top2', 'skin'])) return;     // e.g. a cardigan's hem over the hips
    const nB = B.reduce((a, b) => a + b.n, 0);
    if (i === 0 || c.n > nB * 0.08) return add(c, 'pants', [0, 0.15, 1, 0.3], B[0].L);   // worn / faded parts of the same trousers
    add(c, 'keep', [0, 0.15, 1, 0.3]);
  });
  for (const c of Sh) add(c, c.L < 0.12 ? 'shoe' : 'keep', [0, 0, 0.05, 1]);
  return E.slice(0, 16);
}
// tuck belts, straps and pouches on the hips and thighs (khaki in the texture) just under the trousers,
// so civilians don't all wear the base model's kit. Vertices sharing a position move together (no tears).
function hideGear(base) {
  // the outer side of the hips and thighs is held to a natural envelope around the thigh bone, which flattens
  // holsters, pouches and straps (anything that sticks out sideways); it depends only on position, so seams stay closed
  const n = base.n, pos = base.pos, I = base.idx, cB = base.cB, P = i => new V3().setFromMatrixPosition(base.bindW[i]);
  for (const side of ['Left', 'Right']) {
    const A = P(I[side + 'UpLeg']), Bp = P(I[side + 'Leg']), len = Bp.distanceTo(A), ax = Bp.clone().sub(A).normalize(), sx = Math.sign(A.x), v = new V3(), perp = new V3();
    const env = t => (t < 0.33 * len ? 0.27 * len : lerpN(0.27 * len, 0.235 * len, Math.min(1, (t - 0.33 * len) / (0.17 * len))));
    for (let k = 0; k < n; k++) {
      if (Math.sign(pos[k * 3]) !== sx || (cB[k * 4 + 2] + cB[k * 4 + 3]) < 0.5) continue;
      v.fromArray(pos, k * 3).sub(A); const t = v.dot(ax); if (t < -0.5 * len || t > 0.55 * len) continue;
      perp.copy(v).addScaledVector(ax, -t); const r = perp.length(), out = perp.x * sx / Math.max(r, 1e-5), e = env(t);
      if (r <= e || out < 0.3) continue;
      const f = Math.min(1, (out - 0.3) / 0.3); perp.multiplyScalar(lerpN(1, e / r, f));
      v.copy(A).addScaledVector(ax, t).add(perp); pos.set([v.x, v.y, v.z], k * 3); base.gearMoved = (base.gearMoved || 0) + 1;
    }
  }
}
const lerpN = (a, b, t) => a + (b - a) * t;
// ---------------------------------------------------------------- body shapes (bind-pose reshaping)
// girth: per class [x, z] (perpendicular to the bone), len: per class (along the bone), uni: uniform scale per class
const SHAPES = {
  m_avg: {},
  m_slim: { girth: { 2: [0.9, 0.9], 3: [0.86, 0.86], 4: [0.9, 0.9], 6: [0.93, 0.92], 7: [0.88, 0.88], 8: [0.92, 0.92], 1: [0.9, 0.9] } },
  m_heavy: { girth: { 2: [1.13, 1.2], 3: [1.12, 1.12], 4: [1.06, 1.06], 6: [1.1, 1.12], 7: [1.13, 1.13], 8: [1.05, 1.05], 1: [1.15, 1.15] }, spine: [1.2, 1.32], belly: 0.07 },
  m_ath: { girth: { 2: [1.07, 1.06], 3: [1.13, 1.13], 4: [1.06, 1.06], 7: [1.05, 1.05], 1: [1.08, 1.08] }, shoulders: 0.014 },
  f_avg: { female: 1 },
  f_slim: { female: 1, girth: { 3: [0.9, 0.9], 7: [0.94, 0.94], 8: [0.94, 0.94] }, chest: 0.85 },
  f_heavy: { female: 1, girth: { 2: [1.12, 1.18], 3: [1.12, 1.12], 6: [1.12, 1.12], 7: [1.12, 1.12], 1: [1.1, 1.1] }, spine: [1.16, 1.25], belly: 0.05, chest: 1.25 },
};
const FEMALE = { 2: [0.9, 0.95], 3: [0.84, 0.84], 4: [0.86, 0.86], 1: [0.84, 0.86], 7: [1.04, 1.04], 8: [0.93, 0.93] };
function variantOf(base, key) {
  let V = base.variants.get(key); if (V) return V;
  const S = SHAPES[key] || {}, nb = base.names.length, names = base.names, fem = !!S.female;
  // per-bone linear maps A_i (scale in the bone's frame) and moved bone positions
  const P = [], R = [], A = [], Pn = [], Ai = [];
  for (let i = 0; i < nb; i++) { const p = new V3(), q = new Q(), s = new V3(); base.bindW[i].decompose(p, q, s); P.push(p); R.push(q); }
  for (let i = 0; i < nb; i++) {
    const c = base.bcls[i], nmI = names[i];
    let gx = 1, gz = 1, L = 1, u = 1;
    const gs = S.girth && S.girth[c]; if (gs) { gx *= gs[0]; gz *= gs[1]; }
    if (fem && FEMALE[c]) { gx *= FEMALE[c][0]; gz *= FEMALE[c][1]; }
    if (fem && /^Spine$/i.test(nmI)) { gx *= 0.88; gz *= 0.95; }
    if (fem && /^Spine1$/i.test(nmI)) { gx *= 0.9; gz *= 0.96; }
    if (fem && /Hips/i.test(nmI)) { gx *= 1.12; gz *= 1.05; }
    if (S.spine && /^Spine1?$/i.test(nmI)) { gx *= S.spine[0] / (gs ? gs[0] : 1); gz *= S.spine[1] / (gs ? gs[1] : 1); }
    if (fem && /Shoulder/i.test(nmI)) L *= 0.86;
    if (fem && (c === 3 || c === 4 || c === 7 || c === 8)) L *= 0.965;
    if (fem && c === 5) u = 0.88; if (fem && /Head$/i.test(nmI)) u = 0.95; if (fem && /Foot$/i.test(nmI)) u = 0.88;
    const m3 = new THREE.Matrix3().setFromMatrix4(new M4().makeRotationFromQuaternion(R[i])), D = new THREE.Matrix3().set(gx * u, 0, 0, 0, L * u, 0, 0, 0, gz * u);
    const Am = m3.clone().multiply(D).multiply(m3.clone().transpose()); A.push(Am);
    const Di = new THREE.Matrix3().set(1 / (gx * u), 0, 0, 0, 1 / (L * u), 0, 0, 0, 1 / (gz * u)); Ai.push(m3.clone().multiply(Di).multiply(m3.clone().transpose()));
  }
  // new bone positions, parents first
  const order = []; const seen = new Set(); const visit = i => { if (seen.has(i)) return; if (base.parent[i] >= 0) visit(base.parent[i]); seen.add(i); order.push(i); }; for (let i = 0; i < nb; i++) visit(i);
  for (let i = 0; i < nb; i++) Pn.push(new V3());
  for (const i of order) {
    const pa = base.parent[i];
    if (pa < 0) Pn[i].copy(P[i]); else Pn[i].copy(P[i]).sub(P[pa]).applyMatrix3(A[pa]).add(Pn[pa]);
    const sh = /Shoulder/i.test(names[i]) ? (fem ? -0.012 : 0) + (S.shoulders || 0) : 0;
    if (sh) Pn[i].x += Math.sign(P[i].x) * sh;
  }
  // carry the vertices: v' = Σ w_i (Pn_i + A_i (v − P_i))
  const n = base.n, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), v = new V3(), t = new V3(), o = new V3(), nn = new V3(), no = new V3();
  for (let k = 0; k < n; k++) {
    v.fromArray(base.pos, k * 3); nn.fromArray(base.nor, k * 3); o.set(0, 0, 0); no.set(0, 0, 0);
    for (let j = 0; j < 4; j++) { const w = base.SW.getComponent(k, j); if (w <= 0) continue; const b = base.SI.getComponent(k, j); t.copy(v).sub(P[b]).applyMatrix3(A[b]).add(Pn[b]); o.addScaledVector(t, w); t.copy(nn).applyMatrix3(Ai[b]); no.addScaledVector(t, w); }
    pos.set([o.x, o.y, o.z], k * 3); no.normalize(); nor.set([no.x, no.y, no.z], k * 3);
  }
  // soft shapes: chest, belly, seat
  const I = base.idx, sp2 = Pn[I.Spine2 !== undefined ? I.Spine2 : I.Spine], sp = Pn[I.Spine], hp = Pn[I.Hips], cA = base.cA, cB = base.cB;
  const chest = fem ? 0.03 * (S.chest || 1) : 0, belly = S.belly || 0, seat = fem ? 0.018 : 0;
  if (chest || belly || seat) for (let k = 0; k < n; k++) {
    const x = pos[k * 3], y = pos[k * 3 + 1], z = pos[k * 3 + 2], nz = nor[k * 3 + 2], top = cA[k * 4 + 2], hips = cB[k * 4 + 2];
    let dz = 0;
    if (chest && top > 0.4 && z > sp2.z && nz > 0) for (const s of [-1, 1]) { const ex = (x - (sp2.x + s * 0.085)) / 0.07, ey = (y - (sp2.y - 0.06)) / 0.065; dz += chest * Math.exp(-(ex * ex + ey * ey)) * nz * top; }
    if (belly && (top + hips) > 0.4 && z > sp.z && nz > 0) { const ex = (x - sp.x) / 0.15, ey = (y - (sp.y + 0.02)) / 0.12; dz += belly * Math.exp(-(ex * ex + ey * ey)) * nz * (top + hips); }
    if (seat && hips > 0.3 && z < hp.z && nz < 0) for (const s of [-1, 1]) { const ex = (x - (hp.x + s * 0.07)) / 0.08, ey = (y - (hp.y - 0.08)) / 0.08; dz -= seat * Math.exp(-(ex * ex + ey * ey)) * -nz * hips; }
    pos[k * 3 + 2] += dz;
  }
  // keep the soles on the ground
  let min0 = 1e9, min1 = 1e9; for (let k = 0; k < n; k++) if (base.cC[k * 4 + 1] > 0.5) { min0 = Math.min(min0, base.pos[k * 3 + 1]); min1 = Math.min(min1, pos[k * 3 + 1]); }
  const dy = min0 < 1e8 ? min0 - min1 : 0; if (dy) { for (let k = 0; k < n; k++) pos[k * 3 + 1] += dy; for (const p of Pn) p.y += dy; }
  // new bind matrices, local rest transforms
  const W = Pn.map((p, i) => new M4().compose(p, R[i], new V3(1, 1, 1))), inv = W.map(m => m.clone().invert());
  const local = W.map((m, i) => { const pa = base.parent[i], L = pa < 0 ? m.clone() : inv[pa].clone().multiply(m), p = new V3(), q = new Q(), s = new V3(); L.decompose(p, q, s); return { p, q }; });
  const axis = local.map((_, i) => { const ch = base.parent.indexOf(i); return ch >= 0 ? local[ch].p.clone().normalize() : new V3(0, 1, 0); });
  // the head, chest and hips in bind space (for attaching hair, hats, bags, skirts and for the face shader)
  const box = (test) => { const b = new THREE.Box3(); for (let k = 0; k < n; k++) if (test(k)) b.expandByPoint(v.fromArray(pos, k * 3)); return b; };
  let noseZ = -1e9, noseY = 0, hx = 0; for (let k = 0; k < n; k++) if (cA[k * 4] > 0.6 && Math.abs(pos[k * 3] - Pn[I.Head].x) < 0.03 && pos[k * 3 + 1] > Pn[I.Head].y && pos[k * 3 + 2] > noseZ) { noseZ = pos[k * 3 + 2]; noseY = pos[k * 3 + 1]; hx = pos[k * 3]; }
  // the lip line: on the face's centre line below the nose, the dip between the upper and lower lip (front-most
  // point of each 2.5 mm slice; the slice that sits furthest back)
  let mouthY = noseY - 0.034; {
    const zs = new Map();
    for (let k = 0; k < n; k++) { const y = pos[k * 3 + 1] - noseY; if (cA[k * 4] < 0.5 || Math.abs(pos[k * 3] - hx) > 0.008 || y > -0.024 || y < -0.044 || pos[k * 3 + 2] < noseZ - 0.045) continue; const b = Math.round(y / 0.0025); if (!zs.has(b) || pos[k * 3 + 2] > zs.get(b)) zs.set(b, pos[k * 3 + 2]); }
    let bz = 1e9; for (const [b, z] of zs) if (z < bz && b * 0.0025 > -0.0415 && b * 0.0025 < -0.0285) { bz = z; mouthY = noseY + b * 0.0025; }
  }
  const head = box(k => cA[k * 4] > 0.6), torso = box(k => cA[k * 4 + 2] > 0.6 && pos[k * 3 + 1] > sp.y), hipsB = box(k => cB[k * 4 + 2] + cB[k * 4 + 3] > 0.5 && Math.abs(pos[k * 3 + 1] - (Pn[I.Hips].y - 0.05)) < 0.09);   // the body's width and depth around the hips
  const geo = new THREE.BufferGeometry(), g0 = base.g0;
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  for (const a of ['uv', 'tangent', 'skinIndex', 'skinWeight']) if (g0.attributes[a]) geo.setAttribute(a, g0.attributes[a]);
  geo.setAttribute('gTop', base.gTopAttr || (base.gTopAttr = new THREE.BufferAttribute(base.gTop || new Float32Array(base.n).fill(-1), 1)));
  geo.setAttribute('cA', base.cAattr || (base.cAattr = new THREE.BufferAttribute(base.cA, 4))); geo.setAttribute('cB', base.cBattr || (base.cBattr = new THREE.BufferAttribute(base.cB, 4))); geo.setAttribute('cC', base.cCattr || (base.cCattr = new THREE.BufferAttribute(base.cC, 4)));
  geo.setIndex(g0.index); geo.boundingSphere = new THREE.Sphere(new V3(0, 0.9, 0), 1.8);
  V = { key, geo, inv, local, axis, bindQ: R, W, hipsY: Pn[I.Hips].y, head, torso, hips: hipsB, fem, spread: fem || base.meta.sex === 'f' ? (key.endsWith('heavy') ? 0.95 : 0.8) : key === 'm_heavy' ? 1.15 : key === 'm_slim' ? 0.85 : 1,
    nose: new V3(hx, noseY, noseZ), mouthY, neckZ: Pn[I.Neck].z, shY: Pn[I.LeftArm].y, waistY: sp.y, neckY: lerpN(Pn[I.Neck].y, Pn[I.Head].y, 0.35), foreLen: Pn[I.LeftHand].distanceTo(Pn[I.LeftForeArm]) };
  base.variants.set(key, V); return V;
}
// ---------------------------------------------------------------- the recolouring material
const SKIN_GLSL = `float gpH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gpN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(gpH(i), gpH(i + vec2(1, 0)), f.x), mix(gpH(i + vec2(0, 1)), gpH(i + vec2(1, 1)), f.x), f.y); }
float gpAA(float v, float x, float avg) { return mix(avg, v, clamp(1.4 - fwidth(x) * 2.2, 0.0, 1.0)); }
vec3 gpPattern(vec3 col, vec3 c2, float pt, vec2 q) {
  float u = q.x, y = q.y;
  if (pt < 0.5) return col;
  if (pt < 1.5) { float x = y * 24.0; return mix(col, c2, gpAA(step(0.5, fract(x)), x, 0.5)); }
  if (pt < 2.5) { float a = y * 9.0, b = u * 9.0; float ba = gpAA(step(0.62, fract(a)), a, 0.38), bb = gpAA(step(0.62, fract(b)), b, 0.38); col = mix(col, c2, clamp(ba * 0.55 + bb * 0.55, 0.0, 0.85)); float la = gpAA(step(0.93, fract(a * 2.0)), a * 2.0, 0.07), lb = gpAA(step(0.93, fract(b * 2.0)), b * 2.0, 0.07); return mix(col, vec3(0.8, 0.78, 0.68), max(la, lb) * 0.35); }
  if (pt < 3.5) { float x = u * 34.0; return mix(col, c2, gpAA(step(0.86, fract(x)), x, 0.14)); }
  if (pt < 4.5) { float a = y * 16.0, b = u * 16.0; return mix(col, c2, (gpAA(step(0.5, fract(a)), a, 0.5) + gpAA(step(0.5, fract(b)), b, 0.5)) * 0.45); }
  if (pt < 5.5) { vec2 g = vec2(u, y) * 20.0; vec2 f = fract(g + vec2(step(1.0, mod(floor(g.y), 2.0)) * 0.5, 0.0)) - 0.5; return mix(col, c2, gpAA(1.0 - smoothstep(0.2, 0.26, length(f)), g.x, 0.16)); }
  vec2 g = vec2(u, y) * 7.0; col = mix(col, c2, step(0.55, gpN(g))); return mix(col, col * 0.55, step(0.62, gpN(g * 1.7 + 9.3)) * 0.8);
}`;
function makeMaterial(base, V, U) {
  const m = base.mat.clone();
  m.envMapIntensity = 1; if (m.normalScale) m.normalScale.multiplyScalar(0.8);
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U); sh.uniforms.uDbg = GP.dbg;
    sh.vertexShader = `attribute vec4 cA; attribute vec4 cB; attribute vec4 cC; attribute float gTop;
uniform vec4 uHeadC; uniform vec4 uFaceY; uniform float uFaceX; uniform vec4 uFaceA; uniform vec4 uFaceB; uniform vec4 uLegs; uniform vec2 uSleeve; uniform vec2 uCover; uniform float uNeckY; uniform float uNeckZ; uniform float uJaw;
varying vec4 vW1; varying vec4 vW2; varying vec2 vBare; varying vec3 vBind; varying float vCov; varying vec2 vGap;
` + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vBind = transformed;
      {   // face shape: jaw, cheeks, nose, chin, head length (bind space, before skinning)
        float hw = cA.x, fy = transformed.y, dx = transformed.x - uFaceX, front = smoothstep(uFaceY.w - 0.1, uFaceY.w - 0.04, transformed.z), noseY = uFaceY.z;
        transformed.x += dx * uFaceA.x * smoothstep(uFaceY.y + 0.03, uFaceY.y - 0.03, fy) * hw;                                  // jaw width
        transformed.x += dx * uFaceA.y * exp(-pow((fy - noseY - 0.01) / 0.03, 2.0)) * front * hw;                                 // cheeks
        transformed.z += uFaceA.z * 0.012 * exp(-dx * dx / 0.0003 - pow((fy - noseY - 0.008) / 0.025, 2.0)) * front * hw;       // nose
        transformed.y += (fy - noseY) * uFaceA.w * hw;                                                                                // head length
        transformed.y -= uFaceB.y * 0.02 * smoothstep(uFaceY.y - 0.01, uFaceY.y - 0.05, fy) * front * hw;                        // chin
        // talking: the lower jaw swings open round a hinge below the ears. Inside the mouth the lips part along the
        // lip line (a hard split, so the triangles across it stretch into the opening: vGap marks them); round it
        // the skin stretches smoothly
        float inM = smoothstep(0.03, 0.022, abs(dx)) * smoothstep(uFaceY.w - 0.08, uFaceY.w - 0.065, vBind.z);
        float jw = mix(smoothstep(uFaceY.y + 0.012, uFaceY.y - 0.022, vBind.y), step(vBind.y, uFaceY.y), inM);
        jw *= smoothstep(uFaceY.w - 0.135, uFaceY.w - 0.085, vBind.z) * smoothstep(0.075, 0.05, abs(dx)) * hw;
        float inMh = step(abs(dx), 0.026) * step(uFaceY.w - 0.075, vBind.z); vGap = vec2(inMh * step(uFaceY.y, vBind.y), inMh * step(vBind.y, uFaceY.y));   // (above, below) the lip line, inside the mouth
        if (uJaw > 0.0005) {
          float a = uJaw * jw, ca = cos(a), sa = sin(a); vec2 r = vec2(transformed.y - (uFaceY.y + 0.004), transformed.z - (uFaceY.w - 0.085));
          transformed.y = uFaceY.y + 0.004 + r.x * ca - r.y * sa; transformed.z = uFaceY.w - 0.085 + r.x * sa + r.y * ca;
        }
      }
      {   // which garment covers this vertex (bare forearms / arms / shins / thighs show skin)
        float fore = cB.x, upper = cA.w, thigh = cB.w, shin = cC.x;
        float bareArm = fore * uSleeve.x + upper * uSleeve.y;
        float below = smoothstep(uLegs.z + 0.03, uLegs.z - 0.03, vBind.y);
        float bareLeg = shin * uLegs.x + thigh * max(uLegs.y, uLegs.x * below);
        float under = smoothstep(uNeckZ + 0.005, uNeckZ + 0.035, vBind.z) * smoothstep(uNeckY - 0.08, uNeckY - 0.04, vBind.y) * smoothstep(0.075, 0.05, abs(vBind.x - uHeadC.x));   // under the chin
        float neckUp = cA.y * max(smoothstep(uNeckY - 0.03, uNeckY + 0.02, vBind.y), under), topUp = cA.z * under * smoothstep(uNeckY - 0.07, uNeckY - 0.03, vBind.y);
        vW1 = vec4(cA.x + neckUp + topUp, max(0.0, cA.z - topUp + upper + fore - bareArm), max(0.0, cB.z + thigh + shin - bareLeg), cC.y);
        if (gTop >= 0.0) { float tp = vW1.y + vW1.z; vW1.y = tp * gTop; vW1.z = tp - vW1.y; }   // jacket hem or trousers (from the texture)
        vW2 = vec4(cB.y, cA.y - neckUp, upper + fore, 0.0); vBare = vec2(bareArm, bareLeg);
        vCov = clamp((fore * uCover.x + upper * uCover.y) * (1.0 - uSleeve.x), 0.0, 1.0);   // long sleeves painted over a model's bare arms
      }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      normal = normalize(mix(normal, nonPerturbedNormal, clamp((vBare.x + vBare.y) / max(vW1.x + vW1.y + vW1.z + vW1.w + vW2.x + vW2.y + vBare.x + vBare.y, 1e-3), 0.0, 1.0) * 0.9));   // bare skin: no cloth wrinkles`);
    sh.fragmentShader = `uniform vec3 uSkin; uniform vec3 uSkinK; uniform vec3 uHair; uniform vec3 uTop; uniform vec3 uPants; uniform vec3 uLips; uniform vec3 uTights;
uniform float uLegsW; uniform vec4 uMake; uniform vec4 uFaceY; uniform float uFaceX; uniform vec4 uPatTop; uniform vec4 uPatBot; uniform vec4 uMisc; uniform vec3 uBeardC; uniform vec2 uPrint;
uniform vec4 uCF[16]; uniform vec4 uCT[16]; uniform vec4 uCM[16]; uniform float uDbg; uniform float uJaw; uniform float uBlink;
varying vec4 vW1; varying vec4 vW2; varying vec2 vBare; varying vec3 vBind; varying float vCov; varying vec2 vGap;
${SKIN_GLSL}
` + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      {
        vec3 t = diffuseColor.rgb; float L = dot(t, vec3(0.2126, 0.7152, 0.0722)), s3 = t.r + t.g + t.b + 1e-4;
        vec3 f = vec3(t.r / s3 * 30.0, t.g / s3 * 30.0, log2(L + 0.002) * 1.2);
        vec3 skinT = t * uSkinK;                       // the model's own skin, re-tinted (keeps freckles, lips, shading)
        vec3 skinBare = uSkin * 0.96;                  // bare arms / legs where the texture is a sleeve or trouser leg
        // patterns follow the body
        float armW = clamp(vW2.z / max(vW1.y, 1e-3), 0.0, 1.0);
        vec2 qT = mix(vec2(atan(vBind.x, vBind.z + 0.04) * 0.16, vBind.y), vec2(atan(vBind.y - 1.35, vBind.z) * 0.16, abs(vBind.x)), armW);
        vec3 topP = gpPattern(uTop, uPatTop.yzw, uPatTop.x, qT);
        vec3 pantsP = gpPattern(uPants, uPatBot.yzw, uPatBot.x, vec2(atan(vBind.x - sign(vBind.x) * 0.1, vBind.z) * 0.16, vBind.y));
        // sort the texel into the model's colour classes (learned from its texture), softly, by body part
        vec4 rw = vec4(vW1.x + vW2.y * 0.5, vW1.y + vW2.y * 0.5, vW1.z, vW1.w); rw /= max(rw.x + rw.y + rw.z + rw.w, 1e-4);
        float D[16]; float dmin = 1e9;
        for (int j = 0; j < 16; j++) {
          D[j] = 1e9; if (uCF[j].w <= 0.0) continue;
          float w = dot(rw, uCM[j]); if (w < 0.03) continue;                                            // not on this body part
          vec3 d = f - uCF[j].xyz; d.z = sign(d.z) * max(abs(d.z) - (uCT[j].w == 1.0 ? 0.8 : uCT[j].w > 0.5 ? 0.5 : 0.0), 0.0);   // skin and cloth: lit or shaded
          d.xy *= clamp((L + uCF[j].w) * 25.0, 0.25, 1.0);                                              // very dark texels: hue is noise
          D[j] = dot(d, d) - 1.5 * log(w); dmin = min(dmin, D[j]);
        }
        vec3 mainC = vec3(0.0); float wS = 0.0, hairW = 0.0, skinW = 0.0;
        vec3 hairC = uHair * clamp(pow(L / max(uMisc.w, 1e-3), 0.8), 0.45, 2.6);
        if (uHair.r < 0.0) hairC = t;                  // keeps the model's own hair colour
        for (int j = 0; j < 16; j++) {
          if (D[j] > dmin + 7.0) continue;
          float e = exp(-(D[j] - dmin) * 1.6), sl = uCT[j].w, r = clamp(pow(L / max(uCF[j].w, 1e-4), 0.75), 0.35, 2.4);
          vec3 c = sl < 0.5 ? t : sl < 1.5 ? mix(skinT, topP * clamp(L / max(uCF[j].w, 1e-4), 0.6, 1.3), vCov) : sl < 2.5 ? hairC : sl < 3.5 ? topP * r : sl < 4.5 ? pantsP * r : uCT[j].rgb * r;
          if (uDbg > 0.5 && uDbg < 1.5) c = sl < 0.5 ? vec3(1.0) : sl < 1.5 ? vec3(1.0, 0.5, 0.6) : sl < 2.5 ? vec3(0.0) : sl < 3.5 ? vec3(1.0, 0.0, 0.0) : sl < 4.5 ? vec3(0.0, 0.2, 1.0) : uCT[j].rgb.r + uCT[j].rgb.g > 0.0 ? vec3(1.0, 0.6, 0.0) : vec3(0.0, 1.0, 0.0);
          mainC += c * e; wS += e; if (sl > 1.5 && sl < 2.5) hairW += e; if (sl > 0.5 && sl < 1.5) skinW += e;
        }
        mainC /= max(wS, 1e-6); hairW /= max(wS, 1e-6); skinW /= max(wS, 1e-6);
        float unk = smoothstep(12.0, 20.0, dmin); vec3 unkC = mix(t, topP * clamp(pow(L / uPrint.y, 0.5), 0.55, 1.5), uPrint.x * rw.y);   // prints on the top: as printed, or tone-on-tone
        mainC = mix(mainC, uDbg > 0.5 && uDbg < 1.5 ? vec3(0.0, 1.0, 1.0) : unkC, unk); skinW *= 1.0 - unk;   // colours the model has little of (logos, prints): kept
        // the face (bind-space landmarks: uFaceY = eye line, mouth line, nose tip y, nose tip z; uFaceX = face centre)
        float hf = rw.x, fx = abs(vBind.x - uFaceX), fy = vBind.y, front = smoothstep(uFaceY.w - 0.11, uFaceY.w - 0.05, vBind.z);
        float eyes = smoothstep(0.02, 0.012, abs(fy - uFaceY.x - 0.002)) * front * smoothstep(0.065, 0.05, fx);
        float beardZ = smoothstep(uFaceY.z + 0.004, uFaceY.z - 0.014, fy) * smoothstep(uFaceY.w - 0.17, uFaceY.w - 0.1, vBind.z) * hf;
        float lips = smoothstep(0.011, 0.004, abs(fy - uFaceY.y)) * smoothstep(0.03, 0.018, fx) * smoothstep(uFaceY.w - 0.045, uFaceY.w - 0.025, vBind.z) * hf;
        mainC = mix(mainC, t * mix(vec3(1.0), uSkinK, 0.5), eyes * hairW * hf);                 // irises and lashes keep their colour
        // shaved (all or partly): smooth skin over the beard area; or a beard painted on a clean-shaven model
        float shave = uMisc.x, paint = uMisc.y;
        float bz = beardZ * (1.0 - eyes) * (1.0 - lips), beardH = max(hairW, smoothstep(0.6, 0.3, L / max(uCF[0].w, 1e-3)));   // beard: hair, or anything much darker than the skin
        vec3 beardC = uHair.r < 0.0 ? t : uBeardC * clamp(pow(L / max(uCF[0].w * 0.3, 1e-3), 0.8), 0.45, 2.0);
        mainC = mix(mainC, beardC, bz * beardH * (1.0 - shave) * step(0.0, -paint + 0.001));
        mainC = mix(mainC, uSkin * clamp(L / max(uCF[0].w, 1e-3), 0.8, 1.12), bz * beardH * shave);
        float stub = 0.55 + 0.45 * gpN(vBind.xy * 900.0);
        mainC = mix(mainC, uBeardC * 0.8, beardZ * skinW * paint * stub * (1.0 - lips * 0.85) * (1.0 - eyes));
        mainC = mix(mainC, uLips * clamp(L / max(uCF[0].w, 1e-3) * 1.6, 0.5, 1.3), lips * uMisc.z);
        if (uMake.x > 0.0) {   // eyeshadow above the eyes, a little blush on the cheeks
          float lid = smoothstep(0.009, 0.0, abs(fy - uFaceY.x - 0.012)) * front * smoothstep(0.012, 0.0, abs(fx - 0.032)) * skinW * hf;
          float blush = exp(-pow((fx - 0.042) / 0.014, 2.0) - pow((fy - uFaceY.z - 0.006) / 0.014, 2.0)) * front * skinW * hf;
          mainC = mix(mainC, uMake.yzw * clamp(L / max(uCF[0].w, 1e-3) * 1.4, 0.5, 1.2), lid * uMake.x * 0.7);
          mainC = mix(mainC, mainC * vec3(1.12, 0.86, 0.88), blush * 0.6);
        }
        if (uDbg > 1.5) mainC = mix(vec3(0.5), vec3(beardZ, eyes, lips) + vec3(0.0, 0.0, 0.0), clamp(beardZ + eyes + lips, 0.0, 1.0));
        // blinks: the lids close over the eyes
        float lidZ = smoothstep(0.012, 0.007, abs(fy - uFaceY.x - 0.001)) * smoothstep(0.009, 0.014, fx) * smoothstep(0.052, 0.044, fx) * front * hf;
        mainC = mix(mainC, uSkin * clamp(L / max(uCF[0].w, 1e-3), 0.7, 1.0) * 0.94, lidZ * uBlink);
        // the open mouth: dark inside, a hint of teeth along the top
        if (uJaw > 0.003) {
          float gs = vGap.x + vGap.y, g = vGap.y / max(gs, 1e-4), lens = 0.47 * sqrt(max(0.0, 1.0 - pow(fx / 0.027, 2.0)));   // a lens-shaped opening, narrow at the corners
          float inner = smoothstep(lens + 0.02, lens - 0.08, abs(g - 0.5)) * clamp(uJaw / 0.06, 0.0, 1.0);
          vec3 mouthC = mix(vec3(0.05, 0.014, 0.014), vec3(0.3, 0.27, 0.24), smoothstep(0.5 - lens + 0.06, 0.5 - lens + 0.11, g) * smoothstep(0.5 - lens + 0.24, 0.5 - lens + 0.17, g) * 0.75 * smoothstep(0.02, 0.01, fx));   // upper teeth
          mainC = mix(mainC, mouthC, inner * step(0.02, vGap.x) * step(0.02, vGap.y) * step(0.97, gs) * hf);
        }
        vec3 bareLegC = mix(skinBare, uTights * clamp(mix(1.0, L / max(uCF[0].w, 1e-3), 0.3), 0.75, 1.25), uLegsW);
        float mw = vW1.x + vW1.y + vW1.z + vW1.w + vW2.y, sum = mw + vW2.x + vBare.x + vBare.y + 1e-4;
        // a crisp sleeve / trouser hem instead of a long blend across the elbow or knee
        float bA = smoothstep(0.3, 0.7, vBare.x / sum), bL = smoothstep(0.3, 0.7, vBare.y / sum), rest = max(1.0 - bA - bL, 0.0) / max(mw + vW2.x, 1e-4);
        diffuseColor.rgb = (mw * mainC + vW2.x * skinT) * rest + bA * skinBare + bL * bareLegC;
      }`);
  };
  m.customProgramCacheKey = () => 'glbPeople3';
  return m;
}
const col = h => new THREE.Color(h);
const SLOT = { keep: 0, skin: 1, hair: 2, top: 3, pants: 4, top2: 5, shoe: 5 };
const lumC = c => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
function uniformsFor(base, V, o) {
  const P = base.pal, E = P.E, f = !!o.female, morph = f !== (base.meta.sex === 'f'), fc = o.face || [0, 0, 0];
  const outer = o.outer && o.outer !== 'vest', topC = outer ? (o.outerC !== undefined ? o.outerC : 0x2a2d33) : (o.shirt !== undefined ? o.shirt : 0x777777);
  const T = o.top || 'tee', short = !outer && ['tee', 'polo', 'tank', 'sports', 'dress'].includes(T), tank = !outer && (T === 'tank' || T === 'dress' && Math.random() < 0.6);
  const bottom = o.bottom || 'trousers', skirt = bottom === 'skirt' || bottom === 'dress', shorts = bottom === 'shorts';
  const kneeY = V.hipsY * 0.5;
  const pat = o.pat ? o.pat : null, pc = c => { const C = col(c); return [C.r, C.g, C.b]; };
  const patTop = pat && (pat[2] === 'top' || pat[2] === 'outer') && (outer ? pat[2] === 'outer' : pat[2] === 'top') ? [pat[0], ...pc(pat[1])] : [0, 0, 0, 0];
  const patBot = pat && pat[2] === 'bottom' && !skirt ? [pat[0], ...pc(pat[1])] : [0, 0, 0, 0];
  const beard = f ? 0 : o.facial === 'beard' || o.facial === 'full' ? 1 : o.facial === 'goatee' || o.facial === 'moustache' ? 0.75 : o.facial === 'stubble' ? 0.4 : 0;
  const own = base.meta.beard || 0, shave = own > 0 ? clamp(1 - beard / own, 0, 1) : 0, paint = own > 0 ? 0 : beard * 0.8;
  // skin: the model's own tone re-tinted towards the person's (o.skinK, set when the person is made)
  const K = o.skinK || new THREE.Color(1, 1, 1), skinMean = new THREE.Color(P.skinRGB[0] * 0.6 + P.faceRGB[0] * 0.4, P.skinRGB[1] * 0.6 + P.faceRGB[1] * 0.4, P.skinRGB[2] * 0.6 + P.faceRGB[2] * 0.4).multiply(K);
  const hairE = E.find(e => e.kind === 'hair'), shoes = col(o.shoes !== undefined ? o.shoes : 0x151515), darkShoes = lumC(shoes) < 0.12;
  const pants = skirt ? skinMean : col(o.pants !== undefined ? o.pants : 0x2b2b2b);
  const CF = [], CT = [], CM = [];
  for (let j = 0; j < 16; j++) {
    const e = E[j];
    if (!e) { CF.push(new THREE.Vector4(0, 0, 0, 0)); CT.push(new THREE.Vector4()); CM.push(new THREE.Vector4()); continue; }
    CF.push(new THREE.Vector4(e.f[0], e.f[1], e.f[2], e.L)); CM.push(new THREE.Vector4(...e.mask));
    let sl = SLOT[e.kind], c = [0, 0, 0];
    if (e.kind === 'top2') { if (outer && o.shirt !== undefined) c = pc(o.shirt); else sl = 0; }
    if (e.kind === 'shoe') { if (darkShoes) c = [shoes.r, shoes.g, shoes.b]; else sl = 0; }
    CT.push(new THREE.Vector4(c[0], c[1], c[2], sl));
  }
  const cover = base.meta.bareArms && !short && !tank ? 1 : 0;
  return {
    uSkin: { value: skinMean }, uSkinK: { value: K }, uHair: { value: o.hairNative ? new THREE.Color(-1, -1, -1) : col(o.hair !== undefined ? o.hair : 0x1a1410) }, uTop: { value: col(topC) }, uPants: { value: pants },
    uLips: { value: col(o.lips !== undefined ? o.lips : 0xa8434a) }, uTights: { value: col(o.tights !== undefined ? o.tights : 0x1a1a1a) },
    uHeadC: { value: new THREE.Vector4(V.nose.x, 0, 0, 0) }, uFaceY: { value: new THREE.Vector4(V.nose.y + 0.036, V.mouthY, V.nose.y, V.nose.z) }, uJaw: { value: 0 }, uBlink: { value: 0 }, uFaceX: { value: V.nose.x },
    uFaceA: { value: new THREE.Vector4(fc[0] * 0.07 - (morph && f ? 0.14 : 0), fc[1] * 0.05 + (morph && f ? -0.05 : 0), fc[2] * 0.06 - (morph && f ? 0.05 : 0), (fc[0] - fc[2]) * 0.02 + (morph && f ? -0.035 : 0)) }, uFaceB: { value: new THREE.Vector4(0, (fc[1] * 0.03) - (morph && f ? 0.05 : 0), 0, 0) },
    uCF: { value: CF }, uCT: { value: CT }, uCM: { value: CM },
    uPatTop: { value: new THREE.Vector4(...patTop) }, uPatBot: { value: new THREE.Vector4(...patBot) },
    uMake: { value: f && Math.random() < 0.6 ? new THREE.Vector4(rand(0.3, 0.75), ...pc(pick([0x6a4a5a, 0x4a3a3a, 0x8a6a7a, 0x3a3a4a, 0x7a5a3a]))) : new THREE.Vector4(0, 0, 0, 0) },
    uPrint: { value: new THREE.Vector2(Math.random() < 0.5 ? 1 : 0, (E.find(e => e.kind === 'top') || { L: 0.1 }).L) },
    uBeardC: { value: o.hairNative && hairE ? new THREE.Color(...P.regions[0].find(c => c.f === hairE.f).rgb) : col(o.hair !== undefined ? o.hair : 0x1a1410) },
    uMisc: { value: new THREE.Vector4(shave, paint, o.lips !== undefined ? 0.75 : 0, hairE ? hairE.L : 0.03) },
    uLegsW: { value: skirt && o.tights !== undefined ? 1 : 0 }, uSleeve: { value: new THREE.Vector2(short ? 1 : 0, tank ? 1 : 0) }, uCover: { value: new THREE.Vector2(cover, cover) }, uNeckY: { value: V.neckY }, uNeckZ: { value: V.neckZ },
    uLegs: { value: new THREE.Vector4(shorts || skirt ? 1 : 0, skirt ? 1 : 0, shorts ? kneeY + V.hipsY * 0.16 : kneeY, skirt && o.tights !== undefined ? 1 : 0) },
  };
}
// face zones in head-normalised coordinates (y: −1 chin … +1 crown): eye band, top of the beard, mouth line
Object.assign(GP, { zEyeLo: 0.04, zEyeHi: 0.22, zBeard: 0.0, zLips: -0.36 });
// ---------------------------------------------------------------- one person
const HIDDEN = new THREE.MeshBasicMaterial({ visible: false }), EMPTY = new THREE.BufferGeometry();
EMPTY.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3));
function glbEmptyGeos(o) {
  const f = !!o.female;
  return { torso: EMPTY, hips: EMPTY, head: EMPTY, upper: EMPTY, fore: EMPTY, foreL: EMPTY, thigh: null, thighL: EMPTY, thighR: EMPTY, shin: EMPTY, sw: f ? 0.88 : 1, hw: f ? 1.08 : 1, mat: HIDDEN };
}
const glbPeopleReady = () => GP.ready;
// which base model a person is made from: same sex and age group first; among those, the one whose skin range
// covers the person's tone best (e.g. darker-skinned men from Man2)
const skinIdx = c => { let bi = 0, bd = 1e9; SKINS2.forEach((k, i) => { const d = Math.abs(k - c) === 0 ? 0 : Math.abs(lumC(col(k)) - lumC(col(c))); if (d < bd) { bd = d; bi = i; } }); return bi; };
function pickBase(o) {
  const L = GP.bases; if (L.length === 1) return L[0];
  if (o.baseModel) { const b = L.find(b => b.meta.url === o.baseModel); if (b) return b; }   // a chosen model (tests, story characters)
  const sex = o.female ? 'f' : 'm', age = o.age === 'old' ? 'old' : 'adult', si = skinIdx(o.skin);
  const fit = b => (b.meta.sex === sex ? 4 : 0) + ((b.meta.age || 'adult') === age ? 2 : 0);
  const top = Math.max(...L.map(fit)), pool = L.filter(b => fit(b) === top);
  const score = b => { const sk = b.meta.skin; if (!sk) return b.meta.weight || 1; const d = si < sk[1] ? sk[1] - si : si > sk[2] ? si - sk[2] : 0, mid = Math.abs(si - sk[0]); return (b.meta.weight || 1) * Math.exp(-d * 1.2 - mid * 0.12); };
  let tot = 0; for (const b of pool) tot += score(b); let r = Math.random() * tot;
  for (const b of pool) { r -= score(b); if (r <= 0) return b; } return pool[0];
}
// the person's skin tone as a tint of the model's own: the game palette's step from the model's native tone
function skinTint(base, o) {
  const sk = base.meta.skin; if (!sk) return new THREE.Color(1, 1, 1);
  const si = clamp(skinIdx(o.skin), sk[1], sk[2]), a = col(SKINS2[si]), n = col(SKINS2[sk[0]]);
  const l = lumC(a) / lumC(n), K = new THREE.Color(clamp(lerpN(l, a.r / n.r, 0.55), 0.3, 2.2), clamp(lerpN(l, a.g / n.g, 0.55), 0.3, 2.2), clamp(lerpN(l, a.b / n.b, 0.55), 0.3, 2.2)).multiplyScalar(rand(0.96, 1.04));
  o.skin = SKINS2[si];
  return K;
}
// a matrix taking a procedural part space (head / body) into this variant's bind space
function mapMatrix(sx, sy, sz, from, to) { return new M4().makeTranslation(to.x, to.y, to.z).multiply(new M4().makeScale(-sx, sy, sz)).multiply(new M4().makeTranslation(-from.x, -from.y, -from.z)); }
function attachAt(bone, V, bi, M, geo) {
  const helper = new THREE.Object3D(), L = V.inv[bi].clone().multiply(M);
  L.decompose(helper.position, helper.quaternion, helper.scale); bone.add(helper);
  if (geo) { const m = new THREE.Mesh(geo, peopleMat); m.castShadow = false; helper.add(m); }
  return helper;
}
function makeGlbPerson(h, o) {
  const base = pickBase(o), I = base.idx, meta = base.meta;
  // fit the look to the model: its own skin (re-tinted), hair (re-coloured or kept), glasses
  o.skinK = skinTint(base, o);
  o.ownHair = !meta.addHair; if (o.ownHair && (o.hairStyle === 'bald' || o.hairStyle === 'balding')) o.hairStyle = 'short';
  if (meta.hairs) o.hair = pick(meta.hairs);   // e.g. dark shades only
  if (Math.random() < (o.age === 'old' ? 0.4 : 0.22)) o.hairNative = true;
  if (meta.glasses) { delete o.glasses; delete o.shades; }
  const morph = !!o.female !== (meta.sex === 'f'), build = o.bodyT === 'heavy' ? 'heavy' : o.bodyT === 'slim' ? 'slim' : !o.female && o.age !== 'old' && Math.random() < 0.3 ? 'ath' : 'avg';
  const key = (morph && o.female ? 'f_' : 'm_') + build;
  const V = variantOf(base, key);
  // skeleton
  const bones = base.names.map((nm, i) => { const b = new THREE.Bone(); b.name = nm; b.position.copy(V.local[i].p); b.quaternion.copy(V.local[i].q); return b; });
  const box = new THREE.Group(); box.name = 'glbPerson';
  bones.forEach((b, i) => { const pa = base.parent[i]; if (pa >= 0) bones[pa].add(b); else box.add(b); });
  const U = uniformsFor(base, V, o), mesh = new THREE.SkinnedMesh(V.geo, makeMaterial(base, V, U));
  mesh.boundingSphere = new THREE.Sphere(new V3(0, 0.9, 0), 1.8); mesh.castShadow = HQ(); mesh.receiveShadow = false;
  box.add(mesh); mesh.bind(new THREE.Skeleton(bones, V.inv), new M4());
  const hgt = meta.height ? meta.height / base.h0 * rand(0.95, 1.05) * (morph ? (o.female ? 0.93 : 1.07) : 1) : (o.female ? rand(0.9, 0.985) : rand(0.96, 1.075)) * (o.age === 'old' ? 0.97 : 1) * (meta.scale || 1);
  box.scale.setScalar(hgt);
  h.g.add(box);
  // extras: hair, hats, glasses (head); ties, scarves, bags (chest); skirts, dresses, coat hems (hips)
  const X = buildGlbExtras(o), hb = V.head, hs = new V3(); hb.getSize(hs);
  // head size from the nose: to the back of the head, or (a ponytail or bun makes the box deeper) to the crown
  const sF = Math.min((V.nose.z - hb.min.z) / 0.23, (hb.max.y - V.nose.y) / 0.1456), sH = Math.max(sF, Math.min(hs.x, 0.2 * sF * 1.15) / 0.2), backZ = Math.max(hb.min.z, V.nose.z - 0.23 * sF);
  if (X.head) attachAt(bones[I.Head], V, I.Head, mapMatrix(sH, sH, sH * 0.97, new V3(0, 0.2436, -0.106), new V3(V.nose.x, hb.max.y, backZ)), X.head);
  if (X.face) attachAt(bones[I.Head], V, I.Head, mapMatrix(sF, sF, sF, new V3(0, 0.098, 0.124), V.nose.clone().add(new V3(0, 0, 0.004))), X.face);
  const chestI = I.Spine2 !== undefined ? I.Spine2 : I.Spine;
  if (X.torso) { const tb = V.torso, ts = new V3(); tb.getSize(ts); const sy = (V.shY - V.waistY) / (1.41 - 1.03);
    attachAt(bones[chestI], V, chestI, mapMatrix(ts.x / (2 * X.B.sh + 0.12), sy, (ts.z * 0.5) / (X.B.chest * 0.66), new V3(0, 1.03, 0), new V3((tb.min.x + tb.max.x) / 2, V.waistY, (tb.min.z + tb.max.z) / 2)), X.torso); }
  if (X.hips) { const pb = V.hips, ps = new V3(); pb.getSize(ps); const k = V.hipsY / 0.95;
    attachAt(bones[I.Hips], V, I.Hips, mapMatrix(ps.x * 0.5 / X.B.hip, k, ps.z * 0.5 / (X.B.hip * 0.62), new V3(0, 0, 0), new V3((pb.min.x + pb.max.x) / 2, 0, (pb.min.z + pb.max.z) / 2)), X.hips); }
  // hand-prop holders: a frame like the procedural forearm's (origin at the elbow, −y towards the hand)
  const att = side => {
    const fi = I[side + 'ForeArm'], bq = V.bindQ[fi], yb = new V3(0, 1, 0).applyQuaternion(bq), Y = yb.clone().negate(), Z = new V3(0, 0, 1).addScaledVector(Y, -Y.z).normalize(), X2 = new V3().crossVectors(Y, Z);
    const qW = new Q().setFromRotationMatrix(new M4().makeBasis(X2, Y, Z)), helper = new THREE.Object3D();
    helper.quaternion.copy(bq).invert().multiply(qW); helper.scale.setScalar(clamp((V.foreLen + 0.05) / 0.33, 0.7, 1.2)); bones[fi].add(helper); return helper;
  };
  h.attR = att('Right'); h.attL = att('Left');
  if (!h.fx) h.fx = { blink: rand(1, 4), bk: 0, jaw: 0, talk: 0, talkT: 0, gaze: null, gx: 0, gy: 0, sx: 0, sy: 0, sacT: 0, brow: 0, lid: 0, expr: null, exprT: 0, seed: rand(0, 100) };
  h.glb = { base, V, box, mesh, bones, U, W: bones.map(() => new Q()), k: V.hipsY / (0.95 * (o.build || 1)), hgt };
  h.lod = false; h.setLod = lo => { h.lod = lo; };
}
// ---------------------------------------------------------------- per frame: procedural pose → skeleton
const S = { inv: new M4(), a: new V3(), b: new V3(), up: new V3(), fw: new V3(), x: new V3(), m: new M4(), q: new Q(), dq: new Q(), ip: new Q(), F: [new Q(), new Q(), new Q()], hp: new V3(),
  P: { Left: { sh: new V3(), el: new V3(), wr: new V3(), hip: new V3(), kn: new V3(), an: new V3(), toe: new V3() }, Right: { sh: new V3(), el: new V3(), wr: new V3(), hip: new V3(), kn: new V3(), an: new V3(), toe: new V3() } },
  ua: new V3(), fa: new V3(), th: new V3(), sn: new V3(), ft: new V3(), ax: new V3(), qa: new Q(), qb: new Q(), fr: new THREE.Frustum(), pm: new M4(), sph: new THREE.Sphere() };
function pp(obj, x, y, z, out) { out.set(x, y, z).applyMatrix4(obj.matrixWorld).applyMatrix4(S.inv); out.x = -out.x; return out; }
function frameOf(obj, out) {
  const o = pp(obj, 0, 0, 0, S.a); pp(obj, 0, 1, 0, S.b).sub(o).normalize(); S.up.copy(S.b);
  pp(obj, 0, 0, 1, S.b).sub(o); S.b.addScaledVector(S.up, -S.up.dot(S.b)).normalize(); S.fw.copy(S.b);
  S.x.crossVectors(S.up, S.fw).normalize(); S.m.makeBasis(S.x, S.up, S.fw); return out.setFromRotationMatrix(S.m);
}
function retarget(h) {
  const G = h.glb, V = G.V, I = G.base.idx, B = G.bones, W = G.W, par = G.base.parent;
  h.g.updateWorldMatrix(true, false); h.body.updateMatrixWorld(true); S.inv.copy(h.g.matrixWorld).invert();
  const Fh = frameOf(h.hips, S.F[0]), Fc = frameOf(h.chest, S.F[1]), Fd = frameOf(h.headG, S.F[2]);
  const set = (i, local) => { B[i].quaternion.copy(local); const pa = par[i]; if (pa >= 0) W[i].copy(W[pa]).multiply(local); else W[i].copy(local); };
  const byFrame = (i, F) => { if (i === undefined) return; const pa = par[i]; S.q.copy(F).multiply(V.bindQ[i]); if (pa >= 0) S.q.premultiply(S.ip.copy(W[pa]).invert()); set(i, S.q); };
  const byDir = (i, dir) => { const pa = par[i]; S.qa.copy(pa >= 0 ? W[pa] : S.qb.identity()).multiply(V.local[i].q); S.ax.copy(V.axis[i]).applyQuaternion(S.qa); S.dq.setFromUnitVectors(S.ax.normalize(), dir.normalize()); S.q.copy(S.dq).multiply(S.qa); if (pa >= 0) S.q.premultiply(S.ip.copy(W[pa]).invert()); set(i, S.q); };
  const keep = i => { if (i !== undefined) set(i, V.local[i].q); };
  byFrame(I.Hips, Fh);
  pp(h.hips, 0, 0, 0, S.hp).multiplyScalar(G.k); B[I.Hips].position.copy(S.hp);
  if (I.Spine1 !== undefined) { byFrame(I.Spine, S.qb.copy(Fh).slerp(Fc, 0.34)); byFrame(I.Spine1, S.qb.copy(Fh).slerp(Fc, 0.68)); } else byFrame(I.Spine, S.qb.copy(Fh).slerp(Fc, 0.5));
  if (I.Spine2 !== undefined) byFrame(I.Spine2, Fc);
  byFrame(I.Neck, S.qb.copy(Fc).slerp(Fd, 0.45)); byFrame(I.Head, Fd);
  for (const side of ['Left', 'Right']) {
    const P = S.P[side], src = side === 'Left' ? 'L' : 'R', arm = h['arm' + src], fore = h['fore' + src], leg = h['leg' + src], knee = h['knee' + src];
    pp(arm, 0, 0, 0, P.sh); pp(fore, 0, 0, 0, P.el); pp(fore, 0, -0.29, 0, P.wr); pp(leg, 0, 0, 0, P.hip); pp(knee, 0, 0, 0, P.kn); pp(knee, 0, -0.42, 0, P.an); pp(knee, 0, -0.46, 0.17, P.toe);
    keep(I[side + 'Shoulder']);
    const sgn = Math.sign(P.sh.x) || (side === 'Left' ? 1 : -1), sp = V.spread;
    S.ua.copy(P.el).sub(P.sh).normalize(); S.fa.copy(P.wr).sub(P.el).normalize();
    const bend = smooth(0.55, -0.2, S.ua.dot(S.fa)), down = clamp(-S.ua.y, 0, 1), downF = clamp(-S.fa.y, 0, 1);
    S.ua.x += sgn * 0.3 * sp * down * (1 - 0.65 * bend); S.ua.z += 0.03 * down + 0.1 * bend; S.fa.x += sgn * 0.16 * sp * downF * (1 - bend); S.fa.z += 0.12 * bend;
    byDir(I[side + 'Arm'], S.ua); byDir(I[side + 'ForeArm'], S.fa); keep(I[side + 'Hand']);
    S.th.copy(P.kn).sub(P.hip).normalize(); S.sn.copy(P.an).sub(P.kn).normalize(); S.th.x += sgn * 0.085 * clamp(-S.th.y, 0, 1); S.sn.x -= sgn * 0.02 * clamp(-S.sn.y, 0, 1);
    byDir(I[side + 'UpLeg'], S.th); byDir(I[side + 'Leg'], S.sn); byDir(I[side + 'Foot'], S.ft.copy(P.toe).sub(P.an)); keep(I[side + 'ToeBase']);
  }
}
// talking jaw, blinks and the open mouth of a scream or a shock (the same face signals the built-in people use)
const JAW_EXPR = { scared: 0.12, surprised: 0.16, pain: 0.08, dead: 0.1, yawn: 0.4, laugh: 0.2 };
function glbFace(h, U) {
  const F = h.fx; if (!F || !U.uJaw) return;
  const dt = game.dtLast || 0.016, t = game.elapsed;
  if (F.exprT > 0) { F.exprT -= dt; if (F.exprT <= 0) F.expr = null; }
  if (F.talkT > 0) F.talkT -= dt; else F.talk = Math.max(0, F.talk - dt * 3);
  const syl = F.talk > 0 ? Math.max(0, Math.sin(t * 11 + F.seed) * 0.6 + Math.sin(t * 17.3 + F.seed * 2) * 0.4) : 0;
  const jawT = (JAW_EXPR[F.expr] || 0) + F.talk * (0.03 + 0.2 * syl);
  F.jaw = lerpN(F.jaw || 0, jawT, 1 - Math.exp(-26 * dt)); U.uJaw.value = F.jaw;
  F.blink -= dt;
  if (F.blink <= 0 && F.expr !== 'dead') { F.bk = 0.0001; F.blink = F.expr === 'scared' ? rand(0.6, 1.8) : Math.random() < 0.15 ? 0.25 : rand(2.2, 5.5); }
  let b = F.expr === 'dead' ? 1 : 0; if (F.bk > 0) { F.bk += dt; const u = F.bk / 0.16; b = u < 0.4 ? u / 0.4 : 1 - (u - 0.4) / 0.6; if (u >= 1) { F.bk = 0; b = 0; } }
  U.uBlink.value = b;
}
function updateGlbPeople() {
  if (!GP.ready) return;
  const cam = camera.position; camera.updateMatrixWorld(); S.pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); S.fr.setFromProjectionMatrix(S.pm);
  for (const p of peds) {
    const h = p.h; if (!h.glb || !h.g.visible) continue;
    // props the game hangs on the (hidden) procedural forearms move to the model's hands
    for (const [fo, at] of [[h.foreR, h.attR], [h.foreL, h.attL]]) for (let i = fo.children.length - 1; i >= 0; i--) { const c = fo.children[i]; if (c.isMesh && c.geometry === EMPTY) continue; at.add(c); }
    const d = cam.distanceTo(h.g.position), G = h.glb; G.skip = (G.skip || 0) + 1;
    S.sph.center.copy(h.g.position); S.sph.center.y += 0.9; S.sph.radius = 1.6;
    const seen = d < 95 && S.fr.intersectsSphere(S.sph);
    // on screen: every frame; just spawned: at once; off screen but near: a few times a second (no stale pose when the camera turns)
    if (!seen && G.posed && (d > 60 || G.skip < 6)) continue;
    G.skip = 0; G.posed = true;
    retarget(h);
    if (d < 24) glbFace(h, G.U);
    h.glb.mesh.castShadow = HQ() && d < 30;
  }
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get glbPeopleReady() { return glbPeopleReady; }, get glbEmptyGeos() { return glbEmptyGeos; }, get makeGlbPerson() { return makeGlbPerson; }, get GP() { return GP; } });

export { GP, loadGlbPeople, updateGlbPeople, glbPeopleReady };

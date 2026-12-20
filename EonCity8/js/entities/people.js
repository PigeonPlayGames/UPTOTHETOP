// entities/people.js — civilian models, outfits, hair, props and walking styles
// Code moved verbatim from the single-file EonCity.html (former section 24_people)
import * as THREE from 'three';
import { hooks, defineHooks } from '../core/hooks.js';
import { angDiff, clamp, dist2, lerp, mulberry32, pick, rand, smooth } from '../core/utils.js';
import { game } from '../core/state.js';
import { camera } from '../core/renderer.js';
import { groundAt } from '../world/city.js';
import { HPRIM, _hc, shade } from './human.js';
import { peds } from '../gameplay/peds.js';
import { HERO_RM, heroMat } from './hero.js';
import { CIV_GESTURES, blOf, lookAt, lookAway, playGesture, setStance, stanceFor, standLayer } from './body-language.js';
// =====================================================================
//  PEOPLE v2 — civilians (and cops, gangs, cast) rebuilt: smooth tapered
//  limbs, shaped torsos (male / female / slim / heavy), detailed faces
//  (eyes, lids, brows, nose, lips, ears, age lines, makeup), a wide range
//  of outfits (tees, polos, shirts & ties, hoodies, sweaters, blazers,
//  leather & denim jackets, puffers, coats, hi-vis, dresses, skirts,
//  jeans, chinos, joggers, leggings, shorts), shoes (sneakers, runners,
//  dress shoes, boots, heels), 18 hairstyles, facial hair, glasses,
//  headphones, jewellery, bags and hand props (phones, coffee, shopping),
//  PBR shading (matte cotton, faded denim, shiny leather, metal), and
//  walking personalities (texting, hands in pockets, brisk, elderly, jogging).
// =====================================================================
const PV2 = THREE.Vector2;
// tapered capsule hanging from y = 0 to y = -len
function limbGeo(r1, r2, len, seg = 12) {
  if (PLOD) seg = Math.max(6, seg >> 1);
  const pts = [];
  for (let i = 0; i <= 5; i++) { const a = -Math.PI / 2 + i / 5 * Math.PI / 2; pts.push(new PV2(r2 * Math.cos(a) + 1e-4, -len + r2 * Math.sin(a))); }
  for (let i = 0; i <= 5; i++) { const a = i / 5 * Math.PI / 2; pts.push(new PV2(r1 * Math.cos(a) + 1e-4, r1 * Math.sin(a))); }
  return new THREE.LatheGeometry(pts, seg);
}
// shaped limb with rounded ends: prof = [[y, r], …] from the joint (top) downwards
function limbP(prof, seg = 14) {
  if (PLOD) seg = Math.max(6, seg >> 1);
  const top = prof[0], bot = prof[prof.length - 1], pts = [];
  for (let i = 0; i <= 4; i++) { const a = -Math.PI / 2 + i / 4 * Math.PI / 2; pts.push(new PV2(bot[1] * Math.cos(a) + 1e-4, bot[0] + bot[1] * 0.8 * Math.sin(a))); }
  for (let i = prof.length - 2; i >= 1; i--) pts.push(new PV2(prof[i][1], prof[i][0]));
  for (let i = 0; i <= 4; i++) { const a = i / 4 * Math.PI / 2; pts.push(new PV2(top[1] * Math.cos(a) + 1e-4, top[0] + top[1] * 0.8 * Math.sin(a))); }
  return new THREE.LatheGeometry(pts, seg);
}
// lathe from [y, r] pairs (bottom → top)
function profGeo(prof, seg = 20, open = true) {
  if (PLOD) seg = Math.max(8, seg >> 1);
  const pts = prof.map(([y, r]) => new PV2(Math.max(1e-4, r), y));
  if (!open) { pts.unshift(new PV2(1e-4, prof[0][0])); pts.push(new PV2(1e-4, prof[prof.length - 1][0])); }
  return new THREE.LatheGeometry(pts, seg);
}
const mixC = (a, b, t) => { const A = new THREE.Color(a), B = new THREE.Color(b); return A.lerp(B, t).getHex(); };
// ---------------- indexed parts (≈4x fewer vertices than the old non-indexed parts), LOD-aware primitives
let PLOD = false;
const PL = {
  cap: (r, l, rs = 10) => new THREE.CapsuleGeometry(r, l, PLOD ? 2 : 3, PLOD ? Math.max(5, rs >> 1) : rs),
  sph: (r, w = 14, h = 10) => SPH(r, PLOD ? Math.max(5, w >> 1) : w, PLOD ? Math.max(4, h >> 1) : h),
  dome: (r, t = 0.55) => SPH(r, PLOD ? 9 : 16, PLOD ? 4 : 8, 0, Math.PI * 2, 0, Math.PI * t),
  cyl: (rt, rb, h, rs = 12) => CYL(rt, rb, h, PLOD ? Math.max(5, rs >> 1) : rs),
  box: (w, h, d) => new THREE.BoxGeometry(w, h, d),
};
const TOR = (r, t, rs, ts, arc) => new THREE.TorusGeometry(r, t, PLOD ? Math.max(3, rs >> 1) : rs, PLOD ? Math.max(6, ts >> 1) : ts, arc);
const SPH = (r, w, h, ps, pl, ts, tl) => new THREE.SphereGeometry(r, PLOD ? Math.max(6, w >> 1) : w, PLOD ? Math.max(4, h >> 1) : h, ps, pl, ts, tl);
const CYL = (rt, rb, h, rs, hs, open, ts, tl) => new THREE.CylinderGeometry(rt, rb, h, PLOD ? Math.max(6, rs >> 1) : rs, PLOD ? Math.max(1, (hs || 1) >> 1) : hs, open, ts, tl);
const _pm = new THREE.Matrix4(), _pe = new THREE.Euler();
function hq(geo, color, kind, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, wear = 0) {
  const g = geo.index ? geo : geo.clone();
  if (g.attributes.uv) g.deleteAttribute('uv'); if (g.attributes.uv1) g.deleteAttribute('uv1');
  g.scale(sx, sy, sz); if (rx || ry || rz) g.applyMatrix4(_pm.makeRotationFromEuler(_pe.set(rx, ry, rz))); g.translate(x, y, z);
  if (PLOD) { g.computeBoundingSphere(); if (g.boundingSphere.radius < 0.0125) { g.userData.skip = true; } }
  const n = g.attributes.position.count, col = new Float32Array(n * 3), rm = new Float32Array(n * 2), R = HERO_RM[kind] || HERO_RM.cloth;
  // surface code for the people shader: 1-6 fabric patterns, 9 skin, 10 cloth grain, 11 denim twill, 12 knit, 13 hair
  let pt = SURF[kind] || 0, c2 = null;
  if (PPAT && color === PPAT.base && (kind === 'cloth' || kind === 'worn' || kind === 'denim')) { pt = PPAT.type; c2 = PPAT.c2; }
  else if (PPAT && PPAT.knit && color === PPAT.base) pt = 12;
  const pat = new Float32Array(n * 4); _pc2.set(c2 !== null ? c2 : 0);
  for (let k = 0; k < n; k++) { pat[k * 4] = pt; pat[k * 4 + 1] = _pc2.r; pat[k * 4 + 2] = _pc2.g; pat[k * 4 + 3] = _pc2.b; }
  g.setAttribute('pat', new THREE.BufferAttribute(pat, 4));
  if (PBT) { const bt = new Float32Array(n).fill(PBT); g.setAttribute('bt', new THREE.BufferAttribute(bt, 1)); }
  _hc.set(color); const p = g.attributes.position, nr = g.attributes.normal;
  for (let k = 0; k < n; k++) {
    let r = _hc.r, gg = _hc.g, b = _hc.b, ro = R[0];
    if (wear) {
      const X = p.getX(k), Y = p.getY(k), Z = p.getZ(k), nz = 0.5 + 0.45 * Math.sin(X * 19 + Y * 7 + 1.3) * Math.sin(Z * 17 + Y * 13) + 0.12 * Math.sin(Y * 38 + X * 27);
      if (kind === 'leather') { const s2 = clamp((nz - 0.6) * 1.8, 0, 1) * wear * 0.8, d = 0.88 + 0.2 * nz; r = lerp(r * d, 0.11, s2); gg = lerp(gg * d, 0.08, s2); b = lerp(b * d, 0.055, s2); ro = lerp(R[0], 0.7, s2); }
      else { const f = 1 + wear * (0.55 * Math.max(0, nr ? nr.getZ(k) : 0) + 0.35 * (nz - 0.5)); r *= f; gg *= f; b *= f * 1.04; }
    }
    col[k * 3] = r; col[k * 3 + 1] = gg; col[k * 3 + 2] = b; rm[k * 2] = ro; rm[k * 2 + 1] = R[1];
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('rm', new THREE.BufferAttribute(rm, 2));
  return g;
}
function mergeI(list) {
  list = list.filter(g => !g.userData.skip);
  let nv = 0, ni = 0; for (const g of list) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), rm = new Float32Array(nv * 2), pat = new Float32Array(nv * 4), bt = new Float32Array(nv), idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let vo = 0, io = 0;
  for (const g of list) {
    const n = g.attributes.position.count;
    pos.set(g.attributes.position.array, vo * 3); nor.set(g.attributes.normal.array, vo * 3); col.set(g.attributes.color.array, vo * 3); rm.set(g.attributes.rm.array, vo * 2); if (g.attributes.pat) pat.set(g.attributes.pat.array, vo * 4); if (g.attributes.bt) bt.set(g.attributes.bt.array, vo);
    if (g.index) { const a = g.index.array; for (let k = 0; k < a.length; k++) idx[io + k] = a[k] + vo; io += a.length; }
    else { for (let k = 0; k < n; k++) idx[io + k] = vo + k; io += n; }
    vo += n; g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3)); out.setAttribute('rm', new THREE.BufferAttribute(rm, 2)); out.setAttribute('pat', new THREE.BufferAttribute(pat, 4)); out.setAttribute('bt', new THREE.BufferAttribute(bt, 1));
  out.setIndex(new THREE.BufferAttribute(idx, 1)); out.computeBoundingSphere(); return out;
}
// ---------------- people material: patterns, fabric grain, hair strands, skin warmth, cloth sheen
const SURF = { skin: 9, cloth: 10, worn: 10, denim: 11, hair: 13, beard: 13 };
const _pc2 = new THREE.Color();
let PPAT = null, PBT = 0;   // PBT: bone tag for the face rig (see SK_FACE)
const PEOPLE_U = { uDay: { value: 1 } };
const peopleMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, envMapIntensity: 1.1, side: THREE.DoubleSide });
peopleMat.onBeforeCompile = sh => {
  sh.uniforms.uDay = PEOPLE_U.uDay;
  sh.vertexShader = 'attribute vec2 rm;\nattribute vec4 pat;\n#ifdef USE_SKINNING\nattribute vec3 pp;\n#endif\nvarying vec2 vRM;\nvarying vec4 vPat;\nvarying vec3 vPP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRM = rm; vPat = pat;\n#ifdef USE_SKINNING\nvPP = pp;\n#else\nvPP = position;\n#endif');
  sh.fragmentShader = `varying vec2 vRM;
varying vec4 vPat;
varying vec3 vPP;
uniform float uDay;
float pH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float pN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(pH(i), pH(i + vec2(1, 0)), f.x), mix(pH(i + vec2(0, 1)), pH(i + vec2(1, 1)), f.x), f.y); }
// a periodic pattern value that fades to its average once it gets finer than a pixel (no shimmer at distance)
float pAA(float v, float x, float avg) { return mix(avg, v, clamp(1.4 - fwidth(x) * 2.2, 0.0, 1.0)); }
` + sh.fragmentShader
    .replace('#include <color_fragment>', `#include <color_fragment>
      {
        int pt = int(vPat.x + 0.5);
        vec3 c2 = vPat.yzw;
        float u = atan(vPP.x, vPP.z) * 0.16, y = vPP.y;   // around the part / along it
        if (pt == 1) { float x = y * 24.0; float m = pAA(step(0.5, fract(x)), x, 0.5); diffuseColor.rgb = mix(diffuseColor.rgb, c2, m); }
        else if (pt == 2) { float a = y * 9.0, b = u * 9.0; float ba = pAA(step(0.62, fract(a)), a, 0.38), bb = pAA(step(0.62, fract(b)), b, 0.38);
          float la = pAA(step(0.93, fract(a * 2.0)), a * 2.0, 0.07), lb = pAA(step(0.93, fract(b * 2.0)), b * 2.0, 0.07);
          diffuseColor.rgb = mix(diffuseColor.rgb, c2, clamp(ba * 0.55 + bb * 0.55, 0.0, 0.85)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.9, 0.8), max(la, lb) * 0.35); }
        else if (pt == 3) { float x = u * 34.0; diffuseColor.rgb = mix(diffuseColor.rgb, c2, pAA(step(0.86, fract(x)), x, 0.14)); }
        else if (pt == 4) { float a = y * 16.0, b = u * 16.0; float m = pAA(step(0.5, fract(a)), a, 0.5) + pAA(step(0.5, fract(b)), b, 0.5); diffuseColor.rgb = mix(diffuseColor.rgb, c2, m * 0.45); }
        else if (pt == 5) { vec2 q = vec2(u, y) * 20.0; vec2 f = fract(q + vec2(step(1.0, mod(floor(q.y), 2.0)) * 0.5, 0.0)) - 0.5; float m = pAA(1.0 - smoothstep(0.2, 0.26, length(f)), q.x, 0.16); diffuseColor.rgb = mix(diffuseColor.rgb, c2, m); }
        else if (pt == 6) { vec2 q = vec2(u, y) * 7.0; float n1 = pN(q), n2 = pN(q * 1.7 + 9.3);
          diffuseColor.rgb = mix(diffuseColor.rgb, c2, step(0.55, n1)); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.55, step(0.62, n2) * 0.8); }
        // fabric grain
        if ((pt >= 1 && pt <= 6) || pt == 10) { float x = y * 700.0; diffuseColor.rgb *= 1.0 + pAA(pN(vec2(u, y) * 700.0) - 0.5, x, 0.0) * 0.09; }
        else if (pt == 11) { float x = (y + u) * 320.0; diffuseColor.rgb *= 1.0 + pAA(step(0.5, fract(x)) - 0.5, x, 0.0) * 0.12 + (pN(vec2(u, y) * 60.0) - 0.5) * 0.08; }
        else if (pt == 12) { float x = u * 260.0; diffuseColor.rgb *= 1.0 + pAA(sin(x * 6.2831) * 0.5, x, 0.0) * 0.12; }
        else if (pt == 13) { float x = u * 520.0 + pN(vec2(u * 40.0, y * 8.0)) * 6.0; diffuseColor.rgb *= 1.0 + pAA(sin(x) * 0.5, u * 520.0, 0.0) * 0.22; }
      }`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vRM.x;')
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vRM.y;')
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {
        int pt = int(vPat.x + 0.5);
        float rim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.5);
        if (pt == 9) totalEmissiveRadiance += diffuseColor.rgb * (vec3(0.075, 0.03, 0.02) + rim * vec3(0.12, 0.07, 0.06)) * uDay;   // light scattering in skin
        else if (pt >= 1 && pt <= 12) totalEmissiveRadiance += diffuseColor.rgb * rim * 0.09 * uDay;                               // soft fabric sheen
        else if (pt == 13) totalEmissiveRadiance += diffuseColor.rgb * rim * 0.12 * uDay;
      }`);
};
peopleMat.customProgramCacheKey = () => 'people3';
// ---------------------------------------------------------------- palettes
const SKINS2 = [0xf6d5bd, 0xf1c9a5, 0xeabd9b, 0xe0ac86, 0xd8a47f, 0xc68a5e, 0xb07a55, 0x9a6643, 0x8a5a3c, 0x6e4530, 0x5c3a26, 0x47301f];
const HAIRS2 = [0x15110e, 0x15110e, 0x221812, 0x3a2516, 0x3a2516, 0x5a3a22, 0x6a4a2a, 0x8a5a2a, 0xb98a4a, 0xd8b878, 0x8a3b1e, 0xa8481e];
const RARE_HAIR = [0xd85a9a, 0x4a7ad8, 0x7a4ad8, 0x2ab89a, 0xe8e8e8];
const CASUAL = [0xd94040, 0x3b6fd1, 0xe8e8e8, 0x2f2f2f, 0x4fa36a, 0xe6b13a, 0x8a4fc4, 0xe07a3a, 0x3ab3c4, 0xc44f84, 0x777777, 0x99582f, 0xf5f5f5, 0x1f3f75, 0x2a6b5a, 0xb8a07a, 0x6b2a3a, 0x9ab0c8, 0xf0d8a0, 0x4a4a5a];
const MUTED = [0x2a2d33, 0x3b4a5c, 0x5a3a22, 0x6b6b5a, 0x1f3a2a, 0xc9b28a, 0x4a3a52, 0x2b3a4a, 0x7a2a2a, 0x8a8478, 0x1a1a1a, 0x3a3f2a];
const DENIM = [0x2c3e66, 0x34507a, 0x3d5a8a, 0x22304a, 0x4a6a9a, 0x1f2633, 0x5a6a7a];
const TROUSERS = [0x22252b, 0x2b2b2b, 0x3d3d48, 0x1f2a3a, 0x4a4a4a, 0x5a4a3a];
const CHINOS = [0xb8a07a, 0x8a7a5a, 0x6b6b5a, 0x3a4a5a, 0x7a5a3a, 0xc8b89a];
const DRESS = [0x8a1f2a, 0x1f3f75, 0x2a6b5a, 0x1a1a1a, 0xe07a8a, 0xf0d8a0, 0x6a3a8a, 0xd94040, 0x3ab3c4, 0xe6b13a];
const SNEAK = [0xf5f5f5, 0xf5f5f5, 0x1a1a1a, 0x2a4a8a, 0xd94040, 0x777777, 0xe8e0d0];
// ---------------------------------------------------------------- a random person
function randomCivLook2() {
  const R = Math.random, f = R() < 0.48, age = R() < 0.2 ? 'old' : R() < 0.3 ? 'young' : 'adult';
  const o = { v2: true, glb: true, female: f, age, skin: pick(SKINS2) };
  o.bodyT = R() < 0.18 ? 'heavy' : R() < 0.3 ? 'slim' : 'avg';
  o.build = (f ? rand(0.92, 1.01) : rand(0.97, 1.07)) * (age === 'old' ? 0.97 : 1);
  o.hair = age === 'old' ? pick([0x9a9a9a, 0xc8c8c8, 0xe0e0e0, 0x7a7a7a]) : R() < 0.03 ? pick(RARE_HAIR) : pick(HAIRS2);
  o.eyes = pick([0x3a2614, 0x3a2614, 0x2a1a10, 0x5a3a1a, 0x4a6a8a, 0x3a6a4a, 0x6a7a8a]);
  o.face = [rand(-1, 1), rand(-1, 1), rand(-1, 1)];
  // outfit archetype
  const arch = pick(age === 'old' ? ['elder', 'elder', 'smart', 'casual', 'coat'] : f ? ['casual', 'casual', 'dress', 'smart', 'business', 'hoodie', 'sporty', 'summer', 'coat', 'puffer', 'jacket', 'student'] : ['casual', 'casual', 'hoodie', 'smart', 'business', 'sporty', 'summer', 'worker', 'jacket', 'puffer', 'coat', 'student']);
  o.arch = arch;
  const set = (k, v) => { o[k] = v; };
  if (arch === 'casual') { set('top', pick(['tee', 'tee', 'longtee', 'polo', 'sweater'])); set('shirt', pick(CASUAL)); set('bottom', pick(['jeans', 'jeans', 'chinos', f ? 'skirt' : 'jeans'])); set('shoeT', pick(['sneaker', 'sneaker', 'boot'])); if (R() < 0.3) set('print', pick(CASUAL)); }
  else if (arch === 'hoodie') { set('top', 'hoodie'); set('shirt', pick(MUTED.concat(CASUAL))); set('bottom', pick(['jeans', 'joggers'])); set('shoeT', 'sneaker'); }
  else if (arch === 'smart') { set('top', pick(['shirt', 'shirt', f ? 'blouse' : 'polo'])); set('shirt', pick([0xf2f2f2, 0xdfe8f2, 0xe8d8e8, 0x9ab0c8, 0xf0e8d8, 0x2b3a4a])); set('bottom', pick(['chinos', 'trousers', f ? 'skirt' : 'chinos'])); set('shoeT', f ? pick(['heel', 'flat', 'boot']) : pick(['dress', 'boot', 'sneaker'])); if (R() < 0.4) set('outer', pick(['cardigan', 'jacket'])); }
  else if (arch === 'business') { set('top', f ? 'blouse' : 'shirt'); set('shirt', pick([0xf2f2f2, 0xdfe8f2, 0xf5f0e8])); set('outer', 'blazer'); set('outerC', pick([0x22252b, 0x1f2a3a, 0x3d3d48, 0x2b2b2b, 0x4a3a2a])); set('bottom', f ? pick(['skirt', 'trousers']) : 'trousers'); o.pants = o.outerC; set('shoeT', f ? 'heel' : 'dress'); if (!f && R() < 0.75) set('tie', pick([0x8a1f2a, 0x1f3f75, 0x2a2a2a, 0x6a3a8a, 0x2a6b5a])); if (R() < 0.35) set('prop', 'briefcase'); }
  else if (arch === 'dress') { set('top', 'dress'); set('shirt', pick(DRESS)); set('bottom', 'dress'); set('shoeT', pick(['heel', 'flat', 'sandal'])); if (R() < 0.4) set('outer', pick(['jacket', 'cardigan'])); }
  else if (arch === 'sporty') { set('top', pick(['sports', 'tank', 'tee'])); set('shirt', pick(CASUAL)); set('bottom', f ? pick(['leggings', 'shorts']) : pick(['shorts', 'joggers'])); set('shoeT', 'runner'); o.jog = R() < 0.6; if (R() < 0.5) o.headphones = pick([0x1a1a1a, 0xf2f2f2, 0xd94040]); if (R() < 0.3) o.headband = pick(CASUAL); }
  else if (arch === 'summer') { set('top', pick(['tee', 'tank', 'polo'])); set('shirt', pick(CASUAL)); set('bottom', pick(['shorts', 'shorts', f ? 'skirt' : 'chinos'])); set('shoeT', pick(['sandal', 'sneaker'])); if (R() < 0.5) o.shades = true; if (R() < 0.25) { o.cap = true; o.capColor = pick(CASUAL); } }
  else if (arch === 'worker') { set('top', pick(['tee', 'longtee'])); set('shirt', pick([0x5a5a5a, 0x2b3a4a, 0x8a6a3a])); set('outer', 'vest'); set('outerC', pick([0xe6e21a, 0xff7a1a])); set('bottom', 'workpants'); set('shoeT', 'boot'); if (R() < 0.4) o.hardhat = pick([0xf2f2f2, 0xe6c21a]); }
  else if (arch === 'jacket') { set('top', pick(['tee', 'longtee', 'sweater'])); set('shirt', pick(CASUAL)); set('outer', pick(['leather', 'denim', 'bomber', 'jacket'])); set('bottom', pick(['jeans', 'jeans', 'chinos', 'trousers'])); set('shoeT', pick(['boot', 'sneaker'])); }
  else if (arch === 'puffer') { set('top', 'longtee'); set('shirt', pick(MUTED)); set('outer', 'puffer'); set('outerC', pick([0x1a1a1a, 0x2a3a5a, 0x8a1f2a, 0x2a5a3a, 0xe6b13a, 0xf2f2f2, 0x5a5a5a])); set('bottom', pick(['jeans', 'joggers', f ? 'leggings' : 'jeans'])); set('shoeT', pick(['sneaker', 'boot'])); if (R() < 0.5) o.beanie = pick(MUTED.concat(CASUAL)); }
  else if (arch === 'coat') { set('top', pick(['sweater', 'shirt'])); set('shirt', pick(MUTED)); set('outer', 'coat'); set('outerC', pick([0x5a4a3a, 0x2a2d33, 0x8a7a5a, 0x3b4a5c, 0x6a2a2a, 0xc9b28a])); set('bottom', pick(['trousers', 'jeans', f ? 'skirt' : 'trousers'])); set('shoeT', pick(['boot', 'dress', f ? 'heel' : 'boot'])); if (R() < 0.4) o.scarf = pick(CASUAL.concat(MUTED)); }
  else if (arch === 'student') { set('top', pick(['hoodie', 'tee', 'sweater'])); set('shirt', pick(CASUAL)); set('bottom', pick(['jeans', 'joggers', f ? 'skirt' : 'jeans'])); set('shoeT', 'sneaker'); o.backpack = pick(CASUAL.concat(MUTED)); if (R() < 0.35) o.headphones = pick([0x1a1a1a, 0xf2f2f2]); }
  else if (arch === 'elder') { set('top', pick(['shirt', 'sweater', 'polo'])); set('shirt', pick([0x9ab0c8, 0xc8b89a, 0x8a7a6a, 0xe8e0d0, 0x6a8a7a, 0xa08aa8])); set('outer', pick(['cardigan', 'cardigan', 'coat', null])); set('outerC', pick([0x6a5a4a, 0x8a7a6a, 0x4a5a6a, 0x5a3a3a])); set('bottom', f ? pick(['skirt', 'trousers']) : pick(['trousers', 'chinos'])); set('shoeT', pick(['dress', 'flat', 'sneaker'])); if (R() < 0.55) o.glasses = pick([0x2a2a2a, 0x8a6a3a, 0xb0b0b0]); if (!f && R() < 0.3) o.hat = pick([0x5a4a3a, 0x2a2d33, 0x8a7a5a]); }
  // fabric pattern on the top, the bottom or a flannel jacket
  { const r = R(), T = o.top, c = c0 => { let k = pick(c0); for (let n = 0; n < 6 && k === o.shirt; n++) k = pick(c0); return k; };
    const P = (type, c2, on = 'top') => { o.pat = [type, c2, on]; };
    if (T === 'tee' || T === 'longtee' || T === 'tank') { if (r < 0.2) P(1, c(CASUAL.concat([0xf5f5f5, 0x1a1a1a]))); else if (r < 0.26) P(5, c([0xf5f5f5, 0x1a1a1a, 0xe6b13a])); else if (r < 0.3) P(6, pick([0x4a5a32, 0x6b5a3a, 0x2f3a2a])); }
    else if (T === 'polo') { if (r < 0.18) P(1, c(CASUAL)); }
    else if (T === 'shirt' || T === 'blouse') { if (o.arch === 'business') { if (r < 0.35) P(3, mixC(o.shirt, 0x1f3f75, 0.35)); } else if (r < 0.28) P(4, c([0x2a4a8a, 0xb83a3a, 0x2a6b5a, 0x3a3a3a])); else if (r < 0.5) P(2, c([0xb83a3a, 0x1f3f75, 0x2a5a3a, 0x3a2a1a, 0xe6b13a])); }
    else if (T === 'sweater') { if (r < 0.22) P(1, c(MUTED.concat(CASUAL))); }
    else if (T === 'hoodie') { if (r < 0.1) P(6, pick([0x4a5a32, 0x3a3a3a, 0x6b5a3a])); }
    else if (T === 'dress') { if (r < 0.3) P(5, c([0xf5f5f5, 0x1a1a1a, 0xe6b13a, 0xe07a8a])); else if (r < 0.48) P(1, c([0xf5f5f5, 0x1a1a1a, 0x1f3f75])); else if (r < 0.58) P(4, c([0xf5f5f5, 0x1a1a1a])); }
    if (!o.pat && o.bottom === 'skirt' && R() < 0.2) o.pat = [2, pick([0x1a1a1a, 0x1f3f75, 0xb83a3a, 0x2a5a3a]), 'bottom'];
    if (!o.pat && o.outer === 'jacket' && o.arch === 'jacket' && R() < 0.4) { o.pat = [2, 0x1a1a1a, 'outer']; o.outerC = pick([0xb83a3a, 0x2a5a3a, 0x1f3f75, 0x8a6a3a]); }   // flannel
    if (T === 'sweater' || o.outer === 'cardigan') o.knit = true;
  }
  if (!o.outerC) o.outerC = o.outer === 'leather' ? pick([0x1a1a1a, 0x3a2416, 0x5a3a22]) : o.outer === 'denim' ? pick(DENIM) : pick(MUTED);
  if (!o.pants) o.pants = o.bottom === 'jeans' ? pick(DENIM) : o.bottom === 'chinos' ? pick(CHINOS) : o.bottom === 'joggers' ? pick([0x4a4a4a, 0x2a2a2a, 0x2a3a5a, 0x777777]) : o.bottom === 'leggings' ? pick([0x1a1a1a, 0x2a2a3a, 0x3a2a4a]) : o.bottom === 'workpants' ? pick([0x3a3f2a, 0x2b3a4a, 0x4a4a4a]) : o.bottom === 'shorts' ? pick(DENIM.concat(CHINOS, CASUAL)) : o.bottom === 'skirt' ? pick(DRESS.concat(MUTED)) : pick(TROUSERS);
  o.shoes = o.shoeT === 'sneaker' || o.shoeT === 'runner' ? pick(SNEAK) : o.shoeT === 'heel' ? pick([0x1a1a1a, 0x8a1f2a, 0xc9b28a, 0xe8d8c8]) : o.shoeT === 'boot' ? pick([0x3a2416, 0x1a1a1a, 0x6a4a2a, 0x8a6a4a]) : pick([0x1a1a1a, 0x3a2416, 0x5a3a22]);
  if ((o.bottom === 'skirt' || o.bottom === 'dress') && R() < 0.35) o.tights = pick([0x1a1a1a, 0x2a2018]);
  // hair & face
  const fs = ['long', 'long', 'wavy', 'pony', 'bun', 'bob', 'pixie', 'curly', 'braids', 'afro', 'short'], ms = ['short', 'short', 'crew', 'fade', 'buzz', 'quiff', 'slick', 'curly', 'messy', 'afro', 'manbun', 'bald'];
  o.hairStyle = age === 'old' ? (f ? pick(['bob', 'bun', 'short', 'curly']) : pick(['short', 'bald', 'balding', 'slick'])) : pick(f ? fs : ms);
  if (!f && age !== 'young' && R() < 0.38) o.facial = pick(['stubble', 'stubble', 'beard', 'goatee', 'moustache', 'full']);
  if (f && R() < 0.5) o.lips = pick([0xa8434a, 0xc0505a, 0x8a3a4a, 0xd06a70, 0x9a4a4a]);
  if (f && R() < 0.45) o.earrings = pick([0xd8c070, 0xd0d0d0]);
  if (!o.cap && !o.beanie && !o.hat && !o.hardhat && R() < 0.07) { o.cap = true; o.capColor = pick(CASUAL); }
  if (!o.shades && !o.glasses && R() < 0.12) o.glasses = pick([0x1a1a1a, 0x3a2416, 0x8a6a3a]);
  if (!o.shades && R() < 0.06) o.shades = true;
  if (R() < 0.3) o.watch = pick([0xc9c9c9, 0xd8c070, 0x1a1a1a]);
  if (f && R() < 0.2) o.necklace = pick([0xd8c070, 0xd0d0d0]);
  // what they carry and how they walk
  if (!o.prop && !o.jog) { const r = R(); o.prop = r < 0.14 ? 'phone' : r < 0.22 ? 'coffee' : r < 0.3 ? 'shopbag' : r < 0.36 && f ? 'handbag' : null; }
  if (!o.backpack && !o.prop && R() < 0.12) o.bag = pick([0x3a2416, 0x1a1a1a, 0x5a3a22, 0x8a1f2a, 0x2a3a5a]);
  o.gait = o.jog ? 'jog' : age === 'old' ? 'elder' : o.prop === 'phone' ? 'phone' : R() < 0.18 ? 'pockets' : R() < 0.35 ? 'brisk' : 'normal';
  return o;
}
// ---------------------------------------------------------------- normalise old-style looks (cops, gangs, cast)
function patOf(o) {
  if (!o || !o.pat) return o && o.knit ? { type: 0, base: o.outer === 'cardigan' ? o.outerC : o.shirt, knit: true } : null;
  const [type, c2, on] = o.pat, base = on === 'bottom' ? o.pants : on === 'outer' ? o.outerC : o.shirt;
  return { type, c2, base, knit: false };
}
function normLook(o) {
  if (o.v2) return o;
  const n = Object.assign({}, o);
  const short = o.sleeves !== undefined && o.sleeves === o.skin;
  n.top = o.badge ? 'uniform' : short ? 'tee' : 'longtee';
  if (o.jacket !== undefined) { n.outer = 'jacket'; n.outerC = o.jacket; }
  n.bottom = o.skirt ? 'skirt' : o.shorts ? 'shorts' : 'trousers';
  n.shoeT = o.shoes === 0xf2f2f2 ? 'sneaker' : 'dress';
  n.shoes = o.shoes !== undefined ? o.shoes : 0x151515;
  if (o.beard) n.facial = 'full'; else if (o.stubble) n.facial = 'stubble';
  n.hair = o.hair !== undefined ? o.hair : 0x1a1410;
  n.eyes = 0x3a2614; n.face = [0, 0, 0];
  n.bodyT = (o.build || 1) > 1.05 ? 'heavy' : 'avg';
  return n;
}
// ---------------------------------------------------------------- geometry
const PEOPLE_CACHE = new Map();
function buildPeopleGeos(o0, lod = false) {
  const key = (lod ? 'L' : 'H') + JSON.stringify(o0); let G = PEOPLE_CACHE.get(key); if (G) return G;
  PLOD = lod; PPAT = patOf(o0); try { G = buildPeopleGeos2(o0, lod); } finally { PLOD = false; PPAT = null; PBT = 0; }
  if (PEOPLE_CACHE.size > 160) { for (const [k, old] of PEOPLE_CACHE) { if (PEOPLE_CACHE.size <= 110) break; PEOPLE_CACHE.delete(k); if (old.skinGeo) old.skinGeo.dispose(); } }   // free GPU buffers (re-uploaded if still in use)
  PEOPLE_CACHE.set(key, G); return G;
}
function buildPeopleGeos2(o0, lod) {
  let G;
  const o = normLook(o0), P = PL, f = !!o.female, skin = o.skin, hair = o.hair, top = o.shirt !== undefined ? o.shirt : 0x777777, pants = o.pants !== undefined ? o.pants : 0x2b2b2b;
  const heavy = o.bodyT === 'heavy', slim = o.bodyT === 'slim', old = o.age === 'old';
  const W = heavy ? 1.12 : slim ? 0.93 : 1;
  const B = f ? { sh: 0.168, chest: 0.162, waist: 0.122, hip: 0.182 } : { sh: 0.196, chest: 0.182, waist: 0.152, hip: 0.162 };
  B.sh *= Math.sqrt(W); B.chest *= W; B.waist *= heavy ? 1.32 : W; B.hip *= heavy ? 1.12 : W;
  const sw = (f ? 0.88 : 1) * (heavy ? 1.05 : slim ? 0.97 : 1), hw = (f ? 1.08 : 1) * (heavy ? 1.1 : 1);
  const outer = o.outer, oc = o.outerC !== undefined ? o.outerC : 0x2a2d33, isDress = o.bottom === 'dress';
  const topT = o.top || 'tee';
  const legC = o.bottom === 'shorts' || o.bottom === 'skirt' || isDress ? (o.tights !== undefined ? o.tights : skin) : pants;
  const legKind = legC === skin ? 'skin' : o.bottom === 'jeans' ? 'denim' : o.bottom === 'leggings' ? 'worn' : 'cloth';
  const wear = o.bottom === 'jeans' ? 0.75 : 0;
  // sleeve style
  const longSleeve = !!outer && outer !== 'vest' || ['longtee', 'shirt', 'hoodie', 'sweater', 'blouse', 'uniform'].includes(topT) || (o.sleeves !== undefined && o.sleeves !== skin && o.sleeves !== top);
  const sleeveC = outer && outer !== 'vest' ? oc : (o.sleeves !== undefined && o.sleeves !== skin ? o.sleeves : top);
  const sleeveKind = outer === 'leather' ? 'leather' : outer === 'denim' ? 'denim' : 'cloth';
  const bare = topT === 'tank';
  // ---------------- torso (body space)
  const T = [];
  const tprof = [[1.0, B.waist * 0.98], [1.07, B.waist], [1.15, lerp(B.waist, B.chest, 0.5)], [1.25, B.chest], [1.34, B.chest * 1.03], [1.41, B.sh], [1.455, B.sh * 0.9], [1.49, B.sh * 0.55], [1.505, 0.075]];
  const torsoC = isDress ? top : topT === 'uniform' ? top : top;
  T.push(hq(profGeo(tprof, 22), torsoC, 'cloth', 0, 0, 0, 0, 0, 0, 1, 1, f ? 0.66 : 0.62));
  if (f) for (const s of [-1, 1]) T.push(hq(P.sph(0.054, 14, 10), torsoC, 'cloth', s * 0.056, 1.31, 0.05, 0.25, 0, 0, 1.08, 0.88, 0.74));
  if (heavy) T.push(hq(P.sph(0.15, 14, 10), torsoC, 'cloth', 0, 1.11, 0.04, 0, 0, 0, 1.05, 0.9, 0.75));
  for (const s of [-1, 1]) T.push(hq(P.sph(0.06, 14, 10), bare ? skin : torsoC, bare ? 'skin' : 'cloth', s * 0.19 * sw, 1.43, -0.008, 0, 0, s * 0.35, 1.15, 0.78, 0.9));   // shoulders
  T.push(hq(P.cyl(0.055, 0.064, 0.12, 14), skin, 'skin', 0, 1.53, 0.0));                                                                                   // neck
  if (bare) { for (const s of [-1, 1]) T.push(hq(P.box(0.035, 0.02, 0.1), torsoC, 'cloth', s * 0.1, 1.48, 0, 0, 0, s * -0.2)); }
  // top details
  const neckRing = c => T.push(hq(TOR(0.066, 0.012, 6, 18), c, 'cloth', 0, 1.488, 0.008, Math.PI / 2 - 0.15));
  if (topT === 'tee' || topT === 'longtee' || topT === 'sports' || topT === 'dress') neckRing(shade(torsoC, 0.85));
  if (o.print !== undefined && (topT === 'tee' || topT === 'longtee')) { T.push(hq(P.box(0.11, 0.08, 0.01), o.print, 'cloth', 0, 1.3, B.chest * 0.66 + (f ? 0.03 : 0.004))); T.push(hq(P.box(0.06, 0.02, 0.012), shade(o.print, 0.6), 'cloth', 0, 1.32, B.chest * 0.66 + (f ? 0.031 : 0.006))); }
  if (topT === 'polo' || topT === 'shirt' || topT === 'blouse' || topT === 'uniform') {
    for (const s of [-1, 1]) T.push(hq(P.box(0.06, 0.035, 0.012), shade(torsoC, 0.95), 'cloth', s * 0.04, 1.478, 0.06, -0.5, s * 0.5, s * -0.5));        // collar points
    T.push(hq(TOR(0.064, 0.014, 6, 18, Math.PI * 1.4), shade(torsoC, 0.93), 'cloth', 0, 1.49, -0.004, Math.PI / 2, 0, Math.PI * 0.8));
    for (let k = 0; k < (topT === 'polo' ? 2 : 5); k++) T.push(hq(P.sph(0.005, 5, 4), topT === 'uniform' ? 0xd8c070 : 0xe8e8e8, 'metal', 0, 1.43 - k * 0.075, B.chest * 0.64 + (f ? 0.035 : 0.006) - (k > 2 ? 0.01 : 0)));
    if (topT === 'shirt' && !o.tie) T.push(hq(P.box(0.05, 0.05, 0.008), shade(torsoC, 0.93), 'cloth', 0.07, 1.33, B.chest * 0.62 + 0.004));
  }
  if (o.tie !== undefined) { T.push(hq(P.box(0.03, 0.026, 0.018), o.tie, 'cloth', 0, 1.465, 0.07)); T.push(hq(P.box(0.042, 0.34, 0.01), o.tie, 'cloth', 0, 1.29, B.chest * 0.64 + 0.012, -0.08)); }
  if (topT === 'hoodie') {
    T.push(hq(TOR(0.1, 0.04, 8, 18, Math.PI * 1.3), torsoC, 'cloth', 0, 1.48, -0.03, Math.PI / 2 - 0.3, 0, Math.PI * 0.85));         // hood down
    for (const s of [-1, 1]) T.push(hq(P.cyl(0.004, 0.004, 0.13, 4), 0xeeeeee, 'cloth', s * 0.03, 1.4, B.chest * 0.64));
    T.push(hq(P.box(0.15, 0.075, 0.012), shade(torsoC, 0.92), 'cloth', 0, 1.12, B.waist * 0.62 + 0.004));                                                     // pouch pocket
    T.push(hq(P.cyl(B.waist * 1.04, B.waist * 1.04, 0.05, 20), shade(torsoC, 0.85), 'cloth', 0, 1.02, 0, 0, 0, 0, 1, 1, 0.66));                       // ribbed hem
  }
  if (topT === 'sweater') { neckRing(shade(torsoC, 0.8)); T.push(hq(P.cyl(B.waist * 1.03, B.waist * 1.03, 0.045, 20), shade(torsoC, 0.82), 'cloth', 0, 1.02, 0, 0, 0, 0, 1, 1, 0.66)); }
  if (topT === 'sports') { T.push(hq(P.box(0.006, 0.3, 0.006), 0xcccccc, 'metal', 0, 1.3, B.chest * 0.64 + (f ? 0.03 : 0.006))); for (const s of [-1, 1]) T.push(hq(P.box(0.015, 0.36, 0.01), 0xf2f2f2, 'cloth', s * B.chest * 0.98, 1.25, 0, 0, 0, 0, 1, 1, 1)); }
  if (topT === 'uniform') {
    if (o.badge) T.push(hq(P.box(0.045, 0.055, 0.012), 0xe0c04a, 'metal', 0.085, 1.36, B.chest * 0.62 + 0.006));
    T.push(hq(P.box(0.04, 0.07, 0.025), 0x1a1a1a, 'rubber', -0.12, 1.42, 0.05, 0, 0, 0.3));                                                               // shoulder radio
    for (const s of [-1, 1]) T.push(hq(P.box(0.05, 0.012, 0.09), shade(torsoC, 0.8), 'cloth', s * 0.15, 1.49, 0, 0, 0, s * -0.12));                   // epaulettes
  }
  // outerwear
  if (outer === 'jacket' || outer === 'blazer' || outer === 'leather' || outer === 'denim' || outer === 'bomber' || outer === 'cardigan' || outer === 'coat' || outer === 'vest') {
    const k = outer === 'leather' ? 'leather' : outer === 'denim' ? 'denim' : 'cloth', gap = outer === 'blazer' ? 0.95 : outer === 'vest' ? 1.1 : 0.8;
    const shellG = new THREE.LatheGeometry([[1.03, B.waist * 1.12], [1.15, lerp(B.waist, B.chest, 0.5) * 1.12], [1.26, B.chest * 1.1], [1.36, B.chest * 1.1], [1.415, B.sh * 1.05], [1.46, B.sh * 0.88], [1.495, B.sh * 0.55]].map(([y, r]) => new PV2(r, y)), PLOD ? 13 : 26, gap / 2, Math.PI * 2 - gap);
    T.push(hq(shellG, oc, k, 0, 0, 0, 0, 0, 0, 1, 1, f ? 0.7 : 0.66, outer === 'leather' || outer === 'denim' ? 0.6 : 0));
    if (outer !== 'vest') for (const s of [-1, 1]) T.push(hq(P.sph(0.064, 14, 10), oc, k, s * 0.188 * sw, 1.425, -0.008, 0, 0, s * 0.45, 1.05, 0.72, 0.92));
    if (outer === 'blazer' || outer === 'coat' || outer === 'jacket' || outer === 'leather') for (const s of [-1, 1]) T.push(hq(P.box(0.055, 0.2, 0.012), shade(oc, 0.92), k, s * 0.07, 1.38, B.chest * 0.66 + (f ? 0.04 : 0.012), -0.08, s * 0.35, s * -0.38));   // lapels
    if (outer === 'blazer') { T.push(hq(P.sph(0.008, 6, 4), 0x2a2a2a, 'cloth', -0.05, 1.13, B.waist * 0.75 + 0.01)); T.push(hq(P.box(0.06, 0.012, 0.03), shade(oc, 0.85), 'cloth', 0.12, 1.36, 0.09, 0, 0.6, 0)); }
    if (outer === 'leather') { T.push(hq(P.box(0.005, 0.3, 0.005), 0xc0c0c0, 'metal', -0.07, 1.24, B.chest * 0.64)); T.push(hq(P.box(0.005, 0.09, 0.005), 0xc0c0c0, 'metal', 0.12, 1.31, 0.09, 0, 0.6, -0.5)); }
    if (outer === 'bomber' || outer === 'denim') T.push(hq(CYL(B.waist * 1.14, B.waist * 1.14, 0.05, 22, 1, true, 0.4, Math.PI * 2 - 0.8), shade(oc, 0.8), k, 0, 1.04, 0, 0, 0, 0, 1, 1, 0.7));
    if (outer === 'bomber' || outer === 'denim') T.push(hq(TOR(0.085, 0.02, 6, 16, Math.PI * 1.5), shade(oc, 0.85), k, 0, 1.49, -0.01, Math.PI / 2, 0, Math.PI * 0.75));
    if (outer === 'cardigan') for (let k2 = 0; k2 < 4; k2++) T.push(hq(P.sph(0.0065, 5, 4), 0xd8c8a8, 'cloth', 0.055, 1.38 - k2 * 0.08, B.chest * 0.64 + 0.01));
    if (outer === 'vest') { for (const y of [1.15, 1.3]) T.push(hq(CYL(B.chest * 1.09, B.chest * 1.09, 0.025, 26, 1, true, gap / 2, Math.PI * 2 - gap), 0xd8dde2, 'metal', 0, y, 0, 0, 0, 0, 1, 1, f ? 0.71 : 0.67)); }
  }
  if (outer === 'puffer') {
    T.push(hq(profGeo(tprof.map(([y, r]) => [y, r * 1.14 + 0.01]), 22), oc, 'worn', 0, 0, 0, 0, 0, 0, 1, 1, 0.7));
    for (let y = 1.06; y < 1.44; y += 0.075) T.push(hq(TOR(lerp(B.waist, B.chest, clamp((y - 1.0) / 0.25, 0, 1)) * 1.13 + 0.004, 0.007, 4, 26), shade(oc, 0.82), 'worn', 0, y, 0, Math.PI / 2, 0, 0, 1, 0.68, 1));
    T.push(hq(P.cyl(0.08, 0.09, 0.08, 16), oc, 'worn', 0, 1.5, 0)); T.push(hq(P.box(0.005, 0.34, 0.005), 0xb0b0b0, 'metal', 0, 1.27, B.chest * 0.8 + 0.02));
    for (const s of [-1, 1]) T.push(hq(P.sph(0.07, 14, 10), oc, 'worn', s * 0.186 * sw, 1.425, -0.008, 0, 0, s * 0.45, 1.0, 0.76, 0.95));
  }
  if (o.scarf !== undefined) { T.push(hq(TOR(0.07, 0.03, 8, 18), o.scarf, 'cloth', 0, 1.5, 0.005, Math.PI / 2 - 0.1)); T.push(hq(P.box(0.06, 0.22, 0.025), o.scarf, 'cloth', 0.03, 1.36, B.chest * 0.66 + (f ? 0.04 : 0.02), -0.1, 0, 0.08)); }
  if (o.necklace !== undefined) T.push(hq(TOR(0.068, 0.004, 4, 20), o.necklace, 'metal', 0, 1.47, 0.03, Math.PI / 2 - 0.5));
  if (o.backpack !== undefined) {
    const bp = o.backpack; T.push(hq(P.box(0.28, 0.36, 0.13), bp, 'worn', 0, 1.24, -B.chest * 0.66 - 0.08)); T.push(hq(P.box(0.22, 0.14, 0.05), shade(bp, 0.85), 'worn', 0, 1.14, -B.chest * 0.66 - 0.16));
    for (const s of [-1, 1]) T.push(hq(P.box(0.035, 0.3, 0.025), shade(bp, 0.7), 'worn', s * 0.1, 1.3, B.chest * 0.42 + 0.02, 0.15, 0, 0));
  }
  if (o.bag !== undefined) { T.push(hq(P.box(0.02, 0.62, 0.012), shade(o.bag, 0.8), 'leather', 0.02, 1.25, B.chest * 0.66 + (f ? 0.04 : 0.015), 0, 0, 0.62)); T.push(hq(P.box(0.06, 0.22, 0.18), o.bag, 'leather', -B.waist - 0.04, 1.02, 0.02)); }
  // belt (body space)
  const beltOn = ['jeans', 'chinos', 'trousers', 'workpants'].includes(o.bottom) && !outer && ['tee', 'polo', 'shirt', 'tank', 'blouse'].includes(topT) || o.belt !== undefined;
  // ---------------- pelvis (hips group)
  const H = [];
  const hipC = isDress ? top : pants;
  H.push(hq(profGeo([[0.84, 0.04], [0.865, B.hip * 0.74], [0.93, B.hip * 0.98], [1.0, B.hip * 0.96], [1.06, B.waist * 1.0]], 20, false), hipC, o.bottom === 'jeans' ? 'denim' : 'cloth', 0, 0, 0, 0, 0, 0, 1, 1, 0.62, wear));
  if (beltOn) { H.push(hq(P.cyl(B.waist * 1.02, B.waist * 1.02, 0.04, 20), o.belt !== undefined ? o.belt : pick([0x1a1a1a, 0x3a2416, 0x5a3a22]), 'leather', 0, 1.035, 0, 0, 0, 0, 1, 1, 0.67)); H.push(hq(P.box(0.04, 0.032, 0.012), 0xb8b8b8, 'metal', 0, 1.035, B.waist * 0.68 + 0.004)); }
  if (o.badge && o.belt !== undefined) { H.push(hq(P.box(0.055, 0.11, 0.06), 0x111111, 'leather', 0.16, 0.97, 0.02)); H.push(hq(P.box(0.04, 0.07, 0.04), 0x1a1a1a, 'leather', -0.15, 0.99, 0.03)); }
  if (o.bottom === 'skirt') H.push(hq(profGeo([[0.6, B.hip * 1.42], [0.75, B.hip * 1.22], [0.9, B.hip * 1.06], [1.06, B.waist * 1.02]], 24), pants, 'cloth', 0, 0, 0, 0, 0, 0, 1, 1, 0.78));
  if (isDress) H.push(hq(profGeo([[0.5, B.hip * 1.6], [0.66, B.hip * 1.35], [0.85, B.hip * 1.1], [1.06, B.waist * 1.0]], 24), top, 'cloth', 0, 0, 0, 0, 0, 0, 1, 1, 0.8));
  if (outer === 'coat') H.push(hq(CYL(B.waist * 1.14, B.hip * 1.4, 0.46, 24, 3, true, 0.35, Math.PI * 2 - 0.7), oc, 'cloth', 0, 0.83, 0, 0, 0, 0, 1, 1, 0.78));
  // ---------------- head (head-group space)
  const Hd = [], fc = o.face || [0, 0, 0], eyeC = o.eyes || 0x3a2614;
  const ageShade = old ? 0.95 : 1, skinH = shade(skin, ageShade);
  PBT = 8;   // jaw zone: weighted to the jaw by position (see skinWeights)
  Hd.push(hq(P.sph(0.106, 22, 16), skinH, 'skin', 0, 0.122, 0, 0, 0, 0, 0.92, 1.1, 1.0));
  Hd.push(hq(P.sph(0.079, 16, 12), skinH, 'skin', 0, 0.064, 0.024, 0, 0, 0, (f ? 0.93 : 1.07) + fc[0] * 0.03, f ? 0.78 : 0.82, 1.0));               // jaw / chin
  PBT = 1; Hd.push(hq(P.sph(0.028, 10, 8), skinH, 'skin', 0, 0.033, 0.078, 0, 0, 0, f ? 1.1 : 1.35, 0.8, 0.8)); PBT = 0;                                // chin point
  Hd.push(hq(P.sph(0.03, 10, 8), skinH, 'skin', 0, 0.168, 0.078, 0, 0, 0, 2.5, 0.5, 0.6));                                                            // brow ridge
  for (const s of [-1, 1]) {
    const ex = s * (0.036 + fc[1] * 0.002);
    Hd.push(hq(P.sph(0.024, 10, 8), skinH, 'skin', s * 0.1, 0.115, -0.006, 0, 0, 0, 0.5, 1, 0.9)); Hd.push(hq(P.sph(0.012, 6, 6), shade(skinH, 0.82), 'skin', s * 0.108, 0.115, -0.004));   // ears
    PBT = 8; Hd.push(hq(P.sph(0.022, 10, 8), skinH, 'skin', s * 0.046, 0.104, 0.062, 0, 0, 0, 1.15, 0.8, 0.72)); PBT = 0;                                       // cheeks
    Hd.push(hq(P.sph(0.0158, 12, 10), 0xf4f1ea, 'eye', ex, 0.133, 0.088, 0, 0, 0, 1.18, 0.66, 0.5));
    PBT = s < 0 ? 2 : 3;   // iris + pupil turn with the eye bones
    Hd.push(hq(P.sph(0.0092, 10, 8), eyeC, 'eye', ex, 0.133, 0.0955, 0, 0, 0, 1, 1, 0.38));
    Hd.push(hq(P.sph(0.0046, 8, 6), 0x050505, 'eye', ex, 0.133, 0.0992, 0, 0, 0, 1, 1, 0.3));
    Hd.push(hq(P.sph(0.0018, 5, 4), 0xffffff, 'eye', ex + 0.003, 0.1355, 0.1004, 0, 0, 0, 1, 1, 0.4));   // catch-light
    PBT = s < 0 ? 4 : 5;   // eyelid: tucked up under the brow, the lid bone swings it down to blink
    Hd.push(hq(SPH(0.0172, 14, 8, 0, Math.PI, 0, Math.PI), shade(skinH, 0.94), 'skin', ex, 0.133, 0.088, -LID_OPEN, 0, 0, 1.18, 0.74, 0.8));
    PBT = 0;
    Hd.push(hq(P.box(0.035, 0.0055, 0.009), shade(skinH, 0.8), 'skin', ex, 0.1415, 0.0955, 0, 0, s * 0.05));                                                                     // upper lid
                                                                                         // lower lid
    if (f) { Hd.push(hq(P.box(0.036, 0.005, 0.012), 0x111111, 'hair', ex + s * 0.003, 0.1465, 0.098, 0.2, 0, s * -0.18)); if (o.lips) Hd.push(hq(P.box(0.032, 0.006, 0.008), mixC(skinH, 0x6a4a6a, 0.25), 'skin', ex, 0.146, 0.094)); }
    const bc = old ? mixC(hair, 0x888888, 0.5) : shade(hair, 0.85);
    PBT = s < 0 ? 6 : 7; Hd.push(hq(P.box(0.04, f ? 0.005 : 0.0075, 0.008), bc, 'hair', s * 0.04, 0.158 + fc[2] * 0.002, 0.099, 0, s * 0.25, s * (f ? -0.2 : -0.12))); PBT = 0;   // brows
    if (old) { Hd.push(hq(P.box(0.02, 0.003, 0.004), shade(skinH, 0.78), 'skin', s * 0.066, 0.13, 0.083, 0, s * 0.8, s * 0.4)); }
  }
  if (old) for (const y of [0.18, 0.192]) Hd.push(hq(P.box(0.06, 0.003, 0.004), shade(skinH, 0.82), 'skin', 0, y, 0.087, -0.3));
  // nose
  const nz = 1 + fc[1] * 0.12;
  Hd.push(hq(P.box(0.016, 0.04, 0.02), skinH, 'skin', 0, 0.118, 0.096, -0.32)); Hd.push(hq(P.sph(0.016 * nz, 10, 8), shade(skinH, 0.96), 'skin', 0, 0.098, 0.108, 0, 0, 0, 1.15, 0.9, 0.95));
  for (const s of [-1, 1]) { Hd.push(hq(P.sph(0.009, 6, 6), shade(skinH, 0.95), 'skin', s * 0.0125, 0.094, 0.103)); Hd.push(hq(P.sph(0.004, 4, 4), shade(skinH, 0.45), 'skin', s * 0.007, 0.0895, 0.107)); }
  // lips
  const lipC = o.lips !== undefined ? o.lips : mixC(skinH, 0x8a4a4a, f ? 0.35 : 0.22), full = f ? 1.1 : 1 + fc[2] * 0.08;
  Hd.push(hq(P.sph(0.014, 10, 8), 0x3a1416, 'skin', 0, 0.07, 0.091, 0, 0, 0, 1.6, 0.75, 0.5));                     // inside of the mouth (seen when it opens)
  Hd.push(hq(P.box(0.026, 0.007, 0.006), 0xeee8dc, 'eye', 0, 0.0742, 0.0975));                                        // upper teeth
  PBT = 8; Hd.push(hq(P.sph(0.013, 10, 6), lipC, 'skin', 0, 0.075, 0.1035, 0, 0, 0, 1.9, 0.48 * full, 0.6));
  PBT = 1; Hd.push(hq(P.sph(0.013, 10, 6), lipC, 'skin', 0, 0.0645, 0.1015, 0, 0, 0, 1.75, 0.6 * full, 0.62));
  PBT = 8; Hd.push(hq(P.box(0.036, 0.0025, 0.004), shade(lipC, 0.55), 'skin', 0, 0.0705, 0.1075)); PBT = 0;
  if (o.earrings !== undefined) for (const s of [-1, 1]) Hd.push(hq(P.sph(0.006, 6, 4), o.earrings, 'metal', s * 0.103, 0.093, 0.0));
  // facial hair
  const fh = o.facial, beardC = mixC(hair, 0x000000, 0.05); PBT = 8;
  if (fh === 'stubble') Hd.push(hq(SPH(0.0815, 18, 12, Math.PI * 0.1, Math.PI * 1.8, Math.PI * 0.45, Math.PI * 0.55), mixC(skinH, beardC, 0.42), 'skin', 0, 0.062, 0.024, 0, 0, 0, 1.13, 0.84, 1.03));
  if (fh === 'beard' || fh === 'full') Hd.push(hq(SPH(0.084, 18, 12, Math.PI * 0.1, Math.PI * 1.8, Math.PI * (fh === 'full' ? 0.42 : 0.5), Math.PI * 0.58), beardC, 'beard', 0, 0.062, 0.024, 0, 0, 0, 1.16, 0.86, 1.05));
  if (fh === 'goatee') Hd.push(hq(P.sph(0.03, 10, 8), beardC, 'beard', 0, 0.045, 0.085, 0, 0, 0, 1.1, 1.1, 0.8));
  if (fh === 'moustache' || fh === 'full' || fh === 'goatee' || fh === 'beard') for (const s of [-1, 1]) Hd.push(hq(P.box(0.028, 0.009, 0.014), beardC, 'beard', s * 0.016, 0.0835, 0.108, 0, 0, s * -0.22));
  PBT = 0;
  // hair
  hairParts(Hd, o, P);
  // hats & eyewear
  headWear(Hd, o);
  // ---------------- arms
  const puffy = outer === 'puffer' ? 1.3 : outer === 'coat' || outer === 'blazer' || outer === 'leather' ? 1.12 : 1;
  const armR1 = (f ? 0.052 : 0.06) * (heavy ? 1.12 : 1), armR2 = (f ? 0.042 : 0.048) * (heavy ? 1.1 : 1);
  const UA = [];
  const armSkin = (k = 1) => limbP([[0.005, armR1 * k], [-0.045, armR1 * 1.07 * k], [-0.12, armR1 * 1.03 * k], [-0.2, armR2 * 1.07 * k], [-0.275, armR2 * k]], 16);
  if (bare) UA.push(hq(armSkin(), skin, 'skin', 0, -0.005, 0));
  else if (longSleeve) { UA.push(hq(limbP([[0.005, armR1 * puffy], [-0.1, armR1 * 1.02 * puffy], [-0.2, lerp(armR1, armR2, 0.6) * puffy], [-0.275, armR2 * puffy * 1.02]], 16), sleeveC, sleeveKind, 0, -0.005, 0, 0, 0, 0, 1, 1, 1, sleeveKind !== 'cloth' ? 0.6 : 0)); if (outer === 'puffer') for (const y of [-0.09, -0.18]) UA.push(hq(TOR(armR1 * puffy * 0.92, 0.005, 4, 16), shade(oc, 0.8), 'worn', 0, y, 0, Math.PI / 2)); }
  else { UA.push(hq(armSkin(), skin, 'skin', 0, -0.005, 0)); UA.push(hq(limbP([[0.0, armR1 * 1.16], [-0.06, armR1 * 1.2], [-0.125, armR1 * 1.15]], 16), top, 'cloth', 0, -0.01, 0)); }
  const fore = left => {
    const F = [], cuff = longSleeve;
    if (cuff) { F.push(hq(limbP([[0, armR2 * puffy * 1.02], [-0.08, armR2 * puffy * 1.05], [-0.24, 0.041 * puffy]], 14), sleeveC, sleeveKind, 0, 0, 0, 0, 0, 0, 1, 1, 1, sleeveKind !== 'cloth' ? 0.6 : 0)); F.push(hq(P.cyl(0.042 * puffy, 0.042 * puffy, 0.03, 12), shade(sleeveC, 0.85), sleeveKind, 0, -0.235, 0)); if (topT === 'shirt' && !outer) F.push(hq(P.sph(0.005, 4, 4), 0xe8e8e8, 'metal', 0, -0.235, 0.043)); }
    else F.push(hq(limbP([[0, armR2 * 1.0], [-0.06, armR2 * 1.12], [-0.15, lerp(armR2, 0.036, 0.5) * 1.04], [-0.25, 0.035]], 14), skin, 'skin', 0, 0, 0));
    if (!cuff || o.watch) F.push(hq(limbGeo(0.037, 0.034, 0.05, 12), skin, 'skin', 0, -0.225, 0));
    // hand: palm, fingers, thumb
    const hs = f ? 0.92 : 1, tx = left ? -1 : 1;
    F.push(hq(P.sph(0.036 * hs, 12, 8), skin, 'skin', 0, -0.295, 0.006, 0, 0, 0, 0.9, 1.15, 0.5));
    for (let k = 0; k < 4; k++) F.push(hq(P.cap(0.0082 * hs, (k === 0 || k === 3 ? 0.034 : 0.042) * hs, 6), skin, 'skin', (k - 1.5) * 0.0145 * hs, -0.343 + (k === 0 || k === 3 ? 0.004 : 0), 0.012, 0.32, 0, 0));
    F.push(hq(P.cap(0.012 * hs, 0.035, 6), skin, 'skin', tx * 0.03, -0.288, 0.024, 0.5, 0, tx * 0.55));
    if (left && o.watch) F.push(hq(P.cyl(0.04, 0.04, 0.022, 12), o.watch, 'metal', 0, -0.225, 0));
    return F;
  };
  // ---------------- legs
  const tR1 = (f ? 0.094 : 0.09) * (heavy ? 1.15 : slim ? 0.92 : 1), tR2 = (f ? 0.062 : 0.064) * (heavy ? 1.08 : 1);
  const leggings = o.bottom === 'leggings', tightFit = leggings ? 0.92 : 1;
  const thigh = side => {
    const bareLeg = legKind === 'skin' || leggings;
    const L = [hq(limbP([[0, tR1 * tightFit], [-0.1, tR1 * (bareLeg ? 0.99 : 1.0) * tightFit], [-0.25, lerp(tR1, tR2, bareLeg ? 0.58 : 0.5) * tightFit], [-0.36, tR2 * 1.04 * tightFit], [-0.44, tR2 * tightFit]], 18), legC, legKind, 0, -0.01, 0, 0, 0, 0, 1, 1, 1, wear)];
    if (o.bottom === 'shorts') L.push(hq(limbGeo(tR1 * 1.08, tR1 * 0.98, 0.25, 16), pants, o.bottom === 'shorts' && DENIM.includes(pants) ? 'denim' : 'cloth', 0, -0.01, 0, 0, 0, 0, 1, 1, 1, 0.5));
    if (o.bottom === 'workpants') L.push(hq(P.box(0.03, 0.12, 0.09), shade(pants, 0.85), 'cloth', side * (tR1 + 0.008), -0.22, 0));
    if (o.bottom === 'jeans') L.push(hq(P.box(0.002, 0.36, 0.004), shade(pants, 1.3), 'cloth', side * tR1 * 0.98, -0.2, 0));
    if (o.bottom === 'joggers') L.push(hq(P.box(0.012, 0.4, 0.012), 0xe8e8e8, 'cloth', side * tR1 * 0.97, -0.2, 0));
    return L;
  };
  const shoeC = o.shoes !== undefined ? o.shoes : 0x151515, st = o.shoeT || 'sneaker';
  const SH = [];
  const shinC = legC, shinKind = legKind, cuffBottom = o.bottom === 'joggers';
  SH.push(hq(P.sph(tR2 * 1.02, 12, 8), shinC, shinKind, 0, 0, 0.004));                                                                     // knee
  const bareShin = shinKind === 'skin' || leggings;
  SH.push(hq(limbP(bareShin ? [[0, tR2 * 0.97 * tightFit], [-0.1, tR2 * 1.02 * tightFit], [-0.22, tR2 * 0.86 * tightFit], [-0.34, 0.047 * tightFit], [-0.405, 0.043 * tightFit]] : [[0, tR2 * 0.98], [-0.15, tR2 * 0.97], [-0.405, 0.052]], 16), shinC, shinKind, 0, -0.005, 0, 0, 0, 0, 1, 1, 1, wear));
  if (bareShin) SH.push(hq(P.sph(tR2 * 0.78 * tightFit, 12, 10), shinC, shinKind, 0, -0.13, -0.018, 0, 0, 0, 0.95, 2.0, 0.9));   // calf
  if (shinC !== skin && st !== 'boot' && !cuffBottom && !leggings) SH.push(hq(P.cyl(0.055, 0.06, 0.06, 14), shinC, shinKind, 0, -0.39, 0.004, 0, 0, 0, 1, 1, 1, wear));   // trouser hem over the shoe
  if (cuffBottom) SH.push(hq(P.cyl(0.048, 0.048, 0.04, 12), shade(pants, 0.8), 'cloth', 0, -0.4, 0.004));
  if (shinC === skin || leggings) SH.push(hq(limbGeo(0.04, 0.036, 0.04, 10), skin, 'skin', 0, -0.39, 0));
  // shoes
  const sole = st === 'sneaker' || st === 'runner' ? 0xf2f2f2 : 0x1a1a1a;
  if (st === 'sneaker' || st === 'runner') {
    SH.push(hq(P.box(0.1, 0.075, 0.2), shoeC, 'worn', 0, -0.435, 0.04)); SH.push(hq(P.sph(0.052, 12, 8), shoeC, 'worn', 0, -0.445, 0.13, 0, 0, 0, 0.98, 0.65, 1.0));
    SH.push(hq(P.box(0.112, 0.03, 0.275), sole, 'rubber', 0, -0.465, 0.05)); SH.push(hq(P.sph(0.056, 12, 6), sole, 'rubber', 0, -0.462, 0.15, 0, 0, 0, 1, 0.3, 1));
    for (let k = 0; k < 3; k++) SH.push(hq(P.box(0.05, 0.005, 0.008), st === 'runner' ? 0xe8e8e8 : shade(shoeC, 0.7), 'cloth', 0, -0.41 + k * 0.012, 0.075 + k * 0.024, -0.5));
    if (st === 'runner') SH.push(hq(P.box(0.004, 0.025, 0.12), pick([0xd94040, 0x3b6fd1, 0x2ee06a, 0xff7a1a]), 'cloth', 0.052, -0.44, 0.06));
    else SH.push(hq(P.box(0.004, 0.03, 0.1), shade(shoeC, 0.78), 'cloth', 0.052, -0.44, 0.05));
  } else if (st === 'boot') {
    SH.push(hq(P.cyl(0.056, 0.058, 0.14, 14), shoeC, 'leather', 0, -0.39, 0.004, 0, 0, 0, 1, 1, 1, 0.8)); SH.push(hq(P.box(0.105, 0.08, 0.2), shoeC, 'leather', 0, -0.435, 0.04, 0, 0, 0, 1, 1, 1, 0.8));
    SH.push(hq(P.sph(0.055, 12, 8), shoeC, 'leather', 0, -0.445, 0.13, 0, 0, 0, 0.96, 0.66, 1.0, 0.8)); SH.push(hq(P.box(0.115, 0.035, 0.28), 0x1a1612, 'rubber', 0, -0.465, 0.05));
  } else if (st === 'heel') {
    SH.push(hq(P.box(0.08, 0.05, 0.16), shoeC, 'leather', 0, -0.432, 0.05, -0.18)); SH.push(hq(P.sph(0.042, 12, 8), shoeC, 'leather', 0, -0.452, 0.125, 0, 0, 0, 0.9, 0.5, 1.25));
    SH.push(hq(P.box(0.022, 0.06, 0.022), shoeC, 'leather', 0, -0.445, -0.022)); SH.push(hq(P.box(0.082, 0.012, 0.08), 0x111111, 'rubber', 0, -0.468, 0.12));
  } else if (st === 'sandal') {
    SH.push(hq(P.box(0.088, 0.045, 0.2), skin, 'skin', 0, -0.44, 0.05)); SH.push(hq(P.sph(0.044, 10, 6), skin, 'skin', 0, -0.45, 0.13, 0, 0, 0, 1, 0.55, 1.0));
    SH.push(hq(P.box(0.1, 0.02, 0.27), 0x5a3a22, 'leather', 0, -0.47, 0.05)); for (const z of [0.02, 0.1]) SH.push(hq(P.box(0.095, 0.012, 0.02), shoeC, 'leather', 0, -0.425, z));
  } else {   // dress shoes / flats
    SH.push(hq(P.box(0.095, 0.065, 0.2), shoeC, 'leather', 0, -0.44, 0.04, 0, 0, 0, 1, 1, 1, 0.3)); SH.push(hq(P.sph(0.05, 12, 8), shoeC, 'leather', 0, -0.448, 0.135, 0, 0, 0, 0.95, 0.58, 1.12, 0.3));
    SH.push(hq(P.box(0.1, 0.02, 0.27), 0x1a1410, 'rubber', 0, -0.468, 0.05));
  }
  G = { torso: mergeI(T), hips: mergeI(H), head: mergeI(Hd), upper: mergeI(UA), fore: mergeI(fore(false)), foreL: mergeI(fore(true)), thigh: null, thighL: mergeI(thigh(-1)), thighR: mergeI(thigh(1)), shin: mergeI(SH), sw, hw, mat: peopleMat };
  return G;
}
// hats, headbands, headphones and glasses (head-geometry space)
function headWear(Hd, o, Fc = Hd) {   // Fc: where glasses go (a separate face-anchored mesh for base-model people)
  const P = PL;
  if (o.cap) { const c = o.capColor !== undefined ? o.capColor : 0x222222; Hd.push(hq(P.dome(0.113, 0.52), c, 'cloth', 0, 0.148, -0.004, -0.12)); Hd.push(hq(P.box(0.15, 0.01, 0.1), shade(c, 0.85), 'cloth', 0, 0.168, 0.118, 0.14)); Hd.push(hq(P.sph(0.012, 6, 4), shade(c, 0.8), 'cloth', 0, 0.262, 0)); if (o.badge) Hd.push(hq(P.box(0.03, 0.03, 0.01), 0xe0c04a, 'metal', 0, 0.205, 0.108)); }
  if (o.beanie !== undefined) { Hd.push(hq(P.dome(0.116, 0.52), o.beanie, 'worn', 0, 0.152, -0.01, -0.18, 0, 0, 1, 1.15, 1.04)); Hd.push(hq(P.cyl(0.113, 0.115, 0.04, 18), shade(o.beanie, 0.8), 'worn', 0, 0.178, -0.006, -0.18, 0, 0, 1, 1, 1.02)); }
  if (o.hat !== undefined) { Hd.push(hq(P.cyl(0.19, 0.19, 0.012, 22), o.hat, 'worn', 0, 0.19, 0)); Hd.push(hq(P.cyl(0.098, 0.11, 0.11, 18), o.hat, 'worn', 0, 0.25, 0)); Hd.push(hq(P.cyl(0.112, 0.112, 0.025, 18), 0x111111, 'cloth', 0, 0.21, 0)); }
  if (o.hardhat !== undefined) { Hd.push(hq(P.dome(0.125, 0.55), o.hardhat, 'worn', 0, 0.16, 0, -0.05)); Hd.push(hq(P.cyl(0.15, 0.15, 0.012, 20), o.hardhat, 'worn', 0, 0.165, 0.01, 0, 0, 0, 1, 1, 1.1)); }
  if (o.headband !== undefined) Hd.push(hq(P.cyl(0.11, 0.11, 0.025, 18), o.headband, 'cloth', 0, 0.19, -0.005, -0.15, 0, 0, 0.95, 1, 1.04));
  if (o.headphones !== undefined) { Hd.push(hq(TOR(0.115, 0.008, 6, 20, Math.PI), o.headphones, 'worn', 0, 0.13, -0.01, 0, Math.PI / 2, 0)); for (const s of [-1, 1]) Hd.push(hq(P.cyl(0.032, 0.032, 0.025, 14), o.headphones, 'worn', s * 0.108, 0.115, -0.006, 0, 0, Math.PI / 2)); }
  const glasses = (c, dark) => {
    for (const s of [-1, 1]) {
      const x = s * 0.037;
      if (dark) Fc.push(hq(P.box(0.044, 0.028, 0.006), 0x0a0c10, 'eye', x, 0.134, 0.106));
      for (const [w, h, y, xx] of [[0.046, 0.005, 0.15, 0], [0.046, 0.004, 0.119, 0], [0.004, 0.032, 0.134, -0.022], [0.004, 0.032, 0.134, 0.022]]) Fc.push(hq(P.box(w, h, 0.006), c, 'metal', x + xx, y, 0.107));
      Fc.push(hq(P.box(0.004, 0.006, 0.1), c, 'metal', s * 0.098, 0.142, 0.055));
    }
    Fc.push(hq(P.box(0.014, 0.004, 0.006), c, 'metal', 0, 0.142, 0.108));
  };
  if (o.shades) glasses(0x111111, true); else if (o.glasses !== undefined) glasses(o.glasses, false);
}
// extra meshes for people built on a GLB base model (entities/glb-people): hair styles the model's own hair can't do,
// hats, glasses (head-geometry space); ties, scarves, necklaces, backpacks, bags (body space, chest); skirts,
// dresses and coat hems (body space, hips). Returns merged peopleMat geometries or null.
const GLB_TEXTURE_HAIR = new Set(['short', 'crew', 'fade', 'quiff', 'slick', 'messy', 'buzz', 'bald', 'balding']);
function buildGlbExtras(o0) {
  const o = normLook(o0), P = PL; PPAT = patOf(o0);
  try {
    const f = !!o.female, heavy = o.bodyT === 'heavy', slim = o.bodyT === 'slim', W = heavy ? 1.12 : slim ? 0.93 : 1;
    const B = f ? { sh: 0.168, chest: 0.162, waist: 0.122, hip: 0.182 } : { sh: 0.196, chest: 0.182, waist: 0.152, hip: 0.162 };
    B.sh *= Math.sqrt(W); B.chest *= W; B.waist *= heavy ? 1.32 : W; B.hip *= heavy ? 1.12 : W;
    const Hd = [], T = [], H = [], top = o.shirt !== undefined ? o.shirt : 0x777777, pants = o.pants !== undefined ? o.pants : 0x2b2b2b, oc = o.outerC !== undefined ? o.outerC : 0x2a2d33;
    if (!o0.ownHair && !GLB_TEXTURE_HAIR.has(o.hairStyle || 'short')) hairParts(Hd, o, P);   // ownHair: the model's own hair is used
    const Fc = [];
    headWear(Hd, o, Fc);
    if (o.earrings !== undefined) for (const sx of [-1, 1]) Fc.push(hq(P.sph(0.006, 6, 4), o.earrings, 'metal', sx * 0.103, 0.093, 0.0));
    if (o.tie !== undefined) { T.push(hq(P.box(0.03, 0.026, 0.018), o.tie, 'cloth', 0, 1.465, 0.07)); T.push(hq(P.box(0.042, 0.34, 0.01), o.tie, 'cloth', 0, 1.29, B.chest * 0.64 + 0.012, -0.08)); }
    if (o.scarf !== undefined) { T.push(hq(TOR(0.07, 0.03, 8, 18), o.scarf, 'cloth', 0, 1.5, 0.005, Math.PI / 2 - 0.1)); T.push(hq(P.box(0.06, 0.22, 0.025), o.scarf, 'cloth', 0.03, 1.36, B.chest * 0.66 + (f ? 0.04 : 0.02), -0.1, 0, 0.08)); }
    if (o.necklace !== undefined) T.push(hq(TOR(0.068, 0.004, 4, 20), o.necklace, 'metal', 0, 1.47, 0.03, Math.PI / 2 - 0.5));
    if (o.backpack !== undefined) {
      const bp = o.backpack; T.push(hq(P.box(0.28, 0.36, 0.13), bp, 'worn', 0, 1.24, -B.chest * 0.66 - 0.08)); T.push(hq(P.box(0.22, 0.14, 0.05), shade(bp, 0.85), 'worn', 0, 1.14, -B.chest * 0.66 - 0.16));
      for (const sx of [-1, 1]) T.push(hq(P.box(0.035, 0.3, 0.025), shade(bp, 0.7), 'worn', sx * 0.1, 1.3, B.chest * 0.42 + 0.02, 0.15, 0, 0));
    }
    if (o.bag !== undefined) { T.push(hq(P.box(0.02, 0.62, 0.012), shade(o.bag, 0.8), 'leather', 0.02, 1.25, B.chest * 0.66 + (f ? 0.04 : 0.015), 0, 0, 0.62)); T.push(hq(P.box(0.06, 0.22, 0.18), o.bag, 'leather', -B.waist - 0.04, 1.02, 0.02)); }
    if (o.bottom === 'skirt') H.push(hq(profGeo([[0.6, B.hip * 1.42], [0.75, B.hip * 1.22], [0.9, B.hip * 1.06], [1.06, B.waist * 1.02]], 24), pants, 'cloth', 0, 0, 0, 0, 0, 0, 1, 1, 0.78));
    if (o.bottom === 'dress') H.push(hq(profGeo([[0.5, B.hip * 1.6], [0.66, B.hip * 1.35], [0.85, B.hip * 1.1], [1.06, B.waist * 1.0]], 24), top, 'cloth', 0, 0, 0, 0, 0, 0, 1, 1, 0.8));
    if (o.outer === 'coat') H.push(hq(CYL(B.waist * 1.14, B.hip * 1.4, 0.46, 24, 3, true, 0.35, Math.PI * 2 - 0.7), oc, 'cloth', 0, 0.83, 0, 0, 0, 0, 1, 1, 0.78));
    return { head: Hd.length ? mergeI(Hd) : null, face: Fc.length ? mergeI(Fc) : null, torso: T.length ? mergeI(T) : null, hips: H.length ? mergeI(H) : null, B };
  } finally { PPAT = null; }
}
// ---------------- hairstyles
function hairParts(Hd, o, P) {
  P = PL;
  const hc = o.hair !== undefined ? o.hair : 0x1a1410, st = o.hairStyle || 'short', hatOn = o.cap || o.beanie !== undefined || o.hat !== undefined || o.hardhat !== undefined;
  const R = mulberry32(Math.floor((hc % 9973) * 31 + (o.skin % 997) + st.length * 101));
  const cap = (t = 0.5, s = 1.07, y = 0.122) => Hd.push(hq(P.dome(0.108, t), hc, 'hair', 0, y, -0.004, -0.45, 0, 0, 0.95 * s, 1.12 * s, 1.04 * s));
  const back = (s = 1) => Hd.push(hq(P.sph(0.1, 14, 10), hc, 'hair', 0, 0.12, -0.035, 0, 0, 0, 0.96 * s, 1.02 * s, 0.86 * s));
  const tufts = (n, size, spread = 1.15, front = true) => {
    if (PLOD) return;
    for (let k = 0; k < n; k++) {
      const a = (R() - 0.5) * 2.5, b = R() * spread, r = 0.104 + R() * 0.006, x = Math.sin(a) * Math.sin(b) * r, y = 0.13 + Math.cos(b) * r * 1.08, z = Math.cos(a) * Math.sin(b) * r * 0.95 - 0.01;
      if (!front && z > 0.06 && y < 0.21) continue; if (z > 0.075 && y < 0.19) continue;
      Hd.push(hq(new THREE.ConeGeometry(size * (0.8 + R() * 0.4), size * 3 * (0.8 + R() * 0.5), 5), shade(hc, 0.88 + R() * 0.3), 'hair', x, y, z, -1.0 + R() * 0.5 - b * 0.5, a * 0.4, (R() - 0.5) * 1.0 - x * 5));
    }
  };
  const curls = (n, rad, yMin = 0.09) => { if (PLOD) n = n >> 2; for (let k = 0; k < n; k++) { const a = R() * Math.PI * 2, b = R() * 1.3, r = 0.112, x = Math.sin(a) * Math.sin(b) * r, y = 0.13 + Math.cos(b) * r * 1.1, z = Math.cos(a) * Math.sin(b) * r - 0.01; if (y < yMin || (z > 0.07 && y < 0.2)) continue; Hd.push(hq(P.sph(rad * (0.8 + R() * 0.5), 6, 5), shade(hc, 0.85 + R() * 0.3), 'hair', x, y, z)); } };
  const longBack = (len, w = 1, wavy = false) => {
    Hd.push(hq(profGeo([[0.12 - len, 0.07 * w], [0.12 - len * 0.6, 0.095 * w], [0.08, 0.108 * w], [0.17, 0.104]], 18), hc, 'hair', 0, 0, -0.03, 0.05, 0, 0, 1.05, 1, 0.72));
    for (const s of [-1, 1]) Hd.push(hq(limbGeo(0.032, 0.022, len * 0.75, 8), hc, 'hair', s * 0.088, 0.13, 0.01, 0.05, 0, s * 0.08));
    if (wavy) for (let k = 0; k < 10; k++) { const a = (k / 10 - 0.5) * 2.6, y = 0.12 - R() * len * 0.8; Hd.push(hq(P.sph(0.026, 6, 5), shade(hc, 0.9 + R() * 0.2), 'hair', Math.sin(a) * 0.1, y, Math.cos(a) * 0.07 - 0.06)); }
  };
  if (hatOn) { if (['long', 'wavy', 'braids', 'pony'].includes(st)) longBack(0.22); back(0.98); return; }
  switch (st) {
    case 'bald': break;
    case 'balding': Hd.push(hq(TOR(0.096, 0.022, 6, 18, Math.PI * 1.2), hc, 'hair', 0, 0.115, -0.012, Math.PI / 2, 0, Math.PI * 0.9)); break;
    case 'buzz': Hd.push(hq(P.dome(0.108, 0.48), mixC(hc, o.skin, 0.35), 'hair', 0, 0.122, -0.004, -0.45, 0, 0, 0.95 * 1.04, 1.12 * 1.04, 1.04 * 1.04)); break;
    case 'fade': cap(0.42, 1.06); Hd.push(hq(P.dome(0.108, 0.55), mixC(hc, o.skin, 0.55), 'hair', 0, 0.118, -0.006, -0.45, 0, 0, 0.95 * 1.05, 1.12 * 1.04, 1.04 * 1.05)); tufts(10, 0.012); break;
    case 'crew': cap(0.5); back(); tufts(12, 0.012); break;
    case 'quiff': cap(0.5); back(); Hd.push(hq(P.sph(0.07, 12, 8), hc, 'hair', 0, 0.2, 0.04, -0.3, 0, 0, 1.3, 0.55, 1.2)); tufts(10, 0.014); break;
    case 'slick': cap(0.5, 1.03); back(1.02); break;
    case 'messy': cap(0.5); back(); tufts(30, 0.016); break;
    case 'curly': cap(0.52, 1.06); back(1.02); curls(46, 0.026); break;
    case 'afro': Hd.push(hq(P.sph(0.15, 16, 12), hc, 'hair', 0, 0.19, -0.04, 0, 0, 0, 1.02, 0.9, 0.95)); curls(40, 0.032, 0.12); break;
    case 'manbun': cap(0.5, 1.03); back(); Hd.push(hq(P.sph(0.045, 10, 8), hc, 'hair', 0, 0.225, -0.07)); break;
    case 'long': cap(0.52, 1.08); back(1.03); longBack(0.3); tufts(6, 0.013, 0.7); break;
    case 'wavy': cap(0.52, 1.09); back(1.04); longBack(0.28, 1.05, true); break;
    case 'pony': cap(0.5, 1.04); back(); Hd.push(hq(P.sph(0.03, 8, 6), shade(hc, 0.8), 'hair', 0, 0.15, -0.115)); Hd.push(hq(limbGeo(0.032, 0.014, 0.24, 10), hc, 'hair', 0, 0.15, -0.13, 0.35, 0, 0)); break;
    case 'bun': cap(0.5, 1.04); back(); Hd.push(hq(P.sph(0.055, 12, 8), hc, 'hair', 0, 0.235, -0.065)); break;
    case 'bob': cap(0.52, 1.08); back(1.03); Hd.push(hq(profGeo([[0.03, 0.108], [0.08, 0.114], [0.17, 0.104]], 18), hc, 'hair', 0, 0, -0.012, 0, 0, 0, 1.02, 1, 0.92)); Hd.push(hq(P.box(0.16, 0.035, 0.03), hc, 'hair', 0, 0.2, 0.085, -0.5)); break;
    case 'pixie': cap(0.5, 1.04); back(); tufts(16, 0.013, 0.9); Hd.push(hq(P.box(0.11, 0.03, 0.03), hc, 'hair', 0.02, 0.19, 0.09, -0.6, 0, 0.2)); break;
    case 'braids': cap(0.52, 1.05); back(1.02); for (let k = 0; k < 16; k++) { const a = (k / 15 - 0.5) * 3.2; Hd.push(hq(limbGeo(0.011, 0.009, 0.26, 5), shade(hc, 0.85 + R() * 0.25), 'hair', Math.sin(a) * 0.1, 0.14, Math.cos(a) * 0.08 - 0.04, 0.15 * Math.cos(a) - 0.1, 0, -Math.sin(a) * 0.15)); } break;
    case 'mohawk': Hd.push(hq(P.dome(0.108, 0.48), mixC(hc, o.skin, 0.6), 'hair', 0, 0.122, -0.004, -0.45, 0, 0, 0.99, 1.16, 1.08)); for (let k = 0; k < 7; k++) Hd.push(hq(new THREE.ConeGeometry(0.02, 0.08, 5), hc, 'hair', 0, 0.22 - Math.abs(k - 2) * 0.01, 0.07 - k * 0.03, -0.3 - k * 0.12)); break;
    default: cap(0.5); back(); tufts(8, 0.012);
  }
}
// ---------------- faces: blinks, talking jaw, eyes that look at things, brows and lids for expressions
// Anyone can drive a face: h.fx.talk (0–1, decays), h.fx.gaze (a world point to look at, or null),
// h.fx.expr ('angry' | 'scared' | 'surprised' | 'happy' | 'sad' | 'pain' | 'dead') with h.fx.exprT seconds.
const FACES = new Set(), LID_OPEN = 2.45;   // the lid rests tucked up and back; a blink swings it down over the eye
const _fw = new THREE.Vector3(), _fq = new THREE.Quaternion(), _fm = new THREE.Matrix4();
const EXPR = { angry: [-1, 0.3, 0.02], scared: [1, -0.06, 0.1], surprised: [1.3, -0.08, 0.16], happy: [0.25, 0.16, 0.03], sad: [0.5, 0.22, 0], pain: [-0.6, 0.6, 0.08], dead: [0, 0.97, 0.1], tired: [0, 0.38, 0], yawn: [0.7, 0.62, 0.42], laugh: [0.6, 0.45, 0.2], disgust: [-0.7, 0.35, 0.03] };
function faceSay(h, secs = 1.5, k = 1) { if (h && h.fx) { h.fx.talk = Math.max(h.fx.talk, k); h.fx.talkT = Math.max(h.fx.talkT || 0, secs); } }
function faceExpr(h, e, secs = 2) { if (h && h.fx) { h.fx.expr = e; h.fx.exprT = secs; } }
function updateFaces(dt) {
  const c = camera.position, t = game.elapsed;
  for (const h of FACES) {
    if (!h.g.parent) { FACES.delete(h); continue; }
    const F = h.fx, B = h.face;
    if (!h.g.visible || h.lod || dist2(c.x, c.z, h.g.position.x, h.g.position.z) > 22 * 22) continue;
    // expression: brow height, lid squint, resting jaw
    if (F.exprT > 0) { F.exprT -= dt; if (F.exprT <= 0) F.expr = null; }
    const E = EXPR[F.expr] || [0, 0, 0], ek = 1 - Math.exp(-10 * dt);
    F.brow = lerp(F.brow, E[0], ek); F.lid = lerp(F.lid, E[1], ek);
    // blinking (more often when scared, never when dead)
    F.blink -= dt;
    if (F.blink <= 0 && F.expr !== 'dead') { F.bk = 0.0001; F.blink = F.expr === 'scared' ? rand(0.6, 1.8) : Math.random() < 0.15 ? 0.25 : rand(2.2, 5.5); }
    let blink = 0; if (F.bk > 0) { F.bk += dt; const u = F.bk / 0.16; blink = u < 0.4 ? u / 0.4 : 1 - (u - 0.4) / 0.6; if (u >= 1) { F.bk = 0; blink = 0; } }
    const lid = clamp(Math.max(F.lid, blink), -0.1, 1) * LID_OPEN;
    B.lidL.rotation.x = lid; B.lidR.rotation.x = lid;
    B.browL.position.y = B.browL.userData.y0 === undefined ? (B.browL.userData.y0 = B.browL.position.y) : B.browL.userData.y0 + F.brow * 0.006;
    B.browR.position.y = B.browR.userData.y0 === undefined ? (B.browR.userData.y0 = B.browR.position.y) : B.browR.userData.y0 + F.brow * 0.006;
    B.browL.rotation.z = Math.min(0, F.brow) * 0.25; B.browR.rotation.z = -Math.min(0, F.brow) * 0.25;
    // jaw: talking flaps it in syllables; screams and shock hold it open
    if (F.talkT > 0) F.talkT -= dt; else F.talk = Math.max(0, F.talk - dt * 3);
    const syl = F.talk > 0 ? Math.max(0, Math.sin(t * 11 + F.seed) * 0.6 + Math.sin(t * 17.3 + F.seed * 2) * 0.4) : 0;
    const jawT = E[2] + F.talk * (0.04 + 0.17 * syl);
    F.jaw = lerp(F.jaw, jawT, 1 - Math.exp(-26 * dt)); B.jaw.rotation.x = F.jaw;
    // eyes: look at the gaze target (within reach of the eyes), otherwise little saccades
    F.sacT -= dt; if (F.sacT <= 0) { F.sacT = rand(0.4, 2.2); F.sx = rand(-0.25, 0.25); F.sy = rand(-0.12, 0.1); }
    let gx = F.sx, gy = F.sy;
    if (F.gaze) {
      h.headG.updateWorldMatrix(true, false); _fm.copy(h.headG.matrixWorld).invert();
      _fw.copy(F.gaze).applyMatrix4(_fm); _fw.y -= 0.14;
      if (_fw.z > 0.05) { gx = clamp(Math.atan2(_fw.x, _fw.z), -0.5, 0.5); gy = clamp(-Math.atan2(_fw.y, Math.hypot(_fw.x, _fw.z)), -0.3, 0.3); }
    }
    const gk = 1 - Math.exp(-(F.gaze ? 14 : 30) * dt); F.gx = lerp(F.gx, gx, gk); F.gy = lerp(F.gy, gy, gk);
    B.eyeL.rotation.set(F.gy, F.gx, 0); B.eyeR.rotation.set(F.gy, F.gx, 0);
  }
}
// ---------------- one smooth skinned mesh per person
// The rig's Groups (hips, chest, arms, …) act as bones; every part is welded into a single mesh whose
// vertices near a joint are shared between the two bones, so elbows, knees, shoulders and hips bend
// smoothly instead of showing seams. Extra face bones: jaw (talking), eyes (gaze), lids (blinks), brows.
const SK_BONES = ['body', 'hips', 'chest', 'headG', 'armL', 'foreL', 'armR', 'foreR', 'legL', 'kneeL', 'legR', 'kneeR'];
const SK_PARTS = [['torso', 'chest'], ['hips', 'hips'], ['head', 'headG'], ['upper', 'armL'], ['upper', 'armR'], ['foreL', 'foreL'], ['fore', 'foreR'], ['thighL', 'legL'], ['thighR', 'legR'], ['shin', 'kneeL'], ['shin', 'kneeR']];
const SK_FACE = ['jaw', 'eyeL', 'eyeR', 'lidL', 'lidR', 'browL', 'browR'];   // bone indices 12…18 = tag 1…7
const BI = {}; SK_BONES.concat(SK_FACE).forEach((n, i) => { BI[n] = i; });
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// [bone, weight] of the second bone a vertex is shared with (the first is the part's own bone)
function skinBlend(bone, x, y, z, tag) {
  switch (bone) {
    case 'chest': {
      if (y > 1.5 && Math.abs(x) < 0.085) return ['headG', 0.6 * ss(1.5, 1.6, y)];   // neck turns with the head
      if (y < 1.11) return ['hips', 0.5 * ss(1.11, 0.98, y)];
      const a = Math.abs(x); if (a > 0.12 && y > 1.32) return [x < 0 ? 'armL' : 'armR', 0.42 * ss(0.12, 0.21, a) * ss(1.32, 1.42, y)];   // shoulders
      return null;
    }
    case 'hips': {
      if (y > 0.99) return ['chest', 0.5 * ss(0.99, 1.08, y)];
      if (y < 0.95) return [x < 0 ? 'legL' : 'legR', 0.55 * ss(0.015, 0.09, Math.abs(x)) * ss(0.95, 0.76, y)];   // pelvis, skirts and coats follow the legs
      return null;
    }
    case 'headG': {
      if (tag >= 1 && tag <= 7) return [SK_FACE[tag - 1], 1];
      if (tag === 8) return ['jaw', ss(0.077, 0.058, y) * ss(-0.005, 0.045, z)];
      return null;
    }
    case 'armL': case 'armR': {
      if (y > -0.07) return ['chest', 0.34 * ss(-0.07, 0.03, y)];
      if (y < -0.21) return [bone === 'armL' ? 'foreL' : 'foreR', 0.5 * ss(-0.21, -0.31, y)];
      return null;
    }
    case 'foreL': case 'foreR': return y > -0.08 ? [bone === 'foreL' ? 'armL' : 'armR', 0.5 * ss(-0.08, 0.02, y)] : null;
    case 'legL': case 'legR': {
      if (y > -0.08) return ['hips', 0.3 * ss(-0.08, 0.02, y)];
      if (y < -0.37) return [bone === 'legL' ? 'kneeL' : 'kneeR', 0.5 * ss(-0.37, -0.48, y)];
      return null;
    }
    case 'kneeL': case 'kneeR': return y > -0.08 ? [bone === 'kneeL' ? 'legL' : 'legR', 0.5 * ss(-0.08, 0.03, y)] : null;
  }
  return null;
}
const _nm = new THREE.Matrix3(), _sv = new THREE.Vector3();
function buildSkinGeo(G, rest) {
  if (G.skinGeo) return G.skinGeo;
  const parts = []; let nv = 0, ni = 0;
  for (const [slot, bone] of SK_PARTS) { const g = G[slot]; if (!g) continue; parts.push([g, bone, rest[slot + '|' + bone]]); nv += g.attributes.position.count; ni += g.index.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), rm = new Float32Array(nv * 2), pat = new Float32Array(nv * 4), pp = new Float32Array(nv * 3);
  const si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4), idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let vo = 0, io = 0;
  for (const [g, bone, M] of parts) {
    const P = g.attributes.position, N = g.attributes.normal, n = P.count, bt = g.attributes.bt ? g.attributes.bt.array : null;
    _nm.getNormalMatrix(M);
    col.set(g.attributes.color.array, vo * 3); rm.set(g.attributes.rm.array, vo * 2); pat.set(g.attributes.pat.array, vo * 4); pp.set(P.array, vo * 3);
    const b0 = BI[bone];
    for (let k = 0; k < n; k++) {
      const x = P.getX(k), y = P.getY(k), z = P.getZ(k), j = vo + k;
      _sv.set(x, y, z).applyMatrix4(M); pos[j * 3] = _sv.x; pos[j * 3 + 1] = _sv.y; pos[j * 3 + 2] = _sv.z;
      _sv.set(N.getX(k), N.getY(k), N.getZ(k)).applyMatrix3(_nm).normalize(); nor[j * 3] = _sv.x; nor[j * 3 + 1] = _sv.y; nor[j * 3 + 2] = _sv.z;
      const bl = skinBlend(bone, x, y, z, bt ? Math.round(bt[k]) : 0);
      si[j * 4] = b0; sw[j * 4] = 1;
      if (bl && bl[1] > 0.001) { si[j * 4] = BI[bl[0]]; sw[j * 4] = bl[1]; si[j * 4 + 1] = b0; sw[j * 4 + 1] = 1 - bl[1]; }
    }
    const a = g.index.array; for (let k = 0; k < a.length; k++) idx[io + k] = a[k] + vo; io += a.length; vo += n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setAttribute('rm', new THREE.BufferAttribute(rm, 2)); out.setAttribute('pat', new THREE.BufferAttribute(pat, 4)); out.setAttribute('pp', new THREE.BufferAttribute(pp, 3));
  out.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); out.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  // the separate parts are only needed as keys now (never drawn): drop their data
  for (const [g] of parts) { for (const k of Object.keys(g.attributes)) g.deleteAttribute(k); g.setIndex(null); }
  return (G.skinGeo = out);
}
function skinHuman(h, G) {
  const o = h.look, fc = (o.face || [0, 0, 0])[1], k = 1.07, oy = -0.008;
  // face bones, placed where the head mesh puts their features (head mesh: scale 1.07, y −0.008)
  const ex = 0.036 + fc * 0.002, F = {
    jaw: [0, 0.1, 0.0], eyeL: [-ex, 0.133, 0.086], eyeR: [ex, 0.133, 0.086], lidL: [-ex, 0.133, 0.088], lidR: [ex, 0.133, 0.088], browL: [-0.04, 0.158, 0.099], browR: [0.04, 0.158, 0.099],
  };
  h.face = {};
  for (const n of SK_FACE) { const b = new THREE.Object3D(); const [x, y, z] = F[n]; b.position.set(x * k, y * k + oy, z * k); h.headG.add(b); h.face[n] = b; }
  h.g.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(h.body.matrixWorld).invert(), rest = {}, olds = [];
  for (const [slot, bone] of SK_PARTS) {
    const B = h[bone], g = G[slot]; if (!g) continue;
    const m = B.children.find(c => c.isMesh && c.geometry === g); if (!m) return false;
    rest[slot + '|' + bone] = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld); olds.push(m);
  }
  const bones = SK_BONES.map(n => h[n]).concat(SK_FACE.map(n => h.face[n]));
  const inverses = bones.map(b => new THREE.Matrix4().multiplyMatrices(inv, b.matrixWorld).invert());
  for (const m of olds) m.parent.remove(m);
  const mesh = new THREE.SkinnedMesh(buildSkinGeo(G, rest), peopleMat);
  mesh.castShadow = olds[0].castShadow; mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.7);
  h.g.add(mesh); mesh.bind(new THREE.Skeleton(bones, inverses), new THREE.Matrix4());
  h.skin = mesh; h.skRest = rest;
  h.fx = { blink: rand(1, 4), bk: 0, jaw: 0, talk: 0, gaze: null, gx: 0, gy: 0, sx: 0, sy: 0, sacT: 0, brow: 0, lid: 0, expr: null, exprT: 0, seed: rand(0, 100) };
  FACES.add(h);
  return true;
}
// ---------------- hand props
const PROP_GEOS = {};
function propGeo(kind, c) {
  const k = kind + ':' + c; if (PROP_GEOS[k]) return PROP_GEOS[k];
  const P = HPRIM, L = [];
  if (kind === 'phone') { L.push(hq(P.box(0.07, 0.14, 0.009), 0x15171c, 'metal', 0, 0, 0)); L.push(hq(P.box(0.062, 0.128, 0.002), 0x2a4a7a, 'eye', 0, 0, 0.0055)); }
  else if (kind === 'coffee') { L.push(hq(P.cyl(0.04, 0.032, 0.13, 14), 0xf2efe8, 'cloth', 0, 0, 0)); L.push(hq(P.cyl(0.042, 0.042, 0.014, 14), 0x2a2a2a, 'rubber', 0, 0.07, 0)); L.push(hq(P.cyl(0.041, 0.037, 0.05, 14), 0x8a5a2a, 'cloth', 0, -0.005, 0)); }
  else if (kind === 'shopbag') { L.push(hq(P.box(0.24, 0.3, 0.1), c, 'cloth', 0, -0.17, 0)); for (const s of [-1, 1]) L.push(hq(TOR(0.04, 0.005, 4, 10, Math.PI), shade(c, 0.7), 'cloth', s * 0.03, -0.02, 0, 0, Math.PI / 2, 0)); }
  else if (kind === 'handbag') { L.push(hq(P.box(0.22, 0.15, 0.08), c, 'leather', 0, -0.2, 0)); L.push(hq(TOR(0.07, 0.008, 5, 14, Math.PI), shade(c, 0.8), 'leather', 0, -0.13, 0)); L.push(hq(P.box(0.04, 0.02, 0.085), 0xd8c070, 'metal', 0, -0.17, 0)); }
  else if (kind === 'briefcase') { L.push(hq(P.box(0.4, 0.28, 0.08), c, 'leather', 0, -0.19, 0)); L.push(hq(P.box(0.1, 0.02, 0.02), 0x1a1a1a, 'leather', 0, -0.04, 0)); for (const s of [-1, 1]) L.push(hq(P.box(0.02, 0.02, 0.085), 0xc0c0c0, 'metal', s * 0.1, -0.08, 0)); }
  return (PROP_GEOS[k] = mergeI(L));
}
function attachPeopleProps(h, o) {
  // level of detail: swap every body part to a lighter mesh when far from the camera
  if (o.glb && hooks.makeGlbPerson) hooks.makeGlbPerson(h, o);   // built on a base model (entities/glb-people)
  const G = o.glb ? null : buildPeopleGeos(o), slots = ['torso', 'hips', 'head', 'upper', 'fore', 'foreL', 'thighL', 'thighR', 'shin'];
  if (o.glb) { /* the model has its own level of detail handling */ }
  else if (h.torso && h.torso.material === peopleMat && skinHuman(h, G)) {
    h.lod = false; h.setLod = lo => { if (h.lod === lo) return; h.lod = lo; h.skin.geometry = buildSkinGeo(buildPeopleGeos(o, lo), h.skRest); };
  } else {
    h.lodSlots = []; h.g.traverse(m => { if (m.isMesh) for (const k of slots) if (m.geometry === G[k]) { h.lodSlots.push([m, k]); break; } });
    h.lod = false; h.setLod = lo => { if (h.lod === lo) return; h.lod = lo; const g2 = buildPeopleGeos(o, lo); for (const [m, k] of h.lodSlots) m.geometry = g2[k]; };
  }
  if (!o.prop) return;
  const c = o.prop === 'shopbag' ? pick([0xf2f2f2, 0xe8d8b8, 0xd94040, 0x1a1a1a, 0x3ab3c4]) : o.prop === 'handbag' ? pick([0x1a1a1a, 0x8a1f2a, 0xc9b28a, 0x5a3a22]) : o.prop === 'briefcase' ? pick([0x2a1a10, 0x1a1a1a]) : 0;
  const m = new THREE.Mesh(propGeo(o.prop, c), peopleMat); m.castShadow = false;
  if (o.prop === 'phone') { m.position.set(0, -0.33, 0.035); m.rotation.set(-0.3, 0, 0); h.foreR.add(m); }
  else if (o.prop === 'coffee') { m.position.set(0, -0.32, 0.04); m.rotation.set(1.3, 0, 0); h.foreL.add(m); }
  else { m.position.set(0, -0.33, 0); h.foreL.add(m); }
  h.prop = m;
}
// ---------------- walking personalities
function personalize(p) {
  const L = p.h.look; if (!L || !L.v2) return;
  // everyone walks a little differently
  const f = !!L.female, old = L.age === 'old', young = L.age === 'young';
  p.gp = { arm: rand(0.7, 1.25) * (old ? 0.6 : 1), bounce: rand(0.6, 1.4) * (old ? 0.6 : 1), sway: (f ? rand(1.4, 2.4) : rand(0.6, 1.3)), lean: rand(-0.03, 0.07) + (old ? 0.08 : 0),
    splay: rand(0, 0.14), swag: !f && young && Math.random() < 0.35 ? rand(0.6, 1) : 0, tilt: rand(-0.06, 0.06), elbow: rand(0, 0.35), look: rand(0.4, 1) };
  if (L.gait === 'jog') p.walkSpeed = rand(3.0, 3.8);
  else if (L.gait === 'elder') p.walkSpeed = rand(0.85, 1.15);
  else if (L.gait === 'brisk') p.walkSpeed = rand(1.7, 2.1);
  else if (L.gait === 'phone') p.walkSpeed = rand(1.0, 1.35);
}
function peopleOverlay(p) {
  const h = p.h, L = h.look; if (!L || !L.v2 || !p.alive) return;
  const busy = p.state === 'flee' || p.state === 'handsup' || p.state === 'calling' || p.state === 'surrender' || p.state === 'hail' || (p.umbrella && p.umbrella.visible);
  if (h.prop) h.prop.visible = !(busy && L.prop === 'phone' && p.state !== 'calling');
  if (busy) return;
  const t = game.elapsed, sp = p.speedNow || 0, ph = h.phase;
  switch (L.gait) {
    case 'phone': h.armR.rotation.set(-0.7, 0.25, -0.1); h.foreR.rotation.set(-1.55, 0, 0); h.headG.rotation.x = 0.4; h.chest.rotation.x = 0.06; if (sp < 0.2) { h.armL.rotation.set(-0.6, -0.2, 0.1); h.foreL.rotation.set(-1.6, 0, 0); } break;
    case 'pockets': h.armL.rotation.set(0.12 + Math.sin(ph) * 0.06, 0, 0.22); h.armR.rotation.set(0.12 - Math.sin(ph) * 0.06, 0, -0.22); h.foreL.rotation.set(-0.55, 0, 0); h.foreR.rotation.set(-0.55, 0, 0); break;
    case 'elder': h.chest.rotation.x = 0.16; h.headG.rotation.x = -0.12; h.armL.rotation.x *= 0.5; h.armR.rotation.x *= 0.5; h.body.rotation.x = 0.06; break;
    case 'brisk': h.armL.rotation.x *= 1.2; h.armR.rotation.x *= 1.2; h.foreL.rotation.x -= 0.25; h.foreR.rotation.x -= 0.25; break;
    case 'jog': if (sp > 1.5) { h.foreL.rotation.x = -1.6; h.foreR.rotation.x = -1.6; h.armL.rotation.z = 0.15; h.armR.rotation.z = -0.15; } break;
  }
  // standing around: their own stance, weight shifts, breathing, little gestures; looking about
  const B = blOf(h), standing = !h.lod && sp < 0.2 && !p.crowdBusy && (p.state === 'walk' || p.state === 'stand' || p.state === 'wait' || p.state === 'idle');
  B.stillK = lerp(B.stillK || 0, standing ? 1 : 0, 1 - Math.exp(-(standing ? 3 : 9) * game.dtLast));
  if (B.stillK > 0.01) {
    if (!B.civ) { B.civ = true; B.stT = rand(15, 40); setStance(h, L.gait === 'phone' ? 'none' : stanceFor(L)); B.sk = 1; B.prev = null; }
    B.stT -= game.dtLast; if (B.stT <= 0) { B.stT = rand(15, 40); if (L.gait !== 'phone') setStance(h, stanceFor(L)); }
    const cold = (hooks.weather && hooks.weather.rain > 0.3) || game.time < 6 || game.time > 22;
    standLayer(h, game.dtLast, t, B.stillK);
    if (B.stillK > 0.8 && !B.g) {
      B.gNext -= game.dtLast;
      if (B.gNext <= 0) {
        B.gNext = rand(5, 15); const late = game.time > 22.5 || game.time < 5, holding = L.prop && L.prop !== 'phone';
        const g = cold && Math.random() < 0.5 ? pick(holding ? ['shiver', 'stamp'] : ['rub', 'shiver', 'stamp', 'collar']) : late && Math.random() < 0.3 && !holding ? 'yawn' : L.prop === 'phone' ? pick(['look', 'shift', 'headtilt']) : holding ? pick(['scratch', 'neck', 'cough', 'sniff', 'look', 'headtilt', 'shift', 'shoulders']) : pick(CIV_GESTURES);
        playGesture(h, g, holding ? false : undefined);
        if (hooks.civVocal && (g === 'cough' || g === 'yawn' || g === 'sniff')) hooks.civVocal(p, g, { vol: 0.8 });
      }
    }
  } else if (h.body.position.x) h.body.position.x = 0;
  if (!h.lod) civLook(p, h, B, sp);   // far away (low-detail mesh): too small to see where they look
  if (L.prop === 'coffee') { h.armL.rotation.set(-0.35, 0.15, 0.08); h.foreL.rotation.set(-1.45, 0, 0); }
  else if (L.prop === 'shopbag' || L.prop === 'handbag' || L.prop === 'briefcase') { h.armL.rotation.set(h.armL.rotation.x * 0.35, 0, 0.12); h.foreL.rotation.set(-0.1, 0, 0); }
  // personal walk style (only when strolling normally)
  const G = p.gp;
  if (G && sp > 0.3 && sp < 3 && p.state === 'walk' && !p.crowdBusy) {
    const amp = clamp(sp / 2, 0, 1), sn = Math.sin(ph);
    h.armL.rotation.x *= G.arm; h.armR.rotation.x *= G.arm; h.foreL.rotation.x -= G.elbow * amp; h.foreR.rotation.x -= G.elbow * amp;
    h.body.position.y *= G.bounce; h.hips.rotation.z *= G.sway; h.chest.rotation.x += G.lean; h.headG.rotation.x -= G.lean * 0.7;
    h.legL.rotation.y = -G.splay; h.legR.rotation.y = G.splay; h.headG.rotation.z = G.tilt;
    if (G.swag) { h.chest.rotation.z = sn * 0.06 * G.swag * amp; h.chest.rotation.y *= 1 + G.swag * 0.8; h.armL.rotation.z = 0.12 * G.swag; h.armR.rotation.z = -0.12 * G.swag; h.headG.rotation.z += sn * 0.04 * G.swag; }
  }
  // caught in the rain without an umbrella: hunch and shield your head
  if (hooks.weather && hooks.weather.rain > 0.35 && !(p.umbrella && p.umbrella.visible) && sp > 0.3 && !p.crowdBusy) {
    h.chest.rotation.x += 0.22; h.headG.rotation.x += 0.15;
    if (!L.prop) { h.armL.rotation.set(-2.3, 0.4, 0.35); h.foreL.rotation.set(-1.9, 0, 0); }
  }
}
// where a civilian looks: at the player when close (always if they have a gun out or are running at them), at people
// nearby, a glance around now and then — head and eyes, a little of the chest
const _lp = new THREE.Vector3();
function civLook(p, h, B, sp) {
  const G = p.cr && p.cr.group;
  if (p.crowdBusy || (G && (G.kind === 'hang' || G.talk > 0))) return;   // the crowd decides where they look (conversations, scenes)
  if (p.crowdLook) { lookAt(h, p.crowdLook.x, p.crowdLook.y, p.crowdLook.z, p.crowdLook.w === undefined ? 1 : p.crowdLook.w, game.dtLast); p.crowdLook = null; return; }
  const P = hooks.player; if (!P) return;
  B.ltT = (B.ltT || 0) - game.dtLast;
  if (B.ltT <= 0) {
    B.ltT = rand(1.2, 3.5);
    const d = Math.hypot(P.pos.x - p.pos.x, P.pos.z - p.pos.z), armed = P.weapon !== 'fist' && !P.car, fast = Math.hypot(P.vel.x, P.vel.z) > 6;
    if (!P.car && d < 8 && (armed || fast || Math.random() < (d < 4 ? 0.75 : 0.4))) B.lt = 'player';
    else if (P.car && d < 14 && P.car.speed > 8 && Math.random() < 0.6) B.lt = 'car';
    else if (Math.random() < 0.3) { const a = p.heading + rand(-1.2, 1.2), r = rand(4, 12); B.lt = 'pt'; B.lx = p.pos.x + Math.sin(a) * r; B.lz = p.pos.z + Math.cos(a) * r; B.ly = p.pos.y + rand(0.8, 2.6); }
    else if (Math.random() < 0.35) { const o = peds[(Math.random() * peds.length) | 0]; if (o && o !== p && o.alive && dist2(o.pos.x, o.pos.z, p.pos.x, p.pos.z) < 100) { B.lt = 'ped'; B.lo = o; } else B.lt = null; }
    else B.lt = null;
  }
  const w = sp > 0.3 ? 0.75 : 1;
  if (B.lt === 'player') { const P2 = P.human && P.human.headG ? P.human.headG.getWorldPosition(_lp) : _lp.set(P.pos.x, P.pos.y + 1.6, P.pos.z); lookAt(h, P2.x, P2.y, P2.z, w, game.dtLast); }
  else if (B.lt === 'car' && P.car) lookAt(h, P.car.pos.x, P.car.pos.y + 1, P.car.pos.z, w, game.dtLast, { speed: 8 });
  else if (B.lt === 'pt') lookAt(h, B.lx, B.ly, B.lz, w * 0.8, game.dtLast, { speed: 3 });
  else if (B.lt === 'ped' && B.lo && B.lo.alive) lookAt(h, B.lo.pos.x, B.lo.pos.y + 1.55, B.lo.pos.z, w, game.dtLast, { speed: 4 });
  else lookAway(h, game.dtLast);
}
// ---------------- ped deaths: fall away from the shot; tumble when hit by a car
function pedDeathPhysics(p, dt) {
  const h = p.h, sp = Math.hypot(p.vel.x, p.vel.z);
  if (p.tumble === undefined) {
    p.tumble = sp > 6 || p.vel.y > 3 ? 1 : 0; p.spin = 0; p.fallSign = 1;
    if (p.vel.lengthSq() > 0.01) { const fa = Math.atan2(p.vel.x, p.vel.z), da = angDiff(p.heading, fa); p.fallSign = Math.abs(da) < Math.PI / 2 ? -1 : 1; }   // pushed forward → face down
    p.spinAxisY = Math.atan2(p.vel.x, p.vel.z);
  }
  if (p.tumble > 0) {
    const ground = groundAt(p.pos.x, p.pos.z), air = p.pos.y > ground + 0.05;
    p.spin += dt * (air ? clamp(sp * 1.1, 3, 14) : sp * 2.2);
    h.relax(0);
    h.g.rotation.y = p.spinAxisY;
    h.body.rotation.set(p.spin, 0, Math.sin(p.spin * 0.7) * 0.5); h.body.position.y = 0.9 * clamp((p.pos.y - ground) / 1.5, 0, 1) + 0.25;
    const fl = game.elapsed * 13;
    h.armL.rotation.set(-2 + Math.sin(fl) * 0.9, 0, 0.8); h.armR.rotation.set(-1.6 + Math.cos(fl) * 0.9, 0, -0.8); h.legL.rotation.x = Math.sin(fl * 0.8) * 0.9; h.legR.rotation.x = -Math.sin(fl * 0.8) * 0.9; h.kneeL.rotation.x = 0.8; h.kneeR.rotation.x = 0.4;
    if (!air && sp < 1.2) { p.tumble = 0; const m = ((p.spin % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2); p.fallSign = m < Math.PI ? -1 : 1; p.heading = p.spinAxisY; h.fall = 0.55; }
    return true;
  }
  return false;
}
function pedDiePose(h, dt, sign) {
  if (h.fx) { h.fx.expr = 'dead'; h.fx.exprT = 1; h.fx.talk = 0; h.fx.gaze = null; }
  if (sign > 0) return h.die(dt);
  h.fall = Math.min(1, h.fall + dt * 3.2); const k = smooth(0, 1, h.fall);
  h.body.rotation.x = Math.PI / 2 * k; h.body.position.y = 0.16 * h.fall;
  h.armR.rotation.set(-0.6 * k, 0, -0.9 * k); h.armL.rotation.set(-0.4 * k, 0, 1.0 * k); h.foreL.rotation.x = -0.8 * k; h.foreR.rotation.x = -0.5 * k;
  h.legL.rotation.x = 0.1 * k; h.legR.rotation.x = -0.25 * k; h.kneeL.rotation.x = 0.5 * k; h.kneeR.rotation.x = 0.1 * k;
  h.headG.rotation.set(-0.3 * k, 0.9 * k, 0);
}
// distance-based detail for everyone on the street
const PLOD_STATE = { t: 0 };
function updatePeopleLod(dt) {
  PLOD_STATE.t -= dt; if (PLOD_STATE.t > 0) return; PLOD_STATE.t = 0.35;
  const c = camera.position, near = 26 * 26, far = 30 * 30;
  for (const p of peds) { const h = p.h; if (!h.setLod) continue; const d = dist2(c.x, c.z, h.g.position.x, h.g.position.z); if (d > far && !h.lod) h.setLod(true); else if (d < near && h.lod) h.setLod(false); }
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get faceSay() { return faceSay; }, get faceExpr() { return faceExpr; }, get skinHuman() { return skinHuman; }, get peopleMat() { return peopleMat; }, get PEOPLE_U() { return PEOPLE_U; }, get propGeo() { return propGeo; }, get attachPeopleProps() { return attachPeopleProps; }, get buildPeopleGeos() { return buildPeopleGeos; }, get pedDeathPhysics() { return pedDeathPhysics; }, get pedDiePose() { return pedDiePose; }, get peopleOverlay() { return peopleOverlay; }, get personalize() { return personalize; }, get randomCivLook2() { return randomCivLook2; } });

export { SKINS2, buildGlbExtras, normLook, updatePeopleLod, updateFaces, faceSay, faceExpr, FACES, peopleMat, PEOPLE_U, propGeo, randomCivLook2 };

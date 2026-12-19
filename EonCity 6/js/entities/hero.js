// entities/hero.js — built-in fallback hero model
// Code moved verbatim from the single-file EonCity.html (former section 21_hero)
import * as THREE from 'three';
import { hooks, defineHooks } from '../core/hooks.js';
import { clamp, lerp, mulberry32 } from '../core/utils.js';
import { HPRIM, hpart, shade } from './human.js';
// =====================================================================
//  HERO — the player character, modelled after the concept art:
//  distressed black leather biker jacket over a charcoal tee, dark
//  worn jeans, a brown belt plus a slung gun belt, thigh holster (right)
//  and magazine/knife pouch rig (left), fingerless gloves, laced combat
//  boots, messy dark hair and a short full beard.
//  One mesh per limb; per-vertex colour + roughness/metalness so the
//  leather shines, the denim is matte and the buckles are metal.
// =====================================================================
const HERO_RM = { cloth: [0.9, 0], denim: [0.82, 0], leather: [0.36, 0.08], worn: [0.55, 0.04], metal: [0.28, 0.9], skin: [0.62, 0], hair: [0.62, 0], beard: [0.9, 0], eye: [0.15, 0], rubber: [0.95, 0] };
const heroMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, envMapIntensity: 1.1, side: THREE.DoubleSide });
heroMat.onBeforeCompile = sh => {
  sh.vertexShader = 'attribute vec2 rm;\nvarying vec2 vRM;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRM = rm;');
  sh.fragmentShader = 'varying vec2 vRM;\n' + sh.fragmentShader
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vRM.x;')
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vRM.y;');
};
heroMat.customProgramCacheKey = () => 'heroRM';
// a part: geometry + colour + surface kind, with optional "distress" (worn leather / faded denim)
function hp(geo, color, kind, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, wear = 0) {
  const g = hpart(geo, color, x, y, z, rx, ry, rz, sx, sy, sz), n = g.attributes.position.count, rm = new Float32Array(n * 2), R = HERO_RM[kind] || HERO_RM.cloth;
  const p = g.attributes.position, c = g.attributes.color, nr = g.attributes.normal;
  for (let k = 0; k < n; k++) {
    rm[k * 2] = R[0]; rm[k * 2 + 1] = R[1];
    if (wear) {
      const X = p.getX(k), Y = p.getY(k), Z = p.getZ(k);
      const nz = 0.5 + 0.45 * Math.sin(X * 19 + Y * 7 + 1.3) * Math.sin(Z * 17 + Y * 13) + 0.12 * Math.sin(Y * 38 + X * 27);
      if (kind === 'leather') {   // scuffed: brown-grey highlights on edges and creases, darker patches
        const s = clamp((nz - 0.6) * 1.8, 0, 1) * wear * 0.8, d = 0.88 + 0.2 * nz;
        c.setXYZ(k, lerp(c.getX(k) * d, 0.11, s), lerp(c.getY(k) * d, 0.08, s), lerp(c.getZ(k) * d, 0.055, s));
        rm[k * 2] = lerp(R[0], 0.7, s);
      } else {                    // faded denim: lighter on the fronts of the legs
        const f = 1 + wear * (0.55 * Math.max(0, nr ? nr.getZ(k) : 0) + 0.35 * (nz - 0.5));
        c.setXYZ(k, c.getX(k) * f, c.getY(k) * f, c.getZ(k) * f * 1.04);
      }
    }
  }
  g.setAttribute('rm', new THREE.BufferAttribute(rm, 2)); return g;
}
function heroMerge(list) {
  let n = 0; list.forEach(g => n += g.attributes.position.count);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), rm = new Float32Array(n * 2); let o = 0;
  for (const g of list) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); col.set(g.attributes.color.array, o * 3); rm.set(g.attributes.rm.array, o * 2); o += g.attributes.position.count; }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3)); out.setAttribute('rm', new THREE.BufferAttribute(rm, 2));
  out.computeBoundingSphere(); return out;
}
// open-front shell (jacket body): cylinder with a gap at the front (theta 0 = +z)
const shell = (rt, rb, h, gap, seg = 28, hs = 4) => new THREE.CylinderGeometry(rt, rb, h, seg, hs, true, gap / 2, Math.PI * 2 - gap);
const ring = (r, h, seg = 20) => new THREE.CylinderGeometry(r, r, h, seg, 1, true);
let HERO_GEOS = null;
function buildHeroGeos(o) {
  if (HERO_GEOS) return HERO_GEOS;
  const P = HPRIM, skin = o.skin, tee = o.shirt, denim = o.pants, hair = o.hair, beard = o.beardColor || 0x1f1a16;
  const LEA = o.jacket, BRN = o.belt, BRN2 = 0x2e2117, GLV = 0x121212, BOOT = 0x141414, MET = 0xb9bcc0, BRASS = 0x9b8456;
  // ---- torso (body space, waist ≈ 1.04, shoulders ≈ 1.47)
  const T = [];
  T.push(hp(P.cyl(0.178, 0.148, 0.42, 20), tee, 'cloth', 0, 1.25, 0, 0, 0, 0, 1, 1, 0.6));                        // tee body
  T.push(hp(P.sph(0.118, 16, 10), tee, 'cloth', 0, 1.36, 0.012, 0, 0, 0, 1.38, 0.76, 0.94));                         // chest under the tee
  T.push(hp(ring(0.064, 0.022, 16), shade(tee, 0.8), 'cloth', 0, 1.478, 0.004));                                     // crew neck
  T.push(hp(shell(0.207, 0.172, 0.4, 0.86, 32, 12), LEA, 'leather', 0, 1.27, 0, 0, 0, 0, 1, 1, 0.66, 0.5));                   // jacket body (open front)
  T.push(hp(new THREE.CylinderGeometry(0.176, 0.174, 0.03, 24, 1, true), shade(LEA, 0.85), 'leather', 0, 1.075, 0, 0, 0, 0, 1, 1, 0.66, 1)); // hem band
  T.push(hp(P.cap(0.064, 0.29, 12), LEA, 'leather', 0, 1.442, -0.012, 0, 0, Math.PI / 2, 1, 0.8, 0.95, 1));           // shoulders
  for (const s of [-1, 1]) {
    T.push(hp(P.box(0.07, 0.19, 0.012), shade(LEA, 0.95), 'leather', s * 0.088, 1.385, 0.118, -0.1, s * 0.42, s * -0.4, 1, 1, 1, 0.5));  // wide lapels
    T.push(hp(P.box(0.05, 0.045, 0.012), shade(LEA, 0.9), 'leather', s * 0.098, 1.468, 0.092, -0.25, s * 0.6, s * 0.45, 1, 1, 1, 0.5));       // collar points
    T.push(hp(P.sph(0.0075, 6, 4), MET, 'metal', s * 0.118, 1.32, 0.118));                                                         // lapel snaps
    T.push(hp(P.box(0.06, 0.012, 0.04), shade(LEA, 0.85), 'leather', s * 0.15, 1.508, -0.005, 0, 0, s * -0.12));                     // epaulettes
    T.push(hp(P.sph(0.006, 6, 4), MET, 'metal', s * 0.115, 1.512, 0.005));
  }
  T.push(hp(shell(0.082, 0.098, 0.07, 1.6, 16, 1), LEA, 'leather', 0, 1.495, -0.006, 0, 0, 0, 1, 1, 0.92, 1));        // collar round the back
  T.push(hp(P.box(0.006, 0.3, 0.006), MET, 'metal', -0.075, 1.24, 0.108, -0.05, 0, 0.04));                              // main zip on the open edge
  T.push(hp(P.box(0.006, 0.1, 0.006), MET, 'metal', 0.135, 1.33, 0.1, 0, 0.62, -0.55));                                  // diagonal chest zip pocket
  T.push(hp(P.box(0.074, 0.045, 0.012), shade(LEA, 0.9), 'leather', 0.115, 1.13, 0.095, 0, 0.62, 0, 1, 1, 1, 1));    // flap pocket
  T.push(hp(P.sph(0.006, 6, 4), MET, 'metal', 0.11, 1.12, 0.104));
  T.push(hp(P.box(0.006, 0.1, 0.006), MET, 'metal', -0.14, 1.2, 0.085, 0, -0.7, 0.2));                                    // side pocket zip
  // belt + buckle
  T.push(hp(P.cyl(0.155, 0.155, 0.042, 22), BRN, 'leather', 0, 1.042, 0, 0, 0, 0, 1, 1, 0.68, 0.6));
  T.push(hp(P.box(0.052, 0.04, 0.012), MET, 'metal', 0, 1.042, 0.108)); T.push(hp(P.box(0.03, 0.022, 0.014), BRN, 'leather', 0, 1.042, 0.108));
  const N = [hp(P.cyl(0.064, 0.074, 0.11, 14), skin, 'skin', 0, 1.53, 0)];
  // ---- pelvis + slung gun belt
  const H = [hp(P.sph(0.165, 16, 10), denim, 'denim', 0, 0.97, 0, 0, 0, 0, 1.0, 0.55, 0.62, 0.6)];
  H.push(hp(new THREE.CylinderGeometry(0.172, 0.172, 0.045, 24, 1, true), BRN2, 'leather', 0, 0.955, 0, 0, 0, -0.14, 1, 1, 0.7, 0.8));
  H.push(hp(P.box(0.045, 0.04, 0.012), MET, 'metal', -0.02, 0.962, 0.118, 0, 0, -0.14));
  H.push(hp(P.box(0.012, 0.03, 0.012), MET, 'metal', 0.13, 0.94, 0.09));
  // ---- head (head-group space)
  const Hd = [], eye = 0x3a2a1e;
  Hd.push(hp(P.sph(0.108, 22, 16), skin, 'skin', 0, 0.12, 0, 0, 0, 0, 0.93, 1.12, 1.0));
  Hd.push(hp(P.sph(0.082, 14, 10), skin, 'skin', 0, 0.062, 0.024, 0, 0, 0, 1.14, 0.82, 1.02));                      // strong jaw
  Hd.push(hp(P.sph(0.03, 10, 8), skin, 'skin', 0, 0.172, 0.082, 0, 0, 0, 2.6, 0.55, 0.6));                            // brow ridge
  for (const s of [-1, 1]) {
    Hd.push(hp(P.sph(0.025, 8, 6), skin, 'skin', s * 0.1, 0.115, -0.005, 0, 0, 0, 0.55, 1, 0.9));
    Hd.push(hp(P.sph(0.022, 8, 6), skin, 'skin', s * 0.052, 0.112, 0.068, 0, 0, 0, 1.1, 0.7, 0.7));          // cheekbones
    Hd.push(hp(P.sph(0.0155, 10, 8), 0xeee9e0, 'eye', s * 0.037, 0.134, 0.09, 0, 0, 0, 1.15, 0.6, 0.5));
    Hd.push(hp(P.sph(0.0088, 8, 6), eye, 'eye', s * 0.037, 0.134, 0.0975, 0, 0, 0, 1, 1, 0.4));
    Hd.push(hp(P.box(0.036, 0.008, 0.01), shade(skin, 0.66), 'skin', s * 0.037, 0.1425, 0.097, 0, 0, s * 0.06));          // heavy upper lids
    Hd.push(hp(P.box(0.03, 0.004, 0.008), shade(skin, 0.75), 'skin', s * 0.037, 0.125, 0.096));                         // tired lower lids
    Hd.push(hp(P.box(0.044, 0.011, 0.012), shade(hair, 0.95), 'hair', s * 0.04, 0.157, 0.098, 0, 0, s * 0.16));       // low, stern brows
    Hd.push(hp(P.box(0.01, 0.05, 0.022), beard, 'beard', s * 0.097, 0.105, 0.03, 0, 0, 0));                              // sideburns
  }
  Hd.push(hp(P.sph(0.017, 10, 8), shade(skin, 0.95), 'skin', 0, 0.112, 0.099, -0.25, 0, 0, 0.75, 1.6, 0.95)); Hd.push(hp(P.sph(0.0125, 8, 6), shade(skin, 0.92), 'skin', 0, 0.097, 0.108)); for (const s of [-1, 1]) Hd.push(hp(P.sph(0.007, 6, 4), shade(skin, 0.8), 'skin', s * 0.011, 0.094, 0.104));
  // short full beard + moustache, mouth set in front
  { const bg = new THREE.SphereGeometry(0.0842, 20, 14, Math.PI * 0.1, Math.PI * 1.8, Math.PI * 0.4, Math.PI * 0.6); Hd.push(hp(bg, beard, 'beard', 0, 0.062, 0.024, 0, 0, 0, 1.16, 0.84, 1.04)); }
  Hd.push(hp(P.sph(0.03, 10, 8), beard, 'beard', 0, 0.026, 0.085, 0, 0, 0, 1.25, 0.8, 0.9));   // chin
  for (const s of [-1, 1]) Hd.push(hp(P.box(0.03, 0.009, 0.014), beard, 'beard', s * 0.017, 0.0845, 0.11, 0, 0, s * -0.22));   // moustache
  Hd.push(hp(P.box(0.034, 0.008, 0.008), 0x8a5646, 'skin', 0, 0.072, 0.1135));
  // messy, tousled hair
  Hd.push(hp(P.dome(0.112, 0.52), hair, 'hair', 0, 0.122, -0.006, -0.42, 0, 0, 0.97, 1.16, 1.07));
  Hd.push(hp(P.sph(0.104, 12, 8), hair, 'hair', 0, 0.125, -0.04, 0, 0, 0, 0.97, 1.03, 0.86));
  const R = mulberry32(4242);
  for (let k = 0; k < 34; k++) {
    const a = (R() - 0.5) * 2.6, b = R() * 1.2, r = 0.104 + R() * 0.008;
    const x = Math.sin(a) * Math.sin(b) * r, y = 0.13 + Math.cos(b) * r * 1.08, z = Math.cos(a) * Math.sin(b) * r * 0.95 - 0.01;
    if (z > 0.07 && y < 0.2) continue;                                       // keep the forehead clear
    Hd.push(hp(new THREE.ConeGeometry(0.016 + R() * 0.009, 0.05 + R() * 0.035, 5), shade(hair, 0.85 + R() * 0.4), 'hair', x, y, z, -1.0 + R() * 0.5 - b * 0.5, a * 0.4, (R() - 0.5) * 1.0 - x * 5));
  }
  for (const s of [-1, 0.4]) Hd.push(hp(new THREE.ConeGeometry(0.012, 0.07, 4), hair, 'hair', s * 0.03, 0.2, 0.085, 2.4, 0, s * 0.4));   // strands falling forward
  // ---- arms: leather sleeves with creases, fingerless gloves
  const UA = [hp(P.cap(0.064, 0.2, 14), LEA, 'leather', 0, -0.14, 0, 0, 0, 0, 1, 1, 1, 1), hp(P.sph(0.066, 14, 10), LEA, 'leather', 0, -0.015, 0, 0, 0, 0, 1, 0.85, 1, 1)];
  for (const y of [-0.1, -0.2]) UA.push(hp(new THREE.TorusGeometry(0.063, 0.006, 5, 16), shade(LEA, 0.8), 'leather', 0, y, 0, Math.PI / 2 + 0.2, 0, 0, 1, 1, 1, 1));
  const fore = left => {
    const F = [hp(P.cap(0.057, 0.17, 14), LEA, 'leather', 0, -0.12, 0, 0, 0, 0, 1, 1, 1, 1)];
    F.push(hp(ring(0.06, 0.03, 14), shade(LEA, 0.8), 'leather', 0, -0.225, 0));
    F.push(hp(P.box(0.005, 0.05, 0.005), MET, 'metal', 0, -0.21, -0.058));                                          // cuff zip
    F.push(hp(P.sph(0.048, 12, 8), GLV, 'leather', 0, -0.282, 0.004, 0, 0, 0, 0.78, 0.95, 0.56));                    // glove
    F.push(hp(P.box(0.06, 0.012, 0.036), shade(GLV, 1.4), 'leather', 0, -0.262, 0.004));                              // strap
    F.push(hp(P.sph(0.004, 4, 4), MET, 'metal', left ? -0.02 : 0.02, -0.262, 0.024));
    for (let k = 0; k < 4; k++) F.push(hp(P.cap(0.0095, 0.03, 6), skin, 'skin', (k - 1.5) * 0.017, -0.335, 0.008, 0.25, 0, 0));   // bare fingers
    F.push(hp(P.cap(0.011, 0.028, 6), skin, 'skin', left ? -0.034 : 0.034, -0.3, 0.02, 0.4, 0, left ? -0.6 : 0.6));
    return F;
  };
  // ---- legs: worn jeans; right thigh holster, left thigh pouch rig
  const thigh = side => {
    const L = [hp(P.cap(0.086, 0.28, 14), denim, 'denim', 0, -0.22, 0, 0, 0, 0, 1, 1, 1, 0.7)];
    L.push(hp(ring(0.094, 0.026, 18), BRN2, 'leather', 0, -0.2, 0, 0, 0, 0, 1, 1, 1, 0.8));                          // thigh strap
    L.push(hp(P.box(0.014, 0.022, 0.012), MET, 'metal', side * 0.05, -0.2, 0.08));
    L.push(hp(P.box(0.03, 0.13, 0.012), BRN2, 'leather', side * 0.088, -0.03, 0.0, 0, 0, side * 0.1, 1, 1, 1, 0.8)); // drop strap from the belt
    if (side > 0) {   // holster with the pistol grip showing
      L.push(hp(P.box(0.036, 0.17, 0.07), 0x2a1d14, 'leather', 0.098, -0.16, 0.01, 0, 0, 0.06, 1, 1, 1, 1));
      L.push(hp(P.box(0.04, 0.045, 0.074), 0x22170f, 'leather', 0.099, -0.075, 0.01));
      L.push(hp(P.box(0.03, 0.07, 0.045), 0x151515, 'rubber', 0.1, -0.02, 0.025, 0.25, 0, 0));
      L.push(hp(P.sph(0.007, 6, 4), MET, 'metal', 0.124, -0.07, 0.03));
    } else {          // magazine pouches + knife
      L.push(hp(P.box(0.045, 0.12, 0.09), 0x2a1d14, 'leather', -0.098, -0.13, 0.008, 0, 0, -0.05, 1, 1, 1, 1));
      for (const z of [-0.022, 0.024]) L.push(hp(P.box(0.024, 0.05, 0.032), 0x1a1a1a, 'rubber', -0.098, -0.055, z + 0.008));
      L.push(hp(P.box(0.014, 0.08, 0.018), 0x3a3a3a, 'rubber', -0.12, -0.04, 0.05, 0.1, 0, 0)); L.push(hp(P.box(0.016, 0.012, 0.02), 0xa01818, 'cloth', -0.12, -0.075, 0.05));
      L.push(hp(P.sph(0.007, 6, 4), MET, 'metal', -0.122, -0.1, 0.03));
    }
    return L;
  };
  const SH = [hp(P.cap(0.068, 0.24, 14), denim, 'denim', 0, -0.16, 0, 0, 0, 0, 1, 1, 1, 0.7)];
  SH.push(hp(P.cyl(0.078, 0.074, 0.25, 16), BOOT, 'leather', 0, -0.32, 0.004, 0, 0, 0, 1, 1, 1, 1.1));                  // boot shaft
  SH.push(hp(ring(0.081, 0.02, 16), shade(BOOT, 1.4), 'leather', 0, -0.2, 0.004));                                        // padded collar
  SH.push(hp(P.box(0.11, 0.09, 0.2), BOOT, 'leather', 0, -0.418, 0.06, 0, 0, 0, 1, 1, 1, 1.2));                          // foot
  SH.push(hp(P.sph(0.056, 14, 8), BOOT, 'leather', 0, -0.428, 0.135, 0, 0, 0, 0.98, 0.62, 1.0, 1.2));                      // rounded toe cap
  SH.push(hp(P.box(0.125, 0.04, 0.29), 0x0c0c0c, 'rubber', 0, -0.47, 0.058));                                              // lugged sole
  SH.push(hp(P.box(0.127, 0.008, 0.292), 0x3a3530, 'rubber', 0, -0.452, 0.058));                                           // welt
  for (let k = 0; k < 6; k++) SH.push(hp(P.box(0.05, 0.006, 0.008), 0x2e2a26, 'cloth', 0, -0.24 - k * 0.032, 0.079 + (k > 3 ? 0.01 * (k - 3) : 0), 0, 0, (k % 2 ? 1 : -1) * 0.35));   // laces
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) SH.push(hp(P.sph(0.0045, 4, 4), BRASS, 'metal', s * 0.026, -0.235 - k * 0.04, 0.076));   // eyelets
  HERO_GEOS = { torso: heroMerge(T.concat(N)), hips: heroMerge(H), head: heroMerge(Hd), upper: heroMerge(UA), fore: heroMerge(fore(false)), foreL: heroMerge(fore(true)),
    thigh: null, thighL: heroMerge(thigh(-1)), thighR: heroMerge(thigh(1)), shin: heroMerge(SH), sw: 1, hw: 1, mat: heroMat };
  return HERO_GEOS;
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get buildHeroGeos() { return buildHeroGeos; } });

export { HERO_RM, heroMat };

// entities/human.js — the Human rig: skeleton, poses and animation
// Code moved verbatim from the single-file EonCity.html (former section 03_actors)
import * as THREE from 'three';
import { hooks } from '../core/hooks.js';
import { clamp, pick, rand, smooth } from '../core/utils.js';
import { HQ, scene } from '../core/renderer.js';
import { mergeGeos } from '../world/batches.js';
import { removeObj } from '../core/particles.js';

// ---------------------------------------------------------------- humans
// Rounded, jointed characters (hips/knees/shoulders/elbows) with faces, hair styles and outfits.
// Every body part is one vertex-coloured merged mesh sharing a single material, cached per look.
const SKINS = [0xf1c9a5, 0xd8a47f, 0xb07a55, 0x8a5a3c, 0x5c3a26, 0xe6b89a];
const SHIRTS = [0xd94040, 0x3b6fd1, 0xe0e0e0, 0x2f2f2f, 0x4fa36a, 0xe6b13a, 0x8a4fc4, 0xe07a3a, 0x3ab3c4, 0xc44f84, 0x777777, 0x99582f, 0xf2f2f2, 0x1f3f75];
const PANTS = [0x22304a, 0x2b2b2b, 0x5a4a3a, 0x3d3d48, 0x7a6a52, 0x1f2a22, 0x3a4f78];
const HAIRS = [0x1a1410, 0x3a2516, 0x6a4a2a, 0xc9a35a, 0x888888, 0x111111, 0x8a3b1e];
const JACKETS = [0x2a2d33, 0x5a3a22, 0x3b4a5c, 0x6b6b5a, 0x8a1f2a, 0x1f3a2a, 0xc9b28a];
const SHOES = [0x151515, 0xf2f2f2, 0x5a3a22, 0x2a2d33, 0xe0e0e0];
const humanMat = new THREE.MeshLambertMaterial({ vertexColors: true });
const _hc = new THREE.Color();
function hpart(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const g = (geo.index ? geo.toNonIndexed() : geo.clone()); if (g.attributes.uv) g.deleteAttribute('uv');
  g.scale(sx, sy, sz); if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz))); g.translate(x, y, z);
  _hc.set(color); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let k = 0; k < n; k++) { a[k * 3] = _hc.r; a[k * 3 + 1] = _hc.g; a[k * 3 + 2] = _hc.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
const HPRIM = {
  cap: (r, l, rs = 10) => new THREE.CapsuleGeometry(r, l, 4, rs),
  sph: (r, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h),
  dome: (r, t = 0.55) => new THREE.SphereGeometry(r, 16, 8, 0, Math.PI * 2, 0, Math.PI * t),
  cyl: (rt, rb, h, rs = 12) => new THREE.CylinderGeometry(rt, rb, h, rs),
  box: (w, h, d) => new THREE.BoxGeometry(w, h, d),
};
const shade = (c, k) => { _hc.set(c); return new THREE.Color(_hc.r * k, _hc.g * k, _hc.b * k).getHex(); };
const HGEO_CACHE = new Map();
function buildHumanGeos(o) {
  const key = JSON.stringify(o); let G = HGEO_CACHE.get(key); if (G) return G;
  const P = HPRIM, f = o.female, skin = o.skin, shirt = o.shirt, pants = o.pants, hair = o.hair !== undefined ? o.hair : 0x1a1410;
  const jacket = o.jacket, top = jacket !== undefined ? jacket : shirt;
  const shortSleeve = o.sleeves !== undefined && o.sleeves === skin, sleeve = shortSleeve ? top : (o.sleeves !== undefined ? o.sleeves : top);
  const shoes = o.shoes !== undefined ? o.shoes : 0x151515, sw = f ? 0.88 : 1, hw = f ? 1.08 : 1;
  // torso (waist to shoulders), with chest, collar, belt
  const T = [];
  T.push(hpart(P.cyl(0.19 * sw, 0.15 * hw, 0.44, 14), top, 0, 1.25, 0, 0, 0, 0, 1, 1, 0.62));
  T.push(hpart(P.cap(0.068, 0.27 * sw, 10), top, 0, 1.44, 0, 0, 0, Math.PI / 2, 1, 0.85, 1.0));
  T.push(hpart(P.sph(0.12, 12, 8), top, 0, 1.36, 0.01, 0, 0, 0, 1.45 * sw, 0.75, 0.95));
  if (f) for (const s of [-1, 1]) T.push(hpart(P.sph(0.062, 10, 8), top, s * 0.065, 1.33, 0.085, 0, 0, 0, 1, 0.9, 0.85));
  if (jacket !== undefined) {
    T.push(hpart(P.box(0.13 * sw, 0.42, 0.02), shirt, 0, 1.25, 0.112));                                     // shirt showing through
    for (const s of [-1, 1]) T.push(hpart(P.box(0.045, 0.24, 0.025), shade(jacket, 0.8), s * 0.075, 1.36, 0.115, 0, 0, s * 0.35)); // lapels
  } else T.push(hpart(P.cyl(0.07, 0.075, 0.035, 12), shade(top, 0.85), 0, 1.47, 0.01));                // collar
  if (o.badge) T.push(hpart(P.box(0.05, 0.06, 0.015), 0xe0c04a, 0.08, 1.37, 0.1));
  T.push(hpart(P.cyl(0.152 * hw, 0.152 * hw, 0.045, 14), o.belt !== undefined ? o.belt : 0x1a1a1a, 0, 1.04, 0, 0, 0, 0, 1, 1, 0.66));
  if (o.belt !== undefined && o.badge) T.push(hpart(P.box(0.06, 0.1, 0.05), 0x111111, 0.15, 0.99, 0.02));          // holster
  // pelvis
  const H = [hpart(P.sph(0.165, 14, 8), pants, 0, 0.97, 0, 0, 0, 0, 1.0 * hw, 0.55, 0.62)];
  if (o.skirt) H.push(hpart(P.cyl(0.165 * hw, 0.23 * hw, 0.34, 14), pants, 0, 0.84, 0, 0, 0, 0, 1, 1, 0.75));
  // neck + head with face
  const N = [hpart(P.cyl(0.056, 0.064, 0.11, 10), skin, 0, 1.53, 0)];
  const Hd = [];
  Hd.push(hpart(P.sph(0.108, 18, 14), skin, 0, 0.12, 0, 0, 0, 0, 0.93, 1.12, 1.0));
  Hd.push(hpart(P.sph(0.08, 12, 8), skin, 0, 0.065, 0.025, 0, 0, 0, f ? 0.95 : 1.08, 0.8, 1.0));                     // jaw
  for (const s of [-1, 1]) {
    Hd.push(hpart(P.sph(0.024, 8, 6), skin, s * 0.1, 0.115, -0.005, 0, 0, 0, 0.55, 1, 0.9));                     // ears
    Hd.push(hpart(P.sph(0.016, 10, 8), 0xf2efe8, s * 0.037, 0.134, 0.091, 0, 0, 0, 1.15, 0.62, 0.5));             // eye whites
    Hd.push(hpart(P.sph(0.0085, 8, 6), 0x2a1a10, s * 0.037, 0.134, 0.0985, 0, 0, 0, 1, 1, 0.4));                  // irises
    Hd.push(hpart(P.box(0.036, 0.006, 0.01), shade(skin, 0.7), s * 0.037, 0.1445, 0.098));                        // upper lids
    Hd.push(hpart(P.box(0.042, 0.01, 0.012), shade(hair, 0.9), s * 0.04, 0.163, 0.098, 0, 0, s * -0.12));       // brows
    if (f) Hd.push(hpart(P.box(0.03, 0.006, 0.01), 0x111111, s * 0.041, 0.149, 0.1, 0, 0, s * -0.2));          // lashes
  }
  Hd.push(hpart(P.sph(0.02, 10, 8), shade(skin, 0.94), 0, 0.112, 0.1, -0.2, 0, 0, 0.75, 1.45, 0.9)); Hd.push(hpart(P.sph(0.014, 8, 6), shade(skin, 0.92), 0, 0.097, 0.112)); // nose
  Hd.push(hpart(P.box(0.048, 0.011, 0.012), f ? 0xa8434a : shade(skin, 0.68), 0, 0.068, 0.1));                       // mouth
  if (o.beard) Hd.push(hpart(P.sph(0.082, 12, 8), hair, 0, 0.055, 0.03, 0, 0, 0, 1.12, 0.78, 1.02));
  else if (o.stubble) Hd.push(hpart(P.sph(0.081, 12, 8), shade(skin, 0.72), 0, 0.058, 0.028, 0, 0, 0, 1.1, 0.74, 1.0));
  // hair / hats
  const style = o.hairStyle || 'short', hat = o.hat !== undefined, beanie = o.beanie !== undefined, cap = !!o.cap;
  const hairCap = (t = 0.5, sc = 1.07) => hpart(P.dome(0.108, t), hair, 0, 0.122, -0.004, -0.45, 0, 0, 0.95 * sc, 1.14 * sc, 1.04 * sc);
  if (!hat && !beanie && !cap) {
    if (style === 'short') { Hd.push(hairCap(0.5)); Hd.push(hpart(P.sph(0.1, 12, 8), hair, 0, 0.12, -0.035, 0, 0, 0, 0.95, 1.02, 0.85)); }
    else if (style === 'buzz') Hd.push(hairCap(0.47, 1.04));
    else if (style === 'quiff') { Hd.push(hairCap(0.5)); Hd.push(hpart(P.sph(0.1, 12, 8), hair, 0, 0.12, -0.035, 0, 0, 0, 0.95, 1.02, 0.85)); Hd.push(hpart(P.sph(0.07, 12, 8), hair, 0, 0.2, 0.04, -0.3, 0, 0, 1.3, 0.55, 1.2)); }
    else if (style === 'slick') { Hd.push(hairCap(0.5, 1.02)); Hd.push(hpart(P.sph(0.1, 12, 8), hair, 0, 0.13, -0.04, 0, 0, 0, 0.96, 1.05, 0.88)); }
    else if (style === 'long') { Hd.push(hairCap(0.5, 1.1)); Hd.push(hpart(P.cap(0.1, 0.16, 12), hair, 0, 0.03, -0.055, 0.15, 0, 0, 1.05, 1, 0.6)); for (const s of [-1, 1]) Hd.push(hpart(P.cap(0.035, 0.16, 8), hair, s * 0.098, 0.04, -0.01, 0.1, 0, s * -0.06)); }
    else if (style === 'pony') { Hd.push(hairCap(0.5, 1.04)); Hd.push(hpart(P.sph(0.045, 8, 6), hair, 0, 0.14, -0.12)); Hd.push(hpart(P.cap(0.035, 0.16, 8), hair, 0, 0.03, -0.15, 0.25)); }
    else if (style === 'bun') { Hd.push(hairCap(0.5, 1.04)); Hd.push(hpart(P.sph(0.06, 10, 8), hair, 0, 0.24, -0.06)); }
    else if (style === 'afro') Hd.push(hpart(P.sph(0.155, 14, 10), hair, 0, 0.16, -0.015, 0, 0, 0, 1, 0.95, 1));
    else if (style === 'mohawk') Hd.push(hpart(P.box(0.035, 0.07, 0.22), hair, 0, 0.23, -0.01));
  }
  if (cap) { const c = o.capColor !== undefined ? o.capColor : 0x222222; Hd.push(hpart(P.dome(0.112, 0.5), c, 0, 0.15, 0, -0.1)); Hd.push(hpart(P.box(0.16, 0.012, 0.11), shade(c, 0.85), 0, 0.165, 0.12, 0.12)); if (o.badge) Hd.push(hpart(P.box(0.04, 0.035, 0.01), 0xe0c04a, 0, 0.2, 0.105)); }
  if (beanie) { Hd.push(hpart(P.dome(0.118, 0.58), o.beanie, 0, 0.13, -0.004, -0.15, 0, 0, 1, 1.18, 1.05)); Hd.push(hpart(P.cyl(0.113, 0.113, 0.04, 14), shade(o.beanie, 0.8), 0, 0.15, 0, -0.15, 0, 0, 1, 1, 1.02)); }
  if (hat) { Hd.push(hpart(P.cyl(0.2, 0.2, 0.012, 18), o.hat, 0, 0.19, 0)); Hd.push(hpart(P.cyl(0.098, 0.112, 0.11, 14), o.hat, 0, 0.25, 0)); Hd.push(hpart(P.cyl(0.113, 0.113, 0.025, 14), 0x111111, 0, 0.21, 0)); }
  if (o.shades) { for (const s of [-1, 1]) Hd.push(hpart(P.box(0.06, 0.035, 0.012), 0x0a0a0a, s * 0.04, 0.138, 0.108)); Hd.push(hpart(P.box(0.13, 0.008, 0.01), 0x0a0a0a, 0, 0.152, 0.108)); }
  // arms (upper / forearm+hand), legs (thigh / shin+shoe)
  const UA = [hpart(P.cap(0.058, 0.2), shortSleeve ? skin : sleeve, 0, -0.14, 0)];
  if (shortSleeve) UA.push(hpart(P.cyl(0.068, 0.064, 0.14, 12), top, 0, -0.06, 0));
  UA.push(hpart(P.sph(0.064, 12, 8), top, 0, -0.01, 0, 0, 0, 0, 1, 0.9, 1));
  const FA = [hpart(P.cap(0.05, 0.17), shortSleeve ? skin : sleeve, 0, -0.12, 0), hpart(P.sph(0.048, 10, 8), skin, 0, -0.29, 0.005, 0, 0, 0, 0.75, 1.1, 0.55)];
  if (!shortSleeve) FA.push(hpart(P.cyl(0.054, 0.054, 0.03, 10), shade(sleeve, 0.85), 0, -0.235, 0));
  const FAL = FA.slice(); if (o.watch) FAL.push(hpart(P.cyl(0.054, 0.054, 0.025, 10), o.watch, 0, -0.215, 0));
  const shorts = !!o.shorts, bare = shorts || o.skirt;
  const TH = [hpart(P.cap(0.082, 0.28), bare ? skin : pants, 0, -0.22, 0)];
  if (shorts) TH.push(hpart(P.cyl(0.092, 0.088, 0.24, 12), pants, 0, -0.11, 0));
  const SH = [hpart(P.cap(0.065, 0.3), o.skirt || o.shorts ? skin : pants, 0, -0.2, 0), hpart(P.box(0.105, 0.08, 0.24), shoes, 0, -0.43, 0.045), hpart(P.box(0.11, 0.025, 0.25), shoes === 0xf2f2f2 ? 0xdddddd : 0xf0f0f0, 0, -0.462, 0.045)];
  G = { torso: mergeGeos(T.concat(N)), hips: mergeGeos(H), head: mergeGeos(Hd), upper: mergeGeos(UA), fore: mergeGeos(FA), foreL: mergeGeos(FAL), thigh: mergeGeos(TH), shin: mergeGeos(SH), sw, hw };
  if (HGEO_CACHE.size > 160) HGEO_CACHE.clear();
  HGEO_CACHE.set(key, G); return G;
}
const gunGeo = mergeGeos([hpart(HPRIM.box(0.042, 0.22, 0.055), 0x1c1c1c, 0, -0.1, 0.035), hpart(HPRIM.box(0.036, 0.055, 0.11), 0x2a2a2a, 0, 0.0, -0.035, 0.2), hpart(HPRIM.box(0.03, 0.03, 0.02), 0x3a3a3a, 0, -0.04, -0.005)]);
const HG = { gun: gunGeo };
// a random everyday look for civilians
function randomCivLook() {
  return hooks.randomCivLook2();
}
function randomCivLookV1() {
  const f = Math.random() < 0.46, skin = pick(SKINS), r = Math.random();
  const o = { female: f, skin, shirt: pick(SHIRTS), pants: pick(PANTS), hair: Math.random() < 0.1 ? 0x888888 : pick(HAIRS), shoes: pick(SHOES) };
  o.hairStyle = f ? pick(['long', 'long', 'pony', 'bun', 'short', 'afro']) : pick(['short', 'short', 'buzz', 'quiff', 'slick', 'afro', 'bald', 'mohawk']);
  if (r < 0.3) o.jacket = pick(JACKETS); else if (Math.random() < 0.35) o.sleeves = skin;
  if (f && Math.random() < 0.3) o.skirt = true; else if (Math.random() < 0.1) o.shorts = true;
  if (!f && Math.random() < 0.2) o.beard = true; else if (!f && Math.random() < 0.25) o.stubble = true;
  if (Math.random() < 0.08) o.shades = true;
  if (Math.random() < 0.1) { o.cap = true; o.capColor = pick(SHIRTS); } else if (Math.random() < 0.05) o.beanie = pick(SHIRTS);
  if (Math.random() < 0.25) o.watch = 0xc9c9c9;
  o.build = rand(0.94, 1.06) * (f ? 0.95 : 1);
  return o;
}
class Human {
  constructor(o = {}) {
    if (o.skin === undefined) o = Object.assign(randomCivLook(), o);
    if (o.glb && !(hooks.glbPeopleReady && hooks.glbPeopleReady(o))) o.glb = false;   // base model not loaded (yet): built-in civilian
    const G = o.hero ? hooks.buildHeroGeos(o) : o.glb ? hooks.glbEmptyGeos(o) : o.v1 ? buildHumanGeos(o) : hooks.buildPeopleGeos(o), cast = HQ() || !!o.hero, HM = G.mat || humanMat;
    const g = this.g = new THREE.Group(); const body = this.body = new THREE.Group(); g.add(body);
    if (o.build) body.scale.setScalar(o.build);
    const mk = (geo, parent, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, HM); m.position.set(x, y, z); m.castShadow = cast; parent.add(m); return m; };
    this.hips = new THREE.Group(); this.hips.position.y = 0.95; body.add(this.hips); mk(G.hips, this.hips, 0, -0.95, 0).castShadow = false;
    this.chest = new THREE.Group(); this.chest.position.y = 0.05; this.hips.add(this.chest);
    this.torso = mk(G.torso, this.chest, 0, -1.0, 0);
    this.headG = new THREE.Group(); this.headG.position.set(0, 0.565, 0); this.chest.add(this.headG);
    this.head = mk(G.head, this.headG);
    this.head.scale.setScalar(1.07); this.head.position.y = -0.008;
    const sx = 0.215 * G.sw;
    this.armL = new THREE.Group(); this.armL.position.set(-sx, 0.44, 0); this.chest.add(this.armL); mk(G.upper, this.armL);
    this.armR = new THREE.Group(); this.armR.position.set(sx, 0.44, 0); this.chest.add(this.armR); mk(G.upper, this.armR);
    this.foreL = new THREE.Group(); this.foreL.position.y = -0.29; this.armL.add(this.foreL); mk(G.foreL, this.foreL).castShadow = false;
    this.foreR = new THREE.Group(); this.foreR.position.y = -0.29; this.armR.add(this.foreR); mk(G.fore, this.foreR).castShadow = false;
    const lx = 0.095 * G.hw;
    this.legL = new THREE.Group(); this.legL.position.set(-lx, 0.95, 0); body.add(this.legL); mk(G.thighL || G.thigh, this.legL);
    this.legR = new THREE.Group(); this.legR.position.set(lx, 0.95, 0); body.add(this.legR); mk(G.thighR || G.thigh, this.legR);
    this.kneeL = new THREE.Group(); this.kneeL.position.y = -0.45; this.legL.add(this.kneeL); mk(G.shin, this.kneeL);
    this.kneeR = new THREE.Group(); this.kneeR.position.y = -0.45; this.legR.add(this.kneeR); mk(G.shin, this.kneeR);
    // gun in the right hand (forearm space); with a straight arm the muzzle sits ~0.62 down the arm as before
    this.gun = new THREE.Mesh(HG.gun, humanMat); this.gun.position.set(0, -0.29, 0); this.foreR.add(this.gun); this.gun.visible = !!o.armed;
    this.phase = Math.random() * 6; this.fall = 0; this.look = o;
    if (!o.hero) hooks.attachPeopleProps(this, o);
    scene.add(g);
  }
  // relaxed joints: slight bends so nobody stands like a mannequin
  relax(t = 0) {
    this.kneeL.rotation.set(0.04, 0, 0); this.kneeR.rotation.set(0.04, 0, 0);
    this.foreL.rotation.set(-0.18, 0, 0); this.foreR.rotation.set(-0.18, 0, 0);
    this.chest.rotation.set(0, 0, 0); this.hips.rotation.set(0, 0, 0); this.chest.position.y = 0.05; this.body.position.x = 0;
    this.legL.rotation.y = 0; this.legR.rotation.y = 0; this.legL.rotation.z = 0; this.legR.rotation.z = 0;
    const br = Math.sin(t * 1.7) * 0.012; this.chest.scale.set(1 + br * 0.5, 1 + br * 0.3, 1 + br);
  }
  animate(speed, dt, aim = false, airborne = false) {
    const WT = hooks.walkTable;
    if (WT && !airborne) return this.animateMocap(WT, speed, dt, aim);
    this.phase += dt * (2.2 + speed * 1.55);
    const amp = clamp(speed / 6, 0, 1), run = clamp((speed - 3.5) / 3, 0, 1), c = Math.cos(this.phase), s = Math.sin(this.phase) * amp;
    this.relax(this.phase);
    // legs: thigh swing, knee bends while the leg swings through
    const sw = 0.75 + run * 0.25;
    this.legL.rotation.set(airborne ? -0.6 : s * sw, 0, 0); this.legR.rotation.set(airborne ? 0.35 : -s * sw, 0, 0);
    this.kneeL.rotation.x = airborne ? 1.1 : 0.06 + amp * (0.2 + (0.9 + run * 0.7) * Math.max(0, -c));
    this.kneeR.rotation.x = airborne ? 0.4 : 0.06 + amp * (0.2 + (0.9 + run * 0.7) * Math.max(0, c));
    // arms swing opposite, elbows bend more when running
    this.armL.rotation.set(-s * (0.7 + run * 0.3), 0, 0.06); this.armR.rotation.set(s * (0.7 + run * 0.3), 0, -0.06);
    this.foreL.rotation.x = -(0.2 + amp * 0.35 + run * 1.0); this.foreR.rotation.x = -(0.2 + amp * 0.35 + run * 1.0);
    if (aim) {
      this.armR.rotation.set(-Math.PI / 2 + 0.05, 0, 0); this.foreR.rotation.set(0, 0, 0);
      this.armL.rotation.set(-1.25, 0.6, 0); this.foreL.rotation.set(-0.45, 0, 0);
      this.chest.rotation.y = 0.12;
    }
    // hips bob and sway, torso counter-rotates
    this.body.position.y = Math.abs(c) * 0.05 * amp - run * 0.03;
    this.body.rotation.x = clamp(speed / 9, 0, 1) * 0.12;
    this.hips.rotation.y = s * 0.12; if (!aim) this.chest.rotation.y = -s * 0.2;
    this.hips.rotation.z = (this.look.female ? 0.05 : 0.025) * Math.sin(this.phase) * amp;
    this.headG.rotation.set(-this.body.rotation.x * 0.6, -this.chest.rotation.y * 0.6, 0);
  }
  // walking and running from motion capture (the base models' clips, sampled into angles for this rig by glb-people):
  // the phase runs at the clip's own cadence for the speed, so 2π = one full cycle (two steps)
  animateMocap(WT, speed, dt, aim) {
    const run = smooth(2.4, 3.7, speed), Wk = WT.walk, Rn = WT.run || WT.walk, leg = (this.look.build || 1);
    const cps = speed < 0.25 ? 0.35 : (1 - run) * clamp(speed / (1.62 * leg), 0.5, 1.9) / Wk.dur + run * clamp(speed / (5.35 * leg), 0.6, 1.6) / Rn.dur;
    this.phase += dt * Math.PI * 2 * cps;
    this.relax(this.phase);
    const amp = smooth(0.05, 0.9, speed), M = Wk.thighL.length, u = ((this.phase / (Math.PI * 2)) % 1 + 1) % 1, f = u * M, f0 = Math.floor(f) % M, f1 = (f0 + 1) % M, t = f - Math.floor(f);
    const g = k => { const a = Wk[k][f0] + (Wk[k][f1] - Wk[k][f0]) * t, b = Rn[k][f0] + (Rn[k][f1] - Rn[k][f0]) * t; return (a + (b - a) * run) * amp; };
    this.legL.rotation.set(g('thighL'), 0, 0.02); this.legR.rotation.set(g('thighR'), 0, -0.02);
    this.kneeL.rotation.x = 0.04 + g('kneeL'); this.kneeR.rotation.x = 0.04 + g('kneeR');
    this.armL.rotation.set(g('armL'), 0, 0.07); this.armR.rotation.set(g('armR'), 0, -0.07);
    this.foreL.rotation.x = Math.min(-0.12, g('foreL')); this.foreR.rotation.x = Math.min(-0.12, g('foreR'));
    if (aim) {
      this.armR.rotation.set(-Math.PI / 2 + 0.05, 0, 0); this.foreR.rotation.set(0, 0, 0);
      this.armL.rotation.set(-1.25, 0.6, 0); this.foreL.rotation.set(-0.45, 0, 0);
    }
    this.body.position.y = g('bob') * 0.9; this.body.rotation.x = clamp(speed / 9, 0, 1) * 0.12;
    this.hips.rotation.y = g('yaw'); this.chest.rotation.y = aim ? 0.12 : g('chest') - g('yaw');
    this.hips.rotation.z = g('roll') * (this.look.female ? 1.6 : 1);
    this.headG.rotation.set(-this.body.rotation.x * 0.6, -this.chest.rotation.y * 0.6, 0);
  }
  // cutscene poses: talk / idle / cross / point / shrug / wave / surrender / hips
  pose(anim, t, talking) {
    const L = this.legL, R = this.legR, aL = this.armL, aR = this.armR, fL = this.foreL, fR = this.foreR, hd = this.headG;
    this.relax(t);
    L.rotation.set(0, 0, 0.02); R.rotation.set(0, 0, -0.02); aL.rotation.set(0.02, 0, 0.07); aR.rotation.set(0.02, 0, -0.07);
    this.body.position.y = Math.sin(t * 1.6) * 0.006; this.body.rotation.x = 0; this.body.rotation.z = 0;
    this.hips.rotation.z = Math.sin(t * 0.6) * 0.02;
    hd.rotation.set(Math.sin(t * 0.9) * 0.03, Math.sin(t * 0.5) * 0.08, 0);
    if (anim === 'cross') { aR.rotation.set(-0.3, -1.05, -0.05); fR.rotation.set(-1.55, 0, 0); aL.rotation.set(-0.3, 1.05, 0.05); fL.rotation.set(-1.45, 0, 0); }
    else if (anim === 'point') { aR.rotation.set(-1.5, 0, -0.1); fR.rotation.set(-0.05, 0, 0); }
    else if (anim === 'shrug') { const k = 0.45 + Math.sin(t * 3) * 0.08; aL.rotation.set(-0.25, 0, k); aR.rotation.set(-0.25, 0, -k); fL.rotation.set(-1.4, -0.5, 0); fR.rotation.set(-1.4, 0.5, 0); this.chest.position.y = 0.05 + Math.max(0, Math.sin(t * 3)) * 0.02; }
    else if (anim === 'wave') { aR.rotation.set(0, 0, -2.2); fR.rotation.set(0, 0, Math.sin(t * 9) * 0.35 - 0.2); }
    else if (anim === 'surrender') { aR.rotation.set(-0.15, 0, -1.65); fR.rotation.set(0, 0, -1.4); aL.rotation.set(-0.15, 0, 1.65); fL.rotation.set(0, 0, 1.4); }
    else if (anim === 'hips') { aR.rotation.set(0.25, 0.4, -0.7); fR.rotation.set(-1.5, 0, 0); aL.rotation.set(0.25, -0.4, 0.7); fL.rotation.set(-1.5, 0, 0); }
    if (talking) {
      if (this.fx) { this.fx.talk = 1; this.fx.talkT = Math.max(this.fx.talkT || 0, 0.15); }   // moving mouth (skinned people)
      if (anim === 'idle' || anim === 'talk') { aR.rotation.x = -0.35 + Math.sin(t * 5.5) * 0.25; fR.rotation.x = -0.9 + Math.sin(t * 4.1) * 0.35; aL.rotation.x = -0.1 + Math.sin(t * 4.3 + 1) * 0.12; fL.rotation.x = -0.6 + Math.sin(t * 3.7 + 2) * 0.25; }
      hd.rotation.x = Math.sin(t * 8) * 0.05; hd.rotation.y = Math.sin(t * 1.9) * 0.16;
    }
  }
  dance(t, style = 0) {
    this.relax(t);
    const L = this.legL, R = this.legR, aL = this.armL, aR = this.armR, b = Math.sin(t * 6.2);
    L.rotation.set(Math.max(0, b) * -0.4, 0, 0); R.rotation.set(Math.max(0, -b) * -0.4, 0, 0);
    this.kneeL.rotation.x = 0.15 + Math.max(0, b) * 0.6; this.kneeR.rotation.x = 0.15 + Math.max(0, -b) * 0.6;
    this.body.position.y = -0.03 + Math.abs(b) * 0.05; this.body.rotation.x = 0; this.body.rotation.z = Math.sin(t * 3.1) * 0.1;
    this.hips.rotation.y = Math.sin(t * 3.1) * 0.25; this.chest.rotation.y = -Math.sin(t * 3.1) * 0.3;
    if (style === 0) { aL.rotation.set(-2.5 + Math.sin(t * 3.1) * 0.4, 0, 0.35); aR.rotation.set(-2.5 + Math.cos(t * 3.1) * 0.4, 0, -0.35); this.foreL.rotation.x = -0.5; this.foreR.rotation.x = -0.5; }
    else if (style === 1) { aL.rotation.set(-0.9 + Math.sin(t * 6.2) * 0.5, 0, 0.45); aR.rotation.set(-0.9 - Math.sin(t * 6.2) * 0.5, 0, -0.45); this.foreL.rotation.x = -1.3; this.foreR.rotation.x = -1.3; }
    else { aR.rotation.set(-2.85, 0, -0.15); aL.rotation.set(-0.4, 0, 0.6 + Math.sin(t * 3.1) * 0.25); this.foreL.rotation.x = -1.2; this.foreR.rotation.x = -0.2; }
    this.headG.rotation.set(Math.sin(t * 6.2) * 0.08, Math.sin(t * 1.5) * 0.3, 0);
  }
  sit(t) {
    this.relax(t);
    this.legL.rotation.set(-1.5, 0, 0.06); this.legR.rotation.set(-1.5, 0, -0.06); this.kneeL.rotation.x = 1.5; this.kneeR.rotation.x = 1.5;
    this.body.position.y = -0.45; this.body.rotation.set(0, 0, 0);
    this.armL.rotation.set(-0.45, 0, 0.12); this.armR.rotation.set(-0.45 + Math.sin(t * 0.7) * 0.08, 0, -0.12); this.foreL.rotation.x = -0.7; this.foreR.rotation.x = -0.7;
    this.headG.rotation.set(0, Math.sin(t * 0.4) * 0.4, 0);
  }
  die(dt) {
    this.fall = Math.min(1, this.fall + dt * 3.2); const k = smooth(0, 1, this.fall);
    this.body.rotation.x = -Math.PI / 2 * k; this.body.position.y = 0.14 * this.fall;
    this.armR.rotation.set(-2.6 * this.fall, 0, -0.3 * k); this.armL.rotation.set(-2.4 * this.fall, 0, 0.4 * k);
    this.foreL.rotation.x = -0.4 * k; this.foreR.rotation.x = -0.7 * k;
    this.legL.rotation.x = 0.1 * k; this.legR.rotation.x = -0.15 * k; this.kneeL.rotation.x = 0.3 * k; this.kneeR.rotation.x = 0.1 * k;
    this.headG.rotation.set(0.3 * k, 0.4 * k, 0);
  }
  dispose() { removeObj(this.g); if (this.skin) this.skin.skeleton.dispose(); if (this.glb) { this.glb.mesh.skeleton.dispose(); this.glb.mesh.material.dispose(); if (this.glb.own) for (const g of this.glb.own) g.dispose(); } }
}

export { HAIRS, HG, HPRIM, Human, PANTS, SHIRTS, SKINS, _hc, hpart, humanMat, randomCivLook, shade };

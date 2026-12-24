// A person: skinned body, painted face, wardrobe colours and a fully procedural animator.
// Legs use two-bone IK with planted feet, so walking speed always matches the stride.
import * as THREE from 'three';
import { people } from './models.js';
import { personMaterial } from '../render/materials.js';
import { clamp, lerp, sat, smooth, damp, pick, TAU } from '../core/util.js';

// ---- faces -----------------------------------------------------------------------------------------
const faceCache = new Map();
/** Paints a face map. Alpha above half = real colour; below = multiplies the skin tone. */
function faceTexture(kind, iris, brow, lip) {
  const key = kind + iris + brow + lip; if (faceCache.has(key)) return faceCache.get(key);
  const S = 256, mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c.getContext('2d', { willReadFrequently: true }); }, m = mk(), a = mk(), X = (x) => (x / 0.21 + 0.5) * S, Y = (y) => S - ((y - 1.545) / 0.27) * S, mm = S / 210;
  m.fillStyle = 'rgb(128,128,128)'; m.fillRect(0, 0, S, S); const blob = (g, x, y, rx, ry, col, blur = 6) => { g.save(); g.filter = `blur(${blur}px)`; g.fillStyle = col; g.beginPath(); g.ellipse(X(x), Y(y), rx * mm, ry * mm, 0, 0, 7); g.fill(); g.restore(); };
  for (const s of [-1, 1]) { blob(m, s * 0.031, 1.643, 17, 11, 'rgba(92,80,82,.75)', 5); blob(m, s * 0.047, 1.612, 14, 11, 'rgba(158,122,116,.6)', 8); blob(m, s * 0.031, 1.627, 11, 3, 'rgba(100,88,90,.5)', 3); }
  blob(m, 0, 1.612, 8, 6, 'rgba(148,118,112,.5)', 5); blob(m, 0, 1.595, 5, 3, 'rgba(90,76,74,.6)', 3); if (kind === 'm') blob(m, 0, 1.565, 42, 24, 'rgba(108,108,112,.5)', 9);
  for (const s of [-1, 1]) { // eyes
    const ex = X(s * 0.031), ey = Y(1.6432); for (const g of [a]) { g.save(); g.beginPath(); g.ellipse(ex, ey, 14.5 * mm, 7.2 * mm, 0, 0, 7); g.clip(); g.fillStyle = '#d9d6d2'; g.fillRect(ex - 30, ey - 20, 60, 40); g.fillStyle = iris; g.beginPath(); g.arc(ex, ey, 6.6 * mm, 0, 7); g.fill(); g.fillStyle = '#0b0a0a'; g.beginPath(); g.arc(ex, ey, 3 * mm, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.95)'; g.beginPath(); g.arc(ex + 2.4, ey - 2.8, 1.5, 0, 7); g.fill(); g.fillStyle = 'rgba(20,12,12,.5)'; g.fillRect(ex - 30, ey - 9 * mm, 60, 4.4 * mm); g.restore(); g.strokeStyle = '#1a1211'; g.lineWidth = kind === 'f' ? 3 : 2; g.beginPath(); g.ellipse(ex, ey, 14.8 * mm, 7.6 * mm, 0, Math.PI * 1.04, Math.PI * 1.96); g.stroke(); if (kind === 'f') { g.beginPath(); g.moveTo(ex + s * 14 * mm, ey - 2); g.lineTo(ex + s * 19 * mm, ey - 7); g.stroke(); } }
    a.strokeStyle = brow; a.lineWidth = kind === 'f' ? 3.4 : 6; a.lineCap = 'round'; a.beginPath(); a.moveTo(X(s * 0.0155), Y(1.6655)); a.quadraticCurveTo(X(s * 0.033), Y(1.6745), X(s * 0.05), Y(1.6635)); a.stroke(); }
  m.save(); m.filter = 'blur(1.6px)'; m.fillStyle = lip; for (const [dy, h, w] of [[-0.0215, 4, 19], [-0.0308, 5.4, 17]]) { m.beginPath(); m.ellipse(X(0), Y(1.6 + dy), w * mm, h * mm, 0, 0, 7); m.fill(); } m.strokeStyle = 'rgba(48,24,24,.9)'; m.lineWidth = 2; m.beginPath(); m.moveTo(X(-0.0195), Y(1.5745)); m.quadraticCurveTo(X(0), Y(1.573), X(0.0195), Y(1.5745)); m.stroke(); m.restore();
  const dm = m.getImageData(0, 0, S, S).data, da = a.getImageData(0, 0, S, S).data, out = new Uint8Array(S * S * 4); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4, o = ((S - 1 - y) * S + x) * 4, abs = da[i + 3] > 110; for (let k = 0; k < 3; k++) { const v = (abs ? da[i + k] : dm[i + k]) / 255; out[o + k] = (abs ? Math.pow(v, 2.2) : v) * 255; } out[o + 3] = abs ? 255 : 0; }
  const t = new THREE.DataTexture(out, S, S); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; faceCache.set(key, t); return t;
}

// ---- wardrobe ----------------------------------------------------------------------------------------
const SKIN = ['#e0ac8c', '#d49a78', '#c58c68', '#a86f4c', '#8a5638', '#6b4129', '#4e2e1e', '#e8b89c'], HAIR = ['#17110d', '#2b1c12', '#4a2f1b', '#6d4a2a', '#94683a', '#8d8a86', '#5a2614', '#0d0c0c'];
const TOPS = ['#23364d', '#5b2430', '#2f4a3a', '#70685a', '#8b3a24', '#3b3d44', '#b98a3e', '#c9c4b6', '#4c5d73', '#1f2024', '#6e7f5c', '#87506a'], LEGS = ['#1e2838', '#2b2c30', '#3d4a5e', '#4b4234', '#1b1b1d', '#5b5a54'], SHOE = ['#17151a', '#3a2a1e', '#d8d6d0', '#5a3a26', '#22252b'], ACC = ['#7a2323', '#1f2023', '#2d4f63', '#b9b3a3', '#6b5a2c', '#40304a'];
/** [model, palette, kind] palette order: skin, hair, top, legs, shoes, shirt, accent, sole, metal, eyes */
const P = (...c) => c;
export const LOOKS = {
  hero: [{ model: 'hero', pal: P('#d09a78', '#1d130d', '#5a3a25', '#1f2734', '#2c2019', '#8f969a', '#3a2a1c', '#cfcabd', '#888', '#fff'), g: 'm', iris: '#4a6a6e' }],
  josie: [{ model: 'f_jacket', pal: P('#d6a180', '#7a2f16', '#2e5a57', '#232a38', '#4a3222', '#d8cfbb', '#2a1c12', '#222', '#999', '#fff'), g: 'f', iris: '#4f7a52' }],
  fitch: [{ model: 'm_coat', pal: P('#c9906c', '#8d8a86', '#2b3340', '#33302c', '#1c1a18', '#c9c2b0', '#3f4a3a', '#111', '#777', '#fff'), g: 'm', iris: '#5a6a80' }],
  vane: [{ model: 'm_suit', pal: P('#deb091', '#b9b6b0', '#22252d', '#22252d', '#0f0f11', '#e9e8e4', '#7a1420', '#0a0a0a', '#b9b9b9', '#fff'), g: 'm', iris: '#7a8a94' }],
  odile: [{ model: 'f_coat', pal: P('#8a5638', '#0d0c0c', '#a33a2c', '#1a1b1f', '#141316', '#e8e4da', '#111', '#0a0a0a', '#c9a24c', '#fff'), g: 'f', iris: '#3a2214' }],
  thug: [{ model: 'thug', pal: P('#cf9774', '#1a1410', '#1c1e22', '#2a2d33', '#121113', '#4a4d52', '#15171a', '#0a0a0a', '#777', '#fff'), g: 'm', iris: '#4a3a2a' }, { model: 'thug', pal: P('#6b4129', '#0d0c0c', '#33241c', '#1b1d22', '#1a1614', '#7c2a24', '#3b0f12', '#0a0a0a', '#777', '#fff'), g: 'm', iris: '#2a180e' }, { model: 'm_hoodie', pal: P('#c58c68', '#17110d', '#17191d', '#23262c', '#e0ded8', '#333', '#8a8f94', '#ddd', '#777', '#fff'), g: 'm', iris: '#4a3a2a' }],
  police: [{ model: 'police', pal: P('#d49a78', '#2b1c12', '#c9d41f', '#15181f', '#0f0f10', '#e6e9ec', '#14171d', '#0a0a0a', '#1a1d24', '#fff'), g: 'm', iris: '#4a6a7e' }, { model: 'police', pal: P('#6b4129', '#0d0c0c', '#c9d41f', '#15181f', '#0f0f10', '#e6e9ec', '#14171d', '#0a0a0a', '#1a1d24', '#fff'), g: 'm', iris: '#2a180e' }],
  armed: [{ model: 'police', pal: P('#d49a78', '#2b1c12', '#1b2026', '#15181f', '#0f0f10', '#20262e', '#0f1115', '#0a0a0a', '#101318', '#fff'), g: 'm', iris: '#4a6a7e' }],
  worker: [{ model: 'm_worker', pal: P('#c58c68', '#2b1c12', '#e2571b', '#2f3440', '#4a3222', '#5a6672', '#20313d', '#222', '#777', '#fff'), g: 'm', iris: '#4a5a4e' }],
};
const CIV = [['m_hoodie', 'm', 3], ['m_suit', 'm', 2], ['m_shirt', 'm', 3], ['m_jumper', 'm', 3], ['m_coat', 'm', 2], ['f_jacket', 'f', 3], ['f_jumper', 'f', 3], ['f_dress', 'f', 2], ['f_coat', 'f', 2], ['f_hoodie', 'f', 2], ['hero', 'm', 1]];
export function randomLook(area = '') {
  let list = CIV; if (area === 'The Exchange') list = CIV.filter((c) => /suit|coat|jumper|shirt|dress/.test(c[0])); if (/Docks|Port|Gasworks|Breaker/.test(area)) return Math.random() < 0.65 ? { ...LOOKS.worker[0], pal: [pick(SKIN), pick(HAIR), pick(['#e2571b', '#d4d61c']), pick(LEGS), '#4a3222', pick(TOPS), pick(ACC), '#222', '#777', '#fff'], hivis: 1 } : randomLook();
  const [model, g] = pick(list), suit = model === 'm_suit', top = suit ? pick(['#23262e', '#2b3547', '#4a4a4e', '#3a3029']) : pick(TOPS); return { model, g, iris: pick(['#4a3a2a', '#2a180e', '#4a6a7e', '#4f7a52', '#5a5a52']), pal: [pick(SKIN), pick(HAIR), top, suit ? top : pick(LEGS), suit ? '#17120f' : pick(SHOE), pick(['#e6e2d6', '#c9ced2', '#2a2c30', '#8a9aa6', '#c7a59a']), pick(ACC), pick(['#222', '#ddd']), pick(['#222', '#b89a4c', '#888']), '#fff'], scale: g === 'f' ? 0.93 + Math.random() * 0.06 : 0.97 + Math.random() * 0.07 };
}

const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'armL', 'foreL', 'handL', 'fingL', 'thighL', 'shinL', 'footL', 'armR', 'foreR', 'handR', 'fingR', 'thighR', 'shinR', 'footR'];
const L1 = 0.4252, L2 = 0.4162, HIPY = 0.96, HX = 0.09, THY = 0.925;
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _m = new THREE.Matrix4();

export class Person {
  constructor(look, far = false) {
    this.look = look; this.root = new THREE.Group(); this.inner = new THREE.Group(); this.root.add(this.inner); this.inner.scale.setScalar(look.scale || 1);
    const pal = look.pal.slice(); pal.face = faceTexture(look.g, look.iris || '#4a3a2a', look.pal[1] === '#8d8a86' || look.pal[1] === '#b9b6b0' ? '#6a6660' : '#1f150f', look.g === 'f' ? 'rgb(150,78,80)' : 'rgb(138,98,94)'); pal.hivis = look.hivis || (look.model === 'police' && look.pal[2] === '#c9d41f'); this.mat = personMaterial(pal);
    const src = people[look.model], bones = (this.b = {}), first = src.skeleton.bones[0].clone(true), list = []; first.traverse((o) => { if (o.isBone) { bones[o.name] = o; } }); for (const s of src.skeleton.bones) list.push(bones[s.name]); this.inner.add(first); this.skeleton = new THREE.Skeleton(list, src.skeleton.boneInverses);
    this.near = this.mk(look.model); this.farMesh = this.mk(look.model + '_far'); this.setLOD(far);
    this.pose = Object.fromEntries(BONES.map((b) => [b, [0, 0, 0]])); this.off = [0, 0, 0]; this.phase = Math.random(); this.t = Math.random() * 100; this.recoil = 0; this.punch = 0; this.flinch = 0; this.moveBlend = 0; this.lean = 0; this.crouch = 0; this.foot = [null, null];
    this.gunSlot = new THREE.Group(); bones.handR.add(this.gunSlot); this.gunSlot.position.set(-0.034, -0.046, 0.012); const z = new THREE.Vector3(-0.55, -0.8, 0.12).normalize(), y = new THREE.Vector3(0, 0, 1), x = new THREE.Vector3().crossVectors(y, z).normalize(); y.crossVectors(z, x); this.gunSlot.quaternion.setFromRotationMatrix(_m.makeBasis(x, y, z));
  }
  mk(name) { const m = new THREE.SkinnedMesh(people[name].geometry, this.mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.bind(this.skeleton, new THREE.Matrix4()); this.inner.add(m); return m; }
  setLOD(far) { if (this.far === far) return; this.far = far; this.near.visible = !far; this.farMesh.visible = far; }
  setVisible(v) { this.root.visible = v; }
  dispose() { this.mat.dispose(); this.root.removeFromParent(); this.skeleton.dispose(); }
  setGun(mesh) { this.gunSlot.clear(); if (mesh) this.gunSlot.add(mesh); }

  /**
   * st.move: idle | walk | drive | aim | hands | phone | sit | fall | swim | ragdoll | talk | cower
   * st.speed (m/s), st.dir (movement angle relative to facing), st.pitch, st.gun ('pistol'|'long'), st.steer
   */
  animate(dt, st) {
    this.t += dt; const T = this.t, P = this.pose, mv = st.move || 'idle', sp = st.speed || 0, k = 1 - Math.exp(-dt * (st.rate || 15)); this.recoil = damp(this.recoil, 0, 12, dt); this.flinch = damp(this.flinch, 0, 7, dt); this.mat.userData.u.uHit.value = this.flinch * 0.5;
    const tgt = {}, set = (b, x, y = 0, z = 0) => { tgt[b] = [x, y, z]; }, br = Math.sin(T * 1.7) * 0.02, H = 0.47; let oy = 0, ox = 0, oz = 0;
    set('hips', 0); set('spine', 0.02 + br * 0.3); set('chest', br); set('neck', 0.04); set('head', -0.04 + Math.sin(T * 0.6) * 0.03, Math.sin(T * 0.43) * 0.14);
    set('armL', 0.04 + br, 0, -H + 0.06); set('armR', 0.04 + br, 0, H - 0.06); set('foreL', -0.22); set('foreR', -0.22); set('handL', 0); set('handR', 0); set('fingL', 0, 0, -0.45); set('fingR', 0, 0, 0.45);
    const run = smooth(2.4, 5.2, sp), moving = sat(sp / 0.7) * (['drive', 'sit', 'fall', 'swim', 'ragdoll'].includes(mv) ? 0 : 1); this.moveBlend = damp(this.moveBlend, moving, 12, dt); this.crouch = damp(this.crouch, st.crouch ? 1 : 0, 10, dt);
    const period = lerp(lerp(1.35, 0.98, sat(sp / 1.8)), 0.56, run), duty = lerp(0.62, 0.36, run); const back = Math.cos(st.dir || 0) < -0.3 ? 1 : 0; this.phase = (this.phase + (dt / period)) % 1; const ph = this.phase, m = this.moveBlend;
    const amp = Math.min(0.5, (sp * period * duty) / 2), dir = st.dir || 0, dx = Math.sin(dir), dz = Math.cos(dir), feet = [];
    for (const [i, s] of [[0, 1], [1, -1]]) { const p = (ph + (i ? 0.5 : 0)) % 1; let f, lift = 0, pitch; if (p < duty) { const t = p / duty; f = lerp(1, -1, t); pitch = lerp(0.28 * (1 - run), 0, smooth(0, 0.16, t)) - smooth(0.68, 1, t) * lerp(0.5, 0.75, run); lift = smooth(0.7, 1, t) * lerp(0.035, 0.07, run); } else { const t = (p - duty) / (1 - duty), e = t * t * (3 - 2 * t); f = lerp(-1, 1, e); lift = Math.sin(Math.PI * Math.pow(t, 0.8)) * lerp(0.075, 0.3, run) + (1 - t) * lerp(0.035, 0.07, run); pitch = lerp(-lerp(0.5, 0.95, run), 0.26, smooth(0.05, 0.9, t)); }
      const w = lerp(0.105, 0.06, run); feet.push([s * w + dx * f * amp * m, 0.085 + lift * m, dz * f * amp * m - 0.012 + run * 0.03 * m, pitch * m * (back ? -0.5 : 1)]); }
    const c2 = Math.cos(ph * TAU * 2 + 0.5), s1 = Math.cos(ph * TAU); oy += m * (lerp(0.014, 0.036, run) * -c2 - lerp(0.018, 0.06, run)); ox += m * 0.018 * Math.sin(ph * TAU) * (1 - run);
    const add = (b, x, y = 0, z = 0) => { tgt[b][0] += x; tgt[b][1] += y; tgt[b][2] += z; };
    add('hips', m * run * 0.13, m * -s1 * 0.13 * dz, m * Math.sin(ph * TAU) * 0.05); add('spine', m * run * 0.1, m * s1 * 0.1 * dz); add('chest', m * run * 0.05, m * s1 * lerp(0.1, 0.2, run) * dz); add('head', -m * run * 0.24, -m * s1 * 0.08 * dz);
    if (!st.gun || mv === 'walk') { const sw = lerp(0.42, 1.0, run) * m; add('armL', s1 * sw - run * m * 0.1, 0, m * run * -0.02); add('armR', -s1 * sw - run * m * 0.1, 0, m * run * 0.02); add('foreL', -m * (lerp(0.12, 1.25, run) - s1 * lerp(0.16, 0.4, run))); add('foreR', -m * (lerp(0.12, 1.25, run) + s1 * lerp(0.16, 0.4, run))); }
    const pit = st.pitch || 0;
    if (mv === 'aim' && st.gun) { // upper body turns into the shot, hands meet on the weapon
      const lg = st.gun === 'long', rc = this.recoil; if (lg) { set('armR', -0.34 - pit * 0.5 - rc * 0.04, 0.3, H - 0.1); set('foreR', -1.46 - pit * 0.5 + rc * 0.1, 0, 0); set('armL', -1.2 - pit, -0.5, -H + 0.12); set('foreL', -0.55, 0, 0); add('chest', 0, -0.32); add('head', 0, 0.3); set('handR', 0.24, 0.0, 0.0); } else { set('armR', -1.5 - pit - rc * 0.3, 0.1, H - 0.1); set('foreR', -0.08 - rc * 0.25); set('armL', -1.36 - pit - rc * 0.25, -0.62, -H + 0.06); set('foreL', -0.4); add('chest', 0, 0.06); set('handR', 0.02); } add('spine', -pit * 0.12); add('head', -pit * 0.6); set('fingR', 0, 0, 1.45); set('fingL', 0, 0, -1.3); }
    else if (st.gun) { set('fingR', 0, 0, 1.45); if (st.gun === 'long') { set('armR', 0.1, 0.1, H - 0.1); set('foreR', -0.95); set('armL', -0.42, -0.35, -H + 0.12); set('foreL', -1.0); set('handR', 0.5, 0, 0); add('armR', m * s1 * -0.12); } }
    if (this.punch > 0) { this.punch -= dt * 3.1; const t = 1 - Math.max(0, this.punch), e = t < 0.35 ? smooth(0, 0.35, t) : 1 - smooth(0.4, 1, t), r = this.punchSide ? 'R' : 'L', o = this.punchSide ? 'L' : 'R', sg = this.punchSide ? 1 : -1; tgt['arm' + r] = [lerp(-0.7, -1.52, e), sg * -0.1, sg * (H - 0.05)]; tgt['fore' + r] = [lerp(-1.9, -0.12, e), 0, 0]; tgt['arm' + o] = [-0.75, sg * -0.2, -sg * (H - 0.2)]; tgt['fore' + o] = [-1.95, 0, 0]; tgt['fing' + r] = [0, 0, sg * 1.7]; tgt['fing' + o] = [0, 0, -sg * 1.7]; add('chest', 0.1 * e, sg * 0.5 * e); add('hips', 0, sg * 0.2 * e); }
    else if (st.guard) { for (const [r, sg] of [['L', -1], ['R', 1]]) { tgt['arm' + r] = [-0.62 + Math.sin(T * 5 + sg) * 0.05, sg * -0.15, sg * (H - 0.15)]; tgt['fore' + r] = [-1.95, 0, 0]; tgt['fing' + r] = [0, 0, sg * 1.7]; } }
    if (mv === 'drive' || mv === 'sit') { const sr = st.steer || 0; oy = -0.44; set('hips', -0.14); set('spine', 0.05); set('chest', 0.05); set('head', 0.02, -sr * 0.35); feet[0] = [0.13, 0.16, 0.62, 0.3]; feet[1] = [-0.12, 0.16 - (st.throttle || 0) * 0.02, 0.64, 0.3 - (st.throttle || 0) * 0.3]; if (mv === 'drive') { set('armL', -0.98 - sr * 0.28, -0.2, -H + 0.12); set('foreL', -0.6 + sr * 0.2); set('armR', -0.98 + sr * 0.28, 0.2, H - 0.12); set('foreR', -0.6 - sr * 0.2); set('fingL', 0, 0, -1.4); set('fingR', 0, 0, 1.4); } else { feet[0] = [0.13, 0.085, 0.42, 0]; feet[1] = [-0.13, 0.085, 0.42, 0]; set('armL', -0.5, 0, -H + 0.05); set('foreL', -0.7); set('armR', -0.5, 0, H - 0.05); set('foreR', -0.7); } }
    if (mv === 'phone') { set('armR', -0.5, 0.35, H - 0.2); set('foreR', -2.25, 0, 0); set('head', 0.05, -0.1, -0.12); set('fingR', 0, 0, 1.1); } if (mv === 'text') { set('armR', -0.55, 0.4, H - 0.05); set('foreR', -1.45); set('armL', -0.55, -0.4, -H + 0.05); set('foreL', -1.45); set('head', 0.38); }
    if (mv === 'talk') { const g = Math.sin(T * 2.3) * Math.sin(T * 0.9), h = Math.sin(T * 1.7 + 2) * Math.sin(T * 0.7); set('armR', -0.32 - Math.max(0, g) * 0.35, 0.1, H - 0.1); set('foreR', -0.9 - g * 0.5); set('armL', -0.2 - Math.max(0, h) * 0.3, 0, -H + 0.08); set('foreL', -0.6 - h * 0.5); add('head', Math.sin(T * 3.1) * 0.05, Math.sin(T * 1.1) * 0.08); }
    if (mv === 'hands') { set('armL', -0.2, 0, 1.75 - H); set('armR', -0.2, 0, -1.75 + H); set('foreL', -0.5, 0, 0.9); set('foreR', -0.5, 0, -0.9); }
    if (mv === 'cower') { oy = -0.38; set('spine', 0.5); set('chest', 0.35); set('head', 0.4); set('armL', -2.1, -0.3, -H); set('armR', -2.1, 0.3, H); set('foreL', -1.9); set('foreR', -1.9); feet[0] = [0.13, 0.085, 0.18, 0]; feet[1] = [-0.13, 0.085, -0.22, -0.6]; }
    if (mv === 'fall') { set('armL', -0.5, 0, 0.55); set('armR', -0.5, 0, -0.55); feet[0] = [0.12, 0.3, 0.16, -0.3]; feet[1] = [-0.12, 0.16, -0.16, -0.5]; add('spine', 0.12); }
    if (mv === 'swim') { const q = T * 4.4; set('hips', 1.25); set('head', -0.9); set('armL', -2.4 + Math.sin(q) * 0.8, 0, -H + 0.5 + Math.cos(q) * 0.4); set('armR', -2.4 + Math.sin(q) * 0.8, 0, H - 0.5 - Math.cos(q) * 0.4); feet[0] = [0.1, 0.12 + Math.sin(q * 1.6) * 0.1, -0.1, -0.7]; feet[1] = [-0.1, 0.12 - Math.sin(q * 1.6) * 0.1, -0.1, -0.7]; }
    if (this.crouch > 0.01) { oy -= 0.24 * this.crouch; add('spine', 0.28 * this.crouch); add('head', -0.2 * this.crouch); }
    if (this.flinch > 0.01) { add('chest', -0.3 * this.flinch, 0.25 * this.flinch * this.flinchSide); add('head', -0.25 * this.flinch); }
    if (st.look != null) { const l = clamp(st.look, -1.1, 1.1); tgt.head[1] = l * 0.65; tgt.neck[1] = l * 0.3; }
    for (const b of BONES) { const a = P[b], g = tgt[b]; if (g) for (let i = 0; i < 3; i++) a[i] += (g[i] - a[i]) * k; }
    this.off[0] += (ox - this.off[0]) * k; this.off[1] += (oy - this.off[1]) * k; this.off[2] += (oz - this.off[2]) * k;
    const B = this.b; for (const b of BONES) if (!/thigh|shin|foot/.test(b)) { const a = P[b]; B[b].rotation.set(a[0], a[1], a[2]); }
    B.hips.position.set(this.off[0], HIPY + this.off[1], this.off[2]);
    if (mv === 'aim' && st.gun && !this.far) this.grip = st.gun === 'long' ? 0.24 : 0.02; else this.grip = null;
    if (mv === 'swim') { for (const [S, f] of [['L', feet[0]], ['R', feet[1]]]) { B['thigh' + S].rotation.set(0.1 + (f[1] - 0.12) * 3, 0, 0); B['shin' + S].rotation.set(0.3, 0, 0); B['foot' + S].rotation.set(0.8, 0, 0); } return; }
    // legs: solve in hip space so pelvis sway does not lift the feet
    _q.copy(B.hips.quaternion).invert();
    [['L', 1], ['R', -1]].forEach(([S, s], i) => { let f = feet[i]; const p = (this.foot[i] ??= f.slice()); const kk = Math.min(1, k * 2.4); for (let j = 0; j < 4; j++) p[j] += (f[j] - p[j]) * kk; f = p; _v.set(f[0], f[1], f[2]).sub(B.hips.position).applyQuaternion(_q); const tx = _v.x - s * HX, ty = _v.y - (THY - HIPY), tz = _v.z, D = clamp(Math.hypot(tx, ty, tz), 0.25, L1 + L2 - 0.004), a = Math.atan2(tz, Math.hypot(ty, tx) * Math.sign(-ty || 1)), o = Math.acos(clamp((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1)), fl = Math.PI - Math.acos(clamp((L1 * L1 + L2 * L2 - D * D) / (2 * L1 * L2), -1, 1)), lat = Math.atan2(tx, -ty); B['thigh' + S].rotation.set(-(a + o), 0, clamp(lat, -0.6, 0.6) * 0.92, 'ZXY'); B['shin' + S].rotation.set(fl, 0, 0); B['foot' + S].rotation.set(-f[3] + a + o - fl - P.hips[0], 0, 0); });
  }
  /** Bring the left hand to the weapon with two-bone IK. Call once the root has been placed. */
  support() {
    if (this.grip == null) return; const B = this.b; this.root.updateWorldMatrix(true, true); const T = this.gunSlot.localToWorld(_v.set(this.grip > 0.1 ? 0.03 : 0.045, this.grip > 0.1 ? -0.055 : -0.05, this.grip)), S = B.armL.getWorldPosition(new THREE.Vector3()), sc = this.inner.scale.x, la = 0.283 * sc, lb = 0.252 * sc, d = T.clone().sub(S), D = clamp(d.length(), 0.12, la + lb - 0.004); d.normalize(); T.addScaledVector(d, -0.05);
    const Qc = B.chest.getWorldQuaternion(new THREE.Quaternion()), pole = new THREE.Vector3(0.75, -1, -0.1).applyQuaternion(Qc); pole.addScaledVector(d, -pole.dot(d)).normalize(); const c = clamp((la * la + D * D - lb * lb) / (2 * la * D), -1, 1), E = S.clone().addScaledVector(d, la * c).addScaledVector(pole, la * Math.sqrt(1 - c * c)), H = S.clone().addScaledVector(d, D); const aim = (bind, q, dir) => new THREE.Quaternion().setFromUnitVectors(bind.clone().normalize().applyQuaternion(q), dir.normalize()).multiply(q);
    const wa = aim(_v2.set(0.165, -0.23, -0.01), Qc, E.clone().sub(S)), wf = aim(_v2.set(0.15, -0.2, 0.035), wa, H.sub(E)); B.armL.quaternion.copy(Qc.clone().invert().multiply(wa)); B.foreL.quaternion.copy(wa.clone().invert().multiply(wf));
  }
  hit(side = 1) { this.flinch = 1; this.flinchSide = side; }
  startPunch() { this.punch = 1; this.punchSide = !this.punchSide; }
  worldPos(bone, out) { return this.b[bone].getWorldPosition(out); }
}
export { BONES };

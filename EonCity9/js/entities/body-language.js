// entities/body-language.js — standing stances, gestures, weight shifts, breathing and look-at for any Human rig
// Used by civilians (entities/people peopleOverlay), the crowd (gameplay/crowd) and the player (entities/hero-life).
// Poses are joint tables blended on top of whatever Human.animate() produced, so walking ↔ standing never pops.
import { clamp, lerp, rand, pick } from '../core/utils.js';

// joint table keys: aL/aR (upper arms), fL/fR (forearms), ch (chest), hd (head), lL/lR (thighs) — [x, y, z] rotations;
// kL/kR (knees, x only), hz (hips tilt z), by (body height). Arm angles are Euler XYZ solved offline by two-bone IK from hand
// targets (the left arm lifts outwards with −z, the right with +z; −x swings forward). Missing keys leave the joint alone.
const TIRED_A = { aL: [-1.34, -1.75, -0.78], fL: [-0.12, 0, 0], aR: [-1.34, 1.75, 0.78], fR: [-0.12, 0, 0] };   // hands on the knees, bent over
const STANCES = {
  none: {},
  relaxed: { aL: [0.2,0.27,-0.16], fL: [-0.58,0,0], aR: [0.2,-0.27,0.16], fR: [-0.58,0,0] },
  pockets: { aL: [0.36,0.74,-0.29], fL: [-0.96,0,0], aR: [0.36,-0.74,0.29], fR: [-0.96,0,0], ch: [-0.03, 0, 0] },
  crossed: { aL: [-1.44,1.14,1.21], fL: [-1.36,0,0], aR: [-1.36,-1.06,-1.07], fR: [-1.39,0,0], ch: [-0.02, 0, 0], hd: [-0.04, 0, 0] },
  behind: { aL: [0.83,1.32,-0.42], fL: [-0.92,0,0], aR: [0.83,-1.32,0.42], fR: [-0.92,0,0], ch: [-0.06, 0, 0], hd: [-0.05, 0, 0] },
  front: { aL: [-0.06,0.64,0.15], fL: [-0.73,0,0], aR: [-0.06,-0.64,-0.15], fR: [-0.73,0,0], hd: [0.04, 0, 0] },
  hips: { aL: [1.2,0.73,-0.99], fL: [-1.69,0,0], aR: [1.2,-0.73,0.99], fR: [-1.69,0,0], ch: [-0.03, 0, 0] },
  hipL: { aL: [1.2,0.73,-0.99], fL: [-1.69,0,0], aR: [0.2,-0.27,0.16], fR: [-0.58,0,0], hz: -0.03 },
  hipR: { aR: [1.2,-0.73,0.99], fR: [-1.69,0,0], aL: [0.2,0.27,-0.16], fL: [-0.58,0,0], hz: 0.03 },
  thumbs: { aL: [0.82,1.01,-0.91], fL: [-1.29,0,0], aR: [0.82,-1.01,0.91], fR: [-1.29,0,0] },
  tired: { aL: TIRED_A.aL, fL: TIRED_A.fL, aR: TIRED_A.aR, fR: TIRED_A.fR, hx: 0.42, ch: [0.36, 0, 0], hd: [-0.55, 0, 0], lL: [-0.42, 0, 0.06], lR: [-0.42, 0, -0.06], kL: 0.6, kR: 0.6, by: -0.08 },
  winded: { aL: [1.2,0.73,-0.99], fL: [-1.69,0,0], aR: [1.2,-0.73,0.99], fR: [-1.69,0,0], ch: [0.2, 0, 0], hd: [0.12, 0, 0] },
  hurt: { aL: [0.74,0.8,-0.78], fL: [-1.83,0,0], aR: [0.17,-0.27,0.16], fR: [-0.56,0,0], hx: 0.14, ch: [0.2, 0.1, 0.05], hd: [0.02, 0, 0.06], kL: 0.18, kR: 0.08, hz: 0.03 },
  ready: { aL: [-0.64,0.85,0.24], fL: [-0.75,0,0], aR: [-0.37,-0.58,0.04], fR: [-0.82,0,0], ch: [0.04, 0.12, 0] },
  cold: { aL: [-1.88,1.09,1.48], fL: [-1.44,0,0], aR: [-1.81,-1.12,-1.4], fR: [-1.38,0,0], ch: [0.14, 0, 0], hd: [0.12, 0, 0] },
  sitGround: { lL: [-2.0, 0.22, 0.1], lR: [-1.85, -0.2, -0.1], kL: 1.72, kR: 1.55, by: -0.76, ch: [0.25, 0, 0], aL: [-0.49, 0.68, -0.07], aR: [-0.49, -0.68, 0.07], fL: [-1.09, 0, 0], fR: [-1.09, 0, 0], hd: [-0.05, 0, 0] },
};
// short gestures (played on top of a stance, eased in and out); d = duration. Arm angles solved by IK from hand targets.
const GESTURES = {
  watch: { d: 1.8, aL: [-0.32,0.78,-0.14], fL: [-1.71,0,0], hd: [0.42, 0.28, 0] },
  scratch: { d: 1.7, aR: [-1.49,-1.09,1.6], fR: [-1.77,0,0], hd: [0.1, -0.1, -0.12], osc: 'fR' },
  neck: { d: 2.0, aR: [-2.41,-1.11,0.91], fR: [-2.34,0,0], hd: [-0.12, 0.15, 0.3] },
  chin: { d: 2.4, aL: [-1.36,1.19,1.08], fL: [-1.43,0,0], aR: [-1.38,-0.54,-0.56], fR: [-2.1,0,0], hd: [0.06, 0, 0.08] },
  cough: { d: 1.0, aR: [-1.53,-0.55,-0.47], fR: [-1.94,0,0], ch: [0.18, 0, 0], hd: [0.22, 0, 0], jolt: 1 },
  yawn: { d: 2.6, aL: [-1.48,1.53,-1.57], fL: [-0.47,0,0], aR: [-1.48,-1.53,1.57], fR: [-0.47,0,0], ch: [-0.16, 0, 0], hd: [-0.38, 0, 0], face: 'yawn' },
  look: { d: 2.4, hd: [0, 1.05, 0], ch: [0, 0.35, 0], side: 1 },
  collar: { d: 1.6, aL: [-0.57,0.94,-0.72], fL: [-2.47,0,0], aR: [-0.57,-0.94,0.72], fR: [-2.47,0,0], hd: [-0.08, 0, 0] },
  rub: { d: 2.2, aL: [-0.27,0.84,-0.14], fL: [-1.56,0,0], aR: [-0.27,-0.84,0.14], fR: [-1.56,0,0], hd: [0.15, 0, 0], osc: 'rub' },
  knuckles: { d: 1.3, aL: [-0.29,0.83,-0.14], fL: [-1.76,0,0], aR: [-0.29,-0.83,0.14], fR: [-1.76,0,0], ch: [0.04, 0, 0], jolt: 2 },
  stretch: { d: 2.4, aL: [-1.48,1.53,-1.57], fL: [-0.47,0,0], aR: [-1.48,-1.53,1.57], fR: [-0.47,0,0], ch: [-0.14, 0, 0], hd: [-0.25, 0, 0] },
  shoulders: { d: 1.4, ch: [-0.05, 0, 0], roll: 1 },
  headtilt: { d: 1.8, hd: [0, 0.3, 0.42] },
  wipe: { d: 1.4, aR: [-1.76,-1.32,0.83], fR: [-1.55,0,0], hd: [0.05, 0, 0] },
  phone: { d: 3.2, aL: [-0.19,0.8,-0.22], fL: [-1.68,0,0], aR: [-0.2,-0.73,0.24], fR: [-1.73,0,0], hd: [0.42, 0, 0], phone: 1 },
  sniff: { d: 0.9, aR: [-1.68,-0.49,-0.45], fR: [-1.86,0,0], hd: [0.1, 0, 0] },
  facepalm: { d: 1.8, aR: [-1.89,-0.51,-0.33], fR: [-1.73,0,0], hd: [0.3, 0, 0], ch: [0.08, 0, 0] },
  headhands: { d: 2.0, aL: [-1.7,1,-1.26], fL: [-1.73,0,0], aR: [-1.7,-1,1.26], fR: [-1.73,0,0], hd: [-0.1, 0, 0] },
  point: { d: 1.4, aR: [-1.02,0,0.37], fR: [-1.28,0,0], ch: [0, 0.15, 0] },
  beckon: { d: 1.4, aR: [-0.29,0.03,0.31], fR: [-1.71,0,0], osc: 'fR' },
  film: { d: 4.0, aL: [-1.04,0.64,0.07], fL: [-1.63,0,0], aR: [-1.07,-0.61,-0.02], fR: [-1.61,0,0], hd: [0.08, 0, 0], phone: 1 },
  wave: { d: 1.7, aR: [-1.35, -0.49, 1.45], fR: [-1.6, 0, 0], osc: 'wave', hd: [-0.05, 0, 0.08] },
  fistshake: { d: 1.5, aR: [-1.08, -0.36, 0.48], fR: [-1.87, 0, 0], osc: 'fR', ch: [-0.05, 0, 0] },
  nod: { d: 0.9, nod: 1 },
  shake: { d: 1.0, shake: 1 },
  stamp: { d: 1.6, stamp: 1 },
  shift: { d: 1.2, shift: 1 },
  shiver: { d: 1.4, aL: [-1.88,1.09,1.48], fL: [-1.44,0,0], aR: [-1.81,-1.12,-1.4], fR: [-1.38,0,0], shiver: 1 },
};
const J3 = ['aL', 'aR', 'fL', 'fR', 'ch', 'hd', 'lL', 'lR'];
const JN = { aL: 'armL', aR: 'armR', fL: 'foreL', fR: 'foreR', ch: 'chest', hd: 'headG', lL: 'legL', lR: 'legR' };
const ease = u => u * u * (3 - 2 * u);
// lerp the rig's joints towards a table by k (0…1)
function blendTable(h, T, k, mirror = false) {
  if (!T || k <= 0.001) return;
  for (const key of J3) {
    let src = T[key]; if (!src) continue;
    let jk = key;
    if (mirror && (key[1] === 'L' || key[1] === 'R')) { jk = key[0] + (key[1] === 'L' ? 'R' : 'L'); src = [src[0], -src[1], -src[2]]; }
    else if (mirror && (key === 'ch' || key === 'hd')) src = [src[0], -src[1], -src[2]];
    const r = h[JN[jk]].rotation;   // one set() per joint: every write to a rotation rebuilds its quaternion
    if (key === 'hd') { r.set(r.x + src[0] * k, r.y + src[1] * k, r.z + src[2] * k); continue; }   // the head is additive (look-at adds to it too)
    r.set(lerp(r.x, src[0], k), lerp(r.y, src[1], k), lerp(r.z, src[2], k));
  }
  if (T.kL !== undefined) h.kneeL.rotation.x = lerp(h.kneeL.rotation.x, mirror ? T.kR : T.kL, k);
  if (T.kR !== undefined) h.kneeR.rotation.x = lerp(h.kneeR.rotation.x, mirror ? T.kL : T.kR, k);
  if (T.hz !== undefined) h.hips.rotation.z = lerp(h.hips.rotation.z, mirror ? -T.hz : T.hz, k);
  if (T.hx !== undefined) h.hips.rotation.x = lerp(h.hips.rotation.x, T.hx, k);
  if (T.by !== undefined) h.body.position.y = lerp(h.body.position.y, T.by, k);
}
// per-human body-language state
function blOf(h) {
  return h.bl || (h.bl = { st: 'relaxed', prev: null, sk: 1, still: 0, w: Math.random() < 0.5 ? 1 : -1, wk: 0, wT: rand(4, 9), g: null, gT: 0, gNext: rand(3, 9), mirror: false,
    lookYaw: 0, lookPitch: 0, lookW: 0, br: rand(0.8, 1.2), seed: rand(0, 100) });
}
function setStance(h, st) { const B = blOf(h); if (B.st === st) return; B.prev = B.st; B.st = st; B.sk = 0; }
function playGesture(h, g, mirror) { const B = blOf(h); if (!GESTURES[g]) return; B.g = g; B.gT = 0; B.mirror = mirror === undefined ? Math.random() < 0.5 : mirror; B.gSide = Math.random() < 0.5 ? 1 : -1; }
// the standing layer: stance blend, weight shift (contrapposto), breathing, the current gesture
// still: 0 = walking (nothing applied) … 1 = standing; breath: breathing speed multiplier (higher when out of breath)
function standLayer(h, dt, t, still, opt = {}) {
  const B = blOf(h);
  B.still = still;
  if (still <= 0.001) { h.body.position.x = 0; return; }
  B.sk = Math.min(1, B.sk + dt / 1.1);
  // stance (cross-faded from the previous one)
  const sk = ease(B.sk);
  if (B.prev && sk < 1) blendTable(h, STANCES[B.prev], still * (1 - sk));
  blendTable(h, STANCES[B.st], still * (B.prev ? sk : 1));
  // weight on one leg: hips tilt, the free knee bends, the body leans over the standing leg
  if (!opt.noWeight) {
    B.wT -= dt; if (B.wT <= 0) { B.wT = rand(4, 11); B.w = -B.w; }
    B.wk = lerp(B.wk, B.w, 1 - Math.exp(-1.6 * dt));
    const w = B.wk * still * (opt.weight || 1);   // +1 = standing on the left leg
    h.hips.rotation.z += -0.045 * w; h.chest.rotation.z += 0.03 * w;
    h.body.position.x = -0.022 * w;
    const free = w > 0 ? 'R' : 'L', a = Math.abs(w);
    h['knee' + free].rotation.x += 0.16 * a; h['leg' + free].rotation.x -= 0.05 * a;
    h['leg' + free].rotation.y += (free === 'R' ? 0.16 : -0.16) * a;
    h.legL.rotation.z += 0.024 * w + 0.03 * still; h.legR.rotation.z += 0.024 * w - 0.03 * still;
  } else h.body.position.x = 0;
  // breathing: chest rises, shoulders lift a touch
  const bf = (opt.breath || 1) * B.br, br = Math.sin(t * 1.55 * bf + B.seed);
  h.chest.rotation.x -= br * 0.014 * (opt.breath || 1) * still; h.armL.rotation.z += br * 0.012 * still; h.armR.rotation.z -= br * 0.012 * still;
  h.headG.rotation.x += br * 0.008 * still;
  // gesture on top
  if (B.g) {
    const G = GESTURES[B.g]; B.gT += dt; const u = B.gT / G.d;
    if (u >= 1) { B.g = null; }
    else {
      const k = still * (u < 0.25 ? ease(u / 0.25) : u > 0.75 ? ease((1 - u) / 0.25) : 1), s = B.gSide;
      if (G.side) { h.headG.rotation.y += G.hd[1] * s * k; h.chest.rotation.y += G.ch[1] * s * k; }
      else blendTable(h, G, k, B.mirror && !G.phone && !G.face);
      if (G.osc === 'fR') { const fr = B.mirror ? h.foreL : h.foreR; fr.rotation.x += Math.sin(t * 22) * 0.18 * k; }
      if (G.osc === 'wave') { const fr = B.mirror ? h.foreL : h.foreR; fr.rotation.z += Math.sin(t * 11) * 0.4 * k; }
      if (G.osc === 'rub') { const o = Math.sin(t * 14) * 0.12 * k; h.foreL.rotation.x += o; h.foreR.rotation.x -= o; }
      if (G.jolt === 1) { const j = Math.max(0, Math.sin(u * Math.PI * 3)) * k; h.chest.rotation.x += 0.12 * j; h.headG.rotation.x += 0.1 * j; }
      if (G.jolt === 2) { h.chest.rotation.x += Math.sin(u * Math.PI * 4) * 0.03 * k; }
      if (G.roll) { const a = u * Math.PI * 2; h.armL.rotation.z += Math.max(0, Math.sin(a)) * 0.14 * k; h.armR.rotation.z -= Math.max(0, Math.sin(a)) * 0.14 * k; h.armL.rotation.x += Math.cos(a) * 0.1 * k; h.armR.rotation.x += Math.cos(a) * 0.1 * k; h.headG.rotation.z += Math.sin(a) * 0.15 * k; }
      if (G.nod) h.headG.rotation.x += Math.sin(u * Math.PI * 4) * 0.16 * k;
      if (G.shake) h.headG.rotation.y += Math.sin(u * Math.PI * 5) * 0.28 * k;
      if (G.stamp || G.shift) { const ph = u * Math.PI * (G.stamp ? 6 : 2), a = G.stamp ? 0.32 : 0.2; h.legL.rotation.x -= Math.max(0, Math.sin(ph)) * a * k; h.kneeL.rotation.x += Math.max(0, Math.sin(ph)) * a * 2 * k; h.legR.rotation.x -= Math.max(0, -Math.sin(ph)) * a * k; h.kneeR.rotation.x += Math.max(0, -Math.sin(ph)) * a * 2 * k; }
      if (G.shiver) { const j = Math.sin(t * 47) * 0.03 * k; h.chest.rotation.z += j; h.headG.rotation.z -= j; }
      if (G.face === 'yawn' && h.fx) { h.fx.talk = 0; h.fx.expr = u > 0.15 && u < 0.8 ? 'yawn' : h.fx.expr === 'yawn' ? null : h.fx.expr; h.fx.exprT = 0.2; }
    }
  }
}
// turn head (and a little of the chest) towards a world point; w = how much (0…1). Sets the eyes' gaze target too.
function lookAt(h, x, y, z, w, dt, opt = {}) {
  const B = blOf(h), g = h.g, hd = g.rotation.y, dx = x - g.position.x, dz = z - g.position.z;
  const lx = dx * Math.cos(hd) - dz * Math.sin(hd), lz = dx * Math.sin(hd) + dz * Math.cos(hd);
  const maxY = opt.maxYaw || 1.25, d = Math.hypot(lx, lz);
  let yaw = Math.atan2(lx, lz), pitch = -Math.atan2(y - (g.position.y + 1.6), Math.max(0.3, d));
  if (Math.abs(yaw) > maxY + 0.5) w = 0;   // behind: don't snap around
  yaw = clamp(yaw, -maxY, maxY); pitch = clamp(pitch, -0.5, 0.6);
  const k = 1 - Math.exp(-(opt.speed || 5) * dt);
  B.lookYaw = lerp(B.lookYaw, yaw * w, k); B.lookPitch = lerp(B.lookPitch, pitch * w, k); B.lookW = lerp(B.lookW, w, k);
  if (h.fx) { if (w > 0.3) { const G = h.fx.gz || (h.fx.gz = { x: 0, y: 0, z: 0 }); G.x = x; G.y = y; G.z = z; h.fx.gaze = G; } else if (h.fx.gaze === h.fx.gz) h.fx.gaze = null; }
  applyLook(h);
}
function applyLook(h) {
  const B = blOf(h), cs = B.chestShare === undefined ? 0.3 : B.chestShare;
  if (Math.abs(B.lookYaw) + Math.abs(B.lookPitch) < 1e-4) return;
  const hr = h.headG.rotation, cr = h.chest.rotation;
  hr.set(hr.x + B.lookPitch * 0.8, hr.y + B.lookYaw * (1 - cs), hr.z); cr.set(cr.x, cr.y + B.lookYaw * cs, cr.z);
}
// let the look relax back to straight ahead
function lookAway(h, dt) {
  const B = blOf(h), k = 1 - Math.exp(-3 * dt);
  B.lookYaw = lerp(B.lookYaw, 0, k); B.lookPitch = lerp(B.lookPitch, 0, k); B.lookW = lerp(B.lookW, 0, k);
  if (h.fx && h.fx.gaze === h.fx.gz) h.fx.gaze = null;
  applyLook(h);
}

// ---------------------------------------------------------------- conversation: talking hands and listening
const TALK = {
  beat: { aL: [-0.08, 0.6, -0.33], fL: [-1.6, 0, 0], aR: [-0.08, -0.6, 0.33], fR: [-1.6, 0, 0] },
  open: { aL: [0, 0.01, -0.29], fL: [-1.5, 0, 0], aR: [0, -0.01, 0.29], fR: [-1.5, 0, 0] },
  point: { aR: [-1.01, -0.18, 0.27], fR: [-0.75, 0, 0] },
  chest: { aR: [-0.18, -1.2, 0.22], fR: [-2.06, 0, 0] },
  shrug: { aL: [0.19, -0.24, -0.23], fL: [-1.39, 0, 0], aR: [0.19, 0.24, 0.23], fR: [-1.39, 0, 0] },
  one: { aR: [-0.13, -0.48, 0.29], fR: [-1.55, 0, 0] },
  count: { aL: [-0.17, 0.74, -0.25], fL: [-1.69, 0, 0], aR: [-0.28, -0.71, 0.2], fR: [-1.68, 0, 0] },
  fist: { aR: [-1.08, -0.36, 0.48], fR: [-1.87, 0, 0] },
  wave: { aR: [-1.35, -0.49, 1.45], fR: [-1.6, 0, 0] },
};
const TALK_CALM = ['one', 'one', 'beat', 'open', 'chest', 'count', 'shrug', 'none', 'none'];
const TALK_HOT = ['beat', 'point', 'fist', 'open', 'shrug', 'point', 'one'];
const hash = n => { const x = Math.sin(n * 127.1 + 31.7) * 43758.5453; return x - Math.floor(x); };
// hands that move with the words; each phrase (~1.5 s) picks a gesture, with beats on the stressed syllables
function talkLayer(h, t, k = 1, opt = {}) {
  if (k <= 0.001) return;
  const B = blOf(h), seed = B.seed, len = opt.hot ? 1.1 : 1.6, x = (t + seed) / len, n = Math.floor(x), u = x - n;
  const pool = opt.hot ? TALK_HOT : TALK_CALM, g = pool[Math.floor(hash(n + seed) * pool.length)], gp = pool[Math.floor(hash(n - 1 + seed) * pool.length)];
  const inK = ease(clamp(u / 0.3, 0, 1));
  if (gp !== 'none' && inK < 1) blendTable(h, TALK[gp], k * (1 - inK) * 0.9);
  if (g !== 'none') blendTable(h, TALK[g], k * inK * 0.9);
  const beat = Math.max(0, Math.sin(t * (opt.hot ? 9 : 6.5) + seed)) * k;
  if (g === 'beat' || g === 'one' || g === 'fist' || g === 'point') { h.foreR.rotation.x -= beat * 0.25; if (g === 'beat') h.foreL.rotation.x -= beat * 0.22; }
  if (g === 'shrug') { const sh = Math.sin(u * Math.PI) * k; h.armL.rotation.z -= sh * 0.12; h.armR.rotation.z += sh * 0.12; h.headG.rotation.z += sh * 0.1; }
  // head moves with the speech
  h.headG.rotation.x += (Math.sin(t * 5.3 + seed) * 0.035 + beat * 0.03) * k; h.headG.rotation.z += Math.sin(t * 1.7 + seed) * 0.05 * k;
  h.chest.rotation.y += Math.sin(t * 1.1 + seed) * 0.05 * k;
  if (opt.hot) h.chest.rotation.x -= 0.04 * k;
}
// listening: the odd nod, a head tilt; laugh = shoulders bouncing, head back
function listenLayer(h, t, k = 1, laugh = 0) {
  const B = blOf(h), seed = B.seed;
  const nod = Math.max(0, Math.sin(t * 1.3 + seed * 3) - 0.85) / 0.15;   // a nod now and then
  h.headG.rotation.x += Math.sin(t * 11) * 0.07 * nod * k;
  h.headG.rotation.z += Math.sin(t * 0.4 + seed) * 0.08 * k;
  if (laugh > 0) { const b = Math.abs(Math.sin(t * 15 + seed)) * laugh; h.chest.rotation.x += 0.06 + b * 0.06; h.headG.rotation.x -= 0.22 * laugh; h.armL.rotation.z -= b * 0.03; h.armR.rotation.z += b * 0.03; }
}
// a stance that suits a civilian look
function stanceFor(L) {
  if (!L) return 'relaxed';
  const r = Math.random();
  if (L.prop === 'phone') return 'relaxed';
  if (L.age === 'old') return r < 0.45 ? 'behind' : r < 0.7 ? 'front' : 'relaxed';
  if (L.arch === 'business') return r < 0.35 ? 'front' : r < 0.55 ? 'crossed' : 'relaxed';
  if (L.top === 'hoodie' || L.arch === 'student') return r < 0.4 ? 'pockets' : r < 0.6 ? 'crossed' : 'relaxed';
  if (L.female) return r < 0.25 ? 'crossed' : r < 0.42 ? 'front' : r < 0.55 ? 'hipL' : r < 0.65 ? 'hipR' : 'relaxed';
  return r < 0.22 ? 'pockets' : r < 0.42 ? 'crossed' : r < 0.52 ? 'thumbs' : r < 0.6 ? 'hips' : 'relaxed';
}
const CIV_GESTURES = ['watch', 'scratch', 'neck', 'look', 'look', 'shoulders', 'headtilt', 'sniff', 'cough', 'collar', 'shift', 'chin', 'knuckles'];

export { TALK, talkLayer, listenLayer, STANCES, GESTURES, CIV_GESTURES, blOf, blendTable, setStance, playGesture, standLayer, lookAt, lookAway, applyLook, stanceFor };

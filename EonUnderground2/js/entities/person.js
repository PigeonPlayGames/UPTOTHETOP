// A person on screen: a skinned body, a wardrobe, and an animator that blends motion capture with
// a few solved poses (aiming, driving, phoning) on top. Feet are always settled onto the ground.
import * as THREE from 'three';
import { people, wardrobe, BONES, PARENT } from './people.js';
import { moves, moveBones, newPose, add, finish, mix } from './moves.js';
import { personMaterial } from '../render/materials.js';
import { LOOKS, randomLook } from './looks.js';
import { clamp, lerp, sat, smooth, damp, wrapAngle } from '../core/util.js';

const Q = () => new THREE.Quaternion(), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), SIDES = ['L', 'R'];
const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1), q1 = Q(), q2 = Q(), q3 = Q(), v1 = V(), v2 = V(), v3 = V(), v4 = V(), v5 = V(), m1 = new THREE.Matrix4();
const ARM = { L: V(0.165, -0.23, -0.01).normalize(), R: V(-0.165, -0.23, -0.01).normalize() }, FORE = { L: V(0.15, -0.2, 0.035).normalize(), R: V(-0.15, -0.2, 0.035).normalize() };
// how the hand sits in the bind stance: along the fingers, then out of the palm
const PALM = { L: V(-0.8, -0.6, -0.02), R: V(0.8, -0.6, -0.02) }, HANDQ = {};
const frame = (d, n, out) => { v4.copy(d).normalize(); v5.copy(n).addScaledVector(v4, -n.dot(v4)).normalize(); v3.crossVectors(v4, v5); return out.setFromRotationMatrix(m1.makeBasis(v4, v5, v3)); };
for (const s of SIDES) HANDQ[s] = frame(FORE[s], PALM[s], Q()).clone().invert();
let UP = null; // which animated bones belong to the upper body
const rx = (a) => q3.setFromAxisAngle(X, a), ry = (a) => q3.setFromAxisAngle(Y, a), rz = (a) => q3.setFromAxisAngle(Z, a);
let phoneMesh = null; const phone = () => { phoneMesh ??= new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.15, 0.009), new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.25 })); return phoneMesh.clone(); };

export class Person {
  constructor(look, far = false) {
    const P = (this.P = people[look.model] || people.cal); this.look = look; this.root = new THREE.Group(); this.inner = new THREE.Group(); this.root.add(this.inner); this.size = look.scale || 1; this.inner.scale.setScalar(this.size);
    const b = (this.b = {}), list = BONES.map((n) => { const o = new THREE.Bone(); o.name = n; b[n] = o; return o; }); for (const n of BONES) { const p = PARENT[n]; if (p) { b[p].add(b[n]); b[n].position.copy(P.J[n]).sub(P.J[p]); } else { this.inner.add(b[n]); b[n].position.copy(P.J[n]); } }
    this.skeleton = new THREE.Skeleton(list, P.inv); const c = look.c, C = (h) => new THREE.Color(h), D = (h, k = 0.62) => { const o = C(h), l = o.r * 0.3 + o.g * 0.59 + o.b * 0.11; return o.setRGB(lerp(l, o.r, 0.86) * k, lerp(l, o.g, 0.86) * k, lerp(l, o.b, 0.86) * k); }, W = C('#fff'), t = look.tone || 1;
    this.mat = personMaterial({ pal: [W, W, D(c[0], look.hivis ? 0.9 : 0.72), D(c[1], 0.7), D(c[2]), D(c[3], 0.75), D(c[4]), D(c[5], 0.7), W, W, D(look.metal || '#8a8d90', 0.85), D(c[6]), W], head: P.head, det: wardrobe.det, skin: wardrobe.skin, skinTone: C('#fff').multiplyScalar(t), tone: P.tone, eyes: look.eyes || 0 }); this.mat.userData.u.uHiVis.value = look.hivis ? 1 : 0;
    this.lods = P.lods.map((g) => { const m = new THREE.SkinnedMesh(g, this.mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.visible = false; m.bind(this.skeleton, new THREE.Matrix4()); this.inner.add(m); return m; }); this.lod = -1; this.setLOD(far);
    // measurements used by the leg and arm solvers
    const J = P.J, len = (x, y) => J[x].distanceTo(J[y]); this.leg = len('thighL', 'shinL') + len('shinL', 'footL'); this.l1 = len('thighL', 'shinL'); this.l2 = len('shinL', 'footL'); this.a1 = len('armL', 'foreL'); this.a2 = len('foreL', 'twistL') + len('twistL', 'handL'); this.hipY = J.hips.y; this.legM = this.leg * this.size; this.heel = J.footL.y; this.ball = J.toeL.y; this.hipGap = J.hips.y - J.thighL.y;
    if (!UP) { UP = moveBones().map((n) => (/hips|thigh|shin|foot|toe/.test(n) ? 0 : 1)); } this.q = {}; this.from = {}; for (const n of BONES) { this.q[n] = Q(); this.from[n] = Q(); } this.fromHip = V(); this.hip = V(0, this.hipY, 0);
    this.a = newPose(); this.c = newPose(); this.t = Math.random() * 60; this.phase = Math.random(); this.sp = 0; this.key = ''; this.mix = 1; this.mixT = 0.2; this.recoil = 0; this.punch = 0; this.flinch = 0; this.flinchSide = 1; this.crouch = 0; this.lean = 0; this.push = 0; this.gazeY = 0; this.blink = 2 + Math.random() * 3; this.foot = [null, null]; this.shot = null; this.jaw = 0; this.speaking = false; this.grip = null;
    this.gunSlot = new THREE.Group(); b.handR.add(this.gunSlot); this.gunSlot.position.copy(FORE.R).multiplyScalar(0.082).addScaledVector(PALM.R, 0.03).addScaledVector(Z, 0.012); v1.copy(FORE.R); v2.copy(Z).addScaledVector(v1, -Z.dot(v1)).normalize(); this.gunSlot.quaternion.setFromRotationMatrix(m1.makeBasis(v3.crossVectors(v2, v1), v2, v1));
  }
  /** Natural walking pace of this person's gait, in metres a second. */
  get pace() { return (moves[this.look.walk] || moves.walk).speed * this.legM; }
  /** Height of the eyes above the floor when standing. */
  get eye() { return this.P.J.lids.y * this.size; }
  setLOD(l) { l = l === true ? 1 : +l || 0; if (this.lod === l) return; this.lod = l; this.lods.forEach((m, i) => (m.visible = i === l)); }
  setDist(d, low = false) { const k = low ? 0.55 : 1; this.setLOD(d < 11 * k ? 0 : d < 32 * k ? 1 : 2); }
  get far() { return this.lod > 0; }
  setVisible(v) { this.root.visible = v; }
  dispose() { this.mat.dispose(); this.root.removeFromParent(); this.skeleton.dispose(); }
  setGun(mesh) { this.gunSlot.clear(); if (mesh) this.gunSlot.add(mesh); }
  hit(side = 1) { this.flinch = 1; this.flinchSide = side; }
  startPunch() { this.punch = 1; this.punchN = ((this.punchN ?? -1) + 1) % 3; }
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
    const h = rag.p[0], c = rag.p[2], lie = Math.atan2(c.x - h.x, c.z - h.z), B = this.b, hipQ = B.hips.quaternion.clone(), face = v1.set(0, 0, 1).applyQuaternion(hipQ).y < 0, clip = moves[face ? 'upFront' : 'upBack'], from = quick ? 0.36 : 0.14, a = this.c; a.fill(0); add(a, clip, from, 1); finish(a);
    q1.fromArray(a, 0); v1.set(0, 1, 0).applyQuaternion(q1); const heading = lie - Math.atan2(v1.x, v1.z), sn = Math.sin(heading), cs = Math.cos(heading), k = this.legM, ox = a[92] * k, oz = a[94] * k;
    pos.set(h.x - (ox * cs + oz * sn), 0, h.z - (oz * cs - ox * sn)); pos.y = ground(pos.x, pos.z); this.root.rotation.set(0, heading, 0); this.shot = { c: clip, t: from, rate: quick ? 2.5 : 1.7, to: 0.94, name: clip.name }; q2.setFromAxisAngle(Y, heading).invert(); for (const n of BONES) this.from[n].copy(B[n].quaternion); this.from.hips.copy(q2).multiply(hipQ); this.fromHip.set(ox, h.y - pos.y, oz).divideScalar(this.size); this.key = 'rise'; this.mix = 0; this.mixT = 0.5; this.hd = heading;
    return { heading, time: (clip.dur * (this.shot.to - from)) / this.shot.rate };
  }

  // ---- walking and running ----
  stride(out, sp, dt, st) {
    const L = this.legM, s = sp / L, M = moves, st0 = M[this.look.walk] || M.walk, dir = st.dir || 0, back = Math.abs(dir) > 1.9; out.fill(0);
    if (st.crouch) { const c = M.sneak, r = clamp(s / c.speed, 0.5, 2.1); this.phase += (dt / c.dur) * r; add(out, c, this.phase, 1); this.amp = clamp(s / c.speed / r, 0.7, 1.5); return finish(out); }
    if (back) { const c = M.back, r = clamp(s / c.speed, 0.5, 2.2); this.phase += (dt / c.dur) * r; add(out, c, this.phase, 1); this.amp = clamp(s / c.speed / r, 0.7, 1.5); return finish(out); }
    // walk -> jog -> run -> sprint, by speed
    const j = smooth(2.15, 2.75, s), k = smooth(3.7, 4.6, s), z = smooth(4.9, 6.2, s), brisk = smooth(st0.speed * 1.12, 1.9, s) * (1 - j), w = [[st0, (1 - j) * (1 - brisk)], [M.walkBrisk, brisk], [M.jog, j * (1 - k)], [M.run, j * k * (1 - z)], [M.sprint, j * k * z]]; let vs = 0, vd = 0; for (const [c, a] of w) { vs += c.speed * a; vd += c.dur * a; }
    const want = s / vs, r = clamp(Math.pow(want, 0.62), 0.62, 1.5); this.amp = clamp(want / r, 0.55, 1.42); this.phase += (dt / vd) * r; for (const [c, a] of w) if (a > 0.01) add(out, c, this.phase, a); this.runK = j; return finish(out);
  }

  /**
   * st.move: idle | walk | drive | aim | hands | phone | text | sit | fall | swim | talk | cower
   * st.speed (m/s), st.dir (movement angle relative to facing), st.pitch, st.gun ('pistol' | 'long'), st.steer, st.look, st.crouch, st.guard, st.reload (0-1), st.aimYaw
   */
  animate(dt, st) {
    dt = Math.min(dt, 0.12); this.t += dt; const T = this.t, q = this.q, a = this.a, M = moves, mv = st.move || 'idle', near = this.lod === 0, low = this.lod > 1, P = this.P, sp = st.speed || 0; this.recoil = damp(this.recoil, 0, 12, dt); this.flinch = damp(this.flinch, 0, 6, dt); this.mat.userData.u.uHit.value = this.flinch * 0.4;
    const seated = mv === 'drive' || mv === 'sit', free = seated || mv === 'fall' || mv === 'swim', dsp = (sp - this.sp) / Math.max(dt, 0.001); this.sp = sp; this.push = damp(this.push, free ? 0 : clamp(dsp * 0.018, -0.16, 0.12), 6, dt); const hd = this.root.rotation.y, tr = clamp(wrapAngle(hd - (this.hd ?? hd)) / Math.max(dt, 0.001), -4, 4); this.hd = hd; this.lean = damp(this.lean, free || st.dir ? 0 : clamp(-tr * sp * 0.022, -0.22, 0.22), 7, dt); this.crouch = damp(this.crouch, st.crouch && !free ? 1 : 0, 9, dt);
    // 1. choose the base performance
    let key = mv, air = 0, rootY = null, moving = !free && sp > 0.18 && mv !== 'cower'; this.amp = 1; this.runK = 0;
    if (this.shot) { const s = this.shot; s.t += (dt * s.rate) / s.c.dur; if (s.t >= s.to || (moving && s.name[0] !== 'u')) { this.shot = null; } else { a.fill(0); add(a, s.c, s.t, 1); finish(a); if (s.name[0] === 'u') { rootY = a[93]; } } }
    if (!this.shot) {
      if (seated || mv === 'swim' || mv === 'fall') { a.fill(0); add(a, M.idle, T / M.idle.dur, 1); finish(a); }
      else if (moving) { this.stride(a, sp, dt, st); const s0 = (M[this.look.walk] || M.walk).speed * this.legM, k = 1 - smooth(0.12, 0.55, sp / (st.crouch ? 0.7 : s0)); if (k > 0.01) { this.c.fill(0); const id = M[this.look.idle] || M.idle; add(this.c, id, T / id.dur, 1); finish(this.c); mix(a, this.c, k); } air = a[95]; key = 'go'; }
      else { let c = M[this.look.idle] || M.idle, o = 0; if (mv === 'talk') { c = [M.talk1, M.talk2, M.talk3, M.talk4][(Math.floor(T / 6) + this.look.model.length) % 4]; key = 'talk' + c.name; } else if (st.crouch) c = M.ready; else if (st.gun && mv === 'aim') c = M.idle2; else if (this.runOut > 0) { c = M.ready; } a.fill(0); add(a, c, T / c.dur + o, 1); finish(a); key = key === 'walk' ? 'idle' : key; this.phase = 0.05; }
      if (st.guard && !st.gun && !free) { this.c.fill(0); add(this.c, M.guard, T / M.guard.dur, 1); finish(this.c); mix(a, this.c, 1, moving ? UP : null); key += 'guard'; }
      if (this.punch > 0) { const c = [M.jab, M.punchR, M.punchL][this.punchN % 3]; this.punch -= dt / (c.dur * 0.64); const u = 1 - Math.max(0, this.punch), w = smooth(0, 0.14, u) * (1 - smooth(0.78, 1, u)); this.c.fill(0); add(this.c, c, u, 1); finish(this.c); mix(a, this.c, w, moving ? UP : null); }
    }
    const names = moveBones(); for (let i = 0; i < 23; i++) q[names[i]].fromArray(a, i * 4); const hx = a[92] * this.leg, hz = a[94] * this.leg;
    // 2. shape it: stride length, direction of travel, leaning, breathing, looking
    if (moving && !this.shot) {
      if (Math.abs(this.amp - 1) > 0.02) for (const s of SIDES) { const t = q['thigh' + s]; t.x *= this.amp; t.z *= Math.min(1, this.amp); t.normalize(); if (this.amp < 1) { const k = q['shin' + s]; k.x *= lerp(1, this.amp, 0.6); k.normalize(); } }
      let d = st.dir || 0; if (Math.abs(d) > 1.9) d = wrapAngle(d + Math.PI); const hy = clamp(d, -0.65, 0.65), r = d - hy; if (Math.abs(d) > 0.02) { q.hips.premultiply(ry(hy)); if (Math.abs(r) > 0.02) for (const s of SIDES) { const t = q['thigh' + s]; q1.setFromAxisAngle(Y, r); t.premultiply(q1).multiply(q1.invert()); } q.spine.premultiply(ry(-hy * 0.5)); q.chest.premultiply(ry(-hy * 0.5)); }
      if (this.runK > 0.01) { q.spine.multiply(rx(this.runK * 0.05)); }
    }
    if (!free) { q.hips.premultiply(rx(this.push)).premultiply(rz(this.lean)); q.head.premultiply(rz(-this.lean * 0.7)); }
    q.chest.multiply(rx(Math.sin(T * 1.6) * 0.011)); if (mv === 'phone' || mv === 'text') q.neck.multiply(rx(mv === 'text' ? 0.2 : 0.05)); if (mv === 'text') q.head.multiply(rx(0.24)); if (this.crouch > 0.01) { q.spine.multiply(rx(0.2 * this.crouch)); q.chest.multiply(rx(0.12 * this.crouch)); q.head.multiply(rx(-0.26 * this.crouch)); }
    if (this.flinch > 0.01) { q.chest.multiply(rx(-0.28 * this.flinch)).multiply(ry(0.3 * this.flinch * this.flinchSide)); q.head.multiply(rx(-0.2 * this.flinch)); }
    for (const s of SIDES) { v1.copy(ARM[s]).applyQuaternion(q['arm' + s]); const hang = smooth(-0.78, -0.99, v1.y); const dz = (s === 'L' ? -1 : 1) * 0.15 * hang; q['clav' + s].multiply(rz(dz)); q['arm' + s].premultiply(rz(-dz)); this.b['arm' + s].position.copy(P.J['arm' + s]).sub(P.J['clav' + s]).multiplyScalar(1 - 0.075 * hang); }
    const look = clamp(st.look ?? 0, -1.2, 1.2); this.gazeY = damp(this.gazeY, st.look == null ? 0 : look, 6, dt); if (Math.abs(this.gazeY) > 0.01) { q.neck.multiply(ry(this.gazeY * 0.32)); q.head.multiply(ry(this.gazeY * 0.5)); }
    // 3. poses that are solved rather than recorded
    if (mv === 'cower' && !this.shot) { q.hips.copy(rx(0.35)); q.spine.copy(rx(0.38)); q.chest.copy(rx(0.36)); q.neck.copy(rx(0.2)); q.head.copy(rx(0.3)).multiply(ry(Math.sin(T * 9) * 0.02)); }
    if (seated) { q.hips.copy(rx(-0.2)); q.spine.copy(rx(0.1)); q.chest.copy(rx(0.06 + Math.sin(T * 1.6) * 0.01)); q.neck.copy(rx(0.06)).multiply(ry(this.gazeY * 0.4)); q.head.copy(rx(-0.02)).multiply(ry(this.gazeY * 0.6)); q.clavL.identity(); q.clavR.identity(); }
    if (mv === 'swim') { const w = T * 3.6, go = sat(sp); q.hips.copy(rx(lerp(0.35, 1.05, go))); q.spine.copy(rx(-0.1)); q.chest.copy(rx(-0.12)).multiply(ry(Math.sin(w) * 0.16)); q.neck.copy(rx(lerp(-0.1, -0.4, go))); q.head.copy(rx(lerp(-0.15, -0.5, go))); SIDES.forEach((s, i) => { const o = i ? Math.PI : 0, e = i ? -1 : 1; q['clav' + s].identity(); q['arm' + s].setFromEuler(new THREE.Euler(-lerp(1.25, 2.15, go) + Math.sin(w + o) * lerp(0.25, 0.7, go), 0, e * (0.1 + Math.cos(w + o) * 0.3))); q['fore' + s].copy(rx(-0.55 - Math.cos(w + o) * 0.35)); q['twist' + s].identity(); q['hand' + s].identity(); q['thigh' + s].copy(rx(-0.1 + Math.sin(w * 1.7 + o) * 0.42)); q['shin' + s].copy(rx(0.45 + Math.cos(w * 1.7 + o) * 0.3)); q['foot' + s].copy(rx(0.7)); q['toe' + s].identity(); }); }
    if (mv === 'fall') { q.thighL.premultiply(rx(-0.65)); q.shinL.multiply(rx(0.95)); q.thighR.premultiply(rx(0.12)); q.shinR.multiply(rx(0.75)); q.footL.multiply(rx(0.3)); q.footR.multiply(rx(0.45)); q.armL.multiply(rz(0.75)); q.armR.multiply(rz(-0.75)); q.foreL.multiply(rx(-0.6)); q.foreR.multiply(rx(-0.6)); q.spine.multiply(rx(0.12)); }
    const aiming = mv === 'aim' && st.gun, W = !low && !this.shot && (aiming || st.gun || seated || mv === 'phone' || mv === 'text' || mv === 'hands' || mv === 'cower'); if (W) this.arms(st, mv, aiming, T, dt); else this.fist = this.punch > 0 || st.guard ? 1 : 0;
    // 4. settle into the new pose from the old one
    key = this.shot ? this.shot.name : key + (st.gun ? (aiming ? '+aim' : '+' + st.gun) : ''); if (key !== this.key && this.key !== 'rise') { if (this.key) { for (const n of BONES) this.from[n].copy(this.b[n].quaternion); this.fromHip.copy(this.b.hips.position); this.mix = 0; this.mixT = aiming ? 0.14 : /drive|sit/.test(key + this.key) ? 0.01 : this.key.startsWith('up') ? 0.4 : this.shot ? 0.35 : this.key === 'fall' ? 0.12 : 0.26; } } this.key = key; this.rising = this.shot && key.startsWith('up'); this.mix = Math.min(1, this.mix + dt / this.mixT);
    const k = this.mix, e = k * k * (3 - 2 * k), B = this.b; for (const n of names) { const o = B[n].quaternion; o.copy(q[n]); if (k < 1) o.slerpQuaternions(this.from[n], q[n], e); }
    // 5. hips height: whichever foot is lowest stands on the floor
    const hip = B.hips.position; if (seated) { hip.set(0, 0.52 / this.size, 0); this.legTo('L', v1.set(0.11, 0.17, 0.58), 0.25); this.legTo('R', v1.set(-0.11, mv === 'drive' ? 0.17 : 0.17, mv === 'drive' ? 0.6 : 0.56), mv === 'drive' ? 0.25 - (st.throttle || 0) * 0.3 : 0.2); if (mv === 'sit') { this.legTo('L', v1.set(0.13, 0.09, 0.4), 0); this.legTo('R', v1.set(-0.13, 0.09, 0.42), 0); } }
    else if (mv === 'swim') hip.set(0, lerp(0.33, 0.66, sat(sp)), 0); else if (mv === 'fall') hip.set(0, P.J.hips.y * 0.98, 0);
    else {
      let lowY = 1e9; for (const s of SIDES) { q1.copy(B.hips.quaternion).multiply(B['thigh' + s].quaternion); v1.copy(B['thigh' + s].position).applyQuaternion(B.hips.quaternion).addScaledVector(v2.set(0, -1, 0).applyQuaternion(q1), this.l1); q1.multiply(B['shin' + s].quaternion); v1.addScaledVector(v2.set(0, -1, 0).applyQuaternion(q1), this.l2); q1.multiply(B['foot' + s].quaternion); v2.set(0, -this.heel, -0.045).applyQuaternion(q1); lowY = Math.min(lowY, v1.y + v2.y); v2.copy(B['toe' + s].position).applyQuaternion(q1).add(v1); q1.multiply(B['toe' + s].quaternion); v3.set(0, -this.ball, 0.02).applyQuaternion(q1); lowY = Math.min(lowY, v2.y + v3.y); v3.set(0, -this.ball, 0.075).applyQuaternion(q1); lowY = Math.min(lowY, v2.y + v3.y + 0.004); }
      let y = -lowY + (moving ? air * this.leg * (0.35 + 0.65 * this.runK) : 0); if (rootY != null) y = Math.max(-lowY - 0.5, rootY * this.leg + this.hipGap); hip.set(hx, y, hz); const drop = mv === 'cower' ? 0.42 : this.crouch * (moving ? 0.17 : 0.2);
      if (k < 1 && this.rising) hip.lerpVectors(this.fromHip, v1.copy(hip), e); else if (drop > 0.005) this.squat(drop, mv === 'cower');
    }
    if (this.lod < 2 && !free && !this.rising) this.plant(dt, sp); else this.held = null;
    // 6. small things that only matter up close
    if (!low) { const g = st.gun || mv === 'drive' ? 1 : 0, f = this.fist || 0, cr = 0.32 + Math.sin(T * 0.5) * 0.05; for (const s of SIDES) { const e2 = s === 'L' ? -1 : 1, h = s === 'R' ? Math.max(g, f) : Math.max(aiming || st.gun === 'long' ? 0.8 : 0, f); const tight = f && !g ? 1 : 0.76; B['fing' + s].quaternion.copy(rz(e2 * lerp(cr, 1.52 * tight, h))); B['tips' + s].quaternion.copy(rz(e2 * lerp(cr * 1.2, 1.9 * tight, h))); B['thumb' + s].quaternion.setFromAxisAngle(v1.set(0.882, -0.095 * e2, -0.461 * e2), lerp(0.14, 0.78, h)); } }
    if (near) {
      this.blink -= dt; if (this.blink < -0.16) this.blink = 1.6 + Math.random() * 4.5; const bl = this.blink < 0 ? 1 - Math.abs(this.blink + 0.08) / 0.08 : 0; B.lids.quaternion.copy(rx((mv === 'text' ? 0.16 : 0) + bl * 0.62 + this.flinch * 0.35)); if ((this.dart = (this.dart ?? 0) - dt) < 0) { this.dart = 0.5 + Math.random() * 2.2; this.ey = (Math.random() - 0.5) * 0.24; this.ex = (Math.random() - 0.5) * 0.1; } const ey = clamp((this.ey || 0) + this.gazeY * 0.25, -0.4, 0.4); q1.setFromAxisAngle(Y, ey).multiply(rx(this.ex + (mv === 'text' ? 0.2 : 0))); B.eyeL.quaternion.slerp(q1, sat(dt * 25)); B.eyeR.quaternion.copy(B.eyeL.quaternion);
      const say = this.speaking ? Math.max(0, Math.sin(T * 15.5) * 0.5 + Math.sin(T * 9.3 + 1) * 0.45 + 0.25) * (Math.sin(T * 2.3) > -0.75 ? 1 : 0.1) : 0; this.jaw = damp(this.jaw, say, 22, dt); B.jaw.quaternion.copy(rx(this.jaw * 0.13 + (mv === 'cower' ? 0.08 : 0))); if (this.speaking) B.head.quaternion.multiply(rx(this.jaw * 0.02)).multiply(rz(Math.sin(T * 1.3) * 0.03));
    }
    const ph = near && (mv === 'phone' || mv === 'text'); if (ph && !this.phone) { this.phone = phone(); this.phone.position.copy(FORE.R).multiplyScalar(0.105).addScaledVector(PALM.R, 0.034); this.phone.quaternion.copy(this.gunSlot.quaternion).multiply(q1.setFromAxisAngle(X, Math.PI / 2)).multiply(q2.setFromAxisAngle(Y, Math.PI / 2)); b0(this).add(this.phone); } if (this.phone) this.phone.visible = ph;
  }

  /** Hold each foot where it touched down while the body travels over it, then let it catch up in the air. */
  plant(dt, sp) {
    const B = this.b, H = B.hips.quaternion, hip = B.hips.position, r = this.root, h = r.rotation.y, sn = Math.sin(h), cs = Math.cos(h), z = this.size, F = (this.held ??= SIDES.map(() => ({ on: 0, x: 0, z: 0, ox: 0, oz: 0 }))), far = Math.min(0.17, 0.09 + sp * 0.016);
    SIDES.forEach((s, i) => {
      const f = F[i], qt = Q().copy(H).multiply(B['thigh' + s].quaternion), qs = Q().copy(qt).multiply(B['shin' + s].quaternion), qf = Q().copy(qs).multiply(B['foot' + s].quaternion), top = V().copy(B['thigh' + s].position).applyQuaternion(H).add(hip), dt1 = V(0, -1, 0).applyQuaternion(qt), ds1 = V(0, -1, 0).applyQuaternion(qs), knee = V().copy(dt1).multiplyScalar(this.l1).add(top), ank = V().copy(ds1).multiplyScalar(this.l2).add(knee);
      const heel = V(0, -this.heel, -0.045).applyQuaternion(qf).add(ank), ball = V().copy(B['toe' + s].position); ball.y -= this.ball; ball.applyQuaternion(qf).add(ank); const lim = f.on ? 0.03 : 0.013, on = ball.y < lim ? 2 : heel.y < lim ? 1 : 0, P = on === 1 ? heel : ball, wx = r.position.x + (P.x * cs + P.z * sn) * z, wz = r.position.z + (P.z * cs - P.x * sn) * z;
      if (on) { if (f.on !== on) { f.on = on; f.x = wx + f.ox; f.z = wz + f.oz; } f.ox = f.x - wx; f.oz = f.z - wz; const l = Math.hypot(f.ox, f.oz); if (l > 0.6) { f.x = wx; f.z = wz; f.ox = f.oz = 0; } else if (l > far) { f.ox *= far / l; f.oz *= far / l; f.x = wx + f.ox; f.z = wz + f.oz; } } else { f.on = 0; const k = Math.exp(-dt * (10 + sp * 1.5)); f.ox *= k; f.oz *= k; }
      const ox = (f.ox * cs - f.oz * sn) / z, oz = (f.oz * cs + f.ox * sn) / z; if (Math.abs(ox) + Math.abs(oz) < 0.002) return;
      const d = V(ank.x + ox, ank.y, ank.z + oz).sub(top), D = clamp(d.length(), 0.2, this.l1 + this.l2 - 0.002); d.normalize(); const pole = V().copy(dt1); pole.addScaledVector(d, -pole.dot(d)); if (pole.lengthSq() < 1e-5) pole.set(sn * 0, 0, 1).addScaledVector(d, -d.z); pole.normalize(); const c = clamp((this.l1 ** 2 + D * D - this.l2 ** 2) / (2 * this.l1 * D), -1, 1), K = V().copy(d).multiplyScalar(this.l1 * c).addScaledVector(pole, this.l1 * Math.sqrt(1 - c * c)), L = V().copy(d).multiplyScalar(D).sub(K).normalize(); K.normalize();
      qt.premultiply(q1.setFromUnitVectors(dt1, K)); qs.premultiply(q1.setFromUnitVectors(ds1, L)); B['thigh' + s].quaternion.copy(H).invert().multiply(qt); B['shin' + s].quaternion.copy(qt).invert().multiply(qs); B['foot' + s].quaternion.copy(qs).invert().multiply(qf);
    });
  }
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
    if (aiming) { const long = st.gun === 'long', pit = st.pitch || 0; turn = long ? -0.5 : -0.08; // square the chest to the target whatever the hips are doing
      const f = V(0, 0, 1).applyQuaternion(Wc), yaw = Math.atan2(f.x, f.z), pt = Math.asin(clamp(-f.y, -1, 1)); q1.setFromAxisAngle(Y, (turn - yaw) * 0.92); Wc.premultiply(q1); q2.setFromAxisAngle(X, clamp(-pit * 0.45 - pt * 0.5, -0.4, 0.4)); Wc.premultiply(q2); q3.copy(Wh).multiply(q.spine).invert(); q.chest.copy(q3).multiply(Wc); q1.setFromAxisAngle(Y, 0); q3.copy(Wc).invert(); q1.setFromEuler(new THREE.Euler(-pit * 0.7, 0, long ? 0.1 : 0)); q.neck.copy(q3).multiply(q1).slerp(Q(), 0.45); q.head.copy(q.neck).invert().multiply(q3).multiply(q1); q.clavL.identity(); q.clavR.identity(); }
    // everything below is measured from the point between the shoulders
    const base = V().copy(J.chest).sub(J.spine).applyQuaternion(Q().copy(Wh).multiply(q.spine)), sh = {}, mid = V(); for (const s of SIDES) { const Wcl = Q().copy(Wc).multiply(q['clav' + s]); sh[s] = V().copy(J['clav' + s]).sub(J.chest).applyQuaternion(Wc).add(V().copy(J['arm' + s]).sub(J['clav' + s]).applyQuaternion(Wcl)).add(base); sh['q' + s] = Wcl; mid.addScaledVector(sh[s], 0.5); }
    const to = (s, p, dir, palm, pole) => this.armTo(s, sh[s], sh['q' + s], p, dir, palm, pole); this.fist = 0;
    if (aiming || st.gun) {
      const long = st.gun === 'long', pit = st.pitch || 0, rc = this.recoil, rl = st.reload || 0, sway = V(Math.sin(T * 1.1) * 0.004, Math.sin(T * 1.7) * 0.004, 0); let aim, r;
      if (aiming && !rl) { aim = V(0, Math.sin(pit + rc * 0.1), Math.cos(pit + rc * 0.1)); r = long ? V(-0.085, -0.075, 0.235 - rc * 0.045) : V(-0.005, 0.045, 0.47 - rc * 0.05); const y = r.y, z = r.z; r.y = y * Math.cos(pit) + z * Math.sin(pit); r.z = z * Math.cos(pit) - y * Math.sin(pit); r.add(mid).add(sway); }
      else if (long || rl) { aim = rl ? V(0.35, 0.35, 0.85).normalize() : V(0.7, -0.3, 0.64).normalize(); r = V(long ? -0.17 : -0.09, rl ? -0.2 : -0.27, long ? 0.17 : 0.3).add(mid).add(sway); }
      else { this.fist = 0; return this.trail(q); }
      const up = V(0, 1, 0).addScaledVector(aim, -aim.y).normalize(), right = V().crossVectors(aim, up); to('R', V().copy(r).addScaledVector(aim, -0.082).addScaledVector(up, long ? -0.012 : -0.012).addScaledVector(right, 0.03), aim, V().copy(right).negate(), long ? V(-0.75, -1, -0.15) : V(-0.45, -1, 0));
      if (rl) { const u = Math.sin(sat(rl * 1.15) * Math.PI * 2 - 0.6) * 0.5 + 0.5, hold = V().copy(r).addScaledVector(up, -0.12).addScaledVector(aim, 0.06), belt = V(0.17, -0.44, 0.1).add(mid); hold.lerp(belt, u); to('L', hold, V(-0.6, 0.35, 0.6), V(-0.3, 0.7, -0.6), V(0.8, -1, -0.2)); }
      else if (long) { const g = V().copy(r).addScaledVector(aim, aiming ? 0.3 : 0.25).addScaledVector(up, -0.045).addScaledVector(right, -0.02), d = V().copy(aim).multiplyScalar(0.55).addScaledVector(right, 0.75).addScaledVector(up, 0.25).normalize(); g.addScaledVector(d, -0.085); to('L', g, d, V().copy(up).addScaledVector(right, 0.2), V(0.7, -1, -0.1)); }
      else { const d = V().copy(aim).multiplyScalar(0.8).addScaledVector(right, 0.55).addScaledVector(up, 0.12).normalize(), g = V().copy(r).addScaledVector(right, -0.018).addScaledVector(up, -0.04).addScaledVector(d, -0.085); to('L', g, d, V().copy(right).addScaledVector(up, 0.25), V(0.6, -1, 0)); }
    } else if (mv === 'drive') {
      const a = (st.steer || 0) * 0.9, c = V(0, -0.3, 0.39).add(mid), n = V(0, 0.42, -0.9), ux = V(1, 0, 0), uy = V().crossVectors(n, ux).normalize().negate(); if (uy.y < 0) uy.negate(); for (const s of SIDES) { if (s === 'R' && st.aimYaw != null) { const y = st.aimYaw, d = V(Math.sin(y), 0.03, Math.cos(y)); to('R', V().copy(sh.R).addScaledVector(d, 0.5), d, V(Math.cos(y), 0, -Math.sin(y)), V(-0.3, -1, -0.2)); this.fist = 1; continue; } const h = (s === 'L' ? 0.32 : Math.PI - 0.32) - a, p = V().copy(c).addScaledVector(ux, Math.cos(h) * 0.175).addScaledVector(uy, Math.sin(h) * 0.175), t = V().copy(uy).multiplyScalar(Math.cos(h)).addScaledVector(ux, -Math.sin(h)).multiplyScalar(s === 'L' ? 1 : -1), d = V(0, 0.25, 0.8).addScaledVector(t, 0.45).normalize(); to(s, p.addScaledVector(d, -0.07), d, V().copy(n).negate(), V(s === 'L' ? 0.55 : -0.55, -1, -0.05)); } this.fist = 1;
    } else if (mv === 'sit') for (const s of SIDES) { const e = s === 'L' ? 1 : -1; to(s, V(e * 0.12, -0.43, 0.27).add(mid), V(-e * 0.15, -0.25, 1), V(0, -1, -0.2), V(e, -0.6, -0.5)); }
    else if (mv === 'phone') { const hd = V().copy(J.head).sub(J.neck).applyQuaternion(Q().copy(Wc).multiply(q.neck)).add(V().copy(J.neck).sub(J.chest).applyQuaternion(Wc)).add(base); to('R', V(-0.115, 0.0, 0.055).add(hd), V(0.12, 0.96, 0.18), V(1, -0.05, -0.1), V(-0.6, -1, 0.35)); }
    else if (mv === 'text') { to('R', V(-0.07, -0.25, 0.25).add(mid), V(0.35, 0.5, 0.75), V(0.15, 0.75, -0.65), V(-0.5, -1, -0.1)); to('L', V(0.1, -0.26, 0.25).add(mid), V(-0.45, 0.4, 0.7), V(-0.1, 0.8, -0.6), V(0.5, -1, -0.1)); }
    else if (mv === 'hands') for (const s of SIDES) { const e = s === 'L' ? 1 : -1; to(s, V(e * (0.17 + Math.sin(T * 1.3) * 0.006), 0.29, 0.1).add(sh[s]), V(e * 0.12, 1, 0.05), V(-e * 0.15, 0, 1), V(e * 1, -0.5, -0.1)); }
    else if (mv === 'cower') { const top = V().copy(J.top).sub(J.chest).multiplyScalar(0.92).applyQuaternion(Q().copy(Wc).multiply(q.neck).slerp(Wc, 0.3)).add(base); for (const s of SIDES) { const e = s === 'L' ? 1 : -1; to(s, V(e * 0.115, 0.02, 0.09).add(top), V(-e * 0.65, 0.35, -0.6), V(-e * 0.5, -0.8, 0), V(e * 0.7, -0.6, 0.8)); } }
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
const b0 = (p) => p.b.handR;
export { BONES, LOOKS, randomLook };

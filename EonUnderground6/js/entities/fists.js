// Fist fighting. The stance and the punches are written out by hand, the way a boxer is taught them, instead of being
// played from a recording: lead foot and rear foot have their own places on the floor, the knees point where the toes point,
// a punch starts from the floor (hips, then shoulders, then the arm) and the fist goes to the other man's head, wherever it is.
import * as THREE from 'three';
import { clamp, damp, lerp, smooth } from '../core/util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1), SIDES = ['L', 'R'];
/** Where the shoes stand: sideways, forwards, turned out, heel raised. The left foot leads. */
export const STANCE = { L: { x: 0.112, z: 0.2, yaw: -0.1, heel: 0 }, R: { x: -0.128, z: -0.225, yaw: -0.66, heel: 0.2 } };
const HIP = -0.36, CHEST = -0.52, SINK = 0.05;

// Curves: [time, value, how to get there]. 0 eases in and out, 1 gathers speed until it arrives (a blow), 2 arrives gently.
const at = (k, t) => { if (!k) return 0; if (t <= k[0][0]) return k[0][1]; for (let i = 1; i < k.length; i++) if (t < k[i][0]) { const a = k[i - 1], b = k[i], u = (t - a[0]) / (b[0] - a[0]), m = b[2] || 0; return a[1] + (b[1] - a[1]) * (m === 1 ? u ** 1.7 : m === 2 ? 1 - (1 - u) ** 2 : u * u * (3 - 2 * u)); } return k[k.length - 1][1]; };
/** Every punch lands 0.2 seconds in. hip, chest: turn; lean, side; sink: bend of the knees; fwd: weight onto the front foot. */
export const HIT = 0.2;
const PUNCH = {
  jab: { arm: 'L', dur: 0.47, gap: 0.96, hip: [[0, 0], [0.07, 0.05], [HIT, -0.2, 1], [0.27, -0.17], [0.47, 0]], chest: [[0, 0], [0.07, 0.06], [HIT, -0.4, 1], [0.27, -0.34], [0.47, 0]], lean: [[0, 0], [HIT, 0.05, 1], [0.47, 0]], fwd: [[0, 0], [0.05, -0.01], [HIT, 0.06, 1], [0.27, 0.05], [0.47, 0]], heelR: [[0, 0], [HIT, 0.14, 1], [0.46, 0]], sink: [[0, 0], [HIT, 0.012], [0.47, 0]] },
  cross: { arm: 'R', dur: 0.56, gap: 0.92, hip: [[0, 0], [0.06, -0.07], [0.19, 0.6, 1], [0.27, 0.58], [0.56, 0]], chest: [[0, 0], [0.07, -0.1], [HIT, 0.96, 1], [0.27, 0.92], [0.56, 0]], lean: [[0, 0], [HIT, 0.1, 1], [0.27, 0.09], [0.56, 0]], side: [[0, 0], [HIT, 0.06], [0.56, 0]], fwd: [[0, 0], [0.06, -0.015], [HIT, 0.085, 1], [0.28, 0.08], [0.56, 0]], turnR: [[0, 0], [0.03, 0], [0.19, 0.62, 1], [0.3, 0.6], [0.54, 0]], heelR: [[0, 0], [0.19, 0.42, 1], [0.3, 0.38], [0.54, 0]], sink: [[0, 0], [HIT, 0.03], [0.56, 0]] },
  hook: { arm: 'L', dur: 0.58, gap: 0.84, hip: [[0, 0], [0.09, 0.2], [HIT, -0.38, 1], [0.27, -0.5, 2], [0.58, 0]], chest: [[0, 0], [0.09, 0.3], [HIT, -0.46, 1], [0.28, -0.68, 2], [0.58, 0]], lean: [[0, 0], [0.09, 0.06], [HIT, 0.03], [0.58, 0]], side: [[0, 0], [0.09, 0.08], [HIT, -0.05], [0.58, 0]], fwd: [[0, 0], [0.09, 0.035], [HIT, 0.02], [0.58, 0]], turnL: [[0, 0], [0.06, 0], [0.21, -0.55, 1], [0.32, -0.55], [0.56, 0]], heelL: [[0, 0], [0.06, 0], [0.21, 0.3, 1], [0.32, 0.28], [0.56, 0]], sink: [[0, 0], [0.09, 0.035], [HIT, 0.015], [0.58, 0]] },
  upper: { arm: 'R', dur: 0.6, gap: 0.8, hip: [[0, 0], [0.1, -0.12], [HIT, 0.46, 1], [0.28, 0.5, 2], [0.6, 0]], chest: [[0, 0], [0.1, -0.2], [HIT, 0.62, 1], [0.28, 0.7, 2], [0.6, 0]], lean: [[0, 0], [0.1, 0.15], [HIT, 0.02, 1], [0.28, -0.05], [0.6, 0]], side: [[0, 0], [0.1, -0.1], [HIT, 0.03], [0.6, 0]], fwd: [[0, 0], [0.1, -0.01], [HIT, 0.06, 1], [0.6, 0]], turnR: [[0, 0], [0.08, 0], [HIT, 0.5, 1], [0.32, 0.48], [0.58, 0]], heelR: [[0, 0], [0.08, 0], [HIT, 0.42, 1], [0.32, 0.36], [0.58, 0]], sink: [[0, 0], [0.1, 0.085], [HIT, 0, 1], [0.6, 0]] },
};
export const ORDER = ['jab', 'cross', 'hook', 'upper'], CH = ['hip', 'chest', 'lean', 'side', 'fwd', 'sink', 'turnL', 'turnR', 'heelL', 'heelR'];
/** How close you want to be for each punch. */
export const gapFor = (k) => PUNCH[k]?.gap ?? 0.88;

/** Everything a fighter needs to remember between frames. */
export class Fists {
  constructor() { this.k = 0; this.t = 9; this.kind = 'jab'; this.n = -1; this.last = -9; this.foe = null; this.now = {}; this.from = {}; for (const c of CH) this.now[c] = this.from[c] = 0; this.fist = { L: V(), R: V() }; this.was = { L: V(), R: V() }; this.aim = V(0, 0, 0.8); this.legs = 0; this.beat = Math.random() * 6; this.fresh = true; }
  get busy() { return this.t < (PUNCH[this.kind]?.dur || 0); }
  /** Throw the next punch of the combination; a pause starts it again from the jab. */
  start(foe, T, kind = null) {
    this.n = T - this.last > 1.1 ? 0 : (this.n + 1) % 4; this.last = T; this.kind = kind || ORDER[this.n]; this.foe = foe || null; this.t = 0; for (const c of CH) this.from[c] = this.now[c]; for (const s of SIDES) this.was[s].copy(this.fist[s]); return this.kind;
  }
  /** Work out this moment's stance. Returns the turn of the hips and how strongly the fight owns the legs. */
  step(dt, want, go) {
    this.k = damp(this.k, want ? 1 : 0, want ? 15 : 7, dt); if (!want && this.k < 0.004) { this.k = 0; this.legs = 0; this.fresh = true; for (const c of CH) this.now[c] = 0; return 0; }
    this.t += dt; this.beat += dt; const P = PUNCH[this.kind], t = this.t, on = t < P.dur, b = 1 - smooth(0, 0.12, t); for (const c of CH) { const w = on ? at(P[c], t) : 0; this.now[c] = on ? w + this.from[c] * b : damp(this.now[c], 0, 14, dt); }
    this.legs = this.k * (1 - go) ** 2; return this.legs;
  }
  /** Bend the spine, bring the hands up, send the fist. q: the pose so far, hip: where the hips will be. */
  pose(q, person, go, T) {
    const n = this.now, k = this.k, J = person.P.J, legs = this.legs, b = Math.sin(this.beat * 7.2), sway = Math.sin(this.beat * 3.6) * 0.03;
    // hips
    q0.setFromAxisAngle(Y, HIP + n.hip + sway * 0.6); q0.multiply(q1.setFromAxisAngle(X, 0.05 + n.lean * 0.45)); q.hips.slerp(q0, legs); const H = q.hips;
    // chest, measured against the floor so the shoulders do what the punch needs whatever the legs are doing
    const cy = lerp(CHEST, CHEST * 0.8, go) + n.chest * lerp(1, 0.75, go) + sway; Wc.setFromAxisAngle(Y, cy).multiply(q1.setFromAxisAngle(Z, -n.side)).multiply(q1.setFromAxisAngle(X, 0.13 + n.lean + b * 0.006)); mid.copy(H).slerp(Wc, 0.5);
    q1.copy(H).invert().multiply(mid); q.spine.slerp(q1, k); mid.copy(H).multiply(q.spine); q1.copy(mid).invert().multiply(Wc); q.chest.slerp(q1, k); Wc.copy(mid).multiply(q.chest);
    // chin down, eyes on him
    hd.setFromAxisAngle(Y, cy * 0.14).multiply(q1.setFromAxisAngle(X, 0.16 + n.lean * 0.25)); nk.copy(Wc).slerp(hd, 0.5); q1.copy(Wc).invert().multiply(nk); q.neck.slerp(q1, k); nk.copy(Wc).multiply(q.neck); q1.copy(nk).invert().multiply(hd); q.head.slerp(q1, k); for (const s of SIDES) q['clav' + s].slerp(I, k);
    // shoulders, in the body's own space
    hipP.set(-0.006, J.hips.y - (SINK + n.sink) * person.leg, n.fwd - 0.012); const sp = v1.copy(J.spine).sub(J.hips).applyQuaternion(H).add(hipP), ch = v2.copy(J.chest).sub(J.spine).applyQuaternion(mid).add(sp), nb = v3.copy(J.neck).sub(J.chest).applyQuaternion(Wc).add(ch), head = hp.copy(J.head).sub(J.neck).applyQuaternion(nk).add(nb);
    for (const s of SIDES) { S[s].copy(J['clav' + s]).sub(J.chest).applyQuaternion(Wc).add(ch); Wcl[s].copy(Wc).multiply(q['clav' + s]); S[s].add(v4.copy(J['arm' + s]).sub(J['clav' + s]).applyQuaternion(Wcl[s])); }
    // where the head of the other man is, seen from here
    const P = PUNCH[this.kind], t = this.t, on = t < P.dur, arm = P.arm, reach = person.a1 + person.a2 + 0.07; if (on) { const f = this.foe; if (f?.person?.b && !f.gone) { f.person.b.head.getWorldPosition(aim); aim.y += 0.035 * f.person.size; aim.sub(person.root.position).applyQuaternion(q1.setFromAxisAngle(Y, -person.root.rotation.y)).divideScalar(person.size); aim.z -= 0.085; if (this.kind === 'upper') aim.y -= 0.085; if (this.kind === 'hook') { aim.x += 0.075; aim.z += 0.05; } } else aim.set(0.01, head.y + 0.03, S[arm].z + reach); v4.copy(aim).sub(S[arm]); if (v4.z < 0.25) v4.z = 0.25; v4.setLength(Math.min(v4.length(), reach * (arm === 'L' && this.kind === 'hook' ? 0.86 : 0.985))); aim.copy(S[arm]).add(v4); this.aim.lerp(aim, t < 0.12 ? 1 : 0.35); }
    for (const s of SIDES) {
      const e = s === 'L' ? 1 : -1, F = this.fist[s]; g.set(s === 'L' ? 0.105 : -0.078, (s === 'L' ? -0.035 : -0.05) + b * 0.004 * e, s === 'L' ? 0.285 : 0.15).add(head); dir.set(s === 'L' ? -0.2 : 0.1, 0.82, s === 'L' ? 0.52 : 0.42); palm.set(-e * 0.95, 0.05, -0.25); pole.set(e * 0.34, -1, s === 'L' ? 0 : -0.18);
      if (on && s === arm) {
        const A = this.aim; let k1 = 0, turn = 0;
        if (this.kind === 'jab' || this.kind === 'cross') { const u = at(s === 'L' ? EX.jab : EX.cross, t); if (u < 0) p.copy(g).addScaledVector(Z, u * 0.5).addScaledVector(Y, u * 0.12); else p.lerpVectors(g, A, u); k1 = smooth(0.15, 0.8, u); turn = k1; p.y += Math.sin(Math.PI * clamp(u, 0, 1)) * 0.012; v4.copy(A).sub(S[s]).normalize(); dir.lerp(v4, k1).normalize(); palm.lerp(v5.set(0, -1, 0), turn); pole.lerp(v5.set(e * 0.55, -0.85, 0), k1); }
        else if (this.kind === 'hook') { path(HOOK, t, g, A, p); k1 = smooth(0.04, 0.13, t) * (1 - smooth(0.33, 0.52, t)); v4.set(lerp(0.1, -0.92, smooth(0.09, 0.2, t)), 0.02, lerp(0.95, 0.42, smooth(0.09, 0.2, t))); dir.lerp(v4, k1).normalize(); palm.lerp(v5.set(-0.25, -0.75, -0.6), k1); pole.lerp(v5.set(1, 0.12, -0.35), k1); }
        else { path(UPPER, t, g, A, p); k1 = smooth(0.03, 0.12, t) * (1 - smooth(0.36, 0.56, t)); v4.set(0.12, 0.93, 0.36); dir.lerp(v4, k1).normalize(); palm.lerp(v5.set(0.1, 0.25, -1), k1); pole.lerp(v5.set(-0.4, -1, -0.35), k1); }
      } else p.copy(g);
      const w = on ? 1 - smooth(0, 0.1, t) : 0; if (w > 0 && !this.fresh) p.lerp(this.was[s], w * (s === arm ? 0.8 : 1)); F.copy(p); wr.copy(p).addScaledVector(dir, -0.085); for (const b2 of ['arm', 'fore', 'twist', 'hand']) old[b2].copy(q[b2 + s]); person.armTo(s, S[s], Wcl[s], wr, dir, palm, pole); if (k < 0.999) for (const b2 of ['arm', 'fore', 'twist', 'hand']) { q1.copy(q[b2 + s]); q[b2 + s].copy(old[b2]).slerp(q1, k); }
    }
    this.fresh = false; void T;
  }
  /** Shoes: where each one stands, and how far it turns on its ball. */
  shoe(i, f, person, qs) { const s = SIDES[i], o = STANCE[s], w = this.legs, n = this.now, wide = person.P.J['thigh' + s].x / 0.09 * (i ? -1 : 1); f.T.lerp(v1.set(o.x * lerp(1, Math.abs(wide), 0.4), 0, o.z), w); qs.setFromAxisAngle(Y, o.yaw).multiply(q1.setFromAxisAngle(X, o.heel)); f.w.slerp(qs, w); f.toe.slerp(q1.setFromAxisAngle(X, -o.heel), w); f.c = lerp(f.c, 1, w); f.piv = n['turn' + s] * w; f.hl = Math.max(0, n['heel' + s]) * w; }
  /** Where the hips sit over the stance. */
  hips(hip, person) { const n = this.now, w = this.legs; hip.lerp(v1.set(-0.006 + Math.sin(this.beat * 3.6) * 0.008 + n.hip * 0.02, person.P.J.hips.y - (SINK + n.sink) * person.leg + Math.sin(this.beat * 7.2) * 0.0045, n.fwd - 0.012 + Math.sin(this.beat * 3.6 + 1) * 0.01), w); }
  /** Knees point between the toes and the hips. */
  knee(i, footYaw, out) { const y = lerp(footYaw, HIP + this.now.hip, 0.38) + (i ? -0.07 : 0.07); return out.set(Math.sin(y), 0, Math.cos(y)); }
}
const EX = { jab: [[0, 0], [0.055, -0.08], [HIT, 1, 1], [0.235, 0.98], [0.42, 0]], cross: [[0, 0], [0.065, -0.1], [HIT, 1, 1], [0.24, 0.98], [0.47, 0]] };
// paths of the two punches that travel in a curve: [time, sideways, up, forward, share of the way to the target]
const HOOK = [[0, 0, 0, 0, 0], [0.1, 0.2, -0.03, -0.02, 0.2], [HIT, 0, 0, 0, 1], [0.27, -0.13, 0, -0.03, 0.96], [0.4, 0, 0.0, 0, 0.35], [0.54, 0, 0, 0, 0]], UPPER = [[0, 0, 0, 0, 0], [0.1, -0.04, -0.36, -0.02, 0.1], [HIT, 0, 0, 0, 1], [0.27, 0.02, 0.1, -0.05, 0.96], [0.42, 0, 0.02, 0, 0.35], [0.57, 0, 0, 0, 0]];
const kp = (P, i, g, A, o) => { const k = P[clamp(i, 0, P.length - 1)]; return o.lerpVectors(g, A, k[4]).add(tmp.set(k[1], k[2], k[3])); };
const path = (P, t, g, A, out) => { let i = 0; while (i < P.length - 2 && t > P[i + 1][0]) i++; const a = P[i], b = P[i + 1]; let u = clamp((t - a[0]) / (b[0] - a[0]), 0, 1); if (b[0] === HIT) u = u ** 1.35; kp(P, i - 1, g, A, c0); kp(P, i, g, A, c1); kp(P, i + 1, g, A, c2); kp(P, i + 2, g, A, c3); const u2 = u * u, u3 = u2 * u, h1 = 2 * u3 - 3 * u2 + 1, h2 = -2 * u3 + 3 * u2, h3 = u3 - 2 * u2 + u, h4 = u3 - u2; return out.set(0, 0, 0).addScaledVector(c1, h1).addScaledVector(c2, h2).addScaledVector(c2, h3 * 0.42).addScaledVector(c0, -h3 * 0.42).addScaledVector(c3, h4 * 0.42).addScaledVector(c1, -h4 * 0.42); };
const I = Q(), q0 = Q(), q1 = Q(), Wc = Q(), mid = Q(), hd = Q(), nk = Q(), S = { L: V(), R: V() }, Wcl = { L: Q(), R: Q() }, old = { arm: Q(), fore: Q(), twist: Q(), hand: Q() }, v1 = V(), v2 = V(), v3 = V(), v4 = V(), v5 = V(), hp = V(), hipP = V(), aim = V(), g = V(), p = V(), wr = V(), dir = V(), palm = V(), pole = V(), c0 = V(), c1 = V(), c2 = V(), c3 = V(), tmp = V();

// ---- footwork and blows, shared by the player and everyone else ----
/** Move somebody a short way over the next moment: a step in, or being knocked back. Their feet follow by themselves. */
export function slide(o, x, z, time = 0.17) { o.sliding = { x, z, t: 0, T: time }; }
export function slideStep(o, dt) { const s = o.sliding; if (!s) return; const a = 1 - (1 - s.t / s.T) ** 2; s.t = Math.min(s.T, s.t + dt); const k = 1 - (1 - s.t / s.T) ** 2 - a; o.pos.x += s.x * k; o.pos.z += s.z * k; if (s.t >= s.T) o.sliding = null; }
/** Close the distance for a punch, or make room for it. */
export function closeIn(o, foe, kind) { const dx = foe.pos.x - o.pos.x, dz = foe.pos.z - o.pos.z, d = Math.hypot(dx, dz) || 1, m = clamp(d - gapFor(kind), -0.2, 0.62); if (Math.abs(m) > 0.03) slide(o, (dx / d) * m, (dz / d) * m, 0.18); }
const BLOW = { jab: [0.75, 0, 0.6, 0], cross: [1, 0.15, 1.05, 0.1], hook: [0.25, -1.05, 1.1, 0], upper: [0.4, 0, 1, 1] }; // forwards, across, strength, upwards
/** A punch arrives: the head goes the way it was hit and the body gives ground. */
export function land(from, to, kind) {
  const [f, a, k, up] = BLOW[kind] || BLOW.jab, h = from.heading, sn = Math.sin(h), cs = Math.cos(h), wx = sn * f + cs * a, wz = cs * f - sn * a, c = Math.cos(to.heading), s = Math.sin(to.heading); to.blow = [wx * c - wz * s, wx * s + wz * c, k, up]; if (!to.vehicle) slide(to, sn * 0.15 * k + cs * a * 0.05, cs * 0.15 * k - sn * a * 0.05, 0.2);
}
/** Which way a blow pushes, for anything that is not a punch. */
export function jolt(o, dir, n) { const b = o.blow; o.blow = null; if (b) return o.person.hit(...b); if (!dir) return o.person.hit((Math.random() - 0.5) * 1.2, -0.6, 0.7); const c = Math.cos(o.heading), s = Math.sin(o.heading), l = Math.hypot(dir.x, dir.z) || 1; o.person.hit((dir.x * c - dir.z * s) / l, (dir.x * s + dir.z * c) / l, clamp(n / 28, 0.35, 1)); }

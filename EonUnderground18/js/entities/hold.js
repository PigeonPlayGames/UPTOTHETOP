// Hands that hold things. Every item sits in the hand the way it would in life: the fingers close until they touch it, the
// arm is worked out from where the cup or the phone has to be, and the head, back and mouth join in. Small scripts put these
// together into a sip, a bite, a look at a phone, or handing something over.
import * as THREE from 'three';
import { Item, morsel } from './items.js';
import { S as SH } from './face.js';
import { clamp, lerp, sat, smooth, damp, rand } from '../core/util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), SIDES = ['L', 'R'], UP = V(0, 1, 0), X = V(1, 0, 0), Z = V(0, 0, 1), ONE = V(1, 1, 1);
const m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), q1 = Q(), q2 = Q(), a = V(), b = V(), c = V(), d = V();
// the hand as it was modelled: along the fingers, out of the palm, and towards the thumb
const FD = { L: V(0.15, -0.2, 0.035).normalize(), R: V(-0.15, -0.2, 0.035).normalize() }, ND = {}, TD = {}, HB = {};
for (const s of SIDES) { const n = V(s === 'L' ? -0.8 : 0.8, -0.6, -0.02); ND[s] = n.addScaledVector(FD[s], -n.dot(FD[s])).normalize(); TD[s] = s === 'R' ? V().crossVectors(FD.R, ND.R) : V().crossVectors(ND.L, FD.L); HB[s] = Q().setFromRotationMatrix(m1.makeBasis(FD[s], ND[s], V().crossVectors(FD[s], ND[s]))).invert(); }
const THUMB = V(0.56, 0.42, 0.71).normalize(); // where a relaxed thumb points: palm, thumb side, fingers
const HAND = 0.116; // knuckles to wrist on the hand all the grips were measured on

/** How far round something of radius r each joint can close before the finger touches it. The numbers are a hand seen from the thumb. */
function wrap(r, p, f) {
  const near = (x0, y0, x1, y1) => { const dx = x1 - x0, dy = y1 - y0, t = clamp(((p - x0) * dx + (f - y0) * dy) / (dx * dx + dy * dy), 0, 1); return Math.hypot(p - x0 - dx * t, f - y0 - dy * t); }, turn = (x, y, w) => [x * Math.cos(w) + y * Math.sin(w), y * Math.cos(w) - x * Math.sin(w)];
  let a1 = 0, a2 = 0, th = 0.86; for (let w = 0; w < 1.45; w += 0.03) { const [x, y] = turn(0.013, 0.036, w); if (near(0, 0.116, x, 0.116 + y) < r + 0.0125) break; a1 = w; } const [x, y] = turn(0.013, 0.036, a1); for (let w = 0; w < 1.5; w += 0.03) { const [u, v] = turn(0.017, 0.05, a1 + w); if (near(x, 0.116 + y, x + u, 0.116 + y + v) < r + 0.0095) break; a2 = w; }
  for (let w = 1.05; w > -0.75; w -= 0.03) { const u = Math.cos(w) * 0.074, v = Math.sin(w) * 0.074; th = w; if (near(0.006, 0.043, 0.006 + u, 0.043 + v) > r + 0.0125) break; } return { a1, a2, th };
}
const fits = new Map();
/** Grip for an item in a hand: where it sits, which way round, and what the fingers do. lift: hold it higher or lower than usual. */
function fit(spec, side, lift = 0) {
  const G = spec.grip, key = spec.name + (typeof G === 'string' ? G : G.wrap.join()) + side + lift; let o = fits.get(key); if (o) return o; const ax = (x, y, turn = 0) => { const B = m1.makeBasis(x, y, V().crossVectors(x, y)); return Q().setFromRotationMatrix(B).multiply(q2.setFromAxisAngle(UP, turn)); }, n = ND[side], t = TD[side], f = FD[side], e = side === 'R' ? 1 : -1, hand = (p, u, v) => V().addScaledVector(n, p).addScaledVector(t, u).addScaledVector(f, v);
  if (G.wrap) { const [r, y, off = 0, sq = 1] = G.wrap, rr = r * lerp(1, sq, 0.5), p = 0.0255 + rr, v = lerp(0.112, 0.094, sat(r / 0.04)), w = wrap(rr, p, v); o = { kind: 'wrap', at: [p + off, 0.005 - y - lift, v], pos: hand(p + off, 0.005 - y - lift, v), q: ax(n, t, off ? 0 : e > 0 ? -1.0 : 1.0 - Math.PI), a1: w.a1, a2: w.a2, th: [Math.cos(w.th), r < 0.028 ? 0.05 : 0.24, Math.sin(w.th)] }; }
  else if (G === 'phone') { const w = -0.16; o = { kind: 'phone', at: [0.0305, 0.004, 0.121], a1: -0.24, a2: 0.02, th: [0.62, -0.28, 0.73] }; o.pos = hand(...o.at); const y = V().copy(f).multiplyScalar(Math.cos(w)).addScaledVector(t, Math.sin(w)), x = V().crossVectors(y, n); o.q = Q().setFromRotationMatrix(m1.makeBasis(x, y, n)); o.tw = w; }
  else if (G === 'flat') { o = { kind: 'phone', at: [spec.name === 'book' ? 0.044 : 0.0275, 0.0, spec.name === 'book' ? 0.142 : 0.15], a1: -0.2, a2: 0.05, th: [0.75, 0.2, 0.62] }; o.pos = hand(...o.at); o.q = Q().setFromRotationMatrix(m1.makeBasis(V().crossVectors(f, n), f, n)); o.tw = 0; }
  else if (G === 'hang') o = { kind: 'hang', at: [0.034, 0, 0.128], pos: hand(0.034, 0, 0.128), q: Q(), a1: 1.3, a2: 1.28, th: [0.62, -0.1, 0.62] };
  else o = { kind: 'pinch', at: [0.082, 0.012, 0.136], pos: hand(0.082, 0.012, 0.136), q: ax(V().copy(f), V().copy(t)), a1: 0.62, a2: 0.4, th: [0.72, -0.04, 0.69] };
  o.th = V(...o.th).normalize(); fits.set(key, o); return o;
}
const OPEN = { a1: 0.12, a2: 0.18, th: THUMB.clone() }, PINCH = { kind: 'pinch', at: [0.082, 0.012, 0.136], a1: 0.62, a2: 0.4, th: V(0.72, -0.04, 0.69).normalize() }, EMPTY = { kind: 'wrap', at: [0.06, 0, 0.1], a1: 0.35, a2: 0.4, th: V(0.7, 0.2, 0.5).normalize() };
/** Where the lips and ears are on each of the cast, measured from the joint at the top of the neck. */
function landmarks(P) {
  if (P.lips) return P; const g = P.lods[0], pos = g.attributes.position.array, J = P.J, ey = (J.eyeL.y + J.eyeR.y) / 2, k = (J.top.y - J.head.y) / 0.21; let z = -1, ear = 0, ez = J.head.z; for (let i = 0; i < pos.length; i += 3) { const x = pos[i], y = pos[i + 1], w = pos[i + 2]; if (Math.abs(x) < 0.012 && y > ey - 0.084 * k && y < ey - 0.055 * k && w > z) z = w; if (Math.abs(y - ey + 0.012) < 0.012 && w > J.head.z - 0.02 && w < J.eyeL.z - 0.045 && Math.abs(x) > ear && Math.abs(x) < 0.105) { ear = Math.abs(x); ez = w; } }
  if (z < 0) z = J.eyeL.z + 0.02; P.lips = V(0, ey - 0.0705 * k, z).sub(J.head); P.ear = V(-Math.max(0.07, Math.min(0.088, ear)), ey - 0.018 * k, clamp(ez, J.head.z, J.eyeL.z - 0.06)).sub(J.head); P.sight = V(0, ey, J.eyeL.z).sub(J.head); return P;
}

/** One hand: what is in it, what it is doing, and the move it is in the middle of. */
class Slot { constructor(s) { Object.assign(this, { side: s, e: s === 'R' ? 1 : -1, item: null, fit: null, goal: null, o: {}, u: 1, dur: 0.5, k: 0, grasp: 0, close: 0, from: { p: V(), q: Q(), pole: V() }, cur: { p: V(), q: Q(), pole: V(0, -1, 0) }, fresh: true, off: null, offT: 0 }); } }

export class Hold {
  constructor(person) { this.P = person; landmarks(person.P); this.hs = person.P.J.fingR.distanceTo(person.P.J.handR) / HAND; this.s = { L: new Slot('L'), R: new Slot('R') }; this.act = null; this.wait = 0; this.tip = 0; this.tipTo = 0; this.lean = 0; this.need = 0; this.nod = 0; this.yaw = 0; this.chew = 0; this.lipsK = 0; this.gape = 0; this.swing = 0; this.swV = 0; this.look = 0; this.ph = null; this.t = Math.random() * 9; this.org = V(); }
  get busy() { return !!this.act; }
  /** Does either hand have anything to do? */
  get on() { const { L, R } = this.s; return !!(L.goal || R.goal || L.k > 0.002 || R.k > 0.002 || L.item || R.item); }
  item(side = null) { return side ? this.s[side].item : this.s.R.item || this.s.L.item; }
  /** The hand something is in, if either has it. */
  side(kind) { return this.s.R.item && (!kind || this.s.R.item.kind === kind) ? 'R' : this.s.L.item && (!kind || this.s.L.item.kind === kind) ? 'L' : null; }
  free() { const p = this.ph?.side; return !this.s.R.item && p !== 'R' ? 'R' : !this.s.L.item && p !== 'L' ? 'L' : null; }
  /** Get the fingers in the right shape for something before touching it. */
  ready(side, item) { const h = this.s[side]; if (!h.item) h.fit = fit(item.spec, side); }
  /** Stop holding something without moving it, because another hand has it now. */
  pass(side) { const h = this.s[side], i = h.item; h.item = null; h.close = 0; h.off = null; return i; }

  // ---- taking hold and letting go -----------------------------------------------------------------------------
  /** Put an item in a hand. If it is already somewhere in the world it eases from there into the fingers. */
  take(item, side = item.spec.side || 'R', { goal = 'rest', dur = 0.6, lift = 0, snap = false } = {}) {
    const h = this.s[side], G = item.group, bone = this.P.b['hand' + side]; if (h.item && h.item !== item) this.drop(side); const loose = G.parent && !snap; if (loose) { G.updateWorldMatrix(true, false); bone.updateWorldMatrix(true, false); m2.copy(bone.matrixWorld).invert().multiply(G.matrixWorld); }
    h.item = item; h.fit = fit(item.spec, side, lift); h.off = null; bone.add(G); G.scale.setScalar(1 / this.P.size); G.position.copy(h.fit.pos).multiplyScalar(this.hs); G.quaternion.copy(h.fit.q); if (loose) { h.off = { p: V(), q: Q() }; m2.decompose(h.off.p, h.off.q, d); h.offT = 1; } item.show(true); if (snap) h.grasp = 1; h.close = 1; if (goal) this.go(side, goal, dur); return item;
  }
  /** Let go. Returns the item, lying where the hand had it, for whoever wants it next. */
  drop(side = this.side()) { const h = side && this.s[side], i = h?.item; if (!i) return null; const w = this.scene(); i.group.updateWorldMatrix(true, false); i.group.matrixWorld.decompose(i.group.position, i.group.quaternion, d); i.group.removeFromParent(); i.group.scale.copy(ONE); w?.add(i.group); h.item = null; h.fit = null; h.close = 0; h.off = null; h.table = null; return i; }
  scene() { let o = this.P.root; while (o.parent) o = o.parent; return o.isScene ? o : null; }
  /** Send a hand somewhere. goal: a name from `aim`, or null to let it hang again. */
  go(side, goal, dur = 0.55, o = {}) { const h = this.s[side]; h.from.p.copy(h.cur.p); h.from.q.copy(h.cur.q); h.from.pole.copy(h.cur.pole); if (h.k < 0.05) h.fresh = true; h.goal = goal; h.o = o; h.u = 0; h.dur = Math.max(0.01, dur); }
  rest(side, dur = 0.6) { this.go(side, this.s[side].item ? 'rest' : null, dur); }

  /** A phone for somebody who needs one: out of the pocket, to the eyes or the ear, and away again. mode: 'look', 'ear' or null. */
  phone(mode, { style = 0, two = false, now = false } = {}) {
    let p = this.ph; if (!mode) { if (p && !p.out) { p.out = true; p.t = p.in ? 0 : 0.42; this.go(p.side, p.in ? null : 'pocket', 0.45); } return; }
    if (p?.out) { p.out = false; p.mode = null; if (!this.s[p.side].item) p = this.ph = null; } if (!p) { const has = this.side('phone'), s = has || this.free(); if (!s) return; p = this.ph = { side: s, item: has ? this.s[s].item : new Item('phone', { style, own: this.P.isCal }), mode, t: 0.28, in: !has, kept: !!has }; if (now) { p.in = false; this.take(p.item, s, { goal: mode, dur: 0.01, snap: true }); this.s[s].k = 1; } else if (has) this.go(s, mode, 0.5); else this.go(s, 'pocket', 0.3); }
    if (!p.in && p.mode !== mode) { p.mode = mode; this.go(p.side, mode, 0.5); } p.want = mode; p.two = two;
  }
  phoneStep(dt) {
    const p = this.ph; if (p) { if (p.in && (p.t -= dt) <= 0) { p.in = false; p.mode = p.want; this.take(p.item, p.side, { goal: p.want, dur: 0.5, snap: true }); this.s[p.side].grasp = 0.5; } else if (p.out && (p.t -= dt) <= 0) { if (p.kept) this.go(p.side, 'rest', 0.5); else { if (this.s[p.side].item === p.item) { this.drop(p.side); this.go(p.side, null, 0.4); } p.item.dispose(); } this.ph = null; } }
    const s = this.side('phone'), o = s && this.s[s === 'R' ? 'L' : 'R'], two = s && this.s[s].goal === 'look' && !o.item && !this.act && this.P.go < 0.1 && (this.ph ? this.ph.two : this.two); if (two && !o.goal) this.go(o.side, 'cradle', 0.6); for (const q of SIDES) if (this.s[q].goal === 'cradle' && !(two && o.side === q)) this.go(q, null, 0.45);
  }

  // ---- scripts ---------------------------------------------------------------------------------------------------
  /** Start a script. Each one hands back the seconds to wait before its next step. */
  run(gen) { this.stop(); this.act = gen; this.wait = 0; return this; }
  stop() { if (this.act) { const g = this.act; this.act = null; g.return?.(); } this.tipTo = 0; this.lipsK = this.gape = 0; this.look = 0; }
  step(dt) {
    this.t += dt; if (this.act) { this.wait -= dt; let n = 0; while (this.act && this.wait <= 0 && n++ < 20) { const g = this.act, r = g.next(); if (this.act !== g) break; if (r.done) { this.act = null; break; } this.wait += r.value || 0.001; } }
    this.phoneStep(dt); this.tip = damp(this.tip, this.tipTo, 6.5, dt); this.chew = Math.max(0, this.chew - dt); for (const s of SIDES) { const h = this.s[s]; h.u = Math.min(1, h.u + dt / h.dur); h.k = damp(h.k, h.goal ? 1 : 0, h.goal ? 13 : 7, dt); if (!h.goal && h.k < 0.004) h.k = 0; h.grasp = damp(h.grasp, h.close, 13, dt); if (h.offT > 0) h.offT = Math.max(0, h.offT - dt / 0.22); }
  }
  /** Drink. on(what, amount) hears about every swallow. */
  *sip(side = this.side(), on = null) {
    const h = this.s[side], i = h.item; if (!i || i.empty) return; const S = i.spec, part = Math.min(i.left, 1 / S.n), full = i.left; this.go(side, 'mouth', 0.68); this.tipTo = 0.1; yield 0.5; this.lipsK = 1; this.tipTo = lerp(S.tip ? 1.12 : 0.42, S.tip || 1.12, 1 - full); yield 0.3; on?.('sip', 0); for (let q = 0; q < 3; q++) { yield 0.26; i.fill(i.left - part / 3); on?.('swallow', part / 3); }
    this.tipTo = 0.05; yield 0.2; this.lipsK = 0; this.go(side, 'rest', 0.75); this.press = 0.5; yield 0.7; this.press = 0; on?.('done', part);
  }
  *bite(side = this.side(), on = null) {
    const h = this.s[side], i = h.item; if (!i || i.empty) return; const part = Math.min(i.left, 1 / i.spec.n); this.go(side, 'mouth', 0.62); this.tipTo = 0.32; yield 0.4; this.gape = 1; yield 0.2; i.fill(i.left - part < 0.09 ? 0 : i.left - part); this.gape = 0; on?.('bite', part); this.chew = 2.4; yield 0.16; this.go(side, 'rest', 0.7); this.tipTo = 0; yield 0.9; on?.('done', part);
  }
  /** Take one chip, crisp or forkful out of what the other hand is holding. */
  *pick(side = this.side(), on = null) {
    const h = this.s[side], i = h.item, o = side === 'L' ? 'R' : 'L', q = this.s[o]; if (!i || i.empty || q.item) return; const part = Math.min(i.left, 1 / i.spec.n), m = (this.bit ??= {}); let g = m[i.kind]; if (!g) { g = m[i.kind] = morsel(i.kind); }
    this.look = 1; q.close = 0.35; q.fit = PINCH; this.go(o, 'bowl', 0.5, { of: side }); yield 0.5; on?.('rustle', 0); q.close = 1; yield 0.16; const f = fit({ name: 'bit', grip: 'pinch' }, o); this.P.b['hand' + o].add(g); g.position.copy(f.pos).multiplyScalar(this.hs); g.quaternion.setFromUnitVectors(UP, a.copy(FD[o]).multiplyScalar(0.9).addScaledVector(ND[o], 0.4).normalize()); g.visible = true; i.fill(i.left - part < 0.05 ? 0 : i.left - part);
    this.look = 0; this.go(o, 'lips', 0.55); yield 0.36; this.gape = 0.8; yield 0.2; this.gape = 0; if (i.kind !== 'tub') g.visible = false; on?.('bite', part); this.chew = i.kind === 'crisps' ? 1.3 : 1.7; yield 0.12; this.go(o, null, 0.55); q.close = 0; yield 0.2; g.visible = false; q.fit = null; yield 0.4; on?.('done', part);
  }
  *smell(side = this.side(), on = null) { if (!this.s[side].item) return; this.go(side, 'smell', 0.85); yield 0.8; on?.('smell', 0); this.breath = 1; yield 0.9; this.breath = 0; this.P.mood = { smile: 0.55, squint: 0.2 }; yield 0.5; this.go(side, 'rest', 0.85); yield 0.8; this.P.mood = {}; on?.('done', 0); }
  /** Take something out of a pocket, or put it away. */
  *fetch(item, goal = 'rest', side = null) { const s = side || this.free() || 'R'; this.go(s, 'pocket', 0.38); yield 0.34; this.take(item, s, { goal, dur: 0.55, snap: true }); this.s[s].grasp = 0.5; yield 0.5; }
  *stow(side, done = null) { if (!this.s[side].item) return; this.go(side, 'pocket', 0.5); yield 0.46; const i = this.drop(side); if (!i) return; i.group.removeFromParent(); done?.(i); this.go(side, null, 0.4); yield 0.3; }

  // ---- where a hand should be -------------------------------------------------------------------------------------
  /** Upright thing, seen from its middle: lean `tip` towards the face, hand coming in at angle `az`. Fills out p (wrist), q (hand). */
  upright(h, out, P, az, tip, roll = 0) {
    const f = a.set(Math.sin(az) * h.e, 0, Math.cos(az)), t = b.set(0, 1, 0), n = c.crossVectors(t, f).multiplyScalar(h.e); q1.setFromAxisAngle(X, -tip); if (roll) q1.premultiply(q2.setFromAxisAngle(Z, roll)); f.applyQuaternion(q1); t.applyQuaternion(q1); n.applyQuaternion(q1); return this.wrist(h, out, P, f, n, t);
  }
  /** The wrist that puts the held point of a grip at P, with the fingers along f and the palm facing n. */
  wrist(h, out, P, f, n, t) { const at = (h.fit || EMPTY).at, k = this.hs; out.p.copy(P).addScaledVector(n, -at[0] * k).addScaledVector(t, -at[1] * k).addScaledVector(f, -at[2] * k); out.q.setFromRotationMatrix(m1.makeBasis(f, n, d.crossVectors(f, n))).multiply(HB[h.side]); return out; }
  /** Facing the reader: a phone, a book, a card. P: its middle; E: the eyes. */
  facing(h, out, P, E, tilt = 0) { const n = V().copy(E).sub(P).normalize(), y = V(tilt * h.e, 1, 0).addScaledVector(n, -(n.y + n.x * tilt * h.e)).normalize(), x = V().crossVectors(y, n), w = h.fit?.tw || 0, f = V().copy(y).multiplyScalar(Math.cos(w)).addScaledVector(x, -Math.sin(w) * h.e), t = V().crossVectors(f, n).multiplyScalar(h.e); return this.wrist(h, out, P, f, n, t); }
  aim(h, x, out) {
    const e = h.e, o = h.o, i = h.item, S = i?.spec, k = x.go, mid = x.mid, bob = Math.sin(x.ph * 12.566) * 0.007 * k, at = (px, py, pz) => V(px * -e, py, pz).add(mid); out.pole.set(-0.45 * e, -1, -0.25);
    switch (h.goal === 'rest' ? (h.table && i ? 'table' : S?.rest || 'cup') : h.goal) {
      case 'table': return this.upright(h, out, x.local(h.table, V()), 0.62, 0);
      case 'toast': { const P = at(0.13, 0.02, 0.4); return this.upright(h, out, P, 0.3, -0.12); }
      case 'cup': { const P = at(0.155, -0.355 + bob, x.sit ? 0.3 : 0.27); out.pole.set(-0.3 * e, -1, -0.45); return this.upright(h, out, P.addScaledVector(UP, S?.grip.wrap ? S.grip.wrap[1] * -1 + 0.05 : 0), 0.42, 0.02 + this.tip * 0.2); }
      case 'low': { const P = at(0.2, -0.47 + bob, 0.2); out.pole.set(-0.4 * e, -0.7, -0.7); return this.upright(h, out, P, 0.25, -0.22); }
      case 'tray': { const P = at(0.13, -0.33 + bob, 0.28); out.pole.set(-0.35 * e, -1, -0.4); return this.upright(h, out, P, 0.55, 0.14); }
      case 'flowers': { const P = at(0.12, -0.36 + bob, 0.235); out.pole.set(-0.45 * e, -1, -0.35); return this.upright(h, out, P, 0.72, 0.1, -0.2 * e); }
      case 'smell': { const M = x.lips, tip = 0.42, u = a.set(0, Math.cos(tip), -Math.sin(tip)).clone(); out.pole.set(-0.8 * e, -1, 0); return this.upright(h, out, V().copy(M).addScaledVector(u, -0.325).add(d.set(-0.01 * e, 0.0, 0.085)), 0.85, tip); }
      case 'mouth': { const T = this.tip, [ry, rr] = S?.rim || [0, 0], u = V(0, Math.cos(T), -Math.sin(T)), w = V(0, Math.sin(T), Math.cos(T)); out.pole.set(-0.95 * e, -0.62, 0.05); if (S?.rim) return this.upright(h, out, V().copy(x.lips).add(d.set(0, -0.004, 0.004)).addScaledVector(u, -ry).addScaledVector(w, rr), 0.98, T); const top = i?.food ? lerp(i.food.lo, i.food.hi, Math.max(0.16, i.left)) : 0.1; return this.upright(h, out, V().copy(x.lips).add(d.set(0, -0.002, 0.012)).addScaledVector(u, -top + 0.012), 0.98, T); }
      case 'hang': { const w = Math.cos(x.ph * 6.283) * e * 0.055 * k, l = this.P.a1 + this.P.a2; out.pole.set(-0.35 * e, -0.1, -1); out.p.copy(x.sh[h.side]).add(d.set(-0.075 * e, -l * 0.985 + Math.abs(w) * 0.12, 0.02 + w)); const f = V(0.02 * e, -1, 0.06 + w * 0.7).normalize(), n = V(0.97 * e, 0, -0.2); n.addScaledVector(f, -n.dot(f)).normalize(); out.q.setFromRotationMatrix(m1.makeBasis(f, n, d.crossVectors(f, n))).multiply(HB[h.side]); return out; }
      case 'look': { const P = k > 0.3 ? at(0.075, -0.2 + bob, 0.29) : at(o.two ? 0.045 : 0.07, -0.165 + bob, 0.29); out.pole.set(-0.5 * e, -1, -0.12); return this.facing(h, out, P, x.eyes, -0.06); }
      case 'cradle': { const P = at(-0.012, -0.222, 0.283); out.pole.set(-0.5 * e, -1, -0.12); const f = V(0.72 * e, 0.42, 0.42).normalize(), n = V(0.1 * e, 0.72, -0.68); n.addScaledVector(f, -n.dot(f)).normalize(); out.p.copy(P).addScaledVector(f, -0.09).addScaledVector(n, -0.03); out.q.setFromRotationMatrix(m1.makeBasis(f, n, d.crossVectors(f, n))).multiply(HB[h.side]); return out; }
      case 'read': { const P = at(S?.name === 'book' ? 0.0 : 0.05, -0.2 + bob, 0.32); out.pole.set(-0.5 * e, -1, -0.15); return this.facing(h, out, P, x.eyes); }
      case 'ear': { const H = x.head, E = V(-x.ear.x * -e, x.ear.y, x.ear.z), n = V(e, -0.02, 0.13).normalize().applyQuaternion(H), f = V(0.1 * e, 0.83, -0.52); f.applyQuaternion(H).addScaledVector(n, -f.dot(n)).normalize(); const t = V().crossVectors(f, n).multiplyScalar(e), P = E.applyQuaternion(H).add(x.hd).addScaledVector(n, -0.0125).addScaledVector(f, -0.052); out.pole.set(-0.75 * e, -1, 0.3); return this.wrist(h, out, P, f, n, t); }
      case 'pocket': { const f = V(0.12 * e, -1, 0.02).normalize(), n = V(e, 0.1, -0.1); n.addScaledVector(f, -n.dot(f)).normalize(); out.pole.set(-0.7 * e, 0, -1); out.p.copy(x.base).set(-0.185 * e, x.hipY - 0.0, 0.035); out.q.setFromRotationMatrix(m1.makeBasis(f, n, d.crossVectors(f, n))).multiply(HB[h.side]); return out; }
      case 'bowl': { const t = this.s[o.of], T = V(0, 0.095, 0.0), P = V().copy(t.cur.pt || t.cur.p).add(T), f = V(0.42 * e, -0.86, 0.12).normalize(), n = V(0.62 * e, 0.24, -0.75); n.addScaledVector(f, -n.dot(f)).normalize(); out.pole.set(-1 * e, -0.35, -0.1); return this.wrist(h, out, P, f, n, d.crossVectors(f, n).multiplyScalar(e).clone()); }
      case 'lips': { const f = V(0.62 * e, 0.62, -0.42).normalize(), n = V(0.35 * e, -0.55, -0.75); n.addScaledVector(f, -n.dot(f)).normalize(); out.pole.set(-0.8 * e, -0.9, 0.1); return this.wrist(h, out, V().copy(x.lips).add(d.set(0, -0.004, 0.02)), f, n, V().crossVectors(f, n).multiplyScalar(e)); }
      case 'coin': { const w = Math.sin(this.t * 21) * 0.011, t = this.s.L, P = V().copy(t.cur.pt || t.cur.p).add(d.set(lerp(-0.028, 0.03, o.k || 0) * -1 + 0.0, w - 0.002, -0.012)), f = V(0.55 * e, -0.1, 0.8).normalize(), n = V(0.35 * e, -0.86, -0.2); n.addScaledVector(f, -n.dot(f)).normalize(); out.pole.set(-0.8 * e, -0.9, -0.1); return this.wrist(h, out, P, f, n, V().crossVectors(f, n).multiplyScalar(e)); }
      case 'work': { const w = this.t * (o.rate || 5) + (e > 0 ? 0 : 1.7), P = at(0.115 + Math.sin(w) * 0.03, (o.y ?? -0.36) + Math.sin(w * 1.7) * 0.02, 0.36 + Math.cos(w * 0.9) * 0.035), f = V(0.38 * e, -0.28, 0.88).normalize(), n = V(0.62 * e, -0.7, 0); n.addScaledVector(f, -n.dot(f)).normalize(); out.pole.set(-0.7 * e, -1, -0.2); out.p.copy(P).addScaledVector(f, -0.08); out.q.setFromRotationMatrix(m1.makeBasis(f, n, d.crossVectors(f, n))).multiply(HB[h.side]); return out; }
      case 'world': { // somewhere in the world: over a counter, on a table, in somebody else's hand
        const P = x.local(o.at, V()); if (o.dy) P.y += o.dy; const S0 = x.sh[h.side], az = Math.atan2((P.x - S0.x) * e, P.z - S0.z); out.pole.set(-0.45 * e, -1, -0.1); if ((h.fit || EMPTY).kind !== 'pinch') return this.upright(h, out, P, clamp(az + (o.az ?? 0.42), -0.5, 1.25), o.tip || 0); const f = V(Math.sin(az) * e, -0.5, Math.cos(az)).normalize(), n = V(0.5 * e, -0.8, 0); n.addScaledVector(f, -n.dot(f)).normalize(); return this.wrist(h, out, P, f, n, V().crossVectors(f, n).multiplyScalar(e)); }
      default: { const P = at(0.03, -0.17, 0.44); return this.upright(h, out, P, 0.3, 0); } // held out to somebody
    }
  }

  // ---- called by the animator -----------------------------------------------------------------------------------------
  /** Back, neck and head: leaning to reach, tipping back to drink, looking down at a screen. */
  body(dt, q, st) {
    const { L, R } = this.s, up = (g) => L.goal === g || R.goal === g; let nod = 0, yaw = 0, reach = 0; if (up('mouth')) nod = this.tip > 0.36 && !this.item()?.food ? -clamp((this.tip - 0.36) * 0.42, 0, 0.42) : 0.1; if (up('smell')) nod = 0.3; if (up('lips')) nod = 0.08; const eyes = up('look') || (R.item || L.item)?.spec.rest === 'read' || up('coin'); if (eyes) nod = 0.44; if (this.look) nod = 0.36;
    let far = -1; for (const h of [L, R]) if (h.goal === 'world' && h.span) { far = Math.max(far, h.span - (this.P.a1 + this.P.a2) * 0.985); nod = Math.max(nod, 0.2); } this.reach = far > -1 ? clamp((this.reach || 0) + clamp(far, -0.12, 0.2) * 9 * dt, 0, 0.66) : damp(this.reach || 0, 0, 7, dt); reach = this.reach; // lean until the arm is long enough if (up('ear')) yaw = (R.goal === 'ear' ? 1 : -1) * 0.03; if (up('work')) nod = 0.34;
    this.nod = damp(this.nod, nod, 6.5, dt); this.yaw = damp(this.yaw, yaw, 5, dt); this.lean = damp(this.lean, reach + (this.breath ? -0.05 : 0), 14, dt); this.eyes = damp(this.eyes || 0, eyes || this.look || up('work') ? 1 : 0, 8, dt);
    if (this.lean !== 0) { q.spine.multiply(q1.setFromAxisAngle(X, this.lean * 0.62)); q.chest.multiply(q1.setFromAxisAngle(X, this.lean * 0.38)); q.neck.multiply(q1.setFromAxisAngle(X, -this.lean * 0.4)); } q.neck.multiply(q1.setFromAxisAngle(X, this.nod * 0.42)); q.head.multiply(q1.setFromAxisAngle(X, this.nod * 0.58)); if (Math.abs(this.yaw) > 0.001) q.head.multiply(q1.setFromAxisAngle(Z, this.yaw * 2)); void st;
  }
  /** Solve both arms and lay them over whatever the body was doing. x: this moment's shoulders, head and so on. */
  arms(x) {
    const P = this.P, q = x.q, J = P.P.J, H = Q().copy(x.Wc).multiply(q.neck).multiply(q.head), hd = V().copy(J.head).sub(J.neck).applyQuaternion(Q().copy(x.Wc).multiply(q.neck)).add(V().copy(J.neck).sub(J.chest).applyQuaternion(x.Wc)).add(x.base); Object.assign(x, { head: H, hd, lips: V().copy(P.P.lips).applyQuaternion(H).add(hd), eyes: V().copy(P.P.sight).applyQuaternion(H).add(hd), ear: P.P.ear, go: P.go, ph: P.phase });
    // the way from the world into this body, as it stood a moment ago
    const r = P.root, B = P.b.hips; r.updateWorldMatrix(true, false); const spine = V().copy(J.spine).sub(J.hips).applyQuaternion(q.hips).add(B.position); this.org.copy(spine); x.hipY = J.hips.y * 0.965 - spine.y - (x.sit ? J.hips.y - 0.6 : 0); x.local = (w, out) => r.worldToLocal(out.copy(w)).divideScalar(P.size).sub(spine);
    for (const s of ['L', 'R']) {
      const h = this.s[s]; if (h.k <= 0 && !h.goal) { h.fresh = true; continue; } if (h.goal) { const n = this.next ??= { p: V(), q: Q(), pole: V() }; h.span = 0; this.aim(h, x, n); if (h.goal === 'world') h.span = n.p.distanceTo(x.sh[s]); const C = h.cur; if (h.fresh) { C.p.copy(n.p); C.q.copy(n.q); C.pole.copy(n.pole); h.fresh = false; h.u = 1; } else if (h.u < 1) { const u = h.u, m = u * u * u * (u * (u * 6 - 15) + 10), arc = Math.sin(m * Math.PI) * Math.min(0.07, h.from.p.distanceTo(n.p) * 0.16); C.p.lerpVectors(h.from.p, n.p, m); C.p.z += arc; C.p.y -= arc * 0.25; C.q.slerpQuaternions(h.from.q, n.q, m); C.pole.lerpVectors(h.from.pole, n.pole, m); } else { C.p.copy(n.p); C.q.copy(n.q); C.pole.copy(n.pole); } }
      const C = h.cur, keep = ['arm', 'fore', 'twist', 'hand'].map((n) => q[n + s].clone()), f = V().copy(FD[s]).applyQuaternion(C.q), n = V().copy(ND[s]).applyQuaternion(C.q); (C.pt ??= V()).copy(h.fit?.pos || EMPTY_AT).multiplyScalar(this.hs).applyQuaternion(C.q).add(C.p); x.to(s, C.p, f, n, C.pole); if (h.k < 0.998) ['arm', 'fore', 'twist', 'hand'].forEach((m, i) => q[m + s].slerpQuaternions(keep[i], q[m + s].clone(), smooth(0, 1, h.k)));
    }
  }
  /** Close the fingers. */
  fingers(B, rest) {
    for (const s of SIDES) { const h = this.s[s], g = h.grasp * Math.max(h.k, h.item ? 1 : 0), F = h.fit; if (g < 0.01 && h.k < 0.01) continue; const e = s === 'L' ? -1 : 1, o = F || (h.goal ? OPEN : null); if (!o) continue; const open = (1 - g) * h.k, a1 = lerp(lerp(rest, OPEN.a1, h.k), o.a1, g), a2 = lerp(lerp(rest * 1.2, OPEN.a2, h.k), o.a2, g); void open; B['fing' + s].quaternion.setFromAxisAngle(Z, e * a1); B['tips' + s].quaternion.setFromAxisAngle(Z, e * a2); a.set(0, 0, 0).addScaledVector(ND[s], THUMB.x).addScaledVector(TD[s], THUMB.y).addScaledVector(FD[s], THUMB.z); const tap = h.goal === 'look' ? Math.max(0, Math.sin(this.t * 5.2) + Math.sin(this.t * 3.1) - 0.9) * 0.16 : 0; b.set(0, 0, 0).addScaledVector(ND[s], o.th.x - tap).addScaledVector(TD[s], o.th.y - tap * 0.5).addScaledVector(FD[s], o.th.z).normalize(); q1.setFromUnitVectors(a, b); B['thumb' + s].quaternion.identity().slerp(q1, g); }
  }
  /** Lips round a rim, a mouth open for a bite, jaws working on it. */
  mouth(W) { if (this.lipsK) { W[SH.pucker] = 0.42; W[SH.open] = 0.07; W[SH.part] = 0.1; } if (this.gape) { W[SH.open] = 0.75 * this.gape; W[SH.part] = 0.3 * this.gape; W[SH.teeth] = 0.4 * this.gape; } if (this.chew > 0 && !this.gape && !this.lipsK) { const t = this.t * 8.6, j = 0.5 - 0.5 * Math.cos(t), f = sat(this.chew * 2); W[SH.open] = 0.13 * j * f; W[SH.press] = 0.55 * (1 - j) * f; W[SH.pucker] = 0.2 * (0.5 + 0.5 * Math.sin(t * 0.5)) * f; W[SH.wide] = 0.14 * (0.5 - 0.5 * Math.sin(t * 0.5)) * f; } if (this.press) W[SH.press] = this.press; }
  /** After the bones are in place: settle items into the fingers, let bags hang and keep drinks level. */
  after(dt) {
    const sp = this.P.fv; for (const s of SIDES) { const h = this.s[s], i = h.item; if (!i) continue; const G = i.group, F = h.fit; G.position.copy(F.pos).multiplyScalar(this.hs); G.quaternion.copy(F.q); if (h.off && h.offT > 0) { const k = h.offT * h.offT * (3 - 2 * h.offT); G.position.lerp(h.off.p, k); G.quaternion.slerp(h.off.q, k); }
      if (F.kind === 'hang') { const v = Math.hypot(sp[0], sp[1]); this.swV += ((v - (this.v0 ?? v)) * -2.4 + Math.cos(this.P.phase * 6.283) * 0.5 * this.P.go * dt - this.swing * 26 * dt - this.swV * 2.2 * dt); this.v0 = v; this.swing = clamp(this.swing + this.swV * dt, -0.6, 0.6); const bone = this.P.b['hand' + s]; bone.updateWorldMatrix(true, false); bone.matrixWorld.decompose(a, q1, b); const f = c.copy(TD[s]).applyQuaternion(q1); f.y = 0; f.normalize(); q2.setFromRotationMatrix(m1.makeBasis(f, UP, d.crossVectors(f, UP))).multiply(new THREE.Quaternion().setFromAxisAngle(Z, this.swing)); G.quaternion.copy(q1).invert().multiply(q2); a.set(0, -i.spec.drop, 0).applyQuaternion(G.quaternion); G.position.add(a); }
      i.update();
    }
  }
  /** Out of sight there is no need to hold anything. */
  show(v) { for (const s of SIDES) this.s[s].item?.show(v && !this.s[s].item.gone); }
  clear() { this.stop(); for (const s of SIDES) { const h = this.s[s]; h.item?.dispose(); h.item = h.fit = null; h.goal = null; h.close = 0; } }
}
const EMPTY_AT = V();
export { Item };
export const jig = { wrap, fit, rand };

// What every driver in town has in common, whoever they work for: a line to follow, eyes that watch the road ahead
// (people first, then cars), and feet that brake in good time instead of at the last moment.
import { clamp, sat } from '../core/util.js';

/** A line of [x, z] points, with the distance along it at every one. */
export class Line {
  constructor(pts = []) { this.p = []; this.c = []; for (const q of pts) this.add(q); }
  add(q) { const n = this.p.length; if (n) { const l = this.p[n - 1], d = Math.hypot(q[0] - l[0], q[1] - l[1]); if (d < 0.05) return; this.c.push(this.c[n - 1] + d); } else this.c.push(0); this.p.push(q); }
  get end() { return this.c[this.c.length - 1] || 0; }
  /** Forget the first n points. */
  trim(n) { this.p.splice(0, n); this.c.splice(0, n); }
  /** Nearest place on the line, looking at n stretches from i on. s: distance along; l: metres to the left of it; x, z: which way it runs. */
  find(x, z, i = 0, n = 10, out = {}) {
    const P = this.p; let b = 1e12; out.s = 0; out.i = i; out.l = 0; out.x = 0; out.z = 1; for (let k = Math.max(0, i), e = Math.min(P.length - 1, k + n); k < e; k++) { const a = P[k], q = P[k + 1], ex = q[0] - a[0], ez = q[1] - a[1], L = this.c[k + 1] - this.c[k], t = clamp(((x - a[0]) * ex + (z - a[1]) * ez) / (L * L), 0, 1), dx = x - a[0] - ex * t, dz = z - a[1] - ez * t, d = dx * dx + dz * dz; if (d < b) { b = d; out.s = this.c[k] + L * t; out.i = k; out.x = ex / L; out.z = ez / L; out.l = dx * out.z - dz * out.x; } } out.d = Math.sqrt(b); return out;
  }
  /** The place s metres along, l to the left. */
  at(s, i = 0, l = 0) { const P = this.p, C = this.c; let k = i; while (k < P.length - 2 && C[k + 1] < s) k++; const a = P[k], q = P[Math.min(P.length - 1, k + 1)], L = Math.max(0.01, (C[k + 1] ?? C[k] + 1) - C[k]), t = Math.max(0, (s - C[k]) / L), ex = (q[0] - a[0]) / L, ez = (q[1] - a[1]) / L; return [a[0] + ex * t * L + ez * l, a[1] + ez * t * L - ex * l, ex, ez]; }
  /** How fast a car can take what is coming up. g: sideways push it will put up with; b: how hard it will brake for it. */
  pace(s, i, sp, g, b, far) { let v = 99; const P = this.p, C = this.c; for (let k = Math.max(1, i); k < P.length - 1 && C[k] < s + far; k++) { const ax = P[k][0] - P[k - 1][0], az = P[k][1] - P[k - 1][1], bx = P[k + 1][0] - P[k][0], bz = P[k + 1][1] - P[k][1], la = Math.hypot(ax, az), lb = Math.hypot(bx, bz), cr = Math.abs(ax * bz - az * bx) / (la * lb), cu = (cr * 2) / (la + lb); if (cu < 0.012) continue; const vc = Math.sqrt(g / cu), dd = Math.max(0, C[k] - s - 1.5); v = Math.min(v, Math.sqrt(vc * vc + 2 * b * dd)); } return v; }
}

const q = {}, q2 = {};
/**
 * Look along a line for anyone or anything in the way. sh: how far left of the line the car means to be.
 * Gives back: stop, metres left before it must be standing still; lead, the car to keep behind; slow, a speed to pass people at;
 * and block, whatever is nearest in the way.
 */
export function watch(g, c, line, i, s, sh, range, o = {}) {
  const W = c.spec.W / 2, L = c.spec.L / 2, sp = Math.max(0, c.vlong), out = { stop: 1e9, lead: null, slow: 99, block: null, near: 1e9 }, x0 = c.pos.x, z0 = c.pos.z, R2 = (range + 7) ** 2, fx = c.fwd.x, fz = c.fwd.z; let n = 1; while (i + n < line.c.length - 1 && line.c[i + n] < s + range + 4) n++; const from = Math.max(0, i - 1);
  const person = (x, z, vx, vz, me, down) => {
    const dx = x - x0, dz = z - z0, d2 = dx * dx + dz * dz; if (d2 > R2) return; const lz = dx * fx + dz * fz, lx = dx * fz - dz * fx; if (lz < -L - 1) return; const push = me ? 0.25 : 0;
    // right in front of the bumper, whatever the line says
    if (lz > 0 && lz < L + 2.4 + sp * 0.5 && Math.abs(lx) < W + 0.42) { const d = lz - L - 0.9; if (d < out.stop) { out.stop = d; out.block = { x, z, r: 0.35, l: null, person: true, me }; } }
    line.find(x, z, from, n + 1, q); const ds = q.s - s; if (ds < L * 0.5 || ds > range || (q.d > 9 && !me)) return; const l = q.l - sh, al = Math.abs(l), clr = W + 0.72 + push, close = -Math.sign(l) * (vx * q.z - vz * q.x), t = Math.max(0, ds - L) / Math.max(sp, 2.5); let bad = al < clr; if (!bad && close > 0.35) bad = (al - clr) / close < t + 0.8 && (al + clr) / close > t - 0.7;
    if (bad) { const d = ds - L - (me ? 2.6 : 2.1); if (d < out.stop) { out.stop = d; out.block = { x, z, r: 0.35, ds, l: q.l, person: true, me }; } } else if (al < clr + 1.7 && (down || g.city.road(x, z) > 0.5)) { const v = 2.6 + (al - clr) * 2.4; out.slow = Math.min(out.slow, Math.sqrt(v * v + 2 * 2.6 * Math.max(0, ds - L - 2))); }
  };
  const P = g.player; if (!P.vehicle && !(o.skip === P)) person(P.pos.x, P.pos.z, P.vel.x, P.vel.z, true, !!P.rag); for (const a of g.crowd.list) if (!a.indoor && !a.gone && (a.pos.x - x0) ** 2 + (a.pos.z - z0) ** 2 < R2) person(a.pos.x, a.pos.z, Math.sin(a.heading) * a.speed, Math.cos(a.heading) * a.speed, false, !!a.rag || a.dead); for (const a of g.fighters) if (!a.gone && a !== o.skip) person(a.pos.x, a.pos.z, Math.sin(a.heading) * a.speed, Math.cos(a.heading) * a.speed, false, !!a.rag || a.dead);
  for (const v of g.vehicles) {
    if (v === c || v === o.skip) continue; const dx = v.pos.x - x0, dz = v.pos.z - z0; if (dx * dx + dz * dz > R2 || dx * fx + dz * fz < -v.radius || Math.abs(v.pos.y - c.pos.y) > 5) continue; const oW = v.spec.W / 2, oL = v.spec.L / 2, e = oL - oW; let hit = null; for (const k of v.space ? [-e - v.space, -e, 0, e, e + 3] : [-e, 0, e]) { /* room is left behind an ambulance for the stretcher */ line.find(v.pos.x + v.fwd.x * k, v.pos.z + v.fwd.z * k, from, n + 1, q); const ds = q.s - s; if (ds < L * 0.4 || ds > range) continue; if (Math.abs(q.l - sh) < W + oW + 0.18 && (!hit || ds < hit.ds)) hit = { ds, l: q.l, x: q.x, z: q.z }; }
    if (hit) { const gap = hit.ds - L - oW, vv = v.vel.x * hit.x + v.vel.z * hit.z; if (gap < out.near) { out.near = gap; out.lead = { gap, v: Math.max(0, vv), on: vv < -1, car: v }; if (!out.block?.person) out.block = { x: v.pos.x, z: v.pos.z, r: oW, half: oL, ds: hit.ds, l: hit.l, car: v }; } continue; }
    // about to cross in front? Between two drivers who would both give way, the older car goes first
    if (v.sleep || v.speed < 1.5) continue; const D = v.driver; if (D && !D.isPlayer && (D.halting || (v.uid > c.uid && !v.cop))) continue; line.find(v.pos.x, v.pos.z, from, n + 1, q2); const ds = q2.s - s; if (ds < L || ds > range || q2.d > 26) continue; const l = q2.l - sh, al = Math.abs(l), side = v.vel.x * q2.z - v.vel.z * q2.x, close = -Math.sign(l) * side; if (close < 1.2) continue; const sn = Math.abs(v.fwd.x * q2.z - v.fwd.z * q2.x), rad = W + 0.3 + oL * sn + oW * Math.sqrt(1 - Math.min(1, sn * sn)), t = Math.max(0, ds - L) / Math.max(sp, 2); if (t < 4 && (al - rad) / close < t + 0.5 && (al + rad) / close > t - 0.8) { const d = ds - L - oL * Math.sqrt(1 - Math.min(1, sn * sn)) - oW - 1.2; if (d < out.stop) { out.stop = d; if (!out.block) out.block = { x: v.pos.x, z: v.pos.z, r: oW, half: oL, ds, l: q2.l, car: v }; } }
  }
  if (!(c.cop && c.lights.siren)) { const d = g.rail?.block(c, range); if (d !== null && d !== undefined && d < out.stop) out.stop = d; } // a level crossing with its barriers down
  return out;
}
/** Is there room to pass on this side of the line, all the way past ds? */
export function clearAt(g, c, line, i, s, sh, to, skip = null) { const W = c.spec.W / 2, n = 14; for (const v of g.vehicles) { if (v === c || v === skip) continue; const oW = v.spec.W / 2, oL = v.spec.L / 2; if (Math.hypot(v.pos.x - c.pos.x, v.pos.z - c.pos.z) > to + 34) continue; line.find(v.pos.x, v.pos.z, Math.max(0, i - 1), n, q); const ds = q.s - s, al = v.vel.x * q.x + v.vel.z * q.z, reach = al < -1 ? to + 26 : to + 3; if (ds > -oL && ds < reach && Math.abs(q.l - sh) < W + oW + 0.3) return false; } const P = g.player; for (const a of [P, ...g.crowd.list]) { if (a.vehicle || a.indoor || a.gone) continue; line.find(a.pos.x, a.pos.z, Math.max(0, i - 1), n, q); const ds = q.s - s; if (ds > 0 && ds < to + 3 && q.d < 8 && Math.abs(q.l - sh) < W + 0.8) return false; } return true; }
/** Anyone standing close behind? */
export function behind(g, c, d = 3.2) { const L = c.spec.L / 2, W = c.spec.W / 2 + 0.5, t = (x, z) => { const dx = x - c.pos.x, dz = z - c.pos.z, lz = dx * c.fwd.x + dz * c.fwd.z, lx = dx * c.fwd.z - dz * c.fwd.x; return lz < 0 && lz > -L - d && Math.abs(lx) < W; }; if (!g.player.vehicle && t(g.player.pos.x, g.player.pos.z)) return true; for (const a of g.crowd.list) if (!a.indoor && t(a.pos.x, a.pos.z)) return true; for (const a of g.fighters) if (t(a.pos.x, a.pos.z)) return true; for (const v of g.vehicles) if (v !== c && t(v.pos.x, v.pos.z)) return true; return false; }

/** Keep a sensible distance: how hard to press or brake, in m/s². v0: the speed they would like; b: how late they leave it. */
export function follow(sp, v0, w, { a = 1.8, b = 2.4, T = 1.3, s0 = 2.3 } = {}) {
  let r = v0 > 0.1 ? a * (1 - (sp / v0) ** 4) : -3; if (sp > v0) r = Math.max(r, -b * 1.15 - (sp - v0) * 0.12); if (w.lead) { const gap = Math.max(0.05, w.lead.gap), S = s0 + Math.max(0, sp * T + (sp * (sp - w.lead.v)) / (2 * Math.sqrt(a * b))); r = Math.min(r, a * (1 - (S / gap) ** 2)); if (w.lead.on) r = Math.min(r, halt(sp, gap - 1, 2)); }
  if (w.stop < 900) r = Math.min(r, halt(sp, w.stop, b * 0.75)); if (sp > w.slow) r = Math.min(r, -clamp((sp - w.slow) * 1.6, 0.6, 5)); return Math.max(r, -14);
}
/** Braking needed to stand still d metres on: nothing at all while there is plenty of road left. */
export function halt(sp, d, easy = 1.8) { if (d < 0.35) return sp < 0.3 ? -2 : -14; const need = (sp * sp) / (2 * d); return need > easy ? -need * 1.06 : sp < 0.4 && d < 0.8 ? -2 : d < 7 ? Math.min(1.2, (Math.sqrt(2 * easy * 0.8 * d) - sp) * 1.4) : 9; }
/** Turn a wished-for acceleration into pedals. */
export function pedals(c, a, sp, back = false) {
  const h = c.h, t = c.ctl; c.holdBrake = !back; t.hand = 0; if (back) { t.throttle = 0; t.brake = a; return; } const w = a + 13 * c.fwd.y * (sp > 0.3 || a > 0 ? 1 : 0) + 0.12; if (a > 0.02 || (a > -0.45 && w > 0.4)) { t.throttle = clamp(w / Math.min(h.a, h.p / Math.max(1, sp)), 0, 1); t.brake = 0; } else if (w > -0.55 && sp > 1) { t.throttle = 0; t.brake = 0; } else { t.throttle = 0; t.brake = clamp(-w / h.br, sp < 0.6 ? 0.35 : 0, 1); }
}
/** Point the front wheels at a place: the turn a car of this length needs to pass through it. */
export function steerTo(c, x, z) { const dx = x - c.pos.x, dz = z - c.pos.z, d = Math.max(2.5, Math.hypot(dx, dz)), lx = dx * c.fwd.z - dz * c.fwd.x, wb = c.spec.zf - c.spec.zr, w = Math.atan((2 * wb * lx) / (d * d)); c.ctl.steer = clamp(w / Math.max(0.05, c.smax || c.h.lock), -1, 1); return Math.atan2(lx, dx * c.fwd.x + dz * c.fwd.z); }
export { sat };

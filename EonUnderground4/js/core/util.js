// Small maths helpers shared by every module.
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Frame-rate independent smoothing: move `a` towards `b` at `rate` per second. */
export const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
/** Trail behind a target that moved from x0 to x1 during this frame. Exact for any frame time, so uneven frames never make the gap jitter. */
export const follow = (y, x0, x1, rate, dt) => { if (dt < 1e-6) return y; const l = (x1 - x0) / (rate * dt); return x1 - l + (y - x0 + l) * Math.exp(-rate * dt); };
export const wrapAngle = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
export const dampAngle = (a, b, rate, dt) => a + wrapAngle(b - a) * (1 - Math.exp(-rate * dt));
export const approach = (a, b, step) => (a < b ? Math.min(a + step, b) : Math.max(a - step, b));
export const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

/** Seeded random generator (mulberry32) so the city is identical on every visit. */
export function rng(seed) {
  let a = seed >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  f.int = (lo, hi) => Math.floor(lo + (hi - lo + 1) * f());
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  f.chance = (p) => f() < p;
  return f;
}
export const rand = (lo = 0, hi = 1) => lo + (hi - lo) * Math.random();
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

/** Weighted pick from [[item, weight], ...]. */
export function weighted(list, r = Math.random()) {
  let total = 0;
  for (const e of list) total += e[1];
  let t = r * total;
  for (const e of list) { t -= e[1]; if (t <= 0) return e[0]; }
  return list[list.length - 1][0];
}

/** Tiny event bus used to keep systems decoupled. */
export class Bus {
  constructor() { this.map = new Map(); }
  on(name, fn) { if (!this.map.has(name)) this.map.set(name, new Set()); this.map.get(name).add(fn); return () => this.map.get(name).delete(fn); }
  emit(name, data) { const s = this.map.get(name); if (s) for (const fn of [...s]) fn(data); }
}

export const money = (n) => '£' + Math.round(n).toLocaleString('en-GB');

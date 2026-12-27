// Motion-captured movement. Strides are stored as one loop from left heel to left heel, so a walk, a jog
// and a sprint can be mixed at any speed and always keep step. Distances are in leg lengths.
// One frame of a clip, once unpacked, holds 104 numbers:
//   0-91   a quaternion for each of the 23 animated bones
//   92-94  hips: sideways, height of the hip joints above the floor, forwards; 95 the height to measure rise and fall from: the top of the stride, or the average of a standing clip
//   96-103 for each foot: ankle sideways, ankle forwards, height of the shoe off the floor, weight on it (0-1)
export const moves = {}; let BN = [];
export const ROOT = 92, FEET = 96, SIZE = 104;
export async function loadMoves(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(`Could not load ${url} (${r.status})`); const buf = await r.arrayBuffer(), n = new DataView(buf).getUint32(4, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))); BN = h.bones;
  for (const [name, c] of Object.entries(h.clips)) {
    const D = new Int16Array(buf, 8 + n + c.o, c.n * h.stride), F = new Float32Array(c.n * SIZE); let mean = 0, top = 0;
    for (let i = 0; i < c.n; i++) { const a = i * h.stride, o = i * SIZE; for (let q = 0; q < 23; q++) { const x = D[a + q * 3] / 32767, y = D[a + q * 3 + 1] / 32767, z = D[a + q * 3 + 2] / 32767; let s = 1; const w = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z)), p = o + q * 4; if (i && F[p - SIZE] * x + F[p - SIZE + 1] * y + F[p - SIZE + 2] * z + F[p - SIZE + 3] * w < 0) s = -1; F[p] = x * s; F[p + 1] = y * s; F[p + 2] = z * s; F[p + 3] = w * s; } for (let k = 0; k < 12; k++) F[o + ROOT + k] = D[a + 69 + k] / 8192; mean += F[o + ROOT + 1] / c.n; top = Math.max(top, F[o + ROOT + 1]); }
    for (let i = 0; i < c.n; i++) F[i * SIZE + 95] = c.speed ? top : mean; moves[name] = { ...c, name, data: F, mean };
  }
  return moves;
}
export const moveBones = () => BN;
export const newPose = () => new Float32Array(SIZE);
/** Add a moment of a clip (t from 0 to 1) into a pose with a weight. Call finish() after the last one. The curve through
 *  the recorded frames is smooth, so slow playback on a fast screen shows no corners. */
export function add(out, clip, t, w) {
  const n = clip.n, D = clip.data, f = clip.loop ? (t - Math.floor(t)) * n : Math.min(0.9999, Math.max(0, t)) * (n - 1), i = Math.floor(f), u = f - i, u2 = u * u, u3 = u2 * u; const at = clip.loop ? (k) => ((i + k + n) % n) * SIZE : (k) => Math.min(n - 1, Math.max(0, i + k)) * SIZE;
  const a = at(-1), b = at(0), c = at(1), d = at(2), wa = (-u3 + 2 * u2 - u) * 0.5 * w, wb = (3 * u3 - 5 * u2 + 2) * 0.5 * w, wc = (-3 * u3 + 4 * u2 + u) * 0.5 * w, wd = (u3 - u2) * 0.5 * w;
  for (let q = 0; q < ROOT; q += 4) {
    const x = D[a + q] * wa + D[b + q] * wb + D[c + q] * wc + D[d + q] * wd, y = D[a + q + 1] * wa + D[b + q + 1] * wb + D[c + q + 1] * wc + D[d + q + 1] * wd, z = D[a + q + 2] * wa + D[b + q + 2] * wb + D[c + q + 2] * wc + D[d + q + 2] * wd, r = D[a + q + 3] * wa + D[b + q + 3] * wb + D[c + q + 3] * wc + D[d + q + 3] * wd;
    const s = out[q] * x + out[q + 1] * y + out[q + 2] * z + out[q + 3] * r < 0 ? -1 : 1; out[q] += x * s; out[q + 1] += y * s; out[q + 2] += z * s; out[q + 3] += r * s;
  }
  for (let q = ROOT; q < SIZE; q++) out[q] += D[a + q] * wa + D[b + q] * wb + D[c + q] * wc + D[d + q] * wd;
}
export function finish(p) { for (let o = 0; o < ROOT; o += 4) { const l = 1 / (Math.hypot(p[o], p[o + 1], p[o + 2], p[o + 3]) || 1); p[o] *= l; p[o + 1] *= l; p[o + 2] *= l; p[o + 3] *= l; } return p; }
/** Move pose a toward pose b. Only bones listed in the mask change when one is given; feet can be left where they are. */
export function mix(a, b, w, mask = null, feet = true) { for (let q = 0; q < 23; q++) { if (mask && !mask[q]) continue; const o = q * 4, s = a[o] * b[o] + a[o + 1] * b[o + 1] + a[o + 2] * b[o + 2] + a[o + 3] * b[o + 3] < 0 ? -w : w, v = 1 - w; let l = 0; for (let i = 0; i < 4; i++) { a[o + i] = a[o + i] * v + b[o + i] * s; l += a[o + i] ** 2; } l = 1 / Math.sqrt(l || 1); for (let i = 0; i < 4; i++) a[o + i] *= l; } if (!mask) for (let i = ROOT; i < (feet ? SIZE : FEET); i++) a[i] += (b[i] - a[i]) * w; }

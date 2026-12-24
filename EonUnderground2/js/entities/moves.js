// Motion-captured movement. Strides are stored as one loop from left heel to left heel, so a walk, a jog
// and a sprint can be mixed at any speed and always keep step. Distances are in leg lengths.
export const moves = {}; let BN = [], STRIDE = 0;
export async function loadMoves(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(`Could not load ${url} (${r.status})`); const buf = await r.arrayBuffer(), n = new DataView(buf).getUint32(4, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n)));
  BN = h.bones; STRIDE = h.stride; for (const [k, c] of Object.entries(h.clips)) moves[k] = { ...c, name: k, data: new Int16Array(buf, 8 + n + c.o, c.n * STRIDE) }; return moves;
}
export const moveBones = () => BN;
/** A pose: quaternions for every animated bone, then hip offset x, y, z and height off the ground. */
export const newPose = () => new Float32Array(23 * 4 + 4);
const ROOT = 92;
/** Add a moment of a clip (t from 0 to 1) into a pose with a weight. Call finish() after the last one. */
export function add(out, clip, t, w) {
  const f = clip.loop ? (t - Math.floor(t)) * clip.n : Math.min(0.9999, Math.max(0, t)) * (clip.n - 1), i = Math.floor(f), u = f - i, a = i * STRIDE, b = (clip.loop ? (i + 1) % clip.n : Math.min(i + 1, clip.n - 1)) * STRIDE, D = clip.data, k = 1 / 32767;
  for (let q = 0; q < 23; q++) {
    const p = a + q * 3, r = b + q * 3, o = q * 4, ax = D[p] * k, ay = D[p + 1] * k, az = D[p + 2] * k, bx = D[r] * k, by = D[r + 1] * k, bz = D[r + 2] * k, aw = Math.sqrt(Math.max(0, 1 - ax * ax - ay * ay - az * az)), bw = Math.sqrt(Math.max(0, 1 - bx * bx - by * by - bz * bz)), s = ax * bx + ay * by + az * bz + aw * bw < 0 ? -u : u, v = 1 - u;
    const x = ax * v + bx * s, y = ay * v + by * s, z = az * v + bz * s, c = aw * v + bw * s, g = out[o] * x + out[o + 1] * y + out[o + 2] * z + out[o + 3] * c < 0 ? -w : w; out[o] += x * g; out[o + 1] += y * g; out[o + 2] += z * g; out[o + 3] += c * g;
  }
  for (let q = 0; q < 4; q++) out[ROOT + q] += ((D[a + 69 + q] * (1 - u) + D[b + 69 + q] * u) / 8192) * w;
}
export function finish(p) { for (let o = 0; o < ROOT; o += 4) { const l = 1 / (Math.hypot(p[o], p[o + 1], p[o + 2], p[o + 3]) || 1); p[o] *= l; p[o + 1] *= l; p[o + 2] *= l; p[o + 3] *= l; } return p; }
/** Move pose a toward pose b. Only bones listed in the mask change when one is given. */
export function mix(a, b, w, mask = null) { for (let q = 0; q < 23; q++) { if (mask && !mask[q]) continue; const o = q * 4, k = w * (mask ? mask[q] : 1), s = a[o] * b[o] + a[o + 1] * b[o + 1] + a[o + 2] * b[o + 2] + a[o + 3] * b[o + 3] < 0 ? -k : k, v = 1 - k; let l = 0; for (let i = 0; i < 4; i++) { a[o + i] = a[o + i] * v + b[o + i] * s; l += a[o + i] ** 2; } l = 1 / Math.sqrt(l || 1); for (let i = 0; i < 4; i++) a[o + i] *= l; } if (!mask) for (let i = 0; i < 4; i++) a[ROOT + i] += (b[ROOT + i] - a[ROOT + i]) * w; }

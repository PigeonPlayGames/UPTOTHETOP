// Faces: how the mouth, cheeks, brows and lids move. Speech is not guessed from the loudness of the sound: every recorded
// line comes with the list of sounds in it and how long each one lasts, and the lips are led through those one by one.

/** The movements a face can make. Same order as the table inside people.bin. */
export const SHAPES = ['open', 'part', 'wide', 'pucker', 'oh', 'press', 'tuck', 'teeth', 'tongue', 'smile', 'frown', 'browUp', 'browDown', 'squint'];
export const S = Object.fromEntries(SHAPES.map((n, i) => [n, i])), MOUTH = 9;

/**
 * What the mouth does for each kind of sound: [target, how firmly it insists on it] for every movement it cares about.
 * Sounds that do not care (a T, a K) let the lips drift between their neighbours, which is what real mouths do.
 */
const K = (o, base = 0.12) => { const t = new Float32Array(MOUTH), d = new Float32Array(MOUTH).fill(base); for (const k in o) { t[S[k]] = o[k][0]; d[S[k]] = o[k][1]; } return { t, d }; };
const VIS = {
  _: K({ open: [0, 1.2], part: [0, 1.2], wide: [0, 0.5], pucker: [0, 0.5], oh: [0, 0.8], press: [0.12, 0.5], teeth: [0, 1], tongue: [0, 0.4], tuck: [0, 0.5] }), // a pause
  M: K({ press: [1, 5], open: [0, 6], part: [0, 6], teeth: [0, 5], oh: [0, 2.5], tuck: [0, 4], wide: [0.05, 0.3], tongue: [0, 0.3] }), // m b p
  F: K({ tuck: [1, 5], open: [0.05, 3.5], part: [0, 5], press: [0, 4], teeth: [0.1, 3], pucker: [0, 0.8], oh: [0, 2] }), // f v
  H: K({ tongue: [1, 3], open: [0.15, 1.6], part: [0.05, 1], teeth: [0.35, 1.2], press: [0, 3], tuck: [0, 3] }), // th
  T: K({ tongue: [0.85, 1.6], open: [0.09, 1.5], part: [0.04, 0.8], teeth: [0.3, 0.7], wide: [0.12, 0.3], press: [0, 3], tuck: [0, 3] }), // t d n l
  Z: K({ teeth: [0.6, 1.8], open: [0.03, 2.8], part: [0, 1.6], wide: [0.3, 0.7], tongue: [0.4, 0.8], press: [0, 3], tuck: [0, 3] }), // s z
  J: K({ oh: [0.55, 1.9], pucker: [0.3, 1.5], teeth: [0.35, 1.3], open: [0.04, 1.8], part: [0, 1.4], wide: [0, 1.6], press: [0, 3], tuck: [0, 3] }), // sh ch j
  K: K({ open: [0.13, 0.9], part: [0.05, 0.5], tongue: [0.1, 0.5], press: [0, 3], tuck: [0, 3] }), // k g ng h
  R: K({ pucker: [0.45, 1.5], oh: [0.16, 0.9], open: [0.1, 1], teeth: [0.1, 0.7], wide: [0, 1.2], tongue: [0.4, 0.6], press: [0, 3], tuck: [0, 3] }), // r
  W: K({ pucker: [0.95, 3], oh: [0.12, 1.6], open: [0.03, 2], part: [0, 2], wide: [0, 2.5], teeth: [0, 1.6], press: [0, 3], tuck: [0, 3] }), // w
  i: K({ wide: [0.8, 1.8], teeth: [0.45, 1.3], open: [0.09, 1.4], part: [0.04, 1], pucker: [0, 1.5], oh: [0, 1.5], press: [0, 3], tuck: [0, 3] }), // see
  I: K({ wide: [0.42, 1.3], teeth: [0.32, 1.1], open: [0.17, 1.4], part: [0.08, 1], pucker: [0, 1.2], oh: [0, 1.2], press: [0, 3], tuck: [0, 3] }), // sit
  e: K({ part: [0.42, 1.5], wide: [0.36, 1.3], open: [0.17, 1.5], teeth: [0.15, 1], pucker: [0, 1.4], oh: [0, 1.4], press: [0, 3], tuck: [0, 3] }), // bed
  a: K({ open: [0.34, 2], part: [0.34, 1.5], wide: [0.22, 1.1], teeth: [0.05, 0.8], pucker: [0, 1.5], oh: [0, 1.5], press: [0, 3], tuck: [0, 3] }), // cat
  A: K({ open: [0.48, 2.1], part: [0.2, 1.4], wide: [0, 0.9], pucker: [0, 1.4], oh: [0.04, 1.2], press: [0, 3], tuck: [0, 3] }), // car
  V: K({ open: [0.28, 1.7], part: [0.22, 1.3], wide: [0.08, 0.8], pucker: [0, 1.2], oh: [0.04, 1], press: [0, 3], tuck: [0, 3] }), // cup
  u: K({ open: [0.16, 0.9], part: [0.13, 0.8], wide: [0.06, 0.4], pucker: [0, 0.5], oh: [0.06, 0.5], press: [0, 3], tuck: [0, 3] }), // the uh in about
  E: K({ oh: [0.32, 1.4], open: [0.17, 1.4], part: [0.1, 1], pucker: [0.1, 0.9], teeth: [0.1, 0.7], press: [0, 3], tuck: [0, 3] }), // bird
  O: K({ oh: [0.72, 2], open: [0.26, 1.7], pucker: [0.12, 1.3], wide: [0, 1.7], part: [0, 1.3], press: [0, 3], tuck: [0, 3] }), // more
  o: K({ open: [0.31, 1.7], oh: [0.4, 1.6], wide: [0, 1.4], pucker: [0, 1], part: [0.06, 1], press: [0, 3], tuck: [0, 3] }), // hot
  U: K({ pucker: [0.66, 2.2], oh: [0.4, 1.7], open: [0.08, 1.6], wide: [0, 2], teeth: [0, 1.2], part: [0, 1.3], press: [0, 3], tuck: [0, 3] }), // moon, book
};
// how quickly each movement can travel: the jaw is heavy, the lips are light
const SLACK = new Float32Array([0.052, 0.046, 0.07, 0.064, 0.056, 0.034, 0.036, 0.048, 0.04]);
const TICK = 0.0125, B36 = (c) => parseInt(c, 36);

/** Unpack a line's list of sounds: three letters each (which mouth, how long, how loud). */
const cache = new Map();
export function lips(code) {
  let L = cache.get(code); if (L) return L; L = []; let t = 0;
  for (let i = 0; i + 2 < code.length; i += 3) { const d = B36(code[i + 1]) * TICK; L.push({ v: VIS[code[i]] || VIS.u, q: code[i] === '_', a: t, b: t + d, e: B36(code[i + 2]) / 9 }); t += d; }
  // stressed syllables: where brows lift and heads nod
  const m = L.reduce((s, x) => s + x.e, 0) / Math.max(1, L.length); L.beats = []; for (const s of L) if (!s.q && s.v.d[S.open] < 5 && s.e > m * 1.32 && s.b - s.a > 0.06 && (!L.beats.length || s.a - L.beats.at(-1).t > 0.42)) L.beats.push({ t: (s.a + s.b) / 2, k: Math.min(1, s.e) });
  L.end = t; cache.set(code, L); return L;
}
/** The mouth at a moment of a line. Every nearby sound pulls towards its own shape, the closest and firmest pulling hardest. */
const N = new Float32Array(MOUTH), D = new Float32Array(MOUTH);
export function mouthAt(L, t, out, force = 1) {
  N.fill(0); D.fill(0.02); if (t < -0.2 || t > L.end + 0.3) { out.fill(0, 0, MOUTH); return 0; }
  let e = 0, ew = 0.01;
  for (let i = 0; i < L.length; i++) {
    const s = L[i]; if (s.b < t - 0.3) continue; if (s.a > t + 0.34) break;
    const mid = (s.a + s.b) / 2, half = Math.max(0.008, (s.b - s.a) / 2 - 0.012), x = Math.max(0, Math.abs(t - mid) - half), lead = t < mid ? 1.12 : 1, loud = 0.72 + 0.42 * s.e; // lips get ready slightly early
    for (let c = 0; c < MOUTH; c++) { const w = s.v.d[c] * Math.exp(-((x / (SLACK[c] * lead)) ** 1.5)); N[c] += w * s.v.t[c] * (c < 2 ? loud : 1); D[c] += w; }
    const w = Math.exp(-((x / 0.05) ** 2)); e += w * (s.q ? 0 : s.e); ew += w;
  }
  for (let c = 0; c < MOUTH; c++) out[c] = (N[c] / D[c]) * (c < 5 ? force : 1); return e / ew;
}

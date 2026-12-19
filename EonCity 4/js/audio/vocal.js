// audio/vocal.js — a small formant voice synthesizer for everything people do with their voices except words:
// laughs, giggles, coughs, gasps, sighs, hums, grunts, pain, yawns, sneezes, whistles, panting, and "babble"
// (speech-like syllables for conversations overheard from a distance and the other end of phone calls).
// Each sound is positioned in the world (distance fade, muffling, stereo pan relative to the camera).
import { clamp, rand, pick } from '../core/utils.js';
import { settings } from '../core/settings.js';
import { camera } from '../core/renderer.js';
import { AC, noiseBuf, sfxBus } from './audio-core.js';

// vowel formants (adult male); women ×1.16, children higher
const VOW = { a: [730, 1090, 2440], e: [530, 1840, 2480], i: [290, 2250, 3010], o: [570, 840, 2410], u: [320, 870, 2240], ae: [660, 1720, 2410], uh: [520, 1190, 2390], m: [260, 950, 2300] };
const VKEYS = ['a', 'e', 'i', 'o', 'u', 'ae', 'uh', 'a', 'e', 'uh'];
let busyUntil = 0, live = 0;
// where the listener is: distance, pan, muffling
function place(opt) {
  if (opt.x === undefined) return { d: opt.dist || 3, pan: 0 };
  const c = camera.position, dx = opt.x - c.x, dz = opt.z - c.z, d = Math.hypot(dx, dz, (opt.y || 1.5) - c.y);
  const m = camera.matrixWorld.elements, rx = m[0], rz = m[2], rl = Math.hypot(rx, rz) || 1;   // the camera's right vector
  const pan = clamp((dx * rx + dz * rz) / rl / Math.max(1, d), -0.85, 0.85);
  return { d, pan };
}
// segs: [{ t, dur, f0: [start, end], v: [vowelA, vowelB], voiced (0–1), breath (0–1), amp, atk, rel, hiss (consonant noise 0–1) }]
function render(segs, opt) {
  if (!AC || !settings.sfx || live > 7) return 0;
  const P = place(opt), maxD = opt.maxD || 40; if (P.d > maxD) return 0;
  const fem = !!opt.female, fs = (fem ? 1.16 : 1) * (opt.child ? 1.25 : 1), pitch = opt.pitch || 1;
  const vol = 0.2 * (opt.vol === undefined ? 1 : opt.vol) * Math.pow(clamp(1 - P.d / maxD, 0, 1), 1.4) * settings.sfx;
  if (vol < 0.003) return 0;
  const t0 = AC.currentTime + 0.02, end = segs.reduce((m, s) => Math.max(m, s.t + s.dur), 0);
  // source: glottal pulse (sawtooth) + breath (noise)
  const osc = AC.createOscillator(); osc.type = 'sawtooth';
  const vib = AC.createOscillator(), vg = AC.createGain(); vib.frequency.value = rand(4.5, 6.5); vg.gain.value = 3; vib.connect(vg); vg.connect(osc.frequency);
  const nz = AC.createBufferSource(); nz.buffer = noiseBuf; nz.loop = true;
  const vGain = AC.createGain(), bGain = AC.createGain(), hGain = AC.createGain(); vGain.gain.value = 0; bGain.gain.value = 0; hGain.gain.value = 0;
  osc.connect(vGain); nz.connect(bGain);
  const hiss = AC.createBiquadFilter(); hiss.type = 'highpass'; hiss.frequency.value = 3200; nz.connect(hiss); hiss.connect(hGain);
  const mix = AC.createGain(); vGain.connect(mix); bGain.connect(mix);
  // three formant filters in parallel
  const F = [0, 1, 2].map(i => { const f = AC.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = [7, 9, 11][i]; const g = AC.createGain(); g.gain.value = [1, 0.55, 0.28][i]; mix.connect(f); f.connect(g); return { f, g }; });
  const env = AC.createGain(); env.gain.value = 0.0001; F.forEach(x => x.g.connect(env)); hGain.connect(env);
  // distance: muffle and pan
  const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = clamp(7000 - P.d * 140, 1200, 7000);
  env.connect(lp); let out = lp;
  if (AC.createStereoPanner) { const pn = AC.createStereoPanner(); pn.pan.value = P.pan; lp.connect(pn); out = pn; }
  const og = AC.createGain(); og.gain.value = vol * 3.2; out.connect(og); og.connect(sfxBus);
  // schedule
  for (const s of segs) {
    const a = t0 + s.t, b = a + s.dur, atk = s.atk || 0.02, rel = s.rel || 0.04, v0 = VOW[s.v[0]] || VOW.a, v1 = VOW[s.v[1] || s.v[0]] || v0;
    osc.frequency.setValueAtTime(s.f0[0] * pitch, a); osc.frequency.linearRampToValueAtTime(s.f0[1] * pitch, b);
    for (let i = 0; i < 3; i++) { F[i].f.frequency.setValueAtTime(v0[i] * fs, a); F[i].f.frequency.linearRampToValueAtTime(v1[i] * fs, b); }
    const amp = s.amp === undefined ? 1 : s.amp;
    env.gain.setValueAtTime(0.0001, a); env.gain.exponentialRampToValueAtTime(Math.max(0.0002, amp), a + atk);
    env.gain.setValueAtTime(Math.max(0.0002, amp * 0.85), Math.max(a + atk, b - rel)); env.gain.exponentialRampToValueAtTime(0.0001, b);
    vGain.gain.setValueAtTime(s.voiced === undefined ? 0.9 : s.voiced, a); bGain.gain.setValueAtTime((s.breath || 0.08) * 1.6, a);
    hGain.gain.setValueAtTime(0, a); if (s.hiss) { hGain.gain.setValueAtTime(s.hiss * 0.5, a); hGain.gain.setValueAtTime(0, a + Math.min(s.dur, 0.06)); }
  }
  const stop = t0 + end + 0.1;
  osc.start(t0); vib.start(t0); nz.start(t0, Math.random()); osc.stop(stop); vib.stop(stop); nz.stop(stop);
  live++; osc.onended = () => { live--; try { og.disconnect(); } catch (e) { } };
  return end;
}
// ---------------------------------------------------------------- the sounds
const f0 = o => (o.female ? 210 : 115) * (o.old ? 0.92 : 1) * (o.child ? 1.5 : 1);
function vocal(kind, opt = {}) {
  const b = f0(opt), S = [];
  switch (kind) {
    case 'laugh': {   // "ha-ha-ha", falling, getting quieter
      const n = opt.n || Math.round(rand(3, 7)), gig = opt.giggle || (opt.female && Math.random() < 0.4), step = gig ? 0.13 : 0.17;
      for (let k = 0; k < n; k++) { const p = b * (gig ? 1.6 : 1.35) * (1 - k * 0.04); S.push({ t: k * step, dur: step * 0.75, f0: [p * 1.05, p * 0.92], v: [gig ? 'i' : 'a', gig ? 'e' : 'uh'], voiced: 0.8, breath: 0.35, amp: 1 - k * 0.09, atk: 0.012, rel: 0.05, hiss: 0.25 }); }
      break;
    }
    case 'cough': { const n = opt.n || Math.round(rand(1, 3)); for (let k = 0; k < n; k++) S.push({ t: k * 0.28, dur: 0.17, f0: [b * 1.1, b * 0.8], v: ['uh', 'o'], voiced: 0.3, breath: 1, amp: 1, atk: 0.006, rel: 0.1 }); break; }
    case 'gasp': S.push({ t: 0, dur: 0.38, f0: [b * 1.4, b * 1.9], v: ['a', 'ae'], voiced: 0.15, breath: 1, amp: 0.8, atk: 0.12, rel: 0.03 }); break;
    case 'sigh': S.push({ t: 0, dur: 0.95, f0: [b * 1.1, b * 0.75], v: ['a', 'uh'], voiced: 0.35, breath: 0.9, amp: 0.7, atk: 0.12, rel: 0.4 }); break;
    case 'hmm': S.push({ t: 0, dur: 0.55, f0: [b, b * (opt.q ? 1.25 : 0.85)], v: ['m'], voiced: 1, breath: 0.05, amp: 0.55, atk: 0.06, rel: 0.15 }); break;
    case 'grunt': S.push({ t: 0, dur: 0.16, f0: [b * 1.1, b * 0.85], v: ['uh'], voiced: 0.9, breath: 0.4, amp: 1, atk: 0.008, rel: 0.06 }); break;
    case 'effort': S.push({ t: 0, dur: 0.2, f0: [b * 1.2, b], v: ['uh', 'a'], voiced: 0.7, breath: 0.6, amp: 0.9, atk: 0.01, rel: 0.08, hiss: 0.3 }); break;
    case 'pain': S.push({ t: 0, dur: rand(0.25, 0.45), f0: [b * 2.0, b * 1.2], v: ['a', 'uh'], voiced: 0.85, breath: 0.4, amp: 1, atk: 0.01, rel: 0.12 }); break;
    case 'yawn': S.push({ t: 0, dur: 1.5, f0: [b * 0.95, b * 1.35], v: ['a', 'o'], voiced: 0.6, breath: 0.6, amp: 0.65, atk: 0.3, rel: 0.6 }); S.push({ t: 1.5, dur: 0.5, f0: [b * 1.3, b * 0.8], v: ['o', 'm'], voiced: 0.6, breath: 0.4, amp: 0.4, atk: 0.02, rel: 0.3 }); break;
    case 'sneeze': S.push({ t: 0, dur: 0.45, f0: [b * 1.2, b * 1.8], v: ['a', 'i'], voiced: 0.5, breath: 0.6, amp: 0.6, atk: 0.3, rel: 0.02 }); S.push({ t: 0.48, dur: 0.22, f0: [b * 1.7, b], v: ['u'], voiced: 0.4, breath: 0.8, amp: 1, atk: 0.005, rel: 0.12, hiss: 1 }); break;
    case 'pant': S.push({ t: 0, dur: 0.28, f0: [b, b], v: ['a', 'uh'], voiced: 0.05, breath: 1, amp: (opt.k || 1) * 0.55, atk: 0.06, rel: 0.12 }); S.push({ t: 0.34, dur: 0.24, f0: [b, b], v: ['uh', 'a'], voiced: 0.02, breath: 1, amp: (opt.k || 1) * 0.4, atk: 0.08, rel: 0.1 }); break;
    case 'sniff': for (let k = 0; k < 2; k++) S.push({ t: k * 0.16, dur: 0.1, f0: [b, b], v: ['i'], voiced: 0, breath: 1, amp: 0.45, atk: 0.03, rel: 0.05, hiss: 0.7 }); break;
    case 'whistle': return whistle(opt);
    case 'babble': {   // speech-like syllables: a phrase with rising/falling melody
      const n = opt.n || Math.round(rand(3, 9)), rate = opt.rate || 1; let t = 0; const q = opt.q || Math.random() < 0.3;
      for (let k = 0; k < n; k++) {
        const dur = rand(0.09, 0.19) / rate, u = k / Math.max(1, n - 1), mel = q ? 1 + u * 0.25 : 1.08 - u * 0.18;
        const p = b * mel * rand(0.94, 1.08) * (opt.excited ? 1.2 : 1);
        S.push({ t, dur, f0: [p, p * rand(0.94, 1.04)], v: [pick(VKEYS), pick(VKEYS)], voiced: 0.85, breath: 0.12, amp: rand(0.55, 1) * (opt.excited ? 1.2 : 1), atk: 0.015, rel: 0.035, hiss: Math.random() < 0.35 ? rand(0.3, 0.9) : 0 });
        t += dur + (Math.random() < 0.15 ? rand(0.08, 0.2) : rand(0.0, 0.03)) / rate;
      }
      break;
    }
    default: return 0;
  }
  return render(S, opt);
}
function whistle(opt) {
  if (!AC || !settings.sfx) return 0;
  const P = place(opt); if (P.d > 35) return 0;
  const t0 = AC.currentTime + 0.02, notes = opt.notes || (opt.wolf ? [[1600, 2600, 0.18], [1200, 2400, 0.12], [2400, 1100, 0.35]] : Array.from({ length: Math.round(rand(4, 8)) }, () => { const f = pick([1320, 1480, 1660, 1760, 1980, 2220]); return [f, f * rand(0.98, 1.03), rand(0.12, 0.3)]; }));
  const o = AC.createOscillator(), g = AC.createGain(); o.type = 'sine'; g.gain.value = 0.0001;
  const v = 0.05 * Math.pow(clamp(1 - P.d / 35, 0, 1), 1.4) * settings.sfx; let t = t0;
  for (const [a, b, d] of notes) { o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + d); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.03); g.gain.setValueAtTime(v, t + d - 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + d); t += d + 0.04; }
  let out = g; if (AC.createStereoPanner) { const pn = AC.createStereoPanner(); pn.pan.value = P.pan; g.connect(pn); out = pn; }
  o.connect(g); out.connect(sfxBus); o.start(t0); o.stop(t + 0.05); return t - t0;
}

export { vocal };

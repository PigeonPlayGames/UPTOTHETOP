// audio/vocal.js — a small formant voice synthesizer for everything people do with their voices except words:
// laughs, giggles, coughs, gasps, sighs, hums, grunts, pain, yawns, sneezes, whistles, panting, and "babble"
// (speech-like syllables for conversations overheard from a distance and the other end of phone calls).
// Each sound is positioned in the world (distance fade, muffling, stereo pan relative to the camera).
import { clamp, rand, pick } from '../core/utils.js';
import { settings } from '../core/settings.js';
import { camera } from '../core/renderer.js';
import { AC, noiseBuf, sfxBus } from './audio-core.js';

// vowel formants F1–F4 (adult male); women ×1.16, children higher. Bandwidths widen with frequency.
const VOW = { a: [730, 1090, 2440, 3400], e: [530, 1840, 2480, 3500], i: [290, 2250, 3010, 3700], o: [570, 840, 2410, 3300], u: [320, 870, 2240, 3200], ae: [660, 1720, 2410, 3450], uh: [520, 1190, 2390, 3350], m: [260, 950, 2300, 3300], er: [490, 1350, 1690, 3300] };
const VKEYS = ['a', 'e', 'i', 'o', 'u', 'ae', 'uh', 'a', 'e', 'uh', 'er', 'i'];
const BW = [90, 110, 150, 220], FG = [1, 0.5, 0.26, 0.12];
let busyUntil = 0, live = 0, GLOT = null, JIT = null;
// a softer source than a sawtooth: a glottal-pulse spectrum (harmonics falling ~11 dB per octave), so the
// voice sounds breathy and human rather than buzzy; plus a slowly wandering pitch (jitter)
function glottal() {
  if (GLOT) return GLOT;
  const n = 48, re = new Float32Array(n), im = new Float32Array(n);
  for (let k = 1; k < n; k++) { const a = Math.pow(k, -1.85) * (1 + 0.15 * Math.sin(k * 1.7)); im[k] = a * Math.cos(k * 0.6); re[k] = a * Math.sin(k * 0.6); }
  GLOT = AC.createPeriodicWave(re, im); return GLOT;
}
function jitterBuf() {
  if (JIT) return JIT;
  const len = AC.sampleRate * 2, b = AC.createBuffer(1, len, AC.sampleRate), d = b.getChannelData(0); let v = 0, w = 0;
  for (let i = 0; i < len; i++) { w += (Math.random() * 2 - 1) * 0.002; w *= 0.999; v = v * 0.995 + w; d[i] = v; }
  let m = 0; for (let i = 0; i < len; i++) m = Math.max(m, Math.abs(d[i])); for (let i = 0; i < len; i++) d[i] /= m || 1;
  JIT = b; return b;
}
// where the listener is: distance, pan, muffling
function place(opt) {
  if (opt.x === undefined) return { d: opt.dist || 3, pan: 0 };
  const c = camera.position, dx = opt.x - c.x, dz = opt.z - c.z, d = Math.hypot(dx, dz, (opt.y || 1.5) - c.y);
  const m = camera.matrixWorld.elements, rx = m[0], rz = m[2], rl = Math.hypot(rx, rz) || 1;   // the camera's right vector
  const pan = clamp((dx * rx + dz * rz) / rl / Math.max(1, d), -0.85, 0.85);
  return { d, pan };
}
// segs: [{ t, dur, f0: [start, end], v: [vowelA, vowelB], voiced (0–1), breath (0–1), amp, atk, rel, hiss (consonant noise 0–1) }]
// opt.glide: pitch and vowels flow from one segment into the next (connected speech) instead of stepping
function render(segs, opt) {
  if (!AC || !settings.sfx || live > 7) return 0;
  const P = place(opt), maxD = opt.maxD || 40; if (P.d > maxD) return 0;
  const fem = !!opt.female, fs = (fem ? 1.16 : 1) * (opt.child ? 1.25 : 1), pitch = (opt.pitch || 1) * rand(0.97, 1.03);
  const vol = 0.2 * (opt.vol === undefined ? 1 : opt.vol) * Math.pow(clamp(1 - P.d / maxD, 0, 1), 1.4) * settings.sfx;
  if (vol < 0.003) return 0;
  const t0 = AC.currentTime + 0.02, end = segs.reduce((m, s) => Math.max(m, s.t + s.dur), 0);
  // source: glottal pulses (with vibrato and jitter) + breath (noise)
  const osc = AC.createOscillator(); osc.setPeriodicWave(glottal());
  const vib = AC.createOscillator(), vg = AC.createGain(); vib.frequency.value = rand(4.5, 6); vg.gain.value = (opt.vib || 1.5) * (fem ? 1.6 : 1); vib.connect(vg); vg.connect(osc.frequency);
  const jit = AC.createBufferSource(); jit.buffer = jitterBuf(); jit.loop = true; jit.playbackRate.value = rand(0.8, 1.3); const jg = AC.createGain(); jg.gain.value = (fem ? 210 : 115) * pitch * 0.025; jit.connect(jg); jg.connect(osc.frequency);
  const nz = AC.createBufferSource(); nz.buffer = noiseBuf; nz.loop = true;
  const vGain = AC.createGain(), bGain = AC.createGain(), hGain = AC.createGain(); vGain.gain.value = 0; bGain.gain.value = 0; hGain.gain.value = 0;
  const vlp = AC.createBiquadFilter(); vlp.type = 'lowpass'; vlp.frequency.value = fem ? 3600 : 3000; vlp.Q.value = 0.5;   // extra spectral tilt
  osc.connect(vlp); vlp.connect(vGain); nz.connect(bGain);
  const hiss = AC.createBiquadFilter(); hiss.type = 'bandpass'; hiss.frequency.value = rand(4200, 6500); hiss.Q.value = 0.9; nz.connect(hiss); hiss.connect(hGain);
  const mix = AC.createGain(); vGain.connect(mix); bGain.connect(mix);
  // four formant resonances in parallel
  const F = [0, 1, 2, 3].map(i => { const f = AC.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 8; const g = AC.createGain(); g.gain.value = FG[i]; mix.connect(f); f.connect(g); return { f, g }; });
  const env = AC.createGain(); env.gain.value = 0.0001; F.forEach(x => x.g.connect(env)); hGain.connect(env);
  // distance: muffle and pan (opt.muffle: talk we only half hear)
  const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = clamp((opt.muffle ? 2600 : 7000) - P.d * (opt.muffle ? 110 : 140), 700, 7000);
  env.connect(lp); let out = lp;
  if (AC.createStereoPanner) { const pn = AC.createStereoPanner(); pn.pan.value = P.pan; lp.connect(pn); out = pn; }
  const og = AC.createGain(); og.gain.value = vol * 3.2; out.connect(og); og.connect(sfxBus);
  // schedule
  segs.forEach((s, si) => {
    const a = t0 + s.t, b = a + s.dur, atk = s.atk || 0.02, rel = s.rel || 0.04, v0 = VOW[s.v[0]] || VOW.a, v1 = VOW[s.v[1] || s.v[0]] || v0;
    if (opt.glide && si > 0) osc.frequency.linearRampToValueAtTime(s.f0[0] * pitch, a + Math.min(0.04, s.dur * 0.3)); else osc.frequency.setValueAtTime(s.f0[0] * pitch, a);
    osc.frequency.linearRampToValueAtTime(s.f0[1] * pitch, b);
    for (let i = 0; i < 4; i++) {
      const f0 = v0[i] * fs, f1 = v1[i] * fs;
      if (opt.glide && si > 0) F[i].f.frequency.linearRampToValueAtTime(f0, a + Math.min(0.05, s.dur * 0.4)); else F[i].f.frequency.setValueAtTime(f0, a);
      F[i].f.frequency.linearRampToValueAtTime(f1, b); F[i].f.Q.setValueAtTime(f0 / BW[i], a);
    }
    const amp = s.amp === undefined ? 1 : s.amp, floor = opt.glide ? Math.max(0.0002, amp * 0.18) : 0.0001;
    env.gain.setValueAtTime(floor, a); env.gain.exponentialRampToValueAtTime(Math.max(0.0002, amp), a + atk);
    env.gain.setValueAtTime(Math.max(0.0002, amp * 0.85), Math.max(a + atk, b - rel)); env.gain.exponentialRampToValueAtTime(s.gapAfter || !opt.glide ? 0.0001 : floor, b);
    vGain.gain.setValueAtTime(s.voiced === undefined ? 0.9 : s.voiced, a); bGain.gain.setValueAtTime((s.breath || 0.08) * 1.6, a);
    hGain.gain.setValueAtTime(0, a); if (s.hiss) { hGain.gain.setValueAtTime(s.hiss * 0.45, a); hGain.gain.linearRampToValueAtTime(0, a + Math.min(s.dur, 0.07)); }
  });
  const stop = t0 + end + 0.1;
  osc.start(t0); vib.start(t0); jit.start(t0, Math.random() * 1.5); nz.start(t0, Math.random()); osc.stop(stop); vib.stop(stop); jit.stop(stop); nz.stop(stop);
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
    case 'babble': {   // talk we can't make out: words of 1–3 syllables flowing together, a falling (or rising) phrase melody
      const n = opt.n || Math.round(rand(4, 10)), rate = opt.rate || 1, q = opt.q || Math.random() < 0.25; let t = 0, k = 0;
      while (k < n) {
        const w = Math.min(n - k, 1 + Math.floor(Math.random() * 3));
        for (let s = 0; s < w; s++, k++) {
          const dur = rand(0.11, 0.2) / rate, u = k / Math.max(1, n - 1), mel = q ? 0.98 + u * 0.3 : 1.1 - u * 0.2, stress = s === 0 ? 1.06 : 0.97;
          const p = b * mel * stress * (opt.excited ? 1.18 : 1);
          S.push({ t, dur, f0: [p, p * rand(0.95, 1.02)], v: [pick(VKEYS), pick(VKEYS)], voiced: 0.75, breath: 0.22, amp: (s === 0 ? 1 : rand(0.6, 0.85)) * (opt.excited ? 1.15 : 1), atk: 0.03, rel: 0.05, hiss: Math.random() < 0.3 ? rand(0.2, 0.6) : 0, gapAfter: s === w - 1 && Math.random() < 0.35 });
          t += dur;
        }
        t += Math.random() < 0.3 ? rand(0.12, 0.3) / rate : rand(0.0, 0.05) / rate;
      }
      opt = Object.assign({ glide: true, muffle: true, vib: 1 }, opt);
      break;
    }
    case 'scream': {   // a scream: high, rising then falling, lots of breath and vibrato
      const dur = opt.dur || rand(0.55, 1.0), p = b * (opt.female ? rand(3.6, 4.6) : rand(3.2, 4.4));
      S.push({ t: 0, dur: 0.14, f0: [p * 0.8, p * 1.2], v: ['ae', 'a'], voiced: 0.8, breath: 0.6, amp: 1, atk: 0.03, rel: 0.02 });
      S.push({ t: 0.14, dur: dur - 0.14, f0: [p * 1.2, p * 0.72], v: ['a', 'ae'], voiced: 0.8, breath: 0.7, amp: 1, atk: 0.01, rel: dur * 0.4 });
      opt = Object.assign({ glide: true, vib: 9 }, opt);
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

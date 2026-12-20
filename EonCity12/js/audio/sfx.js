// audio/sfx.js — sound effects (SFX.*) and gun sounds
// Code moved verbatim from the single-file EonCity.html (former sections 01_core, 16_audio)
import { clamp, lerp, rand } from '../core/utils.js';
import { AC, att, kick, mf, nburst, noise, sfxBus, sweep, tone } from './audio-core.js';

const SFX = {
  shot(kind, dist) {
    if (!AC) return; const v = att(dist, kind === 'shotgun' ? 1.0 : kind === 'smg' ? 0.5 : 0.7); if (v < 0.01) return; const t = AC.currentTime;
    noise(t, kind === 'shotgun' ? 0.35 : 0.16, v, 'lowpass', kind === 'shotgun' ? 2200 : 4200, null, 300);
    kick(t, v * 0.8);
  },
  boom(dist) { if (!AC) return; const v = att(dist * 0.6, 1.4); if (v < 0.01) return; const t = AC.currentTime; noise(t, 1.6, v, 'lowpass', 1400, null, 60); kick(t, v); kick(t + 0.05, v * 0.7); },
  thud(v) { if (!AC) return; const t = AC.currentTime; v = clamp(v, 0, 1); noise(t, 0.25, 0.5 * v, 'lowpass', 600, null, 120); kick(t, 0.5 * v); },
  punch() { if (!AC) return; const t = AC.currentTime; noise(t, 0.09, 0.5, 'lowpass', 900); kick(t, 0.35); },
  click() { if (!AC) return; tone('square', 1900, AC.currentTime, 0.03, 0.06); },
  reload() { if (!AC) return; const t = AC.currentTime; tone('square', 900, t, 0.04, 0.05); tone('square', 600, t + 0.5, 0.05, 0.06); },
  pickup() { if (!AC) return; const t = AC.currentTime; [72, 76, 79, 84].forEach((m, i) => tone('square', mf(m), t + i * 0.05, 0.12, 0.06, null, 3000)); },
  cash() { if (!AC) return; const t = AC.currentTime; [84, 88].forEach((m, i) => tone('triangle', mf(m), t + i * 0.07, 0.18, 0.12)); },
  ui() { if (!AC) return; tone('triangle', 1200, AC.currentTime, 0.06, 0.08); },
  pass() { if (!AC) return; const t = AC.currentTime; [60, 64, 67, 72, 76, 79].forEach((m, i) => tone('sawtooth', mf(m), t + i * 0.09, 0.5, 0.06, null, 2500)); },
  fail() { if (!AC) return; const t = AC.currentTime; [64, 61, 57, 52].forEach((m, i) => tone('sawtooth', mf(m), t + i * 0.16, 0.5, 0.06, null, 1500)); },
  beep(hi) { if (!AC) return; tone('square', hi ? 1320 : 660, AC.currentTime, 0.2, 0.08); },
  hurt() { if (!AC) return; noise(AC.currentTime, 0.12, 0.25, 'bandpass', 500); },
};
const GUNS = {
  pistol: { v: 0.7, crack: 0.5, body: 1100, bodyDur: 0.12, low: 0.5, tail: 0.5 },
  smg: { v: 0.5, crack: 0.4, body: 1500, bodyDur: 0.08, low: 0.3, tail: 0.35 },
  shotgun: { v: 1.0, crack: 0.6, body: 700, bodyDur: 0.28, low: 0.9, tail: 0.8 },
  rifle: { v: 0.85, crack: 0.7, body: 1300, bodyDur: 0.14, low: 0.6, tail: 0.7 },
};
SFX.shot = function (kind, dist) {
  if (!AC) return; const G = GUNS[kind] || GUNS.pistol, v = att(dist * 0.7, G.v); if (v < 0.008) return;
  const t = AC.currentTime, far = clamp(dist / 90, 0, 1), lp = lerp(16000, 1600, far), verb = 0.25 + far * 0.9;
  nburst(t, 0.03, v * G.crack, 'highpass', 3500, null, 0.7, lp, 0.1);
  nburst(t, G.bodyDur, v * 0.9, 'bandpass', G.body, G.body * 0.4, 0.9, lp, verb * G.tail);
  sweep(t, 150, 45, 0.16 + G.low * 0.1, v * G.low * (1 - far * 0.6), 0.2);
  if (kind === 'pistol' && dist < 2) tone('square', 2600, t + 0.06, 0.02, 0.025);          // slide click
  if (kind === 'shotgun' && dist < 2) { tone('square', 500, t + 0.35, 0.04, 0.05); tone('square', 380, t + 0.48, 0.05, 0.05); } // pump
};
SFX.boom = function (dist) {
  if (!AC) return; const v = att(dist * 0.5, 1.5); if (v < 0.01) return;
  const t = AC.currentTime, far = clamp(dist / 120, 0, 1), lp = lerp(9000, 900, far);
  sweep(t, 90, 26, 1.4, v * 0.9, 0.5); sweep(t, 160, 40, 0.4, v * 0.6, 0.3, 'triangle');
  nburst(t, 1.9, v * 0.9, 'lowpass', 3200, 140, 0.6, lp, 0.9);
  nburst(t, 0.08, v * 0.7, 'highpass', 2000, null, 0.5, lp, 0.3);
  for (let k = 0; k < 9; k++) { const tt = t + 0.25 + Math.random() * 1.6; nburst(tt, 0.05 + Math.random() * 0.08, v * 0.15 * Math.random(), 'bandpass', 1500 + Math.random() * 3000, null, 2, lp, 0.2); }
};
SFX.thud = function (v) {
  if (!AC) return; const t = AC.currentTime; v = clamp(v, 0, 1);
  nburst(t, 0.28, 0.5 * v, 'lowpass', 700, 120, 0.8, null, 0.15); sweep(t, 110, 40, 0.25, 0.45 * v, 0.1);
  if (v > 0.35) { for (const f of [523, 1187, 1730, 2411]) { const o = AC.createOscillator(), g = AC.createGain(); o.type = 'square'; o.frequency.value = f * rand(0.92, 1.08); g.gain.setValueAtTime(0.02 * v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + rand(0.15, 0.4)); o.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + 0.5); } nburst(t, 0.35, 0.3 * v, 'bandpass', 420, 200, 2, null, 0.2); }
  if (v > 0.7) for (let k = 0; k < 6; k++) nburst(t + 0.03 + k * 0.03 * Math.random(), 0.12, 0.12 * v, 'highpass', 5000 + Math.random() * 3000, null, 0.5, null, 0.15); // glass
};
SFX.punch = function () { if (!AC) return; const t = AC.currentTime; nburst(t, 0.1, 0.55, 'lowpass', 1100, 300, 0.7, null, 0.05); sweep(t, 120, 50, 0.12, 0.35); nburst(t, 0.03, 0.2, 'highpass', 2500, null, 0.6); };
SFX.click = function () { if (!AC) return; tone('sine', 1800, AC.currentTime, 0.04, 0.05); tone('triangle', 2700, AC.currentTime + 0.01, 0.03, 0.02); };
SFX.ui = function () { if (!AC) return; const t = AC.currentTime; tone('sine', 880, t, 0.09, 0.06); tone('sine', 1320, t + 0.03, 0.08, 0.035); };
SFX.cash = function () { if (!AC) return; const t = AC.currentTime; [88, 91, 96].forEach((m, i) => { tone('triangle', mf(m), t + i * 0.06, 0.25, 0.08); tone('sine', mf(m + 12), t + i * 0.06, 0.15, 0.03); }); nburst(t, 0.12, 0.05, 'highpass', 6000, null, 0.5); };
SFX.pickup = function () { if (!AC) return; const t = AC.currentTime; [72, 76, 79, 84].forEach((m, i) => tone('triangle', mf(m), t + i * 0.045, 0.16, 0.06, null, 4000)); };
SFX.hurt = function () { if (!AC) return; const t = AC.currentTime; nburst(t, 0.14, 0.3, 'bandpass', 380, 200, 1.5); sweep(t, 90, 50, 0.15, 0.25); };
SFX.reload = function () { if (!AC) return; const t = AC.currentTime; nburst(t, 0.04, 0.12, 'bandpass', 2200, null, 3); tone('square', 900, t + 0.02, 0.03, 0.03); nburst(t + 0.45, 0.05, 0.16, 'bandpass', 1600, null, 3); tone('square', 650, t + 0.47, 0.04, 0.04); };
SFX.door = function (close) { if (!AC) return; const t = AC.currentTime; if (close) { nburst(t, 0.12, 0.35, 'lowpass', 900, 200, 0.8, null, 0.08); sweep(t, 90, 50, 0.15, 0.3); } else { nburst(t, 0.06, 0.12, 'bandpass', 1400, null, 2); tone('square', 1200, t + 0.02, 0.02, 0.02); } };
SFX.step = function (k, wet) { if (!AC) return; const t = AC.currentTime; nburst(t, wet ? 0.09 : 0.05, (wet ? 0.07 : 0.05) * k, wet ? 'bandpass' : 'highpass', wet ? 2600 : 1800, null, wet ? 1.2 : 0.7); sweep(t, 90, 60, 0.05, 0.05 * k); };

export { SFX };

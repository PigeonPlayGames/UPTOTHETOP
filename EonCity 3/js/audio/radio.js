// audio/radio.js — radio stations, instruments and the radio player
// Code moved verbatim from the single-file EonCity.html (former sections 01_core, 16_audio)
import { hooks } from '../core/hooks.js';
import { pick } from '../core/utils.js';
import { game } from '../core/state.js';
import { AC, kick, mf, noise, noiseBuf, padBus, tone } from './audio-core.js';

// ---- radio: three procedural stations
const STATIONS = [
  { name: 'EON FM 88.8', bpm: 104, play(step, t, spb, out) {
      const bar = Math.floor(step / 16) % 4, s = step % 16;
      const ch = [[45, 0], [41, 1], [48, 1], [43, 1]][bar]; const root = ch[0]; const iv = ch[1] ? [0, 4, 7, 12] : [0, 3, 7, 12];
      if (s % 4 === 0) kick(t, 0.75, out);
      if (s === 4 || s === 12) noise(t, 0.22, 0.32, 'bandpass', 1800, out);
      if (s % 2 === 0) noise(t, 0.05, 0.07, 'highpass', 8000, out);
      if (s % 2 === 0) tone('sawtooth', mf(root - 12 + (s % 8 === 6 ? 12 : 0)), t, spb * 1.7, 0.13, out, 520);
      tone('square', mf(root + 12 + iv[(s + bar) % 4]), t, spb * 0.9, 0.028, out, 2600);
      if (s === 0) [0, 1, 2].forEach(k => tone('sawtooth', mf(root + 12 + iv[k]), t, spb * 16, 0.022, out, 1300, 0.4));
      if (bar === 3 && s >= 8 && s % 2 === 0) tone('triangle', mf(root + 24 + iv[(s / 2) % 4]), t, spb * 2, 0.04, out);
    } },
  { name: 'NIGHT SHIFT 94.1', bpm: 82, play(step, t, spb, out) {
      const bar = Math.floor(step / 16) % 4, s = step % 16; const sw = (s % 2) ? spb * 0.22 : 0; t += sw;
      const ch = [[50, [0, 3, 7, 10]], [43, [0, 4, 7, 10]], [48, [0, 4, 7, 11]], [45, [0, 3, 7, 10]]][bar];
      if (s === 0 || s === 10) kick(t, 0.6, out);
      if (s === 4 || s === 12) noise(t, 0.12, 0.18, 'bandpass', 2500, out, null, 2);
      if (s % 2 === 0) noise(t, 0.04, 0.045, 'highpass', 7000, out);
      if (s === 0 || s === 8) tone('sine', mf(ch[0] - 12), t, spb * 6, 0.22, out);
      if (s === 14) tone('sine', mf(ch[0] - 5), t, spb * 2, 0.16, out);
      if (s === 0 || s === 7) ch[1].forEach(k => tone('triangle', mf(ch[0] + 12 + k), t, spb * 7, 0.03, out, 1800, 0.02));
      if ((step * 7) % 11 === 0) tone('sine', mf(ch[0] + 24 + pick(ch[1])), t, spb * 3, 0.04, out);
    } },
  { name: 'PULSE 101.3', bpm: 126, play(step, t, spb, out) {
      const s = step % 16; const seq = [40, 40, 52, 40, 43, 40, 47, 40, 40, 52, 40, 45, 40, 43, 50, 40];
      if (s % 4 === 0) kick(t, 0.85, out);
      if (s % 4 === 2) noise(t, 0.06, 0.12, 'highpass', 6000, out);
      if (s === 4 || s === 12) noise(t, 0.15, 0.22, 'bandpass', 1500, out);
      if (s % 4 !== 0) tone('sawtooth', mf(seq[s]), t, spb * 0.9, 0.09, out, 300 + 1700 * Math.abs(Math.sin(step * 0.07)));
      if (step % 64 === 0) tone('sawtooth', mf(64), t, spb * 32, 0.02, out, 900, 1.2);
    } },
  { name: 'RADIO OFF' },
];
const radio = { station: 0, step: 0, next: 0, on: false };
setInterval(() => {
  if (!AC || !radio.on || game.state !== 'play') return;
  const st = radio.override || STATIONS[radio.station]; if (!st.bpm) return;
  const spb = 60 / st.bpm / 4;
  if (radio.next < AC.currentTime) radio.next = AC.currentTime + 0.05;
  while (radio.next < AC.currentTime + 0.15) { st.play(radio.step, radio.next, spb, hooks.radioOut()); radio.next += spb; radio.step++; }
}, 30);
function setRadio(on) { if (on && !radio.on && AC) { radio.next = AC.currentTime + 0.08; } radio.on = on; }

// ---------------------------------------------------------------- radio instruments
const I2 = {
  kick(t, v, out) { kick(t, v, out); tone('sine', 55, t, 0.25, v * 0.3, out); nburst2(t, 0.01, v * 0.15, 'highpass', 3000, out); duck(t); },
  snare(t, v, out) { nburst2(t, 0.18, v * 0.4, 'bandpass', 1900, out, 0.9); tone('triangle', 190, t, 0.09, v * 0.25, out); },
  clap(t, v, out) { for (let k = 0; k < 3; k++) nburst2(t + k * 0.011, 0.05 + k * 0.03, v * 0.25, 'bandpass', 1300, out, 1.6); },
  hat(t, v, out, open) { nburst2(t, open ? 0.2 : 0.045, v * 0.11, 'highpass', 8000, out, 0.7); },
  bass(t, note, dur, v, out, cut = 500, env = 1200) {
    const o = AC.createOscillator(), o2 = AC.createOscillator(), f = AC.createBiquadFilter(), g = AC.createGain();
    o.type = 'sawtooth'; o2.type = 'square'; o.frequency.value = mf(note); o2.frequency.value = mf(note) * 0.5; o2.detune.value = 5;
    f.type = 'lowpass'; f.Q.value = 4; f.frequency.setValueAtTime(cut + env, t); f.frequency.exponentialRampToValueAtTime(cut, t + Math.min(dur, 0.25));
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.008); g.gain.setValueAtTime(v, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); o2.connect(f); f.connect(g); g.connect(out); o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  },
  pad(t, notes, dur, v, cut = 1400) {
    for (const n of notes) for (const dt of [-9, 0, 9]) {
      const o = AC.createOscillator(), f = AC.createBiquadFilter(), g = AC.createGain(); o.type = 'sawtooth'; o.frequency.value = mf(n); o.detune.value = dt;
      f.type = 'lowpass'; f.frequency.value = cut; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + Math.min(0.6, dur * 0.3)); g.gain.setValueAtTime(v, t + dur * 0.8); g.gain.linearRampToValueAtTime(0.0001, t + dur);
      o.connect(f); f.connect(g); g.connect(padBus); o.start(t); o.stop(t + dur + 0.05);
    }
  },
  keys(t, notes, dur, v, out) { for (const n of notes) { tone('sine', mf(n), t, dur, v, out, null, 0.005); tone('triangle', mf(n + 12), t, dur * 0.6, v * 0.25, out, 3000, 0.005); } },
  pluck(t, n, dur, v, out, cut = 3000) { tone('square', mf(n), t, dur, v, out, cut, 0.004); tone('triangle', mf(n + 12), t, dur * 0.7, v * 0.5, out, cut, 0.004); },
  lead(t, n, dur, v, out) { const o = AC.createOscillator(), o2 = AC.createOscillator(), f = AC.createBiquadFilter(), g = AC.createGain(), vib = AC.createOscillator(), vg = AC.createGain();
    o.type = 'sawtooth'; o2.type = 'square'; o.frequency.value = mf(n); o2.frequency.value = mf(n); o2.detune.value = 7; vib.frequency.value = 5.5; vg.gain.value = mf(n) * 0.006; vib.connect(vg); vg.connect(o.frequency); vg.connect(o2.frequency);
    f.type = 'lowpass'; f.frequency.value = 2600; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.03); g.gain.setValueAtTime(v, t + dur * 0.85); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(f); o2.connect(f); f.connect(g); g.connect(out); for (const x of [o, o2, vib]) { x.start(t); x.stop(t + dur + 0.05); } },
  crackle(t, out) { for (let k = 0; k < 3; k++) nburst2(t + Math.random() * 0.1, 0.004, 0.03 * Math.random(), 'highpass', 4000, out); },
};
function nburst2(t, dur, vol, type, freq, out, q = 0.8) {
  const s = AC.createBufferSource(); s.buffer = noiseBuf; const f = AC.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = AC.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f); f.connect(g); g.connect(out); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
}
function duck(t) { if (!padBus) return; padBus.gain.cancelScheduledValues(t); padBus.gain.setValueAtTime(0.35, t); padBus.gain.linearRampToValueAtTime(1, t + 0.22); }
// four stations, each with an 8-bar loop and sections so it doesn't drone
STATIONS[0].play = function (step, t, spb, out) {           // EON FM — synth-pop
  const bar = Math.floor(step / 16) % 8, s = step % 16, sec = Math.floor(step / 128) % 3;
  const prog = [[57, 0], [53, 1], [48, 1], [55, 1], [57, 0], [53, 1], [50, 0], [52, 1]][bar], root = prog[0], iv = prog[1] ? [0, 4, 7] : [0, 3, 7];
  if (s % 4 === 0) I2.kick(t, 0.8, out);
  if (s === 4 || s === 12) I2.snare(t, 0.9, out);
  if (s % 2 === 0) I2.hat(t, sec === 0 ? 0.6 : 0.9, out, s % 4 === 2);
  if (s % 2 === 0) I2.bass(t, root - 24 + (s % 8 === 6 ? 12 : 0), spb * 1.8, 0.14, out, 260, 900);
  if (s === 0) I2.pad(t, iv.map(k => root + k), spb * 16, 0.012, 1500);
  if (sec > 0) I2.pluck(t, root + 12 + [0, 7, 12, 7, iv[1] + 12, 7, 12, 19][(s / 2 | 0) % 8], spb * 1.2, 0.03, out, 2800);
  if (sec === 2 && s % 4 === 0) { const mel = [12, 14, 16, 19, 16, 14, 12, 7]; I2.lead(t, root + 12 + mel[(bar * 2 + s / 4) % 8], spb * 3.6, 0.03, out); }
};
STATIONS[1].play = function (step, t, spb, out) {           // NIGHT SHIFT — lo-fi beats
  const bar = Math.floor(step / 16) % 4, s = step % 16, sw = (s % 2) ? spb * 0.25 : 0; t += sw;
  const ch = [[50, [0, 3, 7, 10, 14]], [43, [0, 4, 7, 10, 14]], [48, [0, 4, 7, 11, 14]], [45, [0, 3, 7, 10, 17]]][bar];
  if (s === 0 || s === 10 || (s === 7 && bar % 2)) I2.kick(t, 0.65, out);
  if (s === 4 || s === 12) I2.snare(t, 0.6, out);
  if (s % 2 === 0) I2.hat(t, 0.45 + (s % 4 ? 0 : 0.2), out);
  if (s === 0 || s === 8) I2.bass(t, ch[0] - 12, spb * 6, 0.16, out, 200, 300);
  if (s === 0) I2.keys(t, ch[1].map(k => ch[0] + 12 + k), spb * 14, 0.018, out);
  if (s === 6 && bar % 2 === 0) I2.keys(t, ch[1].slice(1, 4).map(k => ch[0] + 12 + k), spb * 3, 0.012, out);
  if ((step * 7) % 13 === 0) I2.pluck(t, ch[0] + 24 + pick(ch[1]), spb * 3, 0.018, out, 1600);
  I2.crackle(t, out);
};
STATIONS[2].play = function (step, t, spb, out) {           // PULSE — house
  const s = step % 16, bar = Math.floor(step / 16) % 8, seq = [40, 40, 52, 40, 43, 40, 47, 40, 40, 52, 40, 45, 40, 43, 50, 40];
  const tr = bar < 4 ? 0 : (bar < 6 ? 5 : 3);
  if (s % 4 === 0) I2.kick(t, 0.85, out);
  if (s % 4 === 2) I2.hat(t, 0.9, out, true); else if (s % 2) I2.hat(t, 0.35, out);
  if (s === 4 || s === 12) I2.clap(t, 0.9, out);
  if (s % 4 !== 0) I2.bass(t, seq[s] + tr, spb * 0.9, 0.1, out, 300 + 1400 * Math.abs(Math.sin(step * 0.05)), 800);
  if (s === 0 && bar % 2 === 0) I2.pad(t, [64 + tr, 67 + tr, 71 + tr], spb * 32, 0.008, 1100);
  if ((s === 3 || s === 11) && bar >= 2) I2.pluck(t, 76 + tr, spb * 0.8, 0.022, out, 2200);
};
STATIONS.splice(3, 0, { name: 'LATIN HEAT 97.7', bpm: 96, play(step, t, spb, out) {   // reggaeton / dembow
  const s = step % 16, bar = Math.floor(step / 16) % 4, ch = [[50, [0, 3, 7]], [46, [0, 4, 7]], [53, [0, 4, 7]], [48, [0, 4, 7]]][bar];
  if (s === 0 || s === 8) I2.kick(t, 0.85, out);
  if (s === 3 || s === 6 || s === 11 || s === 14) I2.snare(t, 0.55, out);
  if (s % 2 === 0) I2.hat(t, 0.5, out);
  if (s === 0 || s === 6 || s === 8 || s === 14) I2.bass(t, ch[0] - 12, spb * 2, 0.15, out, 220, 400);
  if (s % 4 === 2) I2.keys(t, ch[1].map(k => ch[0] + 12 + k), spb * 1.2, 0.014, out);
  if (bar >= 2 && (s === 0 || s === 3 || s === 6 || s === 10)) I2.pluck(t, ch[0] + 24 + ch[1][(s / 3 | 0) % 3], spb * 1.5, 0.022, out, 2600);
} });

export { STATIONS, radio, setRadio };

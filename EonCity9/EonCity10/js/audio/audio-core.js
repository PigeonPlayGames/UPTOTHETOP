// audio/audio-core.js — AudioContext, mixer buses, reverb, tone/noise synth helpers
// Code moved verbatim from the single-file EonCity.html (former sections 01_core, 16_audio)
import { hooks, defineHooks } from '../core/hooks.js';
import { clamp } from '../core/utils.js';
import { settings } from '../core/settings.js';

// ---------------------------------------------------------------- audio (all synthesized)
let AC = null, master, sfxBus, musicBus, noiseBuf, engineN = null, sirenN = null, hornN = null;
function initAudio() {
  if (AC) { if (AC.state === 'suspended') AC.resume(); return; }
  try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; return; }
  master = AC.createGain(); master.gain.value = 0.9;
  const comp = AC.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
  master.connect(comp); comp.connect(AC.destination);
  sfxBus = AC.createGain(); sfxBus.gain.value = settings.sfx; sfxBus.connect(master);
  musicBus = AC.createGain(); musicBus.gain.value = settings.music * 0.55; musicBus.connect(master);
  noiseBuf = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // engine drone
  { const o1 = AC.createOscillator(), o2 = AC.createOscillator(), f = AC.createBiquadFilter(), g = AC.createGain();
    o1.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 500; f.Q.value = 2; g.gain.value = 0;
    o1.connect(f); o2.connect(f); f.connect(g); g.connect(sfxBus); o1.start(); o2.start(); engineN = { o1, o2, f, g }; }
  // siren (wail)
  { const o = AC.createOscillator(), lfo = AC.createOscillator(), lg = AC.createGain(), f = AC.createBiquadFilter(), g = AC.createGain();
    o.type = 'square'; o.frequency.value = 950; lfo.frequency.value = 0.55; lg.gain.value = 330;
    lfo.connect(lg); lg.connect(o.frequency); f.type = 'lowpass'; f.frequency.value = 1900; g.gain.value = 0;
    o.connect(f); f.connect(g); g.connect(sfxBus); o.start(); lfo.start(); sirenN = { g }; }
  // horn
  { const a = AC.createOscillator(), b = AC.createOscillator(), f = AC.createBiquadFilter(), g = AC.createGain();
    a.type = b.type = 'square'; a.frequency.value = 370; b.frequency.value = 466; f.type = 'lowpass'; f.frequency.value = 1300; g.gain.value = 0;
    a.connect(f); b.connect(f); f.connect(g); g.connect(sfxBus); a.start(); b.start(); hornN = { g }; }
  if (typeof initAudioExtras === 'function') initAudioExtras();
}
const mf = m => 440 * Math.pow(2, (m - 69) / 12);
const att = (dist, base) => base * Math.pow(clamp(1 - dist / 110, 0, 1), 1.6);
function tone(type, freq, t, dur, vol, dest, lp, attack = 0.008) {
  if (!AC) return;
  const o = AC.createOscillator(); o.type = type; o.frequency.value = freq;
  const g = AC.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(vol, 0.0002), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let n = o; if (lp) { const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; o.connect(f); n = f; }
  n.connect(g); g.connect(dest || sfxBus); o.start(t); o.stop(t + dur + 0.05);
}
function noise(t, dur, vol, type, freq, dest, freqEnd, q = 0.8) {
  if (!AC) return;
  const s = AC.createBufferSource(); s.buffer = noiseBuf;
  const f = AC.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
  const g = AC.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(dest || sfxBus); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
}
function kick(t, v, dest) { if (!AC) return; const o = AC.createOscillator(), g = AC.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.13); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32); o.connect(g); g.connect(dest || sfxBus); o.start(t); o.stop(t + 0.35); }// =====================================================================
//  AUDIO 2.0 — reverb, layered weapons/explosions/crashes, a geared
//  engine with tyre squeal, footsteps, doors, better siren & horn,
//  nearby traffic engines, city ambience and richer radio music
// =====================================================================
let verbIn = null, musicIn = null, padBus = null;
const A2 = { eng: null, skid: null, amb: null, traffic: [], stepPhase: 0, gear: 1, shiftT: 0, lastRpm: 0, birdsT: 2, crickT: 0, eventT: 20, engType: 'sedan' };
function impulse(sec, decay) {
  const n = Math.floor(AC.sampleRate * sec), b = AC.createBuffer(2, n, AC.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    for (let i = 0; i < n; i++) { const t = i / n; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay) * (i < 400 ? i / 400 : 1); }
    for (const er of [0.011, 0.023, 0.037, 0.061]) { const k = Math.floor(er * AC.sampleRate * (ch ? 1.07 : 1)); if (k < n) d[k] += 0.6; }
  }
  return b;
}
function initAudioExtras() {
  // urban reverb (send)
  const conv = AC.createConvolver(); conv.buffer = impulse(2.2, 3.2);
  verbIn = AC.createGain(); verbIn.gain.value = 1; const vOut = AC.createGain(); vOut.gain.value = 0.32;
  const vLp = AC.createBiquadFilter(); vLp.type = 'lowpass'; vLp.frequency.value = 4500;
  verbIn.connect(conv); conv.connect(vLp); vLp.connect(vOut); vOut.connect(master);
  // radio chain: dry + ping-pong delay + a little reverb
  musicIn = AC.createGain(); musicIn.connect(musicBus);
  const dl = AC.createDelay(1), fb = AC.createGain(), dlf = AC.createBiquadFilter(), dOut = AC.createGain();
  dl.delayTime.value = 0.28; fb.gain.value = 0.32; dlf.type = 'lowpass'; dlf.frequency.value = 2400; dOut.gain.value = 0.22;
  const dSend = AC.createGain(); dSend.gain.value = 0.5; musicIn.connect(dSend); dSend.connect(dl); dl.connect(dlf); dlf.connect(fb); fb.connect(dl); dlf.connect(dOut); dOut.connect(musicBus);
  const mVerb = AC.createGain(); mVerb.gain.value = 0.18; musicIn.connect(mVerb); mVerb.connect(conv);
  padBus = AC.createGain(); padBus.gain.value = 1; padBus.connect(musicIn);
  // replace the old engine / siren / horn voices
  for (const old of [engineN, sirenN, hornN]) if (old && old.g) old.g.gain.value = 0;
  hooks.buildEngine(); hooks.buildSiren(); hooks.buildHorn(); hooks.buildAmbience();
  for (let k = 0; k < 3; k++) A2.traffic.push(hooks.buildTrafficVoice());
}
// ---------------------------------------------------------------- one-shot effects
const sendVerb = (node, amt) => { if (!verbIn || amt <= 0) return; const s = AC.createGain(); s.gain.value = amt; node.connect(s); s.connect(verbIn); };
function nburst(t, dur, vol, type, f0, f1, q, distLp, verb) {
  const s = AC.createBufferSource(); s.buffer = noiseBuf;
  const f = AC.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(f0, t); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur); f.Q.value = q || 0.8;
  const g = AC.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let n = g; s.connect(f); f.connect(g);
  if (distLp) { const l = AC.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = distLp; g.connect(l); n = l; }
  n.connect(sfxBus); sendVerb(n, verb || 0); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
}
function sweep(t, f0, f1, dur, vol, verb, type = 'sine') {
  const o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(sfxBus); sendVerb(g, verb || 0); o.start(t); o.stop(t + dur + 0.05);
}

// setters: other modules cannot assign to an imported variable
function setSirenN(v) { return (sirenN = v); }
function setHornN(v) { return (hornN = v); }

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get initAudio() { return initAudio; } });

export { A2, AC, att, engineN, hornN, initAudio, kick, mf, musicBus, musicIn, nburst, noise, noiseBuf, padBus, sendVerb, setHornN, setSirenN, sfxBus, sirenN, sweep, tone, verbIn };

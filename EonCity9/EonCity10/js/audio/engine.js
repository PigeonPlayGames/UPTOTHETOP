// audio/engine.js — car engine, siren and horn synthesis
// Code moved verbatim from the single-file EonCity.html (former sections 01_core, 16_audio)
import { hooks, defineHooks } from '../core/hooks.js';
import { clamp, lerp, rand } from '../core/utils.js';
import { game } from '../core/state.js';
import { A2, AC, engineN, hornN, kick, noise, noiseBuf, setHornN, setSirenN, sfxBus, sirenN, verbIn } from './audio-core.js';

function setEngine(on, rpm = 0, load = 0) {
  if (!engineN) return; if (A2.eng) { engineSet(on); return; } const t = AC.currentTime;
  engineN.g.gain.setTargetAtTime(on ? 0.035 + load * 0.05 : 0, t, 0.06);
  const f = 38 + rpm * 120;
  engineN.o1.frequency.setTargetAtTime(f, t, 0.04); engineN.o2.frequency.setTargetAtTime(f * 0.5, t, 0.04);
  engineN.f.frequency.setTargetAtTime(260 + rpm * 1300 + load * 500, t, 0.05);
}
function setSiren(level) { if (sirenN) sirenN.g.gain.setTargetAtTime(level * 0.05, AC.currentTime, 0.15); }
function setHorn(on) { if (hornN) hornN.g.gain.setTargetAtTime(on ? 0.07 : 0, AC.currentTime, 0.02); }
const shaper = amt => { const n = 1024, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / n * 2 - 1; c[i] = Math.tanh(x * amt) / Math.tanh(amt); } const w = AC.createWaveShaper(); w.curve = c; w.oversample = '2x'; return w; };
function loopNoise(type, freq, q = 0.7) { const s = AC.createBufferSource(); s.buffer = noiseBuf; s.loop = true; const f = AC.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = AC.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); s.start(); return { s, f, g }; }
// ---------------------------------------------------------------- engine
function buildEngine() {
  const o1 = AC.createOscillator(), o2 = AC.createOscillator(), o3 = AC.createOscillator(), sub = AC.createOscillator();
  o1.type = 'sawtooth'; o2.type = 'square'; o3.type = 'sawtooth'; sub.type = 'sine';
  const g1 = AC.createGain(), g2 = AC.createGain(), g3 = AC.createGain(), gs = AC.createGain(); g1.gain.value = 0.5; g2.gain.value = 0.22; g3.gain.value = 0.12; gs.gain.value = 0.6;
  const am = AC.createGain(), lfo = AC.createOscillator(), lg = AC.createGain(); am.gain.value = 1; lfo.type = 'sine'; lfo.frequency.value = 12; lg.gain.value = 0.25; lfo.connect(lg); lg.connect(am.gain);
  const dist = shaper(2.2), lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600; lp.Q.value = 1.2;
  const intake = loopNoise('bandpass', 900, 1.5);
  const out = AC.createGain(); out.gain.value = 0;
  for (const [o, g] of [[o1, g1], [o2, g2], [o3, g3], [sub, gs]]) { o.connect(g); g.connect(dist); o.start(); }
  dist.connect(am); am.connect(lp); lp.connect(out); intake.g.connect(out); out.connect(sfxBus); lfo.start();
  A2.eng = { o1, o2, o3, sub, lp, out, intake, lfo, lg, g3 };
  const sk = loopNoise('bandpass', 2300, 3.5); sk.g.connect(sfxBus); A2.skid = sk;
}
const ENGINE_KINDS = {
  sedan: { idle: 32, red: 115, gears: [0, 12, 21, 30, 40, 60], burble: 0.12, tone: 1, vol: 1 },
  taxi: { idle: 32, red: 110, gears: [0, 12, 21, 30, 40, 60], burble: 0.1, tone: 1, vol: 1 },
  police: { idle: 30, red: 125, gears: [0, 13, 23, 33, 45, 60], burble: 0.18, tone: 1.05, vol: 1.1 },
  sports: { idle: 42, red: 160, gears: [0, 14, 25, 36, 47, 60], burble: 0.08, tone: 1.35, vol: 1.1 },
  muscle: { idle: 26, red: 105, gears: [0, 13, 24, 35, 50, 60], burble: 0.42, tone: 0.85, vol: 1.25 },
  van: { idle: 24, red: 85, gears: [0, 8, 15, 22, 31, 60], burble: 0.05, tone: 0.75, vol: 0.95 },
  suv: { idle: 27, red: 100, gears: [0, 10, 19, 28, 38, 60], burble: 0.15, tone: 0.85, vol: 1.05 },
  swat: { idle: 24, red: 85, gears: [0, 8, 15, 22, 31, 60], burble: 0.08, tone: 0.75, vol: 1 },
};
function engineSet(on) { if (!A2.eng) return false; if (!on) { A2.eng.out.gain.setTargetAtTime(0, AC.currentTime, 0.08); A2.eng.intake.g.gain.setTargetAtTime(0, AC.currentTime, 0.08); A2.skid.g.gain.setTargetAtTime(0, AC.currentTime, 0.05); } return true; }
function engineUpdate(v, dt) {
  if (!A2.eng || !AC) return;
  const E = A2.eng, K = ENGINE_KINDS[v.type] || ENGINE_KINDS.sedan, t = AC.currentTime, sp = Math.abs(v.vF);
  // simple automatic gearbox
  const G = K.gears; let gear = 1; while (gear < 5 && sp > G[gear] * (v.t.max / 50)) gear++;
  if (gear !== A2.gear) { A2.shiftT = 0.18; if (gear > A2.gear && v.throttle > 0.5 && K.burble > 0.2) backfire(v); A2.gear = gear; }
  A2.shiftT = Math.max(0, A2.shiftT - dt);
  const lo = G[gear - 1] * (v.t.max / 50), hi = G[gear] * (v.t.max / 50), frac = clamp((sp - lo) / Math.max(1, hi - lo), 0, 1);
  let rpm = lerp(0.22, 0.95, frac) * (gear === 1 ? lerp(0.6, 1, frac) : 1);
  if (sp < 1) rpm = 0.12 + v.throttle * 0.45;                                   // idle / revving at a standstill
  if (v.air || (Math.abs(v.vR) > 6 && v.handbrake)) rpm = Math.min(1, rpm + v.throttle * 0.25);
  if (A2.shiftT > 0) rpm *= 0.82;
  A2.lastRpm = lerp(A2.lastRpm, rpm, 1 - Math.exp(-dt * 12));
  const f = (K.idle + A2.lastRpm * (K.red - K.idle)) * K.tone, load = clamp(v.throttle, 0, 1);
  E.o1.frequency.setTargetAtTime(f, t, 0.03); E.o2.frequency.setTargetAtTime(f * 0.5, t, 0.03); E.o3.frequency.setTargetAtTime(f * 2.01, t, 0.03); E.sub.frequency.setTargetAtTime(f * 0.5, t, 0.03);
  E.lfo.frequency.setTargetAtTime(f * 0.25, t, 0.05); E.lg.gain.setTargetAtTime(K.burble * (1 - load * 0.6), t, 0.1);
  E.lp.frequency.setTargetAtTime(220 + A2.lastRpm * 1500 + load * 900, t, 0.04);
  E.out.gain.setTargetAtTime((0.03 + load * 0.035 + A2.lastRpm * 0.02) * K.vol, t, 0.05);
  E.intake.f.frequency.setTargetAtTime(500 + A2.lastRpm * 2200, t, 0.05); E.intake.g.gain.setTargetAtTime(load * 0.012 * (0.5 + A2.lastRpm), t, 0.05);
  // tyre squeal from sideways slip / wheelspin / hard braking
  const slip = v.air ? 0 : clamp((Math.abs(v.vR) - 3.2) / 7, 0, 1) + (v.brake > 0.7 && sp > 12 ? 0.35 : 0) + (v.handbrake && sp > 6 ? 0.4 : 0);
  A2.skid.g.gain.setTargetAtTime(clamp(slip, 0, 1) * 0.06, t, 0.04);
  A2.skid.f.frequency.setTargetAtTime(1900 + Math.min(sp, 40) * 18 + Math.sin(game.elapsed * 23) * 120, t, 0.05);
  // off-throttle crackle on sporty engines
  if (K.burble > 0.15 && load < 0.05 && A2.lastRpm > 0.55 && Math.random() < dt * 6) backfire(v, 0.4);
}
function backfire(v, k = 1) { if (!AC) return; const t = AC.currentTime; noise(t, 0.05, 0.12 * k, 'bandpass', 700, null, 300, 1.5); kick(t, 0.12 * k); }
// ---------------------------------------------------------------- siren & horn
function buildSiren() {
  const o = AC.createOscillator(), o2 = AC.createOscillator(), mix = AC.createGain(), f = AC.createBiquadFilter(), g = AC.createGain(), ws = shaper(1.5);
  o.type = 'sawtooth'; o2.type = 'square'; o2.detune.value = 8; o.frequency.value = 900; o2.frequency.value = 900; mix.gain.value = 0.5;
  f.type = 'bandpass'; f.frequency.value = 1400; f.Q.value = 0.6; g.gain.value = 0;
  o.connect(mix); o2.connect(mix); mix.connect(ws); ws.connect(f); f.connect(g); g.connect(sfxBus); const rv = AC.createGain(); rv.gain.value = 0.25; g.connect(rv); rv.connect(verbIn);
  o.start(); o2.start(); setSirenN({ g, o, o2, mode: 0, modeT: 0 });
}
function updateSiren(dt) {
  if (!sirenN || !sirenN.o || !AC) return;
  const s = sirenN; s.modeT -= dt; if (s.modeT <= 0) { s.mode = s.mode ? 0 : 1; s.modeT = s.mode ? rand(2.5, 4) : rand(5, 8); }
  const t = game.elapsed, ph = s.mode ? (t * 3.6) % 1 : (t * 0.22) % 1, tri = ph < 0.5 ? ph * 2 : 2 - ph * 2;
  const f = s.mode ? 700 + tri * 650 : 620 + tri * 780;
  s.o.frequency.setTargetAtTime(f, AC.currentTime, 0.02); s.o2.frequency.setTargetAtTime(f, AC.currentTime, 0.02);
}
function buildHorn() {
  const a = AC.createOscillator(), b = AC.createOscillator(), f = AC.createBiquadFilter(), g = AC.createGain(), ws = shaper(3);
  a.type = b.type = 'sawtooth'; a.frequency.value = 415; b.frequency.value = 523; b.detune.value = -6;
  f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.5; g.gain.value = 0;
  a.connect(ws); b.connect(ws); ws.connect(f); f.connect(g); g.connect(sfxBus); a.start(); b.start(); setHornN({ g });
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get buildEngine() { return buildEngine; }, get buildHorn() { return buildHorn; }, get buildSiren() { return buildSiren; } });

export { ENGINE_KINDS, engineUpdate, loopNoise, setEngine, setHorn, setSiren, updateSiren };

// audio/ambience.js — traffic voices, city ambience, per-frame audio update
// Code moved verbatim from the single-file EonCity.html (former section 16_audio)
import { hooks, defineHooks } from '../core/hooks.js';
import { clamp, dist2, rand, randi } from '../core/utils.js';
import { game } from '../core/state.js';
import { camera } from '../core/renderer.js';
import { A2, AC, att, musicBus, musicIn, nburst, sendVerb, sfxBus, sweep, tone } from './audio-core.js';
import { SFX } from './sfx.js';
import { ENGINE_KINDS, loopNoise, updateSiren } from './engine.js';
import { NIGHT } from '../world/sky.js';
import { vehicles } from '../entities/vehicle.js';
import { focusPos, player } from '../gameplay/player.js';
import { wanted } from '../gameplay/police.js';
import { weather } from '../world/weather.js';
import { indoorAt, surfaceAt } from '../world/interiors.js';

// ---------------------------------------------------------------- traffic engines + ambience
function buildTrafficVoice() {
  const o = AC.createOscillator(), o2 = AC.createOscillator(), f = AC.createBiquadFilter(), g = AC.createGain();
  o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 420; g.gain.value = 0;
  o.connect(f); o2.connect(f); f.connect(g); g.connect(sfxBus); o.start(); o2.start(); return { o, o2, f, g, v: null };
}
function buildAmbience() {
  const rumble = loopNoise('lowpass', 170, 0.5), hum = loopNoise('bandpass', 520, 0.4), wind = loopNoise('bandpass', 380, 0.5);
  for (const n of [rumble, hum, wind]) n.g.connect(sfxBus);
  A2.amb = { rumble, hum, wind };
}
function chirp(t, f, n, vol) { for (let k = 0; k < n; k++) { const tt = t + k * rand(0.07, 0.12); sweep(tt, f * rand(1, 1.25), f * rand(0.7, 0.9), rand(0.05, 0.09), vol); } }
function updateAudio2(dt) {
  if (!AC || !A2.amb) return;
  const t = AC.currentTime, st = game.state, live = st === 'play' || st === 'metro' || st === 'scope' || st === 'lift';
  updateSiren(dt);
  const f = focusPos(), indoors = (typeof indoorAt === 'function' && indoorAt(player.pos.x, player.pos.z, player.pos.y)) || game.inClub, high = player.pos.y > 60;
  const k = live ? (indoors ? 0.35 : 1) : 0;
  // city bed
  let busy = 0; for (const v of vehicles) if (v.speed > 2 && dist2(v.pos.x, v.pos.z, f.x, f.z) < 120 * 120) busy++;
  A2.amb.rumble.g.gain.setTargetAtTime(k * (0.02 + Math.min(busy, 20) * 0.0025) * (high ? 0.4 : 1), t, 0.8);
  A2.amb.hum.g.gain.setTargetAtTime(k * 0.006 * (1 - NIGHT * 0.5), t, 0.8);
  A2.amb.wind.g.gain.setTargetAtTime(k * (0.006 + (high ? 0.03 : 0) + weather.rain * 0.01) * (0.7 + 0.3 * Math.sin(game.elapsed * 0.4)), t, 0.6);
  if (live && !indoors && !high) {
    A2.birdsT -= dt;
    if (A2.birdsT <= 0) { A2.birdsT = rand(2.5, 7); if (NIGHT < 0.4 && weather.rain < 0.3) chirp(t, rand(2600, 4200), randi(2, 5), 0.012); }
    A2.crickT -= dt;
    if (A2.crickT <= 0) { A2.crickT = rand(0.6, 1.4); if (NIGHT > 0.6 && weather.rain < 0.3) for (let q = 0; q < 3; q++) tone('sine', 4400 + rand(-80, 80), t + q * 0.06, 0.04, 0.006); }
    // distant city events: honks, far sirens, a dog
    A2.eventT -= dt;
    if (A2.eventT <= 0) {
      A2.eventT = rand(12, 30); const r = Math.random();
      if (r < 0.45) { const lp = rand(600, 1100); tone('sawtooth', 415, t, rand(0.2, 0.5), 0.012, null, lp); tone('sawtooth', 523, t, rand(0.2, 0.5), 0.01, null, lp); }
      else if (r < 0.75 && wanted.stars === 0) { for (let q = 0; q < 6; q++) { const o = AC.createOscillator(), g = AC.createGain(), lp2 = AC.createBiquadFilter(); o.type = 'triangle'; lp2.type = 'lowpass'; lp2.frequency.value = 900; o.frequency.setValueAtTime(650, t + q * 1.2); o.frequency.linearRampToValueAtTime(1300, t + q * 1.2 + 0.6); o.frequency.linearRampToValueAtTime(650, t + q * 1.2 + 1.2); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.008, t + 1.5); g.gain.linearRampToValueAtTime(0.0001, t + 7); o.connect(lp2); lp2.connect(g); g.connect(sfxBus); sendVerb(g, 0.5); o.start(t + q * 1.2); o.stop(t + q * 1.2 + 1.25); } }
      else { for (let q = 0; q < randi(2, 3); q++) { nburst(t + q * 0.35, 0.12, 0.03, 'bandpass', 700, 400, 3, 1200, 0.6); sweep(t + q * 0.35, 420, 300, 0.12, 0.015, 0.4, 'sawtooth'); } }
    }
  }
  // nearby AI engines (3 voices on the closest moving cars)
  const near = live ? vehicles.filter(v => v !== player.car && !v.dead && (v.driver === 'ai' || v.speed > 1)).map(v => [v, camera.position.distanceTo(v.pos)]).filter(a => a[1] < 50).sort((a, b) => a[1] - b[1]).slice(0, 3) : [];
  A2.traffic.forEach((voice, i) => {
    const n = near[i];
    if (!n) { voice.g.gain.setTargetAtTime(0, t, 0.2); voice.v = null; return; }
    const [v, d] = n, K = ENGINE_KINDS[v.type] || ENGINE_KINDS.sedan, sp = Math.abs(v.vF), rpm = clamp(0.2 + (sp % 12) / 12 * 0.6 + v.throttle * 0.2, 0, 1);
    // doppler from the closing speed
    const dx = v.pos.x - camera.position.x, dz = v.pos.z - camera.position.z, L = Math.hypot(dx, dz) || 1, closing = -(v.vel.x * dx + v.vel.y * dz) / L, dop = clamp(1 + closing / 340 * 3, 0.85, 1.2);
    const fr = (K.idle + rpm * (K.red - K.idle) * 0.6) * K.tone * dop;
    voice.o.frequency.setTargetAtTime(fr, t, 0.08); voice.o2.frequency.setTargetAtTime(fr * 0.5, t, 0.08);
    voice.f.frequency.setTargetAtTime(250 + rpm * 700, t, 0.1);
    voice.g.gain.setTargetAtTime(att(d * 1.8, 0.03) * (v.t.van ? 1.2 : 1) * (indoors ? 0.3 : 1), t, 0.1);
  });
  // car doors
  if (A2.lastCar !== player.car) { if (st === 'play' && (A2.lastCar || player.car)) SFX.door(!!player.car); A2.lastCar = player.car; }
  // footsteps
  if (st === 'play' && !player.car && !player.dead && player.human) {
    const sp = Math.hypot(player.vel.x, player.vel.z), ph = player.human.phase;
    if (sp > 0.6 && player.pos.y < surfaceAt(player.pos.x, player.pos.z, player.pos.y) + 0.15) {
      const stepN = Math.floor(ph / Math.PI);
      if (stepN !== A2.stepPhase) { A2.stepPhase = stepN; SFX.step(clamp(sp / 6, 0.4, 1.2), weather.wet > 0.4 && !indoors); }
    }
  }
}
function radioOut() { return musicIn || musicBus; }

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get buildAmbience() { return buildAmbience; }, get buildTrafficVoice() { return buildTrafficVoice; }, get radioOut() { return radioOut; } });

export { updateAudio2 };

// world/weather.js — rain and weather-driven sky
// Code moved verbatim from the single-file EonCity.html (former section 10_polish)
import * as THREE from 'three';
import { hooks, defineHooks } from '../core/hooks.js';
import { clamp, lerp, rand } from '../core/utils.js';
import { game } from '../core/state.js';
import { HQ, camera, scene } from '../core/renderer.js';
import { AC, kick, noise, noiseBuf, sfxBus } from '../audio/audio-core.js';
import { uSkyHorB, uSkyTopB } from './building-shader.js';
import { cityGround } from './city.js';
import { NIGHT, hemi, skyUniforms, sun } from './sky.js';
import { player } from '../gameplay/player.js';

// ---------------------------------------------------------------- weather: rain, wet roads, thunder
const weather = { rain: 0, target: 0, t: 150, wet: 0, flash: 0, thunderT: 12, audio: null };
const RAIN_MAX = 1600;
function resetWeather() { weather.rain = weather.target = weather.wet = weather.flash = 0; weather.t = rand(150, 260); }
const rainGeo = new THREE.BufferGeometry(); rainGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RAIN_MAX * 6), 3));
const rainLines = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xaebdd2, transparent: true, opacity: 0.42, depthWrite: false }));
rainLines.frustumCulled = false; rainLines.visible = false; scene.add(rainLines);
const drops = new Float32Array(RAIN_MAX * 3); let dropsInit = false;
function updateWeather(dt) {
  weather.t -= dt;
  if (weather.t <= 0) { weather.t = rand(120, 260); weather.target = Math.random() < 0.33 ? rand(0.55, 1) : 0; }
  const k = weather.target > weather.rain ? 0.05 : 0.035;
  weather.rain += clamp(weather.target - weather.rain, -k * dt, k * dt);
  weather.wet += clamp((weather.rain > 0.15 ? 1 : 0) - weather.wet, -0.012 * dt, 0.06 * dt);
  const cap = HQ() ? RAIN_MAX : RAIN_MAX * 0.5, n = Math.floor(cap * weather.rain), show = n > 0 && !game.inClub && game.state !== 'menu' && !hooks.indoorAt(camera.position.x, camera.position.z, camera.position.y);
  rainLines.visible = show;
  if (show) {
    const cp = camera.position, arr = rainGeo.attributes.position.array, wind = 3;
    if (!dropsInit) { dropsInit = true; for (let i = 0; i < RAIN_MAX; i++) { drops[i * 3] = cp.x + rand(-28, 28); drops[i * 3 + 1] = cp.y + rand(-8, 22); drops[i * 3 + 2] = cp.z + rand(-28, 28); } }
    for (let i = 0; i < n; i++) {
      let x = drops[i * 3], y = drops[i * 3 + 1], z = drops[i * 3 + 2];
      y -= 24 * dt; x += wind * dt;
      if (y < Math.max(0, cp.y - 12) || Math.abs(x - cp.x) > 30 || Math.abs(z - cp.z) > 30) { x = cp.x + rand(-28, 28); z = cp.z + rand(-28, 28); y = cp.y + rand(4, 22); }
      drops[i * 3] = x; drops[i * 3 + 1] = y; drops[i * 3 + 2] = z;
      arr.set([x, y, z, x - wind * 0.035, y + 0.75, z], i * 6);
    }
    rainGeo.setDrawRange(0, n * 2); rainGeo.attributes.position.needsUpdate = true;
  }
  if (cityGround) { cityGround.material.roughness = lerp(0.95, 0.3, weather.wet); cityGround.material.color.setScalar(lerp(1, 0.72, weather.wet)); }
  // rain hiss + thunder
  if (AC) {
    if (!weather.audio) {
      const s = AC.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
      const f = AC.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1400; f.Q.value = 0.4;
      const g = AC.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(sfxBus); s.start(); weather.audio = { g, f };
    }
    const lvl = (game.state === 'play' || game.state === 'cutscene') ? weather.rain * (game.inClub ? 0.015 : player.car ? 0.05 : 0.08) : 0;
    weather.audio.g.gain.setTargetAtTime(lvl, AC.currentTime, 0.3);
  }
  weather.flash = Math.max(0, weather.flash - dt * 3);
  if (weather.rain > 0.7 && !game.inClub) {
    weather.thunderT -= dt;
    if (weather.thunderT <= 0) {
      weather.thunderT = rand(14, 40); weather.flash = 1;
      const delay = rand(0.4, 2.2);
      setTimeout(() => { if (AC) { const t = AC.currentTime; noise(t, 3, 0.5, 'lowpass', 220, null, 50); kick(t, 0.4); } }, delay * 1000);
    }
  }
}
// called at the end of updateSky: overcast sky, shorter fog, lightning
function weatherSky() {
  hooks.updateEnvironment(); uSkyTopB.value.copy(skyUniforms.top.value); uSkyHorB.value.copy(skyUniforms.hor.value);
  // clearer view from the top of the Eon Tower
  if (game.state === 'scope') { scene.fog.near *= 3; scene.fog.far = Math.min(scene.fog.far * 2.4, camera.far * 0.95); }
  else if (camera.position.y > 40) { const k = 1 + Math.min(2.2, (camera.position.y - 40) / 50); scene.fog.near *= k; scene.fog.far = Math.min(scene.fog.far * k, camera.far * 0.95); }
  const r = weather.rain; skyUniforms.uCover.value = 0.45 + 0.55 * r;   // rain brings the cloud in
  if (r <= 0.001 && weather.flash <= 0) return;
  skyUniforms.uCloudC.value.lerp(_wc.setRGB(0.5, 0.53, 0.58).multiplyScalar(lerp(0.2, 1, 1 - NIGHT)), r * 0.85);
  const grey = _wc.setRGB(0.36, 0.4, 0.45).multiplyScalar(lerp(0.12, 1, 1 - NIGHT));
  skyUniforms.top.value.lerp(grey, r * 0.75); skyUniforms.hor.value.lerp(grey, r * 0.7);
  scene.fog.color.lerp(grey, r * 0.75);
  scene.fog.near *= 1 - 0.55 * r; scene.fog.far *= 1 - 0.45 * r;
  sun.intensity *= 1 - 0.7 * r;
  if (weather.flash > 0) { const f = weather.flash; hemi.intensity += f * 2.5; skyUniforms.hor.value.lerp(_wc.setRGB(0.85, 0.88, 1), f * 0.6); skyUniforms.top.value.lerp(_wc.setRGB(0.6, 0.65, 0.8), f * 0.5); }
}
const _wc = new THREE.Color();

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get resetWeather() { return resetWeather; }, get weather() { return weather; }, get weatherSky() { return weatherSky; } });

export { updateWeather, weather };

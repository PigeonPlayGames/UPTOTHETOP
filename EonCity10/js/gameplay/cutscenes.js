// gameplay/cutscenes.js — cutscene camera and scenes
// Code moved verbatim from the single-file EonCity.html (former section 07_story)
import * as THREE from 'three';
import { hooks } from '../core/hooks.js';
import { $, V3, clamp, dist2 } from '../core/utils.js';
import { game } from '../core/state.js';
import { camera, scene } from '../core/renderer.js';
import { gamepadActive, gpPressed, lockPointer, mouse, pollGamepad, pressed, touchMode } from '../core/input.js';
import { AC } from '../audio/audio-core.js';
import { setEngine, setHorn, setSiren } from '../audio/engine.js';
import { setRadio } from '../audio/radio.js';
import { groundAt, rayBuildings } from '../world/city.js';
import { NIGHT, _v1 } from '../world/sky.js';
import { Human } from '../entities/human.js';
import { vehicles } from '../entities/vehicle.js';
import { cam, exitVehicle, player } from './player.js';
import { peds } from './peds.js';
import { fade, setPrompt, setVis } from '../ui/hud.js';
import { castOf } from '../data/looks.js';
import { setSubCur, showSub, speak, stopSpeech, subCur, subQ, voiceBlip } from './dialogue.js';

// ---------------------------------------------------------------- cutscenes
const cine = { sc: null };
const cineLight = new THREE.PointLight(0xffe8d0, 0, 14, 1.4); scene.add(cineLight);
const _s2 = new V3(), _s3 = new V3();
const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
function playScene(sc, onDone) {
  cine.sc = sc; cine.onDone = onDone; cine.i = -1; cine.ending = false; cine.tapped = false; cine.skipReq = false; cine.look = null;
  game.state = 'cutscene'; setEngine(false); setHorn(false); if (AC) setSiren(0); setRadio(false); setPrompt(null);
  if (player.car) { const v = player.car; v.vel.set(0, 0); exitVehicle(); }
  setVis('hud', false); setVis('touchUI', false); $('phonePeek').classList.add('hidden');
  subQ.length = 0; setSubCur(null);
  const f = [Math.sin(sc.face || 0), Math.cos(sc.face || 0)], r = [-f[1], f[0]];
  cine.f = f; cine.r = r; cine.actors = {};
  for (const a of sc.cast || []) {
    const h = new Human(Object.assign({}, castOf(a.id).look)); h.gun.visible = !!a.armed;
    const x = sc.S.x + r[0] * a.rel[0] + f[0] * a.rel[1], z = sc.S.z + r[1] * a.rel[0] + f[1] * a.rel[1];
    h.g.position.set(x, groundAt(x, z), z); h.g.rotation.y = (sc.face || 0) + (a.turn || 0);
    cine.actors[a.id] = { h, anim: a.anim || 'idle', off: Math.random() * 10 };
  }
  const ph = player.human;
  ph.fall = 0; ph.body.rotation.set(0, 0, 0); ph.body.position.y = 0; ph.gun.visible = false; ph.g.visible = true;
  if (sc.player !== 'keep') {
    const P = new V3(sc.S.x + f[0] * 2.3, 0, sc.S.z + f[1] * 2.3); P.y = groundAt(P.x, P.z);
    player.pos.copy(P); player.heading = (sc.face || 0) + Math.PI;
  }
  player.vel.set(0, 0, 0); ph.g.position.copy(player.pos); ph.g.rotation.y = player.heading;
  cine.actors.you = { h: ph, anim: 'idle', off: 3, isPlayer: true };
  for (let i = peds.length - 1; i >= 0; i--) { const p = peds[i]; if (!p.mission && dist2(p.pos.x, p.pos.z, sc.S.x, sc.S.z) < 14 * 14) p.dispose(); }
  for (let i = vehicles.length - 1; i >= 0; i--) { const v = vehicles[i]; if (!v.persistent && v.driver !== 'ai' && dist2(v.pos.x, v.pos.z, sc.S.x, sc.S.z) < 6 * 6) v.dispose(); }
  const el = $('cine'); el.classList.remove('hidden'); void el.offsetWidth; el.classList.add('on');
  $('cineSkip').textContent = gamepadActive ? 'Ⓐ NEXT LINE  ·  Ⓑ SKIP' : touchMode ? 'TAP: NEXT LINE  ·  TAP HERE TO SKIP' : 'CLICK / SPACE: NEXT LINE  ·  ESC or X: SKIP';
  const tt = $('cineTitle'); tt.querySelector('.a').textContent = sc.sub || ''; tt.querySelector('.b').textContent = sc.title || '';
  tt.classList.toggle('show', !!sc.title); clearTimeout(cine.titleT); cine.titleT = setTimeout(() => tt.classList.remove('show'), 3400);
  nextLine();
}
function shotPose(name, L) {
  const sc = cine.sc, S = sc.S, f = cine.f, r = cine.r;
  if (typeof name === 'object') return { pos: new V3(...name.pos), look: new V3(...name.look), drift: new V3(...(name.drift || [0, 0, 0])), fov: name.fov || 55, raw: true };
  const P = [S.x + f[0] * 2.3, S.z + f[1] * 2.3], M = [(S.x + P[0]) / 2, (S.z + P[1]) / 2];
  const at = (b, dr, df, y) => new V3(b[0] + r[0] * dr + f[0] * df, groundAt(b[0], b[1]) + y, b[1] + r[1] * dr + f[1] * df);
  const vr = k => new V3(r[0] * k, 0, r[1] * k), vf = k => new V3(f[0] * k, 0, f[1] * k), Sb = [S.x, S.z];
  switch (name) {
    case 'establish': return { pos: at(M, 9, 17, 11), look: at(M, 0, 0, 1.3), drift: new V3(0, -5.5, 0).add(vr(-3)), fov: 55 };
    case 'wide': return { pos: at(M, 5, 9, 3.2), look: at(M, 0, 0, 1.3), drift: vr(-1.6), fov: 55 };
    case 'two': return { pos: at(M, 5.4, 0.3, 1.6), look: at(M, 0, 0, 1.45), drift: vf(0.6), fov: 50 };
    case 'two2': return { pos: at(M, -5.4, 0.3, 1.7), look: at(M, 0, 0, 1.45), drift: vf(-0.5), fov: 50 };
    case 'boss': return { pos: at(P, 0.6, 1.4, 1.8), look: at(Sb, 0, 0, 1.62), drift: vr(0.18), fov: 48 };
    case 'you': return { pos: at(Sb, -1.3, -0.4, 1.8), look: at(P, 0, 0, 1.62), drift: vr(-0.15), fov: 48 };
    case 'close': return { pos: at(Sb, 0.5, 2.0, 1.72), look: at(Sb, 0, 0, 1.55), drift: vf(-0.3), fov: 40 };
    case 'closeyou': return { pos: at(P, -0.5, -2.0, 1.72), look: at(P, 0, 0, 1.55), drift: vf(0.3), fov: 40 };
    case 'low': return { pos: at(Sb, -0.9, 2.6, 0.45), look: at(Sb, 0, 0, 1.95), drift: vr(0.4), fov: 50 };
    default: return { pos: at(M, 5.4, 0.3, 1.6), look: at(M, 0, 0, 1.45), drift: vf(0.6), fov: 50 };
  }
}
function clampShot(p) {
  if (p.raw) return p;
  const d = _v1.copy(p.pos).sub(p.look), L = d.length(); d.normalize();
  const t = rayBuildings(p.look.x, p.look.y, p.look.z, d.x, d.y, d.z, L + 0.3);
  if (t < L + 0.3) p.pos.copy(p.look).addScaledVector(d, Math.max(0.6, t - 0.35));
  return p;
}
function nextLine() {
  const sc = cine.sc; cine.i++;
  if (cine.i >= sc.lines.length) { endScene(); return; }
  const L = sc.lines[cine.i];
  cine.t = 0; cine.typed = 0; cine.blipT = 0;
  cine.dur = L.dur || clamp(1.5 + L.text.length * 0.055, 2.8, 7.5);
  const pose = clampShot(shotPose(L.shot || 'two', L));
  cine.blend = !!L.blend && !!cine.pose; cine.from = cine.pose ? { pos: camera.position.clone(), look: cine.lookNow.clone() } : null;
  cine.pose = pose;
  if (L.ev) L.ev();
  stopSpeech();
  const myI = cine.i, mySc = cine.sc;
  cine.spokeAt = null;
  cine.speech = speak(L.who, L.text, () => { if (cine.i === myI && cine.sc === mySc) cine.spokeAt = cine.t; });
}
function cineUpdate(dt) {
  const sc = cine.sc; if (!sc) return;
  hooks.simulate(dt);
  const L = sc.lines[Math.min(cine.i, sc.lines.length - 1)];
  cine.t += dt;
  // camera
  const p = cine.pose, k = ease(clamp(cine.t / cine.dur, 0, 1));
  const pos = _s2.copy(p.pos).addScaledVector(p.drift, k), look = _s3.copy(p.look);
  if (cine.blend && cine.from) { const b = ease(clamp(cine.t / 1.1, 0, 1)); pos.lerpVectors(cine.from.pos, pos, b); look.lerpVectors(cine.from.look, look, b); }
  camera.position.copy(pos); camera.lookAt(look); cine.lookNow = (cine.lookNow || new V3()).copy(look);
  if (Math.abs(camera.fov - p.fov) > 0.05) { camera.fov = p.fov; camera.updateProjectionMatrix(); } cam.fov = camera.fov;
  // key light that follows the camera so faces read at night
  cineLight.position.set(pos.x, pos.y + 1.2, pos.z); cineLight.intensity = 6 + NIGHT * 30;
  // actors
  for (const id in cine.actors) {
    if (cine.actors[id].isPlayer) cine.actors[id].h.gun.visible = false;
    const a = cine.actors[id], talking = L && L.who === id;
    const anim = (L && L.anims && L.anims[id]) || (talking && L.anim) || a.anim;
    a.h.pose(anim, game.elapsed + a.off, talking && (cine.speech ? !cine.speech.ended : cine.typed < L.text.length + 6));
  }
  // subtitles (typewriter + voice)
  if (L) {
    const before = Math.floor(cine.typed); cine.typed += dt * 46;
    const n = Math.min(L.text.length, Math.floor(cine.typed));
    if (n !== before || cine.i !== cine.shownI) { cine.shownI = cine.i; showSub(L.who, L.text.slice(0, n) + (n < L.text.length ? '<span style="opacity:0">' + L.text.slice(n) + '</span>' : ''), false); setVis('sub', true); }
    cine.blipT -= dt; if (!cine.speech && n < L.text.length && cine.blipT <= 0) { cine.blipT = 0.075; voiceBlip(L.who); }
  }
  // input
  const gp = pollGamepad();
  const adv = pressed.Space || pressed.Enter || pressed.KeyE || mouse.leftPressed || cine.tapped || (gp && gpPressed[0]);
  const skip = pressed.Escape || pressed.KeyX || cine.skipReq || (gp && (gpPressed[1] || gpPressed[9]));
  for (const k in pressed) delete pressed[k]; mouse.leftPressed = false; cine.tapped = false; cine.skipReq = false;
  if (cine.ending) return;
  if (skip) { endScene(); return; }
  if (adv) { if (L && cine.typed < L.text.length) cine.typed = 1e6; else nextLine(); return; }
  const sp = cine.speech;
  if (sp && (sp.started || cine.t < 1.2)) { if ((sp.ended && cine.t > 0.8 && cine.t - (cine.spokeAt || cine.t) > 0.35) || cine.t > Math.max(cine.dur * 2.6, 14)) nextLine(); }
  else if (cine.t > cine.dur) nextLine();
}
function endScene() {
  if (cine.ending) return; cine.ending = true;
  const sc = cine.sc;
  for (const l of sc.lines) if (l.ev && sc.lines.indexOf(l) > cine.i) l.ev();   // skipped events still happen
  stopSpeech(); cine.speech = null;
  fade(() => {
    for (const id in cine.actors) if (!cine.actors[id].isPlayer) cine.actors[id].h.dispose();
    $('cine').classList.remove('on'); setTimeout(() => { if (game.state !== 'cutscene') $('cine').classList.add('hidden'); }, 750);
    $('cineTitle').classList.remove('show'); setVis('sub', false);
    const h = player.human; h.pose('idle', 0, false); h.headG.rotation.set(0, 0, 0); h.gun.visible = player.weapon !== 'fist';
    cam.yaw = player.heading; cam.pitch = -0.15; cam.lock = null;
    cine.sc = null; cine.pose = null; cineLight.intensity = 0;
    setVis('hud', true); setVis('touchUI', touchMode);
    game.state = 'play'; lockPointer();
    if (cine.onDone) cine.onDone();
  });
}
$('cine').addEventListener('pointerdown', e => { if (e.target.id === 'cineSkip') cine.skipReq = true; else cine.tapped = true; });

export { cineLight, cineUpdate, playScene };

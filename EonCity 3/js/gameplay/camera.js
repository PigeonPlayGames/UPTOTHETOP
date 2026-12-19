// gameplay/camera.js — chase camera and menu camera
// Code moved verbatim from the single-file EonCity.html (former section 05_game)
import * as THREE from 'three';
import { hooks } from '../core/hooks.js';
import { V3, clamp, lerp, rand } from '../core/utils.js';
import { game } from '../core/state.js';
import { camera, scene } from '../core/renderer.js';
import { I } from '../core/input.js';
import { rayBuildings } from '../world/city.js';
import { cam, lerpAngle, player } from './player.js';

// ---------------------------------------------------------------- camera
const _ct = new V3(), _cd = new V3(), _cf = new V3();
function updateCamera(dt) {
  if (hooks.stuntCamera()) return;
  if (player.plane && !player.dead) { hooks.planeCamera(dt); return; }
  const p = player;
  let dist, target = _ct, fovT = 65;
  if (p.car && !p.dead) {
    const v = p.car;
    if (I.lookActive) { cam.carOff -= I.lookX; cam.carPitch = clamp(cam.carPitch - I.lookY, -0.7, 0.35); cam.lookT = 1.6; }
    else { cam.lookT -= dt; if (cam.lookT <= 0) { cam.carOff = lerp(cam.carOff, 0, 1 - Math.exp(-2.5 * dt)); cam.carPitch = lerp(cam.carPitch, -0.18 + (player.car && !player.car.air ? clamp(player.car.pitch, -0.45, 0.45) * 0.5 : 0), 1 - Math.exp(-2.5 * dt)); } }
    let base = v.heading;
    if (v.speed > 4 && v.vF > -2) base = lerpAngle(v.heading, Math.atan2(v.vel.x, v.vel.y), 0.4);
    cam.yaw = lerpAngle(cam.yaw, base + cam.carOff, 1 - Math.exp(-(cam.lookT > 0 ? 20 : 4.5) * dt));
    cam.pitch = cam.carPitch;
    dist = (cam.far ? 11 : 7.4) + v.speed * 0.035 + (v.t.van ? 1.6 : 0);
    target.set(v.pos.x, v.pos.y + 1.4 + (v.t.van ? 0.8 : 0), v.pos.z);
    fovT = 64 + clamp(v.speed * 0.32, 0, 20);
  } else {
    if (game.state === 'play') { cam.yaw -= I.lookX; cam.pitch = clamp(cam.pitch - I.lookY, -1.25, 0.9); }
    if (cam.lock && cam.lock.alive) {
      const t = cam.lock, dx = t.pos.x - p.pos.x, dz = t.pos.z - p.pos.z, hd = Math.hypot(dx, dz);
      if (hd > 70) cam.lock = null;
      else { const k = 1 - Math.exp(-9 * dt); cam.yaw = lerpAngle(cam.yaw, Math.atan2(dx, dz), k); cam.pitch = lerp(cam.pitch, clamp(Math.atan2(t.pos.y + 1.2 - (p.pos.y + 1.6), hd), -0.8, 0.6), k); }
    }
    const aim = I.aim && p.weapon !== 'fist' && game.state === 'play';
    dist = aim ? 2.4 : 4.4; fovT = aim ? 48 : 65;
    const sh = aim ? 0.75 : 0.45, rx = -Math.cos(cam.yaw), rz = Math.sin(cam.yaw);
    target.set(p.pos.x + rx * sh, p.pos.y + 1.6, p.pos.z + rz * sh);
    if (p.dead) { dist = 6 + game.downT * 1.5; cam.yaw += dt * 0.3; cam.pitch = lerp(cam.pitch, -0.6, dt); }
  }
  const cp = Math.cos(cam.pitch);
  _cf.set(Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), Math.cos(cam.yaw) * cp);
  _cd.copy(target).addScaledVector(_cf, -dist);
  // keep the camera out of buildings
  const dx = _cd.x - target.x, dy = _cd.y - target.y, dz = _cd.z - target.z, L = Math.hypot(dx, dy, dz);
  const t = rayBuildings(target.x, target.y, target.z, dx / L, dy / L, dz / L, L);
  if (t < L) _cd.copy(target).addScaledVector(_cf, -Math.max(0.5, t - 0.35));
  _cd.y = Math.max(_cd.y, hooks.surfaceAt(_cd.x, _cd.z, target.y - 1.6) + 0.35, hooks.waterCamFloor(_cd.x, _cd.z));
  if (game.inClub) _cd.y = Math.min(_cd.y, hooks.INT.h - 0.6);
  { const room = hooks.indoorAt(target.x, target.z, target.y); if (room) _cd.y = Math.min(_cd.y, room.ceil - 0.45); }
  camera.position.copy(_cd);
  if (cam.shake > 0) { camera.position.x += rand(-1, 1) * cam.shake * 0.3; camera.position.y += rand(-1, 1) * cam.shake * 0.3; cam.shake = Math.max(0, cam.shake - dt * 2.5); }
  camera.lookAt(_cd.x + _cf.x * 10, _cd.y + _cf.y * 10, _cd.z + _cf.z * 10);
  if (player.drunk) camera.rotateZ(Math.sin(game.elapsed * 1.1) * 0.045 * player.drunk);
  cam.fov = lerp(cam.fov, fovT, 1 - Math.exp(-8 * dt));
  if (Math.abs(camera.fov - cam.fov) > 0.05) { camera.fov = cam.fov; camera.updateProjectionMatrix(); }
}
let menuAng = 0;
function menuCamera(dt) {
  menuAng += dt * 0.05;
  const r = 230, x = Math.cos(menuAng) * r, z = Math.sin(menuAng) * r;
  camera.position.set(x, 95 + Math.sin(menuAng * 2) * 15, z);
  camera.lookAt(x * 0.2, 25, z * 0.2);
  player.pos.set(x * 0.4, 0, z * 0.4);
  if (camera.fov !== 60) { camera.fov = 60; camera.updateProjectionMatrix(); }
}
// ---------------------------------------------------------------- headlight
const headlight = new THREE.SpotLight(0xfff1d0, 0, 70, 0.55, 0.5, 1.2); scene.add(headlight, headlight.target);

export { _cd, _cf, _ct, headlight, menuCamera, updateCamera };

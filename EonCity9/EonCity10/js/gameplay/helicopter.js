// gameplay/helicopter.js — police helicopter
// Code moved verbatim from the single-file EonCity.html (former section 10_polish)
import * as THREE from 'three';
import { hooks, defineHooks } from '../core/hooks.js';
import { V3, clamp, dist2, lerp, rand } from '../core/utils.js';
import { game } from '../core/state.js';
import { HQ, camera, scene } from '../core/renderer.js';
import { AC, att, noiseBuf, sfxBus } from '../audio/audio-core.js';
import { SFX } from '../audio/sfx.js';
import { softTex } from '../world/textures.js';
import { lambert } from '../world/batches.js';
import { groundAt, lineClear } from '../world/city.js';
import { NIGHT } from '../world/sky.js';
import { addTracer, fxExplosion, fxSparks, removeObj, smoke } from '../core/particles.js';
import { barBlue, barRed } from '../entities/vehicle.js';
import { camShake, damagePlayer, focusPos, lerpAngle, player } from './player.js';
import { _hp, _m } from './combat.js';
import { crime, wanted } from './police.js';
import { toast } from '../ui/hud.js';

// ---------------------------------------------------------------- police helicopter (4+ stars)
const heli = { obj: null, pos: new V3(), vel: new V3(), hp: 0, dead: false, t: 0, shootT: 2.5, leaving: false, audio: null };
function buildHeli() {
  const g = new THREE.Group(), L = c => lambert(c);
  const parts = [[new THREE.BoxGeometry(2, 1.7, 4.4), L(0x14213d), 0, 0, 0], [new THREE.BoxGeometry(2.04, 0.5, 4.45), L(0xe8e8e8), 0, -0.35, 0], [new THREE.BoxGeometry(1.7, 1.1, 1.2), lambert(0x1b2733), 0, 0.15, 2.15],
    [new THREE.BoxGeometry(0.45, 0.45, 4.6), L(0x14213d), 0, 0.35, -4.3], [new THREE.BoxGeometry(0.15, 1.3, 0.9), L(0x14213d), 0, 0.9, -6.3],
    [new THREE.BoxGeometry(0.12, 0.12, 3.8), L(0x222222), -0.85, -1.25, 0], [new THREE.BoxGeometry(0.12, 0.12, 3.8), L(0x222222), 0.85, -1.25, 0]];
  for (const [geo, m, x, y, z] of parts) { const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); mesh.castShadow = HQ(); g.add(mesh); }
  heli.rotor = new THREE.Group(); heli.rotor.position.y = 1.15; g.add(heli.rotor);
  const blade = new THREE.BoxGeometry(11, 0.06, 0.35); heli.rotor.add(new THREE.Mesh(blade, lambert(0x111111))); const b2 = new THREE.Mesh(blade, lambert(0x111111)); b2.rotation.y = Math.PI / 2; heli.rotor.add(b2);
  heli.tail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.6, 0.2), lambert(0x111111)); heli.tail.position.set(0.15, 0.9, -6.3); g.add(heli.tail);
  heli.lightR = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.15, 0.2), barRed); heli.lightR.position.set(-1.05, -0.2, 0.5); g.add(heli.lightR);
  heli.lightB = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.15, 0.2), barBlue); heli.lightB.position.set(1.05, -0.2, 0.5); g.add(heli.lightB);
  // searchlight beam + pool on the ground
  heli.beam = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 20, 1, true).translate(0, -0.5, 0), new THREE.MeshBasicMaterial({ color: 0xfff6d8, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.FrontSide, toneMapped: false }));
  heli.spot = new THREE.Mesh(new THREE.CircleGeometry(4.5, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff2c8, map: softTex, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6 }));
  scene.add(g, heli.beam, heli.spot); heli.obj = g;
}
function heliRemove() { if (heli.obj) { removeObj(heli.obj); removeObj(heli.beam); removeObj(heli.spot); } heli.obj = null; if (heli.audio) heli.audio.g.gain.setTargetAtTime(0, AC.currentTime, 0.3); }
function heliSees() { if (!heli.obj || heli.dead || heli.leaving) return false; const f = focusPos(); return dist2(heli.pos.x, heli.pos.z, f.x, f.z) < 150 * 150 && lineClear(heli.pos.x, heli.pos.y - 2, heli.pos.z, f.x, f.y + 1.2, f.z); }
function damageHeli(n) {
  if (!heli.obj || heli.dead) return;
  heli.hp -= n; fxSparks(heli.pos.x, heli.pos.y, heli.pos.z, 3);
  if (heli.hp <= 0) {
    heli.dead = true; heli.vel.set(rand(-4, 4), 0, rand(-4, 4));
    fxExplosion(heli.pos.x, heli.pos.y, heli.pos.z); SFX.boom(camera.position.distanceTo(heli.pos));
    toast('<b>Chopper down!</b>', 2.5); player.stats.cops++; crime('killCop');
  }
}
function updateHeli(dt) {
  const f = focusPos(), want = wanted.stars >= 4 && !player.dead && game.state === 'play' && !game.inClub;
  if (want && (!heli.obj || heli.leaving) && !heli.dead) {
    if (!heli.obj) { buildHeli(); const a = rand(0, Math.PI * 2); heli.pos.set(f.x + Math.sin(a) * 160, 55, f.z + Math.cos(a) * 160); heli.vel.set(0, 0, 0); heli.hp = 260; heli.shootT = 3; }
    heli.leaving = false; heli.dead = false;
  }
  if (!heli.obj) return;
  heli.t += dt;
  if (heli.dead) {
    heli.vel.y -= 14 * dt; heli.pos.addScaledVector(heli.vel, dt); heli.obj.rotation.y += dt * 5;
    if (Math.random() < dt * 30) smoke.emit(heli.pos.x, heli.pos.y, heli.pos.z, { vy: 1, life: 2, size: 1.6, end: 4, color: 0x222222 });
    heli.beam.visible = heli.spot.visible = false;
    if (heli.pos.y <= 1.5) { fxExplosion(heli.pos.x, 1, heli.pos.z); SFX.boom(camera.position.distanceTo(heli.pos)); camShake(0.6); heliRemove(); heli.dead = false; }
  } else {
    if (!want) heli.leaving = true;
    let tx, ty, tz;
    if (heli.leaving) { tx = heli.pos.x + heli.vel.x * 4 + 40; ty = 90; tz = heli.pos.z + heli.vel.z * 4 + 40; if (dist2(heli.pos.x, heli.pos.z, f.x, f.z) > 320 * 320) { heliRemove(); return; } }
    else { tx = f.x + Math.sin(heli.t * 0.35) * 28; ty = 36 + Math.sin(heli.t * 0.5) * 4; tz = f.z + Math.cos(heli.t * 0.35) * 28; }
    const dx = tx - heli.pos.x, dy = ty - heli.pos.y, dzz = tz - heli.pos.z;
    heli.vel.x = lerp(heli.vel.x, clamp(dx * 0.7, -32, 32), dt * 1.2); heli.vel.y = lerp(heli.vel.y, clamp(dy, -8, 8), dt * 2); heli.vel.z = lerp(heli.vel.z, clamp(dzz * 0.7, -32, 32), dt * 1.2);
    heli.pos.addScaledVector(heli.vel, dt);
    const sp = Math.hypot(heli.vel.x, heli.vel.z);
    const face = Math.atan2(f.x - heli.pos.x, f.z - heli.pos.z);
    heli.yaw = lerpAngle(heli.yaw || 0, sp > 6 ? Math.atan2(heli.vel.x, heli.vel.z) : face, dt * 1.5); heli.obj.rotation.set(0, heli.yaw, 0);
    heli.obj.rotateX(clamp(sp * 0.012, 0, 0.3));
    // searchlight on the player
    const seen = !heli.leaving;
    heli.beam.visible = heli.spot.visible = seen;
    if (seen) {
      heli.spot.position.set(lerp(heli.spot.position.x, f.x, dt * 3), groundAt(f.x, f.z) + 0.08, lerp(heli.spot.position.z, f.z, dt * 3));
      const d = _hv.copy(heli.spot.position).sub(heli.pos), L = d.length();
      heli.beam.position.copy(heli.pos); heli.beam.quaternion.setFromUnitVectors(_hdn, d.normalize()); heli.beam.scale.set(4.5, L, 4.5);
      heli.beam.material.opacity = lerp(0.03, 0.12, NIGHT); heli.spot.material.opacity = lerp(0.15, 0.6, NIGHT);
      // marksman
      heli.shootT -= dt;
      if (heli.shootT <= 0 && game.state === 'play') {
        heli.shootT = rand(1.2, 2);
        if (lineClear(heli.pos.x, heli.pos.y - 1.5, heli.pos.z, f.x, f.y + 1.2, f.z)) {
          const hit = Math.random() < 0.3;
          _hp.set(f.x + (hit ? 0 : rand(-2, 2)), f.y + 1, f.z + (hit ? 0 : rand(-2, 2))); _m.set(heli.pos.x, heli.pos.y - 1.4, heli.pos.z);
          addTracer(_m, _hp); SFX.shot('smg', camera.position.distanceTo(heli.pos));
          if (hit) { if (player.car) player.car.damage(5); else damagePlayer(7); }
        }
      }
    }
  }
  heli.obj.position.copy(heli.pos); heli.rotor.rotation.y += dt * 28; heli.tail.rotation.x += dt * 40;
  const ph = Math.floor(game.elapsed * 6) % 2; heli.lightR.visible = !!ph; heli.lightB.visible = !ph;
  // rotor sound
  if (AC) {
    if (!heli.audio) {
      const s = AC.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
      const fl = AC.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 380;
      const am = AC.createGain(), lfo = AC.createOscillator(), lg = AC.createGain(); lfo.frequency.value = 11; lg.gain.value = 0.5; am.gain.value = 0.5; lfo.connect(lg); lg.connect(am.gain);
      const g = AC.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(am); am.connect(g); g.connect(sfxBus); s.start(); lfo.start(); heli.audio = { g };
    }
    heli.audio.g.gain.setTargetAtTime(heli.obj && game.state === 'play' ? att(camera.position.distanceTo(heli.pos) * 0.6, 0.5) : 0, AC.currentTime, 0.2);
  }
}
const _hv = new V3(), _hdn = new V3(0, -1, 0);

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get damageHeli() { return damageHeli; }, get heli() { return heli; }, get heliRemove() { return heliRemove; }, get heliSees() { return heliSees; } });

export { heli, heliSees, updateHeli };

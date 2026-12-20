// gameplay/player.js — the player: movement, health, money, getting in/out of cars
// Code moved verbatim from the single-file EonCity.html (former section 04_play)
import { hooks, defineHooks } from '../core/hooks.js';
import { $, V3, angDiff, clamp, dist2, lerp } from '../core/utils.js';
import { game } from '../core/state.js';
import { I, buzz, gamepadActive, rumble, touch, touchMode } from '../core/input.js';
import { SFX } from '../audio/sfx.js';
import { setHorn } from '../audio/engine.js';
import { STATIONS, radio, setRadio } from '../audio/radio.js';
import { collideCircle, groundAt } from '../world/city.js';
import { _cp, inCarBox, vehicles } from '../entities/vehicle.js';
import { WEAPONS } from '../data/weapons.js';

const player = {
  pos: new V3(), vel: new V3(), heading: 0, health: 100, armor: 0, money: 500, car: null, onGround: true, human: null,
  weapon: 'pistol', inv: null, fireT: 0, reloadT: 0, aimT: 0, knockT: 0, dead: false, stats: null, jobs: null, hurtFlash: 0,
};
function freshInventory() { return { fist: { owned: true, mag: 0, ammo: 0 }, pistol: { owned: true, mag: 12, ammo: 48 }, smg: { owned: false, mag: 0, ammo: 0 }, shotgun: { owned: false, mag: 0, ammo: 0 } }; }
function freshStats() { return { kills: 0, cops: 0, cars: 0, missions: 0, earned: 0, wrecks: 0, deaths: 0, arrests: 0, dist: 0, fares: 0, vigil: 0 }; }
const cam = { yaw: 0, pitch: -0.18, carOff: 0, carPitch: -0.18, lookT: 0, shake: 0, far: false, fov: 65 };
function camShake(a) { cam.shake = Math.max(cam.shake, a); if (a > 0.12) rumble(a, a * 0.6, 120 + a * 300); }
const lerpAngle = (a, b, t) => a + angDiff(a, b) * t;
const focusPos = () => player.car ? player.car.pos : player.pos;
const keyName = a => touchMode ? ({ use: 'USE', enter: 'CAR', fire: 'FIRE', greet: 'HI', insult: 'OI!' }[a]) : gamepadActive ? ({ use: 'X', enter: 'Y', fire: 'RT', greet: 'D-pad ▶', insult: 'D-pad ◀' }[a]) : ({ use: 'E', enter: 'F', fire: 'CLICK', greet: 'G', insult: 'V' }[a]);
// ---------------------------------------------------------------- player
function addMoney(n, silent) {
  player.money = Math.max(0, player.money + n); if (n > 0) player.stats.earned += n;
  const el = $('money'); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
  if (!silent && n > 0) SFX.cash();
}
function damagePlayer(n, src) {
  if (player.dead || game.state !== 'play') return;
  if (player.armor > 0) { const a = Math.min(player.armor, n * 0.7); player.armor -= a; n -= a; }
  player.health -= n; player.hurtFlash = 1; player.hitT = 0.32; SFX.hurt(); buzz(35);
  if (hooks.heroVocal && game.elapsed - (player.ouchT || -9) > 0.45) { player.ouchT = game.elapsed; hooks.heroVocal(n > 18 || player.health < 30 ? 'pain' : 'grunt'); }
  if (player.health <= 0) { player.health = 0; hooks.playerDown('dead'); }
}
function updatePlayer(dt) {
  const p = player; hooks.setWATER_OK(true);
  p.fireT -= dt; p.aimT -= dt; p.hurtFlash = Math.max(0, p.hurtFlash - dt * 1.6);
  if (p.reloadT > 0) { p.reloadT -= dt; if (p.reloadT <= 0) hooks.finishReload(); }
  if (I.radio && (p.car || p.plane)) { radio.station = (radio.station + 1) % STATIONS.length; setRadio(true); radio.step = 0; hooks.showRadio(); }
  if (I.cam) cam.far = !cam.far;
  if (p.plane) { hooks.updatePlayerPlane(dt); return; }
  if (p.para) { hooks.updateParachute(dt); return; }
  if (!p.car && I.enter && !p.dead && hooks.tryEnterPlane()) return;
  if (p.car) updatePlayerCar(dt); else updatePlayerFoot(dt);
  if (!p.car && I.aimPressed && (touchMode || gamepadActive) && p.weapon !== 'fist') cam.lock = hooks.aimTarget(0.6);
  if (!I.aim || (cam.lock && !cam.lock.alive)) cam.lock = null;
  // weapons
  if (I.weapSlot && p.inv[I.weapSlot].owned) hooks.switchWeapon(I.weapSlot);
  else if (I.weapNext) hooks.cycleWeapon(1); else if (I.weapPrev) hooks.cycleWeapon(-1);
  const w = WEAPONS[p.weapon];
  const wantFire = w.auto ? I.fire : I.firePressed;
  if (wantFire && p.fireT <= 0 && !(p.car && w.melee) && p.knockT <= 0) hooks.playerFire();
  if (I.reload && !game.usedThisFrame) hooks.startReload();
}
function updatePlayerFoot(dt) {
  const p = player, h = p.human;
  h.g.visible = true;
  if (p.knockT > 0) {
    p.knockT -= dt;
    p.vel.y -= 22 * dt; p.pos.addScaledVector(p.vel, dt); p.vel.x *= 1 - dt * 2.5; p.vel.z *= 1 - dt * 2.5;
    collideCircle(p.pos, 0.38, p.pos.y);
    const g = hooks.surfaceAt(p.pos.x, p.pos.z, p.pos.y); if (p.pos.y < g) { p.pos.y = g; p.vel.y = 0; }
    h.g.position.copy(p.pos); h.relax(0); const kk = clamp(p.knockT * 2, 0, 1); h.body.rotation.x = -1.3 * kk; h.body.position.y = 0.2 * kk; hooks.heroKnockPose(h, kk);
    if (p.knockT <= 0 && !p.dead) p.getUpT = 0.8;
    return;
  }
  if (hooks.updateSwim(p, h, dt)) return;
  if (hooks.heroSpecial(dt)) return;
  const yaw = cam.yaw, fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx;
  const mx = fx * I.my + rx * I.mx, mz = fz * I.my + rz * I.mx, ml = Math.hypot(mx, mz);
  const aiming = (I.aim || p.aimT > 0) && p.weapon !== 'fist';
  const wd = hooks.waterDepth(p.pos.x, p.pos.z), spd = (I.aim ? 3.4 : I.sprint ? 8.6 : 5.4) * (wd > 0.45 ? 0.55 : wd > 0.1 ? 0.8 : 1);
  if (wd > 0.1 && Math.hypot(p.vel.x, p.vel.z) > 1.5 && Math.random() < dt * 6) { hooks.splashFx(p.pos.x, p.pos.z, 0.15, 3); if (Math.random() < 0.4) hooks.swimSound(0.5); }
  const acc = p.onGround ? 14 : 2.5, k = 1 - Math.exp(-acc * dt);
  p.vel.x = lerp(p.vel.x, mx * spd, k); p.vel.z = lerp(p.vel.z, mz * spd, k);
  if (I.jump && p.onGround) { p.vel.y = 7.2; p.onGround = false; }
  p.vel.y -= 24 * dt;
  p.pos.addScaledVector(p.vel, dt);
  collideCircle(p.pos, 0.38, p.pos.y);
  for (const v of vehicles) {
    if (dist2(v.pos.x, v.pos.z, p.pos.x, p.pos.z) > 40) continue;
    const loc = inCarBox(v, p.pos.x, p.pos.z, 0.4); if (!loc) continue;
    if (p.pos.y > v.pos.y + 1.2 || v.pos.y > p.pos.y + 1.4) continue;
    const [lx, lz] = loc, px = v.t.W / 2 + 0.4 - Math.abs(lx), pz = v.t.L / 2 + 0.4 - Math.abs(lz);
    const vfx = Math.sin(v.heading), vfz = Math.cos(v.heading);
    if (px < pz) { const s = Math.sign(lx) * px; p.pos.x += -vfz * s; p.pos.z += vfx * s; } else { const s = Math.sign(lz) * pz; p.pos.x += vfx * s; p.pos.z += vfz * s; }
    if (v.speed > 6.5 && v !== p.car) {
      damagePlayer(v.speed * 1.4); p.knockT = 1.1; p.vel.set(v.vel.x * 0.8, 5, v.vel.y * 0.8); SFX.thud(0.8);
      if (v.t.police && hooks.wanted.stars > 0) hooks.wanted.arrestT = 0;
    }
  }
  const g = hooks.surfaceAt(p.pos.x, p.pos.z, p.pos.y);
  if (p.pos.y <= g) { p.pos.y = g; p.vel.y = Math.max(0, p.vel.y); p.onGround = true; } else p.onGround = p.pos.y - g < 0.06;
  if (aiming || I.aim) p.heading = lerpAngle(p.heading, yaw, 1 - Math.exp(-25 * dt));
  else if (ml > 0.1) p.heading = lerpAngle(p.heading, Math.atan2(mx, mz), 1 - Math.exp(-12 * dt));
  h.g.position.copy(p.pos); h.g.rotation.y = p.heading;
  h.gun.visible = p.weapon !== 'fist';
  h.animate(Math.hypot(p.vel.x, p.vel.z), dt, aiming || (I.aim && p.weapon !== 'fist'), !p.onGround);
  hooks.heroOverlay(dt, aiming);
  p.stats.dist += Math.hypot(p.vel.x, p.vel.z) * dt;
  // enter vehicle
  if (I.enter) {
    let best = null, bd = 4.2 * 4.2;
    for (const v of vehicles) { if (v.dead) continue; const d = dist2(v.pos.x, v.pos.z, p.pos.x, p.pos.z); if (d < bd) { bd = d; best = v; } }
    if (best && !hooks.startEnter(best)) { if (hooks.copCarLocked(best)) hooks.toast('Police cars are locked — it has to be stopped first.', 2); else enterVehicle(best); }
  }
}
function enterVehicle(v) {
  const p = player;
  if (v.ai && v.ai.mode === 'race') return;
  if (v.driver === 'ai' || v.copsInside > 0) {
    const [fx, fz] = v.fwd();
    const n = Math.max(1, v.copsInside);
    for (let k = 0; k < n; k++) {
      const side = k % 2 ? 1 : -1;
      const ped = new hooks.Ped(v.t.police ? 'cop' : 'civ', v.pos.x + fz * side * (v.t.W / 2 + 0.9), v.pos.z - fx * side * (v.t.W / 2 + 0.9));
      if (v.t.police) { ped.aggro = true; ped.state = 'chase'; } else ped.flee(p.pos, 12);
    }
    if (v.t.police) hooks.crime('stealCop'); else hooks.crime('carjack', v.pos);
    SFX.punch(); if (hooks.playerSay) hooks.playerSay('carjack', { force: true });
  }
  if (v.t.police && v.copsInside === 0 && v.ai && v.ai.mode === 'parked' && hooks.wanted.stars === 0) hooks.crime('stealCop');
  v.copsInside = 0; v.driver = 'player'; v.ai = null; v.persistent = v.persistent || false;
  if (v.slot) { v.slot.car = null; v.slot = null; }
  p.car = v; p.human.g.visible = false; p.reloadT = 0; touch.aimToggle = false; cam.lock = null;
  if (!v.stolen) { v.stolen = true; p.stats.cars++; }
  cam.yaw = v.heading; cam.carOff = 0;
  if (v.t.police) { p.inv.pistol.ammo += 12; }
  hooks.toast(`<b>${v.t.name}</b>`, 1.6);
  $('carName').textContent = v.t.name;
  if (STATIONS[radio.station].bpm) { setRadio(true); hooks.showRadio(); }
}
function exitVehicle() {
  const p = player, v = p.car; if (!v) return;
  const [fx, fz] = v.fwd(), rx = -fz, rz = fx;
  const tries = [[-1, 0], [1, 0], [0, 1], [0, -1]];
  let ok = false;
  for (const [s, f] of tries) {
    const x = v.pos.x + rx * s * (v.t.W / 2 + 0.8) + fx * f * (v.t.L / 2 + 1), z = v.pos.z + rz * s * (v.t.W / 2 + 0.8) + fz * f * (v.t.L / 2 + 1);
    _cp.set(x, 0, z); const hit = collideCircle(_cp, 0.4, 0.5);
    if (!hit || hit.depth < 0.2) { p.pos.set(_cp.x, groundAt(_cp.x, _cp.z), _cp.z); ok = true; break; }
  }
  if (!ok) p.pos.set(v.pos.x, v.pos.y + 2, v.pos.z);
  const sp = v.speed;
  p.vel.set(0, 0, 0);
  if (sp > 9) { p.knockT = 1.0; p.vel.set(v.vel.x * 0.6, 3, v.vel.y * 0.6); damagePlayer(sp * 0.4); }
  v.driver = null; v.throttle = 0; v.brake = 0; v.handbrake = false; v.steer = 0;
  p.car = null; p.heading = v.heading; cam.yaw = v.heading; cam.pitch = -0.15;
  p.human.g.visible = true; hooks.startExitDoor(v, ok && sp <= 9);
  setRadio(false); $('radio').textContent = '';
  if (p.weapon === 'fist' && p.inv.pistol.ammo + p.inv.pistol.mag > 0) hooks.switchWeapon('pistol');
}
function updatePlayerCar(dt) {
  const p = player, v = p.car;
  if (v.dead) { exitVehicle(); return; }
  hooks.playerIndicators(v, dt);
  if (v.water && v.pos.y < hooks.WATER_Y - 1.0) { hooks.toast(v.drowned ? 'Your ride is sinking — swim for it!' : 'Water pouring in — get out!', 2.5); exitVehicle(); p.pos.y = Math.max(p.pos.y, hooks.WATER_Y - 1.2); return; }
  const frozen = game.freezeCar > 0;
  const steerT = I.steer;
  v.steer = lerp(v.steer, steerT, 1 - Math.exp(-(Math.abs(steerT) > Math.abs(v.steer) ? 9 : 12) * dt));
  v.throttle = frozen ? 0 : I.throttle; v.brake = frozen ? 1 : I.brake; v.handbrake = I.handbrake; v.rev = !frozen;
  p.pos.copy(v.pos); p.heading = v.heading;
  p.stats.dist += v.speed * dt;
  setHorn(I.horn);
  if (I.horn) for (const ped of hooks.peds) if (ped.alive && ped.kind === 'civ' && dist2(ped.pos.x, ped.pos.z, v.pos.x, v.pos.z) < 100 && Math.random() < 0.012) ped.flee(v.pos, 3);
  if (I.enter && v.speed < 30) { exitVehicle(); setHorn(false); }
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get camShake() { return camShake; }, get player() { return player; } });

export { addMoney, cam, camShake, damagePlayer, enterVehicle, exitVehicle, focusPos, freshInventory, freshStats, keyName, lerpAngle, player, updatePlayer };

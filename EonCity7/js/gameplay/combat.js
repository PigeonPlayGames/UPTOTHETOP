// gameplay/combat.js — weapons, shooting, punching
// Code moved verbatim from the single-file EonCity.html (former section 04_play)
import { hooks, defineHooks } from '../core/hooks.js';
import { $, V3, clamp, dist2, rand } from '../core/utils.js';
import { camera } from '../core/renderer.js';
import { I, gamepadActive, rumble, touchMode } from '../core/input.js';
import { SFX } from '../audio/sfx.js';
import { lineClear, rayBuildings } from '../world/city.js';
import { addTracer, fxDust, fxSparks, glow } from '../core/particles.js';
import { Vehicle, rayCar, raySphere, vehicles } from '../entities/vehicle.js';
import { WEAPONS, WEAPON_ORDER } from '../data/weapons.js';
import { player } from './player.js';

// ---------------------------------------------------------------- weapons
function switchWeapon(id) { if (player.weapon === id) return; player.weapon = id; player.reloadT = 0; player.fireT = 0.15; SFX.ui(); }
function cycleWeapon(dir) {
  const p = player; let i = WEAPON_ORDER.indexOf(p.weapon);
  for (let k = 0; k < 4; k++) { i = (i + dir + 4) % 4; const id = WEAPON_ORDER[i]; const inv = p.inv[id]; if (inv.owned && (id === 'fist' || inv.mag + inv.ammo > 0)) { switchWeapon(id); return; } }
}
function startReload() {
  const p = player, w = WEAPONS[p.weapon], inv = p.inv[p.weapon];
  if (w.melee || p.reloadT > 0 || inv.mag >= w.mag || inv.ammo <= 0) return;
  p.reloadT = w.reload; SFX.reload();
}
function finishReload() { const p = player, w = WEAPONS[p.weapon], inv = p.inv[p.weapon]; if (w.melee) return; const n = Math.min(w.mag - inv.mag, inv.ammo); inv.mag += n; inv.ammo -= n; }
const _d = new V3(), _o = new V3(), _m = new V3(), _hp = new V3();
function castShot(o, d, maxT, minT, exclude) {
  let best = maxT, what = null, part = null;
  const tb = rayBuildings(o.x, o.y, o.z, d.x, d.y, d.z, maxT); if (tb < best) { best = tb; what = 'wall'; }
  if (d.y < -1e-4) { const tg = -o.y / d.y; if (tg > minT && tg < best) { best = tg; what = 'ground'; } }
  for (const ped of hooks.peds) {
    if (!ped.alive || ped === exclude) continue;
    const px = ped.pos.x, py = ped.pos.y, pz = ped.pos.z;
    if (dist2(px, pz, o.x, o.z) > (best + 3) ** 2) continue;
    let t = raySphere(o, d, px, py + 1.74, pz, 0.22); if (t > minT && t < best) { best = t; what = ped; part = 'head'; }
    t = raySphere(o, d, px, py + 1.25, pz, 0.36); if (t > minT && t < best) { best = t; what = ped; part = 'body'; }
    t = raySphere(o, d, px, py + 0.55, pz, 0.32); if (t > minT && t < best) { best = t; what = ped; part = 'legs'; }
  }
  for (const v of vehicles) {
    if (v === exclude) continue;
    if (dist2(v.pos.x, v.pos.z, o.x, o.z) > (best + 4) ** 2) continue;
    const t = rayCar(v, o, d, best); if (t > minT && t < best) { best = t; what = v; part = null; }
  }
  if (hooks.heli.obj && !hooks.heli.dead) { const t = raySphere(o, d, hooks.heli.pos.x, hooks.heli.pos.y, hooks.heli.pos.z, 2.6); if (t > minT && t < best) { best = t; what = 'heli'; part = null; } }
  return { t: best, what, part };
}
function playerFire() {
  const p = player, w = WEAPONS[p.weapon], inv = p.inv[p.weapon];
  if (p.reloadT > 0) return;
  p.fireT = 1 / w.rate; p.aimT = 1.4;
  if (w.melee) { p.punchN = (p.punchN || 0) + 1; if (hooks.heroVocal && Math.random() < 0.55) hooks.heroVocal('effort'); punch(); return; }
  if (p.human) p.human.recoil = 1;
  if (inv.mag <= 0) { if (inv.ammo > 0) startReload(); else { SFX.click(); cycleWeapon(1); } return; }
  inv.mag--;
  camera.getWorldDirection(_d);
  if ((touchMode || gamepadActive) && !p.car) { const t = aimTarget(I.aim ? 0.2 : 0.12, w.range); if (t) _d.set(t.pos.x - camera.position.x, t.pos.y + 1.3 - camera.position.y, t.pos.z - camera.position.z).normalize(); }
  if (p.car) { const v = p.car, [fx, fz] = v.fwd(); const side = Math.sign(-(_d.x * -fz + _d.z * fx)) || 1; _m.set(v.pos.x - fz * side * 0 + _d.x * 1.5, v.pos.y + 1.5, v.pos.z + _d.z * 1.5); }
  else if (!hooks.heroMuzzle(_m)) { p.human.g.updateMatrixWorld(true); _m.set(0, -0.8, 0.035); p.human.armR.localToWorld(_m); }
  const pc = p.car ? p.car.pos : p.pos;
  const minT = Math.max(0, (pc.x - camera.position.x) * _d.x + (pc.y + 1.2 - camera.position.y) * _d.y + (pc.z - camera.position.z) * _d.z) + (p.car ? p.car.t.L * 0.5 : 0.3);
  let hitAny = false;
  for (let k = 0; k < w.pellets; k++) {
    _o.copy(_d); _o.x += (Math.random() - 0.5) * 2 * w.spread; _o.y += (Math.random() - 0.5) * 2 * w.spread; _o.z += (Math.random() - 0.5) * 2 * w.spread; _o.normalize();
    const r = castShot(camera.position, _o, w.range, minT, p.car);
    _hp.copy(camera.position).addScaledVector(_o, r.t);
    addTracer(_m, _hp);
    if (r.what instanceof hooks.Ped) { const mult = r.part === 'head' ? 3 : r.part === 'legs' ? 0.7 : 1; r.what.hurt(w.dmg * mult, _o, 'player'); hitAny = true; }
    else if (r.what instanceof Vehicle) { r.what.damage(w.dmg * 0.3, true); fxSparks(_hp.x, _hp.y, _hp.z, 3); if (r.what.t.police) hooks.crime('hitCop'); if (r.what.gang) hooks.gangCarHit(r.what); if (r.what.ai && r.what.ai.mode === 'traffic') r.what.ai.panicT = 10; hitAny = true; }
    else if (r.what === 'heli') { hooks.damageHeli(w.dmg); hitAny = true; }
    else if (r.what) { fxSparks(_hp.x, _hp.y, _hp.z, 2, 0xffe0a0); if (k === 0) fxDust(_hp.x, _hp.y, _hp.z, 2); }
  }
  glow.emit(_m.x, _m.y, _m.z, { life: 0.06, size: w.pellets > 1 ? 1.1 : 0.7, end: 0.3, color: 0xffd080 });
  SFX.shot(p.weapon, 0); rumble(p.weapon === 'shotgun' ? 0.7 : 0.15, p.weapon === 'shotgun' ? 0.5 : 0.35, p.weapon === 'shotgun' ? 140 : 55);
  if (hitAny) { const hm = $('hitmarker'); hm.classList.add('show'); setTimeout(() => hm.classList.remove('show'), 70); }
  gunshotEvent(p.pos, true);
  if (inv.mag === 0 && inv.ammo > 0) startReload();
}
// soft lock-on for touch and gamepad players
const _ad = new V3();
function aimTarget(maxAng, range = 60) {
  camera.getWorldDirection(_ad);
  const pp = player.pos; let best = null, bs = maxAng;
  for (const t of hooks.peds) {
    if (!t.alive) continue;
    const dx = t.pos.x - camera.position.x, dy = t.pos.y + 1.25 - camera.position.y, dz = t.pos.z - camera.position.z, L = Math.hypot(dx, dy, dz);
    if (L > range || dist2(t.pos.x, t.pos.z, pp.x, pp.z) < 1) continue;
    if ((t.pos.x - pp.x) * _ad.x + (t.pos.z - pp.z) * _ad.z < 0) continue;
    const ang = Math.acos(clamp((dx * _ad.x + dy * _ad.y + dz * _ad.z) / L, -1, 1)) * (t.kind === 'civ' ? 1 : 0.6);
    if (ang < bs && lineClear(pp.x, pp.y + 1.5, pp.z, t.pos.x, t.pos.y + 1.3, t.pos.z)) { bs = ang; best = t; }
  }
  return best;
}
function punch() {
  const p = player; if (p.car) return;
  const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
  let best = null, bd = 2.2;
  for (const ped of hooks.peds) {
    if (!ped.alive) continue; const dx = ped.pos.x - p.pos.x, dz = ped.pos.z - p.pos.z, d = Math.hypot(dx, dz);
    if (d < bd && (dx * fx + dz * fz) / (d || 1) > 0.4) { bd = d; best = ped; }
  }
  if (best) { SFX.punch(); _o.set(fx, 0.2, fz); best.hurt(WEAPONS.fist.dmg, _o, 'player'); best.vel.x += fx * 3; best.vel.z += fz * 3; if (best.kind === 'cop') hooks.crime('assaultCop'); }
}
function gunshotEvent(pos, byPlayer) {
  hooks.trafficPanic(pos, byPlayer);
  if (byPlayer) for (const p of hooks.peds) if (p.kind === 'gang' && p.alive && !p.aggro && dist2(p.pos.x, p.pos.z, pos.x, pos.z) < 25 * 25) { hooks.gangAlert(p.gang, pos, 30, true); break; }
  for (const ped of hooks.peds) if (ped.alive && ped.kind === 'civ' && dist2(ped.pos.x, ped.pos.z, pos.x, pos.z) < 45 * 45) ped.flee(pos, rand(7, 12));
  if (byPlayer) { if (!(hooks.mission && hooks.mission.kind === 'vigilante')) hooks.crime('shots', pos); if (hooks.mission && hooks.mission.onGunshot) hooks.mission.onGunshot(pos); }
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get aimTarget() { return aimTarget; }, get cycleWeapon() { return cycleWeapon; }, get finishReload() { return finishReload; }, get playerFire() { return playerFire; }, get startReload() { return startReload; }, get switchWeapon() { return switchWeapon; } });

export { _hp, _m, aimTarget, gunshotEvent, playerFire, switchWeapon };

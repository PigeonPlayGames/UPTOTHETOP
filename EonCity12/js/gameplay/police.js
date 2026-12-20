// gameplay/police.js — wanted level, police, search zones, roadblocks, police cars
// Code moved verbatim from the single-file EonCity.html (former sections 04_play, 14_streetlife, 23_vehicles2)
import { hooks, defineHooks } from '../core/hooks.js';
import { $, V3, clamp, dist2, rand, randi, smooth } from '../core/utils.js';
import { game } from '../core/state.js';
import { camera } from '../core/renderer.js';
import { I } from '../core/input.js';
import { AC, noise } from '../audio/audio-core.js';
import { SFX } from '../audio/sfx.js';
import { setSiren } from '../audio/engine.js';
import { CELL, HALF, N, ROAD, nodeOf } from '../world/grid.js';
import { lineClear } from '../world/city.js';
import { fxSparks } from '../core/particles.js';
import { Vehicle, vehicles } from '../entities/vehicle.js';
import { nodeX } from '../world/navigation.js';
import { damagePlayer, focusPos, lerpAngle, player } from './player.js';
import { _m } from './combat.js';
import { Ped, peds } from './peds.js';
import { deployCops, navTo, spawnRoadCar } from './traffic.js';

// ---------------------------------------------------------------- wanted level
const wanted = { stars: 0, heat: 0, escapeT: 0, seen: false, spawnCD: 0, arrestT: 0, losT: 0 };
const HEAT_TH = [0, 1, 3, 7, 12, 20];
const CRIME_PTS = { vandal: 0.5, shots: 0.6, carjack: 1, killCiv: 1.6, assaultCop: 1.2, killCop: 3.2, stealCop: 3, hitCop: 0.7, explosion: 1.5 };
function copNear(pos, r) {
  for (const v of vehicles) if (v.t.police && !v.dead && (v.copsInside > 0 || v.siren) && dist2(v.pos.x, v.pos.z, pos.x, pos.z) < r * r) return true;
  for (const p of peds) if (p.kind === 'cop' && p.alive && dist2(p.pos.x, p.pos.z, pos.x, pos.z) < r * r) return true;
  return false;
}
function crime(type, pos = player.pos) {
  if (game.state !== 'play' || player.dead) return;
  const always = ['killCiv', 'killCop', 'stealCop', 'explosion', 'assaultCop', 'hitCop'].includes(type);
  if (!always && !copNear(pos, type === 'shots' ? 60 : 45)) { hooks.reportCrime(type, pos); return; }
  wanted.heat += CRIME_PTS[type] || 0.5;
  let s = 0; for (let k = 1; k <= 5; k++) if (wanted.heat >= HEAT_TH[k]) s = k;
  if (type === 'killCop' || type === 'stealCop') s = Math.max(s, 2);
  if (type === 'hitCop' || type === 'assaultCop' || type === 'shots') s = Math.max(s, 1);
  setStars(Math.max(wanted.stars, s));
}
function setStars(n) {
  n = clamp(n, 0, 5);
  if (n > wanted.stars) { wanted.escapeT = 0; wanted.heat = Math.max(wanted.heat, HEAT_TH[n]); }
  if (n === 0) wanted.heat = 0;
  wanted.stars = n;
}
function clearWanted(silent) {
  if (wanted.stars > 0 && !silent) hooks.toast('You lost the cops.', 2.5);
  setStars(0); wanted.escapeT = 0; wanted.arrestT = 0;
  for (const v of vehicles) if (v.ai && v.ai.mode === 'parked') v.siren = false;
  for (const v of vehicles) if (v.ai && v.ai.mode === 'chase') { v.siren = false; const far = [randi(0, N), randi(0, N)]; v.ai = { mode: 'leave', tx: nodeX(far[0]), tz: nodeX(far[1]) }; }
  for (const p of peds) if (p.kind === 'cop') { p.aggro = false; p.state = 'walk'; p.path = null; }
}
function spawnPoliceCar() {
  if (focusPos().x > HALF + 40) { hooks.spawnIslandPolice(); return; }
  const type = wanted.stars >= 4 && Math.random() < 0.4 ? 'swat' : 'police';
  const r = spawnRoadCar(type, 100, 175, true);
  if (!r) return;
  r.v.driver = 'ai'; r.v.ai = { mode: 'chase', navT: 0 }; r.v.copsInside = type === 'swat' ? 4 : 2; r.v.siren = true;
  r.v.vel.set(Math.sin(r.v.heading) * 15, Math.cos(r.v.heading) * 15);
}
function updateWanted(dt) {
  const s = wanted.stars, f = focusPos();
  let chase = 0, nearSiren = 1e9;
  for (const v of vehicles) {
    if (v.ai && v.ai.mode === 'chase' && !v.dead) chase++;
    if (v.siren && !v.dead) nearSiren = Math.min(nearSiren, camera.position.distanceTo(v.pos));
  }
  if (AC) setSiren(game.state === 'play' ? clamp(1 - nearSiren / 140, 0, 1) : 0);
  wanted.chaseCount = chase; wanted.desired = [0, 1, 2, 3, 5, 6][s];
  if (s === 0 || player.dead) { wanted.seen = false; return; }
  const desired = wanted.desired;
  wanted.spawnCD -= dt;
  if (chase < desired && wanted.spawnCD <= 0) { spawnPoliceCar(); wanted.spawnCD = 3.5 - s * 0.4; }
  // line of sight from cops
  wanted.losT -= dt;
  if (wanted.losT <= 0) {
    wanted.losT = 0.3;
    const R = 60 + s * 10; let seen = false;
    for (const v of vehicles) { if (!v.t.police || v.dead || !(v.copsInside > 0)) continue; if (dist2(v.pos.x, v.pos.z, f.x, f.z) < R * R && lineClear(v.pos.x, 1.5, v.pos.z, f.x, f.y + 1.2, f.z)) { seen = true; break; } }
    if (!seen) for (const p of peds) { if (p.kind !== 'cop' || !p.alive) continue; if (dist2(p.pos.x, p.pos.z, f.x, f.z) < R * R && lineClear(p.pos.x, 1.6, p.pos.z, f.x, f.y + 1.2, f.z)) { seen = true; break; } }
    wanted.seen = seen || hooks.heliSees();
  }
  if (wanted.seen) wanted.escapeT = 0; else { wanted.escapeT += dt; if (wanted.escapeT > 8 + s * 3.5) clearWanted(); }
  // arrests (1-2 stars: cops try to cuff you)
  let arresting = false;
  if (!player.car) { const sp = Math.hypot(player.vel.x, player.vel.z); for (const p of peds) if (p.kind === 'cop' && p.alive && dist2(p.pos.x, p.pos.z, f.x, f.z) < 1.8 * 1.8 && sp < 3 && player.knockT <= 0) { arresting = true; break; } }
  else if (player.car.speed < 1.2) { for (const v of vehicles) if (v.t.police && !v.dead && v !== player.car && dist2(v.pos.x, v.pos.z, f.x, f.z) < 7 * 7) { arresting = true; break; } if (!arresting) for (const p of peds) if (p.kind === 'cop' && p.alive && dist2(p.pos.x, p.pos.z, f.x, f.z) < 4 * 4) { arresting = true; break; } }
  wanted.arrestT = arresting ? wanted.arrestT + dt : Math.max(0, wanted.arrestT - dt * 2);
  if (wanted.arrestT > (player.car ? 2.6 : 1.6)) hooks.playerDown('busted');
}
function onExplosion(v) {
  const x = v.pos.x, z = v.pos.z, byP = v === player.car || (v.lastHitByPlayer && game.elapsed - v.lastHitByPlayer < 6);
  player.stats.wrecks += byP ? 1 : 0;
  for (const p of peds) { if (!p.alive) continue; const d = Math.sqrt(dist2(p.pos.x, p.pos.z, x, z)); if (d < 7) { _m.set((p.pos.x - x) / (d || 1) * 8, 8, (p.pos.z - z) / (d || 1) * 8); p.die(null, byP ? 'player' : 'npc', _m); } else if (d < 40) p.flee(v.pos, 10); }
  for (const o of vehicles) { if (o === v || o.dead) continue; const d = Math.sqrt(dist2(o.pos.x, o.pos.z, x, z)); if (d < 7.5) { o.damage(70 * (1 - d / 7.5), byP); o.vel.x += (o.pos.x - x) / (d || 1) * 10; o.vel.y += (o.pos.z - z) / (d || 1) * 10; } }
  const pd = Math.sqrt(dist2(player.pos.x, player.pos.z, x, z));
  if (v === player.car) { damagePlayer(200); }
  else if (pd < 8 && !player.car) { damagePlayer(80 * (1 - pd / 8)); player.knockT = 1.2; player.vel.set((player.pos.x - x) / (pd || 1) * 9, 6, (player.pos.z - z) / (pd || 1) * 9); }
  if (byP && game.state === 'play') crime('explosion', v.pos);
  if (hooks.mission && hooks.mission.onExplosion) hooks.mission.onExplosion(v);
}

// ---------------------------------------------------------------- police: searching, roadblocks, gangs
const SEARCH = { off: new Map() };
function copTarget(o) {
  const f = focusPos();
  if (wanted.seen || wanted.stars === 0 || !wanted.lastSeen) return f;
  // search around where you were last seen
  let s = SEARCH.off.get(o); if (!s || game.elapsed > s.until) { const a = rand(0, 6.28), r = rand(0, searchRadius() * 0.7); s = { x: Math.sin(a) * r, z: Math.cos(a) * r, until: game.elapsed + rand(5, 9) }; SEARCH.off.set(o, s); }
  _cpt.set(wanted.lastSeen.x + s.x, 0, wanted.lastSeen.z + s.z); return _cpt;
}
const _cpt = new V3();
const searchRadius = () => 50 + wanted.stars * 22;
function updatePoliceExtra(dt) {
  const f = focusPos();
  if (!wanted.lastSeen) wanted.lastSeen = new V3();
  if (wanted.stars > 0 && (wanted.seen || wanted.lastSeenFresh)) { wanted.lastSeen.copy(f); wanted.lastSeenFresh = false; }
  if (wanted.stars === 0) wanted.lastSeenFresh = true;
  // outside the search zone the cops lose you twice as fast
  if (wanted.stars > 0 && !wanted.seen && dist2(f.x, f.z, wanted.lastSeen.x, wanted.lastSeen.z) > searchRadius() ** 2) wanted.escapeT += dt;
  $('stars').classList.toggle('search', wanted.stars > 0 && !wanted.seen);
  // roadblocks ahead of you at 3+ stars
  wanted.rbT = (wanted.rbT || 25) - dt;
  if (wanted.stars >= 3 && player.car && player.car.speed > 12 && wanted.rbT <= 0) { wanted.rbT = rand(35, 55); spawnRoadblock(); }
  if (wanted.stars === 0 && ROADBLOCKS.length) clearRoadblocks();
  for (let k = ROADBLOCKS.length - 1; k >= 0; k--) { const r = ROADBLOCKS[k]; if (dist2(r.x, r.z, f.x, f.z) > 260 * 260) { for (const v of r.cars) v.dispose(); ROADBLOCKS.splice(k, 1); } }
  // patrol cars respond to gang shootouts
  hooks.REACT.respT = (hooks.REACT.respT || 0) - dt;
  if (hooks.REACT.respT <= 0) {
    hooks.REACT.respT = 1.5;
    const fighter = peds.find(p => p.alive && p.kind === 'gang' && p.state === 'fight' && p.aggro && dist2(p.pos.x, p.pos.z, f.x, f.z) < 150 * 150);
    if (fighter) {
      for (const p of peds) if (p.kind === 'cop' && p.alive && !p.aggro && dist2(p.pos.x, p.pos.z, fighter.pos.x, fighter.pos.z) < 45 * 45) p.gangFoe = fighter.gang;
      const responding = vehicles.filter(v => v.ai && v.ai.respond).length;
      if (responding < 1) {
        const car = vehicles.find(v => v.t.police && v.ai && v.ai.mode === 'traffic' && v.copsInside > 0 && dist2(v.pos.x, v.pos.z, fighter.pos.x, fighter.pos.z) < 140 * 140);
        if (car) { const tx = fighter.pos.x, tz = fighter.pos.z, gid = fighter.gang; car.siren = true; car.ai = { mode: 'scripted', respond: true, drive: (v, dt2) => { navTo(v, tx, tz, dt2, 18); if (dist2(v.pos.x, v.pos.z, tx, tz) < 22 * 22) { v.throttle = 0; v.brake = 1; if (Math.abs(v.vF) < 2) { const before = peds.length; deployCops(v); for (let k = before; k < peds.length; k++) peds[k].gangFoe = gid; } } } }; }
      }
    }
  }
}
// cops fight gang members who are shooting when you're not wanted
function copVsGang(p, dt) {
  if (!p.gangFoe) return null;
  p.tgtT = (p.tgtT || 0) - dt;
  if (p.tgtT <= 0 || !p.tgt || !p.tgt.alive) { p.tgtT = 1; let best = null, bd = 50 * 50; for (const q of peds) if (q.alive && q.kind === 'gang' && q.gang === p.gangFoe && q.aggro) { const d = dist2(q.pos.x, q.pos.z, p.pos.x, p.pos.z); if (d < bd) { bd = d; best = q; } } p.tgt = best; if (!best) p.gangFoe = null; }
  const q = p.tgt; if (!q) return null;
  const sees = p.canSee(q.pos.x, q.pos.y + 1.2, q.pos.z, dt, 50), d = Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z);
  if (sees && d < 30) { hooks.shootPed(p, dt, q, 1.1, 0.5, 16); return true; }
  p.moveToward(q.pos.x, q.pos.z, 5, dt, true); return false;
}
const ROADBLOCKS = [];
function spawnRoadblock() {
  const v = player.car, fx = Math.sin(v.heading), fz = Math.cos(v.heading);
  // the junction ~2 blocks ahead in the direction you're heading
  const ax = Math.abs(fx) > Math.abs(fz), dir = ax ? [Math.sign(fx), 0] : [0, Math.sign(fz)];
  let i = nodeOf(v.pos.x), j = nodeOf(v.pos.z);
  if (ax) i = clamp(Math.round((v.pos.x + HALF) / CELL) + dir[0] * 2, 1, N - 1); else j = clamp(Math.round((v.pos.z + HALF) / CELL) + dir[1] * 2, 1, N - 1);
  if (ax) j = clamp(Math.round((v.pos.z + HALF) / CELL), 0, N); else i = clamp(Math.round((v.pos.x + HALF) / CELL), 0, N);
  const nx = nodeX(i), nz = nodeX(j), bx = nx - dir[0] * (ROAD / 2 + 6), bz = nz - dir[1] * (ROAD / 2 + 6);
  const f = focusPos(); if (dist2(bx, bz, f.x, f.z) < 70 * 70 || dist2(bx, bz, f.x, f.z) > 200 * 200) return;
  const cars = [];
  for (const s of [-1, 1]) {
    const x = bx + (ax ? 0 : s * 3.6), z = bz + (ax ? s * 3.6 : 0), h = Math.atan2(dir[0], dir[1]) + Math.PI / 2 + s * 0.25;
    if (vehicles.some(o => dist2(o.pos.x, o.pos.z, x, z) < 16)) continue;
    const c = new Vehicle('police', x, z, h); c.driver = 'ai'; c.ai = { mode: 'parked' }; c.siren = true; c.persistent = true; c.roadblock = true; cars.push(c);
    for (let k = 0; k < 2; k++) { const cp = new Ped('cop', x - dir[0] * 3 + (ax ? 0 : s * 1.2) + (ax ? (k - 0.5) * 2 : 0), z - dir[1] * 3 + (ax ? s * 1.2 : 0) + (ax ? 0 : (k - 0.5) * 2)); cp.state = 'chase'; cp.aggro = wanted.stars >= 2; }
  }
  if (cars.length) { ROADBLOCKS.push({ x: bx, z: bz, cars }); hooks.toast('<b>Roadblock</b> ahead!', 2); }
}
function clearRoadblocks() { for (const r of ROADBLOCKS) for (const c of r.cars) { c.persistent = false; c.siren = false; } ROADBLOCKS.length = 0; }
// ---------------------------------------------------------------- police cars: locked, officers fight back, break-in takes time
function copCarLocked(v) { return v.t.police && !v.stolen && !v.unlocked; }
function tryCopCar(v) {
  const p = player;
  if (v.copsInside > 0) {
    // the officers get out and fight — no free car
    const [fx, fz] = v.fwd(), n = v.copsInside;
    for (let k = 0; k < n; k++) { const side = k % 2 ? 1 : -1; const ped = new Ped('cop', v.pos.x + fz * side * (v.t.W / 2 + 0.9), v.pos.z - fx * side * (v.t.W / 2 + 0.9)); ped.aggro = true; ped.state = 'chase'; }
    v.copsInside = 0; if (v.ai) { v.ai = { mode: 'parked' }; v.driver = null; } v.siren = true;
    crime('assaultCop', v.pos); setStars(Math.max(wanted.stars, 2)); wanted.seen = true;
    hooks.toast('<b style="color:#6cb6ff">The officers jump out — they won\'t give up the car!</b> Deal with them, then break in.', 3.5);
    SFX.punch(); p.knockT = 0; return true;
  }
  return false;
}
function updateBreakIn(dt) {
  const p = player, E = p.entering; if (!E || E.phase !== 'break') return false;
  const v = E.v, h = p.human;
  if (v.dead || game.state !== 'play' || v.speed > 2 || p.health < E.hp - 0.5 || Math.hypot(I.mx || 0, I.my || 0) > 0.6) {
    p.entering = null; v.alarm = false; hooks.toast('Break-in interrupted.', 1.6); return true;
  }
  if (v.copsInside > 0) { p.entering = null; tryCopCar(v); return true; }
  E.bt += dt; const dur = 3.4, k = E.bt / dur;
  const face = Math.atan2(E.handle.x - p.pos.x, E.handle.z - p.pos.z); p.heading = lerpAngle(p.heading, face, 1 - Math.exp(-12 * dt));
  h.g.position.copy(p.pos); h.g.rotation.y = p.heading; h.animate(0, dt); p.vel.set(0, 0, 0);
  // elbow strikes at the window, then reaching in
  const hit = (E.bt % 0.75) / 0.75, sw = hit < 0.25 ? smooth(0, 0.25, hit) : 1 - smooth(0.3, 0.75, hit);
  h.armR.rotation.set(-1.2 - 0.3 * sw, 0.6 - 0.7 * sw, -0.4); h.foreR.rotation.set(-2.1 + 0.3 * sw, 0, 0); h.chest.rotation.y = -0.4 + 0.6 * sw; h.body.rotation.x = 0.1 * sw;
  if (Math.floor(E.bt / 0.75) !== E.hits && E.bt < dur - 0.4) { E.hits = Math.floor(E.bt / 0.75); SFX.thud(0.4); if (E.hits >= 3) { fxSparks(E.handle.x, v.pos.y + 1.1, E.handle.z, 10, 0xcfefff); if (AC) noise(AC.currentTime, 0.4, 0.25, 'highpass', 3000); } }
  hooks.setPrompt(`Breaking into the police car… <b>${Math.round(clamp(k, 0, 1) * 100)}%</b> — don't move`);
  if (!v.alarm && E.bt > 0.8) { v.alarm = true; v.siren = true; crime('stealCop', v.pos); setStars(Math.max(wanted.stars, 3)); wanted.seen = true; hooks.toast('<b style="color:#ff5c5c">Car alarm!</b> Every cop nearby is coming.', 2.5); }
  if (E.bt >= dur) { v.unlocked = true; E.phase = 'door'; E.t = 0.3; }
  return true;
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get copCarLocked() { return copCarLocked; }, get copTarget() { return copTarget; }, get copVsGang() { return copVsGang; }, get crime() { return crime; }, get onExplosion() { return onExplosion; }, get wanted() { return wanted; } });

export { CRIME_PTS, HEAT_TH, ROADBLOCKS, clearRoadblocks, clearWanted, copCarLocked, copTarget, crime, onExplosion, searchRadius, setStars, spawnRoadblock, tryCopCar, updateBreakIn, updatePoliceExtra, updateWanted, wanted };

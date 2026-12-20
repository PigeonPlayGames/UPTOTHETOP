// gameplay/streetlife.js — pedestrian reactions, witnesses, umbrellas
// Code moved verbatim from the single-file EonCity.html (former section 14_streetlife)
import * as THREE from 'three';
import { hooks, defineHooks } from '../core/hooks.js';
import { V3, dist2, pick, rand } from '../core/utils.js';
import { game } from '../core/state.js';
import { camera } from '../core/renderer.js';
import { I } from '../core/input.js';
import { lineClear } from '../world/city.js';
import { vehicles } from '../entities/vehicle.js';
import { focusPos, lerpAngle, player } from './player.js';
import { aimTarget } from './combat.js';
import { Ped, peds } from './peds.js';
import { CRIME_PTS, HEAT_TH, clearRoadblocks, crime, setStars, updatePoliceExtra, wanted } from './police.js';
import { toast } from '../ui/hud.js';
import { weather } from '../world/weather.js';
import { buildSignals, pedCrossOK, updateSignals } from '../world/signals.js';

const umbrellaGeo = new THREE.ConeGeometry(0.75, 0.32, 8, 1, true).translate(0, -0.16, 0), shaftGeo = new THREE.CylinderGeometry(0.02, 0.02, 1.0, 5);
const umbrellaMats = [0x1b1f27, 0xc0283a, 0x2a5ea8, 0xe6c229, 0x2c8a4b].map(c => new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide }));
function giveUmbrella(p) {
  const g = new THREE.Group(); g.position.set(0.22, 2.25, 0.42);
  g.add(new THREE.Mesh(umbrellaGeo, pick(umbrellaMats))); const s = new THREE.Mesh(shaftGeo, umbrellaMats[0]); s.position.y = -0.48; g.add(s);
  p.h.g.add(g); p.umbrella = g; g.visible = false;
}
// a civilian who saw a crime with no cop around phones it in
const witness = { ped: null };
function reportCrime(type, pos) {
  if (witness.ped && witness.ped.alive && witness.ped.state === 'calling') return true;
  let best = null, bd = 34 * 34;
  for (const p of peds) {
    if (!p.alive || p.kind !== 'civ' || p.mission || p.state === 'calling') continue;
    const d = dist2(p.pos.x, p.pos.z, pos.x, pos.z); if (d > bd) continue;
    if (!lineClear(p.pos.x, p.pos.y + 1.6, p.pos.z, pos.x, pos.y + 1.2, pos.z)) continue;
    bd = d; best = p;
  }
  if (!best) return false;
  witness.ped = best; best.callCrime = type; best.state = 'flee'; best.t = 2.5; best.fleeFrom.copy(pos); best.callAfter = true;
  return true;
}
function civExtra(p, dt) {
  if (p.island && hooks.islandPedAI(p, dt)) return true;
  if (hooks.crowdAI && hooks.crowdAI(p, dt)) return true;
  // returns true when this handled the ped's AI for the frame
  if (p.state === 'handsup') {
    p.t -= dt; const f = focusPos(); p.heading = lerpAngle(p.heading, Math.atan2(f.x - p.pos.x, f.z - p.pos.z), 1 - Math.exp(-6 * dt));
    if (p.t <= 0) p.flee(player.pos, 9);
    return true;
  }
  if (p.state === 'calling') {
    p.t -= dt; const f = focusPos(); p.heading = lerpAngle(p.heading, Math.atan2(p.pos.x - f.x, p.pos.z - f.z), 1 - Math.exp(-4 * dt));
    if (p.t <= 0) {
      p.state = 'flee'; p.t = 6; p.fleeFrom.copy(f); witness.ped = null;
      if (game.state === 'play' && !player.dead) {
        wanted.heat += (CRIME_PTS[p.callCrime] || 0.5) + 0.5; let s = 0; for (let k = 1; k <= 5; k++) if (wanted.heat >= HEAT_TH[k]) s = k;
        setStars(Math.max(wanted.stars, Math.max(1, s))); wanted.lastSeen.copy(f); toast('A witness called the police.', 2.5);
      }
    }
    return true;
  }
  if (p.state === 'waitCross') {
    const w = p.waitCross; p.waitT = (p.waitT || 0) + dt;
    if (!w || pedCrossOK(w) || p.waitT > 40) { if (w) w.set(); p.waitCross = null; p.state = 'walk'; p.waitT = 0; }
    else { p.heading = lerpAngle(p.heading, w.face, 1 - Math.exp(-5 * dt)); return true; }
  }
  return false;
}
function pedAfterAnimate(p) {
  if (p.state === 'handsup') p.h.pose('surrender', game.elapsed, false);
  if (p.state === 'calling') { p.h.armR.rotation.set(-0.45, 0, -0.5); p.h.foreR.rotation.set(-2.35, 0, 0); p.h.headG.rotation.z = -0.15; }
  if (p.umbrella) {
    const on = weather.rain > 0.25 && p.alive && p.state !== 'flee' && p.state !== 'calling' && p.state !== 'handsup';
    p.umbrella.visible = on; if (on) { p.h.armR.rotation.set(-0.5, 0, -0.08); p.h.foreR.rotation.set(-1.4, 0, 0); }
  }
  hooks.peopleOverlay(p);
  if (hooks.crowdOverlay) hooks.crowdOverlay(p);
}
// ---------------------------------------------------------------- reactions to the player
const REACT = { t: 0 };
function updateReactions(dt) {
  REACT.t -= dt; if (REACT.t > 0 || game.state !== 'play' || player.dead) return; REACT.t = 0.2;
  const p = player;
  // pointing a gun at people
  if (!p.car && p.weapon !== 'fist' && I.aim) {
    const t = aimTarget(0.22, 28);
    if (t && !t.mission) {
      if (t.kind === 'civ' && t.state !== 'handsup' && t.state !== 'flee' && t.state !== 'calling' && t.state !== 'board') { t.state = 'handsup'; t.t = rand(2, 3.5); }
      else if (t.kind === 'gang') { hooks.gangAlert(t.gang, t.pos, 30, true); }
      else if (t.kind === 'cop' && wanted.stars === 0 && dist2(t.pos.x, t.pos.z, p.pos.x, p.pos.z) < 20 * 20) { crime('assaultCop', t.pos); t.aggro = true; }
    }
    // drivers of stopped cars you aim at bail out
    camera.getWorldDirection(_ad2);
    for (const v of vehicles) {
      if (v.driver !== 'ai' || !v.ai || v.ai.mode !== 'traffic' || v.speed > 4 || v.t.police) continue;
      const dx = v.pos.x - p.pos.x, dz = v.pos.z - p.pos.z, d = Math.hypot(dx, dz); if (d > 12 || d < 1) continue;
      if ((dx * _ad2.x + dz * _ad2.z) / d > 0.93) { if (v.gang) hooks.gangCarHit(v); else bailOut(v); }
    }
  }
}
const _ad2 = new V3();
function bailOut(v) {
  if (v.driver !== 'ai' || !v.ai || v.ai.mode !== 'traffic') return;
  const [fx, fz] = v.fwd(), c = new Ped('civ', v.pos.x - fz * (v.t.W / 2 + 0.7), v.pos.z + fx * (v.t.W / 2 + 0.7));
  c.flee(player.pos, 12); v.driver = null; v.ai = null; v.throttle = 0; v.brake = 0; v.handbrake = true;
}
// gunfire near traffic: everyone floors it; stopped drivers may run for it
function trafficPanic(pos, byPlayer) {
  for (const v of vehicles) {
    if (v.driver !== 'ai' || !v.ai || v.ai.mode !== 'traffic' || v.t.police) continue;
    const d2 = dist2(v.pos.x, v.pos.z, pos.x, pos.z); if (d2 > 55 * 55) continue;
    if (v.gang) { if (byPlayer && d2 < 30 * 30) hooks.gangCarHit(v); continue; }
    if (d2 < 16 * 16 && v.speed < 3 && Math.random() < 0.45) bailOut(v); else v.ai.panicT = 6;
  }
}
// ---------------------------------------------------------------- glue
function buildStreetLife() { buildSignals(); hooks.buildTags(); }
function updateStreetLife(dt) { updateSignals(dt); updateReactions(dt); hooks.updateSpray(dt); hooks.manageGangs(dt); if (game.state === 'play') updatePoliceExtra(dt); }
function resetStreetLife(save) {
  for (const t of hooks.TAGS) hooks.setTagOwner(t, t.gang, false);
  if (save && Array.isArray(save.tags)) for (const id of save.tags) { const t = hooks.TAGS[id]; if (t) hooks.setTagOwner(t, 'player', false); }
  for (const g of hooks.GANGSTATE.groups.values()) for (const p of g.members) if (peds.includes(p)) p.dispose();
  hooks.GANGSTATE.groups.clear(); for (const id of hooks.GANG_IDS) hooks.GANGSTATE.hostile[id] = 0;
  hooks.GANGSTATE.warT = rand(120, 240); hooks.GANGSTATE.raidT = rand(200, 300); hooks.SPRAY.tag = null; clearRoadblocks();
  if (wanted.lastSeen) wanted.lastSeen.set(0, 0, 0);
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get REACT() { return REACT; }, get civExtra() { return civExtra; }, get giveUmbrella() { return giveUmbrella; }, get pedAfterAnimate() { return pedAfterAnimate; }, get reportCrime() { return reportCrime; }, get resetStreetLife() { return resetStreetLife; }, get trafficPanic() { return trafficPanic; } });

export { REACT, buildStreetLife, giveUmbrella, updateStreetLife, witness };

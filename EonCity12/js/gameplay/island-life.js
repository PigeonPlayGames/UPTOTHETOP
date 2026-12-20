// gameplay/island-life.js — island traffic, people, Hill Climb, routing to the island
// Code moved verbatim from the single-file EonCity.html (former section 17_island)
import { hooks, defineHooks } from '../core/hooks.js';
import { V3, dist2, fmtMoney, lerp, pick, rand, randi } from '../core/utils.js';
import { game } from '../core/state.js';
import { SFX } from '../audio/sfx.js';
import { HALF, N, nodeOf } from '../world/grid.js';
import { groundAt } from '../world/city.js';
import { NIGHT } from '../world/sky.js';
import { makeMarker } from '../core/particles.js';
import { TRAFFIC_TYPES } from '../data/vehicles.js';
import { Vehicle, vehicles } from '../entities/vehicle.js';
import { laneSeg, nodeX } from '../world/navigation.js';
import { addMoney, focusPos, keyName, player } from './player.js';
import { Ped, peds } from './peds.js';
import { obstacleAhead, speedControl, steerToward } from './traffic.js';
import { wanted } from './police.js';
import { bigText, toast } from '../ui/hud.js';
import { endMission, mission, setMission } from './missions.js';
import { addCustomPOI } from './business.js';
import { giveUmbrella } from './streetlife.js';
import { ISL, buildBridge, buildIslandGrid, buildIslandNature, buildIslandRoads, buildIslandTerrain, buildIslandTown, buildLighthouse, buildMarina, isl, islGrid, islSide, islandH } from '../world/island.js';

// ---------------------------------------------------------------- island life: traffic & people
function pathFollow(v, dt) {
  const ai = v.ai, P = ai.path, n = P.length; if (!P) return;
  // advance the waypoint index along the path
  for (let guard = 0; guard < 6; guard++) {
    const p = P[ai.i % n], q = P[(ai.i + 1) % n]; if (!q || (!ai.loop && ai.i + 1 >= n)) break;
    const tx = q.x - p.x, tz = q.z - p.z, L = Math.hypot(tx, tz) || 1;
    if (((v.pos.x - p.x) * tx + (v.pos.z - p.z) * tz) / L > L) ai.i++; else break;
  }
  if (!ai.loop && ai.i >= n - 3) { if (ai.onEnd) ai.onEnd(v); else { v.throttle = 0; v.brake = 1; } return; }
  const look = ai.i + 4, a = P[look % n], b = P[(look + 1) % n] || a;
  const tx = b.x - a.x, tz = b.z - a.z, L = Math.hypot(tx, tz) || 1, side = ai.lane * (ai.dir || 1);
  const ax = a.x - tz / L * side, az = a.z + tx / L * side;
  const ang = steerToward(v, ax, az, 2.4);
  let target = ai.cruise; if (Math.abs(ang) > 0.25) target = Math.min(target, 9);
  const ob = obstacleAhead(v); if (ob < 6) target = 0; else if (ob < 16) target = Math.min(target, (ob - 6) * 1.1);
  speedControl(v, target);
}
function islandRoute(fromBridge) {
  // bridge → link → ring (loop)
  const link = ISL.roads[1].pts, ring = ISL.roads[0].pts;
  return { link, ring };
}
function spawnIslandCar(onRing) {
  const f = focusPos(), ring = ISL.roads[0];
  for (let tries = 0; tries < 10; tries++) {
    const i = randi(0, ring.pts.length - 1), p = ring.pts[i], d = dist2(p.x, p.z, f.x, f.z);
    if (d < 70 * 70 || d > 240 * 240 || vehicles.some(o => dist2(o.pos.x, o.pos.z, p.x, p.z) < 100)) continue;
    const dir = Math.random() < 0.5 ? 1 : -1, pts = dir > 0 ? ring.pts : ring.pts.slice().reverse(), ii = dir > 0 ? i : ring.pts.length - 1 - i;
    const q = pts[(ii + 1) % pts.length], h = Math.atan2(q.x - pts[ii].x, q.z - pts[ii].z);
    const v = new Vehicle(pick(TRAFFIC_TYPES), p.x, p.z, h); v.pos.y = islandH(p.x, p.z);
    v.driver = 'ai'; v.ai = { mode: 'scripted', island: true, path: pts, i: ii, loop: true, lane: 2.2, cruise: rand(9, 13), drive: pathFollow };
    ISL.cars.push(v); return v;
  }
  return null;
}
function spawnBridgeCar() {
  const f = focusPos(), link = ISL.roads[1].pts, east = Math.random() < 0.5;
  const pts = east ? link : link.slice().reverse(), i = Math.floor(pts.length * rand(0.05, 0.4)), p = pts[i];
  if (dist2(p.x, p.z, f.x, f.z) < 60 * 60 || vehicles.some(o => dist2(o.pos.x, o.pos.z, p.x, p.z) < 120)) return;
  const q = pts[i + 1], v = new Vehicle(pick(TRAFFIC_TYPES), p.x, p.z, Math.atan2(q.x - p.x, q.z - p.z)); v.pos.y = groundAt(p.x, p.z);
  v.driver = 'ai'; ISL.cars.push(v);
  v.ai = { mode: 'scripted', island: true, path: pts, i, loop: false, lane: 2.2, cruise: rand(14, 18), drive: pathFollow, onEnd: car => {
    if (east) { const ring = ISL.roads[0].pts; car.ai.path = ring; car.ai.loop = true; car.ai.i = 0; car.ai.cruise = rand(9, 13); }
    else { car.ai = { mode: 'traffic', seg: laneSeg(N, nodeOf(ISL.zb), 2), cruise: rand(10, 14) }; }
  } };
}
function updateIslandLife(dt) {
  if (!islGrid) return;
  const f = focusPos(), near = f.x > HALF - 60;
  // animate: boats bob, lighthouse beam, bridge warning lights, lamps
  const t = game.elapsed;
  if (ISL.boats) ISL.boats.forEach((b, k) => { b.position.y = -0.5 + Math.sin(t * 1.1 + k) * 0.12; b.rotation.z = Math.sin(t * 0.8 + k * 2) * 0.04; });
  if (ISL.beam) { ISL.beam.rotation.y = t * 0.9; ISL.beamMat.opacity = 0.18 * NIGHT; ISL.lantern.emissiveIntensity = lerp(0.4, 3, NIGHT); }
  if (ISL.warn) { const on = Math.floor(t * 1.2) % 2 === 0; ISL.warn.forEach(w => w.visible = on); }
  if (ISL.lampMat) ISL.lampMat.color.setScalar(lerp(0.55, 1, NIGHT));
  seaRescue();
  ISL.manT = (ISL.manT || 0) - dt; if (ISL.manT > 0) return; ISL.manT = 0.5;
  ISL.cars = ISL.cars.filter(v => vehicles.includes(v));
  if (near && game.state !== 'menu') {
    const onIsle = f.x > ISL.shoreX - 80 && Math.hypot(f.x - ISL.cx, f.z - ISL.cz) < 380;
    const ringCars = ISL.cars.filter(v => v.ai && v.ai.island && v.ai.loop).length;
    if (onIsle && ringCars < 5 && Math.random() < 0.5) spawnIslandCar(true);
    if (ISL.cars.filter(v => v.ai && v.ai.island && !v.ai.loop).length < 2 && Math.random() < 0.15) spawnBridgeCar();
    // people in the village and on the beaches
    ISL.peds = ISL.peds.filter(p => peds.includes(p));
    if (onIsle && ISL.peds.length < 12) {
      const spots = [ISL.V, { x: ISL.cx - 40, z: ISL.cz - ISL.R(-Math.PI / 2) * 0.9 }, ISL.P1, { x: ISL.pier ? ISL.pier.x0 : ISL.cx, z: ISL.pier ? ISL.pier.z0 : ISL.cz }];
      const s = pick(spots), x = s.x + rand(-30, 30), z = s.z + rand(-30, 30), d = dist2(x, z, f.x, f.z);
      if (d > 35 * 35 && d < 160 * 160 && islandH(x, z) > 0.5) { const p = new Ped('civ', x, z); p.island = { x: s.x, z: s.z, r: 34 }; p.state = 'isle'; if (Math.random() < 0.3) giveUmbrella(p); ISL.peds.push(p); }
    }
  }
  for (const v of ISL.cars) if (dist2(v.pos.x, v.pos.z, f.x, f.z) > 330 * 330 && v !== player.car && !v.persistent) v.dispose();
}
// island pedestrians wander around their spot
function islandPedAI(p, dt) {
  if (!p.island || (p.state !== 'isle' && p.state !== 'walk')) return false;
  p.state = 'isle';
  if (!p.wT || p.wT <= 0 || !p.wTo) {
    if (p.idleT > 0) { p.idleT -= dt; return true; }
    const a = rand(0, 6.28), r = rand(4, p.island.r); p.wTo = { x: p.island.x + Math.cos(a) * r, z: p.island.z + Math.sin(a) * r }; p.wT = 25;
  }
  p.wT -= dt;
  const d = p.moveToward(p.wTo.x, p.wTo.z, p.walkSpeed, dt, true);
  if (d < 0.8 || p.stuckT > 1.2) { p.wTo = null; p.wT = 0; p.idleT = rand(2, 8); p.stuckT = 0; }
  return true;
}
// ---------------------------------------------------------------- hill climb time trial
const HILL = { best: 0 };
function startHillClimb() {
  if (mission) { toast('Finish what you\'re doing first.'); return; }
  if (!player.car) { toast('You need a car for the hill climb.'); return; }
  const ring = ISL.roads[0].pts, hill = ISL.roads[2].pts, f = player.car.pos;
  // checkpoints: along the coastal ring to the hill road, then up to the lighthouse
  let si = 0, bd = 1e9; ring.forEach((p, i) => { const d = dist2(p.x, p.z, f.x, f.z); if (d < bd) { bd = d; si = i; } });
  let ei = 0; bd = 1e9; ring.forEach((p, i) => { const d = dist2(p.x, p.z, hill[0].x, hill[0].z); if (d < bd) { bd = d; ei = i; } });
  const cps = []; const n = ring.length, fwd = ((ei - si + n) % n) < n / 2 ? 1 : -1;
  for (let k = si; k !== ei; k = (k + fwd + n) % n) if (Math.abs(((k - si) * fwd + n) % n) % 22 === 11) cps.push(ring[k]);
  for (let k = 14; k < hill.length; k += 14) cps.push(hill[k]); cps.push(hill[hill.length - 1]);
  const mk = makeMarker(0xffcf6b, 6, 4); const limit = Math.round(20 + cps.length * 2.4);
  const m = {
    kind: 'hillclimb', side: true, title: 'Hill Climb', subtitle: 'Beat the clock to the lighthouse', cps, i: 0, t: 0, limit, markers: [mk], blips: [],
    update(dt) {
      if (!player.car) { endMission(false, 'You left your car.'); return; }
      this.t += dt; const c = this.cps[this.i], f2 = focusPos();
      mk.position.set(c.x, c.y, c.z);
      this.blips = [{ x: c.x, z: c.z, color: '#ffcf6b', edge: true }];
      this.obj = `Hill Climb · checkpoint <b>${this.i + 1}/${this.cps.length}</b> · <b>${Math.max(0, this.limit - this.t).toFixed(1)}s</b>`;
      if (dist2(f2.x, f2.z, c.x, c.z) < 11 * 11) { this.i++; SFX.beep(true); if (this.i >= this.cps.length) { this.finish(); return; } }
      if (this.t > this.limit) endMission(false, 'Out of time.');
    },
    finish() {
      const t = this.t, first = !player.stats.hillBest, pb = !player.stats.hillBest || t < player.stats.hillBest;
      if (pb) player.stats.hillBest = +t.toFixed(2);
      const pay = first ? 1500 : pb ? 800 : 300; addMoney(pay, true); SFX.pass();
      bigText(pb ? 'NEW RECORD!' : 'HILL CLIMB DONE', `${t.toFixed(2)}s · +${fmtMoney(pay)}`, '#ffcf6b', 4);
      endMission(false, '', 0, true);
    },
  };
  setMission(m); SFX.ui(); bigText('HILL CLIMB', `Reach the lighthouse in ${limit}s`, '#ffcf6b', 2.6);
}
// ---------------------------------------------------------------- glue
function buildIsland() {
  buildIslandRoads(); buildIslandGrid(); buildIslandTerrain(); buildBridge(); buildIslandTown(); buildLighthouse(); buildIslandNature(); buildMarina();
  const hp = addCustomPOI('hill', new V3(ISL.V.x + 6, isl.landY, ISL.zb + 9), 3, 0xffcf6b, 'H', () => player.car ? { prompt: `Press <kbd>${keyName('use')}</kbd> to start the <b>Hill Climb</b> time trial${player.stats.hillBest ? ` · best ${player.stats.hillBest}s` : ''}`, act: startHillClimb } : { prompt: '<b>Hill Climb</b> — bring a car.' });
  hp.name = 'Hill Climb';
  ISL.built = true;
}
// ---------------------------------------------------------------- police / GPS routing across the bridge
const B0 = () => ({ x: HALF + 6, z: ISL.zb }), B1 = () => ({ x: ISL.xb + 14, z: ISL.zb });
function outerRoute(v, tx, tz) {
  if (!ISL.built) return null;
  const vOut = islSide(v.pos.x), tOut = islSide(tx);
  if (!vOut && !tOut) return null;
  const b0 = B0(), b1 = B1();
  if (!vOut && tOut) return dist2(v.pos.x, v.pos.z, b0.x, b0.z) < 30 * 30 ? { x: b1.x, z: b1.z, direct: true } : { x: nodeX(N), z: ISL.zb, direct: false };
  const onB = Math.abs(v.pos.z - ISL.zb) < 8 && v.pos.x < ISL.xb + 4;
  if (vOut && !tOut) return v.pos.x > b0.x + 6 ? (onB || v.pos.x < ISL.xb + 20 ? { x: b0.x - 12, z: ISL.zb, direct: true } : { x: b1.x, z: b1.z, direct: true }) : null;
  if (onB) return { x: tx > v.pos.x ? b1.x : b0.x - 12, z: ISL.zb, direct: true };
  return { x: tx, z: tz, direct: true };
}
function spawnIslandPolice() {
  const f = focusPos(), type = wanted.stars >= 4 && Math.random() < 0.4 ? 'swat' : 'police';
  let x, z, h;
  const ring = ISL.roads[0].pts;
  if (f.x > ISL.shoreX - 20) { for (let k = 0; k < 12; k++) { const p = pick(ring), d = dist2(p.x, p.z, f.x, f.z); if (d > 90 * 90 && d < 190 * 190 && !vehicles.some(o => dist2(o.pos.x, o.pos.z, p.x, p.z) < 64)) { x = p.x; z = p.z; h = Math.atan2(f.x - p.x, f.z - p.z); break; } } }
  if (x === undefined) { x = B0().x + 2; z = ISL.zb + 2.2; h = Math.PI / 2; if (dist2(x, z, f.x, f.z) < 80 * 80) return; }
  const v = new Vehicle(type, x, z, h); v.pos.y = groundAt(x, z); v.driver = 'ai'; v.ai = { mode: 'chase', navT: 0 }; v.copsInside = type === 'swat' ? 4 : 2; v.siren = true;
}
// GPS: when the route crosses the bridge, go via the bridge end in the city
function gpsOuter(f, tg) {
  if (!ISL.built) return null;
  const fOut = islSide(f.x), tOut = islSide(tg.x); if (!fOut && !tOut) return null;
  const b0 = B0(), b1 = B1();
  if (fOut && tOut) return { pre: [], to: tg, post: [] };
  if (!fOut && tOut) return { pre: [], to: { x: nodeX(N), z: ISL.zb }, post: [[b0.x, b0.z], [b1.x, b1.z], [tg.x, tg.z]] };
  return { pre: [[f.x, f.z], [b1.x, b1.z], [b0.x, b0.z]], from: { x: nodeX(N), z: ISL.zb }, to: tg, post: [] };
}
// anyone who ends up in the sea washes up at the bridge end
function seaRescue() {
  const p = player, f = p.car ? p.car.pos : p.pos;
  if (f.y > -6 || game.state !== 'play' || player.swim || (player.car && player.car.water)) return;
  const b1 = B1(); toast('You washed up on the shore of Sunset Isle.', 3);
  if (p.car) { p.car.pos.set(b1.x, groundAt(b1.x, b1.z), b1.z); p.car.vel.set(0, 0); p.car.heading = Math.PI / 2; p.car.vy = 0; p.car.air = false; }
  else { p.pos.set(b1.x, groundAt(b1.x, b1.z), b1.z); p.vel.set(0, 0, 0); }
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get gpsOuter() { return gpsOuter; }, get islandPedAI() { return islandPedAI; }, get outerRoute() { return outerRoute; }, get spawnIslandPolice() { return spawnIslandPolice; } });

export { buildIsland, pathFollow, startHillClimb, updateIslandLife };

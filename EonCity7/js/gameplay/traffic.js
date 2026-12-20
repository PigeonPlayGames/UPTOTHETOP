// gameplay/traffic.js — AI driving, traffic spawning and car collisions
// Code moved verbatim from the single-file EonCity.html (former section 04_play)
import { hooks } from '../core/hooks.js';
import { angDiff, clamp, dist2, lerp, pick, rand, randi } from '../core/utils.js';
import { game } from '../core/state.js';
import { HQ, camera } from '../core/renderer.js';
import { AC, att, tone } from '../audio/audio-core.js';
import { SFX } from '../audio/sfx.js';
import { CELL, N, blocks, cellOf, nodeOf } from '../world/grid.js';
import { lineClear } from '../world/city.js';
import { fxHit, fxSparks } from '../core/particles.js';
import { TRAFFIC_TYPES } from '../data/vehicles.js';
import { Vehicle, inCarBox, vehicleCircles, vehicles } from '../entities/vehicle.js';
import { DIRS, bfsField, laneSeg, nextSeg, nodeX, validDir } from '../world/navigation.js';
import { camShake, focusPos, player } from './player.js';
import { _m } from './combat.js';
import { Ped, peds } from './peds.js';

// ---------------------------------------------------------------- traffic & AI driving
function steerToward(v, tx, tz, gain = 2.4) {
  const desired = Math.atan2(tx - v.pos.x, tz - v.pos.z), d = angDiff(v.heading, desired);
  v.steer = clamp(-d * gain, -1, 1) * (v.vF < -0.5 ? -1 : 1); return d;
}
function speedControl(v, target) {
  const e = target - v.vF;
  v.throttle = clamp(e * 0.35, 0, 1); v.brake = e < -1.5 ? clamp(-e * 0.25, 0, 1) : 0;
}
function obstacleAhead(v, range = 16, width = 2.4) {
  const fx = Math.sin(v.heading), fz = Math.cos(v.heading), rx = -fz, rz = fx; let minD = 99;
  const test = (x, z, w) => { const dx = x - v.pos.x, dz = z - v.pos.z; if (Math.abs(dx) > range + 3 || Math.abs(dz) > range + 3) return; const f = dx * fx + dz * fz, s = dx * rx + dz * rz; if (f > v.t.L * 0.4 && f < range && Math.abs(s) < w) minD = Math.min(minD, f); };
  for (const o of vehicles) if (o !== v) test(o.pos.x, o.pos.z, width);
  for (const p of peds) if (p.alive) test(p.pos.x, p.pos.z, 1.6);
  if (game.state === 'play' && !player.car && !player.dead) test(player.pos.x, player.pos.z, 1.7);
  return minD;
}
function trafficDrive(v, dt) {
  const ai = v.ai;
  if (!ai.seg) ai.seg = laneSeg(clamp(nodeOf(v.pos.x), 0, N - 1), nodeOf(v.pos.z), 0);
  let s = ai.seg;
  let tp = (v.pos.x - s.ax) * s.dx + (v.pos.z - s.az) * s.dz;
  if (tp > s.len - 1) { ai.lastTurn = v.ind === 2 ? 0 : v.ind; ai.seg = s = ai.nextSeg || nextSeg(s); ai.nextSeg = null; tp = (v.pos.x - s.ax) * s.dx + (v.pos.z - s.az) * s.dz; }
  hooks.aiIndicate(v, s, tp);
  const look = clamp(tp, 0, s.len) + 7;
  const tx = s.ax + s.dx * look, tz = s.az + s.dz * look;
  const ang = steerToward(v, tx, tz, 2.2);
  ai.panicT = Math.max(0, (ai.panicT || 0) - dt);
  let target = ai.panicT > 0 ? 22 : ai.cruise;
  if (Math.abs(ang) > 0.3) target = Math.min(target, 7);
  ai.atLight = false; if (!(ai.panicT > 0) && !v.siren) target = Math.min(target, hooks.signalCap(v, s, tp));
  const nearLights = hooks.hasSignal(s.ti, s.tj) && s.len - tp < 70;
  const ob = ai.ignoreT > 0 ? 99 : obstacleAhead(v);
  ai.ignoreT = Math.max(0, (ai.ignoreT || 0) - dt);
  if (ob < 6) target = 0; else if (ob < 16) target = Math.min(target, (ob - 6) * 1.1);
  speedControl(v, target);
  if (target === 0 && Math.abs(v.vF) < 0.5 && !ai.atLight) { ai.waitT = (ai.waitT || 0) + dt; if (ai.waitT > (nearLights ? 22 : 4)) { ai.ignoreT = 1.6; ai.waitT = 0; } if (ai.waitT > 1.8 && !player.car && dist2(player.pos.x, player.pos.z, v.pos.x, v.pos.z) < 140 && !ai.honked) { ai.honked = true; honkAt(v); } } else { ai.waitT = 0; ai.honked = false; }
  // patrolling police notice crimes via crime(); join pursuit
  if (v.t.police && hooks.wanted.stars > 0 && (hooks.wanted.chaseCount || 0) < (hooks.wanted.desired || 0) && dist2(v.pos.x, v.pos.z, focusPos().x, focusPos().z) < 160 * 160) { v.ai = { mode: 'chase', navT: 0 }; v.siren = true; hooks.wanted.chaseCount = (hooks.wanted.chaseCount || 0) + 1; }
}
function honkAt(v) { if (!AC) return; const d = camera.position.distanceTo(v.pos); const t = AC.currentTime; const g = att(d, 0.12); tone('square', 370, t, 0.35, g, null, 1300); tone('square', 466, t, 0.35, g, null, 1300); }
function navTo(v, tx, tz, dt, maxSpeed) {
  const ai = v.ai;
  const orr = hooks.outerRoute(v, tx, tz); if (orr) { tx = orr.x; tz = orr.z; if (orr.direct) { ai.navT = 1; ai.direct = true; ai.node = null; } }
  if (ai.revT > 0) { ai.revT -= dt; v.throttle = 0; v.brake = 1; v.rev = true; v.steer = -ai.revSteer; return; }
  v.rev = false;
  ai.navT = (ai.navT || 0) - dt;
  if (ai.navT <= 0) {
    ai.navT = 0.35;
    const dd = Math.hypot(tx - v.pos.x, tz - v.pos.z);
    ai.direct = dd < 18 || (dd < 180 && lineClear(v.pos.x, 1, v.pos.z, tx, 1, tz) && lineClear(v.pos.x + Math.cos(v.heading) * 1.2, 1, v.pos.z - Math.sin(v.heading) * 1.2, tx, 1, tz) && lineClear(v.pos.x - Math.cos(v.heading) * 1.2, 1, v.pos.z + Math.sin(v.heading) * 1.2, tx, 1, tz));
    if (!ai.direct) {
      const ti = nodeOf(tx), tj = nodeOf(tz);
      if (!ai.field || ai.fi !== ti || ai.fj !== tj) { ai.field = bfsField(ti, tj); ai.fi = ti; ai.fj = tj; ai.node = null; }
      const F = ai.field, idx = (i, j) => F[i * (N + 1) + j];
      if (!ai.node) {
        const ci = clamp(cellOf(v.pos.x), 0, N - 1), cj = clamp(cellOf(v.pos.z), 0, N - 1);
        const fx = Math.sin(v.heading), fz = Math.cos(v.heading); let best = null, bs = 1e9;
        for (const [a, b] of [[ci, cj], [ci + 1, cj], [ci, cj + 1], [ci + 1, cj + 1]]) {
          const nx = nodeX(a), nz = nodeX(b), dx = nx - v.pos.x, dz = nz - v.pos.z, d = Math.hypot(dx, dz);
          const sc = idx(a, b) * CELL + d + ((dx * fx + dz * fz) < 0 ? 30 : 0);
          if (sc < bs) { bs = sc; best = [a, b]; }
        }
        ai.node = best;
      }
      if (dist2(v.pos.x, v.pos.z, nodeX(ai.node[0]), nodeX(ai.node[1])) < 64) {
        let best = ai.node, bv = idx(ai.node[0], ai.node[1]);
        for (const [dx, dz] of DIRS) { const a = ai.node[0] + dx, b = ai.node[1] + dz; if (a < 0 || b < 0 || a > N || b > N) continue; if (idx(a, b) < bv) { bv = idx(a, b); best = [a, b]; } }
        ai.prevNode = ai.node; ai.node = best;
      }
    } else ai.node = null;
  }
  let ax = tx, az = tz;
  if (!ai.direct && ai.node) { ax = nodeX(ai.node[0]); az = nodeX(ai.node[1]); }
  const ang = steerToward(v, ax, az, 2.6);
  let target = maxSpeed;
  const dn = Math.hypot(ax - v.pos.x, az - v.pos.z);
  if (Math.abs(ang) > 0.5) target = Math.min(target, lerp(22, 9, clamp((Math.abs(ang) - 0.5) / 1.2, 0, 1)));
  if (!ai.direct && ai.node && dn < Math.max(12, v.speed * 1.3)) target = Math.min(target, 16);
  speedControl(v, target);
  if (Math.abs(ang) > 1.9 && v.vF < 6) { v.throttle = 0; v.brake = 1; v.steer = -v.steer; }
  if ((v.throttle > 0.3 || v.brake > 0.5) && Math.abs(v.vF) < 1.2) ai.stuckT = (ai.stuckT || 0) + dt; else ai.stuckT = Math.max(0, (ai.stuckT || 0) - dt * 2);
  if (ai.stuckT > 1.1) { ai.revT = 1.0; ai.revSteer = v.steer >= 0 ? 1 : -1; ai.stuckT = 0; }
}
function policeDrive(v, dt) {
  const ai = v.ai; v.siren = true;
  if (player.dead) { speedControl(v, 0); v.steer = 0; return; }
  const tp = hooks.copTarget(v), d = Math.hypot(tp.x - v.pos.x, tp.z - v.pos.z);
  if (!player.car && v.copsInside > 0 && d < 17) {
    v.throttle = 0; v.brake = 1; v.steer = 0;
    if (Math.abs(v.vF) < 2.5) deployCops(v);
    return;
  }
  if (!player.car && v.copsInside === 0) { v.throttle = 0; v.brake = 1; return; }
  if (player.car && d < 10 && player.car.speed < 3) {
    v.throttle = 0; v.brake = 1; v.steer = 0;
    if (v.copsInside > 0 && Math.abs(v.vF) < 2.5) deployCops(v);
    return;
  }
  let tx = tp.x, tz = tp.z;
  if (player.car && hooks.wanted.seen) { tx += player.car.vel.x * clamp(d / 30, 0.2, 1.2); tz += player.car.vel.y * clamp(d / 30, 0.2, 1.2); }
  let max = v.t.max * (hooks.wanted.stars >= 3 ? 0.98 : 0.9);
  if (player.car && player.car.speed < 6) max = clamp((d - 9) * 1.1, 4, max);
  navTo(v, tx, tz, dt, max);
}
function fleeDrive(v, dt) {
  const ai = v.ai, f = focusPos();
  ai.fleeT = (ai.fleeT || 0) - dt;
  if (ai.fleeT <= 0 || dist2(v.pos.x, v.pos.z, ai.tx, ai.tz) < 400) {
    ai.fleeT = 3; let best = null, bd = -1e9;
    for (let k = 0; k < 14; k++) { const i = randi(0, N), j = randi(0, N), x = nodeX(i), z = nodeX(j); const d = dist2(x, z, f.x, f.z) - dist2(x, z, v.pos.x, v.pos.z) * 0.6; if (d > bd) { bd = d; best = [x, z]; } }
    ai.tx = best[0]; ai.tz = best[1];
  }
  navTo(v, ai.tx, ai.tz, dt, v.t.max * (ai.speedK || 0.8));
}
function deployCops(v) {
  const [fx, fz] = v.fwd();
  for (let k = 0; k < v.copsInside; k++) {
    const side = k % 2 ? 1 : -1, back = Math.floor(k / 2) * 1.5;
    const c = new Ped('cop', v.pos.x + -fz * side * (v.t.W / 2 + 0.8) - fx * back, v.pos.z + fx * side * (v.t.W / 2 + 0.8) - fz * back);
    c.state = 'chase'; c.heading = v.heading;
  }
  v.copsInside = 0; v.driver = null; v.ai = { mode: 'parked' };
}
function spawnRoadCar(type, minD, maxD, towardFocus) {
  const f = focusPos();
  for (let tries = 0; tries < 12; tries++) {
    const i = randi(0, N), j = randi(0, N), d = randi(0, 3);
    if (!validDir(i, j, d)) continue;
    const seg = laneSeg(i, j, d), t = rand(4, seg.len - 4);
    const x = seg.ax + seg.dx * t, z = seg.az + seg.dz * t, dd = Math.sqrt(dist2(x, z, f.x, f.z));
    if (dd < minD || dd > maxD) continue;
    if (vehicles.some(o => dist2(o.pos.x, o.pos.z, x, z) < 100)) continue;
    let h = Math.atan2(seg.dx, seg.dz);
    if (towardFocus) { const want = Math.atan2(f.x - x, f.z - z); if (Math.abs(angDiff(h, want)) > Math.PI / 2) { const s2 = laneSeg(seg.ti, seg.tj, (d + 2) % 4); h = Math.atan2(s2.dx, s2.dz); return { v: new Vehicle(type, s2.ax + s2.dx * (s2.len - t), s2.az + s2.dz * (s2.len - t), h), seg: s2 }; } }
    return { v: new Vehicle(type, x, z, h), seg };
  }
  return null;
}
function manageTraffic(dt) {
  const f = focusPos(), want = HQ() ? 26 : 15;
  let n = 0; for (const v of vehicles) if (v.ai && v.ai.mode === 'traffic') n++;
  if (n < want) {
    const police = Math.random() < 0.09;
    const r = spawnRoadCar(police ? 'police' : pick(TRAFFIC_TYPES), game.state === 'play' ? 75 : 20, 230, false);
    if (r) { r.v.driver = 'ai'; r.v.ai = { mode: 'traffic', seg: r.seg, cruise: rand(10, 14.5) }; r.v.vel.set(Math.sin(r.v.heading) * 8, Math.cos(r.v.heading) * 8); if (police) r.v.copsInside = 2; }
  }
  for (let i = vehicles.length - 1; i >= 0; i--) {
    const v = vehicles[i]; if (v === player.car || v.persistent) continue;
    const d2 = dist2(v.pos.x, v.pos.z, f.x, f.z);
    if (d2 > 285 * 285 || (v.dead && v.wreckT > 25 && d2 > 90 * 90) || (v.ai && v.ai.mode === 'leave' && d2 > 200 * 200)) v.dispose();
  }
}
function manageLots() {
  const f = focusPos();
  for (const col of blocks) for (const b of col) {
    if (b.type !== 'lot') continue;
    const d2 = dist2(b.cx, b.cz, f.x, f.z);
    if (d2 < 170 * 170 && !b.filled) {
      b.filled = true;
      const lotTypes = ['sedan', 'sedan', 'sports', 'muscle', 'van', 'taxi']; if (hooks.glbParts.suv) lotTypes.push('suv', 'suv');
      for (const s of b.slots) if (!s.car && Math.random() < 0.5) { const v = new Vehicle(pick(lotTypes), s.x, s.z, s.h); v.slot = s; s.car = v; }
    } else if (d2 > 250 * 250 && b.filled) {
      b.filled = false;
      for (const s of b.slots) if (s.car && s.car !== player.car && !s.car.persistent) { s.car.dispose(); s.car = null; }
    }
  }
}
function updateVehicles(dt) {
  const f = focusPos();
  for (const v of vehicles) {
    if (v.driver === 'ai' && v.ai && !v.dead) {
      if (v.ai.mode === 'traffic') trafficDrive(v, dt);
      else if (v.ai.mode === 'chase') policeDrive(v, dt);
      else if (v.ai.mode === 'race') hooks.raceDrive(v, dt);
      else if (v.ai.mode === 'leave') navTo(v, v.ai.tx, v.ai.tz, dt, 20);
      else if (v.ai.mode === 'flee') fleeDrive(v, dt);
      else if (v.ai.mode === 'scripted') { if (v.ai.drive) v.ai.drive(v, dt); else { v.throttle = 0; v.brake = 1; } }
      else if (v.ai.mode === 'parked') { v.throttle = 0; v.brake = 1; }
    } else if (v !== player.car) { v.throttle = 0; v.brake = 0; v.rev = false; v.handbrake = !v.dead; v.steer *= 0.9; }
    const far = dist2(v.pos.x, v.pos.z, f.x, f.z) > 240 * 240 && !v.persistent && !(v.ai && v.ai.mode === 'chase');
    if (far && v !== player.car) { v.vel.set(0, 0); }
    else if (v.speed > 0.02 || v.throttle > 0 || v === player.car || (v.dead && v.wreckT < 8)) v.physics(dt);
    v.visuals(dt);
  }
  carCollisions();
  carPedCollisions();
}
let hitCopCD = 0;
function carCollisions() {
  hitCopCD -= 1 / 60;
  for (let a = 0; a < vehicles.length; a++) {
    const A = vehicles[a];
    for (let b = a + 1; b < vehicles.length; b++) {
      const B = vehicles[b];
      if (dist2(A.pos.x, A.pos.z, B.pos.x, B.pos.z) > 64) continue;
      if (Math.abs(A.pos.y - B.pos.y) > 1.7) continue; // flew over it
      const ca = vehicleCircles(A), cb = vehicleCircles(B);
      for (const p of ca) for (const q of cb) {
        let nx = p[0] - q[0], nz = p[1] - q[1]; const d = Math.hypot(nx, nz), rr = A.r + B.r;
        if (d >= rr || d < 1e-4) continue;
        nx /= d; nz /= d; const ov = rr - d, ma = A.mass, mb = B.mass, tot = ma + mb;
        A.pos.x += nx * ov * mb / tot; A.pos.z += nz * ov * mb / tot; B.pos.x -= nx * ov * ma / tot; B.pos.z -= nz * ov * ma / tot;
        const rv = (A.vel.x - B.vel.x) * nx + (A.vel.y - B.vel.y) * nz;
        if (rv < 0) {
          const j = -1.3 * rv / (1 / ma + 1 / mb);
          A.vel.x += nx * j / ma; A.vel.y += nz * j / ma; B.vel.x -= nx * j / mb; B.vel.y -= nz * j / mb;
          const imp = -rv; if (A.air) A.airHit = true; if (B.air) B.airHit = true;
          if (imp > 5) {
            const pA = A === player.car, pB = B === player.car;
            if (pA && B.gang) hooks.gangCarHit(B); if (pB && A.gang) hooks.gangCarHit(A);
            A.damage((imp - 5) * 1.4 * (pA ? 0.5 : 1), pB); B.damage((imp - 5) * 1.4 * (pB ? 0.5 : 1), pA);
            A.heading += (Math.random() - 0.5) * imp * 0.012; B.heading += (Math.random() - 0.5) * imp * 0.012;
            if (imp > 8) fxSparks((p[0] + q[0]) / 2, 0.7, (p[1] + q[1]) / 2, 10);
            if (pA || pB) {
              SFX.thud(imp / 22); camShake(clamp(imp / 35, 0, 0.7));
              const other = pA ? B : A;
              if (other.t.police && hitCopCD <= 0) { hitCopCD = 2; hooks.crime('hitCop'); }
              if (other.ai && other.ai.mode === 'traffic') { other.ai.panicT = 8; honkAt(other); }
            }
          }
        }
      }
    }
  }
}
function carPedCollisions() {
  for (const v of vehicles) {
    const sp = v.speed; if (sp < 2) continue;
    for (const p of peds) {
      if (!p.alive || dist2(v.pos.x, v.pos.z, p.pos.x, p.pos.z) > 16) continue;
      if (!inCarBox(v, p.pos.x, p.pos.z, 0.2)) continue;
      if (sp > 5) {
        _m.set(v.vel.x * 0.75 + rand(-1, 1), 3 + sp * 0.15, v.vel.y * 0.75 + rand(-1, 1));
        p.die(null, v === player.car ? 'player' : 'npc', _m); fxHit(p.pos.x, 1, p.pos.z);
        v.vel.multiplyScalar(0.93);
        if (v === player.car) { SFX.thud(0.6); camShake(0.2); }
      }
    }
  }
}

export { deployCops, manageLots, manageTraffic, navTo, obstacleAhead, spawnRoadCar, speedControl, steerToward, updateVehicles };

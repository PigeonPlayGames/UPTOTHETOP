// gameplay/peds.js — pedestrians (Ped class) and their AI
// Code moved verbatim from the single-file EonCity.html (former section 04_play)
import { hooks, defineHooks } from '../core/hooks.js';
import { V3, clamp, dist2, lerp, pick, rand, randi } from '../core/utils.js';
import { game } from '../core/state.js';
import { HQ, camera } from '../core/renderer.js';
import { SFX } from '../audio/sfx.js';
import { BLOCK, N, ROAD, blockC, blocks, cellOf } from '../world/grid.js';
import { collideCircle, cornerPos, groundAt, lineClear } from '../world/city.js';
import { addTracer, fxHit, fxSparks, glow } from '../core/particles.js';
import { HAIRS, Human, SKINS, randomCivLook } from '../entities/human.js';
import { inCarBox, vehicles } from '../entities/vehicle.js';
import { damagePlayer, focusPos, lerpAngle, player } from './player.js';
import { _hp, _m, gunshotEvent } from './combat.js';

// ---------------------------------------------------------------- pedestrians
const peds = [];
// is there something solid (building, prop, tree, lamp post) where a walker would stand at (x, z)?
const _probe = { x: 0, z: 0 }, WAY_OFFS = [0, 0.3, 0.6, 0.9, 1.25, 1.6, 2.0];
function solidAt(x, z, y = 0.5) { _probe.x = x; _probe.z = z; return !!collideCircle(_probe, 0.44, y); }   // a walker is 0.35 wide; keep a hand's breadth
const kOf = (sx, sz) => sz < 0 ? (sx < 0 ? 0 : 1) : (sx > 0 ? 2 : 3);
// ---------------- walking routes. Nodes are the sidewalk corners of every block (i, j, corner k: 0 = −x−z,
// 1 = +x−z, 2 = +x+z, 3 = −x+z). Edges run along a block's sides and across the streets at the lights.
const NODE = (i, j, k) => (i * N + j) * 4 + k;
function planRoute(i0, j0, k0, i1, j1, k1) {
  const n = N * N * 4, dist = new Float32Array(n).fill(1e9), prev = new Int32Array(n).fill(-1), cross = new Uint8Array(n), done = new Uint8Array(n);
  const s0 = NODE(i0, j0, k0), goal = NODE(i1, j1, k1), open = [s0]; dist[s0] = 0;
  const [gx, gz] = cornerPos(i1, j1, k1), hx = (id) => { const k = id & 3, ij = id >> 2, [x, z] = cornerPos((ij / N) | 0, ij % N, k); return Math.abs(x - gx) + Math.abs(z - gz); };
  while (open.length) {
    let bi = 0, bf = 1e9; for (let q = 0; q < open.length; q++) { const f = dist[open[q]] + hx(open[q]); if (f < bf) { bf = f; bi = q; } }
    const u = open[bi]; open[bi] = open[open.length - 1]; open.pop(); if (done[u]) continue; done[u] = 1; if (u === goal) break;
    const k = u & 3, ij = u >> 2, i = (ij / N) | 0, j = ij % N, sx = (k === 1 || k === 2) ? 1 : -1, sz = k >= 2 ? 1 : -1;
    const E = [[i, j, (k + 1) % 4, BLOCK - 4, 0], [i, j, (k + 3) % 4, BLOCK - 4, 0]];
    if (i + sx >= 0 && i + sx < N) E.push([i + sx, j, kOf(-sx, sz), ROAD + 4 + 14, 1]);   // crossing (+ the wait for the lights)
    if (j + sz >= 0 && j + sz < N) E.push([i, j + sz, kOf(sx, -sz), ROAD + 4 + 14, 1]);
    for (const [a, b, c, w, x] of E) { const v = NODE(a, b, c), nd = dist[u] + w * rand(0.9, 1.15); if (nd < dist[v]) { dist[v] = nd; prev[v] = u; cross[v] = x; open.push(v); } }
  }
  const R = []; for (let v = goal; v !== -1; v = prev[v]) { const k = v & 3, ij = v >> 2; R.push({ i: (ij / N) | 0, j: ij % N, k, cross: !!cross[v] && v !== s0 }); if (v === s0) break; }
  R.reverse(); if (!R.length || R[0].i !== i0 || R[0].j !== j0 || R[0].k !== k0) R.unshift({ i: i0, j: j0, k: k0, cross: false });
  return R;
}
// somewhere to go: a corner 1–4 blocks away, more often near a park or one of the city's landmarks
function pickDest(i, j, k) {
  for (let t = 0; t < 12; t++) {
    const a = clamp(i + randi(-4, 4), 0, N - 1), b = clamp(j + randi(-4, 4), 0, N - 1), c = randi(0, 3), B = blocks[a] && blocks[a][b];
    if (Math.abs(a - i) + Math.abs(b - j) < (t < 8 ? 2 : 1) && c === k) continue;
    if (t < 4 && B && B.type !== 'park' && !B.special && Math.random() < 0.4) continue;
    return [a, b, c];
  }
  return [i, j, (k + 2) % 4];
}
class Ped {
  constructor(kind, x, z, opts = {}) {
    this.kind = kind;
    const skin = pick(SKINS);
    const f = Math.random() < 0.3;
    const look = opts.look ? opts.look : kind === 'cop' ? { shirt: 0x2b4c8c, pants: 0x161d2e, skin, cap: true, capColor: 0x101a33, armed: true, badge: true, belt: 0x111111, shoes: 0x0a0a0a, female: f, hairStyle: f ? 'bun' : 'short', hair: pick(HAIRS), sleeves: Math.random() < 0.5 ? skin : undefined, build: rand(0.97, 1.06) }
      : kind === 'guard' ? { shirt: 0x1c1c1c, pants: 0x222222, skin, hair: pick(HAIRS), hairStyle: pick(['buzz', 'short', 'slick']), armed: true, jacket: 0x1c1c1c, shoes: 0x0a0a0a, shades: Math.random() < 0.5, build: rand(1.0, 1.08) }
        : kind === 'target' ? { shirt: 0xf4f4f4, pants: 0xd8c9a0, skin, hair: 0x1a1410, hairStyle: 'slick', jacket: 0xd8c9a0, shoes: 0x5a3a22, watch: 0xe0c04a }
          : randomCivLook();
    this.h = new Human(look); this.pos = this.h.g.position; this.pos.set(x, groundAt(x, z), z);
    this.vel = new V3(); this.heading = rand(0, 6.28); this.alive = true;
    this.health = { cop: 70, guard: 90, target: 60 }[kind] || 35;
    this.state = 'idle'; this.t = 0; this.fleeFrom = new V3(); this.shootT = rand(0.6, 1.6); this.deadT = 0; this.losT = 0; this.sees = false;
    this.walkSpeed = rand(1.2, 1.8); hooks.personalize(this); this.path = null; this.aggro = false; this.stuckT = 0; this.home = new V3(x, 0, z);
    this.speedNow = 0;
    peds.push(this);
  }
  // walking somewhere: a destination a few blocks away and a route over the sidewalks and crossings to it
  setWalk(dest) {
    const i = clamp(cellOf(this.pos.x), 0, N - 1), j = clamp(cellOf(this.pos.z), 0, N - 1);
    let best = 0, bd = 1e9; for (let k = 0; k < 4; k++) { const [x, z] = cornerPos(i, j, k); const d = dist2(x, z, this.pos.x, this.pos.z); if (d < bd) { bd = d; best = k; } }
    const old = this.path, lane = old && old.lane !== undefined ? old.lane : rand(0.2, 0.95);   // how far to the right of the line this person keeps
    const to = dest || pickDest(i, j, best), route = planRoute(i, j, best, to[0], to[1], to[2]);
    // start from the corner behind or ahead of us on this edge, whichever is on the way
    this.path = { i, j, k: best, route, ri: 0, lane, fx: 0, fz: 0, side: 0, sideT: 0, stuck: 0, dest: to, dir: 1 };
    if (route.length > 1) { const a = cornerPos(i, j, best), b = cornerPos(route[1].i, route[1].j, route[1].k); if (!route[1].cross && (b[0] - a[0]) * (b[0] - this.pos.x) + (b[1] - a[1]) * (b[1] - this.pos.z) > 0 && (a[0] - this.pos.x) * (b[0] - a[0]) + (a[1] - this.pos.z) * (b[1] - a[1]) < 0) this.path.ri = 1; }
    this.state = 'walk';
  }
  flee(from, t = 8) { if (!this.alive || this.kind !== 'civ' || this.mission) return; this.state = 'flee'; this.t = t; this.fleeFrom.copy(from); }
  hurt(dmg, dir, src) {
    if (!this.alive) return;
    this.health -= dmg; fxHit(this.pos.x, this.pos.y + 1.2, this.pos.z);
    if (src === 'player') { this.aggro = true; if (this.kind === 'gang') { this.foe = 'player'; hooks.gangAlert(this.gang, this.pos, 60, true); } if (hooks.mission && hooks.mission.onPedHurt) hooks.mission.onPedHurt(this); }
    if (this.health <= 0) this.die(dir, src);
    else if (this.kind === 'civ') this.flee(player.pos, 10);
  }
  die(dir, src, fling) {
    if (!this.alive) return;
    this.alive = false; this.state = 'dead'; this.deadT = 0;
    if (fling) this.vel.copy(fling); else if (dir) this.vel.set(dir.x * 2, 1.5, dir.z * 2);
    this.h.gun.visible = false;
    if (src === 'player') {
      player.stats.kills++;
      if (this.kind === 'cop') { player.stats.cops++; hooks.crime('killCop'); }
      else if (this.kind === 'civ') hooks.crime('killCiv', this.pos);
    }
    if (this.kind === 'civ') { if (Math.random() < 0.7) hooks.spawnPickup('cash', this.pos.x + 0.4, this.pos.z, randi(5, 45)); }
    else if (this.kind === 'cop') hooks.spawnPickup('ammo', this.pos.x + 0.4, this.pos.z, 12);
    else if (this.kind === 'gang') { hooks.spawnPickup(Math.random() < 0.6 ? 'cash' : 'ammo', this.pos.x + 0.4, this.pos.z, Math.random() < 0.6 ? randi(20, 80) : 12); if (src === 'player') hooks.gangAlert(this.gang, this.pos, 70, true); }
    else if (this.kind === 'guard') hooks.spawnPickup(Math.random() < 0.5 ? 'smg' : 'cash', this.pos.x + 0.4, this.pos.z, 60);
    for (const p of peds) if (p.alive && p.kind === 'civ' && dist2(p.pos.x, p.pos.z, this.pos.x, this.pos.z) < 400) p.flee(this.pos, 10);
    if (hooks.mission && hooks.mission.onPedDie) hooks.mission.onPedDie(this, src);
  }
  dispose() { this.h.dispose(); const i = peds.indexOf(this); if (i >= 0) peds.splice(i, 1); }
  // steer: look ahead for walls, props, trees and lamp posts and turn before reaching them (walking, fleeing, chasing).
  // Leave it off for exact moves to a spot (a bench seat, a place beside a friend).
  moveToward(tx, tz, speed, dt, steer = false) {
    let dx = tx - this.pos.x, dz = tz - this.pos.z; const d = Math.hypot(dx, dz);
    if (d < 0.05) { this.speedNow = 0; return d; }
    if (steer && d > 1 && speed > 0.4) {
      const a = this.clearWay(dx / d, dz / d, Math.min(d - 0.5, 1.3 + speed * 0.42), dt);
      dx = Math.sin(a) * d; dz = Math.cos(a) * d;
    } else this.wayOff = 0;
    const s = Math.min(speed, d / dt);
    this.vel.x = dx / d * s; this.vel.z = dz / d * s;
    this.heading = lerpAngle(this.heading, Math.atan2(dx, dz), 1 - Math.exp(-10 * dt));
    this.speedNow = s;
    return d;
  }
  // the heading to take towards (ux, uz): straight on if the way is clear for `look` metres, else the smallest turn
  // that is (keeping to the side chosen last time, so nobody dithers). Re-checked a few times a second.
  clearWay(ux, uz, look, dt) {
    const a0 = Math.atan2(ux, uz);
    this.wayT = (this.wayT || 0) - dt;
    if (this.wayT <= 0) {
      this.wayT = 0.1 + Math.random() * 0.08;
      const side = this.waySide || (Math.random() < 0.5 ? 1 : -1), px = this.pos.x, pz = this.pos.z, py = 0.5;   // the height update() collides at
      let off = null;
      for (const o of WAY_OFFS) {
        for (const sg of o ? [side, -side] : [1]) {
          const a = a0 + o * sg, sx = Math.sin(a), sz = Math.cos(a);
          if (solidAt(px + sx * 0.6, pz + sz * 0.6, py) || solidAt(px + sx * look * 0.55, pz + sz * look * 0.55, py) || solidAt(px + sx * look, pz + sz * look, py)) continue;
          off = o * sg; break;
        }
        if (off !== null) break;
      }
      if (off === null) off = 0;   // boxed in: push on (the stuck logic picks another way)
      this.waySide = off ? Math.sign(off) : (Math.abs(this.wayOff || 0) < 0.05 ? 0 : this.waySide);
      this.wayTo = off;
    }
    // ease into the new heading rather than snapping
    this.wayOff = lerp(this.wayOff || 0, this.wayTo || 0, 1 - Math.exp(-9 * dt));
    return a0 + this.wayOff;
  }
  update(dt) {
    if (!this.alive) {
      this.deadT += dt;
      const tumbling = hooks.pedDeathPhysics(this, dt); if (!tumbling) hooks.pedDiePose(this.h, dt, this.fallSign || 1);
      this.vel.y -= 20 * dt; this.pos.addScaledVector(this.vel, dt);
      const g = groundAt(this.pos.x, this.pos.z); if (this.pos.y <= g) { this.pos.y = g; const bounce = this.tumble && this.vel.y < -4; this.vel.multiplyScalar(this.tumble ? 0.93 : 0.85); this.vel.y = bounce ? -this.vel.y * 0.3 : 0; if (bounce) SFX.thud(0.25); }
      collideCircle(this.pos, 0.3, this.pos.y + 0.5, false);
      this.h.g.rotation.y = this.tumble ? this.spinAxisY : this.heading;
      return;
    }
    this.vel.x = 0; this.vel.z = 0; this.speedNow = 0;
    let aiming = false;
    if (this.runTo) {
      if (this.stuckT > 0.5) { this.stuckT = 0; this.sideT = 0.9; this.side = Math.random() < 0.5 ? -1.3 : 1.3; }
      const dd = Math.hypot(this.runTo.x - this.pos.x, this.runTo.z - this.pos.z);
      let a = Math.atan2(this.runTo.x - this.pos.x, this.runTo.z - this.pos.z); if (this.sideT > 0) { this.sideT -= dt; a += this.side; }
      this.moveToward(this.pos.x + Math.sin(a) * Math.min(5, dd), this.pos.z + Math.cos(a) * Math.min(5, dd), this.runSpeed || 5.5, dt, dd > 3);
      if (dd < 2.6 && this.onArrive) { const f = this.onArrive; this.onArrive = null; f(this); }
    }
    else if (this.kind === 'civ') { if (!hooks.civExtra(this, dt)) this.civAI(dt); }
    else if (this.kind === 'gang') aiming = hooks.gangAI(this, dt);
    else if (this.kind === 'cop') { const g = hooks.wanted.stars === 0 && !this.aggro ? hooks.copVsGang(this, dt) : null; aiming = g === null ? this.copAI(dt) : g; }
    else if (this.kind === 'guard') aiming = this.guardAI(dt);
    else if (this.kind === 'target') this.targetAI(dt);
    const ox = this.pos.x, oz = this.pos.z;
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    collideCircle(this.pos, 0.35, 0.5);
    // separation from vehicles
    for (const v of vehicles) {
      if (dist2(v.pos.x, v.pos.z, this.pos.x, this.pos.z) > 30) continue;
      if (v.pos.y > this.pos.y + 1.4) continue;
      const loc = inCarBox(v, this.pos.x, this.pos.z, 0.3); if (!loc) continue;
      const [lx, lz] = loc, px = v.t.W / 2 + 0.3 - Math.abs(lx), pz = v.t.L / 2 + 0.3 - Math.abs(lz), vfx = Math.sin(v.heading), vfz = Math.cos(v.heading);
      if (px < pz) { const s = Math.sign(lx) * px; this.pos.x += -vfz * s; this.pos.z += vfx * s; } else { const s = Math.sign(lz) * pz; this.pos.x += vfx * s; this.pos.z += vfz * s; }
    }
    const moved = Math.hypot(this.pos.x - ox, this.pos.z - oz);
    if (this.speedNow > 0.5 && moved < this.speedNow * dt * 0.3) this.stuckT += dt; else this.stuckT = Math.max(0, this.stuckT - dt);
    this.pos.y = lerp(this.pos.y, groundAt(this.pos.x, this.pos.z), clamp(dt * 15, 0, 1));
    this.h.g.rotation.y = this.heading;
    this.h.animate(this.speedNow, dt, aiming, false);
    if (this.state === 'hail') { this.h.armR.rotation.x = -2.7 + Math.sin(game.elapsed * 9) * 0.25; this.h.armR.rotation.z = -0.2; }
    if (this.state === 'surrender') this.h.pose('surrender', game.elapsed, false);
    hooks.pedAfterAnimate(this); if (this.kind === 'gang') hooks.gangAfterAnimate(this);
  }
  civAI(dt) {
    if (this.state === 'surrender' || this.state === 'stand') { const f = focusPos(); this.heading = lerpAngle(this.heading, Math.atan2(f.x - this.pos.x, f.z - this.pos.z), 1 - Math.exp(-4 * dt)); return; }
    if (this.state === 'hail') { const f = focusPos(); this.heading = lerpAngle(this.heading, Math.atan2(f.x - this.pos.x, f.z - this.pos.z), 1 - Math.exp(-6 * dt)); return; }
    if (this.state === 'board') { if (this.boardTo) this.moveToward(this.boardTo.x, this.boardTo.z, 2.6, dt); return; }
    if (this.state === 'flee') {
      this.t -= dt;
      let dx = this.pos.x - this.fleeFrom.x, dz = this.pos.z - this.fleeFrom.z; const d = Math.hypot(dx, dz) || 1;
      if (this.stuckT > 0.4) { this.fleeAng = rand(-2, 2); this.stuckT = 0; }
      const a = Math.atan2(dx, dz) + (this.fleeAng || 0);
      this.moveToward(this.pos.x + Math.sin(a) * 5, this.pos.z + Math.cos(a) * 5, 5.6, dt, true);
      if (this.t <= 0) { this.fleeAng = 0; if (this.callAfter && game.state === 'play') { this.callAfter = false; this.state = 'calling'; this.t = 5; } else this.setWalk(); }
      return;
    }
    if (this.state !== 'walk' || !this.path || !this.path.route) this.setWalk();
    this.walkRoute(dt);
  }
  // follow the route: keep to the right of the line, steer round people (p.avoLat / p.avoSlow come from the crowd),
  // wait at the lights before crossing, and pick somewhere new to go on arrival
  walkRoute(dt) {
    const P = this.path;
    if (P.ri >= P.route.length) { if (hooks.pedArrived) hooks.pedArrived(this); if (this.state !== 'walk') return; this.setWalk(); return; }
    const st = P.route[P.ri], [cx, cz] = cornerPos(st.i, st.j, st.k);
    // the segment we're on, and the lane to the right of it
    let fx = cx - (P.px === undefined ? this.pos.x : P.px), fz = cz - (P.pz === undefined ? this.pos.z : P.pz); const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    const lane = P.px === undefined ? 0 : st.cross ? P.lane * 0.6 : P.lane, tx = cx - fz * lane, tz = cz + fx * lane;
    let dx = tx - this.pos.x, dz = tz - this.pos.z; const d = Math.hypot(dx, dz) || 0.001;
    if (d < 0.7) {   // reached the corner
      P.i = st.i; P.j = st.j; P.k = st.k; P.px = cx; P.pz = cz; P.ri++;
      const nx = P.route[P.ri];
      if (nx && nx.cross && this.kind === 'civ') {   // cross at the lights: wait for the traffic we're crossing to be held on red
        const sx = (st.k === 1 || st.k === 2) ? 1 : -1, sz = st.k >= 2 ? 1 : -1, ax = nx.i !== st.i ? 0 : 1;
        this.waitCross = { node: [st.i + (sx > 0 ? 1 : 0), st.j + (sz > 0 ? 1 : 0)], axis: ax, face: ax === 0 ? Math.atan2(sx, 0) : Math.atan2(0, sz), set: () => { } };
        this.state = 'waitCross'; this.waitT = 0;
      }
      return;
    }
    const spd = this.walkSpeed * (hooks.weather.rain > 0.3 ? 1.35 : 1) * (1 - clamp(this.avoSlow || 0, 0, 0.85));
    dx /= d; dz /= d;
    // sidestep when stuck (a crowd, a bin, someone standing still); after a long time, take another way
    if (this.stuckT > 0.8) { this.stuckT = 0; P.stuck++; P.side = Math.random() < 0.5 ? -1 : 1; P.sideT = 0.9; if (P.stuck > 4) { P.stuck = 0; P.lane = -P.lane * 0.8; this.setWalk(); return; } }
    if ((this.avoSlow || 0) > 0.6) P.blockT = (P.blockT || 0) + dt; else P.blockT = 0;
    if (P.blockT > 1.6 && P.sideT <= 0) { P.blockT = 0; P.side = (this.avoLat || 0) < 0 ? -1 : 1; P.sideT = 1.1; P.stuck++; }   // stuck behind someone: go round
    if (P.sideT > 0) P.sideT -= dt; else P.stuck = Math.max(0, P.stuck - dt * 0.2);
    let al = this.avoLat || 0; if (Math.abs(al) < (this.avoMax || 0) * 1.2) al = this.avoSide * this.avoMax * 1.9;   // obstacles on both sides cancel out: pass the nearest one
    const lat = clamp(al + (P.sideT > 0 ? P.side * 1.1 : 0), -1.6, 1.6);   // + = to the right
    let vx = dx * spd - dz * lat, vz = dz * spd + dx * lat; const vl = Math.hypot(vx, vz) || 1, cap = Math.max(spd, 0.6);
    if (vl > cap) { vx *= cap / vl; vz *= cap / vl; }
    // along a block: stay on the pavement — dodging people must not step off the kerb into the traffic
    if (!st.cross && P.px !== undefined) {
      const alongX = Math.abs(fx) > Math.abs(fz), c = alongX ? blockC(st.j) : blockC(st.i), q = alongX ? this.pos.z : this.pos.x, sg = Math.sign(q - c) || 1, o = Math.abs(q - c), lim = BLOCK / 2 - 0.45;
      const out = sg * (alongX ? vz : vx);
      if (out > 0 && o > lim - 0.6) { const allow = Math.max(0, (lim - o) * 2.5), cut = Math.min(out, allow) - out; if (alongX) vz += sg * cut; else vx += sg * cut; }
    }
    const v2 = Math.hypot(vx, vz) || 1, ext = clamp(d, 1.2, 3.5) / v2;   // aim a little way ahead so the look-ahead has room
    this.moveToward(this.pos.x + vx * ext, this.pos.z + vz * ext, Math.min(cap, v2), dt, true);
  }
  canSee(tx, ty, tz, dt, range) {
    this.losT -= dt;
    if (this.losT <= 0) { this.losT = 0.3 + Math.random() * 0.15; this.sees = dist2(tx, tz, this.pos.x, this.pos.z) < range * range && lineClear(this.pos.x, this.pos.y + 1.6, this.pos.z, tx, ty, tz); }
    return this.sees;
  }
  shootAt(dt, tp, inCar, rate = 1.0, acc = 0.55, dmg = 7) {
    this.heading = lerpAngle(this.heading, Math.atan2(tp.x - this.pos.x, tp.z - this.pos.z), 1 - Math.exp(-12 * dt));
    this.shootT -= dt;
    if (this.shootT > 0) return;
    this.shootT = rand(0.7, 1.25) / rate;
    const d = Math.hypot(tp.x - this.pos.x, tp.z - this.pos.z);
    const pv = player.car ? player.car.speed : Math.hypot(player.vel.x, player.vel.z);
    const chance = clamp(acc - d * 0.011 - pv * 0.025, 0.1, 0.65);
    _m.set(0, -0.8, 0.035); this.h.g.updateMatrixWorld(true); this.h.armR.localToWorld(_m);
    const hit = Math.random() < chance;
    _hp.set(tp.x + (hit ? 0 : rand(-1.5, 1.5)), tp.y + (inCar ? 1 : 1.2) + (hit ? 0 : rand(-0.4, 1.2)), tp.z + (hit ? 0 : rand(-1.5, 1.5)));
    addTracer(_m, _hp); glow.emit(_m.x, _m.y, _m.z, { life: 0.05, size: 0.6, end: 0.2, color: 0xffd080 });
    SFX.shot('pistol', camera.position.distanceTo(this.pos));
    gunshotEvent(this.pos, false);
    if (hit) { if (inCar && player.car) { player.car.damage(dmg * 0.6); fxSparks(_hp.x, _hp.y, _hp.z, 3); if (Math.random() < 0.25) damagePlayer(dmg * 0.4); } else damagePlayer(dmg); }
  }
  copAI(dt) {
    if (hooks.wanted.stars === 0 && !this.aggro) { if (this.state !== 'walk') this.setWalk(); this.civAIwalk(dt); return false; }
    if (player.dead) return false;
    const inCar = !!player.car, fp = focusPos(), fd = Math.hypot(fp.x - this.pos.x, fp.z - this.pos.z);
    const sees = this.canSee(fp.x, fp.y + 1.2, fp.z, dt, 70);
    const tp = sees ? fp : hooks.copTarget(this), d = Math.hypot(tp.x - this.pos.x, tp.z - this.pos.z);
    const lethal = hooks.wanted.stars >= 2 || this.aggro;
    if (lethal && sees && fd < 26) { this.shootAt(dt, fp, inCar, 1 + hooks.wanted.stars * 0.12, 0.5, 6); return true; }
    if (!lethal && d < 1.2) { this.heading = Math.atan2(tp.x - this.pos.x, tp.z - this.pos.z); return false; }
    if (this.stuckT > 0.6) { this.side = Math.random() < 0.5 ? -1.2 : 1.2; this.stuckT = 0; this.sideT = 1; }
    let a = Math.atan2(tp.x - this.pos.x, tp.z - this.pos.z);
    if (this.sideT > 0) { this.sideT -= dt; a += this.side; }
    this.moveToward(this.pos.x + Math.sin(a) * 5, this.pos.z + Math.cos(a) * 5, lethal ? 5.4 : 6.2, dt, true);
    return false;
  }
  civAIwalk(dt) { const s = this.state; this.state = 'walk'; this.civAI(dt); this.state = s === 'flee' ? 'walk' : this.state; }
  guardAI(dt) {
    if (player.dead) return false;
    const tp = focusPos(), d = Math.hypot(tp.x - this.pos.x, tp.z - this.pos.z);
    const sees = this.canSee(tp.x, tp.y + 1.2, tp.z, dt, 60);
    if (!this.aggro && sees && d < 22) { this.aggro = true; if (hooks.mission && hooks.mission.onAlarm) hooks.mission.onAlarm(); }
    if (!this.aggro) { this.heading += Math.sin(game.elapsed * 0.5 + this.home.x) * dt * 0.5; return false; }
    if (sees && d < 34) { this.shootAt(dt, tp, !!player.car, 1.3, 0.6, 8); return true; }
    if (d > 3) { let a = Math.atan2(tp.x - this.pos.x, tp.z - this.pos.z); if (this.stuckT > 0.6) { this.sideT = 1; this.side = Math.random() < 0.5 ? -1.3 : 1.3; this.stuckT = 0; } if (this.sideT > 0) { this.sideT -= dt; a += this.side; } this.moveToward(this.pos.x + Math.sin(a) * 5, this.pos.z + Math.cos(a) * 5, 5, dt, true); }
    return false;
  }
  targetAI(dt) {
    if (!this.aggro) { this.heading += dt * 0.2; return; }
    const tp = focusPos();
    let dx = this.pos.x - tp.x, dz = this.pos.z - tp.z;
    if (this.stuckT > 0.4) { this.fleeAng = rand(-2, 2); this.stuckT = 0; }
    const a = Math.atan2(dx, dz) + (this.fleeAng || 0);
    this.moveToward(this.pos.x + Math.sin(a) * 5, this.pos.z + Math.cos(a) * 5, 5.0, dt, true);
  }
}
function managePeds(dt) {
  const f = focusPos(), want = Math.round((HQ() ? 34 : 20) * (hooks.crowdDensity ? hooks.crowdDensity() : 1));
  let civs = 0; for (const p of peds) if (p.kind === 'civ' && p.alive) civs++;
  for (let n = 0; n < 2 && civs < want; n++) {
    const ci = clamp(cellOf(f.x) + randi(-2, 2), 0, N - 1), cj = clamp(cellOf(f.z) + randi(-2, 2), 0, N - 1), k = randi(0, 3);
    const [x0, z0] = cornerPos(ci, cj, k), [x1, z1] = cornerPos(ci, cj, (k + 1) % 4), t = Math.random();
    const x = lerp(x0, x1, t), z = lerp(z0, z1, t), d2 = dist2(x, z, f.x, f.z);
    if (d2 < 45 * 45 || d2 > 160 * 160) continue;
    const p = new Ped('civ', x, z); p.setWalk(); civs++; if (Math.random() < 0.45) hooks.giveUmbrella(p);
    if (hooks.crowdSpawned) hooks.crowdSpawned(p);
  }
  for (let i = peds.length - 1; i >= 0; i--) {
    const p = peds[i], d2 = dist2(p.pos.x, p.pos.z, f.x, f.z);
    if (p.mission) continue;
    if ((p.kind === 'cop' && p.alive && d2 > 90 * 90 && !p.sees) ||
      (!p.alive && p.deadT > 30) || (d2 > 175 * 175 && (p.kind === 'civ' || !p.alive || hooks.wanted.stars === 0)) || d2 > 300 * 300) p.dispose();
  }
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get Ped() { return Ped; }, get peds() { return peds; } });

export { Ped, managePeds, peds, solidAt };

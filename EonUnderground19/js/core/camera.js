// Third-person camera: shoulder view on foot, chase view in vehicles, and scripted shots.
import * as THREE from 'three';
import { clamp, damp, follow, lerp, sat, wrapAngle, rand } from './util.js';
const v = new THREE.Vector3(), t = new THREE.Vector3(), d = new THREE.Vector3(), w = new THREE.Vector3(), f = new THREE.Vector3(), e = new THREE.Euler(0, 0, 0, 'YXZ');
/**
 * Keeps the sight where the player wants it. It comes up on whoever is nearly in it, moves along with them, and lets go as soon as
 * the player looks somewhere else. settings.aimHelp: 'full' does all of that, 'some' only steadies the sight on a target, 'off' does nothing.
 */
class Sight {
  constructor(g) { this.g = g; this.who = null; this.on = false; this.drag = 1; this.still = 0; this.ease = 0; this.next = 0; this.far = 24; this.point = new THREE.Vector3(); this.hot = null; }
  /** The middle of somebody's chest, standing, crouching or on the floor. */
  chest(a, o) { if (a.rag) return o.copy(a.rag.p?.[1] || a.pos); return o.copy(a.pos).setY(a.pos.y + (a.crouched ? 0.85 : 1.22) * (a.person?.size || 1)); }
  danger(a) { return a.kind === 'gang' || a.kind === 'boss' || (a.kind === 'police' && this.g.police.stars > 0) || !!a.claiming || a.state === 'fight' || a.state === 'brawl'; }
  /** Which way to look for the middle of the picture to fall on a point, from a pivot with the camera off to one side. */
  way(q, t, cam) { const dx = q.x - t.x, dz = q.z - t.z, D = Math.hypot(dx, dz), o = Math.min(cam.off || 0, D * 0.8); return { D, yaw: Math.atan2(dx, dz) - cam.side * Math.asin(o / Math.max(D, 0.3)), pitch: Math.atan2(t.y - q.y, Math.sqrt(Math.max(0.05, D * D - o * o))) }; }
  /** The likeliest person near the sight. foe and other: how far off they may be, in radians. */
  pick(t, cam, foe, other, reach) {
    const L = []; for (const a of this.g.targets()) { if (a === this.g.player || a.dead || a.gone || a.inCar || a.lying) continue; const w = this.way(this.chest(a, v), t, cam); if (w.D > reach) continue; const e = Math.hypot(wrapAngle(w.yaw - cam.yaw), (w.pitch - cam.pitch) * 0.8), bad = this.danger(a); if (e < (bad ? foe : other) + 0.25 / w.D) L.push([e * (bad ? 1 : 2.4) + w.D * 0.0025, a]); }
    L.sort((a, b) => a[0] - b[0]); for (const [, a] of L.slice(0, 4)) if (this.sees(t, a)) return a; return null;
  }
  sees(t, a) { this.chest(a, v); return this.g.city.clearLine(t, v) || this.g.city.clearLine(t, v.setY(v.y + 0.42)); }
  update(dt, cam, t, on, moved) {
    const g = this.g, lvl = { off: 0, some: 1, full: 2 }[g.settings.aimHelp] ?? 2, pad = g.input.mode !== 'mouse', reach = Math.min(70, (g.player.w?.range || 40) * 0.8); this.still = moved > 0.0012 ? 0 : this.still + dt; this.drag = 1;
    if (!on || !lvl) { this.held = false; this.who = null; this.on = on; this.ease = this.next = 0; return; }
    const gone = (a) => a.dead || a.gone || a.inCar || !a.root.parent; if (this.who && gone(this.who)) { if (this.who.dead && lvl > 1) this.next = 0.28; this.who = null; }
    const held = g.input.aimHeld, raise = held && !this.held && !this.who; this.held = held; if (!this.on || raise) { this.on = true; if (lvl > 1) { this.who = this.pick(t, cam, pad ? 0.42 : 0.3, pad ? 0.12 : 0.06, reach); this.ease = this.who ? 0.4 : 0; this.last = null; } }
    let a = this.who; if (a) { if ((this.hid = this.sees(t, a) ? 0 : (this.hid || 0) + dt) > 0.7) a = null; }
    if (!a && this.next > 0 && (this.next -= dt) <= 0 && this.still > 0.12) { a = this.pick(t, cam, pad ? 0.6 : 0.45, 0, reach); if (a) { this.ease = 0.45; this.last = null; } }
    if (!a && moved > 0) { a = this.pick(t, cam, 0.014, 0.01, reach); this.ease = 0; this.last = null; } // the sight has just passed over somebody
    if (a !== this.who) { this.who = a; this.last = null; this.hid = 0; } if (!a) return;
    const w = this.way(this.chest(a, v), t, cam), hw = Math.atan(0.24 / w.D), hh = Math.atan(0.5 / w.D), hold = lvl > 1 ? 0.97 : 0.55; if (this.last) { cam.yaw = wrapAngle(cam.yaw + wrapAngle(w.yaw - this.last.yaw) * hold); cam.pitch = clamp(cam.pitch + (w.pitch - this.last.pitch) * hold, -0.95, 1.15); } this.last = w;
    const ex = wrapAngle(w.yaw - cam.yaw), ey = w.pitch - cam.pitch; if (this.ease > 0) { this.ease -= dt; const k = 1 - Math.exp(-15 * dt); cam.yaw = wrapAngle(cam.yaw + ex * k); cam.pitch += ey * k; if (moved > 0.02) this.ease = 0; return; }
    if (Math.abs(ex) > Math.max(hw * 3, 0.075) || Math.abs(ey) > Math.max(hh * 2.2, 0.075)) { this.who = null; return; } // the player has looked away
    if (Math.abs(ex) < hw * 1.3 && Math.abs(ey) < hh * 1.3) this.drag = lvl > 1 ? 0.62 : 0.75; if (this.still > 0.1 && lvl > 1) { const k = 1 - Math.exp(-4.5 * dt), over = (e, m) => Math.sign(e) * Math.max(0, Math.abs(e) - m); cam.yaw = wrapAngle(cam.yaw + over(ex, hw * 0.3) * k); cam.pitch += over(ey, hh * 0.85) * k; }
  }
  /** What the middle of the picture is resting on: the gun is turned towards it, and the sight goes red over an enemy. */
  range(dt, c, cut) {
    const g = this.g, p = g.player; if (!p.armed) { this.hot = null; return; } c.getWorldDirection(f); v.copy(c.position).addScaledVector(f, cut); let d = Math.min(80, g.city.raycast(v, f, 80)), hot = null; for (const a of g.targets()) { if (a === p || a.dead || a.inCar) continue; this.chest(a, w).sub(v); const l = w.dot(f); if (l < 0.3 || l > d) continue; const o = Math.sqrt(Math.max(0, w.lengthSq() - l * l)), up = Math.abs(w.y - f.y * l); if (up < 0.62 && o * o - up * up < 0.09) { d = l; hot = a; } }
    this.hot = hot; this.far = damp(this.far, Math.max(1.2, d), 16, dt); this.point.copy(v).addScaledVector(f, this.far);
  }
}
export class Camera {
  constructor(g, cam) { this.g = g; this.cam = cam; this.yaw = Math.PI; this.pitch = 0.12; this.dist = 4.2; this.shake = 0; this.free = 0; this.fov = 62; this.side = -1; this.pos = new THREE.Vector3(); this.look = new THREE.Vector3(); this.mode = 0; this.lag = new THREE.Vector3(); this.cut = 4.2; this.rec = 0; this.kickP = this.kickY = this.upP = this.upY = 0; this.sight = new Sight(g); }
  snap(yaw) { this.yaw = yaw; this.pitch = 0.12; this.first = true; }
  toVehicle() { this.free = 0; } toFoot() { this.pitch = clamp(this.pitch, -0.2, 0.4); }
  kick(n) { this.shake = Math.min(1.3, this.shake + n); }
  /** The sight jumps with each shot and comes back to where it was pointed. */
  recoil(k) { const e = this.g.input.aimHeld ? (this.g.player.crouched ? 0.6 : 0.8) : 1.15; this.kickP += k * 0.0125 * e; this.kickY += rand(-1, 1) * k * 0.0042 * e; this.shake = Math.min(1, this.shake + k * 0.045); }
  update(dt, inp) {
    const g = this.g, p = g.player, c = this.cam; if (g.shot) return this.scripted(dt); if (p.ride) return (p.ride.host || g.rail).camera(this, dt, inp); const sens = g.settings.sens, inv = g.settings.invert ? -1 : 1, aimS = g.input.aimHeld && p.armed ? 0.55 * this.sight.drag : 1; const mx = inp.lx * sens * aimS, my = inp.ly * sens * aimS * inv; if (Math.abs(mx) + Math.abs(my) > 0.0004) this.free = 1.6; this.free -= dt; this.yaw = wrapAngle(this.yaw - mx); this.pitch = clamp(this.pitch + my, -0.95, 1.15); const car = p.vehicle, L = this.lag, o = (this.was ??= new THREE.Vector3());
    // look over his shoulder at a phone, or come round to the front while he has a drink. Moving or looking about ends it.
    { const still = !car && !p.rag && !p.aimPose && p.speed < 0.6 && !p.dead, moved = Math.abs(mx) + Math.abs(my); this.nudge = Math.max(0, (this.nudge || 0) + moved - dt * 0.05); if (!still || this.nudge > 0.1 || g.police.stars) this.showT = 0; this.showT = Math.max(0, (this.showT || 0) - dt); if (!this.showT) this.nudge = Math.min(this.nudge, 0.05); this.peek = damp(this.peek || 0, still && g.buying?.phoneOut && !p.seat ? 1 : 0, 5, dt); this.turn = damp(this.turn || 0, this.showT > 0 ? 2.45 * (this.showS || 1) : 0, this.showT > 0 ? 3.6 : 4.6, dt); if (car) this.turn = this.peek = 0; if (Math.abs(this.turn) < 0.002) this.turn = 0; }
    const round = Math.min(1, Math.abs(this.turn) / 1.6), pk = this.peek * this.peek * (3 - 2 * this.peek), swing = this.turn + pk * 0.5 * (p.person.hold?.ph?.side === 'L' ? -1 : 1), aimed = !car && p.armed && !p.rag && !p.dead && (p.aimPose || (g.input.aimHeld && !p.swimming)); this.kickP *= Math.exp(-7.5 * dt); this.kickY *= Math.exp(-7.5 * dt); this.upP = damp(this.upP, this.kickP, 45, dt); this.upY = damp(this.upY, this.kickY, 45, dt); let Y = this.yaw + swing + this.upY, T0 = lerp(this.pitch, 0.98, pk) - round * 0.04 - this.upP;
    if (car) {
      const s = car.spec, base = car.vis.group.position, back = inp.back ? Math.PI : 0; f.set(0, 0, 1).applyQuaternion(car.vis.group.quaternion); const h = Math.atan2(f.x, f.z), vh = car.speed > 4 && car.vlong > 0 ? Math.atan2(car.vel.x, car.vel.z) : h;
      if (this.free <= 0 || back) { const goal = (car.vlong < -2 && !back ? h : h + wrapAngle(vh - h) * 0.45) + back, now = this.yaw + wrapAngle(goal - this.yaw), old = this.goal === undefined || Math.abs(wrapAngle(goal - this.goal)) > 0.6 ? now : now - wrapAngle(goal - this.goal); this.yaw = wrapAngle(follow(this.yaw, old, now, back ? 30 : 3.6 + car.speed * 0.04, dt)); this.goal = goal; this.pitch = damp(this.pitch, 0.13 - Math.asin(clamp(f.y, -0.5, 0.5)) * 0.5, 2.6, dt); } else this.goal = undefined;
      const want = [s.L * 0.72 + 3.1, s.L * 0.5 + 1.9, s.L * 1.1 + 5.2][this.mode]; this.dist = damp(this.dist, want + car.speed * 0.028, 5, dt); t.set(base.x, base.y + s.H * 0.72 + 0.55, base.z); this.fov = damp(this.fov, 63 + Math.min(25, car.speed * 0.42), 3, dt); if (car.speed > 32) this.shake = Math.max(this.shake, (car.speed - 32) * 0.0035);
      if (this.first || !this.inCar) { if (this.first) L.copy(t); this.blend = this.first ? 0 : 1; o.copy(t); } this.blend = Math.max(0, (this.blend || 0) - dt * 2.2); const k = this.blend * this.blend; L.y = follow(L.y, o.y, t.y, 12, dt); L.x = lerp(t.x, follow(L.x, o.x, t.x, 9, dt), k > 0.001 ? 1 : 0); L.z = lerp(t.z, follow(L.z, o.z, t.z, 9, dt), k > 0.001 ? 1 : 0); if (k > 0.001) { L.x = lerp(t.x, L.x, Math.min(1, k * 3)); L.z = lerp(t.z, L.z, Math.min(1, k * 3)); } o.copy(t); t.copy(L);
    } else {
      this.goal = undefined; const q = p.rag ? p.rag.s[0] : p.pos, aim = aimed, zoom = this.zoom = damp(this.zoom || 0, aim ? 1 : 0, aim ? 11 : 7, dt), scope = p.w.zoom || 1; this.dist = damp(this.dist, aim ? 1.42 : p.crouched ? 3 : 3.7 + sat((p.speed - 3.6) / 2.7) * 0.5, aim ? 12 : 6, dt); this.dist = lerp(this.dist, Math.min(this.dist, 2.15), round * 0.35); const ins = g.rooms?.here ? 1 : 0, home = ins && g.rooms.here.kind === 'house'; if (ins && !aim) this.dist = Math.min(this.dist, damp(this.dist, home ? 1.95 : 2.35, 7, dt)); if (p.floating) this.dist = damp(this.dist, 11, 2.4, dt); const h = p.floating ? 3.4 : p.rag ? 0.7 : p.swimming ? 1.35 : p.seat?.at ? 1.2 : p.crouched ? 1.12 : 1.55; this.hy = damp(this.hy ?? h, h + (aim ? 0.1 : 0), aim ? 11 : 7, dt); this.fov = damp(this.fov, aim ? 46 / scope : this.peek > 0.3 ? 44 : round > 0.3 ? 50 : ins ? 69 : p.speed > 5 ? 66 : 61, aim ? 12 : zoom > 0.05 ? 7 : 3.5, dt);
      t.set(q.x, q.y + this.hy - round * 0.13, q.z); if (this.first || o.distanceToSquared(t) > 16) { if (this.first) L.copy(t); o.copy(t); } const k = aim ? 26 : 17; L.x = follow(L.x, o.x, t.x, k, dt); L.z = follow(L.z, o.z, t.z, k, dt); L.y = follow(L.y, o.y, t.y, 9, dt); o.copy(t); t.copy(L);
      // over the shoulder, but never with the camera's pivot inside a wall
      this.sight.update(dt, this, t, aim, Math.abs(inp.lx) + Math.abs(inp.ly)); Y = this.yaw + swing + this.upY; T0 = lerp(this.pitch, 0.98, pk) - round * 0.04 - this.upP;
      let off = p.rag ? 0 : aim ? (home ? 0.36 : 0.6) : (home ? 0.1 : 0.34) * (1 - round); w.set(Math.cos(Y) * this.side, 0, -Math.sin(Y) * this.side); const gap = g.city.raycast(t, w, off + 0.3); if (gap < off + 0.3) off = Math.max(0, gap - 0.3); this.off = damp(this.off ?? off, off, off < (this.off ?? off) ? 18 : aim ? 12 : 6, dt); t.addScaledVector(w, this.off * (1 - pk));
      if (pk > 0.01) { const H = p.person.hold, ph = H?.ph; if (ph && !ph.in && H.s[ph.side].item === ph.item) { ph.item.group.getWorldPosition(f); (this.seen ??= f.clone()).lerp(f, 1 - Math.exp(-9 * dt)); } else (this.seen ??= new THREE.Vector3()).set(p.pos.x + Math.sin(p.heading) * 0.3, p.pos.y + 1.3, p.pos.z + Math.cos(p.heading) * 0.3); t.lerp(this.seen, pk); } else this.seen = null;
    }
    this.inCar = !!car;
    // walls: ease in before the view reaches them, ease out slowly, and never let the camera go through one
    const cp = Math.cos(T0), aimAt = (yaw, out) => out.set(-Math.sin(yaw) * cp, Math.sin(T0), -Math.cos(yaw) * cp); aimAt(Y, d); const D = lerp(this.dist, 0.74, pk), R = D + 0.4, hit = g.city.raycast(t, d, R), wall = hit < R ? Math.max(0.45, hit - 0.3) : D; let soft = wall;
    if (!this.first) for (const [a, m] of [[0.2, 0.75], [-0.2, 0.75], [0.45, 0.4], [-0.45, 0.4]]) { const r = g.city.raycast(t, aimAt(Y + a, w), R); if (r < R) soft = Math.min(soft, lerp(D, Math.max(0.6, r - 0.3), m)); }
    if (this.first) this.cut = wall; else { this.hold = soft < this.cut - 0.02 ? 0.35 : Math.max(0, (this.hold || 0) - dt); this.cut = soft < this.cut ? damp(this.cut, soft, 11, dt) : this.hold > 0 && soft < D - 0.05 ? this.cut : damp(this.cut, soft, 3.2, dt); this.cut = Math.min(this.cut, wall); }
    this.pos.copy(t).addScaledVector(d, this.cut); g.rooms.eye = this.pos.y; const gy = Math.max(g.city.ground(this.pos.x, this.pos.z), -0.4) + 0.28, up = Math.max(0, gy - this.pos.y); this.rise = up > (this.rise || 0) ? up : damp(this.rise || 0, up, 8, dt); this.pos.y += this.rise;
    c.position.copy(this.pos); e.set(-T0, Y + Math.PI, 0); if (car) { v.copy(t).y += 0.1; c.lookAt(v.addScaledVector(d, -4)); if (car.spec.bike) c.rotateZ(car.lean * 0.16); } else c.quaternion.setFromEuler(e); this.wobble(dt); c.fov = this.fov * (g.settings.fov || 1); c.near = this.clearance(dt, c, !!car); c.updateProjectionMatrix(); c.updateMatrixWorld(); this.first = false; if (!car) p.root.visible = this.cut > 0.6; this.sight.range(dt, c, this.cut);
  }
  /** How close to the lens drawing may start. The further that is, the finer the depth steps in the distance, so it opens up in the street and closes in beside a wall. */
  clearance(dt, c, car) {
    const g = this.g, ty = Math.tan((c.fov * Math.PI) / 360), tx = ty * c.aspect, k = Math.sqrt(1 + tx * tx + ty * ty), back = this.cut - (car ? g.player.vehicle.spec.L * 0.6 : 0.35), top = Math.min(car && g.player.vehicle.flies && !c.reversedDepth && g.player.vehicle.height > 12 ? 3 : car ? 0.55 : g.rooms?.here ? 0.16 : 0.36, Math.max(0.1, back * 0.5)); let n = Math.min(top, Math.max(0.06, (c.position.y - g.city.ground(c.position.x, c.position.z)) * 0.7));
    for (const x of [-1, 1]) for (const y of [-1, 1]) { w.set(x * tx, y * ty, -1).multiplyScalar(1 / k).applyQuaternion(c.quaternion); n = Math.min(n, (g.city.raycast(c.position, w, top * k * 1.6) * 0.62) / k); }
    n = Math.max(0.06, n); return (this.lens = this.first || !(this.lens < n) ? n : damp(this.lens, n, 2.5, dt));
  }
  wobble(dt) { if (this.tipsy > 0.05) { const t = performance.now() * 0.001, k = Math.min(1, this.tipsy) * 0.022; this.cam.rotateZ(Math.sin(t * 0.9) * k); this.cam.rotateY(Math.sin(t * 0.63 + 1) * k); } this.shake = Math.max(0, this.shake - dt * 1.9); const s = this.shake * this.shake, T = performance.now() * 0.001; if (s > 0.0001) { this.cam.rotateX(Math.sin(T * 47) * s * 0.03); this.cam.rotateY(Math.sin(T * 39 + 1) * s * 0.03); this.cam.rotateZ(Math.sin(T * 31 + 2) * s * 0.03); } }
  /** g.shot = { from, to, look, look2, fov, time } with optional functions for moving targets. */
  scripted(dt) { const s = this.g.shot, c = this.cam; s.t = (s.t || 0) + dt; const k = sat(s.t / (s.time || 4)), q = s.linear ? k : k * k * (3 - 2 * k), get = (a) => (typeof a === 'function' ? a() : a); const a = get(s.from), b = get(s.to) || a, l = get(s.look), l2 = get(s.look2) || l; c.position.set(lerp(a.x, b.x, q), lerp(a.y, b.y, q), lerp(a.z, b.z, q)); this.g.rooms.eye = c.position.y; const gy = this.g.city.ground(c.position.x, c.position.z) + 0.25; if (c.position.y < gy) c.position.y = gy; v.set(lerp(l.x, l2.x, q), lerp(l.y, l2.y, q), lerp(l.z, l2.z, q)); c.lookAt(v); c.fov = s.fov || 45; c.near = this.lens = s.near || 0.2; this.wobble(dt); c.updateProjectionMatrix(); c.updateMatrixWorld(); this.g.player.root.visible = true; }
}

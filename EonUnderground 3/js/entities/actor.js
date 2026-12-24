// Anyone on foot who is not the player: civilians, gang members and police officers.
import * as THREE from 'three';
import { Person, LOOKS, randomLook } from './person.js';
import { Ragdoll } from './ragdoll.js';
import { WEAPONS, gunMesh, fire } from './weapons.js';
import { blocks, blockRing, P, PAVE, districtAt } from '../world/layout.js';
import { clamp, dampAngle, damp, rand, pick, sat, wrapAngle, lerp } from '../core/util.js';

const v = new THREE.Vector3(), v2 = new THREE.Vector3();
export class Actor {
  constructor(g, look, x, z, heading = 0, o = {}) {
    this.g = g; this.person = new Person(look, true); this.root = this.person.root; g.scene.add(this.root); this.pos = this.root.position; this.pos.set(x, g.city.ground(x, z), z); this.heading = heading; this.root.rotation.y = heading; this.vel = new THREE.Vector3(); this.speed = 0; this.hp = o.hp ?? 60; this.maxHp = this.hp; this.kind = o.kind || 'civ'; this.weapon = null; this.dead = false; this.down = 0; this.state = 'idle'; this.st = {}; this.t = rand(0, 5); this.voice = look.g === 'f' ? 1 : 0; this.lod = 0;
  }
  get x() { return this.pos.x; } get z() { return this.pos.z; }
  arm(id) { this.weapon = id; this.w = WEAPONS[id]; this.gun = gunMesh(id); this.person.setGun(this.gun); this.mag = this.w.mag; }
  /** Steer towards a point at a speed; returns the remaining distance. */
  go(tx, tz, sp, dt, avoid = true) {
    const dx = tx - this.pos.x, dz = tz - this.pos.z, d = Math.hypot(dx, dz); if (d < 0.05) { this.speed = damp(this.speed, 0, 8, dt); return d; } let a = Math.atan2(dx, dz);
    if (avoid && this.blocked > 0) { a += this.side * 1.25; this.blocked -= dt; } this.heading = dampAngle(this.heading, a, sp > 3 ? 9 : 6, dt); this.speed = damp(this.speed, sp * (Math.abs(wrapAngle(a - this.heading)) > 1.2 ? 0.35 : 1), 6, dt); const ox = this.pos.x, oz = this.pos.z; this.pos.x += Math.sin(this.heading) * this.speed * dt; this.pos.z += Math.cos(this.heading) * this.speed * dt;
    if (avoid) { this.collide(); const moved = Math.hypot(this.pos.x - ox, this.pos.z - oz); if (moved < this.speed * dt * 0.45 && this.speed > 0.8) { this.stuck = (this.stuck || 0) + dt; if (this.stuck > 0.25) { this.blocked = rand(0.5, 1.2); this.side = this.stuck > 1.4 ? -(this.side || 1) : this.side || pick([-1, 1]); if (this.stuck > 1.4) this.stuck = 0; } } else this.stuck = 0; } return d;
  }
  /** Slow to a standstill over the next step or so instead of stopping dead. */
  halt(k, dt) { const a = this.speed; if (a <= 0) return; this.speed = Math.max(0, damp(a, 0, k, dt) - 0.5 * dt); const m = (a + this.speed) * 0.5 * dt; this.pos.x += Math.sin(this.heading) * m; this.pos.z += Math.cos(this.heading) * m; if (a > 0.5) this.collide(); }
  /** Someone has walked into them. */
  shove(x, z, sp) { this.pos.x += x; this.pos.z += z; if (sp > 3 && this.kind === 'civ' && !(this.bumped > 0)) { this.bumped = 3; this.person.hit(Math.random() < 0.5 ? 1 : -1); this.say?.('bump'); } }
  collide() { this.g.city.resolveCircle(this.pos, 0.32, this.pos.y); for (const c of this.g.vehicles) { if (Math.abs(c.pos.x - this.pos.x) > 7 || Math.abs(c.pos.z - this.pos.z) > 7 || c === this.vehicle) continue; const h = c.contains(this.pos.x, this.pos.z, 0.32); if (h && this.pos.y < c.pos.y + c.spec.H) { const px = c.spec.W / 2 + 0.32 - Math.abs(h.lx), pz = c.spec.L / 2 + 0.32 - Math.abs(h.lz), fx = c.fwd.x, fz = c.fwd.z; if (px < pz) { const s = Math.sign(h.lx) || 1; this.pos.x += fz * s * px; this.pos.z -= fx * s * px; } else { const s = Math.sign(h.lz) || 1; this.pos.x += fx * s * pz; this.pos.z += fz * s * pz; } } } }
  face(x, z, dt, rate = 8) { this.heading = dampAngle(this.heading, Math.atan2(x - this.pos.x, z - this.pos.z), rate, dt); }
  hurt(n, by, dir, zone) {
    if (this.dead || this.god) return; this.hp -= n; this.person.hit(Math.random() < 0.5 ? 1 : -1); this.lastBy = by; if (this.hp <= 0) return this.die(by, dir, n); if (by) this.onHurt(by, n); if (n > 45 || zone === 'legs' && Math.random() < 0.3) this.knock(dir ? v.copy(dir).multiplyScalar(2.4) : null);
  }
  onHurt() {}
  knock(imp, vel = null) { if (this.rag) return; this.rag = new Ragdoll(this.g, this.person, vel || v2.set(Math.sin(this.heading) * this.speed, 0, Math.cos(this.heading) * this.speed), imp && imp.clone(), null); this.down = rand(1.8, 3.2); }
  die(by, dir, n = 30) { if (this.dead) return; this.dead = true; this.hp = 0; if (!this.rag) this.knock(dir ? v.copy(dir).multiplyScalar(clamp(n * 0.09, 2, 7)).setY(1) : null); if (this.gun) this.g.dropWeapon(this); this.g.onActorDead(this, by); this.deadT = 0; }
  /** Struck by a vehicle. */
  runOver(c) { const sp = c.speed; if (this.rag && this.hitBy === c && this.g.time - this.hitT < 1) return; this.hitBy = c; this.hitT = this.g.time; const n = (sp - 2) * 9; v2.copy(c.vel).multiplyScalar(0.85); v2.y = Math.min(6, sp * 0.24); if (this.rag) return; this.knock(null, v2.clone()); this.g.audio?.impact(this.pos, sat(sp / 14), 'body'); this.hp -= n; const by = c.driver?.isPlayer ? this.g.player : null; if (this.hp <= 0) { this.dead = false; this.die(by); } else if (by) this.onHurt(by, n); }
  update(dt) {
    this.t += dt; const g = this.g, cd = g.camera.position.distanceTo(this.pos); this.camD = cd; this.root.visible = cd < 260 && !this.inCar; if (this.inCar) return; this.person.setDist(cd, g.quality.low);
    if (this.rag) { this.rag.step(dt); this.pos.copy(this.rag.s[0]); this.down -= dt; if (this.dead) { this.deadT += dt; return; } if (this.down <= 0 && this.rag.still > 0.2 || this.down < -3) this.getUp(); return; }
    if (this.rising > 0) { this.rising -= dt; this.speed = 0; this.root.rotation.y = this.heading; this.person.animate(dt, { move: 'idle', speed: 0 }); return; }
    if (this.strikeT > 0 && (this.strikeT -= dt) <= 0) this.onStrike(); // a punch lands
    this.think(dt); const gy = g.city.ground(this.pos.x, this.pos.z); if (gy < -1.2) { this.pos.y = -0.95; this.st.move = 'swim'; this.speed = Math.min(this.speed, 1); if ((this.wetT = (this.wetT || 0) + dt) > 12 && cd > 30) this.gone = true; } else if (this.pos.y > gy + 0.35) { this.fallV = (this.fallV || 0) + 14 * dt; this.pos.y = Math.max(gy, this.pos.y - this.fallV * dt); if (this.pos.y === gy) { this.person.land(this.fallV); this.fallV = 0; } } else { this.pos.y = gy - this.pos.y > 0.3 ? Math.min(gy, this.pos.y + 5 * dt) : gy; this.fallV = 0; } this.root.rotation.y = this.heading;
    this.owed = (this.owed || 0) + dt; if (cd < 60 || (this.lod++ & (cd < 110 ? 1 : 3)) === 0) { this.st.speed = this.speed; this.person.animate(this.owed, this.st); this.owed = 0; }
  }
  getUp() { const r = this.person.rise(this.rag, this.pos, (x, z) => this.g.city.ground(x, z)); this.rag = null; this.heading = r.heading; this.rising = r.time; this.speed = 0; this.onUp?.(); }
  think() {}
  remove() { this.gone = true; this.person.dispose(); }
}

// ---- pavement routes shared by all walkers --------------------------------------------------------
export const rings = [];
export function buildRings() { for (const b of blocks) { const pts = blockRing(b, 2.15, 7).map(([u, w]) => P(u, w)).filter((p, i, a) => !i || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 0.4), cum = [0]; for (let i = 1; i <= pts.length; i++) { const a = pts[i - 1], c = pts[i % pts.length]; cum.push(cum[i - 1] + Math.hypot(a[0] - c[0], a[1] - c[1])); } rings.push({ id: b.id, b, pts, cum, len: cum[pts.length] }); } }
export function ringPoint(r, s, out) { s = ((s % r.len) + r.len) % r.len; let lo = 0, hi = r.pts.length; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (r.cum[m] <= s) lo = m; else hi = m; } const a = r.pts[lo], b = r.pts[(lo + 1) % r.pts.length], t = (s - r.cum[lo]) / (r.cum[lo + 1] - r.cum[lo] || 1); out.x = a[0] + (b[0] - a[0]) * t; out.z = a[1] + (b[1] - a[1]) * t; out.dx = b[0] - a[0]; out.dz = b[1] - a[1]; return out; }
export function nearestRing(x, z, not = -1, max = 30) { let best = null, bd = max; for (const r of rings) { if (r.id === not) continue; for (let i = 0; i < r.pts.length; i++) { const d = Math.hypot(r.pts[i][0] - x, r.pts[i][1] - z); if (d < bd) { bd = d; best = { r, s: r.cum[i], d, x: r.pts[i][0], z: r.pts[i][1] }; } } } return best; }

const LINES = { scared: ['Oh God!', 'He’s got a gun!', 'Run!', 'Somebody call the police!', 'Not today, mate!'], angry: ['Oi! Watch it!', 'You blind or what?', 'Mind the paint!', 'What’s your problem?'], bump: ['Excuse you.', 'Manners cost nothing.', 'Oi, careful.', 'Do you mind?'], hello: ['Alright?', 'Morning.', 'Cold one, eh?', 'Tide’s turning.', 'Nice jacket.'] };
export class Civilian extends Actor {
  constructor(g, ring, s, dir) { const p = ringPoint(ring, s, {}); super(g, randomLook(districtAt(p.x, p.z)), p.x, p.z, Math.atan2(p.dx * dir, p.dz * dir), { hp: rand(45, 70) }); this.ring = ring; this.s = s; this.dir = dir; this.lat = rand(-0.75, 0.75); this.pace = Math.max(this.person.look.walk === 'walkOld' ? 0.55 : 1.02, this.person.pace * rand(0.96, 1.16)); this.state = 'walk'; this.brave = Math.random(); this.pt = {}; this.next = rand(5, 40); this.cash = Math.random() < 0.6 ? Math.round(rand(5, 70)) : 0; this.speed = this.pace; }
  think(dt) {
    const g = this.g, st = this.st; st.look = null; this.next -= dt; const pl = g.player; const pd = Math.hypot(pl.pos.x - this.pos.x, pl.pos.z - this.pos.z); if (pd < 5 && !this.fear && this.state !== 'flee') st.look = clamp(wrapAngle(Math.atan2(pl.pos.x - this.pos.x, pl.pos.z - this.pos.z) - this.heading), -1.1, 1.1);
    if (this.state === 'walk') { st.move = 'walk'; this.s += this.dir * this.speed * dt; ringPoint(this.ring, this.s + this.dir * 1.2, this.pt); const l = Math.hypot(this.pt.dx, this.pt.dz) || 1, nx = this.pt.dz / l, nz = -this.pt.dx / l; this.manners(dt, nx, nz); const d = this.go(this.pt.x + nx * this.latNow, this.pt.z + nz * this.latNow, this.pace * (g.sky.rain > 0.5 ? 1.35 : 1) * this.held, dt, false); if (d > 6) this.reattach(); if (this.next <= 0) this.decide(); if (pd < 0.75 && pl.speed > 0.5 && !this.bumped) { this.bumped = 3; this.say('bump'); this.person.hit(); } this.bumped = Math.max(0, (this.bumped || 0) - dt); }
    else if (this.state === 'stand') { st.move = this.pose; this.halt(8, dt); if (this.pose === 'talk' && this.mate) this.face(this.mate.pos.x, this.mate.pos.z, dt); if (this.next <= 0) { this.state = 'walk'; this.next = rand(12, 50); this.mate = null; } }
    else if (this.state === 'wait') { st.move = 'idle'; this.halt(8, dt); this.face(this.cross.x, this.cross.z, dt); this.waitT -= dt; if (this.waitT <= 0) { this.waitT = 0.5; if (g.traffic.roadClear(this.pos, this.cross)) this.state = 'cross'; else if ((this.waits = (this.waits || 0) + 1) > 26) { this.state = 'walk'; this.waits = 0; this.next = rand(15, 40); } } }
    else if (this.state === 'cross') { st.move = 'walk'; if (this.go(this.cross.x, this.cross.z, this.pace * 1.35, dt, false) < 1.2) { this.ring = this.cross.r; this.s = this.cross.s; this.dir = pick([-1, 1]); this.state = 'walk'; this.waits = 0; this.next = rand(15, 60); } }
    else if (this.state === 'flee') { st.move = 'walk'; this.fear -= dt; const f = this.from; const dx = this.pos.x - f.x, dz = this.pos.z - f.z, d = Math.hypot(dx, dz) || 1; this.go(this.pos.x + (dx / d) * 8 + this.jx, this.pos.z + (dz / d) * 8 + this.jz, 4.6 + this.brave, dt); if (this.fear <= 0) this.reattach(); }
    else if (this.state === 'cower') { st.move = 'cower'; this.speed = 0; this.fear -= dt; if (this.fear <= 0) this.reattach(); }
    else if (this.state === 'fight') { const e = pl; this.fear -= dt; const d = Math.hypot(e.pos.x - this.pos.x, e.pos.z - this.pos.z); st.guard = true; st.move = 'walk'; if (this.fear <= 0 || e.vehicle || d > 22 || e.dead) { st.guard = false; this.reattach(); } else if (d > 1.25) this.go(e.pos.x, e.pos.z, 3.6, dt); else { this.halt(10, dt); this.face(e.pos.x, e.pos.z, dt, 12); this.punchT = (this.punchT || 0.4) - dt; if (this.punchT <= 0) { this.punchT = rand(0.7, 1.3); this.person.startPunch(); this.strikeT = 0.2; this.onStrike = () => { if (!this.dead && !this.rag && Math.hypot(e.pos.x - this.pos.x, e.pos.z - this.pos.z) < 1.5) { e.hurt(5, this, v.set(Math.sin(this.heading), 0, Math.cos(this.heading)).clone()); g.audio?.impact(this.pos, 0.5, 'punch'); } }; } } }
  }
  /** Step round people coming the other way and do not walk through whoever is in front. */
  manners(dt, nx, nz) {
    this.latNow = damp(this.latNow ?? this.lat, this.latTo ?? this.lat, 2.6, dt); this.held = damp(this.held ?? 1, this.heldTo ?? 1, 5, dt); this.lookT = (this.lookT ?? rand(0, 0.25)) - dt; if (this.lookT > 0) return; this.lookT = 0.2;
    const h = this.heading, sn = Math.sin(h), cs = Math.cos(h); let to = this.lat, hold = 1, near = 3; const see = (p, sp, hd) => { const dx = p.x - this.pos.x, dz = p.z - this.pos.z, f = dx * sn + dz * cs, l = dx * cs - dz * sn; if (f < 0.1 || f > near || Math.abs(l) > 0.85) return; near = f; const side = Math.abs(l) < 0.08 ? 1 : Math.sign(l); to = clamp((this.latNow ?? 0) - side * (cs * nx - sn * nz) * (0.95 - Math.abs(l)), -1.25, 1.25); if (f < 1.3 && Math.abs(l) < 0.5) hold = Math.cos(hd - h) > 0.3 ? clamp((sp / Math.max(0.3, this.pace)) * 0.9, 0.3, 1) : 0.6; };
    for (const c of this.g.crowd.list) if (c !== this && !c.dead && !c.rag) see(c.pos, c.speed, c.heading); const p = this.g.player; if (!p.vehicle && !p.dead) see(p.pos, p.speed, p.heading); this.latTo = to; this.heldTo = hold;
  }
  decide() { const r = Math.random(); this.next = rand(10, 40); if (r < 0.34) { this.state = 'stand'; this.pose = pick(['phone', 'text', 'idle', 'text']); this.next = rand(5, 16); } else if (r < 0.74) { const n = nearestRing(this.pos.x, this.pos.z, this.ring.id, 21); if (n && this.g.city.clearLine(v.copy(this.pos).setY(this.pos.y + 1), v2.set(n.x, this.g.city.ground(n.x, n.z) + 1, n.z))) { this.cross = n; this.state = 'wait'; this.waitT = rand(0.3, 1.2); } } else if (r < 0.84) this.dir *= -1; else if (r < 0.9 && this.camD < 25) this.say('hello'); }
  reattach() { const n = nearestRing(this.pos.x, this.pos.z, -1, 200); this.fear = 0; this.st.guard = false; if (!n) { this.gone = true; return; } this.ring = n.r; this.s = n.s; this.state = n.d > 5 ? 'cross' : 'walk'; this.cross = n; }
  scare(from, amount = 8) { if (this.dead || this.rag) return; if (this.state === 'fight' && amount < 10) return; this.from = { x: from.x, z: from.z }; this.fear = amount * rand(0.8, 1.5); this.jx = rand(-4, 4); this.jz = rand(-4, 4); if (this.state !== 'flee' && this.state !== 'cower') { if (Math.random() < 0.5) this.say('scared'); this.state = Math.random() < 0.13 ? 'cower' : 'flee'; } }
  onHurt(by) { if (by !== this.g.player) return this.scare(by?.pos || this.pos, 9); if (!by.armed && this.brave > 0.72 && this.hp > 18) { this.state = 'fight'; this.fear = 14; this.say('angry'); } else this.scare(by.pos, 12); }
  onUp() { this.scare(this.lastBy?.pos || this.g.player.pos, 7); }
  say(k) { if (this.camD > 26 || this.g.time - (this.g.lastSay || 0) < 2.5) return; this.g.lastSay = this.g.time; this.g.hud.bark(this, pick(LINES[k])); }
}

/** Someone with a grudge: gang members and police. Uses cover, strafes and shoots. */
export class Fighter extends Actor {
  constructor(g, look, x, z, a, o) { super(g, look, x, z, a, o); this.acc = o.acc ?? 0.5; this.team = o.team || 'gang'; if (o.weapon && o.weapon !== 'fists') this.arm(o.weapon); this.state = o.state || 'guard'; this.home = { x, z }; this.sight = o.sight ?? 38; this.alert = 0; this.burst = 0; this.cool = rand(0.3, 1.2); this.reT = rand(0, 1); this.boss = o.boss; this.name = o.name; this.hold = o.hold; }
  target() { return this.g.player; }
  canSee(t, max) { const d = this.pos.distanceTo(t.pos); if (d > max) return false; this.eye ??= new THREE.Vector3(); this.eye.copy(this.pos).y += 1.6; v.copy(t.pos); v.y += t.vehicle ? 0.9 : t.crouched ? 0.8 : 1.4; return this.g.city.clearLine(this.eye, v); }
  onHurt() { this.engage(); this.stun = 0.25; }
  engage() { if (this.state === 'fight') return; this.state = 'fight'; this.lastSeen = { x: this.target().pos.x, z: this.target().pos.z }; this.g.bus.emit('alerted', this); for (const e of this.g.fighters) if (e !== this && e.team === this.team && e.state === 'guard' && e.pos.distanceTo(this.pos) < 32) { e.state = 'fight'; e.lastSeen = this.lastSeen; } }
  think(dt) {
    const g = this.g, st = this.st, t = this.target(), d = Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z); this.reT -= dt; this.stun = Math.max(0, (this.stun || 0) - dt); this.visT = this.visT || 0; if (this.reT <= 0) { this.reT = rand(0.25, 0.5); this.sees = !t.dead && this.canSee(t, this.state === 'fight' ? 75 : this.sight * (t.crouched ? 0.55 : 1)); if (this.sees) this.lastSeen = { x: t.pos.x, z: t.pos.z }; }
    st.gun = this.w?.hold; st.pitch = 0; st.crouch = false; st.guard = false; if (g.cutscene) { st.move = 'idle'; this.speed = 0; return; }
    if (this.state === 'guard') { st.move = this.idle || 'idle'; this.halt(8, dt); if (this.patrol) { st.move = 'walk'; const q = this.patrol[this.pi || 0]; if (this.go(q[0], q[1], 1.2, dt) < 1) this.pi = ((this.pi || 0) + 1) % this.patrol.length; } if (this.sees) { const ang = Math.abs(wrapAngle(Math.atan2(t.pos.x - this.pos.x, t.pos.z - this.pos.z) - this.heading)); if (ang < 1.15 || d < 6) this.alert += dt * (d < 14 ? 2.4 : 1) * (t.crouched ? 0.5 : 1); } else this.alert = Math.max(0, this.alert - dt * 0.4); if (this.alert > 1) this.engage(); return; }
    if (this.state === 'leave') { st.move = 'walk'; if (this.leaveTo && this.go(this.leaveTo.x, this.leaveTo.z, 2.4, dt) < 1.5) this.gone = this.camD > 25; return; }
    // fight
    if (t.dead) { st.move = 'idle'; this.halt(6, dt); return; }
    if (this.w && !this.w.melee) this.shootAI(dt, t, d); else this.brawl(dt, t, d);
  }
  /** In a fist fight they come at you one at a time; the rest circle and wait for their turn. */
  waiting(dt, t, d) {
    const g = this.g, ok = (f) => f && !f.dead && !f.rag && !f.gone && !(f.rising > 0) && f.state === 'fight' && !f.arrests && (!f.w || f.w.melee) && f.pos.distanceTo(t.pos) < 7; if (!ok(g.lead) || g.time > g.leadTo) { const c = g.fighters.filter(ok).sort((a, b) => a.pos.distanceTo(t.pos) - b.pos.distanceTo(t.pos)); g.lead = c.find((f) => f !== g.lead) || c[0]; g.leadTo = g.time + rand(2.4, 4.2); }
    if (d < 1.5 && g.lead !== this && ok(this) && g.time > (g.swapT || 0)) { g.lead = this; g.swapT = g.time + 0.8; g.leadTo = g.time + rand(2.4, 4.2); } // you went for this one, so he fights and the other backs off
    if (!g.lead || g.lead === this || d > 3.2 || t.vehicle) return false; const st = this.st, side = (this.ring ??= pick([-1, 1])), a = Math.atan2(this.pos.x - t.pos.x, this.pos.z - t.pos.z) + side * 0.45, gx = t.pos.x + Math.sin(a) * 2.3 - this.pos.x, gz = t.pos.z + Math.cos(a) * 2.3 - this.pos.z, l = Math.hypot(gx, gz) || 1, v2 = Math.min(1.25, l * 2), m = this.sv ??= [0, 0];
    m[0] = damp(m[0], (gx / l) * v2, 5, dt); m[1] = damp(m[1], (gz / l) * v2, 5, dt); this.pos.x += m[0] * dt; this.pos.z += m[1] * dt; this.collide(); this.face(t.pos.x, t.pos.z, dt, 9); this.speed = Math.hypot(m[0], m[1]); const h = this.heading; st.dir = Math.atan2(m[0] * Math.cos(h) - m[1] * Math.sin(h), m[0] * Math.sin(h) + m[1] * Math.cos(h)); if (Math.random() < dt * 0.25) this.ring = -side; this.cool = Math.max(this.cool, 0.35); return true;
  }
  brawl(dt, t, d) { const st = this.st; st.guard = d < 8; st.move = 'walk'; if (!this.arrests && this.waiting(dt, t, d)) return; st.dir = 0; if (this.sv) this.sv[0] = this.sv[1] = 0; if (t.vehicle && d > 3) { this.go(this.lastSeen.x, this.lastSeen.z, 5, dt); return; } if (d > 1.2) this.go(t.pos.x, t.pos.z, d > 6 ? 5.6 : 3.8, dt); else { this.halt(10, dt); this.face(t.pos.x, t.pos.z, dt, 12); this.cool -= dt; if (this.cool <= 0 && !this.stun) { this.cool = rand(0.85, 1.6); this.person.startPunch(); const g = this.g; this.strikeT = 0.2; this.onStrike = () => { if (!this.dead && !this.rag && !t.vehicle && t.pos.distanceTo(this.pos) < 1.6) { if (this.arrests && g.police.stars <= 1) { g.police.nick(this); return; } t.hurt(6, this, new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading))); g.audio?.impact(this.pos, 0.6, 'punch'); } }; } } }
  shootAI(dt, t, d) {
    const st = this.st, w = this.w, ideal = w.pellets ? 9 : 17; this.cool -= dt; if (this.mag <= 0) { this.relT = (this.relT || w.reload * 1.4) - dt; if (this.relT <= 0) { this.mag = w.mag; this.relT = 0; } }
    this.moveT = (this.moveT || 0) - dt; if (this.moveT <= 0) { this.moveT = rand(1.1, 3); this.strafe = pick([-1, 0, 0, 1]); this.duck = Math.random() < 0.3; }
    if (this.sees) { this.face(t.pos.x, t.pos.z, dt, 9); st.move = 'aim'; const ty = t.pos.y + (t.vehicle ? 0.8 : 1.25); st.pitch = Math.atan2(ty - (this.pos.y + 1.45), d); let fwd = d > ideal + 5 && !this.hold ? 1 : d < ideal * 0.4 ? -0.7 : 0; const sp = this.hold ? 0 : 2.5, a = this.heading, sx = Math.sin(a) * fwd + Math.cos(a) * this.strafe * 0.7, sz = Math.cos(a) * fwd - Math.sin(a) * this.strafe * 0.7, l = Math.hypot(sx, sz); const tgt = l > 0.1 && !this.stun ? sp : 0, m = this.sv ??= [0, 0]; m[0] = damp(m[0], l > 0.1 ? (sx / l) * tgt : 0, 6, dt); m[1] = damp(m[1], l > 0.1 ? (sz / l) * tgt : 0, 6, dt); this.speed = Math.hypot(m[0], m[1]); if (this.speed > 0.03) { this.pos.x += m[0] * dt; this.pos.z += m[1] * dt; this.collide(); st.dir = Math.atan2(m[0] * Math.cos(a) - m[1] * Math.sin(a), m[0] * Math.sin(a) + m[1] * Math.cos(a)); } else { st.dir = 0; this.speed = 0; } st.crouch = this.duck && !tgt; this.crouched = st.crouch;
      if (this.cool <= 0 && this.mag > 0 && !this.stun && d < w.range * 0.85) { if (this.burst <= 0) this.burst = w.auto ? Math.round(rand(2, 6)) : w.pellets ? 1 : Math.round(rand(1, 3)); this.shot(t, d); this.burst--; this.mag--; this.cool = this.burst > 0 ? w.rate * 1.25 : rand(0.6, 1.7) * lerp(1.3, 0.7, this.acc); } }
    else { st.move = 'walk'; st.dir = 0; if (this.sv) this.sv[0] = this.sv[1] = 0; this.crouched = false; const k = this.lastSeen; if (this.hold) { st.move = 'idle'; this.speed = 0; } else if (k && this.go(k.x, k.z, d > 25 ? 5.2 : 3.4, dt) < 2) { this.lost = (this.lost || 0) + dt; if (this.lost > 6) { this.lost = 0; this.lastSeen = { x: t.pos.x + rand(-12, 12), z: t.pos.z + rand(-12, 12) }; } } }
  }
  shot(t, d) { const g = this.g, w = this.w; this.gun.updateWorldMatrix(true, false); this.muzzle = this.gun.localToWorld(this.gun.userData.muzzle.clone()); v.copy(this.pos).y += 1.45; v2.copy(t.pos).y += (t.vehicle ? 0.85 : t.crouched ? 0.75 : 1.2); if (t.vel && t.speed > 1) v2.addScaledVector(t.vel, -0.12 * (1 - this.acc)); v2.sub(v).normalize(); const spread = lerp(3.4, 0.9, this.acc) * (t.speed > 4 ? 1.5 : 1) * (d < 6 ? 0.7 : 1); fire(g, this, w, v.clone(), v2.clone(), spread / (w.pellets ? 2.2 : 1)); this.person.recoil = w.kick; g.fx.muzzle(this.muzzle, v2, 1); g.audio?.shot(w.snd, this.pos); g.noise(this.pos, 40, this); }
}
/** Damage scale for enemy bullets against the player keeps fights fair. */
Fighter.prototype.dmgK = 0.29;

export class Crowd {
  constructor(g) { this.g = g; this.list = []; this.timer = 0; this.density = 1; }
  update(dt) {
    const g = this.g, want = Math.round(g.quality.peds * this.density * (g.sky.night > 0.7 ? 0.55 : 1) * (g.sky.rain > 0.6 ? 0.7 : 1)); this.timer -= dt; if (this.timer <= 0) { this.timer = 0.35; if (this.list.length < want) this.spawn(); for (const c of this.list) { const d = Math.hypot(c.pos.x - g.focus.x, c.pos.z - g.focus.z); if (d > 135 || (c.dead && c.deadT > 14 && c.camD > 18) || c.gone) c.gone = true; } }
    for (let i = 0; i < this.list.length; i++) { const a = this.list[i]; if (a.dead || a.rag || a.camD > 60) continue; for (let j = i + 1; j < this.list.length; j++) { const b = this.list[j], x = a.pos.x - b.pos.x, z = a.pos.z - b.pos.z; if (x > 0.5 || x < -0.5 || z > 0.5 || z < -0.5 || b.dead || b.rag) continue; const d = Math.hypot(x, z); if (d < 0.5 && d > 0.001) { const n = ((0.5 - d) / d) * Math.min(0.5, dt * 6); a.pos.x += x * n; a.pos.z += z * n; b.pos.x -= x * n; b.pos.z -= z * n; } } }
    for (const c of this.list) { c.update(dt); if (!c.dead && !c.rag) this.traffic(c); } for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i].gone) { this.list[i].remove(); this.list.splice(i, 1); }
  }
  traffic(c) { const g = this.g; for (const car of g.vehicles) { const dx = car.pos.x - c.pos.x, dz = car.pos.z - c.pos.z; if (dx * dx + dz * dz > 200 || car.speed < 2.2) continue; if (car.speed > 3 && c.state !== 'flee' && dx * car.vel.x + dz * car.vel.z < 0) { const t = clamp(-(dx * car.vel.x + dz * car.vel.z) / (car.speed * car.speed), 0, 1.1), px = dx + car.vel.x * t, pz = dz + car.vel.z * t; if (Math.hypot(px, pz) < car.spec.W / 2 + 0.7 && Math.random() < 0.12 + c.brave * 0.1 && (c.state !== 'cross' || car.driver?.isPlayer)) { c.scare({ x: car.pos.x, z: car.pos.z }, 2.5); c.say('angry'); } } if (car.contains(c.pos.x, c.pos.z, 0.25)) { c.runOver(car); if (car.driver?.isPlayer) g.police.crime(c.dead ? 'kill' : 'hit', c.pos); } } }
  spawn() { const g = this.g, a = rand(0, 6.28), d = rand(35, 105), x = g.focus.x + Math.cos(a) * d, z = g.focus.z + Math.sin(a) * d, n = nearestRing(x, z, -1, 40); if (!n) return; v.set(n.x, g.city.ground(n.x, n.z) + 1, n.z); if (v.distanceTo(g.focus) < 24) return; if (v.distanceTo(g.camera.position) < 75 && g.inView(v)) return; const c = new Civilian(g, n.r, n.s, pick([-1, 1])); this.list.push(c); if (Math.random() < 0.16 && this.list.length + 1 < g.quality.peds) { const m = new Civilian(g, n.r, n.s + 1.1, 1); for (const [q, o] of [[c, m], [m, c]]) { q.state = 'stand'; q.pose = 'talk'; q.next = rand(20, 60); q.mate = o; } this.list.push(m); } }
  scare(p, r, amt) { for (const c of this.list) { const d = Math.hypot(c.pos.x - p.x, c.pos.z - p.z); if (d < r) c.scare(p, amt); } }
  clear() { for (const c of this.list) c.remove(); this.list = []; }
}
export { LOOKS, PAVE };

// The player: movement, vehicles, combat, health and inventory.
import * as THREE from 'three';
import { Person, LOOKS } from './person.js';
import { Ragdoll } from './ragdoll.js';
import { WEAPONS, gunMesh, fire } from './weapons.js';
import { Civilian, nearestRing } from './actor.js';
import { clamp, damp, dampAngle, approach, sat, rand, wrapAngle, lerp } from '../core/util.js';

const v = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
export class Player {
  constructor(g) {
    this.g = g; this.isPlayer = true; this.person = new Person(LOOKS.hero[0]); this.root = this.person.root; g.scene.add(this.root); this.pos = this.root.position; this.vel = new THREE.Vector3(); this.speed = 0; this.vy = 0; this.heading = Math.PI; this.hp = 100; this.armour = 0; this.cash = 120; this.air = 0; this.stamina = 1; this.vehicle = null; this.st = {}; this.weapons = { fists: { ammo: 0, mag: 0 } }; this.cur = 'fists'; this.dead = false; this.aiming = false; this.cool = 0; this.relT = 0; this.crouched = false; this.busy = 0; this.ctl = { x: 0, y: 0 }; this.muzzle = null; this.stats = { shots: 0, kills: 0, dist: 0, topSpeed: 0, jumps: 0 };
  }
  get w() { return WEAPONS[this.cur]; } get armed() { return this.cur !== 'fists'; } get x() { return this.pos.x; } get z() { return this.pos.z; }
  place(x, z, a = 0) { if (this.vehicle) this.leave(true); this.pos.set(x, this.g.city.ground(x, z), z); this.heading = a; this.root.rotation.y = a; this.vel.set(0, 0, 0); this.vy = 0; this.rag = null; this.rising = 0; this.person.shot = null; this.g.cam.snap(a); }
  give(id, ammo = 0) { const o = this.weapons[id]; if (o) o.ammo += ammo; else { this.weapons[id] = { ammo, mag: WEAPONS[id].mag || 0 }; } this.g.hud.weapon(); }
  select(id) { if (!this.weapons[id] || (this.vehicle && WEAPONS[id].hold === 'long')) return; this.cur = id; this.relT = 0; this.gun = gunMesh(id); this.person.setGun(this.gun); this.g.hud.weapon(); this.g.audio?.ui('swap'); }
  cycle(d) { const l = Object.keys(WEAPONS).filter((k) => this.weapons[k] && !(this.vehicle && WEAPONS[k].hold === 'long')); this.select(l[(l.indexOf(this.cur) + d + l.length) % l.length]); }
  earn(n, why) { this.cash = Math.max(0, this.cash + n); this.g.hud.cash(n, why); if (n > 0) this.g.audio?.ui('cash'); }

  hurt(n, by, dir) {
    if (this.dead || this.god || this.g.cutscene) return; if (this.vehicle) n *= 0.55; if (this.armour > 0) { const a = Math.min(this.armour, n * 0.75); this.armour -= a; n -= a; } this.hp -= n; this.lastHurt = this.g.time; this.g.cam.kick(n * 0.012); this.g.hud.hurt(n, by?.pos); this.person.hit(); if (n > 5) this.g.audio?.ui('hurt'); if (this.hp <= 0) { this.hp = 0; this.die(by, dir); }
  }
  die(by, dir) { if (this.dead) return; this.dead = true; if (this.vehicle) this.leave(true); this.rag ??= new Ragdoll(this.g, this.person, this.vel, dir ? v.copy(dir).multiplyScalar(4).setY(1.5).clone() : null); this.g.onPlayerDead(by); }
  runOver(c) { if (this.rag || this.vehicle || this.dead) return; const n = (c.speed - 3) * 5.5; if (n < 2) return; v2.copy(c.vel).multiplyScalar(0.8); v2.y = Math.min(5, c.speed * 0.2); this.rag = new Ragdoll(this.g, this.person, v2.clone()); this.down = 1.6; this.g.audio?.impact(this.pos, 0.8, 'body'); this.hurt(n, c.driver, null); }

  update(dt, inp) {
    const g = this.g; this.cool -= dt; this.busy = Math.max(0, this.busy - dt); this.crossed = false; if (this.g.time - (this.lastHurt || -99) > 7 && this.hp < 50 && !this.dead) this.hp = Math.min(50, this.hp + dt * 5);
    if (this.rag) { this.rag.step(dt); this.pos.copy(this.rag.s[0]); this.vel.set(0, 0, 0); this.down = (this.down ?? 2) - dt; if (!this.dead && this.down <= 0 && (this.rag.still > 0.15 || this.down < -2.5)) { const r = this.person.rise(this.rag, this.pos, (x, z) => g.city.ground(x, z), true); this.rag = null; this.heading = r.heading; this.rising = r.time; } return; }
    if (this.dead) return; if (this.rising > 0) { this.rising -= dt; this.vel.set(0, 0, 0); this.speed = 0; this.root.rotation.y = this.heading; this.person.animate(dt, { move: 'idle', speed: 0 }); return; } if (this.entering) return this.enterStep(dt); if (this.vehicle) return this.drive(dt, inp); if (inp.enter && !this.busy) { const c = this.nearCar(); if (c) return this.enter(c); }
    this.walk(dt, inp); this.combat(dt, inp); this.animate(dt);
  }
  walk(dt, inp) {
    const g = this.g, cam = g.cam, city = g.city, p = this.pos, vel = this.vel, mv = Math.min(1, Math.hypot(inp.mx, inp.my)), gy = city.ground(p.x, p.z), swim = gy < -1.1 && p.y < -0.55;
    if (inp.crouch) this.crouched = !this.crouched; if (inp.walkKey) this.strolling = !this.strolling; if (swim || inp.sprint) this.crouched = false; this.aiming = (inp.aim || (inp.fire && this.armed)) && !swim; if (this.armed && (inp.aim || inp.fire)) this.aimHold = 0.5; this.aimHold = Math.max(0, (this.aimHold || 0) - dt); const aim = this.armed && this.aimHold > 0 && !swim && this.relT <= 0;
    // how fast, and which way
    const sprint = inp.sprint && mv > 0.3 && !aim && this.stamina > 0.02; this.stamina = clamp(this.stamina + (sprint ? -dt * 0.085 : dt * 0.16), 0, 1); let top = swim ? (inp.sprint ? 2.6 : 1.7) : this.crouched ? 1.6 : aim ? 2.1 : sprint ? 6.3 : this.strolling || mv < 0.6 ? 1.5 : 3.4; if (mv <= 0.05) top = 0; this.softLand = Math.max(0, (this.softLand || 0) - dt); if (this.softLand) top *= 0.45;
    const yaw = cam.yaw, wx = Math.sin(yaw) * inp.my - Math.cos(yaw) * inp.mx, wz = Math.cos(yaw) * inp.my + Math.sin(yaw) * inp.mx, grounded = p.y <= gy + 0.04, sp0 = Math.hypot(vel.x, vel.z); let dx = 0, dz = 0;
    if (top > 0) {
      const l = Math.hypot(wx, wz) || 1; dx = wx / l; dz = wz / l;
      if (!swim && grounded) { const sl = (city.ground(p.x + dx * 0.5, p.z + dz * 0.5) - gy) / 0.5; if (sl > 0.03) top *= clamp(1.03 - sl * 0.7, 0.55, 1); }
      if (!aim) { // the body turns first and the feet follow: a sharp turn costs speed instead of skating round
        const want = Math.atan2(dx, dz), err = wrapAngle(want - this.heading), cap = lerp(12, 5.6, sat(sp0 / 6.3)) * (grounded || swim ? 1 : 0.35); this.heading = wrapAngle(this.heading + clamp(err * (1 - Math.exp(-11 * dt)), -cap * dt, cap * dt)); const left = wrapAngle(want - this.heading), go = this.heading + left * 0.4; dx = Math.sin(go); dz = Math.cos(go); top *= clamp(0.18 + 0.95 * Math.cos(left), 0.18, 1);
      }
    }
    if (aim) this.heading = dampAngle(this.heading, yaw, 16, dt); else if (this.foeT > 0) { this.foeT -= dt; this.heading = dampAngle(this.heading, Math.atan2(this.foe.pos.x - p.x, this.foe.pos.z - p.z), 22, dt); }
    { const ex = dx * top - vel.x, ez = dz * top - vel.z, e = Math.hypot(ex, ez); if (e > 1e-5) { const slow = top < sp0 - 0.05, air = !grounded && !swim, lim = air ? 3 : swim ? 6 : slow ? 13 : 10.5, k = Math.min(1 - Math.exp(-(slow ? 9 : 8) * dt), (lim * dt) / e); vel.x += ex * k; vel.z += ez * k; } }
    p.x += vel.x * dt; p.z += vel.z * dt; const fx = p.x, fz = p.z;
    // whatever pushes back also takes away the speed in that direction
    city.resolveCircle(p, 0.34, p.y); this.cars(dt); if (this.rag) return;
    city.props.near(p.x, p.z, 1.2, (it) => { const k = city.props.kinds[it.kind], d = Math.hypot(it.x - p.x, it.z - p.z), m = k.r + 0.3; if (d < m && d > 0.001 && p.y < it.y + k.h * 0.8) { if (k.mass < 20 && sp0 > 4.5) g.physics.knock(it, vel, 0.6); else { p.x += ((p.x - it.x) / d) * (m - d); p.z += ((p.z - it.z) / d) * (m - d); } } });
    for (const o of g.targets()) { if (o === this || o.dead || o.rag || o.inCar || o.rising > 0) continue; const ox = p.x - o.pos.x, oz = p.z - o.pos.z; if (Math.abs(ox) > 0.75 || Math.abs(oz) > 0.75 || Math.abs(p.y - o.pos.y) > 1.6) continue; const near = o.kind === 'civ' ? 0.58 : 0.74, d = Math.hypot(ox, oz); if (d >= near || d < 0.001) continue; const n = near - d, mine = o.kind === 'civ' ? 0.35 : 0.6; p.x += (ox / d) * n * mine; p.z += (oz / d) * n * mine; o.shove?.((-ox / d) * n * (1 - mine), (-oz / d) * n * (1 - mine), sp0); }
    { const px = p.x - fx, pz = p.z - fz, l = Math.hypot(px, pz); if (l > 1e-5) { const nx = px / l, nz = pz / l, into = vel.x * nx + vel.z * nz; if (into < 0) { vel.x -= nx * into; vel.z -= nz * into; } } }
    p.x = clamp(p.x, -925, 1100); p.z = clamp(p.z, -980, 1000); this.speed = Math.hypot(vel.x, vel.z); this.stats.dist += this.speed * dt; const y = city.ground(p.x, p.z);
    if (swim) { p.y = damp(p.y, -0.95 + Math.sin(g.time * 2) * 0.05, 6, dt); this.vy = 0; this.swimming = true; if (!this.wasSwim) { g.fx.splash(p, 0.8); this.wasSwim = true; } }
    else {
      this.swimming = false; this.wasSwim = false; if (inp.jump && p.y <= y + 0.06 && !this.busy) { this.vy = 5.1; p.y += 0.05; this.crouched = false; }
      if (p.y > y + 0.05 || this.vy > 0) {
        if (this.air > 0 || this.vy > 0 || p.y > y + 0.4) {
          this.vy -= 14 * dt; p.y += this.vy * dt; this.air += dt;
          if (p.y <= y) { p.y = y; const f = -this.vy; this.vy = 0; this.person.land(f); if (f > 4.5) this.softLand = Math.min(0.35, f * 0.03); if (f > 5 && y > -1) g.audio?.step(city.surface(p.x, p.z), 1.4); if (f > 11) { this.hurt((f - 10) * 9, null); if (f > 14 && !this.dead) { this.rag = new Ragdoll(g, this.person, vel.clone()); this.down = 1.4; } } this.air = 0; }
        } else { p.y = y; this.air = 0; }
      } else { p.y = y - p.y > 0.3 ? Math.min(y, p.y + 5 * dt) : y; this.air = 0; }
    }
    this.aimPose = aim;
  }
  cars(dt) { const g = this.g; for (const c of g.vehicles) { const dx = c.pos.x - this.pos.x, dz = c.pos.z - this.pos.z; if (dx * dx + dz * dz > 60) continue; const h = c.contains(this.pos.x, this.pos.z, 0.34); if (!h || this.pos.y > c.pos.y + c.spec.H - 0.1) continue; const rel = c.vel.x * -dx + c.vel.z * -dz; if (c.speed > 4 && rel > 0) return this.runOver(c); const px = c.spec.W / 2 + 0.34 - Math.abs(h.lx), pz = c.spec.L / 2 + 0.34 - Math.abs(h.lz), fx = c.fwd.x, fz = c.fwd.z; if (px < pz) { const s = Math.sign(h.lx) || 1; this.pos.x += fz * s * px; this.pos.z -= fx * s * px; } else { const s = Math.sign(h.lz) || 1; this.pos.x += fx * s * pz; this.pos.z += fz * s * pz; } } void dt; }
  combat(dt, inp) {
    const g = this.g, w = this.w, o = this.weapons[this.cur]; if (inp.next) this.cycle(1); if (inp.prev) this.cycle(-1); if (inp.slot != null) { const id = Object.keys(WEAPONS)[inp.slot]; if (id) this.select(id); } if (this.swimming) return;
    if (this.strikeT > 0 && (this.strikeT -= dt) <= 0) this.strike();
    if (!this.armed) { if (inp.firePress && this.cool <= 0) { this.cool = w.rate; this.person.startPunch(); this.combo = g.time; const t = this.melee(true); if (t) { this.foe = t; this.foeT = 0.3; } this.strikeT = 0.2; } return; }
    if (this.relT > 0) { this.relT -= dt; if (this.relT <= 0) { const n = Math.min(w.mag - o.mag, o.ammo); o.mag += n; o.ammo -= n; g.hud.weapon(); } return; } if ((inp.reload && o.mag < w.mag && o.ammo > 0) || (o.mag <= 0 && o.ammo > 0 && (inp.fire || inp.firePress || this.cool < -0.25))) { this.relT = w.reload; g.audio?.ui('reload'); return; }
    if ((w.auto ? inp.fire : inp.firePress) && this.cool <= 0) { if (o.mag <= 0) { if (inp.firePress) g.audio?.ui('empty'); return; } this.cool = w.rate; this.shoot(w, o); }
  }
  /** The moment a punch connects. */
  strike() { const g = this.g, w = WEAPONS.fists; const e = this.melee(); if (!e || this.dead) return g.audio?.whoosh(); const behind = e.state === 'guard' && this.crouched; e.hurt(behind ? 200 : w.dmg * rand(0.8, 1.3), this, new THREE.Vector3(Math.sin(this.heading), 0.2, Math.cos(this.heading)), 'body'); g.audio?.impact(e.pos, 0.8, 'punch'); g.cam.kick(0.08); e.strikeT = 0; e.cool = Math.max(e.cool || 0, 0.5); g.police.crime(e.kind === 'police' ? 'cophit' : 'assault', e.pos); if (Math.random() < 0.18 && !e.dead && !e.boss) e.knock(new THREE.Vector3(Math.sin(this.heading) * 2.5, 1, Math.cos(this.heading) * 2.5)); }
  /** Who a punch would reach. With `turn` set it also finds someone behind you, so you swing round to face them. */
  melee(turn = false) { let best = null, bs = 1e9; for (const e of this.g.targets()) { if (e === this || e.dead || e.rag || e.inCar) continue; const dx = e.pos.x - this.pos.x, dz = e.pos.z - this.pos.z, d = Math.hypot(dx, dz), a = Math.abs(wrapAngle(Math.atan2(dx, dz) - this.heading)); if (d > 1.75 || (!turn && a > 1.3) || (turn && e.kind === 'civ' && a > 1.3)) continue; const s = d + a * 0.35; if (s < bs) { bs = s; best = e; } } return best; }
  shoot(w, o) {
    const g = this.g, cam = g.camera; o.mag--; this.stats.shots++; this.gun.updateWorldMatrix(true, false); this.muzzle = this.gun.localToWorld(this.gun.userData.muzzle.clone()); cam.getWorldDirection(v3); v.copy(cam.position).addScaledVector(v3, Math.max(0.5, g.cam.dist * 0.92)); const aimAt = g.cam.assist?.(v, v3) || v3; const h = fire(g, this, w, v.clone(), aimAt.clone(), (this.speed > 2.5 ? 1.7 : 1) * (this.crouched ? 0.6 : 1) * (this.vehicle ? 1.8 : 1) * (g.input.aimHeld ? 1 : 1.5)); this.person.recoil = Math.min(1.4, this.person.recoil + w.kick * 0.6); v2.copy(h.point).sub(this.muzzle).normalize(); g.fx.muzzle(this.muzzle, v2, w.pellets ? 1.7 : 1); g.audio?.shot(w.snd, this.pos, true); g.cam.recoil(w.kick); g.input.rumble(0.3 * w.kick, 60); g.noise(this.pos, 62, this); g.hud.weapon(); g.hud.cross(h.type === 'person' ? (h.e.dead ? 'kill' : 'hit') : null); if (this.shotT !== Math.floor(g.time)) { this.shotT = Math.floor(g.time); g.police.crime('shoot', this.pos); }
  }
  animate(dt) { const st = this.st, a = this.aimPose, back = this.vel.x * Math.sin(this.heading) + this.vel.z * Math.cos(this.heading), sd = this.vel.x * Math.cos(this.heading) - this.vel.z * Math.sin(this.heading); st.speed = this.speed; { const d = this.speed > 0.3 ? Math.atan2(sd, back) : 0; st.dir = a ? d : clamp(d, -0.5, 0.5) * sat(this.speed - 0.3); } st.move = this.swimming ? 'swim' : this.air > 0.12 ? 'fall' : a ? 'aim' : this.speed > 0.2 ? 'walk' : this.g.talking ? 'talk' : 'idle'; st.gun = this.w.hold && this.relT <= 0 ? this.w.hold : this.w.hold; st.pitch = a ? this.g.cam.pitch * -1 + 0.03 : 0; st.crouch = this.crouched; st.fall = this.vy; st.guard = !this.armed && this.g.time - (this.combo ?? -9) < 1.6; st.steer = 0; st.reload = this.relT > 0 ? 1 - this.relT / (this.w.reload || 1) : 0; if (this.relT > 0 && st.move !== 'swim' && st.move !== 'fall') st.move = this.speed > 0.2 ? 'walk' : 'idle'; this.root.rotation.y = this.heading; this.person.footfall = 0; this.person.animate(dt, st); const f = this.person.footfall; if (f && !this.swimming && this.air < 0.1) this.g.audio?.step(this.g.city.surface(this.pos.x, this.pos.z), (this.crouched ? 0.22 : 0.4 + this.speed * 0.07) * f); }

  // ---- vehicles ---------------------------------------------------------------------------------------
  nearCar(r = 4.8) { let b = null, bd = r; for (const c of this.g.vehicles) { if (c.dead || c.noEnter || c.speed > 7 || c.pos.y < -0.6) continue; for (const s of [-1, 1]) { c.doorPoint(v, s); const d = Math.hypot(v.x - this.pos.x, v.z - this.pos.z); if (d < bd) { bd = d; b = c; } } } return b; }
  enter(c) {
    const g = this.g; if (c.up && 0) return; this.crouched = false; const side = c.contains(this.pos.x, this.pos.z, 9)?.lx > 0 ? 1 : -1; this.entering = { c, t: 0, side, from: this.pos.clone(), fh: this.heading }; if (c.driver && !c.driver.isPlayer) { const was = c.driver; this.entering.jack = true; c.driver = null; c.ctl.throttle = 0; c.ctl.brake = 1; c.holdBrake = true; if (c.cop) { g.police.crime('cophit', this.pos, true); const u = g.police.units.find((q) => q.car === c); if (u) g.police.deploy(u); c.driver = null; } else { c.doorPoint(v, -side); const n = nearestRing(v.x, v.z, -1, 200); if (n) { const p = new Civilian(g, n.r, n.s, 1); p.person.dispose(); const q = new Civilian(g, n.r, n.s, 1); q.pos.copy(v); q.root.position.y = g.city.ground(v.x, v.z); g.crowd.list.push(q); q.knock(new THREE.Vector3(-side * c.fwd.z * 2, 1, side * c.fwd.x * 2)); q.lastBy = this; } g.police.crime('steal', this.pos); } if (was.onStolen) was.onStolen(); g.traffic.cars = g.traffic.cars.filter((q) => q !== c); } else if (!c.owned && !c.cop && !c.mission) { this.entering.hot = true; } if (c.cop) g.police.crime('steal', this.pos, true); g.audio?.door(c.pos);
  }
  enterStep(dt) {
    const e = this.entering, c = e.c, p = this.pos; e.t += dt; if (c.dead || c.gone) { this.entering = null; return; } c.doorPoint(v, e.side); const dx = v.x - p.x, dz = v.z - p.z, d = Math.hypot(dx, dz);
    if (e.at === undefined) { this.speed = Math.min(approach(Math.max(this.speed, 1), 4, dt * 11), 1.2 + d * 5); const m = Math.min(d, this.speed * dt); if (d > 1e-4) { p.x += (dx / d) * m; p.z += (dz / d) * m; if (d > 0.15) this.heading = dampAngle(this.heading, Math.atan2(dx, dz), 12, dt); } p.y = this.g.city.ground(p.x, p.z); if (d - m < 0.06 || e.t > 2.4) { e.at = e.t; this.speed = 0; } }
    else { p.x = damp(p.x, v.x, 14, dt); p.z = damp(p.z, v.z, 14, dt); p.y = this.g.city.ground(p.x, p.z); this.speed = 0; this.heading = dampAngle(this.heading, Math.atan2(c.pos.x - p.x, c.pos.z - p.z), 12, dt); }
    this.vel.set(0, 0, 0); this.root.rotation.y = this.heading; this.person.animate(dt, { move: this.speed > 0.2 ? 'walk' : 'idle', speed: this.speed }); if (e.at !== undefined && e.t - e.at > (e.jack ? 0.5 : 0.3)) { this.entering = null; this.sit(c); if (e.hot && Math.random() < 0.5) this.g.police.crime('steal', p); }
  }
  sit(c) { const g = this.g; this.vehicle = c; c.driver = this; c.sleep = false; c.poke = true; c.restY = undefined; c.engineOn = c.health > 0; c.keep = true; c.isMine = true; c.owned = true; c.lights.siren = false; this.root.removeFromParent(); c.vis.group.add(this.root); this.root.position.set(c.spec.seat[0], c.spec.seat[1] - 0.52, c.spec.seat[2]); this.root.rotation.set(0, 0, 0); this.pos = c.pos; if (this.w.hold === 'long') this.select(this.weapons.smg ? 'smg' : this.weapons.pistol ? 'pistol' : 'fists'); g.hud.vehicle(c.name); g.audio?.engine(c); g.bus.emit('enter', c); g.cam.toVehicle(); }
  leave(force = false) { const c = this.vehicle, g = this.g; if (!c) return; if (!force && c.speed > 3) { c.ctl.brake = 1; } this.vehicle = null; c.driver = null; c.isMine = false; c.ctl.throttle = 0; c.ctl.brake = 0.4; c.ctl.steer = 0; c.ctl.hand = c.speed < 3 ? 1 : 0; c.holdBrake = true; this.root.removeFromParent(); g.scene.add(this.root); this.pos = this.root.position; let s = -1; c.doorPoint(v, -1); const t = v.clone(); g.city.resolveCircle(t, 0.3, c.pos.y); if (t.distanceTo(v) > 0.5) { s = 1; c.doorPoint(v, 1); } this.pos.copy(v); const gy = g.city.ground(v.x, v.z); this.pos.y = Math.max(gy, Math.min(gy + 3, c.pos.y)); this.heading = c.heading; this.root.rotation.set(0, this.heading, 0); this.vel.copy(c.vel).multiplyScalar(force ? 0.9 : 0.5); this.vel.y = 0; this.busy = 0.4; if (!force && c.speed > 9) { this.rag = new Ragdoll(g, this.person, c.vel.clone().multiplyScalar(0.9)); this.down = 1.2; this.hurt((c.speed - 8) * 2.2, null); } void s; g.audio?.engine(null); g.audio?.door(c.pos); g.bus.emit('leave', c); g.cam.toFoot(); this.lastCar = c; }
  drive(dt, inp) {
    const c = this.vehicle, g = this.g; if (inp.enter && !this.busy) return this.leave(); this.pos = c.pos; this.speed = c.speed; this.vel.copy(c.vel); this.heading = c.heading; if (c.water > 1.8) return this.leave(true); const k = c.ctl; k.steer = approach(k.steer, inp.steer, dt * (Math.abs(inp.steer) < 0.05 ? 7 : inp.analog ? 9 : 4.4)); k.throttle = inp.throttle; k.brake = inp.brake; k.hand = inp.hand ? 1 : 0; c.holdBrake = false; if (inp.brake > 0.1 && c.vlong > 0.8) c.wasFwd = true; if (c.wasFwd && c.vlong < 0.8 && inp.brake > 0.1) { c.holdBrake = this.revT < 0.12; this.revT = (this.revT || 0) + dt; } else if (inp.brake < 0.1) { this.revT = 0; c.wasFwd = false; } if (inp.horn) g.audio?.horn(c); if (inp.siren && c.cop) c.lights.siren = !c.lights.siren; this.stats.topSpeed = Math.max(this.stats.topSpeed, c.speed); this.stats.dist += c.speed * dt;
    const shoot = this.armed && (inp.aim || inp.fire), ay = wrapAngle(g.cam.yaw - c.heading); this.person.animate(dt, { move: 'drive', steer: c.steer * 1.9, throttle: k.throttle, aimYaw: shoot && this.gun ? clamp(ay, -2.2, 0.7) : null, look: shoot ? clamp(ay, -1.2, 1.2) : clamp(k.steer * 0.35, -0.4, 0.4) }); if (this.gun) this.gun.visible = shoot; this.combat(dt, inp);
    // jumps
    if (c.grounded === 0) { this.jump = this.jump || { t: 0, x: c.pos.x, z: c.pos.z, y: c.pos.y }; this.jump.t += dt; } else if (this.jump) { const j = this.jump, d = Math.hypot(c.pos.x - j.x, c.pos.z - j.z); if (j.t > 0.75 && d > 13 && !c.dead) { const n = Math.round(d * 4 + j.t * 25); g.hud.toast(`Air time ${j.t.toFixed(1)}s, ${Math.round(d)} m`, 'stunt'); this.earn(n); this.stats.jumps++; g.bus.emit('jump', d); } this.jump = null; }
  }
}
export { lerp };

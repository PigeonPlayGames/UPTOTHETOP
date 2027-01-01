// Vehicle dynamics: a rigid body on four sprung wheels with a friction-circle tyre model,
// plus damage, lights, fire and sinking. The look of the damage is in damage.js.
import * as THREE from 'three';
import { RAPIER, GROUP } from '../core/physics.js';
import { makeVehicleMesh, VEHICLE_NAMES, PAINTS } from './models.js';
import { hurtCar, mendCar, dropCar, shed, scarWall, rubble, starGlass, farCar } from './damage.js';
import { swing, dropDoors } from './doors.js';
import { clamp, lerp, sat, smooth, damp, approach, rand, pick } from '../core/util.js';

/**
 * m mass kg; a pull away m/s²; p power W/kg; top m/s; grip tyre grip (1 = an ordinary road car); br hardest braking m/s²;
 * fwd drive (0 rear .. 1 front); com centre of mass height; lock steering lock (rad); val worth in £
 */
export const HANDLING = {
  wren: { m: 1050, a: 5.8, p: 72, top: 45, grip: 0.98, br: 12.5, fwd: 1, com: 0.4, lock: 0.62, val: 900 }, marlow: { m: 1480, a: 6.6, p: 90, top: 53, grip: 1.02, br: 13, fwd: 0, com: 0.4, lock: 0.6, val: 1600 }, taxi: { m: 1520, a: 6.2, p: 82, top: 50, grip: 1.0, br: 13, fwd: 0, com: 0.4, lock: 0.68, val: 1100 }, police: { m: 1580, a: 8.2, p: 138, top: 62, grip: 1.12, br: 14.5, fwd: 0.4, com: 0.38, lock: 0.6, val: 0 },
  vesper: { m: 1420, a: 8.8, p: 170, top: 69, grip: 1.16, br: 15.5, fwd: 0, com: 0.33, lock: 0.58, val: 6200 }, stiletto: { m: 1350, a: 11.5, p: 245, top: 84, grip: 1.3, br: 17.5, fwd: 0.25, com: 0.27, lock: 0.56, val: 14500 }, moorland: { m: 2050, a: 6.4, p: 84, top: 51, grip: 0.96, br: 12.5, fwd: 0.5, com: 0.54, lock: 0.58, val: 3800 }, haulier: { m: 1950, a: 5.2, p: 58, top: 42, grip: 0.92, br: 11.5, fwd: 1, com: 0.6, lock: 0.6, val: 1500 },
  tor: { m: 2000, a: 6.2, p: 78, top: 48, grip: 0.94, br: 12, fwd: 0.35, com: 0.56, lock: 0.58, val: 2600 }, drayman: { m: 4800, a: 4.0, p: 36, top: 33, grip: 0.84, br: 10.5, fwd: 0, com: 0.78, lock: 0.62, val: 3200 }, bus: { m: 8600, a: 3.4, p: 26, top: 29, grip: 0.84, br: 10, fwd: 0, com: 0.8, lock: 0.7, val: 2000 },
  ambulance: { m: 3900, a: 5.4, p: 62, top: 42, grip: 0.96, br: 12, fwd: 0, com: 0.68, lock: 0.64, val: 0 }, engine: { m: 11500, a: 3.9, p: 36, top: 34, grip: 0.92, br: 10.5, fwd: 0, com: 0.86, lock: 0.7, val: 0 },
  petrel: { m: 210, snd: [64, 150], a: 5.2, p: 52, top: 29, grip: 0.98, br: 11, fwd: 0, com: 0.42, lock: 0.62, val: 450 }, gannet: { m: 330, snd: [38, 112], a: 8.6, p: 135, top: 58, grip: 1.04, br: 13, fwd: 0, com: 0.42, lock: 0.55, val: 2100 }, skua: { m: 265, snd: [74, 285], a: 11, p: 260, top: 80, grip: 1.2, br: 14.5, fwd: 0, com: 0.44, lock: 0.5, val: 4800 },
};
const LIGHT = [0xe9e8e2, 0xb8bcc0, 0xd6cba6, 0x9db4c2, 0xe4e6e4];
/** How softly each one is sprung. */
const SOFT = { skua: 0.42, gannet: 0.5, petrel: 0.45, vesper: 0.6, stiletto: 0.36, police: 0.8, moorland: 1.3, haulier: 1.35, tor: 1.25, drayman: 1.1, bus: 0.95, ambulance: 1.15, engine: 0.95 };
const GRIP0 = 1.16, GRIP = { road: 1, pave: 1, wood: 0.92, grass: 0.66, sand: 0.5, water: 0.3 };
const V = () => new THREE.Vector3(), v1 = V(), v2 = V(), v3 = V(), v4 = V(), F = V(), Tq = V(), up = V(), fw = V(), rt = V(), n = V(), q = new THREE.Quaternion(), E = new THREE.Euler();
let nextId = 1;

export class Vehicle {
  constructor(game, id, x, z, heading, { paint = null, parked = false } = {}) {
    this.g = game; this.id = id; this.uid = nextId++; this.name = VEHICLE_NAMES[id]; this.h = HANDLING[id]; this.paint = paint ?? (id === 'police' ? 0xe8eaec : id === 'taxi' ? 0x15171a : id === 'bus' ? 0x1d4a58 : id === 'ambulance' ? 0xe2c21a : id === 'engine' ? 0xa8100d : id === 'haulier' ? pick(LIGHT) : pick(PAINTS));
    const m = (this.vis = makeVehicleMesh(id, this.paint)); this.spec = m.spec; game.scene.add(m.group); const s = this.spec, y = game.city.ground(x, z) + 0.12, d = RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) }).setAngularDamping(0.25).setCcdEnabled(true);
    this.body = game.physics.world.createRigidBody(d); const M = this.h.m, L = s.L, W = s.W, H = s.H, I = { x: (M * (L * L + H * H)) / 13, y: (M * (L * L + W * W)) / 12.5, z: (M * (W * W + H * H)) / 9 };
    this.body.setAdditionalMassProperties(M, { x: 0, y: this.h.com, z: (s.zf + s.zr) * 0.5 * 0.4 }, I, { x: 0, y: 0, z: 0, w: 1 }, true);
    const col = (hx, hy, hz, cx, cy, cz, r) => game.physics.world.createCollider(RAPIER.ColliderDesc.roundCuboid(hx - r, hy - r, hz - r, r).setTranslation(cx, cy, cz).setDensity(0).setFriction(0.28).setRestitution(0.12).setCollisionGroups(GROUP.car), this.body); const bh = Math.min(H * 0.62, 1.15); this.cols = [col(W / 2 - 0.02, (bh - s.sill - 0.06) / 2, L / 2 - 0.04, 0, (bh + s.sill + 0.06) / 2, 0, 0.12)]; this.cols.push(col(W / 2 - 0.16, (H - bh) / 2 + 0.05, L * (H > 1.9 ? 0.44 : 0.25), 0, (H + bh) / 2 - 0.05, H > 1.9 ? -0.15 * L * 0.2 : -0.1 * L, 0.1)); this.cols.forEach((c) => (c.vehicle = this));
    this.radius = Math.hypot(L, W) / 2; this.pos = V().set(x, y, z); this.prev = this.pos.clone(); this.quat = new THREE.Quaternion().copy(this.body.rotation()); this.prevQ = this.quat.clone(); this.vel = V(); this.ang = V(); this.fwd = V().set(Math.sin(heading), 0, Math.cos(heading)); this.speed = 0; this.vlong = 0;
    this.wheels = (s.bike ? [[0, 1], [0, 0]] : [[1, 1], [-1, 1], [1, 0], [-1, 0]]).map(([sx, fr]) => ({ x: sx * (s.track - 0.02), z: fr ? s.zf : s.zr, front: !!fr, comp: 0.1, spin: 0, slip: 0, ground: true, load: 0, burst: false }));
    this.ctl = { throttle: 0, brake: 0, steer: 0, hand: 0 }; this.steer = 0; this.health = 1000; this.driver = null; this.passenger = null; this.engineOn = false; this.gear = 1; this.rpm = 0.2; this.lights = { head: 0, brake: 0, rev: 0, ind: 0, siren: false }; this.dirt = rand(0, 0.35); this.dead = false; this.water = 0; this.handOn = parked; this.asleep = false; this.idleT = 0; this.iy = I.y; this.iz = I.z; this.pedal = 0; this.lean = 0; this.upside = 0; this.locked = false; this.t = rand(0, 9); this.burn = 0;
    this.blue = id === 'ambulance' || id === 'engine'; this.lay(x, z, heading); if (parked) this.settle();
  }
  /** Something moved it: start simulating again. */
  wake() { if (this.asleep) { this.asleep = false; this.idleT = 0; } }
  /** Anything parked, for the crowd and the traffic to walk and drive around. */
  get sleep() { return this.asleep || (!this.driver && this.speed < 0.3); }
  /** Set down on all its wheels, tilted to the slope. */
  lay(x, z, a) { const g = this.g.city, s = this.spec, sn = Math.sin(a), cs = Math.cos(a), t = s.track, y = (lx, lz) => g.ground(x + lx * cs + lz * sn, z - lx * sn + lz * cs), f = (y(t, s.zf) + y(-t, s.zf)) / 2, r = (y(t, s.zr) + y(-t, s.zr)) / 2, l = (y(t, s.zf) + y(t, s.zr)) / 2, o = (y(-t, s.zf) + y(-t, s.zr)) / 2, len = s.zf - s.zr; q.setFromEuler(E.set(-Math.atan2(f - r, len), a, s.bike ? 0 : Math.atan2(l - o, 2 * t), 'YXZ')); const mid = lerp(r, f, -s.zr / len); this.body.setTranslation({ x, y: mid + 0.005, z }, true); this.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true); this.sync(); this.prev.copy(this.pos); this.prevQ.copy(this.quat); this.asleep = false; this.idleT = 0; }
  settle() { this.body.setLinvel({ x: 0, y: 0, z: 0 }, false); this.body.setAngvel({ x: 0, y: 0, z: 0 }, false); }
  get x() { return this.pos.x; } get z() { return this.pos.z; } get heading() { return Math.atan2(this.fwd.x, this.fwd.z); }
  teleport(x, z, a) { this.lay(x, z, a); this.settle(); this.sync(); }
  sync() { const p = this.body.translation(), r = this.body.rotation(), l = this.body.linvel(), a = this.body.angvel(); this.pos.set(p.x, p.y, p.z); this.quat.set(r.x, r.y, r.z, r.w); this.vel.set(l.x, l.y, l.z); this.ang.set(a.x, a.y, a.z); this.fwd.set(0, 0, 1).applyQuaternion(this.quat); this.speed = this.vel.length(); this.vlong = this.vel.dot(this.fwd); }
  /** Local point to world. */
  world(x, y, z, out) { return out.set(x, y, z).applyQuaternion(this.quat).add(this.pos); }
  local(p, out) { return out.copy(p).sub(this.pos).applyQuaternion(q.copy(this.quat).invert()); }

  /** Handbrake: always on once nobody is driving and it has nearly stopped. */
  get parked() { return !this.driver && (this.handOn || this.speed < 2.5); }
  /** Forces for one fixed step. */
  force(dt) {
    this.prev.copy(this.pos); this.prevQ.copy(this.quat); this.sync(); const far = this.g.focus.distanceTo(this.pos) > 160;
    if (this.driver) { this.handOn = false; this.wake(); if (this.fallen) this.fallen = 0; } else if (this.speed < 2.5) this.handOn = true;
    if (this.asleep) { if (this.poke || this.speed > 0.35 || !this.body.isSleeping()) this.wake(); else { this.pre = null; return; } } this.poke = false; // anything that touches a parked car sets its springs working again, or gravity would draw it down into the road
    const s = this.spec, h = this.h, M = h.m, c = this.ctl, city = this.g.city, bike = s.bike, parked = this.handOn && !this.driver, me = this.driver?.isPlayer; up.set(0, 1, 0).applyQuaternion(this.quat); fw.copy(this.fwd); rt.set(1, 0, 0).applyQuaternion(this.quat); F.set(0, 0, 0); Tq.set(0, 0, 0);
    const surf = far ? 'road' : city.surface(this.pos.x, this.pos.z), mu0 = h.grip * GRIP[surf] * (1 - 0.2 * this.g.sky.wet) * GRIP0; this.surf = surf;
    const V0 = this.vlong, av = Math.abs(V0), side = this.vel.dot(rt), nw = this.wheels.length, wb = s.zf - s.zr;
    // steering: full lock when parking; at speed only as much as the front tyres can use, plus a little
    const use = Math.atan((wb * mu0 * 12.4) / Math.max(1, V0 * V0)) + 0.075, smax = Math.min(h.lock, use); let want = c.steer * smax;
    if (me && V0 > 6 && !bike) { const beta = Math.atan2(side, V0); if (Math.abs(beta) > 0.09) want = clamp(want + (beta - Math.sign(beta) * 0.09) * 0.75, -h.lock, h.lock); } // the wheels follow the slide, as they do when you let the wheel run through your hands
    this.steer = approach(this.steer, want, dt * (Math.abs(want) < Math.abs(this.steer) || want * this.steer < 0 ? 4.6 : lerp(3.4, 1.9, sat(av / 30)))); this.smax = smax;
    // pedals: a foot takes a moment to press
    const b0 = parked ? 0 : c.brake; this.pedal = b0 > (this.pedal || 0) ? approach(this.pedal || 0, b0, dt * 7) : approach(this.pedal || 0, b0, dt * 12); const thr = this.health <= 0 || this.water > 2.5 || !this.driver ? 0 : c.throttle, rev = V0 < 0.8 && c.brake > 0.05 && !this.holdBrake && !!this.driver && thr < 0.05;
    let drive = 0, brk = 0; // m/s² at the road
    if (thr > 0) { if (V0 < -0.6) brk = h.br * 0.8 * thr; else { const cut = this.shift > 0 ? 0.35 : 1; drive = thr * Math.min(h.a, h.p / Math.max(1, V0)) * cut * (V0 > h.top ? 0 : 1); } } else if (rev) drive = -c.brake * h.a * 0.6 * sat(1 + V0 / (h.top * 0.24)); if (c.brake > 0 && !rev) brk = Math.max(brk, h.br * this.pedal);
    if (bike && c.hand) brk = Math.max(brk, h.br * 0.6); const roll = this.driver ? 0.12 + (thr < 0.04 && !rev && this.engineOn ? 0.55 + 0.5 * this.rpm : 0) : 0.35, drag = (h.p / h.top - 0.14) / (h.top * h.top); this.brk = brk;
    const com = v4.set(0, h.com, (s.zf + s.zr) * 0.2).applyQuaternion(this.quat), rest = 0.3, st = 0.115, k = (M * 13) / nw / st, dampC = 2 * 0.46 * Math.sqrt((k * M) / nw), stuck = parked || (this.speed < 0.6 && ((this.holdBrake && brk > 1) || (me && this.idleHold))); let grounded = 0, slipMax = 0, deep = 9;
    for (const w of this.wheels) {
      v1.set(w.x, s.wheelR + rest - st, w.z).applyQuaternion(this.quat); const px = this.pos.x + v1.x, py = this.pos.y + v1.y, pz = this.pos.z + v1.z, gy = city.ground(px, pz), len = (py - gy) / Math.max(0.35, up.y) - s.wheelR, comp = clamp(rest - len, 0, rest + 0.12); deep = Math.min(deep, rest - len); w.ground = comp > 0 && up.y > 0.25; const vc = (comp - w.comp) / dt; w.comp = comp; if (!w.ground) { w.load = 0; w.slip = damp(w.slip, 0, 6, dt); w.spin += w.rate * dt || 0; continue; } grounded++;
      let N = Math.max(0, k * comp + clamp(vc, -3, 4) * dampC); if (comp > rest) N += k * (comp - rest) * 3; N = Math.min(N, (M * 13 * 6.4) / nw); w.load = N;
      city.normal(px, pz, n); n.lerp(up, 0.35).normalize(); v2.copy(v1).sub(com); // lever from the centre of mass to the wheel
      const cy = v2.y - s.wheelR, vx = this.vel.x + this.ang.y * v2.z - this.ang.z * cy, vz = this.vel.z + this.ang.x * cy - this.ang.y * v2.x;
      const sa = w.front ? this.steer : 0, cs = Math.cos(sa), sn = Math.sin(sa); v3.copy(fw).multiplyScalar(cs).addScaledVector(rt, sn); v3.addScaledVector(n, -v3.dot(n)).normalize(); const lx = n.y * v3.z - n.z * v3.y, ly = n.z * v3.x - n.x * v3.z, lz = n.x * v3.y - n.y * v3.x; // side axis
      const vlo = vx * v3.x + vz * v3.z, vla = vx * lx + vz * lz, Mw = M / nw / dt, mu = mu0 * (w.burst ? 0.55 : 1) * (w.front ? 1 : 1.07), hold = Math.max(1, mu * N); let fl, fo, spin = 0, slide;
      if (stuck) { // standing still: the tyres hold against the slope as well as against any creep
        const g1 = -13 * n.y; fo = -vlo * Mw * 0.8 - (g1 * v3.y * M) / nw; fl = -vla * Mw * 0.8 - (g1 * ly * M) / nw; const t = Math.hypot(fo, fl), lim = hold * 1.25; if (t > lim) { fo *= lim / t; fl *= lim / t; } slide = 0; w.rate = 0;
      } else if ((c.hand && !w.front && !bike) || this.fallen) { // locked: the tyre is dragged along and only resists the way it is going
        const vv = Math.hypot(vlo, vla) + 0.01, f = Math.min(hold * 0.62, vv * Mw * 0.7); fo = (-vlo / vv) * f; fl = (-vla / vv) * f; slide = sat(vv / 6); w.rate = 0;
      } else {
        const al = Math.atan2(vla, Math.abs(vlo) + 0.6), peak = w.front ? 0.125 : 0.115, x = Math.abs(al) / peak, curve = x < 1 ? x * (1.5 - 0.5 * x * x) : Math.max(0.84, 1 - (x - 1) * 0.045); slide = smooth(1.5, 4.2, x) * sat(av / 4);
        fl = -Math.sign(vla) * Math.min(hold * curve, Math.abs(vla) * Mw * 0.62); const share = nw === 2 ? (w.front ? 0 : 1) : w.front ? h.fwd * 0.5 : (1 - h.fwd) * 0.5, bias = nw === 2 ? (w.front ? 0.62 : 0.38) : w.front ? 0.31 : 0.19;
        fo = drive * M * share; const bf = Math.min((brk + roll) * M * (brk > 0.3 ? bias : 1 / nw), Math.abs(vlo) * Mw); fo -= Math.sign(vlo) * bf;
        const most = hold * 0.94, req = Math.abs(fo); if (req > most) { if (drive && !brk) spin = sat((req - most) / most + 0.25); fo = Math.sign(fo) * most; } // the brakes stop short of locking, so you can still steer
        const left = Math.sqrt(Math.max(0, 1 - (fo * fo) / (hold * hold))); fl = Math.sign(fl) * Math.min(Math.abs(fl), hold * Math.max(left, drive && !brk ? 0.74 : 0.5)); w.rate = (vlo + spin * 8 * Math.sign(fo || 1)) / s.wheelR; if (brk > h.br * 0.8 && req > most) slide = Math.max(slide, 0.22);
      }
      w.slip = damp(w.slip, Math.max(slide, spin * (av < 22 ? 0.9 : 0.35)), 14, dt); slipMax = Math.max(slipMax, w.slip); w.spin += w.rate * dt;
      v2.set(n.x * N + v3.x * fo + lx * fl, n.y * N + v3.y * fo + ly * fl, n.z * N + v3.z * fo + lz * fl); F.add(v2); // forces act a little above the road, which keeps cars from tipping too easily
      v1.sub(com); v1.addScaledVector(up, -(s.wheelR * 0.62 + (bike ? 0.12 : 0.02))); Tq.add(v3.crossVectors(v1, v2));
    }
    if (deep > 0.34 && up.y > 0.7) { const t = this.body.translation(), l = this.body.linvel(); this.body.setTranslation({ x: t.x, y: t.y + Math.min(0.12, deep - 0.3), z: t.z }, true); if (l.y < 0) this.body.setLinvel({ x: l.x, y: 0, z: l.z }, true); } // every wheel pressed past its stop: the car is in the ground, so put it back on top
    this.grounded = grounded; this.slip = slipMax; const sp = this.speed; F.addScaledVector(this.vel, -sp * M * drag); if (grounded > nw / 2) F.addScaledVector(up, -sp * sp * M * 0.0011);
    // stability: a touch of yaw damping, and help catching a slide that was not asked for
    const yaw = this.ang.dot(up); let help = grounded ? lerp(0.25, 1.0, sat(av / 40)) : 0.6; if (c.hand) help *= 0.3; else if (grounded && V0 > 3.5 && !bike) { const beta = Math.atan2(side, V0), over = Math.abs(beta) - 0.16; if (over > 0) { Tq.addScaledVector(up, Math.sign(beta) * Math.min(over, 0.7) * this.iy * 9); help += 0.9; } } Tq.addScaledVector(up, -yaw * this.iy * help * 0.5);
    if (bike) this.balance(dt, yaw, grounded);
    else if (!grounded && up.y > -0.2 && !this.flies) { v2.crossVectors(up, v1.set(0, 1, 0)); Tq.addScaledVector(v2, M * 3.2); Tq.addScaledVector(this.ang, -M * 0.5); if (me) Tq.addScaledVector(rt, (c.throttle - c.brake) * -M * 0.7); }
    if (up.y < 0.3 && sp < 2.5) { this.upside += dt; if (me && this.upside > 1.2) Tq.addScaledVector(fw, -c.steer * M * 9); } else this.upside = 0;
    // water
    const wl = -0.15 + Math.sin(this.t * 1.1) * 0.05; if (this.pos.y < wl && city.surface(this.pos.x, this.pos.z) === 'water') { const depth = sat((wl - this.pos.y) / 1.1); if (this.water === 0) this.g.fx.splash(this.pos, 2.2); this.water += dt; const float = this.water < 5 ? 1.25 : 0.72; F.y += M * 13 * depth * float; F.addScaledVector(this.vel, -M * 1.7 * depth); Tq.addScaledVector(this.ang, -M * 1.6 * depth); if (this.water > 1.2) this.engineOn = false; if (this.water > 5 && this.health > 0) this.health = 0; } else if (this.water > 0 && this.water < 5) this.water = 0;
    this.aL = F.dot(fw) / M; this.aS = F.dot(rt) / M; this.body.applyImpulse({ x: F.x * dt, y: F.y * dt, z: F.z * dt }, true); this.body.applyTorqueImpulse({ x: Tq.x * dt, y: Tq.y * dt, z: Tq.z * dt }, true); (this.pre ??= V()).set(this.vel.x + (F.x / M) * dt, this.vel.y + (F.y / M - 13) * dt, this.vel.z + (F.z / M) * dt);
    if (parked && grounded >= nw - 1 && this.speed < 0.12 && this.ang.lengthSq() < 0.004) { this.idleT += dt; if (this.idleT > 0.4) { this.asleep = true; this.body.sleep(); } } else this.idleT = 0;
    // knock over street furniture
    if (sp > 0.8 && !far) city.props.near(this.pos.x, this.pos.z, s.L / 2 + 1.2, (it) => { const k2 = city.props.kinds[it.kind], dx = it.x - this.pos.x, dz = it.z - this.pos.z, lz = dx * fw.x + dz * fw.z, lxx = dx * rt.x + dz * rt.z, lead = sp * dt * 1.6; if (Math.abs(lz) < s.L / 2 + k2.r + lead && Math.abs(lxx) < s.W / 2 + k2.r * 0.8 && Math.abs(this.pos.y - it.y) < 2 && (sp > k2.brk || !it.col)) { this.g.physics.knock(it, this.vel); const loss = clamp(k2.mass / M, 0, 0.32) * (k2.mass > 60 ? 2.2 : 0.8); this.body.applyImpulse({ x: -this.vel.x * M * loss, y: 0, z: -this.vel.z * M * loss }, true); if (k2.mass > 40) this.damage(k2.mass * 0.35, null); if (this.driver?.isPlayer) this.g.bus.emit('propHit', it); } });
  }
  /** A bike's gyros: the frame is held upright in the physics, and leans into the corner on screen. */
  balance(dt, yaw, grounded) {
    const roll = Math.asin(clamp(rt.y, -1, 1)), rr = this.ang.dot(fw), pr = this.ang.dot(rt); Tq.addScaledVector(fw, -(roll * 420 + rr * 40) * this.iz); Tq.addScaledVector(rt, -pr * this.iy * (grounded ? 1.5 : 3)); if (!grounded) Tq.addScaledVector(rt, Math.asin(clamp(fw.y, -1, 1)) * this.iy * 5); void dt; void yaw;
  }
  /** After the solver has run: work out how hard we just hit something. */
  after(dt) {
    if (!this.pre || this.asleep) return; const l = this.body.linvel(); v1.set(l.x, l.y, l.z).sub(this.pre); v1.y *= 0.35; const dv = v1.length(); this.sync(); if (dv < 1.6) return; const dir = v1.multiplyScalar(1 / dv); // impulse direction on the car
    const lp = v2.copy(dir).negate().applyQuaternion(q.copy(this.quat).invert()), s = this.spec, tx = lp.x ? s.W / 2 / Math.abs(lp.x) : 1e9, tz = lp.z ? s.L / 2 / Math.abs(lp.z) : 1e9, t = Math.min(tx, tz), hit = V().set(lp.x * t, 0.62, lp.z * t); this.crash(dv, hit, V().copy(lp).negate(), this.touching());
  }
  /** What we are pressed against, where, and how wide the contact is. */
  touching() {
    const w = this.g.physics.world, L = []; for (const c of this.cols) w.contactPairsWith(c, (o) => { if (o.shape.type === 7) return; w.contactPair(c, o, (m, flip) => { const k = m.numSolverContacts(); if (!k) return; const nn = m.normal(), s = flip ? 1 : -1; for (let i = 0; i < k; i++) { const p = m.solverContactPoint(i); if (p) L.push({ o, x: p.x, y: p.y, z: p.z, nx: nn.x * s, ny: nn.y * s, nz: nn.z * s, f: Math.max(0.01, m.contactImpulse(Math.min(i, m.numContacts() - 1)) || 0) }); } }); });
    if (!L.length) return null; const sum = new Map(); for (const p of L) sum.set(p.o, (sum.get(p.o) || 0) + p.f); let o = null; for (const [k, v] of sum) if (!o || v > sum.get(o)) o = k; const r = { p: V(), n: V(), o, solid: o.solid || null, car: o.vehicle || null, wide: 0 }; let W = 0; for (const p of L) if (p.o === o) { r.p.x += p.x * p.f; r.p.y += p.y * p.f; r.p.z += p.z * p.f; r.n.x += p.nx * p.f; r.n.y += p.ny * p.f; r.n.z += p.nz * p.f; W += p.f; } r.p.multiplyScalar(1 / W); r.n.normalize(); for (const p of L) if (p.o === o) r.wide = Math.max(r.wide, Math.hypot(p.x - r.p.x, p.z - r.p.z)); return r;
  }
  crash(dv, hit, inward, on = null) {
    if (on) { const l = this.local(on.p, V()); hit.set(l.x, clamp(l.y, 0.25, this.spec.H), l.z); } const wp = this.world(hit.x, hit.y, hit.z, V()), now = this.g.time; if (now - (this.lastCrash || 0) > 0.12) { this.g.audio?.impact(wp, sat(dv / 12), 'car'); if (dv > 3) this.g.fx.sparks(wp, Math.min(26, dv * 2.4)); if (dv > 6) this.g.fx.glass(wp, 10); this.lastCrash = now; shed(this, wp, dv); if (on && !on.car && Math.abs(on.n.y) < 0.5) this.mark(on, dv); }
    this.damage(Math.max(0, dv - 2.2) * 22 * (this.driver?.isPlayer ? 0.34 : 0.8) * (this.mission ? 0.6 : 1), hit); if (dv > 2.2 && now - (this.lastDent || 0) > 0.08) { this.lastDent = now; hurtCar(this, hit, inward, dv, on ? on.wide * 0.8 : 0.1); }
    // a parked car is asleep and does not feel the blow itself, so it is told
    if (on?.car && !on.car.pre && !on.car.gone && !on.told) { const o = on.car, k = Math.min(1.5, this.h.m / o.h.m), at = o.local(on.p, V()), d = V().copy(inward).applyQuaternion(this.quat).negate().applyQuaternion(q.copy(o.quat).invert()); d.y *= 0.3; o.wake(); o.crash(dv * k, at, d.normalize(), { ...on, n: on.n.clone().negate(), car: this, solid: null, told: true }); }
    this.g.onCrash(this, dv, wp, on?.car || null); if (this.spec.bike && this.driver && dv > 5.2) this.spill(dv, inward);
  }
  /** A bike goes down and its rider goes over the bars. */
  spill(dv, inward) { const d = this.driver, v = V().copy(this.pre || this.vel).multiplyScalar(0.72); v.y = 1.6 + Math.min(3, dv * 0.22); this.fallen = Math.sign(inward.x || this.lean || 1) || 1; this.ctl.throttle = this.ctl.steer = 0; if (d.isPlayer) d.thrown(this, v, dv); else this.g.traffic.unseat(this, v); this.engineOn = false; }
  /** Leave a mark on whatever wall it was. */
  mark(on, dv) {
    const g = this.g, wall = on.solid; if (!wall || wall.kind === 'glass' || wall.kind === 'door' || wall.kind === 'post' || wall.kind === 'rail') return; const n = v3.copy(on.n).setY(0).normalize(), pre = this.pre || this.vel; if (n.dot(v4.copy(this.pos).sub(on.p)) < 0) n.negate(); const p = v4.copy(on.p); p.y = Math.max(g.city.ground(p.x + n.x * 0.4, p.z + n.z * 0.4) + 0.35, Math.min(p.y, this.pos.y + 0.75)); const slide = Math.abs(pre.x * n.z - pre.z * n.x);
    const tin = wall.tin || wall.kind === 'container' || wall.kind === 'ship' || wall.kind === 'scrap'; scarWall(g, p, n, dv, { along: clamp(slide * 0.14 + on.wide * 1.2, 0, 3.2), paint: this.paint, soft: !!this.spec.bike }); rubble(g, p, n, dv, tin ? 'metal' : wall.kind === 'stall' || wall.kind === 'groyne' ? 'wood' : 'stone');
  }
  /** Someone went over the bonnet. */
  struck(speed) { if (speed > 7 && this.vlong > 5) starGlass(this, rand(-0.45, 0.45), this.spec.H * rand(0.68, 0.8), clamp(speed * 0.022, 0.15, 0.45)); }
  repair(paint) { this.health = 1000; this.burn = 0; this.wheels.forEach((w) => (w.burst = false)); this.dirt = 0; mendCar(this); if (paint != null) { this.paint = paint; this.vis.u.uPaint.value.set(paint); } }
  damage(n2, hit, by = null) { if (this.dead || this.god) return; this.health -= n2; if (by) this.lastBy = by; if (hit && n2 > 90 && Math.random() < 0.3) { const w = this.wheels[this.spec.bike ? (hit.z > 0 ? 0 : 1) : (hit.z > 0 ? 0 : 2) + (hit.x > 0 ? 0 : 1)]; if (n2 > 220) w.burst = true; } if (this.health < 130 && !this.burn) { this.burn = 0.01; if (this.driver?.isPlayer) this.g.hud.toast('She’s on fire. Get out!'); } }
  explode() { if (this.dead) return; this.dead = true; this.health = -1; this.engineOn = false; this.g.explode(V().copy(this.pos).setY(this.pos.y + 0.6), 7.5, 'car', this); this.vis.u.uBurnt.value = 1; this.vis.glass.visible = false; this.body.applyImpulse({ x: rand(-1, 1) * this.h.m, y: this.h.m * 6.5, z: rand(-1, 1) * this.h.m }, true); this.body.applyTorqueImpulse({ x: rand(-1, 1) * this.h.m * 2.5, y: rand(-1, 1) * this.h.m, z: rand(-1, 1) * this.h.m * 2.5 }, true); hurtCar(this, { x: rand(-0.3, 0.3), y: this.spec.H, z: 0.1 }, { x: 0, y: -1, z: 0 }, 14, 0.5); hurtCar(this, { x: rand(-0.4, 0.4), y: 0.6, z: this.spec.L / 2 }, { x: 0, y: 0, z: -1 }, 11, 0.4); hurtCar(this, { x: rand(-0.4, 0.4), y: 0.6, z: -this.spec.L / 2 }, { x: 0, y: 0, z: 1 }, 9, 0.4); this.g.onVehicleDestroyed(this); }

  /** Full model close by, a light one further off. */
  detail(near) { if (near === this.near) return; this.near = near; const v = this.vis; v.body.geometry = near ? this.dentGeo || v.geo.body : farCar(this); v.glass.visible = near && !this.dead && !this.spec.bike; for (const k in v.fold) v.fold[k].visible = near; if (v.fork) v.fork.visible = near; this.wheelSet = null; }
  /** Visual update, once per rendered frame. */
  render(dt, alpha) {
    const g = this.vis.group, s = this.spec, L = this.lights; g.position.lerpVectors(this.prev, this.pos, alpha); g.quaternion.slerpQuaternions(this.prevQ, this.quat, alpha); this.t += dt; if (this.doors && dt) swing(this, Math.min(dt, 0.05)); const camD = this.g.camera.position.distanceTo(g.position); g.visible = camD < 420; if (!g.visible) return; const me = this.driver?.isPlayer, lod = this.g.quality.low ? 24 : 42; if (me || camD < lod * 0.94) this.detail(true); else if (camD > lod || this.near === undefined) this.detail(false);
    const ws = !this.near ? 'far' : Math.abs(this.vlong) > (this.wheelSet === 'fast' ? 10 : 12) ? 'fast' : 'body'; if (ws !== this.wheelSet) { this.wheelSet = ws; for (const w of this.vis.wheels) w.spin.geometry = this.vis.rims[ws] || this.vis.rims.body; }
    if (dt > 0) this.rock(Math.min(dt, 0.04)); if (s.bike) this.tilt(dt, g);
    this.wheels.forEach((w, i) => { const v = this.vis.wheels[i]; v.hub.position.y = damp(v.hub.position.y, s.wheelR + (s.bike ? 0 : clamp(w.comp - 0.115, -0.13, 0.1)) - (w.burst ? 0.05 : 0), 30, dt); if (w.front && !s.bike) v.hub.rotation.y = this.steer + (w.bent ? w.bent.toe : 0); if (w.bent) { if (!w.front) v.hub.rotation.y = w.bent.toe; v.hub.rotation.z = w.bent.camber; } v.spin.rotation.x = w.spin * 1; });
    const night = this.g.sky.night > 0.35 || this.g.sky.rain > 0.5, on = this.driver && !this.dead && this.health > 0; L.head = damp(L.head, on && night ? 1 : on ? 0.1 : 0, 10, dt); L.brake = on && (this.ctl.brake > 0.1 && this.vlong > 0.4) ? 1 : on && night ? 0.28 : 0; L.rev = on && this.vlong < -0.4 ? 1 : 0; const bl = Math.sin(this.t * 9) > 0 ? 1 : 0, a = this.vis.u.uLightsA.value, b = this.vis.u.uLightsB.value; a.set(L.head * 1.6, L.brake * 1.5, (L.ind > 0 && on) || (L.haz && !this.dead) ? bl : 0, (L.ind < 0 && on) || (L.haz && !this.dead) ? bl : 0); const sn = L.siren && !this.dead, f = Math.sin(this.t * 17); b.set(L.rev * 0.7, sn && f > -0.2 ? 2.6 : 0, sn && f < 0.2 ? 2.6 : 0, this.id === 'taxi' ? (on && !this.fare ? 0.7 : 0.05) : 0.7 * this.g.sky.night);
    this.vis.u.uDirt.value = this.dirt; if (this.speed > 6 && (this.surf === 'grass' || this.surf === 'sand')) this.dirt = Math.min(1, this.dirt + dt * 0.02);
    if (this.dead || this.health < 380) { this.smokeT = (this.smokeT || 0) - dt; if (this.smokeT < 0 && camD < 130 && (!this.dead || this.t < (this.deadT ??= this.t + 25))) { this.smokeT = 0.09; this.world(0, this.spec.sill + 0.75, this.dead ? 0 : s.L / 2 - 0.7, v1); this.g.fx.smoke(v1, this.dead || this.health < 160 ? 0.08 : 0.35, this.dead ? 1.5 : 0.8, this.vel); if (this.burn > 0 || (this.dead && this.t < this.deadT - 8)) this.g.fx.fire(v1, this.dead ? 1.1 : 0.6); } }
  }
  /** A bike leans until gravity balances the corner; parked it rests on its stand, dropped it lies on its side. */
  tilt(dt, g) {
    const s = this.spec, yaw = this.ang.y, want = this.fallen ? this.fallen * -1.2 : this.driver ? clamp(-Math.atan((this.vlong * yaw) / 12.2) - this.steer * 0.12 * sat(1 - this.speed / 6), -0.92, 0.92) : -0.2; this.lean = damp(this.lean, want, this.fallen ? 5 : this.driver ? 8 : 4, dt || 0.001); if (!dt) this.lean = want; g.quaternion.multiply(q.setFromAxisAngle(v1.set(0, 0, 1), this.lean)); g.position.y += Math.abs(Math.sin(this.lean)) * (this.fallen ? 0.17 : s.wheelW * 0.5); if (this.vis.stand) this.vis.stand.visible = !!this.near && !this.driver && !this.fallen; if (this.vis.turn) this.vis.turn.rotation.y = this.driver ? this.steer * 1.05 : this.fallen ? 0.35 : 0.32; if (this.fallen && this.speed > 3 && Math.random() < dt * 30) this.g.fx.sparks(this.world(0, 0.12, 0, v1), 3);
  }
  /** The body leans and dives on its springs. Looks only: the physics keeps its own, stiffer, suspension. */
  rock(dt) {
    const k = this.rk ??= { p: 0, pv: 0, r: 0, rv: 0 }, soft = SOFT[this.id] ?? 1, on = this.grounded > 1 ? 1 : 0, tp = clamp(-(this.aL || 0), -14, 17) * 0.0029 * soft * on, tr = this.spec.bike ? 0 : clamp(this.aS || 0, -18, 18) * 0.0031 * soft * on, w = 95 / (0.6 + soft * 0.4), c = 8.5; k.pv += ((tp - k.p) * w - k.pv * c) * dt; k.rv += ((tr - k.r) * w - k.rv * c) * dt; k.p = clamp(k.p + k.pv * dt, -0.09, 0.09); k.r = clamp(k.r + k.rv * dt, -0.11, 0.11);
    const cab = this.vis.cab, h = 0.38; if (!cab) return; if (this.engineOn && this.near) { const j = Math.sin(this.t * 71) * 0.00035 * (1 + this.rpm); cab.rotation.set(k.p, 0, k.r + j); } else cab.rotation.set(k.p, 0, k.r); cab.position.set(Math.sin(k.r) * h, 0, -Math.sin(k.p) * h);
  }
  tick(dt) { if (this.burn > 0 && !this.dead) { this.burn += dt; this.health -= dt * 9; if (this.burn > 10 || this.health < -60) this.explode(); } if (this.health <= 0 && !this.dead && this.water <= 0 && !this.burn) this.burn = 0.01; if (this.driver && !this.engineOn && this.health > 0 && this.water < 1) this.engineOn = true; const av = Math.abs(this.vlong), top = this.h.top, gears = [0, 0.16, 0.32, 0.5, 0.72, 1.02], fr = av / top; while (this.gear < 5 && fr > gears[this.gear]) { this.gear++; this.shift = 0.14; } while (this.gear > 1 && fr < gears[this.gear - 1] * 0.82) this.gear--; const lo = gears[this.gear - 1] * 0.55, r = sat((fr - lo) / (gears[this.gear] - lo)); this.shift = Math.max(0, (this.shift || 0) - dt); this.rpm = damp(this.rpm, this.engineOn ? clamp(0.18 + r * 0.78 + (this.slip > 0.3 && this.ctl.throttle ? 0.15 : 0) - (this.shift > 0 ? 0.2 : 0), 0.15, 1.05) : 0, 9, dt); }
  remove() { if (this.gone) return; this.gone = true; if (this.doors) dropDoors(this); this.rider?.dispose(); this.rider = null; this.g.physics.world.removeRigidBody(this.body); this.vis.group.removeFromParent(); this.vis.mat.dispose(); dropCar(this); const l = this.g.vehicles, i = l.indexOf(this); if (i >= 0) l.splice(i, 1); }
  /** Where to stand to get in: the right-hand door. */
  doorPoint(out, side = -1) { const s = this.spec; if (s.bike) return this.world(side * 0.68, 0.1, -0.12, out); return this.world(side * (s.W / 2 + 0.55), 0.2, s.door - 0.1, out); }
  /** Oriented footprint test with margin. */
  contains(x, z, m = 0) { const dx = x - this.pos.x, dz = z - this.pos.z, fx = this.fwd.x, fz = this.fwd.z, l = Math.hypot(fx, fz) || 1, lz = (dx * fx + dz * fz) / l, lx = (dx * fz - dz * fx) / l; return Math.abs(lz) < this.spec.L / 2 + m && Math.abs(lx) < this.spec.W / 2 + m ? { lx, lz } : null; }
}

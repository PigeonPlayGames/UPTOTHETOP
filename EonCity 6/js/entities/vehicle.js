// entities/vehicle.js — the Vehicle class: driving physics, damage, visuals
// Code moved verbatim from the single-file EonCity.html (former section 03_actors)
import * as THREE from 'three';
import { hooks } from '../core/hooks.js';
import { V3, clamp, dist2, lerp, pick, rand } from '../core/utils.js';
import { game } from '../core/state.js';
import { HQ, camera, scene } from '../core/renderer.js';
import { buzz, rumble } from '../core/input.js';
import { SFX } from '../audio/sfx.js';
import { lambert, mergeGeos } from '../world/batches.js';
import { blockAt, colBox, collideCircle, groundAt, knockLamp } from '../world/city.js';
import { fxDust, fxExplosion, fxSparks, glow, removeObj, smoke } from '../core/particles.js';
import { CAR_TYPES } from '../data/vehicles.js';

const carGeoCache = {};
function carGeos(type) {
  if (carGeoCache[type]) return carGeoCache[type];
  const t = CAR_TYPES[type], L = t.L, W = t.W, H = t.H, y0 = 0.3;
  const paint = [], trim = [], head = [], tail = [];
  const GL = 0x18222c, BLK = 0x151515;
  let roofY;
  if (t.van) {
    paint.push(colBox(W, H, L * 0.68, 0, y0 + H / 2, -L * 0.16, 0xffffff));
    paint.push(colBox(W, H * 0.86, L * 0.32, 0, y0 + H * 0.43, L * 0.34, 0xffffff));
    trim.push(colBox(W * 0.9, H * 0.34, 0.05, 0, y0 + H * 0.6, L * 0.5 + 0.005, GL));
    trim.push(colBox(W + 0.02, H * 0.3, L * 0.2, 0, y0 + H * 0.6, L * 0.36, GL));
    roofY = y0 + H;
    if (t.police) { trim.push(colBox(W + 0.02, 0.25, L * 0.6, 0, y0 + H * 0.35, -L * 0.15, 0xdddddd)); }
  } else {
    paint.push(colBox(W, H, L, 0, y0 + H / 2, 0, 0xffffff));
    paint.push(colBox(W * 0.94, 0.12, L * 0.3, 0, y0 + H + 0.02, L * 0.28, 0xffffff));
    trim.push(colBox(W * 0.86, t.cabH, t.cabL, 0, y0 + H + t.cabH / 2, t.cabZ, GL));
    paint.push(colBox(W * 0.82, 0.07, t.cabL * 0.84, 0, y0 + H + t.cabH, t.cabZ - 0.05, 0xffffff));
    roofY = y0 + H + t.cabH;
    if (t.stripes) { trim.push(colBox(0.32, 0.02, L * 0.4, 0, y0 + H + 0.09, L * 0.3, 0xf2f2f2)); trim.push(colBox(0.32, 0.02, t.cabL * 0.8, 0, roofY + 0.04, t.cabZ, 0xf2f2f2)); }
    if (t.spoiler) { paint.push(colBox(W * 0.9, 0.06, 0.42, 0, y0 + H + 0.36, -L / 2 + 0.25, 0xffffff)); trim.push(colBox(0.08, 0.34, 0.1, -0.6, y0 + H + 0.17, -L / 2 + 0.25, BLK)); trim.push(colBox(0.08, 0.34, 0.1, 0.6, y0 + H + 0.17, -L / 2 + 0.25, BLK)); }
    if (t.taxi) trim.push(colBox(0.7, 0.22, 0.3, 0, roofY + 0.12, t.cabZ, 0xfff4b0));
    if (t.police) trim.push(colBox(W + 0.02, H * 0.62, L * 0.42, 0, y0 + H * 0.45, -0.1, 0xf2f2f2));
  }
  trim.push(colBox(W + 0.04, 0.22, 0.22, 0, y0 + 0.1, L / 2, BLK));
  trim.push(colBox(W + 0.04, 0.22, 0.22, 0, y0 + 0.1, -L / 2, BLK));
  trim.push(colBox(W * 0.46, 0.15, 0.04, 0, y0 + H * 0.55, L / 2 + 0.01, 0x333333));
  const hy = y0 + (t.van ? H * 0.3 : H * 0.62);
  head.push(colBox(0.4, 0.14, 0.06, -W * 0.32, hy, L / 2 + 0.015, 0xffffff), colBox(0.4, 0.14, 0.06, W * 0.32, hy, L / 2 + 0.015, 0xffffff));
  const ty = y0 + H * (t.van ? 0.5 : 0.65);
  tail.push(colBox(0.38, 0.14, 0.06, -W * 0.33, ty, -L / 2 - 0.015, 0xffffff), colBox(0.38, 0.14, 0.06, W * 0.33, ty, -L / 2 - 0.015, 0xffffff));
  const out = { paint: mergeGeos(paint), trim: mergeGeos(trim), head: mergeGeos(head), tail: mergeGeos(tail), roofY };
  carGeoCache[type] = out; return out;
}
const trimMat = new THREE.MeshLambertMaterial({ vertexColors: true });
const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2cc, emissiveIntensity: 0.4 });
const tailMat = new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff1a1a, emissiveIntensity: 0.4 });
const wreckMat = new THREE.MeshLambertMaterial({ color: 0x1f1c1a });
const paintCache = new Map();
const paintMat = c => { let m = paintCache.get(c); if (!m) { m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.38, metalness: 0.2 }); paintCache.set(c, m); } return m; };
const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.3, 14).rotateZ(Math.PI / 2);
const hubGeo = new THREE.BoxGeometry(0.32, 0.2, 0.2);
const wheelMat = new THREE.MeshLambertMaterial({ color: 0x141414 });
const barGeo = new THREE.BoxGeometry(0.5, 0.14, 0.26);
const barRed = new THREE.MeshBasicMaterial({ color: 0xff1a1a, toneMapped: false }), barBlue = new THREE.MeshBasicMaterial({ color: 0x1a5cff, toneMapped: false }), barOff = new THREE.MeshLambertMaterial({ color: 0x333344 });
const vehicles = [];
class Vehicle {
  constructor(type, x, z, heading, color) {
    const t = this.t = CAR_TYPES[type]; this.type = type;
    this.color = color !== undefined ? color : pick(t.colors);
    this.pos = new V3(x, groundAt(x, z), z); this.heading = heading; this.vel = new THREE.Vector2();
    this.vF = 0; this.vR = 0; this.air = false; this.vy = 0; this.gvy = 0; this.airT = 0; this.pitch = 0; this.rampRef = null; this.steer = 0; this.throttle = 0; this.brake = 0; this.handbrake = false;
    this.health = t.hp; this.dead = false; this.burnT = 0; this.driver = null; this.ai = null;
    this.r = t.W * 0.56; this.cOff = t.L * 0.26; this.mass = t.mass;
    this.siren = false; this.copsInside = 0; this.persistent = false; this.wreckT = 0; this.bump = 0; this.idleT = 0;
    const root = this.mesh = new THREE.Group(), body = this.body = new THREE.Group(); root.add(body);
    const gp = t.glb && hooks.glbParts[type];
    if (gp) {
      // imported model: textured body + separate wheels that spin and steer
      this.glb = true; this.wheelR = gp.wheelR;
      this.paint = new THREE.Mesh(gp.body, hooks.glbMat(type, this.color)); this.paint.castShadow = HQ(); this.paint.receiveShadow = HQ(); body.add(this.paint);
      this.headM = new THREE.Object3D(); this.tailM = new THREE.Object3D();
      this.wheels = [];
      for (const w of gp.wheels) {
        const piv = new THREE.Group(); piv.position.copy(w.pos);
        const tire = new THREE.Mesh(w.tire, this.paint.material); tire.castShadow = HQ(); piv.add(tire);
        if (w.hub) piv.add(new THREE.Mesh(w.hub, this.paint.material));
        root.add(piv); this.wheels.push({ piv, w: tire, front: w.front });
      }
      root.position.copy(this.pos); root.rotation.y = heading;
      scene.add(root); vehicles.push(this);
      return;
    }
    if (hooks.buildCarBody(this, type, body, root)) { root.position.copy(this.pos); root.rotation.y = heading; scene.add(root); vehicles.push(this); return; }
    const g = carGeos(type);
    this.paint = new THREE.Mesh(g.paint, paintMat(this.color)); this.paint.castShadow = HQ();
    const trim = new THREE.Mesh(g.trim, trimMat); trim.castShadow = HQ();
    this.headM = new THREE.Mesh(g.head, headMat); this.tailM = new THREE.Mesh(g.tail, tailMat);
    body.add(this.paint, trim, this.headM, this.tailM);
    if (t.police) {
      this.barA = new THREE.Mesh(barGeo, barOff); this.barB = new THREE.Mesh(barGeo, barOff);
      this.barA.position.set(-0.3, g.roofY + 0.08, t.van ? 0.6 : t.cabZ); this.barB.position.set(0.3, g.roofY + 0.08, t.van ? 0.6 : t.cabZ);
      body.add(this.barA, this.barB);
    }
    this.wheels = [];
    const wx = t.W / 2 - 0.12, wz = t.L / 2 - 0.9;
    for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
      const piv = new THREE.Group(); piv.position.set(sx * wx, 0.36, sz * wz);
      const w = new THREE.Mesh(wheelGeo, wheelMat); const hub = new THREE.Mesh(hubGeo, lambert(0x9a9a9a)); hub.position.x = sx * 0.04; w.add(hub);
      piv.add(w); root.add(piv); this.wheels.push({ piv, w, front: sz > 0 });
    }
    root.position.copy(this.pos); root.rotation.y = heading;
    scene.add(root); vehicles.push(this);
  }
  get speed() { return this.vel.length(); }
  fwd() { return [Math.sin(this.heading), Math.cos(this.heading)]; }
  damage(n, byPlayer) {
    if (this.dead) return;
    this.health -= n;
    if (byPlayer) this.lastHitByPlayer = game.elapsed;
    if (this.health <= -60) this.explode();
    else if (this.health <= 0) { this.health = 0.01; this.burnT = Math.max(this.burnT, 2); }
  }
  explode() {
    if (this.dead) return;
    this.dead = true; this.health = 0; this.siren = false;
    this.paint.material = wreckMat; this.headM.visible = this.tailM.visible = false; if (this.glassM) this.glassM.material = wreckMat;
    if (this.glb) for (const w of this.wheels) w.piv.children.forEach(m => m.material = wreckMat);
    if (this.barA) { this.barA.material = this.barB.material = barOff; }
    this.vel.multiplyScalar(0.3);
    fxExplosion(this.pos.x, this.pos.y + 0.8, this.pos.z);
    SFX.boom(camera.position.distanceTo(this.pos));
    hooks.camShake(clamp(1.4 - camera.position.distanceTo(this.pos) / 40, 0, 1.2));
    hooks.onExplosion(this);
    this.wreckT = 0;
  }
  physics(dt) {
    const t = this.t, h = this.heading, fx = Math.sin(h), fz = Math.cos(h), rx = -fz, rz = fx;
    let vF = this.vel.x * fx + this.vel.y * fz, vR = this.vel.x * rx + this.vel.y * rz;
    const alive = !this.dead, air = this.air, wf = this.water ? (this.drowned ? 0 : 0.15) : this.shallow ? 0.6 : 1;
    if (alive && !air) {
      if (this.throttle > 0) {
        if (vF < -0.5) vF += this.throttle * wf * t.acc * 1.8 * dt;
        else vF += this.throttle * wf * t.acc * (1 - Math.pow(clamp(vF / t.max, 0, 1), 2)) * dt;
      }
      if (this.brake > 0) {
        if (vF > 0.5) vF -= this.brake * t.acc * 2.2 * dt;
        else if (this.rev) vF -= this.brake * t.acc * 0.7 * (1 - clamp(-vF / 13, 0, 1)) * dt;
        else vF -= Math.sign(vF) * Math.min(Math.abs(vF), this.brake * t.acc * 2 * dt);
      }
    }
    const coast = (this.throttle === 0 && this.brake === 0) || !alive;
    const surf = air ? null : hooks.carSurface(this);
    if (!air && this.pitch && !(coast && alive && Math.abs(vF) < 1.5)) vF -= 9.8 * Math.sin(this.pitch) * dt;     // hills: slow uphill, speed up downhill (parked cars hold)
    vF -= vF * (air ? 0.02 : 0.22 + (coast ? 0.45 : 0) + (surf ? surf.drag : 0)) * dt;
    if (coast && !air && Math.abs(vF) < 0.3) vF *= 0.9;
    if ((this.handbrake || !alive) && !air) vF -= Math.sign(vF) * Math.min(Math.abs(vF), (alive ? 9 : 6) * dt);
    const sf = clamp(vF / 6, -1, 1) * (1 - 0.42 * clamp(Math.abs(vF) / t.max, 0, 1));
    const turn = (alive && !air ? this.steer : 0) * t.turn * sf * (this.handbrake ? 1.5 : 1) * (this.water ? 0.35 : 1);
    const grip = (this.handbrake ? 1.1 : alive ? t.grip * (1 - 0.2 * hooks.weather.wet) : 3) * (surf ? surf.grip : 1);
    const keep = air ? 1 : Math.exp(-grip * dt), lost = vR * (1 - keep);
    vR *= keep;
    if (Math.abs(vF) > 1 && Math.abs(vF) < t.max) vF += Math.sign(vF) * Math.abs(lost) * 0.55;
    this.vel.set(fx * vF + rx * vR, fz * vF + rz * vR);
    hooks.vehicleWaterDrag(this, dt);
    this.heading -= turn * dt;
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.y * dt;
    this.vF = vF; this.vR = vR;
    // static collisions, two circles along the body
    for (const s of [1, -1]) {
      _cp.set(this.pos.x + fx * this.cOff * s, 0, this.pos.z + fz * this.cOff * s);
      const ox = _cp.x, oz = _cp.z;
      hooks.setWATER_OK(this === hooks.player.car || !!this.water || !!this.shallow);
      const hit = collideCircle(_cp, this.r, 0.5, false); hooks.setWATER_OK(false);
      if (hit) {
        this.pos.x += _cp.x - ox; this.pos.z += _cp.z - oz;
        const vn = this.vel.x * hit.nx + this.vel.y * hit.nz;
        if (vn < 0) {
          this.vel.x -= hit.nx * vn * 1.25; this.vel.y -= hit.nz * vn * 1.25; this.vel.multiplyScalar(0.9);
          const imp = -vn; if (air) this.airHit = true;
          if (imp > 6) {
            this.damage((imp - 6) * 2.0 * (this === hooks.player.car ? 0.55 : 1));
            if (imp > 7) { fxSparks(_cp.x - hit.nx * this.r, 0.6, _cp.z - hit.nz * this.r, 8); this.heading += (Math.random() - 0.5) * 0.15; }
            if (this === hooks.player.car) { SFX.thud(imp / 20); hooks.camShake(clamp(imp / 30, 0, 0.6)); buzz(Math.min(80, imp * 3)); }
          }
        }
      }
      // lamps get knocked down
      const b = blockAt(_cp.x, _cp.z);
      if (b) for (const L of b.lamps) {
        if (L.fallen) continue;
        if (dist2(_cp.x, _cp.z, L.x, L.z) < (this.r + 0.25) ** 2) {
          if (this.speed > 4) { knockLamp(L); this.vel.multiplyScalar(0.82); fxSparks(L.x, 1, L.z, 6); if (this === hooks.player.car) SFX.thud(0.5); }
          else { const dx = _cp.x - L.x, dz = _cp.z - L.z, d = Math.hypot(dx, dz) || 1; this.pos.x += dx / d * 0.05; this.pos.z += dz / d * 0.05; this.vel.multiplyScalar(0.5); }
        }
      }
    }
    // ride height
    this.rideHeight(dt, fx, fz);
    if (this.dead) { this.wreckT += dt; if (this.wreckT < 6 && Math.random() < dt * 20) smoke.emit(this.pos.x + rand(-1, 1), this.pos.y + 1.2, this.pos.z + rand(-1, 1), { vy: rand(2, 4), life: 2.5, size: 1.5, end: 4, color: 0x222222, color2: 0x555555 }); if (this.wreckT < 4 && Math.random() < dt * 25) glow.emit(this.pos.x + rand(-1, 1), this.pos.y + 0.9, this.pos.z + rand(-1.5, 1.5), { vy: rand(1, 3), life: 0.5, size: 1.2, end: 0.2, color: 0xffa030, color2: 0xff2000 }); }
    else if (this.health < this.t.hp * 0.25) {
      this.burnT += dt;
      if (Math.random() < dt * 30) glow.emit(this.pos.x + fx * this.t.L * 0.35, this.pos.y + 1.0, this.pos.z + fz * this.t.L * 0.35, { vx: rand(-0.4, 0.4), vy: rand(1.5, 3), vz: rand(-0.4, 0.4), life: 0.5, size: 0.9, end: 0.2, color: 0xffb040, color2: 0xff2000 });
      if (this.burnT > 6.5) this.explode();
    } else if (this.health < this.t.hp * 0.55 && Math.random() < dt * 12) {
      smoke.emit(this.pos.x + fx * this.t.L * 0.38, this.pos.y + 1.0, this.pos.z + fz * this.t.L * 0.38, { vx: rand(-0.3, 0.3), vy: rand(1, 2), vz: rand(-0.3, 0.3), life: 1.6, size: 0.6, end: 2.2, color: 0x7a7a7a });
    }
    if (!this.dead && Math.abs(vR) > 4.5 && Math.abs(vF) > 6 && Math.random() < dt * 40) {
      smoke.emit(this.pos.x - fx * this.t.L * 0.35, 0.3, this.pos.z - fz * this.t.L * 0.35, { vx: rand(-0.5, 0.5), vy: 0.6, vz: rand(-0.5, 0.5), life: 1.2, size: 0.8, end: 2.4, color: 0xb8b8b8 });
    }
  }
  rideHeight(dt, fx, fz) {
    // ground, kerbs and stunt ramps. Vertical motion is real: the car keeps its vertical speed, so it
    // only leaves the ground where the ground falls away faster than gravity (crests, ramp lips, cliffs)
    const ox = fx * this.cOff, oz = fz * this.cOff, G = hooks.CAR_G;
    const rF = hooks.rampHeight(this.pos.x + ox, this.pos.z + oz), hitF = hooks._rampHit, rR = hooks.rampHeight(this.pos.x - ox, this.pos.z - oz), hitR = hooks._rampHit;
    const g0F = groundAt(this.pos.x + ox, this.pos.z + oz), g0R = groundAt(this.pos.x - ox, this.pos.z - oz), gF = hitF || g0F >= 0 ? Math.max(g0F, rF) : g0F, gR = hitR || g0R >= 0 ? Math.max(g0R, rR) : g0R;
    const ramp = hitF || hitR, slope = ramp || !hooks.inCity(this.pos.x, this.pos.z), gy = slope ? (gF + gR) / 2 : Math.max(gF, gR);
    if (slope && hooks.vehicleWater(this, dt, gy)) return;
    if (this.vy === undefined) this.vy = 0;
    const gPitch = slope ? Math.atan2(gF - gR, this.cOff * 2) : 0;
    // side slope (roll): the car's left is local +x = (fz, -fx)
    if (slope && !ramp) { const hw = this.t.W * 0.45, lx = fz, lz = -fx; this.gRoll = Math.atan2(groundAt(this.pos.x + lx * hw, this.pos.z + lz * hw) - groundAt(this.pos.x - lx * hw, this.pos.z - lz * hw), hw * 2); } else this.gRoll = 0;
    const slopeVy = Math.tan(gPitch) * (this.vF || 0);              // how fast the road surface rises under us
    if (this.air) {
      this.vy -= (this.rampFly ? 18 : G) * dt; this.pos.y += this.vy * dt; this.airT += dt;
      // carry the rotation it left the ground with, then let it settle towards the flight path
      const path = clamp(Math.atan2(this.vy, Math.max(8, Math.abs(this.vF))), -0.7, 0.55);
      this.pitchV = ((this.pitchV || 0) + (path - this.pitch) * 2.4 * dt) * Math.exp(-1.2 * dt);
      this.pitch = clamp(this.pitch + this.pitchV * dt, -0.9, 0.75);
      this.rollV = ((this.rollV || 0) - (this.roll || 0) * 1.5 * dt) * Math.exp(-1.0 * dt); this.roll = (this.roll || 0) + this.rollV * dt;
      if (this.pos.y <= gy) {
        const imp = slopeVy - this.vy;                               // speed into the surface, not just downwards
        this.pos.y = gy; this.air = false; this.vy = slopeVy; this.gvy = slopeVy;
        this.suspV = (this.suspV || 0) - clamp(imp, 0, 20) * 0.11;
        const mis = Math.abs(this.pitch - gPitch); this.pitch = lerp(this.pitch, gPitch, 0.6); this.pitchV = 0; this.rollV = 0;
        if (mis > 0.55 && imp > 6) this.vel.multiplyScalar(0.75);    // nose- or tail-first landings scrub speed
        if (imp > 4) {
          fxDust(this.pos.x, gy + 0.2, this.pos.z, Math.min(14, 4 + imp));
          if (this === hooks.player.car) { SFX.thud(clamp(imp / 16, 0.25, 1)); hooks.camShake(clamp(imp / 35, 0.1, 0.5)); buzz(Math.min(90, imp * 5)); rumble(0.8, 0.5, 160); }
        }
        if (imp > 13) this.damage((imp - 13) * 3 + mis * 10);
        if (this === hooks.player.car) hooks.stuntLand(this);
      }
      return;
    }
    if (gy > this.pos.y + 0.95) {
      // ran into the tall end or side of a ramp: it's a wall
      this.pos.x -= this.vel.x * dt * 1.5; this.pos.z -= this.vel.y * dt * 1.5;
      const sp = this.vel.length(); this.vel.multiplyScalar(-0.25);
      if (sp > 6) { this.damage((sp - 6) * 1.5); fxSparks(this.pos.x, this.pos.y + 0.6, this.pos.z, 8); if (this === hooks.player.car) { SFX.thud(clamp(sp / 20, 0.2, 1)); hooks.camShake(clamp(sp / 30, 0.1, 0.6)); } }
      return;
    }
    const prevY = this.pos.y, prevVy = this.vy;
    const yNext = this.pos.y + this.vy * dt - G * dt * dt * 0.5;      // where gravity alone would put us
    const stick = 0.05 + (this.water || this.shallow ? 0.2 : 0);
    if (slope && gy < yNext - stick && gy < this.pos.y + this.vy * dt - stick) {
      this.air = true; this.airT = 0; this.airHit = false; this.rampFly = !!this.rampRef;
      this.pitchV = clamp(this.pitchV || 0, -2.5, 2.5);
      if (this === hooks.player.car && this.rampRef) hooks.stuntStart(this, this.rampRef);
      this.vy -= G * dt; this.pos.y = Math.max(gy, this.pos.y + this.vy * dt);
    } else {
      this.pos.y = slope ? gy : lerp(this.pos.y, gy, clamp(dt * 12, 0, 1));
      const np = lerp(this.pitch, gPitch, clamp(dt * (slope ? 14 : 16), 0, 1));
      this.pitchV = clamp((np - this.pitch) / Math.max(dt, 1e-4), -3, 3); this.pitch = np;
      this.vy = clamp((this.pos.y - prevY) / Math.max(dt, 1e-4), -40, 40); this.gvy = this.vy;
      if (slope) this.suspV = (this.suspV || 0) - clamp((this.vy - prevVy) / Math.max(dt, 1e-4), -60, 60) * 0.0028;
      this.roll = lerp(this.roll || 0, this.gRoll, clamp(dt * 10, 0, 1)); this.rollV = 0;
    }
    this.rampRef = ramp || null;
  }
  visuals(dt) {
    const m = this.mesh; m.position.copy(this.pos); m.rotation.order = 'YXZ'; m.rotation.y = this.heading; m.rotation.x = -this.pitch; m.rotation.z = this.roll || 0;
    // suspension: a damped spring on the body
    if (this.bodyY0 === undefined) this.bodyY0 = this.body.position.y;
    const k = Math.min(dt, 0.033); this.suspV = ((this.suspV || 0) + (-(this.susp || 0) * 190 - (this.suspV || 0) * 14) * k); this.susp = clamp((this.susp || 0) + this.suspV * k, -0.14, 0.09);
    this.body.position.y = this.bodyY0 + this.susp;
    this.bump = lerp(this.bump, 0, dt * 6);
    this.body.rotation.z = lerp(this.body.rotation.z, clamp(-this.vR * 0.012 - this.steer * this.vF * 0.0018, -0.09, 0.09), dt * 6);
    this.body.rotation.x = lerp(this.body.rotation.x, clamp((this.brake > 0 && this.vF > 1 ? 0.03 : 0) - this.throttle * 0.02, -0.04, 0.05), dt * 5);
    hooks.updateIndicators(this); hooks.vehicleFeel(this, dt);
    for (const w of this.wheels) { w.w.rotation.x += this.vF * dt / (this.wheelR || 0.36); if (w.front) w.piv.rotation.y = lerp(w.piv.rotation.y, -this.steer * 0.5, dt * 10); }
    if (this.barA) {
      const on = this.siren && !this.dead, ph = Math.floor(game.elapsed * 8) % 2;
      this.barA.material = on ? (ph ? barRed : barOff) : barOff; this.barB.material = on ? (ph ? barOff : barBlue) : barOff;
    }
  }
  dispose() { removeObj(this.mesh); const i = vehicles.indexOf(this); if (i >= 0) vehicles.splice(i, 1); if (this.slot) { this.slot.car = null; } }
}
const _cp = new V3();
function vehicleCircles(v) { const [fx, fz] = v.fwd(); return [[v.pos.x + fx * v.cOff, v.pos.z + fz * v.cOff], [v.pos.x - fx * v.cOff, v.pos.z - fz * v.cOff]]; }
// point in vehicle's oriented box (expanded by pad) → returns local coords or null
function inCarBox(v, x, z, pad = 0) {
  const fx = Math.sin(v.heading), fz = Math.cos(v.heading), dx = x - v.pos.x, dz = z - v.pos.z;
  const lz = dx * fx + dz * fz, lx = -dx * fz + dz * fx;
  if (Math.abs(lx) < v.t.W / 2 + pad && Math.abs(lz) < v.t.L / 2 + pad) return [lx, lz]; return null;
}
// ray vs vehicle oriented box: returns t or Infinity
function rayCar(v, o, d, maxT) {
  const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
  const ox = o.x - v.pos.x, oy = o.y - v.pos.y, oz = o.z - v.pos.z;
  const lox = -ox * fz + oz * fx, loz = ox * fx + oz * fz, ldx = -d.x * fz + d.z * fx, ldz = d.x * fx + d.z * fz;
  const hw = v.t.W / 2, hl = v.t.L / 2, top = v.t.van ? 0.3 + v.t.H : 0.3 + v.t.H + (v.t.cabH || 0);
  let tmin = 0, tmax = maxT;
  for (const [oo, dd, lo, hi] of [[lox, ldx, -hw, hw], [oy, d.y, 0.25, top], [loz, ldz, -hl, hl]]) {
    if (Math.abs(dd) < 1e-9) { if (oo < lo || oo > hi) return Infinity; continue; }
    let t1 = (lo - oo) / dd, t2 = (hi - oo) / dd; if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2); if (tmin > tmax) return Infinity;
  }
  return tmin;
}
function raySphere(o, d, cx, cy, cz, r) {
  const ox = o.x - cx, oy = o.y - cy, oz = o.z - cz;
  const b = ox * d.x + oy * d.y + oz * d.z, c = ox * ox + oy * oy + oz * oz - r * r, h = b * b - c;
  if (h < 0) return Infinity; const t = -b - Math.sqrt(h); return t >= 0 ? t : Infinity;
}

export { Vehicle, _cp, barBlue, barGeo, barOff, barRed, headMat, inCarBox, paintMat, rayCar, raySphere, tailMat, vehicleCircles, vehicles, wreckMat };

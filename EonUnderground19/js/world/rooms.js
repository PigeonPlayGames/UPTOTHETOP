// Keeps the insides of the buildings nearest the player open: builds each room a step at a time, swaps the solid block
// for real walls and furniture, swings the doors, finds ways round the shelves, and breaks the windows.
import * as THREE from 'three';
import { furnish, light } from './interiors.js';
import { glassMaterial } from './openings.js';
import { roomMaterial, propMaterial, U } from '../render/materials.js';
import { clamp, damp, rand, pick } from '../core/util.js';

const RADIUS = { shop: 32, lobby: 38, flats: 30, store: 42, house: 14 }, v = new THREE.Vector3();
export class Rooms {
  constructor(g) {
    this.g = g; const city = (this.city = g.city); city.rooms = this; this.open = city.open; this.sites = city.sites; this.mat = roomMaterial(); this.live = []; this.near = []; this.cache = []; this.t = 0; this.cap = g.quality.low ? 5 : g.quality.name === 'medium' ? 9 : 14; this.k = g.quality.low ? 0.7 : 1; this.grid = new Map(); this._f = { y: 0, in: false, soft: false, hard: false, mat: null }; this.eye = -1e9;
    for (const s of this.sites) { const f = s.f, D = s.door; s.id2 = s.id; s.rr = (Math.hypot(s.w, s.d) / 2 + 4.5) ** 2; s.out = this.world(s, D.x, Math.max(D.z0, s.steps ? s.steps.z1 : D.z0) + 0.9); s.out.lz = Math.max(D.z0, s.steps ? s.steps.z1 : D.z0) + 0.9; s.at = this.world(s, D.x, D.z); s.k = 0; s.people = []; const k = this.key(f.x, f.z); (this.grid.get(k) || this.grid.set(k, []).get(k)).push(s); }
    this.canGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.12, 9); this.canMat = propMaterial({ roughness: 0.35, metalness: 0.4, vertexColors: false }, 'can'); this.bits = [];
  }
  key(x, z) { return (Math.floor(x / 48) + 100) * 1000 + Math.floor(z / 48) + 100; }
  world(s, x, z) { const f = s.f; return { x: f.x + x * f.cos + z * f.sin, z: f.z - x * f.sin + z * f.cos, y: f.y }; }
  local(s, x, z) { const f = s.f, dx = x - f.x, dz = z - f.z; return [dx * f.cos - dz * f.sin, dx * f.sin + dz * f.cos]; }

  // ---- what is underfoot -------------------------------------------------------------------------------
  stair(st, z, crisp) { if (st.ramp) return -st.h * clamp((z - st.z0) / st.run, 0, 1); if (crisp) { if (z <= st.z0) return 0; const k = Math.ceil((z - st.z0) / st.run); return k >= st.n ? -st.h : -st.r * k; } return -st.h * clamp((z - st.z0 + 0.12) / ((st.n - 1) * st.run + 0.24), 0, 1); }
  /** Height above the ground floor in a house with an upstairs. What you stand on there depends on how high up you are already, so whoever is moving says so first by setting eye. */
  storey(s, lx, lz, crisp) {
    const u = s.up, over = lx > u.x0 && lx < u.x1; if (this.eye - s.f.y + 0.45 > u.H && !(over && lz > u.z0 && lz < u.z1)) return u.H; if (lx < u.x0 - 0.06 || lx > u.x1 + 0.06 || lz > u.base + 0.12 || lz < u.z0 - 0.05) return 0; /* nothing but the stairs can be stood on where the stairs are */ return Math.max(0, crisp ? Math.min(u.n, Math.floor((u.base - lz) / u.run) + 1) * u.rise : u.H * clamp((u.base + 0.12 - lz) / ((u.n - 1) * u.run + 0.14), 0, 1));
  }
  /** Floor of a room, a doorstep or a flight of steps at a point, or null for open ground. */
  floor(x, z, crisp = false) {
    const o = this._f; for (const s of this.near) {
      const f = s.f, dx = x - f.x, dz = z - f.z; if (dx * dx + dz * dz > s.rr) continue; const lx = dx * f.cos - dz * f.sin, lz = dx * f.sin + dz * f.cos, hd = s.d / 2, D = s.door, st = s.steps; o.soft = false; o.hard = s.kind !== 'house' && s.kind !== 'shop'; o.up = 0;
      if (s.live && Math.abs(lx) < s.w / 2 && lz < hd && lz > -hd) { const b = s.bay; o.y = f.y + (s.up ? (o.up = this.storey(s, lx, lz, crisp)) : b && st && lx > b[0] && lx < b[1] && lz > b[2] && lz > st.z0 - 0.3 ? this.stair(st, lz, crisp) : 0); o.in = true; return o; }
      if (!s.live && Math.abs(lx - D.x) < D.w / 2 + 0.05 && lz > D.z && lz < hd + 0.1 && lz < (st ? st.z0 : 1e9)) { o.y = f.y; o.in = true; return o; }
      const p = s.porch; if (p && lx > p.x0 && lx < p.x1 && lz > p.z0 - 0.05 && lz < p.z1) { o.y = f.y; o.in = true; o.hard = true; return o; }
      if (st && lx > st.x0 - 0.04 && lx < st.x1 + 0.04 && lz > Math.min(st.z0, hd) - 0.02 && lz < (st.ramp ? st.z0 + st.run : st.z1 + 0.14)) { o.y = f.y + this.stair(st, lz, crisp); o.in = false; return o; }
    } return null;
  }
  /** Which open building a point is inside of. */
  inside(x, z) { for (const s of this.live) { const [lx, lz] = this.local(s, x, z); if (Math.abs(lx) < s.w / 2 && Math.abs(lz) < s.d / 2) return s; } return null; }

  // ---- opening and closing -----------------------------------------------------------------------------
  update(dt) {
    const g = this.g, p = g.player, x = p.pos.x, z = p.pos.z; this.t -= dt; if (this.t <= 0 || Math.hypot(x - (this.cx ?? 1e9), z - this.cz) > 5) {
      this.t = 0.4; this.cx = x; this.cz = z; const fast = p.vehicle && p.vehicle.speed > 13, n = []; for (let i = Math.floor((x - 60) / 48); i <= Math.floor((x + 60) / 48); i++) for (let j = Math.floor((z - 60) / 48); j <= Math.floor((z + 60) / 48); j++) for (const s of this.grid.get((i + 100) * 1000 + j + 100) || []) { s.dist = Math.hypot(s.at.x - x, s.at.z - z); if (s.dist < 60) n.push(s); } this.near = n; this.fast = fast;
      const need = (s) => (s === this.here ? 1e3 : s.kind === 'house' ? (s.called || s.leaves[0].t > 0.03 ? 30 : 0) : RADIUS[s.kind] * this.k * (fast ? 0.45 : 1)); this.want = n.filter((s) => s.dist < need(s) * (s.live ? 1.3 : 1)).sort((a, b) => a.dist - b.dist).slice(0, this.cap); for (const s of [...this.live]) if (!this.want.includes(s)) this.close(s); this.light();
    }
    // one step of building work per frame
    const job = this.want?.find((s) => !s.live); if (job) { if (!job.mesh && !job.r) { job.r = furnish(job, g.quality.low); } else if (!job.mesh && job.r.more) { const f = job.r.more; job.r.more = null; f(); } else if (!job.mesh) { job.bake ??= light(job.r); const t0 = performance.now(); let q; do q = job.bake.next(); while (!q.done && performance.now() - t0 < 4); if (!q.done) return this.settle(dt, x, z); job.bake = null; const m = (job.mesh = new THREE.Mesh(q.value, this.mat)); m.castShadow = !g.quality.low; m.receiveShadow = true; m.userData.small = true; m.position.set(job.f.x, job.f.y, job.f.z); m.rotation.y = job.f.a; m.updateMatrixWorld(); m.matrixAutoUpdate = false; this.air(job); } else this.enter(job); }
    this.settle(dt, x, z);
  }
  settle(dt, x, z) {
    const g = this.g; for (const s of this.live) if (s.k < 1) { s.k = Math.min(1, s.k + dt * 3.2); this.open.setLive(s, s.k); }
    this.here = this.inside(x, z); this.doors(dt); this.debris(dt); this.pops = (this.pops || 0) - dt; if (this.pops <= 0) { this.pops = 0.12; this.staff?.(); }
    this.k0 = damp(this.k0 || 0, this.here && this.here.kind !== 'store' ? 1 : this.here ? 0.5 : 0, 2.2, dt);
  }
  enter(s) {
    const c = this.city, ph = this.g.physics; s.live = true; s.k = 0; this.live.push(s); this.g.scene.add(s.mesh); c.removeSolid(s.solid); ph.removeSolid(s.solid); const f = s.f; s.walls = s.r.solids.map((q) => { const w = this.world(s, q.x, q.z); return { x: w.x, z: w.z, a: f.a + q.a, hx: q.hx, hz: q.hz, y0: f.y + q.y0, y1: f.y + q.y1, kind: q.kind, site: s, under: q.kind === 'step' || q.kind === 'deck', open: q.kind === 'rail' }; }); s.glass ??= s.r.glass.map((q) => ({ ...this.world(s, q.x, q.z), y: f.y + q.y, a: f.a + q.a, w: q.w, h: q.h })); { // the floor, cut back to the top step where the steps are set into the front, or its edge would stand in the way of them
      const st = s.steps, hd = s.d / 2, slab = (x0, z0, x1, z1) => { if (x1 - x0 < 0.02) return; const w = this.world(s, (x0 + x1) / 2, (z0 + z1) / 2); s.walls.push({ x: w.x, z: w.z, a: f.a, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, y0: f.y - 1.2, y1: f.y - 0.02, kind: 'floor', site: s }); }; if (st && !st.ramp && st.z0 < hd - 0.05) { slab(-s.w / 2, -hd, st.x0, hd); slab(st.x0, -hd, st.x1, st.z0); slab(st.x1, -hd, s.w / 2, hd); } else slab(-s.w / 2, -hd, s.w / 2, hd); }
    for (const q of s.walls) { c.addSolid(q); ph.addSolid(q); } for (const d of s.leaves || []) if (!d.shop) this.bolt(d, true); this.open.t = 0; this.panes(); this.light(); this.cans(s); const i = this.cache.indexOf(s); if (i >= 0) this.cache.splice(i, 1);
  }
  close(s) {
    const c = this.city, ph = this.g.physics; s.live = false; s.called = false; this.live.splice(this.live.indexOf(s), 1); s.mesh.removeFromParent(); for (const q of s.walls) { c.removeSolid(q); ph.removeSolid(q); } s.walls = null; c.addSolid(s.solid); ph.addSolid(s.solid); s.k = 0; for (const d of s.leaves || []) { d.t = d.v = 0; d.goal = 0; d.broken = false; if (d.bolt) { this.city.removeSolid(d.bolt); this.g.physics.removeSolid(d.bolt); d.bolt = null; } if (d.wide) this.ajar(d, false); } for (const p of s.panes || []) p.broken = false; for (const m of s.extra || []) { m.removeFromParent(); m.geometry?.dispose(); } s.extra = null; for (const a of s.people) if (!a.gone) a.gone = true; s.people = []; s.staffed = 0; s.kin = undefined; s.nav = s.nav2 = null; s.alarm = 0; s.robbed = false; if (s.stack) { s.stack.mesh.removeFromParent(); s.stack = null; }
    this.open.setLive(s, 0); this.open.t = 0; this.open.dirty = true; this.panes(); this.cache.push(s); while (this.cache.length > 16) { const o = this.cache.shift(); if (o.live) continue; o.mesh?.geometry.dispose(); o.mesh = null; o.r = null; }
  }
  panes() { this.open.glaze(this.live); }
  reset() { for (const s of [...this.live]) this.close(s); this.t = 0; this.here = null; }
  /** Tell the shader for people which rooms are lit and how. */
  light() { const l = []; for (const s of this.live.slice().sort((a, b) => (a.dist || 0) - (b.dist || 0))) { const q = s.room, f = s.f; if (!s.up) l.push([s, s.air, f.y - 0.3, f.y + q.h + 0.1]); else { const u = this.g.player.pos.y > f.y + s.up.H * 0.55, a = [s, s.air, f.y - 0.3, f.y + s.up.H - 0.05], b = [s, s.air2, f.y + s.up.H - 0.05, f.y + s.up.H + s.up.h]; l.push(...(u ? [b, a] : [a, b])); } } for (let i = 0; i < 6; i++) { const e = l[i], A = U.uInA.value[i], B = U.uInB.value[i], C = U.uInC.value[i]; if (!e) { B.set(-1, -1, 0, 0); continue; } const [s, air, y0, y1] = e, q = s.room, c = this.world(s, (q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2); A.set(c.x, c.z, s.f.cos, s.f.sin); B.set((q.x1 - q.x0) / 2 + 0.1, (q.z1 - q.z0) / 2 + 0.1, y0, y1); C.set(...air); } }
  /** The average light in the middle of a room, for whoever stands in it. */
  air(s, up = 0) { const r = s.r, q = s.room, a = [0, 0, 0, 0]; let n = 0; for (const u of [0.25, 0.5, 0.75]) for (const w of [0.25, 0.5, 0.75]) { const x = q.x0 + (q.x1 - q.x0) * u, z = q.z0 + (q.z1 - q.z0) * w; n++; for (const l of r.lamps) { if (s.up && (l.y > s.up.H) !== up > 0) continue; const d2 = (l.x - x) ** 2 + (l.y - up - 1.4) ** 2 + (l.z - z) ** 2, e = (l.p * 0.5) / (d2 * 0.55 + 0.7), t = l.c || r.lampCol || [1, 0.92, 0.8]; for (let k = 0; k < 3; k++) a[k] += e * t[k]; } for (const o of r.windows) { if (s.up && (o.y > s.up.H) !== up > 0) continue; const d2 = (o.x - x) ** 2 + (o.z - z) ** 2 + 0.5; a[3] += (o.A * 0.5) / (2.2 * d2 + o.A); } } s[up ? 'air2' : 'air'] = a.map((e, k) => (k < 3 ? e / n + r.amb * 0.85 : Math.min(1, e / n + 0.08))); if (s.up && !up) this.air(s, s.up.H); }

  // ---- doors --------------------------------------------------------------------------------------------
  /** A house door is a solid thing until it opens. */
  bolt(d, on) { if (on === !!d.bolt) return; if (on) { const f = d.site.f; d.bolt = { x: d.x, z: d.z, a: d.a, hx: d.w / 2, hz: 0.06, y0: f.y - 0.2, y1: f.y + d.h, kind: 'door', door: d, site: d.site }; this.city.addSolid(d.bolt); this.g.physics.addSolid(d.bolt); } else { this.city.removeSolid(d.bolt); this.g.physics.removeSolid(d.bolt); d.bolt = null; } }
  /** Standing open against the wall it is in the way there instead. */
  ajar(d, on) { if (on === !!d.wide) return; if (on) { const p = this.leaf(d); d.wide = { ...p, hx: d.w / 2, hz: 0.03, y0: d.site.f.y, y1: d.site.f.y + d.h, kind: 'furniture', site: d.site }; this.city.addSolid(d.wide); } else { this.city.removeSolid(d.wide); d.wide = null; } }
  leaf(d, t = 1.68) { const h = d.hinge, c = Math.cos(d.a), s = Math.sin(d.a), hx = (h * d.w) / 2, a = d.a - h * t; return { x: d.x + hx * c - hx * Math.cos(a), z: d.z - hx * s + hx * Math.sin(a), a }; }
  doors(dt) {
    const g = this.g, who = (this.who ??= []); who.length = 0; if (!g.player.vehicle && !g.player.rag) who.push(g.player); for (const c of g.crowd.list) if (c.camD < 45 && !c.rag && !c.dead) who.push(c); for (const f of g.fighters) if (f.camD < 45 && !f.rag && !f.dead) who.push(f);
    for (const d of this.open.near) {
      if (d.goal !== undefined && !d.shop) { // opened and closed by whoever lives there
        const was = d.t; d.v += ((d.goal - d.t) * 22 - d.v * 7) * dt; d.t = clamp(d.t + d.v * dt, 0, 1.72); if (d.t === 0 && d.v < 0) { if (d.v < -0.6) g.audio?.shut(d, Math.min(1, -d.v * 0.4)); d.v = 0; } if (Math.abs(d.t - was) > 1e-4) this.open.dirty = true; if (d.site.live) { this.bolt(d, d.t < 0.75); this.ajar(d, d.t > 1.5); } if (d.goal === 0 && d.t < 0.002) d.goal = undefined; continue;
      }
      if (!d.shop || !d.site.live) continue; const c = Math.cos(d.a), s = Math.sin(d.a), hx = (d.hinge * d.w) / 2; let push = 0; for (const a of who) { const dx = a.pos.x - d.x, dz = a.pos.z - d.z; if (dx * dx + dz * dz > 4 || Math.abs(a.pos.y - d.y) > 1.6) continue; const lx = dx * c - dz * s, lz = dx * s + dz * c, al = (hx - lx) * d.hinge, u = al * Math.cos(d.t) - lz * Math.sin(d.t), n = lz * Math.cos(d.t) + al * Math.sin(d.t), r = 0.34; if (u < 0.04 || u > d.w + 0.2 || Math.abs(n) >= r) continue; const side = Math.abs(d.t) < 0.05 ? Math.sign(n || 1) : a.doorSide === d && a.ds ? a.ds : Math.sign(n || 1); a.doorSide = d; a.ds = side; push += (side * (r - side * n)) / Math.max(u, 0.3); }
      const was = d.t; if (push) { const m = clamp(push, -7 * dt, 7 * dt); if (Math.abs(d.t) < 0.02 && Math.abs(m) > 0.004 && !(d.rang > g.time - 1.2)) { d.rang = g.time; g.audio?.shopDoor(d, d.style !== 12); } d.t = clamp(d.t + m, -1.65, 1.65); d.v = (m / Math.max(dt, 1e-3)) * 0.35; } else { d.v += (-d.t * 11 - d.v * 2.9) * dt; d.t = clamp(d.t + d.v * dt, -1.65, 1.65); if (Math.abs(d.t) < 0.004 && Math.abs(d.v) < 0.03) d.t = d.v = 0; } if (d.t !== was) this.open.dirty = true;
    }
    for (const a of who) if (a.doorSide && Math.hypot(a.pos.x - a.doorSide.x, a.pos.z - a.doorSide.z) > 1.3) a.doorSide = null;
  }

  // ---- finding the way ------------------------------------------------------------------------------------
  /** Which storey somebody is on: 0 down, 1 up, 2 on the stairs. */
  storeyOf(s, x, z, y) { const u = s.up; if (!u || y == null) return 0; const h = y - s.f.y, [lx, lz] = this.local(s, x, z); if (lx > u.x0 - 0.1 && lx < u.x1 + 0.1 && lz < u.base + 0.05 && lz > u.z0 && h > 0.12 && h < u.H - 0.06) return 2; return h > u.H * 0.6 ? 1 : 0; }
  nav(s, up = 0) {
    const key = up ? 'nav2' : 'nav', H = up ? s.up.H : 0; if (s[key]) return s[key]; const C = s.up ? 0.2 : 0.25, q = s.room, x0 = q.x0 - 0.5, z0 = q.z0 - 0.25, nx = Math.ceil((q.x1 - q.x0 + 1) / C), nz = Math.ceil((s.d / 2 + 2.4 - z0) / C), b = new Uint8Array(nx * nz), S = s.r.solids.filter((o) => o.y0 < H + 1.5 && o.y1 > H + 0.32 && o.kind !== 'deck').map((o) => ({ ...o, c: Math.cos(o.a), s: Math.sin(o.a) })); if (up) { const u = s.up; S.push({ x: (u.x0 + u.x1) / 2, z: (u.z0 + u.z1) / 2, hx: (u.x1 - u.x0) / 2, hz: (u.z1 - u.z0) / 2, c: 1, s: 0 }); } else if (s.up) { const d = s.leaves[0], p = this.leaf(d), [x, z] = this.local(s, p.x, p.z), a = p.a - s.f.a; S.push({ x, z, hx: d.w / 2, hz: 0.03, c: Math.cos(a), s: Math.sin(a) }); } const D = s.door, hd = s.d / 2;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = x0 + (i + 0.5) * C, z = z0 + (j + 0.5) * C; let hit = false; for (const o of S) { const dx = x - o.x, dz = z - o.z, lx = Math.abs(dx * o.c - dz * o.s) - o.hx, lz = Math.abs(dx * o.s + dz * o.c) - o.hz; if (lx < 0.27 && lz < 0.27 && Math.hypot(Math.max(lx, 0), Math.max(lz, 0)) < 0.27) { hit = true; break; } } if (hit && !up && Math.abs(x - D.x) < 0.2 && z > D.z - 0.45 && z < hd + 0.5) hit = false; b[j * nx + i] = hit ? 1 : 0; }
    return (s[key] = { C, x0, z0, nx, nz, b });
  }
  /** A walkable way between two points in or just outside a building, as world points. ay and by are their heights, where there is an upstairs. */
  path(s, ax, az, bx, bz, ay = null, by = null) {
    const u = s.up; if (u) { const A = this.storeyOf(s, ax, az, ay), B = this.storeyOf(s, bx, bz, by); if (A || B) { const F = this.world(s, ...u.foot), H = this.world(s, ...u.head), to = { x: bx, z: bz }, leg = (up, a, b) => this.way(s, a.x, a.z, b.x, b.z, up) || [{ x: b.x, z: b.z }]; if (A === B) return A === 2 ? [to] : leg(1, { x: ax, z: az }, to); const from = { x: ax, z: az }, rising = A === 0 || B === 1, one = rising ? F : H, two = rising ? H : F, out = []; if (A !== 2) out.push(...leg(rising ? 0 : 1, from, one)); if (B !== 2) { out.push(two); out.push(...leg(rising ? 1 : 0, two, to)); } else out.push(to); return out; } }
    return this.way(s, ax, az, bx, bz);
  }
  way(s, ax, az, bx, bz, up = 0) {
    const N = this.nav(s, up), { C, x0, z0, nx, nz, b } = N, cell = (x, z) => { let i = clamp(Math.floor((x - x0) / C), 0, nx - 1), j = clamp(Math.floor((z - z0) / C), 0, nz - 1); if (!b[j * nx + i]) return j * nx + i; for (let r = 1; r < 9; r++) { let best = -1, bd = 1e9; for (let q = -r; q <= r; q++) for (const [u, w] of [[q, -r], [q, r], [-r, q], [r, q]]) { const ii = i + u, jj = j + w; if (ii < 0 || jj < 0 || ii >= nx || jj >= nz || b[jj * nx + ii]) continue; const d = u * u + w * w; if (d < bd) { bd = d; best = jj * nx + ii; } } if (best >= 0) return best; } return j * nx + i; };
    const [lax, laz] = this.local(s, ax, az), [lbx, lbz] = this.local(s, bx, bz), A = cell(lax, laz), B = cell(lbx, lbz), from = new Int32Array(nx * nz).fill(-1), Q = [B]; from[B] = B; let ok = A === B; for (let h = 0; h < Q.length && !ok; h++) { const c = Q[h], ci = c % nx, cj = (c / nx) | 0; for (const [u, w] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const i = ci + u, j = cj + w; if (i < 0 || j < 0 || i >= nx || j >= nz) continue; const k = j * nx + i; if (from[k] >= 0 || b[k] || (u && w && (b[cj * nx + i] || b[j * nx + ci]))) continue; from[k] = c; if (k === A) { ok = true; break; } Q.push(k); } }
    if (!ok) return null; const pts = [[lax, laz]]; let k = A; const cells = [A]; while (k !== B) { k = from[k]; cells.push(k); } const xy = (c) => [x0 + ((c % nx) + 0.5) * C, z0 + (((c / nx) | 0) + 0.5) * C], clear = (p, q) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.ceil(d / 0.12); for (let i = 1; i < n; i++) { const x = p[0] + ((q[0] - p[0]) * i) / n, z = p[1] + ((q[1] - p[1]) * i) / n, ii = Math.floor((x - x0) / C), jj = Math.floor((z - z0) / C); if (ii < 0 || jj < 0 || ii >= nx || jj >= nz || b[jj * nx + ii]) return false; } return true; };
    let i = 0; while (i < cells.length - 1) { let j = cells.length - 1; const p = pts[pts.length - 1]; while (j > i + 1 && !clear(p, xy(cells[j]))) j--; pts.push(j === cells.length - 1 && !b[B] ? [lbx, lbz] : xy(cells[j])); i = j; } return pts.slice(1).map(([x, z]) => this.world(s, x, z));
  }
  /** Out of a front garden by the gate, not through the wall. */
  gateway(a, tx, tz) {
    const t = this.g.time; if (t < a.gateT) return a.gateP; a.gateT = t + 0.4; a.gateP = null; for (const s of this.near) { const G = s.gate; if (!G) continue; const dx = a.pos.x - s.f.x, dz = a.pos.z - s.f.z; if (dx * dx + dz * dz > 90) continue; const l = this.local(s, a.pos.x, a.pos.z); if (Math.abs(l[0]) > s.w / 2 || l[1] < s.d / 2 - 0.1 || l[1] > G.z) continue; if (this.local(s, tx, tz)[1] > G.z + 0.2) a.gateP = Math.abs(l[0] - G.x) > 0.35 && l[1] > G.z - 0.9 ? this.world(s, G.x, G.z - 1) : this.world(s, G.x, G.z + 0.6); break; } return a.gateP;
  }
  /** For anyone chasing somebody in or out of a building: the next point to make for, or null to go straight there. */
  steer(a, tx, tz) {
    if (!this.live.length) return this.gateway(a, tx, tz); const pl = this.g.player.pos, ty = a.goalY ?? (Math.hypot(pl.x - tx, pl.z - tz) < 1.2 ? pl.y : null); const s1 = this.inside(a.pos.x, a.pos.z), s2 = this.inside(tx, tz); if (!s1 && !s2) { a.way = null; return this.gateway(a, tx, tz); } const s = s1 || s2; let gx = tx, gz = tz; if (s1 && s2 !== s1) { gx = s.out.x; gz = s.out.z; } else if (!s1) { const l = this.local(s, a.pos.x, a.pos.z), G = s.gate; if (G && l[1] > G.z - 0.3 && (Math.abs(l[0] - G.x) > 0.35 || l[1] > G.z + 1.3)) return this.world(s, G.x, G.z + 0.6); /* in by the garden gate */ const lined = Math.abs(l[0] - s.door.x) < Math.max(0.5, s.door.w / 2 - 0.3) && l[1] > s.d / 2 - 0.6 && l[1] < s.out.lz + 0.6; /* in front of the door already */ if (lined) { /* straight in */ } else if (G) { if (Math.hypot(a.pos.x - s.out.x, a.pos.z - s.out.z) > 0.5) return s.out; } else if (Math.hypot(a.pos.x - s.out.x, a.pos.z - s.out.z) > 2.2) { if (l[1] < s.d / 2 + 0.3 || Math.abs(l[0]) > s.w / 2 || l[1] > s.d / 2 + 2) return s.out; } }
    const w = a.way; const gy = s.up ? (gx === s.out.x && gz === s.out.z ? s.f.y : ty ?? a.pos.y) : 0; if (!w || w.s !== s || this.g.time - w.t > 0.8 || Math.hypot(w.gx - gx, w.gz - gz) > 0.9) a.way = { s, t: this.g.time, gx, gz, p: this.path(s, a.pos.x, a.pos.z, gx, gz, a.pos.y, gy) || [{ x: gx, z: gz }] }; const p = a.way.p; while (p.length > 1 && Math.hypot(p[0].x - a.pos.x, p[0].z - a.pos.z) < 0.32) p.shift(); return p[0];
  }

  // ---- glass and other breakables ---------------------------------------------------------------------------
  /** Break the window nearest a point, if there is one within reach. */
  smash(p, by = null, reach = 0.7) {
    let best = null, bd = reach; for (const s of this.live) for (const q of s.panes || []) { if (q.broken || (q.door && q.door > 2)) continue; const dx = p.x - q.x, dz = p.z - q.z, c = Math.cos(q.a), n = Math.sin(q.a), lx = Math.abs(dx * c - dz * n) - q.w / 2, lz = Math.abs(dx * n + dz * c), ly = Math.abs(p.y - q.y) - q.h / 2, d = Math.hypot(Math.max(0, lx), Math.max(0, ly), lz); if (d < bd) { bd = d; best = q; } } if (!best) return false;
    const g = this.g, s = best.site, q = best, c = Math.cos(q.a), n = Math.sin(q.a); q.broken = true; if (q.door) for (const d of s.leaves) d.broken = true; for (const w of [...s.walls]) { if (w.kind !== 'glass') continue; const dx = w.x - q.x, dz = w.z - q.z; if (Math.hypot(dx * c - dz * n, 0) < Math.max(q.w / 2, 0.3) && Math.abs(dx * n + dz * c) < 0.4 && w.y1 > q.y - q.h / 2 && !q.door) { this.city.removeSolid(w); g.physics.removeSolid(w); s.walls.splice(s.walls.indexOf(w), 1); } } this.panes(); this.open.dirty = true;
    for (let i = 0; i < Math.min(9, q.w * 5); i++) { const x = rand(-q.w / 2, q.w / 2), y = rand(-q.h / 2, q.h / 2); g.fx.glass(v.set(q.x + x * c, q.y + y, q.z - x * n), 5); } this.shards(q); g.audio?.smash(q, 1); v.set(q.x, q.y, q.z); if (!by || by === g.player) { g.noise(v, 24, g.player); if (!(s.blamed > g.time - 8)) g.police.crime('vandal', v); s.blamed = g.time; s.alarm = Math.max(s.alarm || 0, 14); g.audio?.talk.cal('pane', { gap: 12, chance: 0.7 }); const k = s.keeper; if (k && !k.dead && k.state === 'post') setTimeout(() => k.say?.('smashed'), 900); } return true;
  }
  /** Jagged edges left in the frame and pieces on the floor. */
  shards(q) { const P = [], w = q.w / 2, h = q.h / 2, tri = (a, b, c) => P.push(...a, ...b, ...c), edge = (n, f) => { for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, l = rand(0.04, 0.2) * (Math.random() < 0.25 ? 2 : 1); tri(f(a, 0), f(b, 0), f((a + b) / 2 + rand(-0.03, 0.03), l)); } }; edge(Math.ceil(w * 9), (t, l) => [-w + t * 2 * w, -h + l, 0]); edge(Math.ceil(w * 7), (t, l) => [-w + t * 2 * w, h - l, 0]); edge(Math.ceil(h * 7), (t, l) => [-w + l, -h + t * 2 * h, 0]); edge(Math.ceil(h * 7), (t, l) => [w - l, -h + t * 2 * h, 0]); const y0 = -(q.y - q.site.f.y) + 0.012; for (let i = 0; i < 26; i++) { const x = rand(-w, w), z = rand(0.1, 0.9) * (Math.random() < 0.5 ? -1 : 1), a = rand(0, 6), s = rand(0.02, 0.07); if (z > 0 && !q.door) continue; tri([x, y0, z], [x + Math.cos(a) * s, y0, z + Math.sin(a) * s], [x + Math.cos(a + 1.1) * s, y0, z + Math.sin(a + 1.1) * s]); } const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.computeVertexNormals(); const m = new THREE.Mesh(G, (this.shardMat ??= (() => { return glassMaterial(); })())); m.position.set(q.x, q.y, q.z); m.rotation.y = q.a; this.g.scene.add(m); (q.site.extra ??= []).push(m); }
  /** Something solid has struck the building at a point. */
  bump(p, dv, by) { if (dv > 2.5) for (let i = 0; i < 3; i++) if (!this.smash(p, by, 1.5)) break; }

  // ---- the pyramid of tins every shop is proud of ---------------------------------------------------------------
  cans(s) {
    if (s.kind !== 'shop' || !['news', 'grocer', 'hardware', 'chemist', 'wine', 'chippy', 'toys'].includes(s.trade) || !s.r.serve) return; const N = this.nav(s), q = s.r.serve; let at = null; for (let k = 0; k < 40 && !at; k++) { const a = k * 2.4, r = 1.1 + (k % 5) * 0.28, x = q.x + Math.cos(a) * r, z = q.z + Math.abs(Math.sin(a)) * r + 0.3, i = Math.floor((x - N.x0) / N.C), j = Math.floor((z - N.z0) / N.C); let ok = z < s.door.z - 1.4; for (let u = -1; u <= 1 && ok; u++) for (let w = -1; w <= 1; w++) if (N.b[(j + w) * N.nx + i + u] !== 0) ok = false; if (ok && Math.abs(x - s.door.x) > 0.75 && Math.hypot(x - q.x, z - q.z) > 0.95) at = [x, z]; } if (!at) return;
    const list = [], R = 4; for (let y = 0; y < R; y++) for (let i = 0; i < R - y; i++) for (let j = 0; j < R - y; j++) list.push([(i - (R - y - 1) / 2) * 0.095, 0.06 + y * 0.121, (j - (R - y - 1) / 2) * 0.095]); const m = new THREE.InstancedMesh(this.canGeo, this.canMat, list.length), w = this.world(s, ...at), M = new THREE.Matrix4(), C = new THREE.Color(), cs = pick([['#b3261e', '#f2ead6'], ['#1f5fa0', '#e8e4da'], ['#e2a21b', '#7a2a1a'], ['#2f7a44', '#f0e6c8']]); list.forEach((p, i) => { M.makeTranslation(...p); m.setMatrixAt(i, M); m.setColorAt(i, C.set(cs[i % 3 ? 0 : 1])); }); m.position.set(w.x, s.f.y, w.z); m.rotation.y = s.f.a; m.castShadow = m.receiveShadow = true; this.g.scene.add(m); s.stack = { mesh: m, list, x: w.x, z: w.z, y: s.f.y, cs };
  }
  /** Knock the pyramid flying. */
  topple(s, vx, vz) { const k = s.stack, g = this.g; if (!k) return; s.stack = null; k.mesh.removeFromParent(); const q = new THREE.Quaternion(); k.list.forEach((p, i) => { const c = Math.cos(s.f.a), n = Math.sin(s.f.a), P2 = { x: k.x + p[0] * c + p[2] * n, y: k.y + p[1] + 0.02, z: k.z - p[0] * n + p[2] * c }, up = 0.25 + p[1] * 1.6; const m = (this.canM ??= {})[k.cs[i % 3 ? 0 : 1]] ??= (() => { const t = propMaterial({ roughness: 0.35, metalness: 0.4, vertexColors: false }, 'can'); t.color.set(k.cs[i % 3 ? 0 : 1]); return t; })(); g.physics.chunk(this.canGeo, m, P2, q, { x: vx * up + rand(-0.6, 0.6), y: rand(0.3, 1.6), z: vz * up + rand(-0.6, 0.6) }, rand(14, 22), [0.04, 0.06, 0.04], 0.4); }); g.audio?.clatter(k); const kp = s.keeper; if (kp && !kp.dead && kp.state === 'post') setTimeout(() => kp.say?.('mess'), 700); }
  debris() { const s = this.here, k = s?.stack, p = this.g.player; if (k && !p.vehicle) { const d = Math.hypot(p.pos.x - k.x, p.pos.z - k.z); if (d < 0.52 && p.pos.y < k.y + 0.5) this.topple(s, p.vel.x * 0.9, p.vel.z * 0.9); } }
  /** A bullet's path through a room: tins jump, windows break. */
  shot(o, d, t) { for (const s of this.live) { const k = s.stack; if (!k) continue; const dx = k.x - o.x, dz = k.z - o.z, al = dx * d.x + dz * d.z; if (al < 0 || al > t) continue; const y = o.y + d.y * al - k.y; if (y > 0 && y < 0.55 && Math.hypot(dx - d.x * al, dz - d.z * al) < 0.24) this.topple(s, d.x * 4, d.z * 4); } }
}


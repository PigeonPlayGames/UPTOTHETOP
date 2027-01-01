// Rapier world: terrain, buildings, street furniture and loose debris.
import * as THREE from 'three';
import RAPIER from '../../lib/rapier.js';
import { PLATFORMS, DECKS } from '../world/layout.js';
import { rand } from './util.js';

export { RAPIER };
export const GROUP = { edge: 0x00080002, plane: 0x00020007, world: 0x0001ffff, car: 0x0002ffff, debris: 0x00040007 };
const HEAVY = new Set(['lamp', 'globe', 'signal', 'kiosk', 'postbox', 'bollard']);
const CELL = 96, key = (x, z) => Math.floor(x / CELL) * 1000 + Math.floor(z / CELL);
const pa = new THREE.Vector3(), qa = new THREE.Quaternion();
export class Physics {
  constructor(game) { this.g = game; this.debris = []; this.cells = new Map(); }
  async init(city) {
    await RAPIER.init(); const w = (this.world = new RAPIER.World({ x: 0, y: -13, z: 0 })); w.timestep = 1 / 60;
    // terrain from the same height function the wheels use, at 6 m spacing
    for (const [x0, x1, z0, z1, s] of [[-1080, 906, -1240, 680, 6], [1000, 3136, -1096, 1000, 8]]) { const nc = (x1 - x0) / s, nr = (z1 - z0) / s, h = new Float32Array((nc + 1) * (nr + 1)); for (let c = 0; c <= nc; c++) for (let r = 0; r <= nr; r++) { const x = x0 + c * s, z = z0 + r * s; h[c * (nr + 1) + r] = city.groundNatural(x, z) - 0.12; }
    w.createCollider(RAPIER.ColliderDesc.heightfield(nr, nc, h, { x: x1 - x0, y: 1, z: z1 - z0 }).setTranslation((x0 + x1) / 2, 0, (z0 + z1) / 2).setFriction(0.6).setCollisionGroups(GROUP.world)); }
    const box = (x, y, z, hx, hy, hz, a, fr = 0.35) => w.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) }).setFriction(fr).setRestitution(0.15).setCollisionGroups(GROUP.world));
    this.box = box; for (const b of city.solids) if (!b.soft && !b.foot) this.file(b, b.x, b.z, () => this.shape(b)); for (const p of PLATFORMS) box((p.x0 + p.x1) / 2, p.y - 1.62, (p.z0 + p.z1) / 2, (p.x1 - p.x0) / 2, 1.5, (p.z1 - p.z0) / 2, 0);
    for (const d of DECKS) { const tilt = -Math.atan2(d.yb - d.ya, d.hz * 2), T = 0.6, q = qa.setFromEuler(new THREE.Euler(tilt, d.a, 0, 'YXZ')); w.createCollider(RAPIER.ColliderDesc.cuboid(d.hx, T, d.hz / Math.cos(tilt)).setTranslation(d.x, (d.ya + d.yb) / 2 - T - 0.12, d.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }).setFriction(0.5).setCollisionGroups(GROUP.world)); }
    for (const t of city.props.trees) this.file(t, t.x, t.z, () => w.createCollider(RAPIER.ColliderDesc.cylinder(2, t.r).setTranslation(t.x, t.y + 1.8, t.z).setCollisionGroups(GROUP.world)));
    // edge of the world
    for (const c of [box(-1060, 40, -260, 2, 60, 1000, 0), box(-90, 40, -1176, 1000, 80, 2, 0)]) c.setCollisionGroups(GROUP.edge);
    for (const it of city.props.items) if (HEAVY.has(it.kind)) { const k = city.props.kinds[it.kind]; this.file(it, it.x, it.z, () => w.createCollider(RAPIER.ColliderDesc.cylinder(k.h / 2, k.r * (it.kind === 'kiosk' ? 1 : 1.2)).setTranslation(it.x, it.y + k.h / 2, it.z).setCollisionGroups(GROUP.world))); }
    w.step();
  }
  shape(b) { const c = b.r ? this.world.createCollider(RAPIER.ColliderDesc.cylinder((b.y1 - b.y0) / 2, b.r).setTranslation(b.x, (b.y0 + b.y1) / 2, b.z).setFriction(0.35).setRestitution(0.15).setCollisionGroups(GROUP.world)) : this.box(b.x, (b.y0 + b.y1) / 2, b.z, b.hx, (b.y1 - b.y0) / 2, b.hz, b.a); c.solid = b; return c; }
  /** Walls, trees and lamp posts are kept in 96 m squares, and only the squares near something that moves are handed to the physics. */
  file(o, x, z, make) { const k = key(x, z); let c = this.cells.get(k); if (!c) this.cells.set(k, (c = { on: false, l: [] })); o.ent = { o, make, off: false, c }; c.l.push(o.ent); }
  live(c, on) { c.on = on; for (const e of c.l) { if (on) { if (!e.off && !e.o.col) e.o.col = e.make(); } else if (e.o.col) { this.world.removeCollider(e.o.col, false); e.o.col = null; } } }
  stream() {
    const g = this.g, f = g.focus; if (!f) return; const k = key(f.x, f.z), ring = (x, z, r, fn) => { const i = Math.floor(x / CELL), j = Math.floor(z / CELL); for (let a = i - r; a <= i + r; a++) for (let b = j - r; b <= j + r; b++) fn(a * 1000 + b); }; this.sT = (this.sT || 0) - 1;
    if (k !== this.fk || this.sT < 0) { this.fk = k; this.sT = 20; const W = (this.want = new Set()), now = (q) => { W.add(q); const c = this.cells.get(q); if (c && !c.on) this.live(c, true); }; ring(f.x, f.z, 1, now); for (const v of g.vehicles || []) if (!v.gone && !v.asleep) ring(v.pos.x, v.pos.z, v.isMine ? 1 : 0, now); ring(f.x, f.z, 3, (q) => W.add(q)); for (const v of g.vehicles || []) if (!v.gone) ring(v.pos.x, v.pos.z, 1, (q) => W.add(q)); this.todo = [...W].filter((q) => this.cells.get(q)?.on === false); this.done = []; for (const [q, c] of this.cells) if (c.on && !W.has(q)) this.done.push(c); }
    if (this.todo?.length) { const c = this.cells.get(this.todo.shift()); if (!c.on) this.live(c, true); } else if (this.done?.length) { const c = this.done.shift(); if (c.on) this.live(c, false); }
  }
  addSolid(b) { if (b.ent) { b.ent.off = false; if (b.ent.c.on && !b.col) b.col = b.ent.make(); } else b.col = this.shape(b); }
  removeSolid(b) { if (b.ent) b.ent.off = true; if (b.col) { this.world.removeCollider(b.col, false); b.col = null; } }
  /** Turn a standing prop into a tumbling body. */
  knock(it, vel, power = 1) {
    if (!it.up) return; it.up = false; const g = this.g, k = g.city.props.kinds[it.kind]; g.city.props.dirty = true; this.removeSolid(it);
    const flat = k.h > 2 ? RAPIER.ColliderDesc.capsule(k.h / 2 - 0.15, 0.14) : RAPIER.ColliderDesc.cuboid(k.r * 0.8, k.h / 2, k.r * 0.8), q = { x: 0, y: Math.sin(it.a / 2), z: 0, w: Math.cos(it.a / 2) };
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(it.x, it.y + k.h / 2 + 0.05, it.z).setRotation(q).setLinvel(vel.x * 0.8 * power, 1.5 + Math.hypot(vel.x, vel.z) * 0.13, vel.z * 0.8 * power).setAngvel({ x: vel.z * rand(0.15, 0.5), y: rand(-3, 3), z: -vel.x * rand(0.15, 0.5) }).setAngularDamping(0.6).setLinearDamping(0.2));
    this.world.createCollider(flat.setMass(k.mass).setFriction(0.6).setRestitution(0.25).setCollisionGroups(GROUP.debris), body);
    const mesh = new THREE.Mesh(k.geo, k.mat); mesh.castShadow = mesh.receiveShadow = true; g.scene.add(mesh); this.debris.push({ body, mesh, h: k.h, life: 24, it }); if (this.debris.length > 36) this.drop(this.debris[0]);
    g.audio?.impact(it, k.mass > 60 ? 0.8 : 0.45, k.mass > 60 ? 'metal' : 'light'); if (k.explosive) { it.fuse = 0.25; } if (it.kind === 'lamp' || it.kind === 'globe') g.fx.sparks(new THREE.Vector3(it.x, it.y + 1, it.z), 14);
  }
  /** Loose chunk (used for car parts and shell cases). */
  chunk(geo, mat, pos, quat, vel, life = 8, half = [0.2, 0.05, 0.2], mass = 6) {
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y, pos.z).setRotation(quat).setLinvel(vel.x, vel.y, vel.z).setAngvel({ x: rand(-8, 8), y: rand(-8, 8), z: rand(-8, 8) })); this.world.createCollider(RAPIER.ColliderDesc.cuboid(...half).setMass(mass).setFriction(0.6).setRestitution(0.2).setCollisionGroups(GROUP.debris), body); const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = true; this.g.scene.add(mesh); this.debris.push({ body, mesh, h: 0, life, own: true }); if (this.debris.length > 36) this.drop(this.debris[0]);
  }
  drop(d) { const i = this.debris.indexOf(d); if (i >= 0) this.debris.splice(i, 1); this.world.removeRigidBody(d.body); d.mesh.removeFromParent(); if (d.it && !d.gone) this.respawn(d.it); }
  /** Street furniture comes back once nobody is looking. */
  respawn(it) { (this.back ??= []).push({ it, t: 60 }); }
  update(dt, k = 1) {
    for (const d of [...this.debris]) { const p = d.body.translation(), r = d.body.rotation(); qa.set(r.x, r.y, r.z, r.w); if (d.pp) { d.mesh.position.lerpVectors(d.pp, pa.set(p.x, p.y, p.z), k); d.mesh.quaternion.slerpQuaternions(d.pq, qa, k); } else { d.mesh.position.set(p.x, p.y, p.z); d.mesh.quaternion.copy(qa); } if (d.h) d.mesh.translateY(-d.h / 2); d.life -= dt; if (d.it?.fuse > 0 && (d.it.fuse -= dt) <= 0) { this.g.explode(new THREE.Vector3(p.x, p.y, p.z), 6.5, 'barrel'); this.drop(d); continue; } if (d.life <= 0 || p.y < -4) this.drop(d); }
    if (this.back) for (const b of [...this.back]) { b.t -= dt; const c = this.g.camera.position; if (b.t <= 0 && Math.hypot(b.it.x - c.x, b.it.z - c.z) > 170) { this.back.splice(this.back.indexOf(b), 1); b.it.up = true; b.it.fuse = 0; this.g.city.props.dirty = true; const k = this.g.city.props.kinds[b.it.kind]; if (b.it.ent) this.addSolid(b.it); } }
  }
  step() { this.stream(); for (const d of this.debris) { const p = d.body.translation(), r = d.body.rotation(); (d.pp ??= new THREE.Vector3()).set(p.x, p.y, p.z); (d.pq ??= new THREE.Quaternion()).set(r.x, r.y, r.z, r.w); } this.world.step(); }
}

// Rapier world: terrain, buildings, street furniture and loose debris.
import * as THREE from 'three';
import RAPIER from '../../lib/rapier.js';
import { PLATFORMS } from '../world/layout.js';
import { rand } from './util.js';

export { RAPIER };
export const GROUP = { world: 0x0001ffff, car: 0x0002ffff, debris: 0x00040007 };
const HEAVY = new Set(['lamp', 'globe', 'signal', 'kiosk', 'postbox', 'bollard']);
const pa = new THREE.Vector3(), qa = new THREE.Quaternion();
export class Physics {
  constructor(game) { this.g = game; this.debris = []; }
  async init(city) {
    await RAPIER.init(); const w = (this.world = new RAPIER.World({ x: 0, y: -13, z: 0 })); w.timestep = 1 / 60;
    // terrain from the same height function the wheels use, at 6 m spacing
    const x0 = -960, x1 = 780, z0 = -1000, z1 = 680, s = 6, nc = (x1 - x0) / s, nr = (z1 - z0) / s, h = new Float32Array((nc + 1) * (nr + 1)); for (let c = 0; c <= nc; c++) for (let r = 0; r <= nr; r++) { const x = x0 + c * s, z = z0 + r * s; h[c * (nr + 1) + r] = city.groundNatural(x, z) - 0.12; }
    w.createCollider(RAPIER.ColliderDesc.heightfield(nr, nc, h, { x: x1 - x0, y: 1, z: z1 - z0 }).setTranslation((x0 + x1) / 2, 0, (z0 + z1) / 2).setFriction(0.6).setCollisionGroups(GROUP.world));
    const box = (x, y, z, hx, hy, hz, a, fr = 0.35) => w.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) }).setFriction(fr).setRestitution(0.15).setCollisionGroups(GROUP.world));
    this.box = box; for (const b of city.solids) this.addSolid(b); for (const p of PLATFORMS) box((p.x0 + p.x1) / 2, p.y - 1.62, (p.z0 + p.z1) / 2, (p.x1 - p.x0) / 2, 1.5, (p.z1 - p.z0) / 2, 0);
    for (const t of city.props.trees) w.createCollider(RAPIER.ColliderDesc.cylinder(2, t.r).setTranslation(t.x, t.y + 1.8, t.z).setCollisionGroups(GROUP.world));
    // edge of the world
    box(-930, 40, -160, 2, 60, 900, 0); box(-90, 40, -985, 900, 80, 2, 0);
    for (const it of city.props.items) if (HEAVY.has(it.kind)) { const k = city.props.kinds[it.kind]; it.col = w.createCollider(RAPIER.ColliderDesc.cylinder(k.h / 2, k.r * (it.kind === 'kiosk' ? 1 : 1.2)).setTranslation(it.x, it.y + k.h / 2, it.z).setCollisionGroups(GROUP.world)); }
    w.step();
  }
  addSolid(b) { b.col = b.r ? this.world.createCollider(RAPIER.ColliderDesc.cylinder((b.y1 - b.y0) / 2, b.r).setTranslation(b.x, (b.y0 + b.y1) / 2, b.z).setFriction(0.35).setRestitution(0.15).setCollisionGroups(GROUP.world)) : this.box(b.x, (b.y0 + b.y1) / 2, b.z, b.hx, (b.y1 - b.y0) / 2, b.hz, b.a); b.col.solid = b; }
  removeSolid(b) { if (b.col) { this.world.removeCollider(b.col, false); b.col = null; } }
  /** Turn a standing prop into a tumbling body. */
  knock(it, vel, power = 1) {
    if (!it.up) return; it.up = false; const g = this.g, k = g.city.props.kinds[it.kind]; g.city.props.dirty = true; if (it.col) { this.world.removeCollider(it.col, false); it.col = null; }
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
    if (this.back) for (const b of [...this.back]) { b.t -= dt; const c = this.g.camera.position; if (b.t <= 0 && Math.hypot(b.it.x - c.x, b.it.z - c.z) > 170) { this.back.splice(this.back.indexOf(b), 1); b.it.up = true; b.it.fuse = 0; this.g.city.props.dirty = true; const k = this.g.city.props.kinds[b.it.kind]; if (HEAVY.has(b.it.kind)) b.it.col = this.world.createCollider(RAPIER.ColliderDesc.cylinder(k.h / 2, k.r * 1.2).setTranslation(b.it.x, b.it.y + k.h / 2, b.it.z).setCollisionGroups(GROUP.world)); } }
  }
  step() { for (const d of this.debris) { const p = d.body.translation(), r = d.body.rotation(); (d.pp ??= new THREE.Vector3()).set(p.x, p.y, p.z); (d.pq ??= new THREE.Quaternion()).set(r.x, r.y, r.z, r.w); } this.world.step(); }
}

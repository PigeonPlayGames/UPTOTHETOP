// Verlet ragdoll: fifteen joints with stick constraints, mapped back onto the skeleton.
import * as THREE from 'three';
const NAMES = ['hips', 'chest', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];
const STICK = [[0, 1], [1, 2], [1, 3], [1, 6], [3, 6], [0, 9], [0, 12], [9, 12], [3, 9], [6, 12], [3, 12], [6, 9], [0, 3], [0, 6], [2, 3], [2, 6], [3, 4], [4, 5], [6, 7], [7, 8], [9, 10], [10, 11], [12, 13], [13, 14]];
const MINS = [[2, 0, 0.42], [11, 9, 0.35], [14, 12, 0.35], [10, 13, 0.16], [11, 14, 0.16], [5, 3, 0.2], [8, 6, 0.2], [5, 0, 0.16], [8, 0, 0.16], [2, 10, 0.4], [2, 13, 0.4]];
const RAD = [0.12, 0.13, 0.12, 0.07, 0.05, 0.05, 0.07, 0.05, 0.05, 0.09, 0.06, 0.06, 0.09, 0.06, 0.06];
const X = new THREE.Vector3(1, 0, 0), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion();
export class Ragdoll {
  constructor(g, person, vel, impulse = null, at = null) {
    this.g = g; this.person = person; person.root.updateMatrixWorld(true); this.p = NAMES.map((n) => person.b[n].getWorldPosition(new THREE.Vector3())); this.o = this.p.map((p) => p.clone()); this.len = STICK.map(([i, j]) => this.p[i].distanceTo(this.p[j])); const dt = 1 / 60;
    this.p.forEach((p, i) => { let k = 1; if (impulse) { const d = at ? p.distanceTo(at) : 0.5; k = Math.max(0.35, 1.5 - d); a.copy(vel).addScaledVector(impulse, k); } else a.copy(vel); a.x += (Math.random() - 0.5) * 0.8; a.z += (Math.random() - 0.5) * 0.8; this.o[i].addScaledVector(a, -dt); }); this.t = 0; this.still = 0;
    this.bind = {}; const sk = person.skeleton; for (const n of Object.keys(person.b)) { const i = sk.bones.indexOf(person.b[n]); a.setFromMatrixPosition(m.copy(sk.boneInverses[i]).invert()); this.bind[n] = a.clone(); } this.apply();
  }
  step(dt) {
    this.t += dt; const g = this.g, P = this.p, O = this.o; let mv = 0; for (let i = 0; i < 15; i++) { const p = P[i], o = O[i], vx = (p.x - o.x) * 0.992, vy = (p.y - o.y) * 0.992, vz = (p.z - o.z) * 0.992; o.copy(p); p.x += vx; p.y += vy - 13 * dt * dt; p.z += vz; mv += Math.abs(vx) + Math.abs(vy) + Math.abs(vz); }
    for (let k = 0; k < 7; k++) { STICK.forEach(([i, j], s) => { a.subVectors(P[j], P[i]); const l = a.length() || 1e-4, d = ((l - this.len[s]) / l) * 0.5; P[i].addScaledVector(a, d); P[j].addScaledVector(a, -d); }); for (const [i, j, r] of MINS) { a.subVectors(P[j], P[i]); const l = a.length() || 1e-4; if (l < r) { const d = ((l - r) / l) * 0.5; P[i].addScaledVector(a, d); P[j].addScaledVector(a, -d); } }
      for (let i = 0; i < 15; i++) { const p = P[i], y = g.city.ground(p.x, p.z) + RAD[i]; if (p.y < y) { const sea = y < -1; if (sea) { if (p.y < -0.25) { p.y += (-0.25 - p.y) * 0.02; O[i].lerp(p, 0.04); } continue; } p.y = y; const o = O[i]; o.x += (p.x - o.x) * 0.3; o.z += (p.z - o.z) * 0.3; o.y = Math.max(o.y, p.y - 0.01); } } }
    for (const i of [0, 1, 2]) g.city.resolveCircle(P[i], 0.16, P[i].y - 0.3, 0.6); for (const v of g.vehicles) { if (v.pos.distanceToSquared(P[0]) > 40) continue; for (let i = 0; i < 15; i++) { const p = P[i], h = v.contains(p.x, p.z, 0.05); if (h && p.y < v.pos.y + v.spec.H && p.y > v.pos.y + 0.25) { const dx = v.spec.W / 2 + 0.05 - Math.abs(h.lx), up = v.pos.y + v.spec.H - p.y; if (dx < up || Math.abs(h.lz) > v.spec.L * 0.2) { const s = Math.sign(h.lx) || 1; p.x += v.fwd.z * s * dx * 0.3; p.z -= v.fwd.x * s * dx * 0.3; } else p.y += up * 0.3; if (v.speed > 3) { O[i].x = p.x - v.vel.x * dt * 0.8; O[i].z = p.z - v.vel.z * dt * 0.8; } } } }
    this.still = mv < 0.05 ? this.still + dt : 0; this.apply();
  }
  apply() {
    const P = this.p, B = this.person.b, root = this.person.root; root.position.copy(P[0]); root.rotation.set(0, 0, 0); this.person.inner.position.y = 0; const sc = this.person.inner.scale.x; const basis = (l, r, up, lo, out) => { a.subVectors(l, r).normalize(); b.subVectors(up, lo).normalize(); c.crossVectors(a, b).normalize(); b.crossVectors(c, a); return out.setFromRotationMatrix(m.makeBasis(a, b, c)); };
    const H = basis(P[9], P[12], P[1], P[0], new THREE.Quaternion()), C = basis(P[3], P[6], P[2], P[1], new THREE.Quaternion()); B.hips.position.set(0, 0, 0); B.hips.quaternion.copy(H); q.copy(H).slerp(C, 0.5); B.spine.quaternion.copy(q2.copy(H).invert().multiply(q)); B.chest.quaternion.copy(q2.copy(q).invert().multiply(C)); B.neck.quaternion.identity();
    a.subVectors(P[2], P[1]).normalize(); q.setFromUnitVectors(b.set(0, 1, 0).applyQuaternion(C), a).multiply(C); q3.copy(C).slerp(q, 0.6); B.head.quaternion.copy(q2.copy(C).invert().multiply(q3));
    const limb = (n, i, k, n2, j, l, pq) => { const d1 = b.subVectors(this.bind[n2], this.bind[n]).normalize().clone(), w = new THREE.Quaternion().setFromUnitVectors(c.copy(d1).applyQuaternion(pq), a.subVectors(P[k], P[i]).normalize()).multiply(pq); B[n].quaternion.copy(q2.copy(pq).invert().multiply(w)); const e = NAMES[l], d2 = b.subVectors(this.bind[e], this.bind[n2]).normalize().clone(), w2 = new THREE.Quaternion().setFromUnitVectors(c.copy(d2).applyQuaternion(w), a.subVectors(P[l], P[j]).normalize()).multiply(w); B[n2].quaternion.copy(q2.copy(w).invert().multiply(w2)); };
    limb('armL', 3, 4, 'foreL', 4, 5, C); limb('armR', 6, 7, 'foreR', 7, 8, C); limb('thighL', 9, 10, 'shinL', 10, 11, H); limb('thighR', 12, 13, 'shinR', 13, 14, H); for (const n of ['handL', 'handR', 'footL', 'footR']) B[n].quaternion.identity(); void sc; void X;
  }
}

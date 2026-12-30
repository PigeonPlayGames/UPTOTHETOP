// Street furniture. Repeated objects are instanced and only drawn near the camera; most can be
// knocked over, at which point the instance is swapped for a tumbling physics body.
import * as THREE from 'three';
import { propMaterial, foliageMaterial, foliageShadow } from '../render/materials.js';
import { leafTexture } from '../render/textures.js';
import { L } from './builder.js';
import { rng } from '../core/util.js';

/** Small vertex-coloured mesh builder for one-off models. */
export class Kit {
  constructor() { this.p = []; this.n = []; this.c = []; this.i = []; this.m = new THREE.Matrix4(); this.nm = new THREE.Matrix3(); }
  add(geo, col, pos = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1]) {
    this.m.compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scl)); this.nm.getNormalMatrix(this.m);
    const g = geo.index ? geo : geo, P = g.attributes.position, N = g.attributes.normal, base = this.p.length / 3, v = new THREE.Vector3(), c = new THREE.Color(col);
    for (let k = 0; k < P.count; k++) { v.fromBufferAttribute(P, k).applyMatrix4(this.m); this.p.push(v.x, v.y, v.z); v.fromBufferAttribute(N, k).applyMatrix3(this.nm).normalize(); this.n.push(v.x, v.y, v.z); this.c.push(c.r, c.g, c.b); }
    if (g.index) for (let k = 0; k < g.index.count; k++) this.i.push(base + g.index.getX(k)); else for (let k = 0; k < P.count; k++) this.i.push(base + k);
    return this;
  }
  box(w, h, d, col, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { return this.add(new THREE.BoxGeometry(w, h, d), col, [x, y, z], [rx, ry, rz]); }
  cyl(r0, r1, h, col, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, seg = 10) { return this.add(new THREE.CylinderGeometry(r1, r0, h, seg), col, [x, y, z], [rx, ry, rz]); }
  ball(r, col, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) { return this.add(new THREE.SphereGeometry(r, 12, 8), col, [x, y, z], [0, 0, 0], [sx, sy, sz]); }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); g.computeBoundingSphere(); return g; }
}

const KINDS = {
  lamp: { r: 0.12, h: 7.4, mass: 90, brk: 5.5, make: (k) => k.cyl(0.16, 0.13, 1.1, 0x23282b, 0, 0.55).cyl(0.09, 0.06, 6.4, 0x2b3033, 0, 3.9).cyl(0.045, 0.04, 1.9, 0x2b3033, 0, 7.1, 0.85, 1.32).box(0.26, 0.1, 0.7, 0x2b3033, 0, 7.38, 1.9), glow: (k) => k.box(0.2, 0.04, 0.56, 0xffffff, 0, 7.31, 1.9) },
  globe: { r: 0.13, h: 4.2, mass: 80, brk: 5, make: (k) => k.cyl(0.2, 0.12, 0.8, 0x1d3a3a, 0, 0.4).cyl(0.07, 0.05, 3.1, 0x1d3a3a, 0, 2.3).box(1.3, 0.06, 0.06, 0x1d3a3a, 0, 3.7), glow: (k) => k.ball(0.2, 0xffffff, 0.62, 3.95).ball(0.2, 0xffffff, -0.62, 3.95).ball(0.23, 0xffffff, 0, 4.2) },
  signal: { r: 0.12, h: 3.6, mass: 90, brk: 6, make: (k) => k.cyl(0.08, 0.07, 3.2, 0x2a2d30, 0, 1.6).box(0.34, 1.0, 0.24, 0x101214, 0, 3.05, 0.1).box(0.46, 1.12, 0.03, 0xf2f2f2, 0, 3.05, -0.04).box(0.44, 1.1, 0.035, 0x0c0e10, 0, 3.05, -0.035) },
  bin: { r: 0.3, h: 1.05, mass: 18, brk: 1.5, make: (k) => k.cyl(0.27, 0.3, 0.95, 0x1c2a26, 0, 0.48).cyl(0.31, 0.31, 0.09, 0x33423d, 0, 0.98).cyl(0.31, 0.31, 0.05, 0xc7a23c, 0, 0.72) },
  bollard: { r: 0.13, h: 0.95, mass: 25, brk: 3.5, make: (k) => k.cyl(0.13, 0.1, 0.85, 0x17191b, 0, 0.42).ball(0.12, 0x17191b, 0, 0.86).cyl(0.115, 0.113, 0.1, 0xd9d9d4, 0, 0.7) },
  bench: { r: 0.6, h: 0.85, mass: 35, brk: 2.5, make: (k) => { for (const x of [-0.75, 0.75]) k.box(0.07, 0.45, 0.5, 0x1a1c1e, x, 0.22, 0).box(0.06, 0.5, 0.06, 0x1a1c1e, x, 0.66, -0.24, -0.15); for (const z of [-0.15, 0.02, 0.19]) k.box(1.8, 0.05, 0.13, 0x7a5a3a, 0, 0.47, z); for (const y of [0.62, 0.8]) k.box(1.8, 0.12, 0.04, 0x7a5a3a, 0, y, -0.27, -0.15); return k; } },
  cone: { r: 0.2, h: 0.7, mass: 3, brk: 0.4, make: (k) => k.box(0.42, 0.05, 0.42, 0x1a1a1a, 0, 0.025).cyl(0.16, 0.03, 0.66, 0xe2571b, 0, 0.36).cyl(0.115, 0.075, 0.17, 0xf5f5f0, 0, 0.42) },
  crate: { r: 0.55, h: 1, mass: 30, brk: 1.4, make: (k) => { k.box(0.96, 0.96, 0.96, 0x8d6c46, 0, 0.5); for (const s of [-1, 1]) for (const y of [0.08, 0.92]) k.box(1.02, 0.12, 0.06, 0x6c5030, 0, y, s * 0.49).box(0.06, 0.12, 1.02, 0x6c5030, s * 0.49, y, 0); return k; } },
  pallet: { r: 0.6, h: 0.16, mass: 14, brk: 1, make: (k) => { for (const z of [-0.5, 0, 0.5]) k.box(1.2, 0.09, 0.1, 0x7c6343, 0, 0.05, z); for (let i = 0; i < 6; i++) k.box(0.14, 0.025, 1.1, 0x9a7d57, -0.52 + i * 0.208, 0.11, 0); return k; } },
  barrel: { r: 0.32, h: 0.92, mass: 26, brk: 1.4, explosive: true, make: (k) => { k.cyl(0.3, 0.3, 0.9, 0xb0301f, 0, 0.45, 0, 0, 0, 0, 14); for (const y of [0.05, 0.32, 0.6, 0.87]) k.cyl(0.315, 0.315, 0.04, 0x8d2417, 0, y, 0, 0, 0, 0, 14); return k.box(0.3, 0.26, 0.02, 0xf0c419, 0, 0.46, 0.3); } },
  kiosk: { r: 0.5, h: 2.4, mass: 140, brk: 6.5, make: (k) => { k.box(0.95, 0.16, 0.95, 0x12333c, 0, 0.08).box(1, 0.26, 1, 0x174854, 0, 2.3); for (const x of [-0.43, 0.43]) for (const z of [-0.43, 0.43]) k.box(0.09, 2.1, 0.09, 0x174854, x, 1.15, z); return k.box(0.04, 1.9, 0.8, 0x9fc2c6, -0.43, 1.2, 0).box(0.8, 1.9, 0.04, 0x9fc2c6, 0, 1.2, -0.43).box(0.3, 0.42, 0.14, 0x1c1c1c, 0, 1.4, -0.33); } },
  aboard: { r: 0.32, h: 0.95, mass: 7, brk: 0.8, make: (k) => { for (const s of [-1, 1]) k.box(0.56, 0.92, 0.03, 0x4a3018, 0, 0.45, s * 0.14, s * -0.22).box(0.47, 0.74, 0.034, 0x14191a, 0, 0.47, s * 0.14, s * -0.22).box(0.3, 0.05, 0.037, 0xe8dcc0, 0, 0.7, s * 0.091, s * -0.22).box(0.36, 0.025, 0.037, 0xd9a441, 0, 0.57, s * 0.12, s * -0.22).box(0.28, 0.025, 0.037, 0xe8dcc0, 0.02, 0.48, s * 0.14, s * -0.22).box(0.32, 0.025, 0.037, 0xe8dcc0, 0, 0.39, s * 0.16, s * -0.22); return k; } },
  table: { r: 0.36, h: 0.74, mass: 12, brk: 1, make: (k) => k.cyl(0.35, 0.35, 0.03, 0xb9bdc0, 0, 0.72, 0, 0, 0, 0, 18).cyl(0.025, 0.025, 0.7, 0x2a2c2e, 0, 0.36).cyl(0.22, 0.2, 0.03, 0x2a2c2e, 0, 0.02, 0, 0, 0, 0, 14).cyl(0.035, 0.045, 0.09, 0xf2efe6, 0.1, 0.78, 0.05).cyl(0.03, 0.03, 0.11, 0x8a2a1a, -0.12, 0.79, -0.08) },
  chair: { r: 0.25, h: 0.85, mass: 4, brk: 0.6, make: (k) => { for (const x of [-0.17, 0.17]) for (const z of [-0.17, 0.17]) k.cyl(0.013, 0.013, 0.45, 0x2a2c2e, x, 0.22, z); for (const x of [-0.17, 0.17]) k.cyl(0.013, 0.013, 0.42, 0x2a2c2e, x, 0.65, -0.19, -0.1); k.box(0.4, 0.025, 0.4, 0x8a5f36, 0, 0.45); for (const y of [0.62, 0.74, 0.84]) k.box(0.36, 0.06, 0.018, 0x8a5f36, 0, y, -0.2, -0.1); return k; } },
  produce: { r: 0.5, h: 0.95, mass: 30, brk: 1.4, make: (k) => { for (const s of [-1, 1]) k.box(0.05, 0.6, 0.5, 0x6a4a2a, s * 0.44, 0.3, 0); const C = [0xc8401e, 0x4f8a2a, 0xe0962a, 0xb8c43a, 0x8a2a3a, 0xe8c040]; for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const x = -0.23 + j * 0.46, y = 0.5 + i * 0.22, z = 0.12 - i * 0.26, c = C[(i * 2 + j + 1) % 6]; k.box(0.44, 0.13, 0.3, 0x9a7446, x, y, z, 0.25).box(0.4, 0.1, 0.26, 0x2a1c10, x, y + 0.035, z, 0.25); for (let q = 0; q < 12; q++) k.ball(0.052, c, x - 0.15 + (q % 4) * 0.1, y + 0.09 - Math.floor(q / 4) * 0.022 + 0.022, z - 0.08 + Math.floor(q / 4) * 0.085); } return k; } },
  flowers: { r: 0.5, h: 0.95, mass: 20, brk: 1, make: (k) => { const C = [0xd0405a, 0xf0c040, 0xf4efe6, 0x8a4ab0, 0xe87a3a]; for (let i = 0; i < 5; i++) { const x = -0.38 + (i % 3) * 0.38 + (i > 2 ? 0.19 : 0), z = i > 2 ? -0.18 : 0.12, y = i > 2 ? 0.28 : 0; k.cyl(0.11, 0.14, 0.34, 0x6a7276, x, y + 0.17, z); for (let q = 0; q < 9; q++) { const a = q * 2.4, r = 0.035 * Math.sqrt(q) * 1.5; k.cyl(0.005, 0.005, 0.24, 0x2f5a24, x + Math.cos(a) * r, y + 0.42, z + Math.sin(a) * r).ball(0.042, C[i], x + Math.cos(a) * r * 1.5, y + 0.55 - r * 0.6, z + Math.sin(a) * r * 1.5, 1, 0.75, 1); } } k.box(0.7, 0.28, 0.3, 0x6a4a2a, 0, 0.13, -0.2); return k; } },
  bins: { r: 0.5, h: 0.9, mass: 24, brk: 1.4, make: (k) => { k.cyl(0.2, 0.23, 0.5, 0x8f979a, -0.25, 0.25, 0, 0, 0, 0, 12).cyl(0.2, 0.23, 0.5, 0x8f979a, -0.24, 0.42, 0.01, 0, 0, 0, 12).box(0.4, 0.36, 0.34, 0x2f6a4a, 0.24, 0.18); for (let i = 0; i < 4; i++) k.cyl(0.013, 0.013, 1.0, 0xa8824e, 0.12 + i * 0.08, 0.66, 0, 0, 0, 0.04 * (i - 1.5)).box(0.11, 0.09, 0.025, [0x8a2a1a, 0x33383a, 0x2a4a6a, 0x8a8a3a][i], 0.12 + i * 0.08 - 0.04 * (i - 1.5) * 0.5, 1.15, 0); return k; } },
  postbox: { r: 0.25, h: 1.4, mass: 90, brk: 5, make: (k) => k.cyl(0.25, 0.25, 0.14, 0x101010, 0, 0.07).cyl(0.22, 0.22, 1.2, 0x1e5b56, 0, 0.74, 0, 0, 0, 0, 14).cyl(0.26, 0.1, 0.14, 0x1e5b56, 0, 1.4, 0, 0, 0, 0, 14).box(0.22, 0.04, 0.04, 0x050505, 0, 1.18, 0.21) },
};

export class Props {
  constructor(scene, quality) { this.scene = scene; this.q = quality; this.kinds = {}; this.items = []; this.grid = new Map(); this.beacons = []; this.trees = []; this.timer = 0; this.leaf = []; this.broken = []; }
  add(kind, x, y, z, a = 0, extra = null) { const it = { kind, x, y, z, a, up: true, id: this.items.length, ...extra }; this.items.push(it); const k = this.key(x, z); if (!this.grid.has(k)) this.grid.set(k, []); this.grid.get(k).push(it); return it; }
  key(x, z) { return (Math.floor(x / 20) + 500) * 2000 + Math.floor(z / 20) + 500; }
  near(x, z, r, fn) { for (let i = Math.floor((x - r) / 20); i <= Math.floor((x + r) / 20); i++) for (let j = Math.floor((z - r) / 20); j <= Math.floor((z + r) / 20); j++) { const l = this.grid.get((i + 500) * 2000 + j + 500); if (l) for (const it of l) if (it.up && Math.hypot(it.x - x, it.z - z) < r) fn(it); } }
  build() {
    const R = this.q.propDist, near = propMaterial({ metalness: 0.3, roughness: 0.5 }, '', R * 0.7), tall = propMaterial({ metalness: 0.3, roughness: 0.5 }, '', R * 1.5); this.glowMat = new THREE.MeshBasicMaterial({ color: 0xffc27a, toneMapped: false });
    for (const [name, d] of Object.entries(KINDS)) {
      const list = this.items.filter((i) => i.kind === name); if (!list.length) continue; const cap = Math.min(list.length, 420), geo = d.make(new Kit()).geometry();
      const mat = d.h > 3 ? tall : near, mesh = new THREE.InstancedMesh(geo, mat, cap); mesh.castShadow = !(this.q.low && d.h < 1.4); mesh.receiveShadow = true; mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); mesh.userData.small = d.h <= 3; mesh.count = 0; this.scene.add(mesh);
      const k = (this.kinds[name] = { ...d, list, mesh, geo, mat, cap }); if (d.glow) { k.gm = new THREE.InstancedMesh(d.glow(new Kit()).geometry(), this.glowMat, cap); k.gm.frustumCulled = false; k.gm.count = 0; this.scene.add(k.gm); }
    }
    this.refresh(0, 0);
  }
  refresh(cx, cz) { // rebuild instance lists with whatever is close
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), R = this.q.propDist;
    for (const k of Object.values(this.kinds)) { let n = 0; const far = (k.h > 3 ? R * 1.5 : R * 0.7) + 20; for (const it of k.list) { if (!it.up || n >= k.cap || Math.abs(it.x - cx) > far || Math.abs(it.z - cz) > far) continue; m.compose(p.set(it.x, it.y, it.z), q.setFromAxisAngle(up, it.a), one); k.mesh.setMatrixAt(n, m); k.gm?.setMatrixAt(n, m); n++; } k.mesh.count = n; k.mesh.instanceMatrix.needsUpdate = true; if (k.gm) { k.gm.count = n; k.gm.instanceMatrix.needsUpdate = true; } }
    this.cx = cx; this.cz = cz;
  }
  update(dt, cam, night) { this.timer -= dt; if (this.dirty || Math.hypot(cam.x - this.cx, cam.z - this.cz) > 18) { this.refresh(cam.x, cam.z); this.dirty = false; } this.glowMat.color.setRGB(1, 0.72, 0.42).multiplyScalar(0.25 + night * 5.5); }

  /** A tree: trunk in the city mesh, leaves as crossed cards with rounded normals. */
  tree(b, x, y, z, s, _r, tint = [1, 1, 1]) {
    const R = (this.leafRng ??= rng(606)); // own generator, so leaf density never changes the city layout
    b.at(x, z); b.cyl(x, y - 0.2, z, 0.17 * s, 0.1 * s, 2.6 * s, 7, L.bark, [1, 1, 1], { cap: false, tile: 1 });
    for (let k = 0; k < 3; k++) { const a = R() * 6.28, dx = Math.cos(a) * 0.8 * s, dz = Math.sin(a) * 0.8 * s; b.quad([x - 0.05, y + 2.0 * s, z], [x + 0.05, y + 2.0 * s, z], [x + dx + 0.03, y + 3.4 * s, z + dz], [x + dx - 0.03, y + 3.4 * s, z + dz], L.bark, [0, 0, 0.1, 1]); }
    const key = Math.floor(x / 160) + ',' + Math.floor(z / 160); let g = this.leaf.find((l) => l.key === key); if (!g) this.leaf.push((g = { key, p: [], n: [], u: [], c: [], i: [] }));
    const cy = y + 4.1 * s, n = this.q.leaves;
    for (let k = 0; k < n; k++) { const a = R() * 6.283, e = Math.acos(1 - 2 * R()), r = (0.35 + R() * 0.65) * 1.95 * s, ox = Math.sin(e) * Math.cos(a) * r, oy = Math.cos(e) * r * 0.86, oz = Math.sin(e) * Math.sin(a) * r, h = R.range(0.95, 1.4) * s, ya = R() * 6.283, pi = R.range(-0.7, 0.7), ux = Math.cos(ya) * h, uz = Math.sin(ya) * h, vx = -Math.sin(ya) * Math.sin(pi) * h, vy = Math.cos(pi) * h, vz = Math.cos(ya) * Math.sin(pi) * h, base = g.p.length / 3, sh = (0.52 + 0.55 * ((oy / (1.75 * s)) * 0.5 + 0.5)) * R.range(0.85, 1.1);
      for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const px = ox + ux * su + vx * sv, py = oy + vy * sv, pz = oz + uz * su + vz * sv, l = Math.hypot(px, py + 0.4 * s, pz) || 1; g.p.push(x + px, cy + py, z + pz); g.n.push(px / l, (py + 0.4 * s) / l, pz / l); g.u.push(su * 0.5 + 0.5, sv * 0.5 + 0.5); g.c.push(sh * tint[0], sh * tint[1], sh * tint[2]); } g.i.push(base, base + 1, base + 2, base, base + 2, base + 3); }
    this.trees.push({ x, z, r: 0.3 * s, y, h: 4 * s });
  }
  buildLeaves() { const mat = (this.leafMat = foliageMaterial(leafTexture(), this.q.msaa > 0)); const shade = foliageShadow(mat.map); for (const l of this.leaf) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(l.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(l.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(l.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(l.c, 3)); g.setIndex(l.i); g.computeBoundingSphere(); const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.customDepthMaterial = shade; this.scene.add(m); (this.canopy ??= []).push(m); } this.leaf = []; }
}
export { rng };

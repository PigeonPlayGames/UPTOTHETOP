// Collects quads for the whole city into 120 m chunks that share one material.
import * as THREE from 'three';
import { L } from '../render/textures.js';

class Buf {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.m = []; this.i = []; this.v = 0; }
}
export class Builder {
  constructor(size = 120) { this.chunks = new Map(); this.size = size; }
  chunk(x, z) { const k = Math.floor(x / this.size) + ',' + Math.floor(z / this.size); let b = this.chunks.get(k); if (!b) this.chunks.set(k, (b = new Buf())); return b; }
  /** Pick the chunk everything is written to until the next call. */
  at(x, z) { this.b = this.chunk(x, z); return this; }
  vert(x, y, z, nx, ny, nz, u, v, col, ao, layer, seed, size) { const b = this.b; b.p.push(x, y, z); b.n.push(nx * 127, ny * 127, nz * 127, 0); b.uv.push(u, v); b.c.push(Math.min(255, col[0] * 255), Math.min(255, col[1] * 255), Math.min(255, col[2] * 255), ao * 255); b.m.push(layer, seed * 255, size ? Math.min(255, size[0] * 10) : 30, size ? Math.min(255, size[1] * 10) : 30); return b.v++; }
  tri(a, b, c) { this.b.i.push(a, b, c); }
  /**
   * Quad from four points (counter-clockwise seen from the front, starting bottom-left).
   * uv is [u0, v0, u1, v1]; ao darkens the bottom two and top two corners; size is width and height in metres (for walls with windows).
   */
  quad(p0, p1, p2, p3, layer, uv = [0, 0, 1, 1], col = W, aoB = 1, aoT = 1, seed = 0.99, n = null, size = null) {
    if (!size && layer > 63) size = [Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]), Math.hypot(p3[0] - p0[0], p3[1] - p0[1], p3[2] - p0[2])];
    if (!n) { const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2], bx = p3[0] - p0[0], by = p3[1] - p0[1], bz = p3[2] - p0[2]; let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; const l = Math.hypot(x, y, z) || 1; n = [x / l, y / l, z / l]; }
    const a = this.vert(...p0, ...n, uv[0], uv[1], col, aoB, layer, seed, size), b = this.vert(...p1, ...n, uv[2], uv[1], col, aoB, layer, seed, size);
    const c = this.vert(...p2, ...n, uv[2], uv[3], col, aoT, layer, seed, size), d = this.vert(...p3, ...n, uv[0], uv[3], col, aoT, layer, seed, size);
    this.tri(a, b, c); this.tri(a, c, d);
  }
  triangle(p0, p1, p2, layer, uvs, col = W, ao = 1) {
    const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2], bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2]; let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; const l = Math.hypot(x, y, z) || 1;
    const i = [p0, p1, p2].map((p, k) => this.vert(...p, x / l, y / l, z / l, uvs[k][0], uvs[k][1], col, ao, layer, 0.99)); this.tri(...i);
  }
  /** Oriented box. f = frame {x,y,z,cos,sin}; local x right, y up, z out towards the street. */
  box(f, x0, y0, z0, x1, y1, z1, layer, col = W, { tile = 3, bottom = false, top = null, ao = 1, sides = 'fblr' } = {}) {
    const w = (x, y, z) => [f.x + x * f.cos + z * f.sin, f.y + y, f.z - x * f.sin + z * f.cos], X = (x1 - x0) / tile, Y = (y1 - y0) / tile, Z = (z1 - z0) / tile;
    if (sides.includes('f')) this.quad(w(x0, y0, z1), w(x1, y0, z1), w(x1, y1, z1), w(x0, y1, z1), layer, [0, 0, X, Y], col, ao);
    if (sides.includes('b')) this.quad(w(x1, y0, z0), w(x0, y0, z0), w(x0, y1, z0), w(x1, y1, z0), layer, [0, 0, X, Y], col, ao);
    if (sides.includes('r')) this.quad(w(x1, y0, z1), w(x1, y0, z0), w(x1, y1, z0), w(x1, y1, z1), layer, [0, 0, Z, Y], col, ao);
    if (sides.includes('l')) this.quad(w(x0, y0, z0), w(x0, y0, z1), w(x0, y1, z1), w(x0, y1, z0), layer, [0, 0, Z, Y], col, ao);
    if (top !== false) this.quad(w(x0, y1, z1), w(x1, y1, z1), w(x1, y1, z0), w(x0, y1, z0), top ?? layer, [0, 0, X, Z], col);
    if (bottom) this.quad(w(x0, y0, z0), w(x1, y0, z0), w(x1, y0, z1), w(x0, y0, z1), layer, [0, 0, X, Z], col, 0.6, 0.6);
  }
  /** Tapered cylinder standing at a world point. */
  cyl(x, y, z, r0, r1, h, seg, layer, col = W, { cap = true, tile = 2, ao = 1, axis = null } = {}) {
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * 6.28319, b = ((k + 1) / seg) * 6.28319, pt = (t, r, hh) => axis ? axis(Math.cos(t) * r, hh, Math.sin(t) * r) : [x + Math.cos(t) * r, y + hh, z + Math.sin(t) * r];
      const p = [pt(b, r0, 0), pt(a, r0, 0), pt(a, r1, h), pt(b, r1, h)], ns = [b, a, a, b].map((t) => (axis ? null : [Math.cos(t), (r0 - r1) / h, Math.sin(t)]));
      const us = [(k + 1), k, k, k + 1].map((v) => (v / seg) * Math.max(1, Math.round((6.283 * r0) / tile))), vs = [0, 0, h / tile, h / tile];
      if (axis) this.quad(...p, layer, [us[1], 0, us[0], vs[2]], col, ao);
      else { const id = p.map((q, i) => this.vert(...q, ...ns[i], us[i], vs[i], col, i < 2 ? ao : 1, layer, 0.99)); this.tri(id[0], id[1], id[2]); this.tri(id[0], id[2], id[3]); }
      if (cap && r1 > 0.01) this.triangle(pt(a, r1, h), pt(b, r1, h).slice(), pt(0, 0, h), layer, [[0, 0], [0.1, 0], [0, 0.1]], col), this.flipLast();
    }
  }
  flipLast() { const i = this.b.i, n = i.length; const t = i[n - 1]; i[n - 1] = i[n - 2]; i[n - 2] = t; const b = this.b; for (let k = b.v - 3; k < b.v; k++) for (let j = 0; j < 3; j++) b.n[k * 4 + j] *= -1; }
  meshes(material) {
    const out = [];
    for (const [k, b] of this.chunks) {
      if (!b.v) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(b.n), 4, true));
      g.setAttribute('aUv', new THREE.Float32BufferAttribute(b.uv, 2)); g.setAttribute('aTint', new THREE.BufferAttribute(new Uint8Array(b.c), 4, true)); g.setAttribute('aMeta', new THREE.BufferAttribute(new Uint8Array(b.m), 4));
      g.setIndex(b.v > 65535 ? new THREE.Uint32BufferAttribute(b.i, 1) : new THREE.Uint16BufferAttribute(b.i, 1)); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, material); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.name = 'chunk ' + k; out.push(m); b.p = b.n = b.uv = b.c = b.m = b.i = null;
    }
    this.chunks.clear(); return out;
  }
}
export const W = [1, 1, 1];
export const frame = (x, y, z, a) => ({ x, y, z, a, cos: Math.cos(a), sin: Math.sin(a) });
export { L };

// world/batches.js — materials, instanced Batch helper and the shared city batches
// Code moved verbatim from the single-file EonCity.html (former section 02_world)
import * as THREE from 'three';
import { worldGroup } from './grid.js';
import { softTex } from './textures.js';
import { buildingMat } from './building-shader.js';
import { grassMat, paveMat } from './surfaces.js';

const stdMat = (color, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.9 }, o));
const lambert = (() => { const cache = new Map(); return (color) => { let m = cache.get(color); if (!m) { m = new THREE.MeshLambertMaterial({ color }); cache.set(color, m); } return m; }; })();
const lampHeadMat = new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0xffd9a0, emissiveIntensity: 0 });
const poolMat = new THREE.MeshBasicMaterial({ color: 0xffc070, map: softTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4 });
const neonMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
const signMats = [];
// ---------------------------------------------------------------- instance batching
class Batch {
  constructor(geo, mat, opts = {}) { this.geo = geo; this.mat = mat; this.items = []; this.opts = opts; }
  add(x, y, z, sx = 1, sy = 1, sz = 1, ry = 0, color) { this.items.push({ x, y, z, sx, sy, sz, ry, color }); return this.items.length - 1; }
  build() {
    const m = new THREE.InstancedMesh(this.geo, this.mat, Math.max(1, this.items.length));
    m.count = this.items.length;
    const o = new THREE.Object3D(), c = new THREE.Color();
    this.items.forEach((it, i) => {
      o.position.set(it.x, it.y, it.z); o.rotation.set(0, it.ry, 0); o.scale.set(it.sx, it.sy, it.sz); o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      if (it.color !== undefined) m.setColorAt(i, c.set(it.color));
    });
    m.castShadow = !!this.opts.cast; m.receiveShadow = !!this.opts.receive;
    if (this.opts.noCull) m.frustumCulled = false;
    m.computeBoundingSphere();
    worldGroup.add(m); this.mesh = m; return m;
  }
}
const unitBox = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
const bBuildings = new Batch(unitBox, buildingMat, { cast: true, receive: true });
const bSidewalk = new Batch(unitBox, paveMat(stdMat(0x9c9b96, { roughness: 0.95 })), { receive: true });   // slabs and kerbs: world/surfaces.js
const bGrass = new Batch(unitBox, grassMat(stdMat(0x4f8a3c)), { receive: true });
const bPath = new Batch(unitBox, stdMat(0xc9b88e), { receive: true });
const bLotTop = new Batch(unitBox, stdMat(0x35373b), { receive: true });
const bProps = new Batch(unitBox, stdMat(0x8a8d92, { roughness: 0.7 }), { cast: true, receive: true });
const flatPlane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const bDash = new Batch(flatPlane, new THREE.MeshLambertMaterial({ color: 0xe8c547, polygonOffset: true, polygonOffsetFactor: -2 }), { receive: true });
const bWhite = new Batch(flatPlane, new THREE.MeshLambertMaterial({ color: 0xe9e9e4, polygonOffset: true, polygonOffsetFactor: -2 }), { receive: true });
const bNeon = new Batch(unitBox, neonMat);
const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 1, 6).translate(0, 0.5, 0);
const foliageGeo = new THREE.IcosahedronGeometry(1, 0);
const bTrunk = new Batch(trunkGeo, stdMat(0x5b4030), { cast: true });
const bFoliage = new Batch(foliageGeo, stdMat(0x3f7d34, { flatShading: true }), { cast: true });
const palmTrunkGeo = new THREE.CylinderGeometry(0.16, 0.3, 1, 6).translate(0, 0.5, 0);
const palmLeafGeo = new THREE.ConeGeometry(3.2, 1.1, 7).translate(0, -0.2, 0);
const bPalmT = new Batch(palmTrunkGeo, stdMat(0x8a6a48), { cast: true });
const bPalmL = new Batch(palmLeafGeo, stdMat(0x3c8a3a, { flatShading: true }), { cast: true });
// lamp geometry (pole + arm), head separately (emissive)
const lampPoleGeo = (() => {
  const a = new THREE.CylinderGeometry(0.11, 0.15, 7, 6).translate(0, 3.5, 0);
  const b = new THREE.BoxGeometry(0.12, 0.12, 2).translate(0, 6.95, 0.95);
  return mergeGeos([a, b]);
})();
const lampHeadGeo = new THREE.BoxGeometry(0.45, 0.16, 0.8).translate(0, 6.85, 1.9);
const poolGeo = new THREE.PlaneGeometry(10, 10).rotateX(-Math.PI / 2);
function mergeGeos(list) {
  const arrs = list.map(g => g.index ? g.toNonIndexed() : g);
  let n = 0; arrs.forEach(g => n += g.attributes.position.count);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), hasCol = arrs.every(g => g.attributes.color), col = hasCol ? new Float32Array(n * 3) : null;
  let o = 0;
  arrs.forEach(g => { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); if (hasCol) col.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (hasCol) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingSphere(); return out;
}

export { Batch, bBuildings, bDash, bFoliage, bGrass, bLotTop, bNeon, bPalmL, bPalmT, bPath, bProps, bSidewalk, bTrunk, bWhite, lambert, lampHeadGeo, lampHeadMat, lampPoleGeo, mergeGeos, neonMat, poolGeo, poolMat, signMats, stdMat, unitBox };

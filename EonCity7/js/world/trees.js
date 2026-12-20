// world/trees.js — tree models, tints and wind sway
// Code moved verbatim from the single-file EonCity.html (former section 19_trees)
import * as THREE from 'three';
import { hooks, defineHooks } from '../core/hooks.js';
import { clamp, lerp } from '../core/utils.js';
import { game } from '../core/state.js';
import { worldGroup } from './grid.js';
import { bFoliage, bPalmL, bPalmT, bTrunk, mergeGeos } from './batches.js';
import { weather } from './weather.js';
// =====================================================================
//  TREES — layered low-poly canopies, tiered pines and proper palms,
//  vertex-shaded (darker inside, lighter on top), tinted per instance
//  and swaying gently in the wind (vertex shader)
// =====================================================================
const TREE_U = { uTime: { value: 0 }, uWind: { value: 1 } };
const thash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
function swayMat(expr, opts = {}) {
  const m = new THREE.MeshStandardMaterial(Object.assign({ color: 0xffffff, vertexColors: true, roughness: 0.82, metalness: 0 }, opts));
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = TREE_U.uTime; sh.uniforms.uWind = TREE_U.uWind;
    sh.vertexShader = 'uniform float uTime;\nuniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec2 _ip = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
      #else
        vec2 _ip = vec2(0.0);
      #endif
      float _ph = _ip.x * 0.11 + _ip.y * 0.073;
      float _a = (${expr}) * uWind;
      transformed.x += (sin(uTime * 1.5 + _ph) + 0.3 * sin(uTime * 3.9 + _ph * 2.1 + position.z * 3.0)) * _a;
      transformed.z += (cos(uTime * 1.2 + _ph * 1.3) + 0.3 * sin(uTime * 4.3 + position.x * 3.0)) * _a * 0.7;
      transformed.y += sin(uTime * 2.7 + _ph + position.x * 2.0) * _a * 0.25;`);
  };
  m.customProgramCacheKey = () => 'sway:' + expr;
  return m;
}
function shadeGeo(geo, fn) {
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, nr = g.attributes.normal, n = p.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const r = fn(p.getX(i), p.getY(i), p.getZ(i), nr ? nr.getY(i) : 0); c[i * 3] = r[0]; c[i * 3 + 1] = r[1]; c[i * 3 + 2] = r[2]; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}
// displace vertices by a hash of their position (shared corners move together → no cracks)
function jitterGeo(geo, amt, seed = 0) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = Math.round(x * 97) + Math.round(y * 89) * 7 + Math.round(z * 83) * 13 + seed;
    p.setXYZ(i, x + (thash(k, 1, 2) - 0.5) * amt, y + (thash(k, 3, 4) - 0.5) * amt, z + (thash(k, 5, 6) - 0.5) * amt);
  }
  geo.computeVertexNormals(); return geo;
}
const TREEKIT = (() => {
  // broadleaf canopy: a big blob and several smaller ones, centred on the origin, radius ≈ 1
  const blobs = [[0, 0.12, 0, 0.66, 1], [0.48, -0.08, 0.12, 0.46, 0], [-0.44, 0.0, 0.2, 0.48, 0], [0.06, -0.12, -0.48, 0.46, 0], [0.12, 0.5, 0.06, 0.44, 0], [-0.2, -0.28, 0.4, 0.4, 0], [0.32, 0.26, -0.34, 0.4, 0], [-0.34, 0.3, -0.26, 0.38, 0]];
  const parts = blobs.map(([x, y, z, r, d], i) => jitterGeo(new THREE.IcosahedronGeometry(r, d), r * 0.22, i * 31).translate(x, y, z));
  const broad = shadeGeo(mergeGeos(parts), (x, y, z) => {
    const t = clamp((y + 0.75) / 1.5, 0, 1), rim = clamp(Math.hypot(x, y * 0.8, z) - 0.35, 0, 1), v = (0.5 + 0.55 * t) * (0.75 + 0.35 * rim) * (0.92 + thash(x, y, z) * 0.16);
    return [v * 1.02, v, v * 0.9];
  });
  // trunk with two branch stubs, unit height
  const tr = [new THREE.CylinderGeometry(0.13, 0.22, 1, 7, 3).translate(0, 0.5, 0)];
  for (const [a, h] of [[0.6, 0.62], [3.4, 0.74]]) { const b = new THREE.CylinderGeometry(0.035, 0.07, 0.42, 5).translate(0, 0.21, 0).rotateZ(0.8).rotateY(a).translate(0, h, 0); tr.push(b); }
  const trunk = shadeGeo(mergeGeos(tr.map(g => jitterGeo(g, 0.03))), (x, y) => { const v = 0.55 + 0.45 * clamp(y, 0, 1); return [0.16 * v, 0.095 * v, 0.05 * v]; });
  // tiered pine, base at y = 0, ~7 high
  const tiers = [[2.3, 0.0, 3.2], [1.9, 1.6, 3.0], [1.45, 3.15, 2.7], [0.95, 4.6, 2.4]].map(([r, y, h], i) => {
    const g = new THREE.ConeGeometry(r, h, 9, 2).translate(0, y + h / 2, 0), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const yy = p.getY(k); if (yy < y + 0.05) { const a = Math.atan2(p.getZ(k), p.getX(k)), w = 1 + 0.16 * Math.sin(a * 5 + i * 2); p.setXYZ(k, p.getX(k) * w, yy - 0.32, p.getZ(k) * w); } }
    return jitterGeo(g, 0.12, i * 17);
  });
  const pine = shadeGeo(mergeGeos(tiers), (x, y, z, ny) => { const v = (0.45 + 0.6 * clamp(y / 7, 0, 1)) * (ny < -0.4 ? 0.55 : 1) * (0.9 + thash(x, y, z) * 0.2); return [v * 0.95, v, v * 0.98]; });
  // palm trunk: bowed, ringed, unit height (scaled by the palm's height)
  const pt = new THREE.CylinderGeometry(0.17, 0.3, 1, 8, 28, true).translate(0, 0.5, 0), pp = pt.attributes.position;
  for (let k = 0; k < pp.count; k++) { const y = pp.getY(k), ring = 0.92 + 0.12 * Math.abs(Math.sin(y * Math.PI * 16)); pp.setXYZ(k, pp.getX(k) * ring + 0.55 * Math.sin(Math.PI * y), y, pp.getZ(k) * ring); }
  pt.computeVertexNormals();
  const palmTrunk = shadeGeo(pt, (x, y) => { const r = 0.85 + 0.15 * Math.abs(Math.sin(y * Math.PI * 16)); return [0.3 * r, 0.19 * r, 0.1 * r]; });
  // palm crown: drooping fronds with a folded mid-rib + coconuts; origin = top of trunk
  const fr = [], nF = 9;
  for (let f = 0; f < nF; f++) {
    const a = f / nF * Math.PI * 2 + (f % 2) * 0.2, L = 3.4 + (f % 3) * 0.35, pos = [], idx = [], S = 7;
    for (let s = 0; s <= S; s++) {
      const u = s / S, w = 0.62 * Math.sin(Math.PI * Math.min(1, u * 1.08)) + 0.05, r = u * L, y = 0.9 * u - 2.1 * u * u + (f % 2) * 0.15;
      const cx = Math.cos(a) * r, cz = Math.sin(a) * r, nx = -Math.sin(a), nz = Math.cos(a);
      pos.push(cx + nx * w, y - 0.12 * w, cz + nz * w, cx, y + 0.1 * w, cz, cx - nx * w, y - 0.12 * w, cz - nz * w);
      if (s < S) { const k = s * 3; idx.push(k, k + 3, k + 1, k + 1, k + 3, k + 4, k + 1, k + 4, k + 2, k + 2, k + 4, k + 5); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); fr.push(g);
  }
  for (let k = 0; k < 3; k++) fr.push(new THREE.IcosahedronGeometry(0.2, 0).translate(Math.cos(k * 2.1) * 0.25, -0.25, Math.sin(k * 2.1) * 0.25));
  const palmCrown = shadeGeo(mergeGeos(fr), (x, y, z) => { const r = Math.hypot(x, z); if (r < 0.5 && y < -0.1) return [0.11, 0.05, 0.02]; const v = 0.6 + 0.45 * clamp(r / 3.6, 0, 1); return [v, v, v]; });
  return {
    broad, trunk, pine, palmTrunk, palmCrown,
    leafMat: swayMat('0.045 * max(0.0, position.y + 1.2)', { flatShading: true }),
    pineMat: swayMat('0.022 * max(0.0, position.y - 0.5)', { flatShading: true }),
    palmMat: swayMat('0.05 * length(position.xz)', { side: THREE.DoubleSide, roughness: 0.75 }),
    trunkMat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }),
  };
})();
const TINTS = { city: [0x4f8a3c, 0x5f9a42, 0x3f7a3a, 0x6aa24a, 0x467f45], isle: [0x5aa83e, 0x6cba48, 0x4c9a3c, 0x7cc050], pine: [0x2f5e36, 0x3a6a3c, 0x264f34, 0x416f3a], palm: [0x4f9a3a, 0x5fae45, 0x6aa840, 0x7ab64a] };
function treeTint(x, z, set = 'city') {
  const h = thash(x * 0.37, 0, z * 0.41), l = TINTS[set];
  if (set === 'city' && h > 0.955) return 0xe6a6c4;          // a few blossoming trees
  if (set === 'city' && h > 0.91) return 0xd9a03a;           // and a few golden ones
  return l[Math.floor(h * 97) % l.length];
}
// swap the city batches over to the new kit (built later in generateCity)
bTrunk.geo = TREEKIT.trunk; bTrunk.mat = TREEKIT.trunkMat;
bFoliage.geo = TREEKIT.broad; bFoliage.mat = TREEKIT.leafMat;
bPalmT.geo = TREEKIT.palmTrunk; bPalmT.mat = TREEKIT.trunkMat;
bPalmL.geo = TREEKIT.palmCrown; bPalmL.mat = TREEKIT.palmMat;
// instanced forest helper: list of {x,y,z,sx,sy,sz,ry,c}
function treeMesh(geo, mat, list, cast = true) {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length)), o = new THREE.Object3D(), c = new THREE.Color();
  m.count = list.length;
  list.forEach((t, i) => { o.position.set(t.x, t.y, t.z); o.rotation.set(0, t.ry || 0, 0); o.scale.set(t.sx, t.sy, t.sz); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.set(t.c !== undefined ? t.c : 0xffffff)); });
  m.castShadow = cast; m.receiveShadow = true; m.computeBoundingSphere(); worldGroup.add(m); return m;
}
// a mixed stand of trees: kind 'broad' | 'pine' | 'palm'
function plantTrees(items, set) {
  const trunks = [], broad = [], pines = [], pT = [], pC = [];
  for (const t of items) {
    const s = t.s, ry = thash(t.x, 1, t.z) * 6.28;
    if (t.kind === 'palm') { pT.push({ x: t.x, y: t.y, z: t.z, sx: 1, sy: t.h, sz: 1, ry }); pC.push({ x: t.x + 0, y: t.y + t.h, z: t.z, sx: 1, sy: 1, sz: 1, ry: ry * 3, c: treeTint(t.x, t.z, 'palm') }); continue; }
    if (t.kind === 'pine') { trunks.push({ x: t.x, y: t.y - 0.2, z: t.z, sx: s, sy: 2.4 * s, sz: s }); pines.push({ x: t.x, y: t.y + 1.4 * s, z: t.z, sx: s, sy: s * (0.9 + thash(t.z, 2, t.x) * 0.35), sz: s, ry, c: treeTint(t.x, t.z, 'pine') }); continue; }
    trunks.push({ x: t.x, y: t.y - 0.2, z: t.z, sx: s, sy: 3 * s, sz: s, ry });
    broad.push({ x: t.x, y: t.y + 3.9 * s, z: t.z, sx: 2.5 * s, sy: 2.1 * s, sz: 2.5 * s, ry, c: treeTint(t.x, t.z, set) });
  }
  if (trunks.length) treeMesh(TREEKIT.trunk, TREEKIT.trunkMat, trunks);
  if (broad.length) treeMesh(TREEKIT.broad, TREEKIT.leafMat, broad);
  if (pines.length) treeMesh(TREEKIT.pine, TREEKIT.pineMat, pines);
  if (pT.length) { treeMesh(TREEKIT.palmTrunk, TREEKIT.trunkMat, pT); treeMesh(TREEKIT.palmCrown, TREEKIT.palmMat, pC); }
}
function updateTrees() {
  TREE_U.uTime.value = game.elapsed;
  TREE_U.uWind.value = lerp(1, 2.6, typeof weather !== 'undefined' && weather ? clamp(weather.rain || 0, 0, 1) : 0);
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get plantTrees() { return plantTrees; }, get thash() { return thash; }, get treeTint() { return treeTint; } });

export { TREEKIT, shadeGeo, updateTrees };

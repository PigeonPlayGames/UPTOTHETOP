// world/island.js — Sunset Isle terrain, roads, bridge, town, lighthouse, marina
// Code moved verbatim from the single-file EonCity.html (former section 17_island)
import * as THREE from 'three';
import { hooks, defineHooks } from '../core/hooks.js';
import { V3, angDiff, clamp, dist2, lerp, mulberry32, smooth } from '../core/utils.js';
import { BRIDGE_Z, HALF, allBoxes, worldGroup } from './grid.js';
import { canvasTex, signTex } from './textures.js';
import { buildingMat } from './building-shader.js';
import { Batch, lambert, mergeGeos, signMats, stdMat, unitBox } from './batches.js';
import { _hit } from './city.js';
import { keyName, player } from '../gameplay/player.js';
import { MS, mapCanvas, mapX, mapZ } from '../ui/map.js';
import { addCustomPOI } from '../gameplay/business.js';
import { useScope } from './interiors.js';
// =====================================================================
//  SUNSET ISLE — a hilly island east of the city reached by the
//  Eon Bay suspension bridge: coastal ring road, hill road up to a
//  lighthouse lookout, a harbour village, villas, beaches and a marina
// =====================================================================
const ISL = { cx: 880, cz: BRIDGE_Z, zb: BRIDGE_Z, xa: 450, size: 600, res: 2, roads: [], boxes: [], peds: [], cars: [], lamps: [], built: false };
ISL.R = th => 232 + 20 * Math.sin(3 * th + 0.7) + 12 * Math.sin(5 * th + 2.1) + 6 * Math.sin(9 * th + 0.3);
ISL.shoreX = ISL.cx - ISL.R(Math.PI); ISL.xb = Math.round(ISL.shoreX + 25);
ISL.P1 = { x: ISL.cx + 150, z: ISL.cz - 60 };                 // lighthouse hill
ISL.P2 = { x: ISL.cx - 10, z: ISL.cz + 110 };                 // second hill
ISL.V = { x: ISL.xb + 50, z: ISL.zb };                        // harbour village
ISL.gx0 = ISL.cx - ISL.size / 2; ISL.gz0 = ISL.cz - ISL.size / 2; ISL.n = ISL.size / ISL.res + 1;
const isl = { landY: 2.0 };
function islRawH(x, z) {
  const dx = x - ISL.cx, dz = z - ISL.cz, d = Math.hypot(dx, dz), th = Math.atan2(dz, dx), r = d / ISL.R(th);
  const coast = smooth(1.06, 0.9, r);
  const g = (p, s, h) => h * Math.exp(-((x - p.x) ** 2 + (z - p.z) ** 2) / (2 * s * s));
  let hills = g(ISL.P1, 70, 34) + g(ISL.P2, 65, 16) + 2.2 * Math.sin(x * 0.045) * Math.cos(z * 0.05) + 1.4 * Math.sin((x + z) * 0.08);
  let h = lerp(-3.5, 1.6 + Math.max(0, hills) * smooth(0.99, 0.72, r), coast);
  // flat zones: village & bridge landing, the summit plateau
  h = lerp(h, isl.landY, smooth(80, 50, Math.hypot(x - ISL.V.x, z - ISL.V.z)) * (coast > 0.5 ? 1 : coast * 2));
  if (x < ISL.xb + 30 && Math.abs(z - ISL.zb) < 14) h = lerp(h, isl.landY, smooth(ISL.shoreX - 6, ISL.shoreX + 10, x));
  const sd = Math.hypot(x - ISL.P1.x, z - ISL.P1.z); if (sd < 34) h = lerp(h, isl.peakY || h, smooth(34, 20, sd));
  return h;
}
// ---------------------------------------------------------------- roads (centre lines)
function islRingRadius(th) {
  const dp = Math.atan2(ISL.P1.z - ISL.cz, ISL.P1.x - ISL.cx), da = angDiff(th, dp);
  return ISL.R(th) * (0.78 + 0.12 * Math.exp(-(da * da) / (2 * 0.25 * 0.25)));
}
function buildIslandRoads() {
  isl.peakY = islRawH(ISL.P1.x, ISL.P1.z);
  const ring = [];
  for (let k = 0; k < 90; k++) { const th = Math.PI - k / 90 * Math.PI * 2, rr = islRingRadius(th); ring.push(new V3(ISL.cx + Math.cos(th) * rr, 0, ISL.cz + Math.sin(th) * rr)); }
  const ringStart = ring[0];
  const link = [new V3(ISL.xa - 4, 0, ISL.zb), new V3(ISL.xb, 0, ISL.zb), new V3(ringStart.x, 0, ringStart.z)];
  const dp = Math.atan2(ISL.P1.z - ISL.cz, ISL.P1.x - ISL.cx), st = dp + 0.42, sr0 = islRingRadius(st);
  const P = ISL.P1, hillCtl = [[ISL.cx + Math.cos(st) * sr0, ISL.cz + Math.sin(st) * sr0], [P.x + 25, P.z + 78], [P.x - 20, P.z + 70], [P.x - 52, P.z + 38], [P.x - 30, P.z + 12], [P.x + 2, P.z + 30], [P.x + 22, P.z + 10], [P.x + 6, P.z - 4]];
  const hill = new THREE.CatmullRomCurve3(hillCtl.map(([x, z]) => new V3(x, 0, z))).getSpacedPoints(70);
  const mth = Math.PI / 2 + 0.25, mr0 = islRingRadius(mth), mS = ISL.R(mth);
  const marina = [new V3(ISL.cx + Math.cos(mth) * mr0, 0, ISL.cz + Math.sin(mth) * mr0), new V3(ISL.cx + Math.cos(mth) * (mS - 12), 0, ISL.cz + Math.sin(mth) * (mS - 12))];
  const dense = (pts, loop, step = 2) => { const c = new THREE.CatmullRomCurve3(pts, loop, 'centripetal'); return c.getSpacedPoints(Math.ceil(c.getLength() / step)); };
  ISL.roads = [
    { id: 'ring', pts: dense(ring, true), loop: true, w: 9 },
    { id: 'link', pts: dense(link, false), loop: false, w: 9, bridge: true },
    { id: 'hill', pts: dense(hill, false), loop: false, w: 8 },
    { id: 'marina', pts: dense(marina, false), loop: false, w: 7 },
  ];
  // road heights: terrain under the line, smoothed so the grade stays drivable
  for (const R of ISL.roads) {
    const n = R.pts.length;
    for (const p of R.pts) p.y = R.bridge && p.x < ISL.xb ? deckY(p.x) : islRawH(p.x, p.z);
    for (let pass = 0; pass < 6; pass++) {
      const ys = R.pts.map(p => p.y);
      for (let i = 0; i < n; i++) {
        if (R.bridge && R.pts[i].x < ISL.xb + 2) continue;
        let s = 0, c = 0; for (let k = -10; k <= 10; k++) { let j = i + k; if (R.loop) j = (j + n) % n; else if (j < 0 || j >= n) continue; s += ys[j]; c++; }
        R.pts[i].y = Math.max(s / c, 0.6);
      }
    }
    // junction heights follow the ring
    R.len = 0; for (let i = 1; i < n; i++) R.len += R.pts[i].distanceTo(R.pts[i - 1]);
  }
  const ringR = ISL.roads[0];
  for (const R of ISL.roads.slice(2)) { const s = R.pts[0]; let best = null, bd = 1e9; for (const q of ringR.pts) { const d = dist2(q.x, q.z, s.x, s.z); if (d < bd) { bd = d; best = q; } } for (let i = 0; i < 12 && i < R.pts.length; i++) R.pts[i].y = lerp(best.y, R.pts[i].y, i / 12); }
}
// ---------------------------------------------------------------- bridge profile
const deckY = x => { if (x < ISL.xa) return 0; const t = clamp((x - ISL.xa) / (ISL.xb - ISL.xa), 0, 1); return lerp(0, isl.landY, t) + 18 * Math.sin(Math.PI * t); };
// ---------------------------------------------------------------- height grid (terrain blended into the roads)
let islGrid = null;
function buildIslandGrid() {
  const n = ISL.n, G = new Float32Array(n * n), W = new Float32Array(n * n), RY = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) G[j * n + i] = islRawH(ISL.gx0 + i * ISL.res, ISL.gz0 + j * ISL.res);
  for (const R of ISL.roads) {
    const half = R.w / 2;
    for (let k = 0; k < R.pts.length; k++) {
      const p = R.pts[k]; if (R.bridge && p.x < ISL.xb - 1) continue;
      const ci = Math.round((p.x - ISL.gx0) / ISL.res), cj = Math.round((p.z - ISL.gz0) / ISL.res), rad = Math.ceil((half + 7) / ISL.res);
      for (let dj = -rad; dj <= rad; dj++) for (let di = -rad; di <= rad; di++) {
        const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= n || j >= n) continue;
        const d = Math.hypot(ISL.gx0 + i * ISL.res - p.x, ISL.gz0 + j * ISL.res - p.z), w = smooth(half + 7, half + 0.6, d);
        const idx = j * n + i; if (w > W[idx]) { W[idx] = w; RY[idx] = p.y; }
      }
    }
  }
  for (let k = 0; k < n * n; k++) if (W[k] > 0) G[k] = lerp(G[k], RY[k], W[k]);
  islGrid = { G, W };
}
function islandH(x, z) {
  const fx = (x - ISL.gx0) / ISL.res, fz = (z - ISL.gz0) / ISL.res, n = ISL.n;
  if (fx < 0 || fz < 0 || fx >= n - 1 || fz >= n - 1) return -3.5;
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, G = islGrid.G;
  return lerp(lerp(G[j * n + i], G[j * n + i + 1], u), lerp(G[(j + 1) * n + i], G[(j + 1) * n + i + 1], u), v);
}
const onBridge = (x, z) => x >= HALF + 8 && x <= ISL.xb + 6 && Math.abs(z - ISL.zb) < 6.2;
// ground height for everything outside the city grid (called from groundAt)
function groundOuter(x, z) {
  if (!islGrid) return 0;
  if (x < ISL.xb && Math.abs(z - ISL.zb) < 6.5 && x > ISL.xa - 4) return deckY(x);
  return x > 560 ? Math.max(islandH(x, z), hooks.mainlandH(x, z)) : hooks.mainlandH(x, z);
}
const inIslandZone = (x, z) => x > ISL.shoreX - 40 && Math.hypot(x - ISL.cx, z - ISL.cz) < 330;
const islSide = x => x > ISL.xa - 12;
function isLand(x, z) { return onBridge(x, z) || hooks.onMainland(x, z) || (inIslandZone(x, z) && islandH(x, z) > -0.3); }
const islRoadW = (x, z) => { const i = Math.round((x - ISL.gx0) / ISL.res), j = Math.round((z - ISL.gz0) / ISL.res), n = ISL.n; return !islGrid || i < 0 || j < 0 || i >= n || j >= n ? 0 : islGrid.W[j * n + i]; };
// collision for the bridge & island (returns hit or null; sets ISL.handled when the point is out there)
function collideIsland(p, r, y) {
  ISL.handled = false; if (!islGrid) return null;
  let hit = null;
  if (p.x > ISL.xa - 1 - r && p.x < ISL.xb + 8 && Math.abs(p.z - ISL.zb) < 8) {
    ISL.handled = true; const lim = 5.8 - r;
    if (p.z > ISL.zb + lim) { p.z = ISL.zb + lim; hit = _hit; _hit.nx = 0; _hit.nz = -1; _hit.depth = 0.3; }
    if (p.z < ISL.zb - lim) { p.z = ISL.zb - lim; hit = _hit; _hit.nx = 0; _hit.nz = 1; _hit.depth = 0.3; }
    if (p.x < ISL.xb - 2) return hit;
  }
  if (p.x > ISL.shoreX - 30 && Math.hypot(p.x - ISL.cx, p.z - ISL.cz) < 330) {
    ISL.handled = true;
    const dx = p.x - ISL.cx, dz = p.z - ISL.cz, d = Math.hypot(dx, dz), th = Math.atan2(dz, dx), R = ISL.R(th) * 0.985 - r;
    if (!hooks.WATER_OK && d > R && !(Math.abs(p.z - ISL.zb) < 8 && p.x < ISL.xb + 8)) { p.x = ISL.cx + dx / d * R; p.z = ISL.cz + dz / d * R; hit = _hit; _hit.nx = -dx / d; _hit.nz = -dz / d; _hit.depth = 0.4; }
    for (const a of ISL.boxes) {
      if (y > a.top || (a.bottom !== undefined && y + 1.9 < a.bottom) || p.x < a.minX - r || p.x > a.maxX + r || p.z < a.minZ - r || p.z > a.maxZ + r) continue;
      const cx = clamp(p.x, a.minX, a.maxX), cz = clamp(p.z, a.minZ, a.maxZ); let ex = p.x - cx, ez = p.z - cz; const d2 = ex * ex + ez * ez;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) { const dd = Math.sqrt(d2); ex /= dd; ez /= dd; p.x += ex * (r - dd); p.z += ez * (r - dd); _hit.nx = ex; _hit.nz = ez; _hit.depth = r - dd; }
      else { const ox = p.x - (a.minX + a.maxX) / 2, oz = p.z - (a.minZ + a.maxZ) / 2; if (Math.abs(ox) > Math.abs(oz)) { p.x = ox > 0 ? a.maxX + r : a.minX - r; _hit.nx = Math.sign(ox); _hit.nz = 0; } else { p.z = oz > 0 ? a.maxZ + r : a.minZ - r; _hit.nx = 0; _hit.nz = Math.sign(oz); } _hit.depth = r; }
      hit = _hit;
    }
  }
  return hit;
}
function islSolid(minX, maxX, minZ, maxZ, top, bottom) { const b = { minX, maxX, minZ, maxZ, top }; if (bottom !== undefined) b.bottom = bottom; ISL.boxes.push(b); allBoxes.push(b); return b; }
// ---------------------------------------------------------------- visuals
const islRoadTex = canvasTex(128, 256, (g, w, h) => {
  g.fillStyle = '#3a3d42'; g.fillRect(0, 0, w, h);
  for (let k = 0; k < 900; k++) { const v = 50 + Math.random() * 30 | 0; g.fillStyle = `rgb(${v},${v},${v + 3})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  g.fillStyle = '#e8e4d8'; g.fillRect(6, 0, 4, h); g.fillRect(w - 10, 0, 4, h);
  g.fillStyle = '#f2c230'; g.fillRect(w / 2 - 5, 0, 3, h * 0.55); g.fillRect(w / 2 + 2, 0, 3, h * 0.55);
});
islRoadTex.wrapT = THREE.RepeatWrapping; islRoadTex.anisotropy = 4;
function ribbon(pts, width, yOff, mat, loop, yFn) {
  const n = pts.length, pos = [], uv = [], idx = []; let s = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], p = pts[i];
    let tx = b.x - a.x, tz = b.z - a.z; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
    if (i > 0) s += p.distanceTo(pts[i - 1]);
    const y = (yFn ? yFn(p) : p.y) + yOff;
    pos.push(p.x - tz * width / 2, y, p.z + tx * width / 2, p.x + tz * width / 2, y, p.z - tx * width / 2);
    uv.push(0, s / 18, 1, s / 18);
    if (i < n - 1) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  }
  if (loop) { const k = (n - 1) * 2; idx.push(k, 0, k + 1, k + 1, 0, 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; worldGroup.add(m); return m;
}
// gravel verges: inner edge tucked under the asphalt, outer edge draped onto the terrain (no saw-tooth intersections)
function verges(pts, width, loop, yFn, groundFn, mat) {
  const n = pts.length, half = width / 2;
  for (const side of [-1, 1]) {
    const pos = [], idx = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], p = pts[i];
      let tx = b.x - a.x, tz = b.z - a.z; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
      const nx = -tz * side, nz = tx * side, y0 = yFn(p) + 0.05;
      const ox = p.x + nx * (half + 1.5), oz = p.z + nz * (half + 1.5);
      pos.push(p.x + nx * (half - 0.4), y0, p.z + nz * (half - 0.4), ox, Math.min(y0 + 3, groundFn(ox, oz) + 0.14), oz);
      if (i < n - 1) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    }
    if (loop) { const k = (n - 1) * 2; idx.push(k, 0, k + 1, k + 1, 0, 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; worldGroup.add(m);
  }
}
const islVisH = (x, z) => islandH(x, z) - 0.32 * smooth(0.85, 0.98, islRoadW(x, z));
function buildIslandTerrain() {
  const seg = 300, geo = new THREE.PlaneGeometry(ISL.size, ISL.size, seg, seg).rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color(), R = mulberry32(77);
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k) + ISL.cx, z = pos.getZ(k) + ISL.cz, h = islandH(x, z);
    pos.setY(k, islVisH(x, z));
    const sl = Math.hypot(islandH(x + 2, z) - islandH(x - 2, z), islandH(x, z + 2) - islandH(x, z - 2)) / 4;
    const n1 = Math.sin(x * 0.11) * Math.cos(z * 0.13) * 0.5 + 0.5, rw = islGrid ? 0 : 0;
    const S = THREE.SRGBColorSpace;
    if (h < -0.5) c.setRGB(0.55, 0.5, 0.36, S);
    else if (h < 2.4 && Math.hypot(x - ISL.V.x, z - ISL.V.z) > 75) c.setRGB(0.84, 0.75, 0.52, S);
    else if (sl > 0.55) c.setRGB(0.47, 0.45, 0.41, S).multiplyScalar(0.9 + n1 * 0.2);
    else c.setRGB(lerp(0.3, 0.4, n1), lerp(0.5, 0.58, n1), lerp(0.22, 0.26, n1), S).multiplyScalar(0.92 + R() * 0.12);
    col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
  }
  pos.translate ? 0 : 0;
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })); m.position.set(ISL.cx, 0, ISL.cz); m.receiveShadow = true; worldGroup.add(m);
  const roadMat = new THREE.MeshStandardMaterial({ map: islRoadTex, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const shoulder = new THREE.MeshStandardMaterial({ color: 0x77705f, roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const yf = Rd => Rd.bridge ? (p => p.x < ISL.xb ? deckY(p.x) : islandH(p.x, p.z)) : (p => islandH(p.x, p.z));
  for (const Rd of ISL.roads) {
    const sp = Rd.bridge ? Rd.pts.filter(p => p.x >= ISL.xb - 1) : Rd.pts;
    if (sp.length > 1) verges(sp, Rd.w, Rd.loop, yf(Rd), islVisH, shoulder);
    ribbon(Rd.pts, Rd.w, 0.1, roadMat, Rd.loop, yf(Rd));
  }
}
function buildBridge() {
  const zb = ISL.zb, xa = ISL.xa, xb = ISL.xb, L = xb - xa, red = new THREE.MeshStandardMaterial({ color: 0xc4432c, roughness: 0.55, metalness: 0.35 });
  const conc = new THREE.MeshStandardMaterial({ color: 0x9a9da2, roughness: 0.9 }), dark = new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.7, metalness: 0.4 });
  // deck (girder) + railings, segmented along the arch
  const deck = [], rails = [], walk = [], seg = 6;
  for (let x = xa - 2; x < xb; x += seg) {
    const x2 = Math.min(xb, x + seg), y1 = deckY(x), y2 = deckY(x2), mx = (x + x2) / 2, len = Math.hypot(x2 - x, y2 - y1) + 0.05, pitch = Math.atan2(y2 - y1, x2 - x);
    const add = (arr, w, h, d, ox, oy, oz) => { const g = new THREE.BoxGeometry(len * w, h, d); g.translate(0, oy, oz); g.rotateZ(pitch); g.translate(mx + ox, (y1 + y2) / 2, zb); arr.push(g); };
    add(deck, 1, 1.4, 13.2, 0, -0.72, 0); add(walk, 1, 0.16, 1.7, 0, 0.06, -5.35); add(walk, 1, 0.16, 1.7, 0, 0.06, 5.35);
    add(deck, 1, 0.5, 1.1, 0, -1.5, -5.6); add(deck, 1, 0.5, 1.1, 0, -1.5, 5.6);
    for (const s of [-1, 1]) { add(rails, 1, 0.08, 0.1, 0, 1.05, s * 6.25); add(rails, 1, 0.08, 0.1, 0, 0.6, s * 6.25); add(rails, 1, 0.3, 0.35, 0, 0.1, s * 6.4); }
  }
  for (let x = xa; x < xb; x += 3) for (const s of [-1, 1]) { const g = new THREE.BoxGeometry(0.08, 1.1, 0.08); g.translate(x, deckY(x) + 0.55, zb + s * 6.25); rails.push(g); }
  const dm = new THREE.Mesh(mergeGeos(deck), red); dm.castShadow = true; dm.receiveShadow = true; worldGroup.add(dm);
  worldGroup.add(new THREE.Mesh(mergeGeos(rails), dark));
  const wm = new THREE.Mesh(mergeGeos(walk), new THREE.MeshStandardMaterial({ color: 0x8e9096, roughness: 0.9 })); wm.receiveShadow = true; worldGroup.add(wm);
  // two towers
  const tops = [];
  for (const t of [0.22, 0.78]) {
    const x = xa + L * t, base = -6, top = 78, parts = [];
    for (const s of [-1, 1]) { const g = new THREE.BoxGeometry(3, top - base, 3); g.translate(x, (top + base) / 2, zb + s * 8.2); parts.push(g); }
    for (const y of [deckY(x) - 3.5, 40, 60, 76]) { const g = new THREE.BoxGeometry(2.4, y > 70 ? 3 : 2, 16.4); g.translate(x, y, zb); parts.push(g); }
    const tm = new THREE.Mesh(mergeGeos(parts), red); tm.castShadow = true; worldGroup.add(tm);
    const pier = new THREE.Mesh(new THREE.BoxGeometry(9, 8, 24), conc); pier.position.set(x, -4, zb); worldGroup.add(pier);
    tops.push({ x, y: top - 1 });
    const warn = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2020, toneMapped: false })); warn.position.set(x, top + 1, zb); worldGroup.add(warn); ISL.warn = (ISL.warn || []).concat(warn);
  }
  // main cables (anchorage → tower → sag → tower → anchorage) + hangers
  const cableY = x => {
    const [A, B] = tops;
    if (x <= A.x) return lerp(deckY(xa) + 2, A.y, (x - xa) / (A.x - xa)) - 4 * Math.sin(Math.PI * (x - xa) / (A.x - xa));
    if (x >= B.x) return lerp(B.y, deckY(xb) + 2, (x - B.x) / (xb - B.x)) - 4 * Math.sin(Math.PI * (x - B.x) / (xb - B.x));
    const u = (x - A.x) / (B.x - A.x); return A.y - (A.y - (deckY((A.x + B.x) / 2) + 3)) * (1 - Math.pow(2 * u - 1, 2));
  };
  for (const s of [-1, 1]) {
    const pts = []; for (let x = xa; x <= xb; x += 4) pts.push(new V3(x, cableY(x), zb + s * 8.2));
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, 0.35, 6), red); worldGroup.add(tube);
  }
  const hang = [];
  for (let x = xa + 4; x < xb - 2; x += 5) { const y0 = deckY(x) + 0.2, y1 = cableY(x); if (y1 - y0 < 1) continue; for (const s of [-1, 1]) hang.push([x, (y0 + y1) / 2, zb + s * 8.0, y1 - y0]); }
  const hm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 4), red, hang.length), d = new THREE.Object3D();
  hang.forEach(([x, y, z, h], k) => { d.position.set(x, y, z); d.scale.set(1, h, 1); d.updateMatrix(); hm.setMatrixAt(k, d.matrix); });
  worldGroup.add(hm);
  // lamps along the deck
  const lampM = new THREE.MeshBasicMaterial({ color: 0xffe2a8, toneMapped: false }); ISL.lampMat = lampM;
  const posts = [], heads = [];
  for (let x = xa + 10; x < xb; x += 30) for (const s of [-1, 1]) {
    const y = deckY(x); posts.push(new THREE.BoxGeometry(0.15, 6, 0.15).translate(x, y + 3, zb + s * 6.6), new THREE.BoxGeometry(0.1, 0.1, 0.7).translate(x, y + 6, zb + s * 6.3));
    heads.push(new THREE.BoxGeometry(0.9, 0.18, 0.4).translate(x, y + 5.95, zb + s * 6.0));
  }
  worldGroup.add(new THREE.Mesh(mergeGeos(posts), dark), new THREE.Mesh(mergeGeos(heads), lampM));
  // anchorage blocks at each end
  for (const x of [xa - 4, xb + 2]) { const a = new THREE.Mesh(new THREE.BoxGeometry(8, 4, 22), conc); a.position.set(x, deckY(x) - 2.15, zb); worldGroup.add(a); }
  // welcome sign at the island end
  const sm = new THREE.MeshBasicMaterial({ map: signTex('WELCOME TO SUNSET ISLE', '#1b3a52', '#ffcf6b', 1024, 128), toneMapped: false }); signMats.push(sm);
  const gate = new THREE.Group(); gate.position.set(xb + 14, isl.landY, zb);
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.5, 7.5, 0.5), dark); p.position.set(0, 3.75, s * 6.6); gate.add(p); }
  const pl = new THREE.Mesh(new THREE.PlaneGeometry(12.5, 1.6), sm); pl.position.set(-0.3, 6.6, 0); pl.rotation.y = -Math.PI / 2; gate.add(pl);
  const pb = pl.clone(); pb.rotation.y = Math.PI / 2; pb.position.x = 0.3; gate.add(pb);
  worldGroup.add(gate);
  ISL.cableY = cableY;
}
// island buildings use the city's building shader (instanced)
const bIsland = new Batch(unitBox, buildingMat, { cast: true, receive: true });
function islBuilding(x, z, w, d, h, color, y0) {
  const y = y0 !== undefined ? y0 : Math.min(islandH(x - w / 2, z - d / 2), islandH(x + w / 2, z - d / 2), islandH(x - w / 2, z + d / 2), islandH(x + w / 2, z + d / 2)) - 0.3;
  bIsland.add(x, y, z, w, h + 0.3, d, 0, color); islSolid(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y + h + 0.3); return y + h + 0.3;
}
function roadDist(x, z) { let bd = 1e9; for (const R of ISL.roads) for (let i = 0; i < R.pts.length; i += 2) { const p = R.pts[i]; const d = dist2(p.x, p.z, x, z); if (d < bd) bd = d; } return Math.sqrt(bd); }
function buildIslandTown() {
  const R = mulberry32(4242), rr = (a, b) => a + (b - a) * R(), V = ISL.V;
  const pal = [0xf2ead8, 0xe8d3b0, 0xd98c62, 0xa9c8d8, 0xf0f0ea, 0xe7c28c, 0xc96a4a];
  // harbour village: a loose grid of 2–3 storey buildings around the square
  const placed = [];
  for (let k = 0; k < 40 && placed.length < 14; k++) {
    const x = V.x + rr(-60, 70), z = V.z + rr(-65, 65), w = rr(10, 18), d = rr(10, 16);
    if (roadDist(x, z) < Math.max(w, d) / 2 + 6) continue;
    if (placed.some(q => Math.abs(q.x - x) < (q.w + w) / 2 + 4 && Math.abs(q.z - z) < (q.d + d) / 2 + 4)) continue;
    if (islandH(x, z) < 1.2) continue;
    placed.push({ x, z, w, d }); islBuilding(x, z, w, d, rr(6, 11), pal[Math.floor(R() * pal.length)]);
  }
  ISL.village = placed;
  // awnings for the village shops
  const aw = [0x2a8a8a, 0xc4432c, 0x1f3f75, 0xe0a020];
  for (const q of placed) { const m = new THREE.Mesh(new THREE.BoxGeometry(q.w * 0.8, 0.15, 1.6), lambert(aw[Math.floor(R() * aw.length)])); m.position.set(q.x, islandH(q.x, q.z) + 3, q.z - q.d / 2 - 0.8); worldGroup.add(m); }
  // villas on the hillsides: white boxes, glass band, a pool
  const villaM = lambert(0xf4f2ec), glassV = new THREE.MeshStandardMaterial({ color: 0x1c2f3c, roughness: 0.08, metalness: 0.8 }), poolM = new THREE.MeshStandardMaterial({ color: 0x3fb8d8, roughness: 0.08, metalness: 0.2 });
  let villas = 0;
  for (let k = 0; k < 120 && villas < 9; k++) {
    const th = rr(-Math.PI, Math.PI), rad = rr(0.3, 0.7) * ISL.R(th), x = ISL.cx + Math.cos(th) * rad, z = ISL.cz + Math.sin(th) * rad, h0 = islandH(x, z);
    if (h0 < 6 || roadDist(x, z) < 14 || roadDist(x, z) > 40 || Math.hypot(x - ISL.P1.x, z - ISL.P1.z) < 45 || Math.hypot(x - V.x, z - V.z) < 85) continue;
    if (ISL.boxes.some(b => x > b.minX - 20 && x < b.maxX + 20 && z > b.minZ - 20 && z < b.maxZ + 20)) continue;
    const yb = Math.min(islandH(x - 8, z - 6), islandH(x + 8, z - 6), islandH(x - 8, z + 6), islandH(x + 8, z + 6));
    const g = new THREE.Group(); g.position.set(x, yb, z); g.rotation.y = rr(0, 6.28);
    const lower = new THREE.Mesh(new THREE.BoxGeometry(16, 3.6 + h0 - yb, 11), villaM); lower.position.y = (3.6 + h0 - yb) / 2; lower.castShadow = true; g.add(lower);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(11, 3.2, 9), villaM); upper.position.set(2, 3.6 + h0 - yb + 1.6, -1); upper.castShadow = true; g.add(upper);
    const gl1 = new THREE.Mesh(new THREE.BoxGeometry(14, 2, 0.1), glassV); gl1.position.set(0, h0 - yb + 1.6, 5.52); g.add(gl1);
    const gl2 = new THREE.Mesh(new THREE.BoxGeometry(9, 1.9, 0.1), glassV); gl2.position.set(2, 3.6 + h0 - yb + 1.6, 3.52); g.add(gl2);
    const pool = new THREE.Mesh(new THREE.BoxGeometry(7, 0.1, 3.6), poolM); pool.position.set(-2, 3.62 + h0 - yb, 9.5); g.add(pool);
    const deckM = new THREE.Mesh(new THREE.BoxGeometry(10, 0.4, 6), lambert(0x8a6a4a)); deckM.position.set(-2, 3.4 + h0 - yb, 9.5); g.add(deckM);
    worldGroup.add(g);
    // collision: rotated footprint → generous AABB
    const c = Math.abs(Math.cos(g.rotation.y)), s = Math.abs(Math.sin(g.rotation.y)), hx = (16 * c + 11 * s) / 2, hz = (16 * s + 11 * c) / 2;
    islSolid(x - hx, x + hx, z - hz, z + hz, yb + 3.6 + h0 - yb + 3.2); villas++;
  }
  bIsland.build();
}
function buildLighthouse() {
  const P = ISL.P1, y = isl.peakY, g = new THREE.Group(); g.position.set(P.x, y, P.z); worldGroup.add(g);
  const stripes = canvasTex(64, 256, (c, w, h) => { for (let k = 0; k < 8; k++) { c.fillStyle = k % 2 ? '#c0392b' : '#f4f2ec'; c.fillRect(0, k * h / 8, w, h / 8); } });
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 3.0, 24, 20, 1), new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.6 })); tower.position.y = 12; tower.castShadow = true; g.add(tower);
  const gal = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 0.4, 20), lambert(0x2a2d33)); gal.position.y = 24.2; g.add(gal);
  ISL.lantern = new THREE.MeshStandardMaterial({ color: 0xfff2c0, emissive: 0xffd070, emissiveIntensity: 0.4, transparent: true, opacity: 0.85 });
  const lan = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 2.6, 14), ISL.lantern); lan.position.y = 25.7; g.add(lan);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(2.2, 2, 14), lambert(0xc0392b)); cap.position.y = 28; g.add(cap);
  // rotating beams for the night
  const beamM = new THREE.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  ISL.beam = new THREE.Group(); ISL.beam.position.y = 25.7; g.add(ISL.beam); ISL.beamMat = beamM;
  for (const s of [-1, 1]) { const c = new THREE.Mesh(new THREE.ConeGeometry(9, 140, 20, 1, true).translate(0, -70, 0).rotateZ(s * Math.PI / 2), beamM); ISL.beam.add(c); }
  const cottage = new THREE.Mesh(new THREE.BoxGeometry(8, 4, 6), lambert(0xf2ead8)); cottage.position.set(-8, 2, 6); cottage.castShadow = true; g.add(cottage);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(5.6, 2.4, 4).rotateY(Math.PI / 4), lambert(0x7a3a2a)); roof.position.set(-8, 5.2, 6); roof.scale.set(1, 1, 0.78); g.add(roof);
  islSolid(P.x - 3.2, P.x + 3.2, P.z - 3.2, P.z + 3.2, y + 30); islSolid(P.x - 12, P.x - 4, P.z + 3, P.z + 9, y + 6);
  // lookout with a coin telescope facing the city
  const lx = P.x - 14, lz = P.z - 16, ly = islandH(lx, lz), yaw = Math.atan2(-1, 0.12);
  const tg = new THREE.Group(); tg.position.set(lx, ly, lz); tg.rotation.y = yaw; worldGroup.add(tg);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 1.15, 10), lambert(0x2a2e35)); post.position.y = 0.58; tg.add(post);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.12, 0.75, 14).rotateX(Math.PI / 2), lambert(0x2f8bff)); body.position.set(0, 1.28, 0.05); tg.add(body);
  const scope = { x: lx, z: lz, yaw, g: tg, y: ly, pitch: -0.03 };
  const o = addCustomPOI('scope', new V3(lx - Math.sin(yaw) * 0.9, ly, lz - Math.cos(yaw) * 0.9), 1.4, 0x2f8bff, '◎', () => player.car ? null : { prompt: `Press <kbd>${keyName('use')}</kbd> to look back at the city`, act: () => useScope(scope) });
  o.name = 'Lighthouse Lookout';
}
function buildIslandNature() {
  const R = mulberry32(1234), d = new THREE.Object3D();
  const palms = [], trees = [], rocks = [];
  for (let k = 0; k < 2600; k++) {
    const x = ISL.gx0 + R() * ISL.size, z = ISL.gz0 + R() * ISL.size, h = islandH(x, z); if (h < -0.6) continue;
    const dr = roadDist(x, z); if (dr < 7) continue;
    if (ISL.boxes.some(b => x > b.minX - 3 && x < b.maxX + 3 && z > b.minZ - 3 && z < b.maxZ + 3)) continue;
    const sl = Math.abs(islandH(x + 2, z) - islandH(x - 2, z)) / 4 + Math.abs(islandH(x, z + 2) - islandH(x, z - 2)) / 4;
    if (h < 2.6 && h > 0.6 && palms.length < 70 && R() < 0.25) palms.push([x, h, z, rr2(R, 7, 11)]);
    else if (h >= 3 && sl < 0.45 && trees.length < 260 && R() < 0.4) trees.push([x, h, z, rr2(R, 0.8, 1.4)]);
    else if ((h < 1.2 || sl > 0.55) && rocks.length < 120 && R() < 0.3) rocks.push([x, h, z, rr2(R, 0.8, 2.4)]);
  }
  const mk = (geo, mat, list, fn) => { const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length)); list.forEach((it, i) => { fn(d, it, i); d.updateMatrix(); m.setMatrixAt(i, d.matrix); }); m.castShadow = true; worldGroup.add(m); return m; };
  hooks.plantTrees(palms.map(([x, h, z, s]) => ({ kind: 'palm', x, y: h - 0.1, z, h: s })).concat(trees.map(([x, h, z, s]) => ({ kind: 'broad', x, y: h, z, s }))), 'isle');
  mk(new THREE.DodecahedronGeometry(1, 0), stdMat(0x7a746a, { flatShading: true }), rocks, (o, [x, h, z, s], i) => { o.position.set(x, h - s * 0.3, z); o.scale.set(s, s * 0.7, s * 1.1); o.rotation.set(i, i * 2, 0); });
  ISL.trees = trees;
}
const rr2 = (R, a, b) => a + (b - a) * R();
function buildMarina() {
  const mth = Math.PI / 2 + 0.25, S = ISL.R(mth), x0 = ISL.cx + Math.cos(mth) * (S - 6), z0 = ISL.cz + Math.sin(mth) * (S - 6), dx = Math.cos(mth), dz = Math.sin(mth);
  const wood = lambert(0x8a6a4a), g = new THREE.Group(); worldGroup.add(g);
  for (let k = 0; k < 14; k++) { const p = new THREE.Mesh(new THREE.BoxGeometry(4, 0.3, 3.2), wood); p.position.set(x0 + dx * k * 3, 0.6, z0 + dz * k * 3); p.rotation.y = Math.atan2(dx, dz); g.add(p); }
  ISL.pier = { x0, z0, dx, dz, len: 42 };
  ISL.boats = [];
  const hullM = [lambert(0xf2f2ee), lambert(0x1f3f75), lambert(0xc4432c)];
  for (let k = 0; k < 3; k++) {
    const b = new THREE.Group(), side = k % 2 ? 1 : -1, t = 12 + k * 10;
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.2, 8), hullM[k]); hull.position.y = 0.2; b.add(hull);
    const bow = new THREE.Mesh(new THREE.ConeGeometry(1.3, 2.4, 4).rotateX(Math.PI / 2).rotateZ(Math.PI / 4), hullM[k]); bow.position.set(0, 0.2, 5.1); bow.scale.set(1.4, 0.65, 1); b.add(bow);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2, 1.3, 3), lambert(0xe8e8e8)); cab.position.set(0, 1.3, -0.8); b.add(cab);
    if (k === 1) { const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 9), lambert(0xdddddd)); mast.position.set(0, 5, 0.5); b.add(mast); }
    b.position.set(x0 + dx * t - dz * side * 4.5, -0.5, z0 + dz * t + dx * side * 4.5); b.rotation.y = Math.atan2(dx, dz); g.add(b); ISL.boats.push(b);
  }
}
// ---------------------------------------------------------------- map
function drawIslandOnMap() {
  if (!islGrid) return;
  const g = mapCanvas.getContext('2d'), w = mapX, h = mapZ;
  const step = 2, n = ISL.size / step, off = document.createElement('canvas'); off.width = off.height = n;
  const og = off.getContext('2d'), img = og.createImageData(n, n), D = img.data;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = ISL.gx0 + (i + 0.5) * step, z = ISL.gz0 + (j + 0.5) * step, y = islandH(x, z), k = (j * n + i) * 4; if (y < -0.6) continue;
    const c = y < 2.4 && Math.hypot(x - ISL.V.x, z - ISL.V.z) > 75 ? [201, 178, 122] : y > 18 ? [91, 122, 74] : [74, 110, 60], sh = 1 + clamp((islandH(x - 2, z - 2) - y) * 0.08, -0.18, 0.18);
    D[k] = c[0] * sh; D[k + 1] = c[1] * sh; D[k + 2] = c[2] * sh; D[k + 3] = 255;
  }
  og.putImageData(img, 0, 0); g.imageSmoothingEnabled = true; g.drawImage(off, w(ISL.gx0), h(ISL.gz0), ISL.size * MS, ISL.size * MS);
  g.lineCap = g.lineJoin = 'round';
  for (const R of ISL.roads) { g.strokeStyle = R.bridge ? '#c4432c' : '#8d929b'; g.lineWidth = Math.max(2, R.w * MS); g.beginPath(); R.pts.forEach((p, i) => i ? g.lineTo(w(p.x), h(p.z)) : g.moveTo(w(p.x), h(p.z))); if (R.loop) g.closePath(); g.stroke(); }
  g.fillStyle = '#2a2d34'; for (const b of ISL.boxes) g.fillRect(w(b.minX), h(b.minZ), (b.maxX - b.minX) * MS, (b.maxZ - b.minZ) * MS);
  g.fillStyle = 'rgba(255,255,255,.75)'; g.font = `bold ${Math.round(18 * MS * 2)}px Inter, sans-serif`; g.textAlign = 'center'; g.fillText('SUNSET ISLE', w(ISL.cx), h(ISL.cz - 120));
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get ISL() { return ISL; }, get collideIsland() { return collideIsland; }, get groundOuter() { return groundOuter; }, get isLand() { return isLand; } });

export { ISL, buildBridge, buildIslandGrid, buildIslandNature, buildIslandRoads, buildIslandTerrain, buildIslandTown, buildLighthouse, buildMarina, drawIslandOnMap, inIslandZone, isLand, isl, islGrid, islRoadTex, islRoadW, islSide, islandH, onBridge, ribbon, verges };

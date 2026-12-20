// world/mainland.js — mainland terrain, coast, highway and countryside
// Code moved verbatim from the single-file EonCity.html (former section 18_mainland)
import * as THREE from 'three';
import { hooks, defineHooks } from '../core/hooks.js';
import { V3, clamp, dist2, lerp, mulberry32, pick, rand, randi, smooth } from '../core/utils.js';
import { game } from '../core/state.js';
import { BRIDGE_Z, HALF, LINK_X, LINK_Z, worldGroup } from './grid.js';
import { stdMat } from './batches.js';
import { _hit, groundAt } from './city.js';
import { TRAFFIC_TYPES } from '../data/vehicles.js';
import { Vehicle, vehicles } from '../entities/vehicle.js';
import { focusPos, player } from '../gameplay/player.js';
import { MS } from '../ui/map.js';
import { ISL, islRoadTex, ribbon, verges } from './island.js';
import { pathFollow } from '../gameplay/island-life.js';
// =====================================================================
//  MAINLAND — the city now sits on real land: a green belt around it,
//  rolling countryside rising into mountains, an east-bay coastline
//  facing Sunset Isle, a coastal highway loop, forests and turbines
// =====================================================================
const ML = { res: 4, ext: 900, edge: 840, belt: 405, roads: [], cars: [], built: false };
ML.n = (ML.ext * 2) / ML.res + 1;
// east coast (bay): wobbly, with headlands curving out to the north and south
const coastX = z => Math.min(640, 456 + 14 * Math.sin(z * 0.013 + 0.6) + 9 * Math.sin(z * 0.037 + 2) + 0.65 * Math.max(0, Math.abs(z) - 430));
// rounded-square distance from the city centre
const sqd = (x, z) => Math.pow(Math.pow(Math.abs(x), 6) + Math.pow(Math.abs(z), 6), 1 / 6);
function mlRawH(x, z) {
  const d = sqd(x, z);
  if (d < ML.belt) return 0;
  const n = 0.5 + 0.25 * Math.sin(x * 0.011 + 1.3) * Math.cos(z * 0.013) + 0.15 * Math.sin((x - z) * 0.027) + 0.1 * Math.sin(x * 0.06) * Math.sin(z * 0.05);
  const cst = coastX(z), sea = smooth(cst - 10, cst - 260, x);
  let h = smooth(ML.belt, 760, d) * (14 + 46 * n) * (0.4 + 0.6 * sea) + smooth(690, 860, d) * 110 * (0.7 + 0.5 * n) * sea;
  // fields: flatten the low ground just outside the belt
  h *= lerp(0.35, 1, smooth(ML.belt + 20, ML.belt + 140, d));
  // coastline: beach then sea floor
  const cx = cst;
  // the bridge approach runs flat across the shore
  { const ad = hooks.apDist(x, z); if (ad < 75) h = lerp(h, 0, smooth(75, 4, ad)); }
  const bz = Math.abs(z - BRIDGE_Z); if (bz < 40 && x > HALF && x < ISL.xa + 2) h = lerp(h, 0, smooth(40, 14, bz));
  if (x > cx - 60) { h = lerp(h, 0.4, smooth(cx - 60, cx - 18, x)); h = lerp(h, -3.2, smooth(cx - 8, cx + 12, x)); }
  return h;
}
let mlGrid = null;
function buildMainlandGrid() {
  const n = ML.n, G = new Float32Array(n * n), W = new Float32Array(n * n), RY = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) G[j * n + i] = mlRawH(-ML.ext + i * ML.res, -ML.ext + j * ML.res);
  // blend the terrain into the highway & connector roads
  for (const R of ML.roads) {
    const half = R.w / 2;
    for (const p of R.pts) {
      const ci = Math.round((p.x + ML.ext) / ML.res), cj = Math.round((p.z + ML.ext) / ML.res), rad = Math.ceil((half + 10) / ML.res);
      for (let dj = -rad; dj <= rad; dj++) for (let di = -rad; di <= rad; di++) {
        const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= n || j >= n) continue;
        const d = Math.hypot(-ML.ext + i * ML.res - p.x, -ML.ext + j * ML.res - p.z), w = smooth(half + 10, half + 1, d), k = j * n + i;
        if (w > W[k]) { W[k] = w; RY[k] = p.y; }
      }
    }
  }
  for (let k = 0; k < n * n; k++) if (W[k] > 0) G[k] = lerp(G[k], RY[k], W[k]);
  mlGrid = { G, W };
}
function mainlandH(x, z) {
  if (!mlGrid) return mlRawH(x, z);
  const fx = (x + ML.ext) / ML.res, fz = (z + ML.ext) / ML.res, n = ML.n;
  if (fx < 0 || fz < 0 || fx >= n - 1 || fz >= n - 1) return -3.5;
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, G = mlGrid.G;
  return lerp(lerp(G[j * n + i], G[j * n + i + 1], u), lerp(G[(j + 1) * n + i], G[(j + 1) * n + i + 1], u), v);
}
function mainlandRoadW(x, z) {
  if (!mlGrid) return 0;
  const i = Math.round((x + ML.ext) / ML.res), j = Math.round((z + ML.ext) / ML.res), n = ML.n;
  return i < 0 || j < 0 || i >= n || j >= n ? 0 : mlGrid.W[j * n + i];
}
const mlVisH = (x, z) => { const h = mainlandH(x, z); return (h > 0.05 || x > coastX(z) - 30 ? h : -0.1) - 0.3 * smooth(0.85, 0.98, mainlandRoadW(x, z)); };
const inCity = (x, z) => Math.abs(x) <= HALF + 8 && Math.abs(z) <= HALF + 8;
function onMainland(x, z) { return !inCity(x, z) && sqd(x, z) <= ML.edge && x < coastX(z) - 1; }
// ---------------------------------------------------------------- roads: coast highway + connectors into the city
function buildMainlandRoads() {
  // rounded rectangle: west/north/south at ~470 from the centre, east side squeezed between the metro and the bay
  const X0 = -478, X1 = 418, Z0 = -478, Z1 = 478, cr = 70, ctl = [];
  const corner = (cx, cz, a0) => { for (let k = 0; k <= 6; k++) { const a = a0 + k / 6 * Math.PI / 2; ctl.push(new V3(cx + Math.cos(a) * cr, 0, cz + Math.sin(a) * cr)); } };
  corner(X1 - cr, Z1 - cr, 0); corner(X0 + cr, Z1 - cr, Math.PI / 2); corner(X0 + cr, Z0 + cr, Math.PI); corner(X1 - cr, Z0 + cr, Math.PI * 1.5);
  const loop = new THREE.CatmullRomCurve3(ctl, true, 'centripetal'), pts = loop.getSpacedPoints(Math.ceil(loop.getLength() / 3));
  pts.pop();
  ML.roads.push({ id: 'highway', pts, loop: true, w: 11 });
  // connectors from the city's edge streets out to the highway
  const con = (a, b) => { const c = new THREE.LineCurve3(a, b); ML.roads.push({ id: 'con', pts: c.getSpacedPoints(Math.ceil(a.distanceTo(b) / 3)), loop: false, w: 9 }); };
  for (const z of LINK_Z) con(new V3(-HALF - 6, 0, z), new V3(X0 + 2, 0, z));
  for (const x of LINK_X) { con(new V3(x, 0, HALF + 6), new V3(x, 0, Z1 - 2)); con(new V3(x, 0, -HALF - 6), new V3(x, 0, Z0 + 2)); }
  // the airport access road
  con(new V3(40, 0, Z0 + 2), new V3(40, 0, hooks.AP.park.z1 + 1));
  // the bridge approach (flat, crosses the highway at grade and meets the bridge deck)
  { const a = new V3(HALF + 6, 0, BRIDGE_Z), b = new V3(ISL.xa - 4, 0, BRIDGE_Z); ML.roads.push({ id: 'approach', pts: new THREE.LineCurve3(a, b).getSpacedPoints(Math.ceil((b.x - a.x) / 3)), loop: false, w: 9, flat: true }); }
  // heights: follow the land, smoothed
  for (const R of ML.roads) {
    const n = R.pts.length;
    if (R.flat) { for (const p of R.pts) p.y = 0; continue; }
    for (const p of R.pts) p.y = Math.max(0, mlRawH(p.x, p.z));
    for (let pass = 0; pass < 8; pass++) {
      const ys = R.pts.map(p => p.y);
      for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let k = -8; k <= 8; k++) { let j = i + k; if (R.loop) j = (j + n) % n; else if (j < 0 || j >= n) continue; s += ys[j]; c++; } R.pts[i].y = s / c; }
    }
    // pin the ends of connectors to the city and to the highway
    if (!R.loop) { R.pts[0].y = 0; for (let i = 0; i < Math.min(8, n); i++) R.pts[i].y *= i / 8; }
    else for (const p of R.pts) if (p.x > HALF) p.y *= smooth(10, 30, Math.abs(p.z - BRIDGE_Z));   // level crossing with the bridge approach
  }
  // connectors meet the highway at its height
  const hw = ML.roads[0].pts;
  for (const R of ML.roads.slice(1)) { if (R.flat) continue; const e = R.pts[R.pts.length - 1]; let best = hw[0], bd = 1e9; for (const q of hw) { const d = dist2(q.x, q.z, e.x, e.z); if (d < bd) { bd = d; best = q; } } const n = R.pts.length; for (let i = 0; i < Math.min(10, n); i++) R.pts[n - 1 - i].y = lerp(best.y, R.pts[n - 1 - i].y, i / 10); }
}
// ---------------------------------------------------------------- visuals
function mlColor(x, z, h, c) {
  const S = THREE.SRGBColorSpace, cxz = coastX(z);
  const sl = Math.hypot(mainlandH(x + 4, z) - mainlandH(x - 4, z), mainlandH(x, z + 4) - mainlandH(x, z - 4)) / 8;
  const n1 = 0.5 + 0.5 * Math.sin(x * 0.09) * Math.cos(z * 0.07), d = sqd(x, z);
  const ad = hooks.apDist(x, z);
  if (ad < 2) { const st = (Math.floor(x / 14) % 2) * 0.035; c.setRGB(0.42 + st, 0.6 + st, 0.32, S); return c; }
  if (h < -0.4) c.setRGB(0.52, 0.47, 0.34, S);
  else if (x > cxz - 34) c.setRGB(0.85, 0.76, 0.53, S);                                              // bay beaches
  else if (d < ML.belt + 6) c.setRGB(lerp(0.36, 0.42, n1), lerp(0.55, 0.6, n1), lerp(0.28, 0.3, n1), S);  // city green belt
  else if (h > 70 && sl < 0.6) c.setRGB(0.86, 0.88, 0.9, S);                                          // snowy peaks
  else if (sl > 0.5 || h > 55) c.setRGB(0.5, 0.48, 0.44, S).multiplyScalar(0.85 + n1 * 0.25);         // rock
  else if (d < ML.belt + 160 && h < 10) {                                                              // farmland strips
    const f = Math.floor((x * 0.7 + z * 0.3) / 26) % 3, s2 = (Math.floor((x + z * 1.7) / 9) % 2) * 0.04;
    if (f === 0) c.setRGB(0.62 + s2, 0.6 + s2, 0.32, S); else if (f === 1) c.setRGB(0.4, 0.58 + s2, 0.28, S); else c.setRGB(0.5, 0.44 + s2, 0.3, S);
  } else c.setRGB(lerp(0.28, 0.38, n1), lerp(0.47, 0.56, n1), lerp(0.22, 0.27, n1), S);
  return c;
}
const mlVisY = (x, z) => (Math.abs(x) < HALF - 4 && Math.abs(z) < HALF - 4) ? -0.6 : x > coastX(z) + 24 ? Math.min(mainlandH(x, z), -6) : mlVisH(x, z);
function buildMainlandTerrain() {
  // 6×6 tiles (frustum-culled separately); normals from the height field so the seams are invisible
  const T = 6, size = ML.ext * 2 / T, seg = 60, c = new THREE.Color(), mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  ML.tiles = [];
  for (let tj = 0; tj < T; tj++) for (let ti = 0; ti < T; ti++) {
    const ox = -ML.ext + (ti + 0.5) * size, oz = -ML.ext + (tj + 0.5) * size;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2);
    const pos = geo.attributes.position, nor = geo.attributes.normal, col = new Float32Array(pos.count * 3);
    for (let k = 0; k < pos.count; k++) {
      const x = pos.getX(k) + ox, z = pos.getZ(k) + oz, y = mlVisY(x, z);
      pos.setY(k, y);
      const e = 2.5, nx = mlVisY(x - e, z) - mlVisY(x + e, z), nz = mlVisY(x, z - e) - mlVisY(x, z + e), L = Math.hypot(nx, 2 * e, nz);
      nor.setXYZ(k, nx / L, 2 * e / L, nz / L);
      if (Math.abs(x) < HALF - 4 && Math.abs(z) < HALF - 4) c.setRGB(0.2, 0.2, 0.2); else mlColor(x, z, mainlandH(x, z), c);
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, mat); m.position.set(ox, 0, oz); m.receiveShadow = true; worldGroup.add(m); ML.tiles.push(m);
  }

  const roadMat = new THREE.MeshStandardMaterial({ map: islRoadTex, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const shoulder = new THREE.MeshStandardMaterial({ color: 0x77705f, roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const roadTop = roadMat.clone(); roadTop.polygonOffsetFactor = roadTop.polygonOffsetUnits = -3;   // side roads draw over the highway at junctions
  for (const R of ML.roads) { verges(R.pts, R.w, R.loop, p => p.y, mlVisH, shoulder); ribbon(R.pts, R.w, R.loop ? 0.1 : 0.14, R.loop ? roadMat : roadTop, R.loop); }
}
function buildMainlandNature() {
  const R = mulberry32(8080), d = new THREE.Object3D(), trees = [], rocks = [];
  for (let k = 0; k < 9000 && trees.length < 900; k++) {
    const x = (R() * 2 - 1) * ML.edge, z = (R() * 2 - 1) * ML.edge; if (inCity(x, z) || sqd(x, z) < ML.belt + 25 || x > coastX(z) - 40 || hooks.apDist(x, z) < 45) continue;
    const h = mainlandH(x, z); if (h > 68 || mainlandRoadW(x, z) > 0.05) continue;
    const sl = Math.hypot(mainlandH(x + 4, z) - mainlandH(x - 4, z), mainlandH(x, z + 4) - mainlandH(x, z - 4)) / 8;
    const forest = 0.5 + 0.5 * Math.sin(x * 0.017 + 2) * Math.cos(z * 0.021 + 1);
    if (sl < 0.55 && R() < forest * (h > 12 ? 1 : 0.35)) trees.push([x, h, z, 0.9 + R() * 0.8]);
    else if (sl > 0.5 && rocks.length < 200 && R() < 0.3) rocks.push([x, h, z, 1 + R() * 3]);
  }
  const mk = (geo, mat, list, fn, cast = true) => { const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length)); list.forEach((it, i) => { fn(d, it, i); d.updateMatrix(); m.setMatrixAt(i, d.matrix); }); m.castShadow = cast; worldGroup.add(m); return m; };
  hooks.plantTrees(trees.map(([x, h, z, s]) => ({ kind: h > 20 || hooks.thash(x, 7, z) < 0.45 ? 'pine' : 'broad', x, y: h, z, s })), 'city');
  mk(new THREE.DodecahedronGeometry(1, 0), stdMat(0x77716a, { flatShading: true }), rocks, (o, [x, h, z, s], i) => { o.position.set(x, h - s * 0.3, z); o.scale.set(s, s * 0.6, s * 1.2); o.rotation.set(i, i * 2, 0); });
  // wind farm on the northern ridge
  ML.turbines = [];
  const tm = new THREE.MeshStandardMaterial({ color: 0xf2f4f6, roughness: 0.5 });
  for (let k = 0; k < 7; k++) {
    const x = -420 + k * 110 + (k % 2) * 25, z = 640 + (k % 3) * 30, h = mainlandH(x, z); if (h < 15 || x > coastX(z) - 60) continue;
    const g = new THREE.Group(); g.position.set(x, h - 1, z); worldGroup.add(g);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.6, 52, 10).translate(0, 26, 0), tm); mast.castShadow = true; g.add(mast);
    const hub = new THREE.Group(); hub.position.set(0, 52, -1.8); g.add(hub);
    hub.add(new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.2, 5.5), tm));
    const rot = new THREE.Group(); rot.position.z = -3.2; hub.add(rot);
    for (let b = 0; b < 3; b++) { const bl = new THREE.Mesh(new THREE.BoxGeometry(1.2, 22, 0.25).translate(0, 11.5, 0), tm); bl.rotation.z = b * Math.PI * 2 / 3; rot.add(bl); }
    const red = new THREE.Mesh(new THREE.SphereGeometry(0.4, 6, 4), new THREE.MeshBasicMaterial({ color: 0xff2020, toneMapped: false })); red.position.set(0, 1.4, 0); hub.add(red);
    g.rotation.y = Math.PI + 0.3; ML.turbines.push({ rot, red, sp: 0.6 + (k % 3) * 0.12 });
  }
}
function drawMainlandOnMap(g, w) {
  if (!mlGrid) return;
  // rasterise at 3 m per pixel into an offscreen canvas, then scale it up smoothly (no stair-stepped coastline)
  const step = 3, n = Math.round(ML.ext * 2 / step), off = document.createElement('canvas'); off.width = off.height = n;
  const og = off.getContext('2d'), img = og.createImageData(n, n), D = img.data, hex = c => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  const C = { sand: hex('#c9b27a'), snow: hex('#d8dcdf'), rock: hex('#6e6a5e'), hill: hex('#4f6c3e'), belt: hex('#4f7a44'), land: hex('#4a6e3c'), farm: hex('#6f7a45') };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -ML.ext + (i + 0.5) * step, z = -ML.ext + (j + 0.5) * step, h = mainlandH(x, z), k = (j * n + i) * 4; if (h < -0.6) continue;
    const d = sqd(x, z), c = x > coastX(z) - 34 ? C.sand : h > 70 ? C.snow : h > 45 ? C.rock : h > 20 ? C.hill : d < ML.belt + 6 ? C.belt : d < ML.belt + 160 && h < 10 ? C.farm : C.land;
    const shade = 1 + clamp((mainlandH(x - 3, z - 3) - h) * 0.05, -0.18, 0.18);
    D[k] = c[0] * shade; D[k + 1] = c[1] * shade; D[k + 2] = c[2] * shade; D[k + 3] = 255;
  }
  og.putImageData(img, 0, 0); g.imageSmoothingEnabled = true; g.drawImage(off, w(-ML.ext), w(-ML.ext), ML.ext * 2 * MS, ML.ext * 2 * MS);
  g.lineCap = g.lineJoin = 'round';
  for (const R of ML.roads) { g.strokeStyle = '#8d929b'; g.lineWidth = Math.max(2, R.w * MS); g.beginPath(); R.pts.forEach((p, i) => i ? g.lineTo(w(p.x), w(p.z)) : g.moveTo(w(p.x), w(p.z))); if (R.loop) g.closePath(); g.stroke(); }
  hooks.drawAirportOnMap(g, w);
}
// ---------------------------------------------------------------- highway traffic
function spawnHighwayCar() {
  const f = focusPos(), P = ML.roads[0].pts;
  for (let tries = 0; tries < 10; tries++) {
    const i = randi(0, P.length - 1), p = P[i], d = dist2(p.x, p.z, f.x, f.z);
    if (d < 80 * 80 || d > 215 * 215 || vehicles.some(o => dist2(o.pos.x, o.pos.z, p.x, p.z) < 144)) continue;
    const dir = Math.random() < 0.5 ? 1 : -1, pts = dir > 0 ? P : P.slice().reverse(), ii = dir > 0 ? i : P.length - 1 - i, q = pts[(ii + 1) % pts.length];
    const v = new Vehicle(pick(TRAFFIC_TYPES), p.x, p.z, Math.atan2(q.x - p.x, q.z - p.z)); v.pos.y = groundAt(p.x, p.z);
    v.driver = 'ai'; v.ai = { mode: 'scripted', island: true, path: pts, i: ii, loop: true, lane: 2.7, cruise: rand(16, 22), drive: pathFollow };
    ML.cars.push(v); return;
  }
}
function updateMainland(dt) {
  if (!ML.built) return;
  const t = game.elapsed;
  for (const T of ML.turbines) { T.rot.rotation.z = t * T.sp; T.red.visible = Math.floor(t * 0.8) % 2 === 0; }
  ML.t = (ML.t || 0) - dt; if (ML.t > 0) return; ML.t = 0.6;
  ML.cars = ML.cars.filter(v => vehicles.includes(v));
  const f = focusPos(), d = sqd(f.x, f.z);
  if (game.state !== 'menu' && d > 300 && d < 720 && ML.cars.length < 6 && Math.random() < 0.6) spawnHighwayCar();
  for (const v of ML.cars) if (dist2(v.pos.x, v.pos.z, f.x, f.z) > 236 * 236 && v !== player.car) v.dispose();
}
// keep everyone on land: mountains at the edge, the bay to the east
function collideMainland(p, r, y = 0) {
  let hit = hooks.collideAirport(p, r, y); const d = sqd(p.x, p.z);
  if (d > ML.edge - r && p.x < coastX(p.z) - 2) { const k = (ML.edge - r) / d; p.x *= k; p.z *= k; hit = _hit; _hit.nx = -Math.sign(p.x); _hit.nz = -Math.sign(p.z); _hit.depth = 0.5; }
  if (hooks.WATER_OK) { hooks.clampSea(p); return hit; }
  const cx = coastX(p.z) - 2 - r;
  if (p.x > cx) { p.x = cx; hit = _hit; _hit.nx = -1; _hit.nz = 0; _hit.depth = 0.4; }
  return hit;
}
function buildMainland() { buildMainlandRoads(); buildMainlandGrid(); buildMainlandTerrain(); buildMainlandNature(); ML.built = true; }

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get collideMainland() { return collideMainland; }, get drawMainlandOnMap() { return drawMainlandOnMap; }, get inCity() { return inCity; }, get mainlandH() { return mainlandH; }, get onMainland() { return onMainland; } });

export { ML, buildMainland, coastX, inCity, mainlandRoadW, sqd, updateMainland };

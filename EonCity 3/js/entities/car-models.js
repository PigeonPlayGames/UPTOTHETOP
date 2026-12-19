// entities/car-models.js — procedural car bodies and wheels
// Code moved verbatim from the single-file EonCity.html (former section 15_cars)
import * as THREE from 'three';
import { hooks, defineHooks } from '../core/hooks.js';
import { clamp } from '../core/utils.js';
import { HQ } from '../core/renderer.js';
import { mergeGeos } from '../world/batches.js';
import { colBox } from '../world/city.js';
import { CAR_TYPES } from '../data/vehicles.js';
import { barGeo, barOff, headMat, tailMat } from './vehicle.js';

// ---------------------------------------------------------------- materials
const carGlassMat = new THREE.MeshStandardMaterial({ color: 0x101820, roughness: 0.06, metalness: 0.85 });
const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd8dde2, roughness: 0.22, metalness: 1.0 });
const trimStdMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.1 });
const tireMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9, side: THREE.DoubleSide });
const rimMat = new THREE.MeshStandardMaterial({ color: 0xb8bec6, roughness: 0.3, metalness: 0.95 });
const paintMat2Cache = new Map();
const paintMat2 = c => { let m = paintMat2Cache.get(c); if (!m) { m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.28, metalness: 0.45 }); paintMat2Cache.set(c, m); } return m; };
// ---------------------------------------------------------------- body profiles
// side silhouettes, z = along the car (+ front), y = up. Cabin: [rearBase, roofRear, roofFront, frontBase]
const PROFILES = {
  sedan: { c: 0.27, deck: 0.93, hood: 0.88, belt: 0.97, roof: 1.43, cab: [-1.2, -0.62, 0.42, 0.98], r: 0.34, wz: 1.36, nose: 0.12 },
  taxi: { c: 0.27, deck: 0.93, hood: 0.88, belt: 0.97, roof: 1.43, cab: [-1.2, -0.62, 0.42, 0.98], r: 0.34, wz: 1.4, nose: 0.12 },
  police: { c: 0.27, deck: 0.95, hood: 0.9, belt: 0.99, roof: 1.44, cab: [-1.22, -0.64, 0.42, 0.98], r: 0.35, wz: 1.42, nose: 0.12 },
  sports: { c: 0.2, deck: 0.8, hood: 0.7, belt: 0.82, roof: 1.17, cab: [-1.5, -0.4, 0.2, 0.98], r: 0.35, wz: 1.36, nose: 0.2 },
  muscle: { c: 0.28, deck: 0.96, hood: 0.98, belt: 1.0, roof: 1.38, cab: [-1.25, -0.62, 0.12, 0.58], r: 0.37, wz: 1.48, nose: 0.06 },
};
function profileShape(t, P) {
  const L = t.L, h = L / 2, c = P.c, r = P.r, ra = r + 0.07, s = new THREE.Shape();
  // start bottom-rear, go up the back, over the top to the nose, then back along the bottom (with arches)
  s.moveTo(-h + 0.12, c);
  s.lineTo(-h + 0.02, c + 0.1); s.lineTo(-h, P.deck - 0.18); s.quadraticCurveTo(-h, P.deck, -h + 0.18, P.deck + 0.01);
  s.lineTo(P.cab[0], P.belt); s.lineTo(P.cab[3], P.belt);
  s.lineTo(h - 0.55, P.hood); s.quadraticCurveTo(h - P.nose, P.hood - 0.01, h, P.hood - 0.2);
  s.lineTo(h + 0.02, c + 0.16); s.lineTo(h - 0.1, c);
  // front arch then rear arch (semicircles above the sill line)
  for (const wz of [P.wz, -P.wz]) {
    const a0 = Math.asin(clamp((c - r) / ra, -1, 1));
    s.lineTo(wz + ra * Math.cos(a0), c);
    for (let k = 0; k <= 12; k++) { const a = a0 + (Math.PI - 2 * a0) * k / 12; s.lineTo(wz + ra * Math.cos(a), r + ra * Math.sin(a)); }
  }
  s.lineTo(-h + 0.12, c);
  return s;
}
function extrudeX(shape, width, bevel) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 10 });
  g.rotateY(-Math.PI / 2); g.translate(width / 2, 0, 0); g.deleteAttribute('uv'); g.computeVertexNormals();
  return g;
}
const carGeoCache2 = {};
function carGeos2(type) {
  if (carGeoCache2[type]) return carGeoCache2[type];
  const t = CAR_TYPES[type], P = PROFILES[type]; if (!P) return null;
  const L = t.L, W = t.W, h = L / 2, bw = W - 0.14;
  const paint = [], trim = [], chrome = [], glass = [], head = [], tail = [];
  // body
  paint.push(extrudeX(profileShape(t, P), bw - 0.12, 0.06));
  // greenhouse (glass) and roof
  const [cr, rr, rf, cf] = P.cab, gs = new THREE.Shape();
  gs.moveTo(cr, P.belt - 0.02); gs.lineTo(rr, P.roof - 0.04); gs.lineTo(rf, P.roof - 0.04); gs.lineTo(cf, P.belt - 0.02); gs.lineTo(cr, P.belt - 0.02);
  glass.push(extrudeX(gs, bw * 0.84 - 0.08, 0.04));
  const rs = new THREE.Shape(), k1 = (rr - cr) * 0.12, k2 = (cf - rf) * 0.12;
  rs.moveTo(rr - k1, P.roof - 0.09); rs.lineTo(rr + 0.02, P.roof + 0.005); rs.lineTo(rf - 0.02, P.roof + 0.005); rs.lineTo(rf + k2, P.roof - 0.09); rs.lineTo(rr - k1, P.roof - 0.09);
  paint.push(extrudeX(rs, bw * 0.84 - 0.04, 0.04));
  // pillars: B pillar + slim A/C edges in body colour
  const midZ = (rr + rf) / 2 - 0.05, gw = bw * 0.84 / 2 + 0.03;
  for (const sx of [-1, 1]) {
    paint.push(colBox(0.03, P.roof - P.belt, 0.12, sx * gw, (P.roof + P.belt) / 2, midZ, 0xffffff));
    // window rubber line along the beltline
    trim.push(colBox(0.03, 0.03, cf - cr - 0.1, sx * (gw + 0.005), P.belt + 0.01, (cf + cr) / 2, 0x0c0c0c));
    // door seams + handles + skirts
    const dz = [P.cab[3] - 0.15, midZ, P.cab[0] + 0.25], sideX = sx * (bw / 2 + 0.005);
    for (const z of dz) trim.push(colBox(0.012, P.belt - P.c - 0.12, 0.012, sideX, (P.belt + P.c) / 2 + 0.02, z, 0x141414));
    chrome.push(colBox(0.03, 0.03, 0.14, sx * (bw / 2 + 0.02), P.belt - 0.12, midZ + 0.4)); chrome.push(colBox(0.03, 0.03, 0.14, sx * (bw / 2 + 0.02), P.belt - 0.12, midZ - 0.42));
    trim.push(colBox(0.05, 0.08, 2 * P.wz - 2 * (P.r + 0.12), sx * (bw / 2 - 0.0), P.c + 0.05, 0, 0x151515));
    // mirrors
    paint.push(colBox(0.16, 0.1, 0.16, sx * (bw / 2 + 0.1), P.belt + 0.08, P.cab[3] - 0.2, 0xffffff));
    trim.push(colBox(0.12, 0.03, 0.03, sx * (bw / 2 + 0.03), P.belt + 0.06, P.cab[3] - 0.18, 0x111111));
  }
  // front: grille, intake, plate, bumper strip; headlights + DRLs
  const fy = P.c + 0.2, gy = (P.hood + P.c) / 2 + 0.02;
  trim.push(colBox(W * 0.42, Math.max(0.1, P.hood - P.c - 0.42), 0.05, 0, gy, h + 0.015, 0x0d0d0f));
  chrome.push(colBox(W * 0.44, 0.025, 0.06, 0, gy + Math.max(0.05, (P.hood - P.c - 0.42) / 2), h + 0.012));
  trim.push(colBox(W * 0.6, 0.09, 0.05, 0, fy - 0.04, h + 0.03, 0x111111));
  trim.push(colBox(0.48, 0.11, 0.02, 0, fy + 0.05, h + 0.05, 0xf2f2ee));
  const hy = P.hood - 0.13;
  for (const sx of [-1, 1]) {
    head.push(colBox(0.42, 0.1, 0.08, sx * (W / 2 - 0.3), hy, h - 0.02, 0xffffff));
    trim.push(colBox(0.46, 0.13, 0.06, sx * (W / 2 - 0.3), hy, h - 0.035, 0x1a1a1a));
    head.push(colBox(0.3, 0.02, 0.06, sx * (W / 2 - 0.32), hy - 0.085, h - 0.0, 0xffffff));
  }
  // rear: tail lights, plate, bumper, exhausts
  const ty = P.deck - 0.13;
  for (const sx of [-1, 1]) { tail.push(colBox(0.4, 0.1, 0.06, sx * (W / 2 - 0.3), ty, -h + 0.0, 0xffffff)); chrome.push(colBox(0.08, 0.08, 0.16, sx * 0.48, P.c + 0.05, -h - 0.01)); }
  if (type === 'sports' || type === 'muscle') tail.push(colBox(W * 0.5, 0.03, 0.05, 0, ty, -h + 0.0, 0xffffff));
  trim.push(colBox(0.48, 0.11, 0.02, 0, P.c + 0.3, -h - 0.025, 0xf2f2ee));
  trim.push(colBox(W * 0.86, 0.1, 0.05, 0, P.c + 0.14, -h - 0.01, 0x111111));
  // type extras
  if (type === 'sports') {
    paint.push(colBox(W * 0.86, 0.05, 0.36, 0, P.deck + 0.27, -h + 0.28, 0xffffff));
    for (const sx of [-0.55, 0.55]) trim.push(colBox(0.06, 0.25, 0.1, sx, P.deck + 0.13, -h + 0.3, 0x121212));
    trim.push(colBox(0.06, 0.1, 0.7, -(bw / 2 + 0.005), P.c + 0.32, -0.95, 0x0c0c0c), colBox(0.06, 0.1, 0.7, (bw / 2 + 0.005), P.c + 0.32, -0.95, 0x0c0c0c)); // side intakes
  }
  if (type === 'muscle') {
    paint.push(colBox(0.6, 0.09, 0.85, 0, P.hood + 0.04, h - 1.05, 0xffffff)); trim.push(colBox(0.5, 0.05, 0.04, 0, P.hood + 0.05, h - 0.62, 0x0a0a0a)); // scoop
    for (const sx of [-0.18, 0.18]) trim.push(colBox(0.12, 0.012, L * 0.92, sx, P.hood + 0.005, 0.05, 0xf2f2f2), colBox(0.12, 0.012, rf - rr + 0.1, sx, P.roof + 0.012, (rr + rf) / 2, 0xf2f2f2));
  }
  if (type === 'taxi') { trim.push(colBox(0.72, 0.22, 0.3, 0, P.roof + 0.12, (rr + rf) / 2, 0xfff4b0)); for (const sx of [-1, 1]) trim.push(colBox(0.012, 0.11, 2.4, sx * (bw / 2 + 0.008), P.c + 0.45, -0.1, 0x111111)); }
  if (type === 'police') {
    for (const sx of [-1, 1]) trim.push(colBox(0.014, P.belt - P.c - 0.2, 2.0, sx * (bw / 2 + 0.007), (P.belt + P.c) / 2 + 0.05, -0.05, 0xf2f2f2));
    trim.push(colBox(W * 0.7, 0.36, 0.08, 0, P.c + 0.28, h + 0.12, 0x101010), colBox(0.08, 0.3, 0.22, -0.4, P.c + 0.3, h + 0.04, 0x101010), colBox(0.08, 0.3, 0.22, 0.4, P.c + 0.3, h + 0.04, 0x101010)); // push bar
  }
  const out = { paint: mergeGeos(paint.map(g => g.index ? g.toNonIndexed() : g).map(g => { if (!g.attributes.color) { const n = g.attributes.position.count, a = new Float32Array(n * 3).fill(1); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); } return g; })),
    trim: mergeGeos(trim), chrome: mergeGeos(chrome.map(g => g)), glass: mergeGeos(glass), head: mergeGeos(head), tail: mergeGeos(tail),
    roofY: P.roof, roofZ: (rr + rf) / 2, r: P.r, wz: P.wz };
  carGeoCache2[type] = out; return out;
}
// wheels: rounded tyre + 5-spoke alloy
const wheelGeoCache = {};
function wheelGeos(r) {
  const k = r.toFixed(2); if (wheelGeoCache[k]) return wheelGeoCache[k];
  const w = 0.26, pts = [];
  for (let a = 0; a <= 12; a++) { const t = a / 12 * Math.PI; pts.push(new THREE.Vector2(r - 0.06 + Math.sin(t) * 0.06, -w / 2 + (1 - Math.cos(t)) / 2 * w)); }
  pts.unshift(new THREE.Vector2(r * 0.62, -w / 2 + 0.01)); pts.push(new THREE.Vector2(r * 0.62, w / 2 - 0.01));
  const tire = new THREE.LatheGeometry(pts, 22).rotateZ(Math.PI / 2);
  const parts = [new THREE.CylinderGeometry(r * 0.63, r * 0.63, 0.04, 20).rotateZ(Math.PI / 2).translate(0.1, 0, 0), new THREE.CylinderGeometry(r * 0.16, r * 0.16, 0.08, 12).rotateZ(Math.PI / 2).translate(0.13, 0, 0)];
  for (let s = 0; s < 5; s++) { const b = new THREE.BoxGeometry(0.035, r * 0.5, 0.07).translate(0, r * 0.32, 0).rotateX(s / 5 * Math.PI * 2).translate(0.125, 0, 0); parts.push(b); }
  const rimOut = mergeGeos(parts.map(g => { g.deleteAttribute('uv'); return g; }));
  const rimIn = rimOut.clone(); rimIn.rotateY(Math.PI);
  return (wheelGeoCache[k] = { tire, rimOut, rimIn });
}
// build the procedural body for a Vehicle (returns false for types that keep the boxy builder)
function buildCarBody(v, type, body, root) {
  const g = carGeos2(type); if (!g) return false;
  const t = v.t;
  v.paint = new THREE.Mesh(g.paint, paintMat2(v.color)); v.paint.castShadow = HQ(); v.paint.receiveShadow = HQ();
  const trim = new THREE.Mesh(g.trim, trimStdMat), chrome = new THREE.Mesh(g.chrome, chromeMat);
  v.glassM = new THREE.Mesh(g.glass, carGlassMat);
  v.headM = new THREE.Mesh(g.head, headMat); v.tailM = new THREE.Mesh(g.tail, tailMat);
  body.add(v.paint, trim, chrome, v.glassM, v.headM, v.tailM);
  if (t.police) {
    v.barA = new THREE.Mesh(barGeo, barOff); v.barB = new THREE.Mesh(barGeo, barOff);
    v.barA.position.set(-0.3, g.roofY + 0.07, g.roofZ); v.barB.position.set(0.3, g.roofY + 0.07, g.roofZ);
    body.add(v.barA, v.barB);
  }
  v.wheelR = g.r; v.wheels = [];
  const W = wheelGeos(g.r), wx = t.W / 2 - 0.17;
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const piv = new THREE.Group(); piv.position.set(sx * wx, g.r, sz * g.wz);
    const w = new THREE.Mesh(W.tire, tireMat); w.castShadow = HQ();
    w.add(new THREE.Mesh(sx > 0 ? W.rimOut : W.rimIn, rimMat));
    piv.add(w); root.add(piv); v.wheels.push({ piv, w, front: sz > 0 });
  }
  return true;
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get buildCarBody() { return buildCarBody; } });

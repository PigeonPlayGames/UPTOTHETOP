// world/airport.js — Eon City International airport
// Code moved verbatim from the single-file EonCity.html (former section 20_airport)
import * as THREE from 'three';
import { hooks, defineHooks } from '../core/hooks.js';
import { V3, clamp, dist2, lerp, rand } from '../core/utils.js';
import { game } from '../core/state.js';
import { allBoxes, worldGroup } from './grid.js';
import { asphaltTex, canvasTex, signTex, softTex } from './textures.js';
import { mergeGeos, signMats } from './batches.js';
import { _hit } from './city.js';
import { NIGHT } from './sky.js';
import { glow, smoke } from '../core/particles.js';
import { focusPos, player } from '../gameplay/player.js';
import { wanted } from '../gameplay/police.js';
import { MS } from '../ui/map.js';
import { addCustomPOI } from '../gameplay/business.js';
import { ISL } from './island.js';
import { ML } from './mainland.js';
// =====================================================================
//  EON CITY INTERNATIONAL — an airport on the mainland north of the
//  city (runway 09/27, taxiway, apron, terminal, control tower, hangars)
//  with planes you can steal and fly: Eon Skipper (prop), Eon Jetstar
//  (private jet) and an Eon Air airliner. Arcade flight model, bail out
//  with a parachute, crash and burn, ditch in the bay.
// =====================================================================
const AP = { x0: -460, x1: 340, z0: -655, z1: -488, rwZ: -620, rwX0: -420, rwX1: 300, rwW: 30, twZ: -582, twW: 14,
  apron: { x0: -200, x1: 130, z0: -575, z1: -515 }, term: { x0: -175, x1: -35, z0: -512, z1: -494 }, park: { x0: -20, x1: 100, z0: -512, z1: -489 },
  boxes: [], planes: [], obst: [], lights: [], built: false };
const apDist = (x, z) => Math.hypot(Math.max(AP.x0 - x, 0, x - AP.x1), Math.max(AP.z0 - z, 0, z - AP.z1));
const onPavement = (x, z) => (Math.abs(z - AP.rwZ) < AP.rwW / 2 && x > AP.rwX0 - 4 && x < AP.rwX1 + 4) || (Math.abs(z - AP.twZ) < AP.twW / 2 + 1 && x > -410 && x < 290)
  || (x > AP.apron.x0 && x < AP.apron.x1 + 170 && z > AP.apron.z0 && z < AP.apron.z1);
// ---------------------------------------------------------------- airport visuals
function apTex(w, h, fn, rep) { const t = canvasTex(w, h, fn); if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); } t.anisotropy = 8; return t; }
function apPlane(w, d, x, z, y, mat) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), mat); m.position.set(x, y, z); m.receiveShadow = true; worldGroup.add(m); return m; }
function apSolid(x0, x1, z0, z1, top, bottom) { const b = { minX: x0, maxX: x1, minZ: z0, maxZ: z1, top }; if (bottom !== undefined) b.bottom = bottom; AP.boxes.push(b); allBoxes.push(b); return b; }
function buildAirportGround() {
  const L = AP.rwX1 - AP.rwX0, W = AP.rwW;
  const rw = apTex(4096, 170, (g, w, h) => {
    g.fillStyle = '#34363b'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26000; i++) { const v = 40 + Math.random() * 26 | 0; g.fillStyle = `rgb(${v},${v},${v + 3})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 1.5); }
    g.fillStyle = 'rgba(20,20,22,.5)'; for (let x = 60; x < w - 60; x += 3) if (Math.random() < 0.3) g.fillRect(x, h * 0.42 + Math.random() * h * 0.16, 3, 2);   // tyre marks
    const px = w / L; g.fillStyle = '#eceae2';
    g.fillRect(0, 6, w, 4); g.fillRect(0, h - 10, w, 4);
    for (let x = 60 * px; x < w - 60 * px; x += 50 * px) g.fillRect(x, h / 2 - 2, 30 * px, 4);
    for (const end of [0, 1]) {
      const x0 = end ? w - 12 * px : 4 * px;
      for (let k = 0; k < 8; k++) { const y = 18 + k * ((h - 36) / 8) + (k >= 4 ? 8 : 0); g.fillRect(x0, y, 8 * px, (h - 50) / 10); }
      g.save(); g.translate(end ? w - 32 * px : 32 * px, h / 2); g.rotate(end ? -Math.PI / 2 : Math.PI / 2); g.font = `bold ${Math.round(h * 0.5)}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(end ? '27' : '09', 0, 0); g.restore();
      for (const s of [-1, 1]) g.fillRect(end ? w - 140 * px : 110 * px, h / 2 + s * h * 0.22 - 5, 30 * px, 10);
    }
  });
  const rwM = new THREE.MeshStandardMaterial({ map: rw, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  apPlane(L, W, (AP.rwX0 + AP.rwX1) / 2, AP.rwZ, 0.03, rwM);
  // shoulders / blast pads
  const pad = new THREE.MeshStandardMaterial({ color: 0x5b5d60, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  apPlane(L + 50, W + 10, (AP.rwX0 + AP.rwX1) / 2, AP.rwZ, 0.02, pad);
  // concrete: taxiway, links, apron, hangar apron
  const conc = apTex(256, 256, (g, w, h) => { g.fillStyle = '#9fa1a3'; g.fillRect(0, 0, w, h); for (let i = 0; i < 3000; i++) { const v = 140 + Math.random() * 40 | 0; g.fillStyle = `rgba(${v},${v},${v},.5)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); } g.strokeStyle = 'rgba(60,60,62,.55)'; g.lineWidth = 2; g.strokeRect(0, 0, w, h); g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke(); });
  const cm = (w, d) => { const t = conc.clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(w / 10, d / 10); return new THREE.MeshStandardMaterial({ map: t, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); };
  const slab = (x0, x1, z0, z1) => apPlane(x1 - x0, z1 - z0, (x0 + x1) / 2, (z0 + z1) / 2, 0.035, cm(x1 - x0, z1 - z0));
  slab(-410, 290, AP.twZ - AP.twW / 2, AP.twZ + AP.twW / 2);
  for (const x of [-400, -60, 280]) slab(x - 9, x + 9, AP.rwZ + AP.rwW / 2, AP.twZ - AP.twW / 2);
  slab(AP.apron.x0, AP.apron.x1, AP.apron.z0, AP.apron.z1);
  slab(140, 300, AP.twZ + AP.twW / 2, -532);
  // yellow taxi lines
  const yel = new THREE.MeshBasicMaterial({ color: 0xe8b923, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const line = (x0, z0, x1, z1, w = 0.45) => { const L2 = Math.hypot(x1 - x0, z1 - z0), m = apPlane(L2, w, (x0 + x1) / 2, (z0 + z1) / 2, 0.05, yel); m.rotation.y = -Math.atan2(z1 - z0, x1 - x0); };
  line(-400, AP.twZ, 280, AP.twZ);
  for (const x of [-400, -60, 280]) line(x, AP.twZ, x, AP.rwZ + AP.rwW / 2 - 1);
  for (const s of AP.stands) line(s.x, AP.twZ, s.x, s.z + (s.yaw === 0 ? -hooks.PLANE_TYPES[s.kind].len / 2 : hooks.PLANE_TYPES[s.kind].len / 2) * 0, 0.35);
  // car park + access road surface
  const ap = new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  apPlane(AP.park.x1 - AP.park.x0, AP.park.z1 - AP.park.z0, (AP.park.x0 + AP.park.x1) / 2, (AP.park.z0 + AP.park.z1) / 2, 0.04, ap);
  apPlane(AP.term.x1 - AP.term.x0 + 30, 9, (AP.term.x0 + AP.term.x1) / 2 + 10, AP.term.z1 + 5, 0.04, ap);
  const wl = new THREE.MeshBasicMaterial({ color: 0xe8e8e0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  for (let x = AP.park.x0 + 3; x < AP.park.x1 - 2; x += 3) for (const z of [AP.park.z0 + 3, AP.park.z1 - 3]) apPlane(0.15, 5, x, z, 0.06, wl);
}
function buildAirportBuildings() {
  const T = AP.term, tw = T.x1 - T.x0, td = T.z1 - T.z0, H = 13;
  const glassTex = apTex(512, 128, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#5f86a8'); gr.addColorStop(0.5, '#3d6283'); gr.addColorStop(1, '#2c4660'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,.16)'; for (let k = 0; k < 8; k++) g.fillRect(k * 64 + 8, 0, 18, h);
    g.fillStyle = '#c9ced4'; for (let x = 0; x <= w; x += 32) g.fillRect(x, 0, 3, h); g.fillRect(0, h / 2 - 2, w, 4); g.fillRect(0, 0, w, 5); g.fillRect(0, h - 5, w, 5);
  });
  const gm = (rx) => { const t = glassTex.clone(); t.needsUpdate = true; t.wrapS = THREE.RepeatWrapping; t.repeat.set(rx, 1); return new THREE.MeshStandardMaterial({ map: t, roughness: 0.15, metalness: 0.5, emissive: 0xffd9a0, emissiveIntensity: 0 }); };
  const wallM = new THREE.MeshStandardMaterial({ color: 0xdfe2e6, roughness: 0.6 });
  const termMats = [gm(td / 12), gm(td / 12), wallM, wallM, gm(tw / 12), gm(tw / 12)];
  const term = new THREE.Mesh(new THREE.BoxGeometry(tw, H, td), termMats); term.position.set((T.x0 + T.x1) / 2, H / 2, (T.z0 + T.z1) / 2); term.castShadow = term.receiveShadow = true; worldGroup.add(term);
  AP.glassMats = termMats.filter(m => m !== wallM);
  // wavy roof canopy
  const roof = new THREE.PlaneGeometry(tw + 16, td + 14, 40, 1).rotateX(-Math.PI / 2), rp = roof.attributes.position;
  for (let k = 0; k < rp.count; k++) rp.setY(k, 1.2 * Math.sin(rp.getX(k) / (tw + 16) * Math.PI * 3));
  roof.computeVertexNormals();
  const rm = new THREE.Mesh(roof, new THREE.MeshStandardMaterial({ color: 0xf2f3f5, roughness: 0.4, metalness: 0.3, side: THREE.DoubleSide })); rm.position.set(term.position.x, H + 1.3, term.position.z); rm.castShadow = true; worldGroup.add(rm);
  for (const [x, z] of [[T.x0 - 5, T.z1 + 5], [T.x1 + 5, T.z1 + 5], [T.x0 - 5, T.z0 - 5], [T.x1 + 5, T.z0 - 5], [term.position.x, T.z1 + 6]]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, H + 1.5, 8), wallM); c.position.set(x, (H + 1.5) / 2, z); worldGroup.add(c); }
  apSolid(T.x0, T.x1, T.z0, T.z1, H);
  const sm = new THREE.MeshBasicMaterial({ map: signTex('EON CITY INTERNATIONAL', '#0d1a2a', '#9fd8ff', 1536, 160), toneMapped: false }); signMats.push(sm);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(56, 5.8), sm); sign.position.set(term.position.x, H + 5.2, T.z1 + 0.6); worldGroup.add(sign);
  const sb = sign.clone(); sb.rotation.y = Math.PI; sb.position.z = T.z0 - 0.6; worldGroup.add(sb);
  // jet bridge to the airliner gate
  const jb = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 12), wallM); jb.position.set(-96.8, 4.6, T.z0 - 6); jb.castShadow = true; worldGroup.add(jb);
  const jl = new THREE.Mesh(new THREE.BoxGeometry(0.5, 3.2, 0.5), hooks.PM.metal); jl.position.set(-96.8, 1.6, T.z0 - 10); worldGroup.add(jl);
  apSolid(-98.3, -95.3, T.z0 - 12, T.z0, 6.1, 3.1);
  // control tower
  const tx = 130, tz = -503, conc = new THREE.MeshStandardMaterial({ color: 0xcfd2d6, roughness: 0.7 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.0, 30, 16), conc); shaft.position.set(tx, 15, tz); shaft.castShadow = true; worldGroup.add(shaft);
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 4.2, 4.2, 10), new THREE.MeshStandardMaterial({ color: 0x1d3d52, roughness: 0.1, metalness: 0.7, emissive: 0x9fe0ff, emissiveIntensity: 0 })); cab.position.set(tx, 32.1, tz); worldGroup.add(cab); AP.cab = cab;
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.6, 0.8, 12), conc); deck.position.set(tx, 29.8, tz); worldGroup.add(deck);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 5.8, 1.2, 12), conc); top.position.set(tx, 34.8, tz); worldGroup.add(top);
  const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 7, 5), hooks.PM.metal); ant.position.set(tx, 38.9, tz); worldGroup.add(ant);
  AP.beacon = new THREE.Group(); AP.beacon.position.set(tx, 42.6, tz); worldGroup.add(AP.beacon);
  for (const [c, a] of [[0x3aff6a, 0], [0xffffff, Math.PI]]) { const b = new THREE.Mesh(new THREE.ConeGeometry(1.4, 26, 10, 1, true).translate(0, -13, 0).rotateZ(Math.PI / 2), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); b.rotation.y = a; AP.beacon.add(b); }
  AP.beacon.add(new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), hooks.PM.green));
  apSolid(tx - 3, tx + 3, tz - 3, tz + 3, 36);
  AP.obst.push({ minX: tx - 5.6, maxX: tx + 5.6, minZ: tz - 5.6, maxZ: tz + 5.6, top: 46 });
  // hangars (open to the taxiway)
  const metalTex = apTex(256, 64, (g, w, h) => { g.fillStyle = '#a9adb3'; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 8) { g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(x, 0, 3, h); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x + 4, 0, 2, h); } });
  for (const [hx, label] of [[178, 'EON AERO'], [256, 'HANGAR 2']]) {
    const R = 27, D = 40, z0 = -572, zc = z0 + D / 2;
    const tex = metalTex.clone(); tex.needsUpdate = true; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(10, 4);
    const arch = new THREE.Mesh(new THREE.CylinderGeometry(R, R, D, 24, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0.5, side: THREE.DoubleSide }));
    arch.scale.set(1, 0.5, 1); arch.position.set(hx, 0, zc); arch.castShadow = arch.receiveShadow = true; worldGroup.add(arch);
    const back = new THREE.Mesh(new THREE.CircleGeometry(R, 24, 0, Math.PI), new THREE.MeshStandardMaterial({ color: 0x8d9298, roughness: 0.7, side: THREE.DoubleSide })); back.scale.set(1, 0.5, 1); back.position.set(hx, 0, z0 + D); worldGroup.add(back);
    const s2 = new THREE.MeshBasicMaterial({ map: signTex(label, '#1d2430', '#ffcf6b', 768, 140), toneMapped: false }); signMats.push(s2);
    const lab = new THREE.Mesh(new THREE.PlaneGeometry(16, 3), s2); lab.position.set(hx, 10.4, z0 - 0.05); lab.rotation.y = Math.PI; worldGroup.add(lab);
    apSolid(hx - R, hx - R + 2.5, z0, z0 + D, 6); apSolid(hx + R - 2.5, hx + R, z0, z0 + D, 6); apSolid(hx - R, hx + R, z0 + D - 1, z0 + D + 0.5, 13);
    AP.obst.push({ minX: hx - R, maxX: hx + R, minZ: z0, maxZ: z0 + D, top: 13.5, roof: true });
  }
  // windsock
  const ws = new THREE.Group(); ws.position.set(-360, 0, AP.twZ + 22); worldGroup.add(ws);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 7, 6), hooks.PM.metal); pole.position.y = 3.5; ws.add(pole);
  const sockTex = apTex(64, 16, (g, w, h) => { for (let k = 0; k < 5; k++) { g.fillStyle = k % 2 ? '#ffffff' : '#ff5a1f'; g.fillRect(k * w / 5, 0, w / 5, h); } });
  const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.55, 3.4, 10, 1, true).rotateZ(Math.PI / 2).translate(-1.7, 0, 0), new THREE.MeshStandardMaterial({ map: sockTex, side: THREE.DoubleSide })); sock.position.y = 6.8; ws.add(sock); AP.sock = sock;
  // runway & taxiway edge lights
  const lights = [];
  for (let x = AP.rwX0; x <= AP.rwX1; x += 30) for (const s of [-1, 1]) lights.push([x, AP.rwZ + s * (AP.rwW / 2 + 1), 0]);
  for (const s of [-1, 1]) for (let k = -6; k <= 6; k++) { lights.push([s < 0 ? AP.rwX0 - 2 : AP.rwX1 + 2, AP.rwZ + k * 2.2, s < 0 ? 1 : 2]); }
  for (let x = -400; x <= 280; x += 24) for (const s of [-1, 1]) { if (s > 0 && x > AP.apron.x0 - 4 && x < 304) continue; lights.push([x, AP.twZ + s * (AP.twW / 2 + 0.8), 3]); }
  for (const s of [-1, 1]) for (let d = 20; d <= 120; d += 20) for (let k = -2; k <= 2; k++) lights.push([s < 0 ? AP.rwX0 - d : AP.rwX1 + d, AP.rwZ + k * 2.5, 4]);
  const cols = [0xfff6dc, 0x40ff70, 0xff3030, 0x4080ff, 0xffffff], lgeo = new THREE.BoxGeometry(0.4, 0.35, 0.4).translate(0, 0.18, 0);
  AP.lightMats = cols.map(c => new THREE.MeshBasicMaterial({ color: c, toneMapped: false }));
  cols.forEach((c, i) => { const L = lights.filter(l => l[2] === i); const m = new THREE.InstancedMesh(lgeo, AP.lightMats[i], L.length), o = new THREE.Object3D(); L.forEach(([x, z], k) => { o.position.set(x, 0, z); o.scale.setScalar(i === 4 ? 1.4 : 1); o.updateMatrix(); m.setMatrixAt(k, o.matrix); }); worldGroup.add(m); });
  // night glow halos
  AP.glows = cols.map((c, i) => { const L = lights.filter(l => l[2] === i), pos = new Float32Array(L.length * 3); L.forEach(([x, z], k) => pos.set([x, 0.35, z], k * 3));
    const m = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)), new THREE.PointsMaterial({ color: c, size: i === 4 ? 5 : 3.2, map: softTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    worldGroup.add(m); return m; });
  // approach light poles
  const poles = []; for (const s of [-1, 1]) for (let d = 20; d <= 120; d += 20) poles.push(new THREE.BoxGeometry(0.15, 0.2, 11).translate(s < 0 ? AP.rwX0 - d : AP.rwX1 + d, 0.1, AP.rwZ));
  worldGroup.add(new THREE.Mesh(mergeGeos(poles), hooks.PM.dark));
}
function drawAirportOnMap(g, w) {
  if (!AP.built) return;
  const R = (x0, z0, x1, z1, c) => { g.fillStyle = c; g.fillRect(w(x0), w(z0), (x1 - x0) * MS, (z1 - z0) * MS); };
  R(AP.rwX0 - 25, AP.rwZ - AP.rwW / 2 - 5, AP.rwX1 + 25, AP.rwZ + AP.rwW / 2 + 5, '#5b5d60');
  R(AP.rwX0, AP.rwZ - AP.rwW / 2, AP.rwX1, AP.rwZ + AP.rwW / 2, '#2e3035');
  g.fillStyle = '#e8e8e0'; for (let x = AP.rwX0 + 60; x < AP.rwX1 - 60; x += 50) g.fillRect(w(x), w(AP.rwZ) - 1, 30 * MS, 2);
  R(-410, AP.twZ - AP.twW / 2, 290, AP.twZ + AP.twW / 2, '#8a8c8f');
  for (const x of [-400, -60, 280]) R(x - 9, AP.rwZ + AP.rwW / 2, x + 9, AP.twZ - AP.twW / 2, '#8a8c8f');
  R(AP.apron.x0, AP.apron.z0, AP.apron.x1, AP.apron.z1, '#8a8c8f'); R(140, AP.twZ + AP.twW / 2, 300, -532, '#8a8c8f');
  R(AP.park.x0, AP.park.z0, AP.park.x1, AP.park.z1, '#55585f');
  R(AP.term.x0, AP.term.z0, AP.term.x1, AP.term.z1, '#2a2d34'); R(151, -572, 205, -532, '#2a2d34'); R(229, -572, 283, -532, '#2a2d34');
  g.fillStyle = '#2a2d34'; g.beginPath(); g.arc(w(130), w(-503), 4, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,.8)'; g.font = `bold ${Math.round(16 * MS * 2)}px Inter, sans-serif`; g.textAlign = 'center'; g.fillText('EON INTERNATIONAL', w(-60), w(AP.rwZ - 28));
}
// ---------------------------------------------------------------- planes: spawn / reset
AP.stands = [
  { kind: 'liner', x: -100, z: -545, yaw: 0, liv: 0 },
  { kind: 'jet', x: -20, z: -548, yaw: Math.PI, liv: 0 },
  { kind: 'skipper', x: 55, z: -552, yaw: Math.PI, liv: 0 },
  { kind: 'skipper', x: 178, z: -553, yaw: Math.PI, liv: 1 },
];
// ---------------------------------------------------------------- collision for people & cars around parked planes and airport buildings
function collideAirport(p, r, y) {
  if (!AP.built || p.z > -480 || p.z < -680) return null;
  let hit = null;
  for (const a of AP.boxes) {
    if (y > a.top || (a.bottom !== undefined && y + 1.9 < a.bottom) || p.x < a.minX - r || p.x > a.maxX + r || p.z < a.minZ - r || p.z > a.maxZ + r) continue;
    const cx = clamp(p.x, a.minX, a.maxX), cz = clamp(p.z, a.minZ, a.maxZ); let ex = p.x - cx, ez = p.z - cz; const d2 = ex * ex + ez * ez;
    if (d2 >= r * r) continue;
    if (d2 > 1e-8) { const dd = Math.sqrt(d2); ex /= dd; ez /= dd; p.x += ex * (r - dd); p.z += ez * (r - dd); _hit.nx = ex; _hit.nz = ez; _hit.depth = r - dd; }
    else { const ox = p.x - (a.minX + a.maxX) / 2, oz = p.z - (a.minZ + a.maxZ) / 2; if (Math.abs(ox) / (a.maxX - a.minX) > Math.abs(oz) / (a.maxZ - a.minZ)) { p.x = ox > 0 ? a.maxX + r : a.minX - r; _hit.nx = Math.sign(ox); _hit.nz = 0; } else { p.z = oz > 0 ? a.maxZ + r : a.minZ - r; _hit.nx = 0; _hit.nz = Math.sign(oz); } _hit.depth = r; }
    hit = _hit;
  }
  for (const pl of AP.planes) {
    if (pl === player.plane || !pl.onGround || !pl.g.visible) continue;
    const dx = p.x - pl.pos.x, dz = p.z - pl.pos.z, R = pl.T.len / 2 + r; if (dx * dx + dz * dz > R * R || y > pl.pos.y + pl.T.r) continue;
    const c = Math.cos(pl.yaw), s = Math.sin(pl.yaw); let lx = dx * c - dz * s, lz = dx * s + dz * c;
    const hx = pl.T.r + r, hz = pl.T.len / 2 + r; if (Math.abs(lx) >= hx || Math.abs(lz) >= hz) continue;
    if (hx - Math.abs(lx) < hz - Math.abs(lz)) lx = Math.sign(lx || 1) * hx; else lz = Math.sign(lz || 1) * hz;
    p.x = pl.pos.x + lx * c + lz * s; p.z = pl.pos.z - lx * s + lz * c; hit = _hit; _hit.nx = 0; _hit.nz = 0; _hit.depth = 0.3;
  }
  return hit;
}
// ---------------------------------------------------------------- build & update
function buildAirport() {
  buildAirportGround(); buildAirportBuildings();
  AP.planes = AP.stands.map(hooks.makePlane);
  // bridge towers are solid for planes
  if (ISL.xa) { const L = ISL.xb - ISL.xa; ISL.towers = []; for (const t of [0.22, 0.78]) { const x = ISL.xa + L * t; for (const s of [-1, 1]) ISL.towers.push({ minX: x - 1.6, maxX: x + 1.6, minZ: ISL.zb + s * 8.2 - 1.6, maxZ: ISL.zb + s * 8.2 + 1.6, top: 79 }); } }
  if (ML.turbines) for (const t of ML.turbines) { const g = t.rot.parent && t.rot.parent.parent; if (g) t.base = { x: g.position.x, z: g.position.z, y: g.position.y }; }
  hooks.buildAmbientPlane();
  const ap = addCustomPOI('airport', new V3((AP.term.x0 + AP.term.x1) / 2, 0, AP.term.z1 + 6), 4, 0x9fd8ff, '✈', () => ({ prompt: '<b>Eon City International</b> — planes are parked on the apron behind the terminal. Walk up to one to steal it.' }));
  ap.name = 'Airport';
  AP.built = true;
}
function updateAirport(dt) {
  if (!AP.built) return;
  const t = game.elapsed, N = NIGHT;
  AP.beacon.rotation.y = t * 1.6; AP.beacon.children.forEach(c => { if (c.material.blending === THREE.AdditiveBlending) c.material.opacity = 0.12 * N; });
  const lv = lerp(0.35, 1, N); AP.lightMats.forEach((m, i) => { m.color.setHex([0xfff6dc, 0x40ff70, 0xff3030, 0x4080ff, 0xffffff][i]).multiplyScalar(i === 4 ? lv * (Math.floor(t * 4) % 6 === 0 ? 1.6 : 0.55) : lv); });
  AP.glows.forEach((m, i) => m.material.opacity = N * (i === 4 ? (Math.floor(t * 4) % 6 === 0 ? 1 : 0.35) : 0.85));
  if (AP.glassMats) AP.glassMats.forEach(m => m.emissiveIntensity = N * 0.55);
  AP.cab.material.emissiveIntensity = N * 0.6;
  AP.sock.rotation.y = 0.6 + Math.sin(t * 0.21) * 0.35; AP.sock.rotation.z = Math.sin(t * 2.3) * 0.05 - 0.08;
  for (const pl of AP.planes) {
    if (pl === player.plane || pl.pilotless || (!pl.onGround && !pl.dead)) hooks.stepPlane(pl, dt);
    else if (pl.dead) { hooks.stepPlane(pl, dt); if (pl.fireT > 0) { pl.fireT -= dt; if (Math.random() < dt * 14) smoke.emit(pl.pos.x + rand(-2, 2), pl.pos.y + 1, pl.pos.z + rand(-2, 2), { vx: rand(-1, 1), vy: rand(3, 6), vz: rand(-1, 1), life: rand(2, 3.5), size: rand(2, 3), end: rand(6, 9), drag: 0.6, color: 0x2a2a2a }); if (Math.random() < dt * 10) glow.emit(pl.pos.x + rand(-2, 2), pl.pos.y + 0.5, pl.pos.z + rand(-2, 2), { vx: 0, vy: rand(2, 4), vz: 0, life: 0.5, size: 2, end: 0.5, drag: 1, color: 0xff7a20 }); } }
    else if (pl.speed > 0 || pl.throttle > 0) { pl.throttle = 0; hooks.stepPlane(pl, dt); }
    else hooks.syncPlane(pl, dt);
    // planes left lying around go back to their stands once nobody is looking
    const f = focusPos(), away = dist2(f.x, f.z, pl.home.x, pl.home.z) > 380 * 380 && dist2(f.x, f.z, pl.pos.x, pl.pos.z) > 380 * 380;
    if (pl !== player.plane && !pl.pilotless && (pl.dead || pl.stolen) && away) { pl.wreckT += dt; if (pl.wreckT > 20) hooks.resetPlane(pl); } else pl.wreckT = 0;
  }
  if (AP.heatT > 0) { AP.heatT -= dt; if (wanted.stars > 0) { wanted.seen = true; wanted.escapeT = 0; } }
  if (player.plane) { AP.flyT = (AP.flyT || 0) + dt; hooks.planeSound(player.plane); } else if (hooks.PSND.g && !hooks.PSND.off) hooks.planeSound(null);
  hooks.updateAmbientPlane(dt);
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get AP() { return AP; }, get apDist() { return apDist; }, get collideAirport() { return collideAirport; }, get drawAirportOnMap() { return drawAirportOnMap; } });

export { AP, apDist, apTex, buildAirport, onPavement, updateAirport };

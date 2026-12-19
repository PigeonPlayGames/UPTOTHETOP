// world/interiors.js — Eon Tower lobby, lift, roof telescopes and the 24/7 store
// Code moved verbatim from the single-file EonCity.html (former section 13_interiors)
import * as THREE from 'three';
import { hooks, defineHooks } from '../core/hooks.js';
import { $, V3, angDiff, clamp, dist2, fmtMoney, lerp, pick, rand, smooth } from '../core/utils.js';
import { game } from '../core/state.js';
import { HQ, camera, scene } from '../core/renderer.js';
import { I, gamepadActive, readInput, touchMode } from '../core/input.js';
import { AC, noiseBuf, sfxBus, tone } from '../audio/audio-core.js';
import { SFX } from '../audio/sfx.js';
import { setEngine } from '../audio/engine.js';
import { BLOCK, CURB, SIDEW, allBoxes, blocks, worldGroup } from './grid.js';
import { canvasTex, signTex } from './textures.js';
import { lambert, signMats } from './batches.js';
import { groundAt } from './city.js';
import { Human } from '../entities/human.js';
import { addMoney, cam, keyName, player } from '../gameplay/player.js';
import { crime, setStars, wanted } from '../gameplay/police.js';
import { bigText, setPrompt, toast, updateHUD } from '../ui/hud.js';
import { POI } from '../gameplay/interactions.js';
import { updateCamera } from '../gameplay/camera.js';
import { chips } from '../gameplay/chips.js';
import { rampHeight } from './roadworks.js';
import { addCustomPOI } from '../gameplay/business.js';
// =====================================================================
//  WALK-IN BUILDINGS — Eon Tower lobby + lift + rooftop observation
//  deck with telescopes, and an Eon 24/7 store you can shop in (or rob)
// =====================================================================
const INDOORS = [];   // rooms with a ceiling: { minX, maxX, minZ, maxZ, ceil }
const WALKS = [];     // raised floors you can stand on: { minX, maxX, minZ, maxZ, y }
function surfaceAt(x, z, y = 0) {
  let g = Math.max(groundAt(x, z), rampHeight(x, z));
  for (const w of WALKS) if (x > w.minX && x < w.maxX && z > w.minZ && z < w.maxZ && y > w.y - 0.8) g = Math.max(g, w.y);
  return g;
}
function indoorAt(x, z, y) { for (const r of INDOORS) if (x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ && y < r.ceil) return r; return null; }
// solid box helper (world space). bottom lets things sit high up without blocking the street below
function solid(b, minX, maxX, minZ, maxZ, top, bottom) {
  const box = { minX, maxX, minZ, maxZ, top }; if (bottom !== undefined) box.bottom = bottom;
  b.boxes.push(box); allBoxes.push(box); return box;
}
const tileTex = (a, b2, n = 8) => canvasTex(256, 256, (g, w, h) => {
  const s = w / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { g.fillStyle = (i + j) % 2 ? a : b2; g.fillRect(i * s, j * s, s, s); }
  g.strokeStyle = 'rgba(0,0,0,.12)'; g.lineWidth = 2; for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s, h); g.moveTo(0, i * s); g.lineTo(w, i * s); g.stroke(); }
  for (let k = 0; k < 140; k++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.08})`; g.fillRect(Math.random() * w, Math.random() * h, 30 * Math.random(), 2); }
});
const glassMat = new THREE.MeshLambertMaterial({ color: 0x9fd2ff, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
// ---------------------------------------------------------------- Eon Tower
const TOWER = { roofY: CURB + 155, scopes: [], glass: [] };
function buildTower() {
  const b = blocks.flat().find(q => q.special === 'tower'); if (!b) return;
  const { cx, cz } = b, y0 = CURB, H = 6.9; TOWER.b = b; TOWER.cx = cx; TOWER.cz = cz;
  const box = (w, h, d, m, x, y, z, shadow = false) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = shadow && HQ(); worldGroup.add(o); return o; };
  // floor & ceiling
  const fm = new THREE.MeshLambertMaterial({ map: tileTex('#e9e4da', '#d9d2c4', 6) }); fm.map.wrapS = fm.map.wrapT = THREE.RepeatWrapping; fm.map.repeat.set(4, 4);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(35.6, 35.6).rotateX(-Math.PI / 2), fm); floor.position.set(cx, y0 + 0.06, cz); worldGroup.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(35.8, 35.8).rotateX(Math.PI / 2), lambert(0xdfe3e8)); ceil.position.set(cx, y0 + H - 0.12, cz); worldGroup.add(ceil);
  const lightM = new THREE.MeshBasicMaterial({ color: 0xfff4dc, toneMapped: false });
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 1; j++) box(3.2, 0.05, 1, lightM, cx + i * 6.5, y0 + H - 0.16, cz + j * 6.5);
  // glass curtain walls with doorways south / east / west, solid behind
  const dark = lambert(0x1b2633), gap = 3;
  const wallSeg = (x0, z0, x1, z1) => {
    const w = Math.abs(x1 - x0) || 0.12, d = Math.abs(z1 - z0) || 0.12;
    const g = new THREE.Mesh(new THREE.BoxGeometry(w, H, d), glassMat); g.position.set((x0 + x1) / 2, y0 + H / 2, (z0 + z1) / 2); worldGroup.add(g);
    solid(b, Math.min(x0, x1) - 0.2, Math.max(x0, x1) + 0.2, Math.min(z0, z1) - 0.2, Math.max(z0, z1) + 0.2, y0 + H);
    const L = Math.max(w, d), n = Math.max(1, Math.round(L / 4.4));
    for (let k = 0; k <= n; k++) { const t = k / n; box(0.22, H, 0.22, dark, x0 + (x1 - x0) * t, y0 + H / 2, z0 + (z1 - z0) * t); }
  };
  const e = 18;
  wallSeg(cx - e, cz - e, cx - gap, cz - e); wallSeg(cx + gap, cz - e, cx + e, cz - e);          // south
  wallSeg(cx + e, cz - e, cx + e, cz - gap); wallSeg(cx + e, cz + gap, cx + e, cz + e);          // east
  wallSeg(cx - e, cz - e, cx - e, cz - gap); wallSeg(cx - e, cz + gap, cx - e, cz + e);          // west
  wallSeg(cx - e, cz + e, cx + e, cz + e);                                                       // north
  for (const [x, z, w, d] of [[cx, cz - e, 2 * gap, 0.12], [cx + e, cz, 0.12, 2 * gap], [cx - e, cz, 0.12, 2 * gap]]) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(w, H - 3.4, d), glassMat); t.position.set(x, y0 + 3.4 + (H - 3.4) / 2, z); worldGroup.add(t);
    box(w + 0.1, 0.25, d + 0.1, dark, x, y0 + 3.35, z);
  }
  // entrance canopy + name
  box(11, 0.3, 4.5, lambert(0x23303f), cx, y0 + 4.4, cz - e - 2.2, true);
  const nm = new THREE.MeshBasicMaterial({ map: signTex('EON TOWER', '#0c1220', '#22e4ff', 512, 96), toneMapped: false }); signMats.push(nm);
  const np = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.3), nm); np.position.set(cx, y0 + 5.25, cz - e - 0.3); np.rotation.y = Math.PI; worldGroup.add(np);
  // columns, reception desk + receptionist, plants, benches
  for (const [x, z] of [[-10, -8], [10, -8], [-10, 5], [10, 5]]) { box(1.1, H, 1.1, lambert(0xcfc8ba), cx + x, y0 + H / 2, cz + z); solid(b, cx + x - 0.6, cx + x + 0.6, cz + z - 0.6, cz + z + 0.6, y0 + H); }
  box(8, 1.1, 1.4, lambert(0xf2efe8), cx, y0 + 0.55, cz - 1, true); box(8.2, 0.08, 1.6, lambert(0x2a2e35), cx, y0 + 1.12, cz - 1);
  solid(b, cx - 4.1, cx + 4.1, cz - 1.8, cz - 0.2, y0 + 1.2);
  TOWER.recep = new Human({ shirt: 0x1d2a44, sleeves: 0x1d2a44, pants: 0x1a1a1a, skin: 0xd9a27a, hair: 0x3b2314 }); TOWER.recep.gun.visible = false;
  TOWER.recep.g.position.set(cx, y0, cz + 0.4); TOWER.recep.g.rotation.y = Math.PI; scene.add(TOWER.recep.g);
  for (const [x, z] of [[-6, -15], [6, -15], [-15, -6], [15, -6], [-15, 9], [15, 9]]) {
    box(0.9, 0.8, 0.9, lambert(0x3a3f47), cx + x, y0 + 0.4, cz + z);
    const f = new THREE.Mesh(new THREE.IcosahedronGeometry(0.85, 0), lambert(0x2f8a45)); f.position.set(cx + x, y0 + 1.5, cz + z); worldGroup.add(f);
    solid(b, cx + x - 0.5, cx + x + 0.5, cz + z - 0.5, cz + z + 0.5, y0 + 1.2);
  }
  for (const x of [-12, 12]) { box(4, 0.45, 1.1, lambert(0x6b4a33), cx + x, y0 + 0.45, cz - 2, true); solid(b, cx + x - 2, cx + x + 2, cz - 2.55, cz - 1.45, y0 + 0.7); }
  // lift core on the north side
  const core = box(16, H, 5, lambert(0x2c333d), cx, y0 + H / 2, cz + 15.4); solid(b, cx - 8, cx + 8, cz + 12.9, cz + 18, y0 + H);
  const steel = new THREE.MeshLambertMaterial({ color: 0xb9c2cc });
  TOWER.doors = [];
  for (const x of [-4, 4]) {
    box(3, 3.6, 0.12, dark, cx + x, y0 + 1.8, cz + 12.85);
    const l = box(1.2, 3.3, 0.1, steel, cx + x - 0.6, y0 + 1.65, cz + 12.78), r = box(1.2, 3.3, 0.1, steel, cx + x + 0.6, y0 + 1.65, cz + 12.78);
    TOWER.doors.push({ l, r, x: cx + x });
    const ind = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.4), new THREE.MeshBasicMaterial({ map: signTex('▲ DECK', '#050505', '#ffb02e', 256, 64), toneMapped: false }));
    ind.position.set(cx + x, y0 + 3.95, cz + 12.78); ind.rotation.y = Math.PI; worldGroup.add(ind);
  }
  const logo = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.1), nm); logo.position.set(cx, y0 + 5.2, cz + 12.78); logo.rotation.y = Math.PI; worldGroup.add(logo);
  INDOORS.push({ minX: cx - e, maxX: cx + e, minZ: cz - e, maxZ: cz + e, ceil: y0 + H, name: 'Eon Tower lobby' });
  const lp = addCustomPOI('lift', new V3(cx, y0, cz + 11), 2.2, 0x22e4ff, '▲', () => player.car ? null : { prompt: `Press <kbd>${keyName('use')}</kbd> to take the lift to the <b>Observation Deck</b>`, act: () => rideLift(true) });
  lp.name = 'Eon Tower lift';
  buildTowerRoof(b, cx, cz);
}
function buildTowerRoof(b, cx, cz) {
  const Y = TOWER.roofY, h = 9;
  WALKS.push({ minX: cx - h, maxX: cx + h, minZ: cz - h, maxZ: cz + h, y: Y });
  const box = (w, hh, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), m); o.position.set(x, y, z); o.castShadow = HQ(); worldGroup.add(o); return o; };
  const deck = new THREE.MeshLambertMaterial({ map: canvasTex(256, 256, (g, w, hh) => { for (let y = 0; y < hh; y += 16) { g.fillStyle = (y / 16) % 2 ? '#7d6650' : '#86705a'; g.fillRect(0, y, w, 15); } g.fillStyle = 'rgba(0,0,0,.25)'; for (let y = 0; y < hh; y += 16) g.fillRect(0, y + 15, w, 1); }) });
  deck.map.wrapS = deck.map.wrapT = THREE.RepeatWrapping; deck.map.repeat.set(3, 3);
  const d = new THREE.Mesh(new THREE.PlaneGeometry(2 * h - 0.2, 2 * h - 0.2).rotateX(-Math.PI / 2), deck); d.position.set(cx, Y + 0.03, cz); d.receiveShadow = true; worldGroup.add(d);
  // glass balustrade all round (solid only up here)
  const metal = lambert(0xc9d1d9), e = h - 0.3;
  for (const [x, z, w, dd] of [[cx, cz - e, 2 * e, 0.06], [cx, cz + e, 2 * e, 0.06], [cx - e, cz, 0.06, 2 * e], [cx + e, cz, 0.06, 2 * e]]) {
    const g = new THREE.Mesh(new THREE.BoxGeometry(w, 1.15, dd), glassMat); g.position.set(x, Y + 0.6, z); worldGroup.add(g); TOWER.glass.push(g);
    TOWER.glass.push(box(w + 0.08, 0.07, dd + 0.08, metal, x, Y + 1.2, z));
    solid(b, x - w / 2 - 0.3, x + w / 2 + 0.3, z - dd / 2 - 0.3, z + dd / 2 + 0.3, Y + 1.25, Y - 2);
  }
  for (let k = -4; k <= 4; k++) for (const s of [-1, 1]) { TOWER.glass.push(box(0.07, 1.2, 0.07, metal, cx + k * 2.1, Y + 0.6, cz + s * e), box(0.07, 1.2, 0.07, metal, cx + s * e, Y + 0.6, cz + k * 2.1)); }
  // the spire is solid, the lift hut too
  solid(b, cx - 0.9, cx + 0.9, cz - 0.9, cz + 0.9, Y + 26, Y - 2);
  box(4.4, 3.2, 3.4, lambert(0x2c333d), cx, Y + 1.6, cz + 5.2); solid(b, cx - 2.2, cx + 2.2, cz + 3.5, cz + 6.9, Y + 3.2, Y - 2);
  box(3, 0.12, 1.6, lambert(0x1b2633), cx, Y + 3.25, cz + 3.2);
  const steel = lambert(0xb9c2cc); box(1.2, 2.6, 0.08, steel, cx - 0.6, Y + 1.3, cz + 3.47); box(1.2, 2.6, 0.08, steel, cx + 0.6, Y + 1.3, cz + 3.47);
  const hutLight = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 0.08), new THREE.MeshBasicMaterial({ color: 0x22e4ff, toneMapped: false })); hutLight.position.set(cx, Y + 2.9, cz + 3.45); worldGroup.add(hutLight);
  // benches
  for (const [x, z, r] of [[-5, -2, 0], [5, -2, 0], [-5.5, 5, Math.PI / 2], [5.5, 5, Math.PI / 2]]) { const bn = box(2.6, 0.42, 0.8, lambert(0x6b4a33), cx + x, Y + 0.42, cz + z); bn.rotation.y = r; }
  // coin telescopes in the corners, looking out
  const scopeM = lambert(0x2f8bff), postM = lambert(0x2a2e35);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const x = cx + sx * 7.2, z = cz + sz * 7.2, yaw = Math.atan2(sx, sz);
    const g = new THREE.Group(); g.position.set(x, Y, z); g.rotation.y = yaw; worldGroup.add(g);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 1.15, 10), postM); post.position.y = 0.58; g.add(post);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.12, 0.75, 14).rotateX(Math.PI / 2), scopeM); body.position.set(0, 1.28, 0.05); body.rotation.x = -0.12; g.add(body);
    const eyes = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.12), postM); eyes.position.set(0, 1.32, -0.35); g.add(eyes);
    const t = { x, z, yaw, g }; TOWER.scopes.push(t);
    const p = addCustomPOI('scope', new V3(x - Math.sin(yaw) * 0.9, Y, z - Math.cos(yaw) * 0.9), 1.3, 0x2f8bff, '◎', () => player.car ? null : { prompt: `Press <kbd>${keyName('use')}</kbd> to look through the telescope`, act: () => useScope(t) });
    p.hidden = true; p.marker.visible = false; p.noMarker = true;
  }
  const down = addCustomPOI('lift', new V3(cx, Y, cz + 2.4), 1.6, 0x22e4ff, '▼', () => ({ prompt: `Press <kbd>${keyName('use')}</kbd> to take the lift down`, act: () => rideLift(false) }));
  down.hidden = true;
}
// ---------------------------------------------------------------- the lift
const LIFT = { t: 0, up: true, moved: false, dinged: false };
function rideLift(up) {
  if (game.state !== 'play') return;
  Object.assign(LIFT, { t: 0, up, moved: false, dinged: false });
  game.state = 'lift'; setPrompt(null); setEngine(false); SFX.ui();
  for (const d of TOWER.doors) { d.l.position.x = d.x - 0.6; d.r.position.x = d.x + 0.6; }
  $('fade').style.opacity = 1;
}
function liftStep(dt) {
  LIFT.t += dt;
  const p = player, { cx, cz } = TOWER, Y = TOWER.roofY;
  if (!LIFT.moved && LIFT.t > 0.7) {
    LIFT.moved = true;
    if (LIFT.up) { p.pos.set(cx, Y, cz + 1.8); p.heading = Math.PI; }
    else { p.pos.set(cx, CURB, cz + 10.2); p.heading = Math.PI; }
    p.vel.set(0, 0, 0); cam.yaw = p.heading; cam.pitch = LIFT.up ? -0.05 : -0.15;
    $('liftUI').classList.remove('hidden');
  }
  if (LIFT.moved) {
    const k = smooth(0.7, 2.6, LIFT.t), fl = LIFT.up ? Math.round(1 + k * 41) : Math.round(42 - k * 41);
    $('liftUI').innerHTML = `<div class="lArrow">${LIFT.up ? '▲' : '▼'}</div><div class="lFloor">${fl === 42 ? 'DECK' : fl === 1 ? 'G' : fl}</div><div class="lSub">EON TOWER</div>`;
  }
  if (!LIFT.dinged && LIFT.t > 2.8) {
    LIFT.dinged = true; $('fade').style.opacity = 0; $('liftUI').classList.add('hidden');
    if (AC) { const t = AC.currentTime; tone('sine', 1318, t, 0.5, 0.12); tone('sine', 1046, t + 0.18, 0.7, 0.12); }
    if (LIFT.up) bigText('OBSERVATION DECK', 'Eon Tower · 155 m above the city', '#22e4ff', 3.5);
  }
  p.human.g.position.copy(p.pos); p.human.g.rotation.y = p.heading; p.human.animate(0, dt);
  hooks.simulate(dt); updateCamera(dt);
  if (LIFT.t > 3.3) game.state = 'play';
}
// ---------------------------------------------------------------- telescopes
const SCOPE = { yaw: 0, pitch: 0, fov: 28, pos: new V3(), t: 0 };
function useScope(t) {
  game.state = 'scope';
  SCOPE.pos.set(t.x + Math.sin(t.yaw) * 0.6, (t.y !== undefined ? t.y : TOWER.roofY) + 1.5, t.z + Math.cos(t.yaw) * 0.6); SCOPE.cur = t; t.g.visible = false; if (t.y === undefined) for (const g of TOWER.glass) g.visible = false;
  SCOPE.yaw = t.yaw; SCOPE.pitch = t.pitch !== undefined ? t.pitch : -0.42; SCOPE.fov = 28; SCOPE.t = 0;
  player.human.g.visible = false; $('scopeUI').classList.remove('hidden'); setPrompt(null); SFX.click();
}
function scopeStep(dt) {
  readInput(dt, false); SCOPE.t += dt;
  SCOPE.yaw -= I.lookX * (SCOPE.fov / 60); SCOPE.pitch = clamp(SCOPE.pitch - I.lookY * (SCOPE.fov / 60), -1.1, 0.5);
  SCOPE.fov = lerp(SCOPE.fov, I.aim ? 7 : 28, 1 - Math.exp(-5 * dt));
  const cp = Math.cos(SCOPE.pitch);
  camera.position.copy(SCOPE.pos);
  camera.lookAt(SCOPE.pos.x + Math.sin(SCOPE.yaw) * cp, SCOPE.pos.y + Math.sin(SCOPE.pitch), SCOPE.pos.z + Math.cos(SCOPE.yaw) * cp);
  if (Math.abs(camera.fov - SCOPE.fov) > 0.02) { camera.fov = SCOPE.fov; camera.updateProjectionMatrix(); }
  $('scopeHint').innerHTML = `${touchMode ? 'Drag' : gamepadActive ? 'Right stick' : 'Mouse'} to look · <kbd>${gamepadActive ? 'LT' : touchMode ? 'AIM' : 'RMB'}</kbd> zoom · <kbd>${keyName('use')}</kbd> step back`;
  hooks.simulate(dt); updateHUD(); setPrompt(null);
  if ((I.use || I.pause) && SCOPE.t > 0.3) {
    game.state = 'play'; player.human.g.visible = true; $('scopeUI').classList.add('hidden'); if (SCOPE.cur) SCOPE.cur.g.visible = true; for (const g of TOWER.glass) g.visible = true;
    cam.yaw = SCOPE.yaw; cam.pitch = -0.1; cam.fov = camera.fov; SFX.click();
  }
}
// ---------------------------------------------------------------- Eon 24/7 store
const STORE = { robT: 0, hold: 0, cool: 0, inside: false, poseT: 0 };
function buildStore() {
  // a corner of a park that faces the street and has no trees in the way
  const cands = [];
  for (const key of ['6,2', '4,6', '8,0', '0,8']) {
    const [i, j] = key.split(',').map(Number), b = blocks[i] && blocks[i][j]; if (!b || b.type !== 'park') continue;
    for (const side of [-1, 1]) for (const xs of [-1, 1]) cands.push({ b, side, xs });
  }
  let pick2 = null;
  for (const c of cands) {
    const { b, side, xs } = c, fz = b.cz + side * (BLOCK / 2 - SIDEW), x0 = b.cx + xs * 20 - 8, x1 = b.cx + xs * 20 + 8;
    const z0 = Math.min(fz, fz - side * 11), z1 = Math.max(fz, fz - side * 11);
    if (b.trees.some(t => t.x > x0 - 2 && t.x < x1 + 2 && t.z > z0 - 2 && t.z < z1 + 2)) continue;
    if (POI.some(o => !o.random && o.type !== 'pickup' && o.pos.x > x0 - 6 && o.pos.x < x1 + 6 && o.pos.z > z0 - 6 && o.pos.z < z1 + 6)) continue;
    pick2 = { ...c, fz, x0, x1, z0, z1 }; break;
  }
  if (!pick2) return;
  const { b, side, fz, x0, x1, z0, z1 } = pick2, cx = (x0 + x1) / 2, y0 = CURB, H = 4.4;
  STORE.b = b; STORE.rect = { minX: x0, maxX: x1, minZ: z0, maxZ: z1 };
  // local frame: front (street) at lz=0, back at lz=11; lx across
  const g = new THREE.Group(); g.position.set(cx, y0, fz); g.rotation.y = side < 0 ? 0 : Math.PI; worldGroup.add(g);
  const W = (lx, lz) => [cx + (side < 0 ? lx : -lx), fz + (side < 0 ? lz : -lz)];   // local -> world
  const box = (w, h, d, m, lx, y, lz, shadow) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(lx, y, lz); o.castShadow = !!shadow && HQ(); g.add(o); return o; };
  const solidL = (lx0, lx1, lz0, lz1, top) => { const [ax, az] = W(lx0, lz0), [bx, bz] = W(lx1, lz1); solid(b, Math.min(ax, bx), Math.max(ax, bx), Math.min(az, bz), Math.max(az, bz), y0 + top); };
  const wallM = lambert(0xe3d9c6), trimM = lambert(0x24303c);
  const fm = new THREE.MeshLambertMaterial({ map: tileTex('#f1f1ee', '#cfd6dc', 8) }); fm.map.wrapS = fm.map.wrapT = THREE.RepeatWrapping; fm.map.repeat.set(2, 1.4);
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(16, 11).rotateX(-Math.PI / 2), fm); fl.position.set(0, 0.1, 5.5); g.add(fl);
  // walls
  box(16, H, 0.3, wallM, 0, H / 2, 11, true); box(0.3, H, 11, wallM, -8, H / 2, 5.5, true); box(0.3, H, 11, wallM, 8, H / 2, 5.5, true);
  solidL(-8.2, 8.2, 10.8, 11.3, H); solidL(-8.3, -7.8, 0, 11.3, H); solidL(7.8, 8.3, 0, 11.3, H);
  for (const [a, c] of [[-8, -1.3], [1.3, 8]]) {
    const w = c - a, m = (a + c) / 2;
    box(w, 0.7, 0.3, trimM, m, 0.35, 0);
    const gl = new THREE.Mesh(new THREE.BoxGeometry(w, H - 0.7, 0.08), glassMat); gl.position.set(m, 0.7 + (H - 0.7) / 2, 0); g.add(gl);
    solidL(a, c, -0.25, 0.25, H);
  }
  box(2.6, H - 3, 0.3, trimM, 0, 3 + (H - 3) / 2, 0); box(0.15, 3, 0.3, trimM, -1.3, 1.5, 0); box(0.15, 3, 0.3, trimM, 1.3, 1.5, 0);
  box(16.6, 0.4, 11.6, lambert(0x3a3f47), 0, H + 0.2, 5.5, true);
  const ce = new THREE.Mesh(new THREE.PlaneGeometry(15.6, 10.6).rotateX(Math.PI / 2), lambert(0xf3f3f0)); ce.position.set(0, H - 0.02, 5.5); g.add(ce);
  const lightM = new THREE.MeshBasicMaterial({ color: 0xf5fbff, toneMapped: false });
  for (const lx of [-4.5, 0, 4.5]) for (const lz of [3, 7.5]) box(2.8, 0.05, 0.5, lightM, lx, H - 0.05, lz);
  // fascia sign
  box(16.6, 1.3, 0.4, lambert(0x0e7a3e), 0, H + 0.95, -0.15, true);
  const sm = new THREE.MeshBasicMaterial({ map: signTex('EON 24/7', '#0e7a3e', '#ffffff', 512, 96), toneMapped: false }); signMats.push(sm);
  const sp = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.15), sm); sp.position.set(0, H + 0.95, -0.37); sp.rotation.y = Math.PI; g.add(sp);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(16.6, 0.12, 0.12), new THREE.MeshBasicMaterial({ color: 0xff6a1a, toneMapped: false })); stripe.position.set(0, H + 0.25, -0.38); g.add(stripe);
  // counter + cashier
  box(4.2, 1.0, 0.9, lambert(0x8a5a3a), -5.6, 0.5, 3.4, true); box(4.4, 0.06, 1.0, lambert(0x22262c), -5.6, 1.03, 3.4);
  box(0.5, 0.35, 0.4, lambert(0x2a2e35), -4.6, 1.24, 3.35);
  solidL(-7.8, -3.4, 2.9, 3.9, 1.1);
  STORE.cashier = new Human({ shirt: 0xff6a1a, sleeves: 0xff6a1a, pants: 0x1f2a44, skin: 0x9a6a4a, hair: 0x101010, hat: 0xff6a1a });
  STORE.cashier.gun.visible = false;
  const [kx, kz] = W(-5.6, 2.2); STORE.cashier.g.position.set(kx, y0, kz); STORE.cashier.g.rotation.y = side < 0 ? 0 : Math.PI; scene.add(STORE.cashier.g);
  STORE.cashierPos = new V3(kx, y0, kz);
  // shelves with products, fridges at the back
  const prod = canvasTex(256, 128, (c, w, h) => {
    c.fillStyle = '#e8e8e8'; c.fillRect(0, 0, w, h);
    const cols = ['#e53935', '#fdd835', '#1e88e5', '#43a047', '#fb8c00', '#8e24aa', '#ffffff', '#00acc1'];
    for (let r = 0; r < 4; r++) { c.fillStyle = '#9aa3ad'; c.fillRect(0, r * 32 + 28, w, 4); for (let x = 2; x < w - 10; x += 12 + Math.random() * 6) { c.fillStyle = cols[Math.random() * cols.length | 0]; const hh = 14 + Math.random() * 10; c.fillRect(x, r * 32 + 28 - hh, 9 + Math.random() * 4, hh); } }
  });
  const shelfM = [lambert(0xd8dde2), lambert(0xd8dde2), lambert(0xd8dde2), lambert(0xd8dde2), new THREE.MeshLambertMaterial({ map: prod }), new THREE.MeshLambertMaterial({ map: prod })];
  for (const lx of [0.6, 4.4]) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.7, 1.0), [shelfM[4], shelfM[5], shelfM[0], shelfM[1], shelfM[4], shelfM[5]]);
    s.position.set(lx, 0.85, 6.6); s.rotation.y = Math.PI / 2; g.add(s);
    solidL(lx - 0.55, lx + 0.55, 4.3, 8.9, 1.8);
  }
  const fridge = canvasTex(256, 128, (c, w, h) => {
    c.fillStyle = '#cfeeff'; c.fillRect(0, 0, w, h);
    const cols = ['#e53935', '#1e88e5', '#43a047', '#fdd835', '#ff6a1a'];
    for (let r = 0; r < 4; r++) for (let x = 6; x < w - 6; x += 9) { c.fillStyle = cols[(x / 9 + r) % 5 | 0]; c.fillRect(x, r * 32 + 6, 6, 22); }
    c.fillStyle = 'rgba(255,255,255,.5)'; for (let x = 0; x < w; x += 64) c.fillRect(x, 0, 3, h);
  });
  const fr = new THREE.Mesh(new THREE.PlaneGeometry(9, 2.4), new THREE.MeshBasicMaterial({ map: fridge, toneMapped: false })); fr.position.set(2, 1.3, 10.6); fr.rotation.y = Math.PI; g.add(fr);
  box(9.2, 2.6, 0.5, lambert(0x9aa3ad), 2, 1.3, 10.9); solidL(-2.6, 6.6, 10.3, 11, 2.6);
  // coffee machine + slushie on the right wall
  box(0.8, 1.0, 1.6, lambert(0x1f2a33), 7.3, 1.3, 2.8); box(0.9, 0.9, 1.8, lambert(0x6b7680), 7.3, 0.45, 2.8); solidL(6.8, 7.9, 1.8, 3.8, 1.8);
  INDOORS.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, ceil: y0 + H - 0.05, name: 'Eon 24/7' });
  const [px, pz] = W(-5.6, 4.6);
  STORE.poi = addCustomPOI('store', new V3(px, y0, pz), 1.6, 0xff9a3d, '7', storeCheck); STORE.poi.name = 'Eon 24/7';
  // street-side marker for the map
  const [mx, mz] = W(0, -1.5); STORE.door = new V3(mx, y0, mz);
  // keep Eon Chips out of the shop's walls
  for (const c of chips) if (c.x > x0 - 1 && c.x < x1 + 1 && c.z > z0 - 1 && c.z < z1 + 1) { c.x = cx; c.z = fz + side * 3; c.mesh.position.set(c.x, c.y, c.z); }
}
function storeCheck() {
  if (player.car) return null;
  if (STORE.cool > 0) return { prompt: 'The cashier is still shaking. Come back later.' };
  return { prompt: `Press <kbd>${keyName('use')}</kbd> to buy snacks — $10 (+40 health)${player.weapon !== 'fist' ? ' · or aim your gun at the cashier…' : ''}`, act: buySnack };
}
function buySnack() {
  if (player.money < 10) { SFX.fail(); toast("You can't afford that."); return; }
  if (player.health >= 100) { toast("You're not hungry."); return; }
  addMoney(-10, true); player.health = Math.min(100, player.health + 40); SFX.pickup();
  toast(pick(['Hot dog and a soda. Health up.', 'Energy drink and crisps. Health up.', 'Microwave burrito. Brave. Health up.']), 2.5);
}
function updateStore(dt) {
  if (!STORE.cashier) return;
  STORE.cool = Math.max(0, STORE.cool - dt);
  const p = player, h = STORE.cashier, inside = !p.car && game.state === 'play' && indoorAt(p.pos.x, p.pos.z, p.pos.y) && p.pos.x > STORE.rect.minX && p.pos.x < STORE.rect.maxX && p.pos.z > STORE.rect.minZ && p.pos.z < STORE.rect.maxZ;
  if (inside && !STORE.inside && AC) { const t = AC.currentTime; tone('sine', 1568, t, 0.25, 0.08); tone('sine', 1175, t + 0.12, 0.35, 0.08); }
  STORE.inside = !!inside;
  // hold-up: aim a gun at the cashier
  let aimed = false;
  if (inside && STORE.cool <= 0 && p.weapon !== 'fist' && I.aim) {
    const dx = STORE.cashierPos.x - p.pos.x, dz = STORE.cashierPos.z - p.pos.z, d = Math.hypot(dx, dz);
    aimed = d < 9 && Math.abs(angDiff(cam.yaw, Math.atan2(dx, dz))) < 0.4;
  }
  if (aimed) {
    if (STORE.hold === 0) { toast('<b>"Okay, okay! Don\'t shoot!"</b>', 2); crime('shots', STORE.cashierPos); }
    STORE.hold += dt;
    $('holdUI').classList.remove('hidden'); $('holdBar').style.width = Math.min(100, STORE.hold / 3 * 100) + '%';
    if (STORE.hold >= 3) {
      const cash = Math.round(rand(250, 700) / 10) * 10; addMoney(cash, true); SFX.cash();
      toast(`You emptied the till: <b style="color:var(--green)">${fmtMoney(cash)}</b>. Get out of there!`, 3.5);
      setStars(Math.max(wanted.stars, 2)); STORE.cool = 300; STORE.hold = 0; STORE.poseT = 25;
      player.stats.robberies = (player.stats.robberies || 0) + 1;
      $('holdUI').classList.add('hidden');
    }
  } else {
    if (STORE.hold > 0) { STORE.hold = Math.max(0, STORE.hold - dt * 2); $('holdBar').style.width = Math.min(100, STORE.hold / 3 * 100) + '%'; if (STORE.hold === 0) $('holdUI').classList.add('hidden'); }
  }
  STORE.poseT = Math.max(0, STORE.poseT - dt);
  if (dist2(h.g.position.x, h.g.position.z, camera.position.x, camera.position.z) < 60 * 60) h.pose(aimed || STORE.poseT > 0 ? 'surrender' : 'idle', game.elapsed, false);
  if (TOWER.recep && dist2(TOWER.cx, TOWER.cz, camera.position.x, camera.position.z) < 60 * 60) TOWER.recep.pose('idle', game.elapsed + 3, false);
}
// wind up on the deck
let windAudio = null;
function updateHigh(dt) {
  if (!AC) return;
  if (!windAudio) {
    const s = AC.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const f = AC.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 500; f.Q.value = 0.6;
    const g = AC.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(sfxBus); s.start(); windAudio = { g, f };
  }
  const high = (game.state === 'play' || game.state === 'scope') && player.pos.y > 100 ? 0.06 + Math.sin(game.elapsed * 0.7) * 0.02 : 0;
  windAudio.g.gain.setTargetAtTime(high, AC.currentTime, 0.5);
  windAudio.f.frequency.setTargetAtTime(420 + Math.sin(game.elapsed * 0.31) * 160, AC.currentTime, 0.5);
}
function buildInteriors() { buildTower(); buildStore(); }
function updateInteriors(dt) { updateStore(dt); updateHigh(dt); }

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get indoorAt() { return indoorAt; }, get surfaceAt() { return surfaceAt; } });

export { STORE, TOWER, buildInteriors, indoorAt, liftStep, rideLift, scopeStep, surfaceAt, updateInteriors, useScope };

// world/metro.js — elevated Eon Metro line, stations and trains
// Code moved verbatim from the single-file EonCity.html (former section 12_metro)
import * as THREE from 'three';
import { hooks, defineHooks } from '../core/hooks.js';
import { V3, clamp, dist2 } from '../core/utils.js';
import { game } from '../core/state.js';
import { HQ, camera } from '../core/renderer.js';
import { I, gamepadActive, touchMode } from '../core/input.js';
import { AC, att, noiseBuf, sfxBus } from '../audio/audio-core.js';
import { SFX } from '../audio/sfx.js';
import { setEngine } from '../audio/engine.js';
import { BRIDGE_Z, CURB, HALF, LINK_X, LINK_Z, allBoxes, worldGroup } from './grid.js';
import { signTex } from './textures.js';
import { lambert, signMats } from './batches.js';
import { _hit } from './city.js';
import { NIGHT } from './sky.js';
import { cam, keyName, player } from '../gameplay/player.js';
import { wanted } from '../gameplay/police.js';
import { bigText, setPrompt, toast } from '../ui/hud.js';
import { closeShop, openShop } from '../gameplay/shop.js';
import { MAPCX, MAPW, MS, mapCanvas } from '../ui/map.js';
import { chips } from '../gameplay/chips.js';
import { addCustomPOI } from '../gameplay/business.js';
// =====================================================================
//  EON METRO — elevated railway looping the city along the beachfront,
//  four stations, two trains, ride between stations as fast travel
// =====================================================================
const METRO = { A: 381, R: 30, deck: 7.6, VMAX: 22, ACC: 1.6, DEC: 2.4, DWELL: 7, trains: [], stations: [], ride: null, ff: 1, pillars: [] };
METRO.Ls = 2 * METRO.A - 2 * METRO.R; METRO.La = Math.PI / 2 * METRO.R; METRO.L = 4 * (METRO.Ls + METRO.La);
const MDIR = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const MSTART = [[-METRO.A + METRO.R, -METRO.A], [METRO.A, -METRO.A + METRO.R], [METRO.A - METRO.R, METRO.A], [-METRO.A, METRO.A - METRO.R]];
const _mp = { x: 0, z: 0, tx: 0, tz: 0 }, _mq = { x: 0, z: 0, tx: 0, tz: 0 };
const wrapS = s => ((s % METRO.L) + METRO.L) % METRO.L;
// point + tangent on the loop at arc length s (anticlockwise seen from above)
function metroAt(s, out = _mp) {
  const { R, Ls, La } = METRO; s = wrapS(s);
  const k = Math.min(3, Math.floor(s / (Ls + La))), u = s - k * (Ls + La), D = MDIR[k], S = MSTART[k], nx = -D[1], nz = D[0];
  if (u < Ls) { out.x = S[0] + D[0] * u; out.z = S[1] + D[1] * u; out.tx = D[0]; out.tz = D[1]; }
  else {
    const a = (u - Ls) / R, cx = S[0] + D[0] * Ls + nx * R, cz = S[1] + D[1] * Ls + nz * R, c = Math.cos(a), sn = Math.sin(a);
    out.x = cx - nx * R * c + D[0] * R * sn; out.z = cz - nz * R * c + D[1] * R * sn;
    out.tx = D[0] * c + nx * sn; out.tz = D[1] * c + nz * sn;
  }
  return out;
}
const STATION_NAMES = ['Southside', 'East Pier', 'Northgate', 'West End'];
// ---------------------------------------------------------------- build
function buildMetro() {
  const { L, deck } = METRO;
  const concrete = new THREE.MeshLambertMaterial({ color: 0xa9adb2 }), railM = new THREE.MeshLambertMaterial({ color: 0x3b3f45 }), wallM = new THREE.MeshLambertMaterial({ color: 0xc4c8cc });
  // track pieces: straights in one go, curves in 14 chords
  const pieces = [];
  for (let k = 0; k < 4; k++) {
    const b = k * (METRO.Ls + METRO.La); pieces.push([b, b + METRO.Ls]);
    for (let q = 0; q < 14; q++) pieces.push([b + METRO.Ls + METRO.La * q / 14, b + METRO.Ls + METRO.La * (q + 1) / 14]);
  }
  const parts = [ // [lateral, width, top, height, material]
    [0, 4.6, deck, 1.1, concrete], [-2.2, 0.2, deck + 0.55, 0.55, wallM], [2.2, 0.2, deck + 0.55, 0.55, wallM],
    [-0.75, 0.12, deck + 0.17, 0.17, railM], [0.75, 0.12, deck + 0.17, 0.17, railM],
  ];
  const unit = new THREE.BoxGeometry(1, 1, 1), dummy = new THREE.Object3D();
  for (const [lat, wid, top, h, mat] of parts) {
    const im = new THREE.InstancedMesh(unit, mat, pieces.length); im.castShadow = mat === concrete && HQ(); im.receiveShadow = true;
    pieces.forEach(([s0, s1], n) => {
      const a = metroAt(s0, _mp), b = metroAt(s1, _mq), mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, len = Math.hypot(b.x - a.x, b.z - a.z) + (s1 - s0 > 50 ? 0.4 : 0.25);
      const tx = (b.x - a.x) / len, tz = (b.z - a.z) / len;
      dummy.position.set(mx - tz * lat, top - h / 2, mz + tx * lat); dummy.rotation.set(0, Math.atan2(tx, tz), 0); dummy.scale.set(wid, h, len); dummy.updateMatrix();
      im.setMatrixAt(n, dummy.matrix);
    });
    im.instanceMatrix.needsUpdate = true; worldGroup.add(im);
  }
  // stations
  for (let k = 0; k < 4; k++) METRO.stations.push(buildStation(k));
  // pillars (skipping the station stairs) — solid
  const spots = [];
  for (let s = 0; s < L; s += 24) { const q = metroAt(s, _mp); if (q.x > HALF && Math.abs(q.z - BRIDGE_Z) < 12) continue; if ((q.x < -HALF && LINK_Z.some(c => Math.abs(q.z - c) < 10)) || (Math.abs(q.z) > HALF && LINK_X.some(c => Math.abs(q.x - c) < 10))) continue; if (!METRO.stations.some(st => Math.abs(wrapS(s - st.s + L / 2) - L / 2) < 6)) spots.push(s); }
  const pil = new THREE.InstancedMesh(unit, concrete, spots.length * 2); pil.castShadow = HQ(); pil.receiveShadow = true;
  spots.forEach((s, n) => {
    const p = metroAt(s, _mp), yaw = Math.atan2(p.tx, p.tz);
    dummy.position.set(p.x, (deck - 1.1) / 2, p.z); dummy.rotation.set(0, yaw, 0); dummy.scale.set(1.3, deck - 1.1, 1.3); dummy.updateMatrix(); pil.setMatrixAt(n * 2, dummy.matrix);
    dummy.position.set(p.x, deck - 1.25, p.z); dummy.scale.set(3.6, 0.5, 1.6); dummy.updateMatrix(); pil.setMatrixAt(n * 2 + 1, dummy.matrix);
    METRO.pillars.push({ minX: p.x - 0.75, maxX: p.x + 0.75, minZ: p.z - 0.75, maxZ: p.z + 0.75, top: deck });
  });
  pil.instanceMatrix.needsUpdate = true; worldGroup.add(pil);
  for (const b of METRO.pillars) allBoxes.push(b);
  // two trains, half a loop apart
  for (let n = 0; n < 2; n++) METRO.trains.push(buildTrain(METRO.stations[n * 2].s + 140, n));
  // keep Eon Chips out of the pillars and stairs
  for (const c of chips) {
    const bad = () => METRO.pillars.some(b => c.x > b.minX - 1.5 && c.x < b.maxX + 1.5 && c.z > b.minZ - 1.5 && c.z < b.maxZ + 1.5) || METRO.stations.some(st => dist2(c.x, c.z, st.foot.x, st.foot.z) < 9);
    for (let t = 0; t < 6 && bad(); t++) { c.x += t % 2 ? 4 : -2.5; c.mesh.position.x = c.x; }
  }
}
function drawMetroOnMap() {
  const { L } = METRO, g = mapCanvas.getContext('2d'), w = x => (x + MAPW / 2) * MS;
  g.save(); g.translate(-MAPCX * MS, 0);
  g.strokeStyle = '#4f5763'; g.lineWidth = Math.max(3, 6 * MS); g.beginPath();
  for (let s = 0; s <= L; s += 6) { const p = metroAt(s, _mp); s ? g.lineTo(w(p.x), w(p.z)) : g.moveTo(w(p.x), w(p.z)); }
  g.closePath(); g.stroke(); g.restore();
}
function buildStation(k) {
  const s = k * (METRO.Ls + METRO.La) + METRO.Ls / 2, p = metroAt(s, { x: 0, z: 0, tx: 0, tz: 0 }), D = [p.tx, p.tz], n = [-D[1], D[0]]; // n points into the city
  const g = new THREE.Group(); g.position.set(p.x, 0, p.z); g.rotation.y = Math.atan2(D[0], D[1]); worldGroup.add(g);
  // local frame: +z along the track, +x towards the city
  const conc = lambert(0xb7bbc0), dark = lambert(0x2a2e35), glass = new THREE.MeshLambertMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.35 });
  const box = (w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = HQ(); b.receiveShadow = true; g.add(b); return b; };
  const deck = METRO.deck, lat = -4.15; // three.js local +x is the left of travel: city side is -x here
  box(3.8, 0.9, 44, conc, lat, deck + 0.05, 0);                      // platform
  box(3.9, 0.12, 44.2, lambert(0xffd23d), lat + 1.85, deck + 0.52, 0); // yellow edge line
  for (const z of [-19, -6.5, 6.5, 19]) box(0.22, 3.4, 0.22, dark, lat - 1.6, deck + 2.2, z);
  box(5.2, 0.25, 42, lambert(0xe6e9ed), lat + 0.4, deck + 4, 0);      // canopy
  box(0.08, 1.2, 40, glass, lat - 1.85, deck + 1.1, 0);               // back screen
  const strip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 40), new THREE.MeshBasicMaterial({ color: 0xbfe6ff, toneMapped: false })); strip.position.set(lat + 2.9, deck + 3.85, 0); g.add(strip);
  // name boards
  const sm = new THREE.MeshBasicMaterial({ map: signTex('EON METRO · ' + STATION_NAMES[k].toUpperCase(), '#0b2a4a', '#ffffff', 768, 112), toneMapped: false }); signMats.push(sm);
  for (const z of [-11, 11]) { const pl = new THREE.Mesh(new THREE.PlaneGeometry(6, 0.88), sm); pl.position.set(lat + 0.3, deck + 3.2, z); pl.rotation.y = -Math.PI / 2; g.add(pl); const b2 = pl.clone(); b2.rotation.y = Math.PI / 2; b2.position.x -= 0.02; g.add(b2); }
  // stairs down to the beach at the +z end
  const run = 17, stairs = new THREE.Mesh(new THREE.BoxGeometry(3, 0.5, Math.hypot(run, deck + 0.5)), conc);
  stairs.position.set(lat, (deck + 0.5) / 2, 22 + run / 2); stairs.rotation.x = Math.atan2(deck + 0.5, run); stairs.castShadow = HQ(); g.add(stairs);
  for (const sx of [-1.55, 1.55]) { const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, Math.hypot(run, deck + 0.5)), dark); rail.position.set(lat + sx, (deck + 0.5) / 2 + 1, 22 + run / 2); rail.rotation.x = stairs.rotation.x; g.add(rail); }
  // street totem at the foot of the stairs
  const tot = box(0.5, 3.2, 0.5, dark, lat - 2.4, 1.6, 22 + run + 1.5);
  const tm = new THREE.MeshBasicMaterial({ map: signTex('M', '#1d6fd1', '#ffffff', 128, 128), toneMapped: false });
  for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) { const f = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), tm); f.position.set(lat - 2.4 + Math.sin(r) * 0.26, 3.4, 22 + run + 1.5 + Math.cos(r) * 0.26); f.rotation.y = r; g.add(f); }
  const tb = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.95, 0.5), dark); tb.position.set(lat - 2.4, 3.4, 22 + run + 1.5); g.add(tb); tot.material = dark;
  // ground entrance (world coords)
  const fz = 22 + run + 2.2, foot = new V3(p.x + D[0] * fz + n[0] * -lat, CURB * 0, p.z + D[1] * fz + n[1] * -lat);
  const st = { k, s, stop: wrapS(s + 23.5), name: STATION_NAMES[k], pos: new V3(p.x, 0, p.z), foot, n, D };
  st.poi = addCustomPOI('metro', foot, 2.4, 0x2f8bff, 'T', () => metroCheck(st)); st.poi.name = 'Eon Metro · ' + st.name;
  return st;
}
function buildTrain(s, idx) {
  const cars = [], body = lambert(0xe9edf1), skirt = lambert(0x30353c), stripe = new THREE.MeshBasicMaterial({ color: idx ? 0xff2e88 : 0x22e4ff, toneMapped: false });
  const win = new THREE.MeshBasicMaterial({ color: 0x1d2a3a }), head = new THREE.MeshBasicMaterial({ color: 0xfff3c8, toneMapped: false }), tail = new THREE.MeshBasicMaterial({ color: 0xff3030, toneMapped: false });
  for (let c = 0; c < 3; c++) {
    const g = new THREE.Group(), add = (w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); g.add(b); return b; };
    add(2.9, 2.5, 15, body, 0, 1.75, 0).castShadow = HQ(); add(2.7, 0.5, 14.6, skirt, 0, 0.3, 0); add(2.6, 0.3, 14.4, body, 0, 3.1, 0);
    add(2.96, 0.85, 13.6, win, 0, 2.2, 0); add(2.98, 0.18, 15, stripe, 0, 1.25, 0);
    for (const dz of [-5.5, 0, 5.5]) add(2.97, 1.6, 1.1, lambert(0x8b939c), 0, 1.5, dz); // doors
    if (c === 0) { add(2.5, 1.0, 0.25, win, 0, 2.3, 7.5); add(0.4, 0.2, 0.1, head, -0.9, 1.0, 7.52); add(0.4, 0.2, 0.1, head, 0.9, 1.0, 7.52); }
    if (c === 2) { add(2.5, 1.0, 0.25, win, 0, 2.3, -7.5); add(0.4, 0.2, 0.1, tail, -0.9, 1.0, -7.52); add(0.4, 0.2, 0.1, tail, 0.9, 1.0, -7.52); }
    worldGroup.add(g); cars.push(g);
  }
  const t = { s: wrapS(s), v: METRO.VMAX, dwell: 0, at: -1, last: -1, cars, win, idx, audio: null };
  placeTrain(t); return t;
}
function placeTrain(t) {
  t.cars.forEach((g, c) => {
    const sc = t.s - 7.5 - c * 16, a = metroAt(sc + 6, _mp), b = metroAt(sc - 6, _mq);
    g.position.set((a.x + b.x) / 2, METRO.deck + 0.2, (a.z + b.z) / 2); g.rotation.y = Math.atan2(a.x - b.x, a.z - b.z);
  });
}
// ---------------------------------------------------------------- running the trains
function updateMetro(dt) {
  if (!METRO.trains.length) return;
  const { L, stations } = METRO, sdt = dt * METRO.ff;
  for (const t of METRO.trains) {
    if (t.dwell > 0) {
      t.dwell -= sdt;
      if (t.dwell <= 0) { t.last = t.at; t.at = -1; if (METRO.ride && METRO.ride.train === t) SFX.beep(true); }
    } else {
      let d = 1e9, next = null;
      for (const st of stations) { const dd = wrapS(st.stop - t.s); if (st.k === t.last && (dd < 0.5 || dd > L - 60)) continue; if (dd < d) { d = dd; next = st; } }
      const want = Math.min(METRO.VMAX, Math.sqrt(2 * METRO.DEC * Math.max(0, d - 0.2)) + 0.4);
      t.v = t.v < want ? Math.min(want, t.v + METRO.ACC * sdt) : Math.max(want, t.v - METRO.DEC * 2 * sdt);
      t.s = wrapS(t.s + Math.min(t.v * sdt, d));
      if (next && wrapS(next.stop - t.s) < 0.25 && t.v < 1.5) { t.s = next.stop; t.v = 0; t.dwell = METRO.DWELL; t.at = next.k; }
    }
    placeTrain(t);
    t.win.color.setHex(NIGHT > 0.4 ? 0xffe2a0 : 0x1d2a3a);
    // rumble
    if (AC) {
      if (!t.audio) {
        const src = AC.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
        const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 160;
        const g = AC.createGain(); g.gain.value = 0; src.connect(f); f.connect(g); g.connect(sfxBus); src.start(); t.audio = { g, f };
      }
      const riding = METRO.ride && METRO.ride.train === t && METRO.ride.phase === 'ride';
      const d = camera.position.distanceTo(t.cars[1].position), lvl = (game.state === 'play' || game.state === 'metro' || game.state === 'menu') ? (riding ? 0.07 : att(d, 0.35) * 0.5) * clamp(t.v / 8, 0.15, 1) : 0;
      t.audio.g.gain.setTargetAtTime(lvl, AC.currentTime, 0.25); t.audio.f.frequency.setTargetAtTime(110 + t.v * 6, AC.currentTime, 0.3);
    }
  }
}
// extra solid boxes outside the city grid (pillars)
function collideOuter(p, r, y) {
  if (Math.abs(p.x) < HALF + 8 && Math.abs(p.z) < HALF + 8) return null;
  let hit = null;
  for (const a of METRO.pillars) {
    if (y > a.top || p.x < a.minX - r || p.x > a.maxX + r || p.z < a.minZ - r || p.z > a.maxZ + r) continue;
    const cx = clamp(p.x, a.minX, a.maxX), cz = clamp(p.z, a.minZ, a.maxZ); let dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    if (d2 > 1e-8) { const d = Math.sqrt(d2), push = r - d; dx /= d; dz /= d; p.x += dx * push; p.z += dz * push; hit = _hit; _hit.nx = dx; _hit.nz = dz; _hit.depth = push; }
    else { const ox = p.x - (a.minX + a.maxX) / 2, oz = p.z - (a.minZ + a.maxZ) / 2; if (Math.abs(ox) > Math.abs(oz)) { p.x = ox > 0 ? a.maxX + r : a.minX - r; _hit.nx = Math.sign(ox); _hit.nz = 0; } else { p.z = oz > 0 ? a.maxZ + r : a.minZ - r; _hit.nx = 0; _hit.nz = Math.sign(oz); } hit = _hit; _hit.depth = r; }
  }
  return hit;
}
// ---------------------------------------------------------------- riding
function metroCheck(st) {
  if (player.car) return { prompt: `<b>Eon Metro · ${st.name}</b> — leave the car to ride.` };
  if (wanted.stars > 0) return { prompt: '<b>Eon Metro</b> — security won\'t let you through with the police on your tail.' };
  return { prompt: `Press <kbd>${keyName('use')}</kbd> to take the <b>Eon Metro</b> from ${st.name} — $5`, act: () => { METRO.from = st.k; openShop('metro'); } };
}
function metroItems() {
  const from = METRO.from ?? 0;
  return [1, 2, 3].map(n => {
    const k = (from + n) % 4, st = METRO.stations[k];
    return { label: st.name, sub: `${n} stop${n > 1 ? 's' : ''} · about ${Math.round(n * 0.6 + 0.3)} min${n * 0.6 + 0.3 >= 1.5 ? 's' : ''}`, price: 5, buy() { closeShop(); startRide(from, k); } };
  });
}
function startRide(from, to) {
  const st = METRO.stations[from], L = METRO.L;
  // send the closest train in, warping it if it's a long way off
  let best = null, bd = 1e9;
  for (const t of METRO.trains) { const d = t.at === from ? 0 : wrapS(st.stop - t.s); if (d < bd) { bd = d; best = t; } }
  if (bd > 140) { best.s = wrapS(st.stop - 120); best.v = 16; best.dwell = 0; best.at = -1; best.last = -1; }
  METRO.ride = { from, to, train: best, phase: best.at === from ? 'ride' : 'wait', t: 0, cam: new V3().copy(camera.position) };
  if (best.at === from) best.dwell = Math.max(best.dwell, 2);
  game.state = 'metro'; METRO.ff = 1;
  player.human.g.visible = false; setEngine(false);
  toast(`Next train to <b>${METRO.stations[to].name}</b> is arriving.`, 3);
  player.stats.metroRides = (player.stats.metroRides || 0) + 1;
}
function metroStep(dt) {
  const R = METRO.ride; if (!R) { game.state = 'play'; return; }
  R.t += dt;
  if (I.use) { METRO.ff = METRO.ff > 1 ? 1 : 5; SFX.ui(); }
  if (I.pause) { endRide(); return; }
  hooks.simulate(dt);
  const t = R.train;
  if (R.phase === 'wait' && t.at === R.from) { R.phase = 'ride'; SFX.beep(true); }
  if (R.phase === 'ride' && t.at === R.to && t.dwell > 0) { endRide(); return; }
  // player rides along (keeps the city streaming around the train)
  const lead = t.cars[0].position; player.pos.set(lead.x, METRO.deck + 1, lead.z);
  // camera: alongside the train on the city side, looking ahead
  const a = metroAt(t.s - 20, _mp), tx = a.tx, tz = a.tz;
  const want = _mv.set(a.x - tx * 18 - tz * 9, METRO.deck + 6.5, a.z - tz * 18 + tx * 9);
  if (R.phase === 'wait') { const s = METRO.stations[R.from]; want.set(s.pos.x - s.D[0] * 28 + s.n[0] * 10, METRO.deck + 5, s.pos.z - s.D[1] * 28 + s.n[1] * 10); }
  R.cam.lerp(want, 1 - Math.exp(-3 * dt));
  camera.position.copy(R.cam);
  if (R.phase === 'wait') camera.lookAt(t.cars[1].position.x, METRO.deck + 2, t.cars[1].position.z);
  else camera.lookAt(lead.x + tx * 12, METRO.deck + 1.5, lead.z + tz * 12);
  if (Math.abs(camera.fov - 60) > 0.05) { camera.fov = 60; camera.updateProjectionMatrix(); }
  const ffk = keyName('use'), skip = gamepadActive ? 'START' : touchMode ? 'II' : 'ESC';
  setPrompt(`<b>EON METRO</b> → ${METRO.stations[R.to].name} &nbsp;·&nbsp; <kbd>${ffk}</kbd> ${METRO.ff > 1 ? 'normal speed' : 'fast-forward'} &nbsp;·&nbsp; <kbd>${skip}</kbd> skip`);
}
const _mv = new V3();
function endRide() {
  const R = METRO.ride; if (!R) return;
  const st = METRO.stations[R.to];
  METRO.ride = null; METRO.ff = 1; game.state = 'play';
  player.human.g.visible = true; player.vel.set(0, 0, 0);
  player.pos.set(st.foot.x + st.n[0] * 1.5, 0, st.foot.z + st.n[1] * 1.5);
  player.heading = Math.atan2(st.n[0], st.n[1]); cam.yaw = player.heading; cam.pitch = -0.12;
  setPrompt(null); SFX.ui();
  bigText(st.name.toUpperCase(), 'Eon Metro', '#2f8bff', 2.2);
}
function resetMetro() {
  if (METRO.ride) { METRO.ride = null; player.human.g.visible = true; }
  METRO.ff = 1;
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get METRO() { return METRO; }, get collideOuter() { return collideOuter; }, get metroItems() { return metroItems; }, get resetMetro() { return resetMetro; } });

export { METRO, buildMetro, drawMetroOnMap, metroAt, metroStep, startRide, updateMetro };

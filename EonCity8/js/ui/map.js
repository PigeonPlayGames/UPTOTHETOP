// ui/map.js — minimap and big map drawing
// Code moved verbatim from the single-file EonCity.html (former sections 05_game, 06_extras, 14_streetlife)
import { hooks, defineHooks } from '../core/hooks.js';
import { $, clamp, dist2, lerp } from '../core/utils.js';
import { game } from '../core/state.js';
import { gpPressed, isLocked, lockPointer, pollGamepad, pressed, touchMode } from '../core/input.js';
import { AC } from '../audio/audio-core.js';
import { SFX } from '../audio/sfx.js';
import { setEngine, setHorn, setSiren } from '../audio/engine.js';
import { BLOCK, CELL, HALF, LIMIT, blockC, blocks } from '../world/grid.js';
import { vehicles } from '../entities/vehicle.js';
import { cam, focusPos, player } from '../gameplay/player.js';
import { peds } from '../gameplay/peds.js';
import { searchRadius, wanted } from '../gameplay/police.js';
import { setVis } from './hud.js';
import { POI } from '../gameplay/interactions.js';
import { mission } from '../gameplay/missions.js';

// ---------------------------------------------------------------- minimap
const MAPCX = 140, MAPW = 2000, MAPPX = 2560, MS = MAPPX / MAPW;
const BIGZ = 760;   // the big map shows z in [-BIGZ, BIGZ] (a wide crop of the square map canvas)
const mapX = x => (x - MAPCX + MAPW / 2) * MS, mapZ = z => (z + MAPW / 2) * MS;
const mapCanvas = document.createElement('canvas'); mapCanvas.width = mapCanvas.height = MAPPX;
function buildMapCanvas() {
  const g = mapCanvas.getContext('2d'), w = x => (x + MAPW / 2) * MS;
  g.fillStyle = '#1b4660'; g.fillRect(0, 0, MAPPX, MAPPX); g.save(); g.translate(-MAPCX * MS, 0);
  hooks.drawMainlandOnMap(g, w);
  g.fillStyle = '#8d929b'; g.fillRect(w(-HALF - 8), w(-HALF - 8), (HALF * 2 + 16) * MS, (HALF * 2 + 16) * MS);
  for (const col of blocks) for (const b of col) {
    g.fillStyle = b.type === 'park' ? '#3f6e3c' : b.type === 'lot' ? '#55585f' : '#3b3f48';
    g.fillRect(w(b.cx - BLOCK / 2), w(b.cz - BLOCK / 2), BLOCK * MS, BLOCK * MS);
    g.fillStyle = '#2a2d34';
    for (const a of b.boxes) g.fillRect(w(a.minX), w(a.minZ), (a.maxX - a.minX) * MS, (a.maxZ - a.minZ) * MS);
    if (b.special === 'hospital') { g.fillStyle = '#ff4d4d'; g.fillRect(w(b.cx) - 6, w(b.cz) - 2, 12, 4); g.fillRect(w(b.cx) - 2, w(b.cz) - 6, 4, 12); }
    if (b.special === 'police') { g.fillStyle = '#4d8bff'; g.beginPath(); g.arc(w(b.cx), w(b.cz), 5, 0, 7); g.fill(); }
  }
  g.restore();
}
function drawMinimap() {
  const c = $('minimap'), g = c.getContext('2d'), S = c.width, R = S / 2, f = focusPos();
  const sp = player.car ? player.car.speed : 0;
  const ppm = player.plane ? lerp(1.5, 0.55, clamp(player.plane.speed / 80, 0, 1)) : player.car ? lerp(2.4, 1.25, clamp(sp / 45, 0, 1)) : 2.7;
  const th = -Math.PI / 2 - Math.atan2(Math.cos(cam.yaw), Math.sin(cam.yaw)), co = Math.cos(th), si = Math.sin(th);
  g.clearRect(0, 0, S, S); g.save();
  g.beginPath(); g.arc(R, R, R, 0, Math.PI * 2); g.clip();
  g.fillStyle = '#1b4660'; g.fillRect(0, 0, S, S);
  g.save(); g.translate(R, R); g.rotate(th); g.scale(ppm / MS, ppm / MS); g.translate(-(f.x - MAPCX + MAPW / 2) * MS, -(f.z + MAPW / 2) * MS);
  g.drawImage(mapCanvas, 0, 0); g.restore();
  const toS = (x, z) => { const dx = (x - f.x) * ppm, dz = (z - f.z) * ppm; return [R + dx * co - dz * si, R + dx * si + dz * co]; };
  drawTurfOverlay(g, toS, 1, false); drawSearchZone(g, toS, ppm);
  const blip = (x, z, color, edge, size = 9, label) => {
    let [bx, by] = toS(x, z); const dx = bx - R, dy = by - R, L = Math.hypot(dx, dy);
    if (L > R - size - 2) { if (!edge) return; bx = R + dx / L * (R - size - 2); by = R + dy / L * (R - size - 2); }
    g.fillStyle = color; g.strokeStyle = '#000'; g.lineWidth = 3;
    g.beginPath(); g.arc(bx, by, size, 0, Math.PI * 2); g.fill(); g.stroke();
    if (label) { g.fillStyle = '#000'; g.font = `bold ${size * 1.3}px Rajdhani, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(label, bx, by + 1); }
  };
  if (hooks.gps.path.length > 1) {
    g.save(); g.strokeStyle = hooks.gps.color; g.globalAlpha = 0.85; g.lineWidth = 9; g.lineCap = g.lineJoin = 'round'; g.beginPath();
    hooks.gps.path.forEach(([x, z], i) => { const [sx, sy] = toS(x, z); if (i) g.lineTo(sx, sy); else g.moveTo(sx, sy); }); g.stroke(); g.restore();
  }
  if (hooks.waypoint) blip(hooks.waypoint.x, hooks.waypoint.z, '#c38bff', true, 10, 'W');
  for (const o of POI) { if ((o.type === 'job' && mission) || o.hidden) continue; blip(o.pos.x, o.pos.z, '#' + o.color.toString(16).padStart(6, '0'), o.type === 'job', 11, o.icon); }
  for (const r of hooks.RAMPS) if (!player.stunts.includes(r.id)) blip(r.ex, r.ez, '#ffd23d', false, 8, 'J');
  if (wanted.stars > 0) {
    const ph = Math.floor(game.elapsed * 4) % 2;
    for (const v of vehicles) if (v.t.police && !v.dead && v.siren) blip(v.pos.x, v.pos.z, ph ? '#ff3030' : '#3060ff', false, 7);
    for (const p of peds) if (p.kind === 'cop' && p.alive) blip(p.pos.x, p.pos.z, ph ? '#3060ff' : '#ff3030', false, 5);
    if (hooks.heli.obj && !hooks.heli.dead) blip(hooks.heli.pos.x, hooks.heli.pos.z, ph ? '#ff3030' : '#3060ff', true, 10, 'H');
  }
  if (mission) for (const b of mission.blips) blip(b.x, b.z, b.color, b.edge, b.small ? 6 : 10);
  // player arrow
  const h = player.car ? player.car.heading : player.heading, hx = Math.sin(h), hz = Math.cos(h);
  const ax = hx * co - hz * si, ay = hx * si + hz * co, px = -ay, py = ax;
  g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(R + ax * 16, R + ay * 16); g.lineTo(R - ax * 10 + px * 10, R - ay * 10 + py * 10); g.lineTo(R - ax * 5, R - ay * 5); g.lineTo(R - ax * 10 - px * 10, R - ay * 10 - py * 10); g.closePath(); g.fill(); g.stroke();
  g.restore();
  g.strokeStyle = wanted.stars > 0 ? (Math.floor(game.elapsed * 4) % 2 ? 'rgba(255,40,40,.9)' : 'rgba(50,90,255,.9)') : 'rgba(0,0,0,.5)'; g.lineWidth = 6;
  g.beginPath(); g.arc(R, R, R - 3, 0, Math.PI * 2); g.stroke();
}
function openMap() {
  if (game.state !== 'play') return;
  game.state = 'map'; if (isLocked()) { game.ignoreUnlock = true; document.exitPointerLock(); }
  setEngine(false); if (AC) setSiren(0); setHorn(false); setVis('touchUI', false);
  sizeBigMap(); $('bigmap').classList.remove('hidden');
  $('mapHint').textContent = touchMode ? 'Tap the map to set a waypoint · tap it again to clear' : 'Click the map to set a waypoint · click it again to clear · M / Esc to close';
  hooks.gps.t = 0; hooks.updateGPS(0); SFX.ui();
}
function closeMap() { $('bigmap').classList.add('hidden'); if (game.state === 'map') { game.state = 'play'; setVis('touchUI', touchMode); lockPointer(); } }
function sizeBigMap() {
  const c = $('bigmapC'), ar = MAPW / (BIGZ * 2), dpr = Math.min(2, devicePixelRatio || 1);
  let w = Math.floor(innerWidth * 0.94), h = Math.floor(w / ar); if (h > innerHeight - 140) { h = Math.max(150, innerHeight - 140); w = Math.floor(h * ar); }
  c.style.width = w + 'px'; c.style.height = h + 'px'; c.width = Math.floor(w * dpr); c.height = Math.floor(h * dpr);
}
function mapInput() { const gp = pollGamepad(); if (pressed.KeyM || pressed.Escape || (gp && (gpPressed[1] || gpPressed[8]))) closeMap(); for (const k in pressed) delete pressed[k]; }
$('bigmapC').addEventListener('pointerdown', e => {
  const r = e.currentTarget.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width * MAPW - MAPW / 2 + MAPCX, z = (e.clientY - r.top) / r.height * BIGZ * 2 - BIGZ;
  if ((Math.abs(x) > LIMIT || Math.abs(z) > LIMIT) && !hooks.isLand(x, z)) return;
  if (hooks.waypoint && dist2(x, z, hooks.waypoint.x, hooks.waypoint.z) < 28 * 28) { hooks.clearWaypoint(); SFX.ui(); }
  else { hooks.setWaypoint(x, z); SFX.beep(true); hooks.gps.t = 0; hooks.updateGPS(0); }
});
function drawBigMap() {
  const c = $('bigmapC'), g = c.getContext('2d'), S = c.width, k = S / MAPW, W = x => (x + MAPW / 2) * k;
  g.drawImage(mapCanvas, 0, mapZ(-BIGZ), MAPPX, BIGZ * 2 * MS, 0, 0, c.width, c.height); g.save(); g.translate(-MAPCX * k, -(MAPW / 2 - BIGZ) * k);
  drawTurfOverlay(g, (x, z) => [W(x), W(z)], S / 1000, true); drawSearchZone(g, (x, z) => [W(x), W(z)], k);
  if (hooks.gps.path.length > 1) { g.save(); g.strokeStyle = hooks.gps.color; g.globalAlpha = 0.9; g.lineWidth = Math.max(3, S / 170); g.lineCap = g.lineJoin = 'round'; g.beginPath(); hooks.gps.path.forEach(([x, z], i) => i ? g.lineTo(W(x), W(z)) : g.moveTo(W(x), W(z))); g.stroke(); g.restore(); }
  const r = Math.max(7, S / 85);
  const dot = (x, z, col, lab, rad = r) => { g.fillStyle = col; g.strokeStyle = '#000'; g.lineWidth = 2; g.beginPath(); g.arc(W(x), W(z), rad, 0, 7); g.fill(); g.stroke(); if (lab) { g.fillStyle = '#000'; g.font = `bold ${rad * 1.25}px Rajdhani, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(lab, W(x), W(z) + 1); } };
  for (const ch of hooks.chips) if (ch.got) dot(ch.x, ch.z, '#ff6fb5', null, r * 0.35);
  for (const o of POI) { if ((o.type === 'job' && mission) || o.hidden) continue; dot(o.pos.x, o.pos.z, '#' + o.color.toString(16).padStart(6, '0'), o.icon); }
  for (const t of hooks.TAGS) dot(t.x, t.z, t.owner === 'player' ? '#22e4ff' : hooks.GANGS[t.gang].css, null, r * 0.42);
  for (const r of hooks.RAMPS) dot(r.ex, r.ez, player.stunts.includes(r.id) ? '#59616b' : '#ffd23d', 'J');
  if (mission) for (const b of mission.blips) dot(b.x, b.z, b.color, null, b.small ? r * 0.55 : r);
  if (hooks.waypoint) dot(hooks.waypoint.x, hooks.waypoint.z, '#c38bff', 'W');
  const f = focusPos(), h = player.car ? player.car.heading : player.heading, ax = Math.sin(h), ay = Math.cos(h), px = -ay, py = ax, X = W(f.x), Y = W(f.z), s2 = r * 1.7;
  g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(X + ax * s2, Y + ay * s2); g.lineTo(X - ax * s2 * 0.6 + px * s2 * 0.6, Y - ay * s2 * 0.6 + py * s2 * 0.6); g.lineTo(X - ax * s2 * 0.3, Y - ay * s2 * 0.3); g.lineTo(X - ax * s2 * 0.6 - px * s2 * 0.6, Y - ay * s2 * 0.6 - py * s2 * 0.6); g.closePath(); g.fill(); g.stroke();
  g.restore();
  g.fillStyle = 'rgba(255,255,255,.85)'; g.font = `bold ${Math.round(r * 1.4)}px Anton, Impact, sans-serif`; g.textAlign = 'left'; g.textBaseline = 'top';
  g.fillText(`EON CITY  ·  ${hooks.completion()}% COMPLETE  ·  CHIPS ${hooks.chipsGot()}/${hooks.CHIP_TOTAL}`, r, r);
}
// ---------------------------------------------------------------- map overlays
function drawTurfOverlay(g, toXY, scale, big) {
  for (const gid of hooks.GANG_IDS) {
    const [i0, i1, j0, j1] = hooks.GANGS[gid].area, held = hooks.turfHeld(gid);
    const x0 = blockC(i0) - CELL / 2, x1 = blockC(i1) + CELL / 2, z0 = blockC(j0) - CELL / 2, z1 = blockC(j1) + CELL / 2;
    const pts = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => toXY(x, z));
    g.beginPath(); pts.forEach(([x, y], k) => k ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath();
    g.fillStyle = held ? 'rgba(34,228,255,.13)' : hexA(hooks.GANGS[gid].color, big ? 0.16 : 0.12); g.fill();
    g.strokeStyle = held ? 'rgba(34,228,255,.6)' : hexA(hooks.GANGS[gid].color, 0.55); g.lineWidth = big ? Math.max(1.5, scale * 2.5) : 1.5; g.setLineDash(big ? [scale * 8, scale * 6] : [5, 4]); g.stroke(); g.setLineDash([]);
    if (big) {
      const [cx, cy] = toXY((x0 + x1) / 2, (z0 + z1) / 2);
      g.font = `800 ${Math.max(11, scale * 22)}px Inter, sans-serif`; g.textAlign = 'center'; g.fillStyle = held ? '#22e4ff' : hooks.GANGS[gid].css; g.globalAlpha = 0.85;
      g.fillText(held ? 'EON CREW' : hooks.GANGS[gid].name.toUpperCase(), cx, cy); g.globalAlpha = 1;
    }
  }
}
const hexA = (c, a) => `rgba(${c >> 16 & 255},${c >> 8 & 255},${c & 255},${a})`;
function drawSearchZone(g, toXY, ppm) {
  if (!(wanted.stars > 0 && !wanted.seen && wanted.lastSeen)) return;
  const [x, y] = toXY(wanted.lastSeen.x, wanted.lastSeen.z), r = searchRadius() * ppm, ph = Math.floor(game.elapsed * 2) % 2;
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = ph ? 'rgba(255,60,60,.16)' : 'rgba(60,110,255,.16)'; g.fill();
  g.strokeStyle = ph ? 'rgba(255,80,80,.6)' : 'rgba(80,130,255,.6)'; g.lineWidth = 2; g.stroke();
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get closeMap() { return closeMap; }, get drawMinimap() { return drawMinimap; }, get openMap() { return openMap; } });

export { BIGZ, MAPCX, MAPW, MS, buildMapCanvas, closeMap, drawBigMap, mapCanvas, mapInput, mapX, mapZ, openMap };

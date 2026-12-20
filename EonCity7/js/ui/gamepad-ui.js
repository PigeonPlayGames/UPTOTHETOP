// ui/gamepad-ui.js — gamepad menu navigation and map cursor
// Code moved verbatim from the single-file EonCity.html (former section 10_polish)
import { hooks, defineHooks } from '../core/hooks.js';
import { $, clamp, dist2 } from '../core/utils.js';
import { game } from '../core/state.js';
import { dz, gamepadActive, gpPressed, pollGamepad } from '../core/input.js';
import { SFX } from '../audio/sfx.js';
import { focusPos } from '../gameplay/player.js';
import { hc, toast } from './hud.js';
import { resumeGame } from './menus.js';
import { BIGZ, MAPCX, MAPW } from './map.js';
import { closeSlots } from '../gameplay/saves.js';
import { clearWaypoint, gps, setWaypoint, updateGPS, waypoint } from './gps.js';
import { closePhone } from '../gameplay/phone.js';
// =====================================================================
//  POLISH — controller menus & map cursor, settings, rain & thunder,
//  police helicopter, automatic resolution scaling
// =====================================================================

// ---------------------------------------------------------------- controller: menus
const NAV_SEL = 'button:not([disabled]), .slot, .item, a.backlink';
let navEl = null, navIdx = 0, navHeld = 0, navRep = 0;
function onPadActive() {
  $('padHint').classList.remove('hidden');
  if (game.state === 'play') toast('🎮 Controller ready.', 2);
  hc.cross = null;
}
addEventListener('gamepadconnected', () => { $('padHint').classList.remove('hidden'); });
function navRoot() {
  const vis = id => !$(id).classList.contains('hidden');
  if (vis('rotate')) return $('rotate');
  if (vis('controls')) return $('controls');
  if (vis('settings')) return $('settings');
  if (vis('slots')) return $('slots');
  const st = game.state;
  if (st === 'phone') return $('phone'); if (st === 'pause') return $('pause'); if (st === 'menu') return $('menu');
  return null;
}
function navBack(root) {
  const id = root.id;
  if (id === 'controls' || id === 'settings') root.classList.add('hidden');
  else if (id === 'slots') closeSlots();
  else if (id === 'phone') closePhone();
  else if (id === 'pause') resumeGame();
  else if (id === 'rotate') $('bRotateOk').click();
}
function gamepadUI(dt) {
  const gp = pollGamepad(), root = navRoot();
  if (!root || !gp) { if (navEl) { navEl.classList.remove('gpf'); navEl = null; } return; }
  if (gamepadActive && (gpPressed[1] || (gpPressed[9] && root.id === 'pause'))) { navBack(root); return; }
  const items = [...root.querySelectorAll(NAV_SEL)].filter(e => e.offsetParent !== null && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden');
  if (!items.length) return;
  if (navEl && !items.includes(navEl)) { navEl.classList.remove('gpf'); navEl = items[Math.min(navIdx, items.length - 1)]; navEl.classList.add('gpf'); }
  let dir = 0;
  if (gpPressed[13] || gpPressed[15]) dir = 1; else if (gpPressed[12] || gpPressed[14]) dir = -1;
  const y = dz(gp.axes[1] || 0), x = dz(gp.axes[0] || 0), sv = Math.abs(y) > 0.5 ? Math.sign(y) : Math.abs(x) > 0.6 ? Math.sign(x) : 0;
  if (sv) { navHeld -= dt; if (navHeld <= 0) { dir = sv; navHeld = navRep ? 0.15 : 0.32; navRep = 1; } } else { navHeld = 0; navRep = 0; }
  if (!gamepadActive) return;
  if (!navEl) { navIdx = 0; navEl = items[0]; navEl.classList.add('gpf'); }
  else if (dir) {
    navEl.classList.remove('gpf'); navIdx = (items.indexOf(navEl) + dir + items.length) % items.length;
    navEl = items[navIdx]; navEl.classList.add('gpf'); navEl.scrollIntoView({ block: 'nearest' }); SFX.click();
  }
  if (gpPressed[0] && navEl) { navIdx = items.indexOf(navEl); navEl.click(); }
}
// ---------------------------------------------------------------- controller: big-map cursor
const mapCursor = { x: 0, z: 0, on: false };
function mapPadInput(dt) {
  const gp = pollGamepad(); if (!gp) return;
  const x = dz(gp.axes[0] || 0), y = dz(gp.axes[1] || 0);
  if (x || y || !mapCursor.on) { if (!mapCursor.on) { const f = focusPos(); mapCursor.x = f.x; mapCursor.z = f.z; } mapCursor.on = true; }
  mapCursor.x = clamp(mapCursor.x + x * dt * 260, MAPCX - MAPW / 2, MAPCX + MAPW / 2); mapCursor.z = clamp(mapCursor.z + y * dt * 260, -BIGZ, BIGZ);
  if (gpPressed[0]) {
    if (waypoint && dist2(mapCursor.x, mapCursor.z, waypoint.x, waypoint.z) < 28 * 28) { clearWaypoint(); SFX.ui(); }
    else { setWaypoint(mapCursor.x, mapCursor.z); SFX.beep(true); gps.t = 0; updateGPS(0); }
  }
  if (gpPressed[2]) { clearWaypoint(); SFX.ui(); }
}
function drawMapCursor() {
  if (!mapCursor.on || !gamepadActive) return;
  const c = $('bigmapC'), g = c.getContext('2d'), S = c.width, k = S / MAPW, X = (mapCursor.x - MAPCX + MAPW / 2) * k, Y = (mapCursor.z + BIGZ) * k, r = S / 40;
  g.strokeStyle = '#fff'; g.lineWidth = Math.max(2, S / 300);
  g.beginPath(); g.arc(X, Y, r, 0, Math.PI * 2); g.moveTo(X - r * 1.6, Y); g.lineTo(X - r * 0.5, Y); g.moveTo(X + r * 0.5, Y); g.lineTo(X + r * 1.6, Y); g.moveTo(X, Y - r * 1.6); g.lineTo(X, Y - r * 0.5); g.moveTo(X, Y + r * 0.5); g.lineTo(X, Y + r * 1.6); g.stroke();
}

// setters: other modules cannot assign to an imported variable
function setNavEl(v) { return (navEl = v); }

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get onPadActive() { return onPadActive; } });

export { drawMapCursor, gamepadUI, mapCursor, mapPadInput, navEl, setNavEl };

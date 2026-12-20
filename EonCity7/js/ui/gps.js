// ui/gps.js — waypoints and GPS route
// Code moved verbatim from the single-file EonCity.html (former section 06_extras)
import { hooks, defineHooks } from '../core/hooks.js';
import { clamp, dist2 } from '../core/utils.js';
import { SFX } from '../audio/sfx.js';
import { CELL, N, cellOf, nodeOf } from '../world/grid.js';
import { makeMarker } from '../core/particles.js';
import { DIRS, bfsField, nodeX } from '../world/navigation.js';
import { cam, focusPos, player } from '../gameplay/player.js';
import { toast } from './hud.js';
import { mission } from '../gameplay/missions.js';

// ---------------------------------------------------------------- waypoint, GPS route, full map
let waypoint = null, wpMarker = null;
const gps = { path: [], color: '#c38bff', t: 0 };
function setWaypoint(x, z) {
  waypoint = { x, z };
  if (!wpMarker) { wpMarker = makeMarker(0xc38bff, 1.3, 70, false); wpMarker.children[0].material.opacity = 0.2; }
  wpMarker.visible = true; wpMarker.position.set(x, 0, z); gps.t = 0;
}
function clearWaypoint() { waypoint = null; if (wpMarker) wpMarker.visible = false; gps.t = 0; gps.path = []; }
function gpsTarget() {
  if (mission && mission.blips) { const b = mission.blips.find(b => b.edge); if (b) return b; }
  if (waypoint) return { x: waypoint.x, z: waypoint.z, color: '#c38bff' };
  return null;
}
function updateGPS(dt) {
  const f = focusPos();
  if (waypoint && dist2(f.x, f.z, waypoint.x, waypoint.z) < 16 * 16) { clearWaypoint(); toast('You have reached your destination.', 2); SFX.beep(true); }
  gps.t -= dt; if (gps.t > 0) return; gps.t = 0.4;
  const tg = gpsTarget(); if (!tg) { gps.path = []; return; }
  gps.color = tg.color;
  if (dist2(f.x, f.z, tg.x, tg.z) < 45 * 45) { gps.path = [[f.x, f.z], [tg.x, tg.z]]; return; }
  const go = hooks.gpsOuter(f, tg);
  if (go && !go.from && go.to === tg) { gps.path = [[f.x, f.z], [tg.x, tg.z]]; return; }
  if (go) { const sub = gpsGrid(go.from || f, go.to); gps.path = go.pre.concat(sub).concat(go.post); return; }
  gps.path = gpsGrid(f, tg);
}
function gpsGrid(f, tg) {
  const F = bfsField(nodeOf(tg.x), nodeOf(tg.z)), idx = (i, j) => F[i * (N + 1) + j];
  const ci = clamp(cellOf(f.x), 0, N - 1), cj = clamp(cellOf(f.z), 0, N - 1);
  const h = player.car ? player.car.heading : cam.yaw, hx = Math.sin(h), hz = Math.cos(h);
  let cur = null, bs = 1e9;
  for (const [a, b] of [[ci, cj], [ci + 1, cj], [ci, cj + 1], [ci + 1, cj + 1]]) {
    const nx = nodeX(a), nz = nodeX(b), d = Math.hypot(nx - f.x, nz - f.z);
    const sc = idx(a, b) * CELL + d + (((nx - f.x) * hx + (nz - f.z) * hz) < 0 && player.car ? 30 : 0);
    if (sc < bs) { bs = sc; cur = [a, b]; }
  }
  const path = [[f.x, f.z], [nodeX(cur[0]), nodeX(cur[1])]];
  for (let guard = 0; idx(cur[0], cur[1]) > 0 && guard < 40; guard++) {
    let nb = null, nv = idx(cur[0], cur[1]);
    for (const [dx, dz] of DIRS) { const a = cur[0] + dx, b = cur[1] + dz; if (a < 0 || b < 0 || a > N || b > N) continue; if (idx(a, b) < nv) { nv = idx(a, b); nb = [a, b]; } }
    if (!nb) break; cur = nb; path.push([nodeX(cur[0]), nodeX(cur[1])]);
  }
  // skip the last junction if the target is closer to the one before it
  if (path.length > 3) { const a = path[path.length - 2], b = path[path.length - 1]; if (dist2(a[0], a[1], tg.x, tg.z) < dist2(b[0], b[1], tg.x, tg.z) && (a[0] === tg.x || a[1] === tg.z || Math.abs(a[0] - tg.x) < 12 || Math.abs(a[1] - tg.z) < 12)) path.pop(); }
  path.push([tg.x, tg.z]); return path;
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get clearWaypoint() { return clearWaypoint; }, get gps() { return gps; }, get setWaypoint() { return setWaypoint; }, get updateGPS() { return updateGPS; }, get waypoint() { return waypoint; } });

export { clearWaypoint, gps, setWaypoint, updateGPS, waypoint };

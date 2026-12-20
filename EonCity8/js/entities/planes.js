// entities/planes.js — planes: models, flight model, parachute, plane audio
// Code moved verbatim from the single-file EonCity.html (former section 20_airport)
import * as THREE from 'three';
import { hooks, defineHooks } from '../core/hooks.js';
import { $, V3, angDiff, clamp, dist2, lerp, rand, smooth } from '../core/utils.js';
import { settings } from '../core/settings.js';
import { game } from '../core/state.js';
import { camera, scene } from '../core/renderer.js';
import { I, dz, gamepadActive, keys, touch, touchMode } from '../core/input.js';
import { AC, noiseBuf, sfxBus } from '../audio/audio-core.js';
import { SFX } from '../audio/sfx.js';
import { STATIONS, radio, setRadio } from '../audio/radio.js';
import { HALF, allBoxes, worldGroup } from '../world/grid.js';
import { signTex } from '../world/textures.js';
import { mergeGeos } from '../world/batches.js';
import { collideCircle, groundAt } from '../world/city.js';
import { fxExplosion, smoke } from '../core/particles.js';
import { vehicles, wreckMat } from './vehicle.js';
import { cam, camShake, damagePlayer, keyName, lerpAngle, player } from '../gameplay/player.js';
import { onExplosion, setStars, wanted } from '../gameplay/police.js';
import { hc, setText, showRadio, toast } from '../ui/hud.js';
import { _cd, _cf, _ct } from '../gameplay/camera.js';
import { surfaceAt } from '../world/interiors.js';
import { ISL } from '../world/island.js';
import { ML, inCity, sqd } from '../world/mainland.js';
import { shadeGeo } from '../world/trees.js';
import { AP, apDist, apTex, onPavement } from '../world/airport.js';

// ---------------------------------------------------------------- plane types
const PLANE_TYPES = {
  skipper: { name: 'Eon Skipper', len: 8.4, r: 0.75, span: 11, gear: 1.25, thrust: 7.5, vmax: 58, stall: 21, rotate: 23, roll: 1.9, pitch: 1.0, turn: 0.95, yaw: 0.5, prop: true, fixedGear: true, camD: 13 },
  jet: { name: 'Eon Jetstar', len: 15.5, r: 1.05, span: 13.4, gear: 1.45, thrust: 10, vmax: 90, stall: 33, rotate: 36, roll: 2.2, pitch: 0.85, turn: 0.78, yaw: 0.35, jet: true, camD: 21 },
  liner: { name: 'Eon Air 320', len: 37, r: 2.0, span: 34, gear: 2.6, thrust: 6.4, vmax: 80, stall: 38, rotate: 42, roll: 0.95, pitch: 0.5, turn: 0.45, yaw: 0.2, jet: true, camD: 46 },
};
for (const k in PLANE_TYPES) { const T = PLANE_TYPES[k]; T.drag = T.thrust / (T.vmax * T.vmax); }
// ---------------------------------------------------------------- model helpers
function fuselageGeo(len, r, nose, tail, rise, livery) {
  const pts = [], N = 30, zn = len / 2 - nose, zt = -len / 2 + tail;
  for (let i = 0; i <= N; i++) {
    const z = -len / 2 + i / N * len; let rr = r;
    if (z > zn) { const t = (z - zn) / nose; rr = r * Math.sqrt(Math.max(0, 1 - t * t * t)); }
    else if (z < zt) { const t = (zt - z) / tail; rr = r * lerp(1, 0.16, Math.pow(t, 1.2)); }
    pts.push(new THREE.Vector2(Math.max(rr, 0.004), z));
  }
  const g = new THREE.LatheGeometry(pts, 18).rotateX(Math.PI / 2), p = g.attributes.position;
  const riseAt = z => z < zt ? rise * Math.pow((zt - z) / tail, 1.4) : 0;
  for (let k = 0; k < p.count; k++) { const z = p.getZ(k); p.setY(k, p.getY(k) * 1.04 + riseAt(z)); }
  g.computeVertexNormals();
  const out = shadeGeo(g, (x, y, z) => {
    const yr = (y - riseAt(z)) / r;
    if (z > zn + nose * 0.18 && yr > 0.12 && yr < 0.62 && Math.abs(x) > r * 0.25) return [0.02, 0.025, 0.035];   // cockpit glazing
    if (yr < -0.42) return livery.belly;
    if (Math.abs(yr + 0.05) < 0.11) return livery.stripe;
    if (Math.abs(yr + 0.24) < 0.05) return livery.stripe2 || livery.stripe;
    return livery.top;
  });
  out.userData.riseAt = riseAt; return out;
}
function wingGeo(span, rootC, tipC, sweep, thick, dihedral = 0) {
  const S = span / 2, sh = new THREE.Shape();
  sh.moveTo(-S, rootC / 2 - sweep); sh.lineTo(0, rootC / 2); sh.lineTo(S, rootC / 2 - sweep); sh.lineTo(S, rootC / 2 - sweep - tipC); sh.lineTo(0, -rootC / 2); sh.lineTo(-S, rootC / 2 - sweep - tipC); sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, thick / 2, 0), p = g.attributes.position;
  for (let k = 0; k < p.count; k++) p.setY(k, p.getY(k) + Math.abs(p.getX(k)) * dihedral);
  g.computeVertexNormals(); return g;
}
function finGeo(h, rootC, tipC, sweep, thick) {
  const sh = new THREE.Shape(); sh.moveTo(rootC / 2, 0); sh.lineTo(rootC / 2 - sweep, h); sh.lineTo(rootC / 2 - sweep - tipC, h); sh.lineTo(-rootC / 2, 0); sh.closePath();
  return new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(thick / 2, 0, 0);
}
const PM = {
  glass: new THREE.MeshStandardMaterial({ color: 0x0b0f16, roughness: 0.15, metalness: 0.6 }),
  metal: new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.45, metalness: 0.7 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.6, metalness: 0.3 }),
  tyre: new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 }),
  red: new THREE.MeshBasicMaterial({ color: 0xff2a2a, toneMapped: false }), green: new THREE.MeshBasicMaterial({ color: 0x2aff5a, toneMapped: false }),
  white: new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
  cabin: new THREE.MeshBasicMaterial({ color: 0x1a1d24 }),
  body: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.25 }),
};
const lc = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
function wheel(r, w) { return new THREE.CylinderGeometry(r, r, w, 12).rotateZ(Math.PI / 2); }
function navLights(g, T, tipY, tipZ) {
  const s = new THREE.SphereGeometry(Math.max(0.12, T.span * 0.008), 6, 4), L = new THREE.Mesh(s, PM.red), R = new THREE.Mesh(s, PM.green);
  L.position.set(T.span / 2, tipY, tipZ); R.position.set(-T.span / 2, tipY, tipZ); g.add(L, R);   // +x is the left wing (forward = +z)
  const strobe = new THREE.Mesh(s, PM.white); g.add(strobe); const beacon = new THREE.Mesh(s, PM.red); g.add(beacon);
  return { strobe, beacon };
}
function buildPlaneModel(kind, livery) {
  const T = PLANE_TYPES[kind], g = new THREE.Group(), body = PM.body, acc = new THREE.MeshStandardMaterial({ color: livery.accent, roughness: 0.4, metalness: 0.2 });
  const white = new THREE.MeshStandardMaterial({ color: livery.wing || 0xeef1f4, roughness: 0.35, metalness: 0.2 });
  const add = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  const gear = new THREE.Group(); g.add(gear);
  const gw = (x, z, r, w, len) => { const s = new THREE.Mesh(new THREE.BoxGeometry(0.12 * r * 4, len, 0.12 * r * 4), PM.metal); s.position.set(x, -T.gear + r + len / 2, z); gear.add(s); const wm = new THREE.Mesh(wheel(r, w), PM.tyre); wm.position.set(x, -T.gear + r, z); wm.castShadow = true; gear.add(wm); };
  let prop = null, lights;
  if (kind === 'skipper') {
    add(fuselageGeo(8.2, 0.75, 1.5, 3.4, 0.38, livery), body);
    add(wingGeo(11, 1.55, 1.15, 0, 0.16, 0), white, 0, 0.82, 0.55);
    for (const s of [-1, 1]) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.1, 5), PM.metal); st.position.set(s * 1.35, 0.15, 0.5); st.rotation.z = s * 0.92; g.add(st); }
    add(wingGeo(3.6, 1.0, 0.7, 0.25, 0.08), white, 0, 0.42, -3.65);
    add(finGeo(1.45, 1.35, 0.75, 0.55, 0.09), acc, 0, 0.42, -3.55);
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.04, 0.42, 1.05), PM.glass, s * 0.73, 0.38, 0.65);
    add(new THREE.BoxGeometry(5.2, 0.17, 0.25), acc, 0, 0.83, 1.22).scale.set(2.08, 1, 1);
    prop = new THREE.Group(); prop.position.set(0, 0, 4.15); g.add(prop);
    prop.add(new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.5, 10).rotateX(Math.PI / 2), acc));
    for (const s of [0, Math.PI]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.95, 0.04).translate(0, 0.5, 0), PM.dark); b.rotation.z = s; prop.add(b); }
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.0, 20), new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0, depthWrite: false })); disc.position.z = 0.05; g.add(disc); disc.position.copy(prop.position); disc.position.z += 0.03; g.userData.disc = disc;
    gw(1.05, 0.2, 0.3, 0.18, 0.75); gw(-1.05, 0.2, 0.3, 0.18, 0.75); gw(0, 3.0, 0.24, 0.14, 0.9);
    lights = navLights(g, T, 0.9, 0.3); lights.strobe.position.set(0, 1.9, -4.4); lights.beacon.position.set(0, 0.85, -1.2);
  } else if (kind === 'jet') {
    add(fuselageGeo(15.5, 1.05, 3.3, 4.6, 0.55, livery), body);
    add(wingGeo(13.4, 3.2, 1.1, 2.3, 0.22, 0.07), white, 0, -0.55, 0.4);
    for (const s of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.5, 0.42, 2.9, 14).rotateX(Math.PI / 2), white, s * 1.75, 0.5, -4.1);
      add(new THREE.CircleGeometry(0.42, 14), PM.dark, s * 1.75, 0.5, -2.64);
      add(new THREE.BoxGeometry(0.75, 0.16, 1.2), white, s * 1.15, 0.45, -4.0);
    }
    add(finGeo(2.7, 2.7, 1.7, 1.9, 0.18), acc, 0, 0.75, -5.6);
    add(wingGeo(5.2, 1.5, 0.9, 0.8, 0.12), acc, 0, 3.4, -6.9);
    for (let k = 0; k < 5; k++) for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.04, 0.32, 0.42), PM.cabin, s * 1.06, 0.32, 2.2 - k * 1.05);
    gw(1.6, -0.4, 0.34, 0.25, 0.8); gw(-1.6, -0.4, 0.34, 0.25, 0.8); gw(0, 5.4, 0.26, 0.18, 0.95);
    lights = navLights(g, T, -0.07, -0.9); lights.strobe.position.set(0, 3.6, -7.4); lights.beacon.position.set(0, -1.05, 0);
  } else {
    add(fuselageGeo(37, 2.0, 4.8, 9.5, 1.3, livery), body);
    add(wingGeo(34, 7.2, 1.8, 6.8, 0.42, 0.085), white, 0, -1.15, 1.4);
    for (const s of [-1, 1]) {
      add(new THREE.CylinderGeometry(1.05, 0.9, 4.2, 18).rotateX(Math.PI / 2), white, s * 6.3, -2.25, 4.1);
      add(new THREE.CircleGeometry(0.95, 18), PM.dark, s * 6.3, -2.25, 6.21);
      add(new THREE.BoxGeometry(0.3, 1.0, 3.2), white, s * 6.3, -1.4, 3.2);
    }
    add(finGeo(6.6, 5.6, 2.1, 4.6, 0.32), acc, 0, 1.6, -14.6);
    add(wingGeo(12.5, 3.6, 1.4, 3.0, 0.2, 0.05), white, 0, 1.4, -15.5);
    for (let k = 0; k < 30; k++) for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.05, 0.42, 0.3), PM.cabin, s * 2.05, 0.62, 12.2 - k * 0.82);
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.05, 1.7, 0.9), new THREE.MeshStandardMaterial({ color: livery.accent, roughness: 0.4 }), s * 2.06, 0.15, 14.3);
    const sm = new THREE.MeshBasicMaterial({ map: signTex('EON AIR', 'rgba(0,0,0,0)', '#123a4a', 1024, 180), transparent: true, depthWrite: false, toneMapped: true });
    for (const s of [-1, 1]) { const t = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.6), sm); t.position.set(s * 2.12, 1.15, 3); t.rotation.y = s * Math.PI / 2; g.add(t); }
    gw(3.0, -1.0, 0.6, 0.5, 1.6); gw(-3.0, -1.0, 0.6, 0.5, 1.6); gw(0, 13.5, 0.45, 0.35, 1.7);
    lights = navLights(g, T, -0.2, -3.6); lights.strobe.position.set(0, 8.3, -17.2); lights.beacon.position.set(0, 2.15, 0);
  }
  // merge the static parts per material (fewer draw calls)
  const groups = new Map(), keep = new Set([lights.strobe, lights.beacon]);
  for (const o of g.children.slice()) {
    if (!o.isMesh || keep.has(o) || o.material.transparent || o === g.userData.disc) continue;
    o.updateMatrix(); const geo = o.geometry.clone().applyMatrix4(o.matrix); if (geo.attributes.uv) geo.deleteAttribute('uv');
    if (!groups.has(o.material)) groups.set(o.material, []); groups.get(o.material).push(geo); g.remove(o);
  }
  for (const [mat, list] of groups) {
    const withCol = list.every(x => x.attributes.color);
    if (!withCol) list.forEach(x => { if (x.attributes.color) x.deleteAttribute('color'); });
    const m = new THREE.Mesh(mergeGeos(list), mat); m.castShadow = true; g.add(m);
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.userData.mat = o.material; } });
  return { g, gear, prop, lights };
}
const LIVERIES = {
  skipper: [{ top: lc(0xf2f4f6), belly: lc(0xc9ced4), stripe: lc(0xe0392b), stripe2: lc(0x1d3b6a), accent: 0xe0392b }, { top: lc(0xf6efe2), belly: lc(0xc9c2b4), stripe: lc(0x1f7a8c), accent: 0x1f7a8c, wing: 0xf6efe2 }],
  jet: [{ top: lc(0xf4f5f7), belly: lc(0x3a3f4a), stripe: lc(0xc8a24a), accent: 0x23262e, wing: 0xe6e8ec }],
  liner: [{ top: lc(0xf4f6f8), belly: lc(0xb8c0c8), stripe: lc(0x22b8d8), stripe2: lc(0xff2e88), accent: 0x1b2a6b }],
};
function makePlane(st) {
  const T = PLANE_TYPES[st.kind], M = buildPlaneModel(st.kind, LIVERIES[st.kind][st.liv || 0]);
  worldGroup.add(M.g);
  const pl = { kind: st.kind, T, ...M, home: st, pos: new V3(st.x, T.gear, st.z), yaw: st.yaw, pitch: 0, roll: 0, speed: 0, throttle: 0, sink: 0, onGround: true, dead: false, stolen: false, pilot: false, wreckT: 0, propA: 0 };
  resetPlane(pl); return pl;
}
function resetPlane(pl) {
  const st = pl.home, T = pl.T;
  pl.pos.set(st.x, groundAt(st.x, st.z) + T.gear, st.z); pl.yaw = st.yaw; pl.pitch = pl.roll = pl.speed = pl.throttle = pl.sink = 0;
  pl.onGround = true; pl.dead = false; pl.sinking = false; pl.pilotless = false; pl.wreckT = 0; pl.g.visible = true; pl.stolen = false; pl.byPlayer = false;
  pl.g.traverse(o => { if (o.isMesh && o.userData.mat) { o.material = o.userData.mat; o.visible = true; } });
  syncPlane(pl, 0);
}
function syncPlane(pl, dt) {
  pl.g.position.copy(pl.pos); pl.g.rotation.set(-pl.pitch, pl.yaw, pl.roll, 'YXZ');
  if (pl.prop) { pl.propA += dt * (pl.dead ? 0 : 8 + pl.throttle * 70 + (pl.pilot || pl.pilotless ? 6 : 0)) * (pl.pilot || pl.pilotless || pl.speed > 1 ? 1 : 0); pl.prop.rotation.z = pl.propA; const d = pl.g.userData.disc; if (d) d.material.opacity = (pl.pilot || pl.pilotless) && !pl.dead ? 0.12 + pl.throttle * 0.1 : 0; }
  if (pl.gear && !pl.T.fixedGear) pl.gear.visible = pl.onGround || pl.dead || (pl.pos.y - Math.max(-0.7, groundAt(pl.pos.x, pl.pos.z))) < 45;
  if (pl.lights) { const t = game.elapsed + pl.home.x * 0.01; pl.lights.strobe.visible = !pl.dead && t % 1.2 < 0.08; pl.lights.beacon.visible = !pl.dead && (pl.pilot || pl.pilotless) && t % 1.0 < 0.5; }
}
// ---------------------------------------------------------------- flight model
const _pf = new V3();
function planeInput() {
  if (game.state !== 'play') return { thr: 0, roll: 0, pitch: 0, yaw: 0, brake: 0 };
  const gp = I.gp, tb = touch.btn;
  const ax = i => gp ? dz(gp.axes[i] || 0) : 0, btn = i => gp && gp.buttons[i] ? gp.buttons[i].value : 0;
  let thr = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0) + btn(7) - btn(6) + (tb.gas ? 1 : 0) - (tb.brake ? 1 : 0);
  let roll = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + ax(0) + touch.mx;
  let pitch = (keys.ArrowDown || keys.Space ? 1 : 0) - (keys.ArrowUp || keys.ShiftLeft ? 1 : 0) + (ax(1) - (touchMode ? touch.my : 0)) * (settings.invertY ? -1 : 1);
  const yaw = (keys.KeyE ? 1 : 0) - (keys.KeyQ ? 1 : 0) + btn(5) - btn(4);
  return { thr: clamp(thr, -1, 1), roll: clamp(roll, -1, 1), pitch: clamp(pitch, -1, 1), yaw: clamp(yaw, -1, 1), brake: keys.KeyS || btn(6) > 0.3 || tb.brake ? 1 : 0 };
}
function planeHitsSolid(pl) {
  const r = pl.T.r * 1.3, y = pl.pos.y, fx = Math.sin(pl.yaw) * Math.cos(pl.pitch), fy = Math.sin(pl.pitch), fz = Math.cos(pl.yaw) * Math.cos(pl.pitch), h = pl.T.len * 0.42;
  for (const k of [-1, 0, 1]) {
    const px = pl.pos.x + fx * h * k, py = y + fy * h * k, pz = pl.pos.z + fz * h * k;
    const test = a => px > a.minX - r && px < a.maxX + r && pz > a.minZ - r && pz < a.maxZ + r && py < a.top + r * 0.4 && py > (a.bottom !== undefined ? a.bottom : -50) - r && !(a.roof && py < 7);
    if (Math.abs(px) < HALF + 60 && Math.abs(pz) < HALF + 60 || apDist(px, pz) < 40 || px > 400) for (const a of allBoxes) if (test(a)) return true;
    for (const a of AP.obst) if (test(a)) return true;
    for (const a of ISL.towers || []) if (test(a)) return true;
    if (ML.turbines) for (const t of ML.turbines) { const q = t.base; if (q && dist2(px, pz, q.x, q.z) < 9 && py < q.y + 56) return true; }
  }
  return false;
}
function stepPlane(pl, dt) {
  const T = pl.T, inp = pl.pilot ? planeInput() : { thr: 0, roll: pl.pilotless ? Math.sin(game.elapsed * 0.3 + pl.home.x) * 0.2 : 0, pitch: pl.pilotless ? -0.15 : 0, yaw: 0, brake: pl.pilotless ? 0 : 1 };
  if (pl.dead) { if (pl.sinking) { pl.pos.y -= dt * 1.2; if (pl.pos.y < -14) pl.g.visible = false; } syncPlane(pl, dt); return; }
  pl.throttle = clamp(pl.throttle + inp.thr * dt * (inp.thr > 0 ? 0.45 : 0.7), 0, 1);
  const ceil = smooth(720, 480, pl.pos.y), thrust = T.thrust * pl.throttle * ceil;
  const px = pl.pos.x, pz = pl.pos.z, g0 = groundAt(px, pz);
  if (pl.onGround) {
    const rough = onPavement(px, pz) ? 0.35 : 1.6, brake = inp.brake && pl.throttle < 0.02 ? 6 : 0;
    const acc = thrust - T.drag * pl.speed * pl.speed - (rough + brake) * (pl.speed > 0.05 ? 1 : 0);
    pl.speed = Math.max(0, pl.speed + acc * dt);
    const steer = inp.roll + inp.yaw;
    pl.yaw -= steer * dt * (0.22 + 0.7 * clamp(pl.speed / 8, 0, 1)) / (1 + pl.speed / 28) * (T.len > 30 ? 0.6 : 1);
    if (pl.speed > T.rotate && inp.pitch > 0) pl.pitch = Math.min(0.26, pl.pitch + inp.pitch * T.pitch * 0.5 * dt);
    else pl.pitch = Math.max(0, pl.pitch - dt * 0.4);
    pl.roll = lerp(pl.roll, 0, 1 - Math.exp(-6 * dt));
    const ox = pl.pos.x, oz = pl.pos.z;
    pl.pos.x += Math.sin(pl.yaw) * pl.speed * dt; pl.pos.z += Math.cos(pl.yaw) * pl.speed * dt;
    const g = groundAt(pl.pos.x, pl.pos.z);
    if (g < -0.6) { crashPlane(pl, true); return; }
    if (pl.speed > 9 && Math.abs(g - groundAt(pl.pos.x - Math.sin(pl.yaw) * 4, pl.pos.z - Math.cos(pl.yaw) * 4)) > 1.3) { crashPlane(pl); return; }
    pl.pos.y = g + T.gear;
    if (planeHitsSolid(pl) || (!inCity(pl.pos.x, pl.pos.z) && collideMainlandEdge(pl.pos))) { pl.pos.x = ox; pl.pos.z = oz; if (pl.speed > 14) { crashPlane(pl); return; } pl.speed = 0; }
    if (pl.pitch > 0.07 && pl.speed > T.rotate) { pl.onGround = false; pl.sink = 0; }
  } else {
    const L = clamp((pl.speed - T.stall * 0.75) / (T.stall * 0.25), 0, 1);
    if (Math.abs(inp.roll) > 0.05) pl.roll += inp.roll * T.roll * dt * (0.4 + 0.6 * L); else pl.roll -= pl.roll * Math.min(1, 1.1 * dt);
    pl.roll = clamp(pl.roll, -1.35, 1.35);
    pl.pitch += inp.pitch * T.pitch * Math.cos(pl.roll) * (0.3 + 0.7 * L) * dt;
    const pull = Math.max(0, inp.pitch);
    pl.yaw -= (Math.sin(pl.roll) * T.turn * (0.3 + 0.7 * L) * (1 + pull * 0.6) + inp.yaw * T.yaw) * dt;
    pl.pitch -= Math.abs(Math.sin(pl.roll)) * 0.1 * (1 - pull) * dt;
    if (L < 1) pl.pitch = lerp(pl.pitch, -0.6, (1 - L) * 2.2 * dt);
    pl.pitch = clamp(pl.pitch, -1.15, 1.15);
    // world limits: turn back towards the map
    const dx = pl.pos.x - 140, dz = pl.pos.z, dd = Math.hypot(dx, dz);
    if (dd > 1400) { pl.yaw += clamp(angDiff(pl.yaw, Math.atan2(-dx, -dz)), -1, 1) * 0.8 * dt; if (pl.pilot && !AP.warned) { AP.warned = true; toast('Restricted airspace — turning back.', 2.5); } } else AP.warned = false;
    const acc = thrust - T.drag * pl.speed * pl.speed - 9.8 * Math.sin(pl.pitch) * 1.4;
    pl.speed = Math.max(0, pl.speed + acc * dt);
    pl.sink = lerp(pl.sink, -(1 - L) * 15, 1 - Math.exp(-1.5 * dt));
    const cp = Math.cos(pl.pitch);
    pl.pos.x += Math.sin(pl.yaw) * cp * pl.speed * dt; pl.pos.z += Math.cos(pl.yaw) * cp * pl.speed * dt;
    const vy = Math.sin(pl.pitch) * pl.speed + pl.sink; pl.pos.y += vy * dt; pl.vy = vy;
    const g = groundAt(pl.pos.x, pl.pos.z), water = g < -0.6, surf = water ? -0.7 : g;
    if (pl.pos.y - T.gear <= surf) {
      if (water) { crashPlane(pl, true); return; }
      const flat = Math.abs(groundAt(pl.pos.x + 4, pl.pos.z) - groundAt(pl.pos.x - 4, pl.pos.z)) + Math.abs(groundAt(pl.pos.x, pl.pos.z + 4) - groundAt(pl.pos.x, pl.pos.z - 4)) < 1.6;
      if (flat && vy > -7 && pl.pitch > -0.2 && pl.pitch < 0.45 && Math.abs(pl.roll) < 0.38) { pl.onGround = true; pl.pos.y = g + T.gear; pl.roll = 0; pl.pitch = Math.max(0, Math.min(pl.pitch, 0.2)); pl.speed *= 0.96; SFX.thud(clamp(-vy / 8, 0.2, 0.8)); if (pl.pilot) camShake(0.25); }
      else { crashPlane(pl); return; }
    }
    if (planeHitsSolid(pl)) { crashPlane(pl); return; }
  }
  syncPlane(pl, dt);
}
function collideMainlandEdge(p) { return sqd(p.x, p.z) > ML.edge - 2; }
function crashPlane(pl, water) {
  if (pl.dead) return;
  const sp = pl.speed, byP = pl.pilot || pl.byPlayer;
  pl.dead = true; pl.speed = 0; pl.throttle = 0; pl.pilotless = false;
  if (water) {
    pl.sinking = true; pl.pos.y = -0.9;
    for (let i = 0; i < 40; i++) smoke.emit(pl.pos.x + rand(-4, 4), -0.4, pl.pos.z + rand(-4, 4), { vx: rand(-4, 4), vy: rand(3, 9), vz: rand(-4, 4), life: rand(0.8, 1.6), size: rand(1.5, 3), end: 4, drag: 1.5, color: 0xe8f4ff });
    SFX.thud(1);
  } else {
    const g = groundAt(pl.pos.x, pl.pos.z); pl.pos.y = Math.max(g + pl.T.gear * 0.6, pl.pos.y > g + 6 ? pl.pos.y : g + pl.T.gear * 0.6);
    fxExplosion(pl.pos.x, pl.pos.y, pl.pos.z); if (pl.T.len > 12) { fxExplosion(pl.pos.x + rand(-6, 6), pl.pos.y, pl.pos.z + rand(-6, 6)); }
    SFX.boom(camera.position.distanceTo(pl.pos)); camShake(clamp(1.6 - camera.position.distanceTo(pl.pos) / 60, 0, 1.3));
    pl.g.traverse(o => { if (!o.isMesh) return; if (o.material.transparent) o.visible = false; else o.material = wreckMat; });
    pl.roll = rand(-0.4, 0.4); pl.pitch = 0; pl.onGround = true;
    onExplosion({ pos: pl.pos, lastHitByPlayer: byP ? game.elapsed : 0 });
    pl.fireT = 12;
  }
  syncPlane(pl, 0);
  if (player.plane === pl) {
    planeDetach(pl);
    if (water) { player.pos.set(pl.pos.x, -1.5, pl.pos.z); if (sp > 48) damagePlayer(400); else toast('You ditched the plane in the bay!', 3); }
    else damagePlayer(400);
  }
}
// ---------------------------------------------------------------- player: enter / fly / exit / parachute
function nearestPlane(p, maxD = 3.2) {
  let best = null, bd = 1e9;
  for (const pl of AP.planes) {
    if (pl.dead || !pl.onGround || pl.speed > 3) continue;
    const dx = p.x - pl.pos.x, dz = p.z - pl.pos.z, f = clamp(dx * Math.sin(pl.yaw) + dz * Math.cos(pl.yaw), -pl.T.len / 2, pl.T.len / 2);
    const d = Math.hypot(dx - Math.sin(pl.yaw) * f, dz - Math.cos(pl.yaw) * f) - pl.T.r;
    if (d < maxD && d < bd) { bd = d; best = pl; }
  }
  return best ? { pl: best, d: bd } : null;
}
function tryEnterPlane() {
  const p = player, n = nearestPlane(p.pos); if (!n) return false;
  let carD = 1e9; for (const v of vehicles) if (!v.dead) carD = Math.min(carD, Math.sqrt(dist2(v.pos.x, v.pos.z, p.pos.x, p.pos.z)));
  if (carD < 4.2 && carD < n.d) return false;
  enterPlane(n.pl); return true;
}
function enterPlane(pl) {
  const p = player;
  p.plane = pl; pl.pilot = true; AP.flyT = 0; pl.pilotless = false; pl.byPlayer = true;
  p.human.g.visible = false; p.vel.set(0, 0, 0); p.reloadT = 0; touch.aimToggle = false; cam.lock = null; cam.yaw = pl.yaw; cam.carOff = 0; cam.carPitch = -0.12;
  if (!pl.stolen) {
    pl.stolen = true; p.stats.planes = (p.stats.planes || 0) + 1;
    if (apDist(pl.pos.x, pl.pos.z) < 30 && game.state === 'play') { setStars(Math.max(wanted.stars, 2)); wanted.seen = true; AP.heatT = 30; toast(`<b>${pl.T.name}</b> stolen! Airport security called the police.`, 3.5); }
  } else toast(`<b>${pl.T.name}</b>`, 1.6);
  if (!AP.hinted) { AP.hinted = true; setTimeout(() => toast(touchMode ? 'GAS/BRAKE throttle · stick to bank &amp; pitch (pull down to climb) · EXIT bails out' : gamepadActive ? 'RT/LT throttle · left stick bank &amp; pitch · LB/RB rudder · Y bails out' : '<b>W/S</b> throttle · <b>A/D</b> bank · <b>↓/Space</b> climb · <b>↑/Shift</b> dive · <b>Q/E</b> rudder · <b>F</b> bail out', 7), 1800); }
  $('carName').textContent = pl.T.name;
  if (STATIONS[radio.station].bpm) { setRadio(true); showRadio(); }
  SFX.door(true);
}
function planeDetach(pl) {
  const p = player; if (p.plane !== pl) return;
  p.plane = null; pl.pilot = false; p.human.g.visible = true;
  p.pos.set(pl.pos.x, groundAt(pl.pos.x, pl.pos.z), pl.pos.z); p.vel.set(0, 0, 0);
  setRadio(false); cam.carOff = 0; planeSound(null);
}
function exitPlane() {
  const p = player, pl = p.plane, T = pl.T, agl = pl.pos.y - T.gear - Math.max(-0.7, groundAt(pl.pos.x, pl.pos.z));
  if (pl.onGround && pl.speed < 7) {
    planeDetach(pl);
    const rx = Math.cos(pl.yaw), rz = -Math.sin(pl.yaw), off = T.r + (T.len > 30 ? 4.5 : 1.4);
    const x = pl.pos.x + rx * off, z = pl.pos.z + rz * off; p.pos.set(x, groundAt(x, z), z); p.heading = pl.yaw; SFX.door(false);
    pl.throttle = 0; return;
  }
  if (agl > 14) {   // bail out!
    planeDetach(pl); pl.pilotless = true;
    p.pos.set(pl.pos.x - Math.sin(pl.yaw) * 2, pl.pos.y - T.r - 1.5, pl.pos.z - Math.cos(pl.yaw) * 2);
    p.vel.set(Math.sin(pl.yaw) * pl.speed * 0.25, -2, Math.cos(pl.yaw) * pl.speed * 0.25);
    p.para = { t: 0, open: false }; p.onGround = false; toast('Bailed out!', 1.6); return;
  }
  toast(pl.onGround ? 'Slow down to get out.' : 'Too low to bail out!', 1.6);
}
function updatePlayerPlane(dt) {
  const p = player, pl = p.plane;
  if (I.enter) { exitPlane(); return; }
  p.pos.copy(pl.pos); p.heading = pl.yaw; p.human.g.position.copy(pl.pos);
  planeSound(pl);
}
// parachute
let chute = null;
function buildChute() {
  const g = new THREE.Group(), tex = apTex(256, 32, (c, w, h) => { const cols = ['#ff2e88', '#ffffff', '#22e4ff', '#ffffff']; for (let k = 0; k < 8; k++) { c.fillStyle = cols[k % 4]; c.fillRect(k * w / 8, 0, w / 8, h); } });
  const canopy = new THREE.Group(); g.add(canopy); g.userData.canopy = canopy;
  const can = new THREE.Mesh(new THREE.SphereGeometry(4, 18, 6, 0, Math.PI * 2, 0, Math.PI * 0.32), new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.8 }));
  can.scale.set(1, 0.45, 0.72); can.position.set(0, 5.6, -0.7); can.rotation.x = -0.12; can.castShadow = true; canopy.add(can);
  // risers from the canopy skirt down to each shoulder strap
  const lp = [];
  for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2, ex = Math.cos(a) * 3.65, ez = Math.sin(a) * 2.6 - 0.7, ey = 5.6 + 4 * 0.45 * Math.cos(Math.PI * 0.32) - 1.82 + (ez + 0.7) * -0.12; const s = ex >= 0 ? 1 : -1; lp.push(s * 0.17, 1.47, -0.13, ex, ey, ez); }
  canopy.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)), new THREE.LineBasicMaterial({ color: 0x2a2a2a })));
  // the pack and harness on his back
  const pm = new THREE.MeshStandardMaterial({ color: 0x2b3340, roughness: 0.8 }), sm = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.7 });
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.46, 0.15), pm); pack.position.set(0, 1.23, -0.24); pack.castShadow = true; g.add(pack);
  for (const s of [-1, 1]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.5, 0.025), sm); st.position.set(s * 0.12, 1.26, 0.135); st.rotation.x = 0.08; g.add(st); }
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 0.025), sm); chest.position.set(0, 1.3, 0.15); g.add(chest);
  scene.add(g); return g;
}
function updateParachute(dt) {
  const p = player, P = p.para, h = p.human;
  P.t += dt; if (!P.open && P.t > 0.7) { P.open = true; SFX.door(true); }
  if (!chute) chute = buildChute();
  chute.visible = true; const cs = P.open ? Math.min(1, (P.t - 0.7) * 3 + 0.2) : 0.01; chute.userData.canopy.visible = P.open; chute.userData.canopy.scale.set(cs, cs, cs);
  const yaw = cam.yaw, fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx;
  const tx = fx * (3 + I.my * 5) + rx * I.mx * 5, tz = fz * (3 + I.my * 5) + rz * I.mx * 5;
  if (P.open) { const k = 1 - Math.exp(-1.6 * dt); p.vel.x = lerp(p.vel.x, tx, k); p.vel.z = lerp(p.vel.z, tz, k); p.vel.y = lerp(p.vel.y, -4.2, 1 - Math.exp(-3 * dt)); }
  else p.vel.y -= 20 * dt;
  p.pos.addScaledVector(p.vel, dt);
  collideCircle(p.pos, 0.38, p.pos.y);
  const g = surfaceAt(p.pos.x, p.pos.z, p.pos.y);
  if (Math.hypot(p.vel.x, p.vel.z) > 0.5) p.heading = lerpAngle(p.heading, Math.atan2(p.vel.x, p.vel.z), 1 - Math.exp(-3 * dt));
  h.g.position.copy(p.pos); h.g.rotation.y = p.heading; h.g.visible = true;
  h.animate(0, dt, false, true);
  h.gun.visible = false;
  if (P.open) { h.armL.rotation.set(0, 0, 2.5); h.armR.rotation.set(0, 0, -2.5); h.foreL.rotation.x = h.foreR.rotation.x = -0.4; h.legL.rotation.x = -0.2; h.legR.rotation.x = 0.1; }
  chute.position.copy(p.pos); chute.rotation.y = p.heading;
  if (p.pos.y <= g + 0.02) { p.pos.y = g; p.para = null; chute.visible = false; p.onGround = true; p.vel.set(0, 0, 0); if (!P.open) damagePlayer(400); else SFX.thud(0.4); }
}
// ---------------------------------------------------------------- camera & HUD
function planeCamera(dt) {
  const pl = player.plane, T = pl.T;
  if (I.lookActive) { cam.carOff -= I.lookX; cam.carPitch = clamp(cam.carPitch - I.lookY, -0.9, 0.7); cam.lookT = 1.6; }
  else { cam.lookT -= dt; if (cam.lookT <= 0) { cam.carOff = lerp(cam.carOff, 0, 1 - Math.exp(-2.5 * dt)); cam.carPitch = lerp(cam.carPitch, -0.14, 1 - Math.exp(-2 * dt)); } }
  cam.yaw = lerpAngle(cam.yaw, pl.yaw + cam.carOff, 1 - Math.exp(-(cam.lookT > 0 ? 20 : 3.2) * dt));
  cam.pitch = lerp(cam.pitch, cam.carPitch + (cam.lookT > 0 ? 0 : pl.pitch * 0.65), 1 - Math.exp(-4 * dt));
  const dist = T.camD * (cam.far ? 1.5 : 1) + pl.speed * 0.05;
  _ct.set(pl.pos.x, pl.pos.y + T.r * 1.4, pl.pos.z);
  const cp = Math.cos(cam.pitch);
  _cf.set(Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), Math.cos(cam.yaw) * cp);
  _cd.copy(_ct).addScaledVector(_cf, -dist);
  _cd.y = Math.max(_cd.y, Math.max(-0.4, groundAt(_cd.x, _cd.z)) + 1.2);
  camera.position.copy(_cd);
  if (cam.shake > 0) { camera.position.x += rand(-1, 1) * cam.shake * 0.3; camera.position.y += rand(-1, 1) * cam.shake * 0.3; cam.shake = Math.max(0, cam.shake - dt * 2.5); }
  camera.lookAt(_ct.x + _cf.x * 12, _ct.y + _cf.y * 12, _ct.z + _cf.z * 12);
  camera.rotateZ(-pl.roll * 0.3 * (cam.lookT > 0 ? 0 : 1));
  const fovT = 62 + clamp(pl.speed * 0.14, 0, 16);
  cam.fov = lerp(cam.fov, fovT, 1 - Math.exp(-4 * dt));
  if (Math.abs(camera.fov - cam.fov) > 0.05) { camera.fov = cam.fov; camera.updateProjectionMatrix(); }
}
function planeHUD() {
  const pl = player.plane;
  setText('speed', String(Math.round(pl.speed * 3.6)));
  const th = Math.round(pl.throttle * 100); if (hc.ch !== 'p' + th) { hc.ch = 'p' + th; $('carHp').style.width = th + '%'; }
  const alt = Math.max(0, Math.round(pl.pos.y - pl.T.gear + 0.7));
  setText('carName', `${pl.T.name} · ALT ${alt} m · THR ${th}%`);
}
function planePrompt() {
  const pl = player.plane; if (!pl) return null;
  const T = pl.T, agl = pl.pos.y - T.gear - Math.max(-0.7, groundAt(pl.pos.x, pl.pos.z));
  if (!pl.onGround && pl.speed < T.stall * 0.95) return '<b style="color:#ff5a4f">STALL — throttle up &amp; lower the nose!</b>';
  if (!pl.onGround && agl < 40 && (pl.vy || 0) < -9) return '<b style="color:#ffb02e">PULL UP!</b>';
  if (pl.onGround && pl.speed < 3 && pl.throttle < 0.05) return `Hold <kbd>${touchMode ? 'GAS' : gamepadActive ? 'RT' : 'W'}</kbd> for throttle · rotate at ${Math.round(T.rotate * 3.6)} km/h with <kbd>${touchMode ? '▼' : gamepadActive ? 'stick ▼' : '↓'}</kbd> · <kbd>${keyName('enter')}</kbd> to get out`;
  if (pl.onGround && pl.speed > T.rotate * 0.85) return `Pull up — <kbd>${touchMode ? '▼' : gamepadActive ? 'stick ▼' : '↓ / Space'}</kbd>`;
  if (!pl.onGround && agl > 14 && AP.flyT < 14) return `<kbd>${keyName('enter')}</kbd> to bail out with a parachute`;
  return null;
}
function planeNearPrompt() {
  const n = nearestPlane(player.pos); if (!n) return null;
  return { prompt: `Press <kbd>${keyName('enter')}</kbd> to ${n.pl.stolen ? 'fly' : 'steal'} the <b>${n.pl.T.name}</b>` };
}
// ---------------------------------------------------------------- audio: propeller / jet synth + the ambient airliner
const PSND = { cur: null };
function planeSound(pl) {
  if (!AC) return;
  if (!PSND.o) {
    const o = AC.createOscillator(); o.type = 'sawtooth'; const o2 = AC.createOscillator(); o2.type = 'square';
    const lfo = AC.createOscillator(), lg = AC.createGain(); lfo.frequency.value = 30; lg.gain.value = 0; lfo.connect(lg);
    const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600; const am = AC.createGain(); am.gain.value = 1; lg.connect(am.gain);
    const g = AC.createGain(); g.gain.value = 0; o.connect(f); o2.connect(f); f.connect(am); am.connect(g); g.connect(sfxBus);
    const n = AC.createBufferSource(); n.buffer = noiseBuf; n.loop = true; const nf = AC.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 1200; nf.Q.value = 0.7; const ng = AC.createGain(); ng.gain.value = 0; n.connect(nf); nf.connect(ng); ng.connect(sfxBus);
    const wh = AC.createOscillator(); wh.type = 'sine'; const whg = AC.createGain(); whg.gain.value = 0; wh.connect(whg); whg.connect(sfxBus);
    [o, o2, lfo, n, wh].forEach(x => x.start());
    Object.assign(PSND, { o, o2, lfo, lg, f, g, nf, ng, wh, whg });
  }
  const t = AC.currentTime, S = PSND;
  if (!pl || pl.dead || game.state !== 'play') { S.g.gain.setTargetAtTime(0, t, 0.15); S.ng.gain.setTargetAtTime(0, t, 0.15); S.whg.gain.setTargetAtTime(0, t, 0.15); return; }
  const th = pl.throttle, sp = pl.speed;
  if (pl.T.prop) {
    const f = 46 + th * 62; S.o.frequency.setTargetAtTime(f, t, 0.08); S.o2.frequency.setTargetAtTime(f * 0.5, t, 0.08);
    S.lfo.frequency.setTargetAtTime(f * 0.5, t, 0.08); S.lg.gain.setTargetAtTime(0.4, t, 0.1); S.f.frequency.setTargetAtTime(500 + th * 1400, t, 0.1);
    S.g.gain.setTargetAtTime(0.05 + th * 0.06, t, 0.1); S.ng.gain.setTargetAtTime(0.01 + sp * 0.0008, t, 0.2); S.whg.gain.setTargetAtTime(0, t, 0.1);
  } else {
    S.o.frequency.setTargetAtTime(38 + th * 22, t, 0.2); S.o2.frequency.setTargetAtTime(19 + th * 11, t, 0.2); S.lg.gain.setTargetAtTime(0, t, 0.1);
    S.f.frequency.setTargetAtTime(160 + th * 200, t, 0.2); S.g.gain.setTargetAtTime(0.03 + th * 0.04, t, 0.2);
    S.nf.frequency.setTargetAtTime(700 + th * 1600, t, 0.3); S.ng.gain.setTargetAtTime(0.03 + th * 0.07, t, 0.25);
    S.wh.frequency.setTargetAtTime(1900 + th * 2600, t, 0.4); S.whg.gain.setTargetAtTime(0.004 + th * 0.008, t, 0.3);
  }
}
// an airliner that circles the map now and then
const AMB = { a: 0 };
function buildAmbientPlane() {
  const M = buildPlaneModel('liner', LIVERIES.liner[0]); M.gear.visible = false; worldGroup.add(M.g); AMB.m = M;
  M.g.traverse(o => { if (o.isMesh) o.castShadow = false; });
}
function updateAmbientPlane(dt) {
  if (!AMB.m) return;
  AMB.a += dt * 0.0105;
  const a = AMB.a, x = 180 + Math.cos(a) * 1150, z = Math.sin(a) * 950, y = 330 + Math.sin(a * 3) * 25;
  const dx = -Math.sin(a) * 1150, dz = Math.cos(a) * 950;
  AMB.m.g.position.set(x, y, z); AMB.m.g.rotation.set(0, Math.atan2(dx, dz), -0.12, 'YXZ');
  const t = game.elapsed; AMB.m.lights.strobe.visible = t % 1.3 < 0.08; AMB.m.lights.beacon.visible = t % 1 < 0.5;
  if (AC && PSND.amb === undefined) {
    const n = AC.createBufferSource(); n.buffer = noiseBuf; n.loop = true; const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380; const g = AC.createGain(); g.gain.value = 0; n.connect(f); f.connect(g); g.connect(sfxBus); n.start(); PSND.amb = g;
  }
  if (PSND.amb) { const d = camera.position.distanceTo(AMB.m.g.position); PSND.amb.gain.setTargetAtTime(game.state === 'play' ? clamp(1 - d / 900, 0, 1) * 0.05 : 0, AC.currentTime, 0.5); }
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get PLANE_TYPES() { return PLANE_TYPES; }, get PM() { return PM; }, get PSND() { return PSND; }, get buildAmbientPlane() { return buildAmbientPlane; }, get chute() { return chute; }, get makePlane() { return makePlane; }, get planeCamera() { return planeCamera; }, get planeDetach() { return planeDetach; }, get planeHUD() { return planeHUD; }, get planeNearPrompt() { return planeNearPrompt; }, get planePrompt() { return planePrompt; }, get planeSound() { return planeSound; }, get resetPlane() { return resetPlane; }, get stepPlane() { return stepPlane; }, get syncPlane() { return syncPlane; }, get tryEnterPlane() { return tryEnterPlane; }, get updateAmbientPlane() { return updateAmbientPlane; }, get updateParachute() { return updateParachute; }, get updatePlayerPlane() { return updatePlayerPlane; } });

export { enterPlane, exitPlane, planeHitsSolid, planeInput };

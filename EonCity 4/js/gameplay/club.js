// gameplay/club.js — the club interior and its activities
// Code moved verbatim from the single-file EonCity.html (former section 08_club)
import * as THREE from 'three';
import { hooks, defineHooks } from '../core/hooks.js';
import { V3, clamp, dist2, fmtMoney, pick, rand } from '../core/utils.js';
import { settings } from '../core/settings.js';
import { game } from '../core/state.js';
import { scene } from '../core/renderer.js';
import { I } from '../core/input.js';
import { AC, kick, mf, musicBus, noise, tone } from '../audio/audio-core.js';
import { SFX } from '../audio/sfx.js';
import { STATIONS, radio, setRadio } from '../audio/radio.js';
import { CURB, allBoxes, worldGroup } from '../world/grid.js';
import { canvasTex, signTex } from '../world/textures.js';
import { _hit, frontOf, specialPos } from '../world/city.js';
import { glow, makeMarker } from '../core/particles.js';
import { HAIRS, Human, PANTS, SHIRTS, SKINS } from '../entities/human.js';
import { vehicles } from '../entities/vehicle.js';
import { addMoney, cam, focusPos, keyName, player } from './player.js';
import { wanted } from './police.js';
import { fade, toast } from '../ui/hud.js';
import { POI } from './interactions.js';
import { mission } from './missions.js';
import { say } from './dialogue.js';
import { cineLight, playScene } from './cutscenes.js';
// =====================================================================
//  THE VELVET ROOM — an enterable nightclub with dancers, a bar, a DJ,
//  a VIP show and drinks (the interior lives far off the map)
// =====================================================================
const INT = { x: 0, z: 2600, hw: 15, hd: 11, h: 6.2, boxes: [] };
const CLUB = { built: false, dancers: [], crowd: [], seated: [], cones: [], tiles: null, vip: false, t: 0, block: null, track: 0 };
const CLUB_STATION = { name: 'VELVET MIX', bpm: 118, play(step, t, spb, out) {
    const bar = Math.floor(step / 16) % 4, s = step % 16, roots = [41, 41, 46, 44], root = roots[bar];
    if (s % 4 === 0) kick(t, 0.9, out);
    if (s % 4 === 2) noise(t, 0.09, 0.14, 'highpass', 7000, out);
    if (s === 4 || s === 12) noise(t, 0.16, 0.26, 'bandpass', 1600, out);
    if ([0, 3, 6, 10, 11, 14].includes(s)) tone('sawtooth', mf(root - 12 + (s === 11 ? 12 : 0)), t, spb * 1.4, 0.13, out, 420);
    if (s === 2 || s === 10) [0, 3, 7, 10].forEach(k => tone('square', mf(root + 12 + k), t, spb * 1.2, 0.022, out, 1900));
    if (bar === 3 && s % 2 === 0) tone('triangle', mf(root + 24 + [0, 3, 7, 10, 12, 10, 7, 3][s / 2]), t, spb * 1.5, 0.03, out);
  } };
const CLUB_TRACKS = [CLUB_STATION, STATIONS[2], STATIONS[0]];
// ---------------------------------------------------------------- collision inside the club
function collideInterior(p, r) {
  let hit = null; _hit.lamp = null;
  for (const a of INT.boxes) {
    const cx = clamp(p.x, a.minX, a.maxX), cz = clamp(p.z, a.minZ, a.maxZ);
    let dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    if (d2 > 1e-8) { const d = Math.sqrt(d2), push = r - d; dx /= d; dz /= d; p.x += dx * push; p.z += dz * push; hit = _hit; _hit.nx = dx; _hit.nz = dz; _hit.depth = push; }
    else { p.z = a.minZ - r; hit = _hit; _hit.nx = 0; _hit.nz = -1; _hit.depth = r; }
  }
  p.x = clamp(p.x, INT.x - INT.hw + r, INT.x + INT.hw - r); p.z = clamp(p.z, INT.z - INT.hd + r, INT.z + INT.hd - r);
  return hit;
}
const inClubArea = (x, z) => z > INT.z - 200;
// ---------------------------------------------------------------- build
function buildClub() {
  const X = INT.x, Z = INT.z, HW = INT.hw, HD = INT.hd, H = INT.h;
  const g = new THREE.Group(); scene.add(g); CLUB.group = g;
  const basic = (c, o = {}) => new THREE.MeshBasicMaterial(Object.assign({ color: c }, o));
  const glowM = c => new THREE.MeshBasicMaterial({ color: c, toneMapped: false });
  const add = (geo, mat, x, y, z, ry = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; g.add(m); return m; };
  const solid = (x0, x1, z0, z1, top = H) => { const b = { minX: x0, maxX: x1, minZ: z0, maxZ: z1, top }; INT.boxes.push(b); allBoxes.push(b); };
  // shell
  const floorTex = canvasTex(256, 256, (c, w, h) => { for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { c.fillStyle = (i + j) % 2 ? '#1d0c1b' : '#120710'; c.fillRect(i * 32, j * 32, 32, 32); } }, 6);
  add(new THREE.PlaneGeometry(HW * 2, HD * 2).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: floorTex }), X, 0.01, Z).receiveShadow = true;
  const ceil = add(new THREE.PlaneGeometry(HW * 2 + 2, HD * 2 + 2).rotateX(Math.PI / 2), basic(0x070409), X, H, Z); ceil.castShadow = true;
  const wallTex = canvasTex(64, 256, (c, w, h) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#0d0612'); gr.addColorStop(1, '#2a1033'); c.fillStyle = gr; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(255,255,255,.04)'; c.fillRect(0, 0, 4, h); });
  wallTex.wrapS = THREE.RepeatWrapping; wallTex.repeat.set(12, 1);
  const wm = new THREE.MeshBasicMaterial({ map: wallTex, side: THREE.DoubleSide });
  for (const [w, x, z, ry] of [[HW * 2, X, Z + HD, Math.PI], [HW * 2, X, Z - HD, 0], [HD * 2, X - HW, Z, Math.PI / 2], [HD * 2, X + HW, Z, -Math.PI / 2]]) {
    const m = add(new THREE.PlaneGeometry(w, H), wm, x, H / 2, z, ry); m.castShadow = true;
  }
  solid(X - HW - 2, X + HW + 2, Z + HD, Z + HD + 2); solid(X - HW - 2, X + HW + 2, Z - HD - 2, Z - HD);
  solid(X - HW - 2, X - HW, Z - HD, Z + HD); solid(X + HW, X + HW + 2, Z - HD, Z + HD);
  // neon trim
  const pinkN = glowM(0xff4fd8), cyanN = glowM(0x22e4ff), goldN = glowM(0xffc23d);
  for (const y of [0.25, H - 0.3]) {
    add(new THREE.BoxGeometry(HW * 2, 0.08, 0.08), y < 1 ? cyanN : pinkN, X, y, Z + HD - 0.05);
    add(new THREE.BoxGeometry(HW * 2, 0.08, 0.08), y < 1 ? cyanN : pinkN, X, y, Z - HD + 0.05);
    add(new THREE.BoxGeometry(0.08, 0.08, HD * 2), y < 1 ? cyanN : pinkN, X - HW + 0.05, y, Z);
    add(new THREE.BoxGeometry(0.08, 0.08, HD * 2), y < 1 ? cyanN : pinkN, X + HW - 0.05, y, Z);
  }
  // main stage + poles
  const stageM = new THREE.MeshStandardMaterial({ color: 0x0b0b10, roughness: 0.2, metalness: 0.6 });
  add(new THREE.BoxGeometry(12, 0.8, 5), stageM, X, 0.4, Z + HD - 2.5).receiveShadow = true;
  add(new THREE.BoxGeometry(12.1, 0.06, 0.06), pinkN, X, 0.8, Z + HD - 5);
  add(new THREE.BoxGeometry(6, 0.8, 2.4), stageM, X, 0.4, Z + HD - 6.2);
  add(new THREE.BoxGeometry(6.1, 0.06, 0.06), pinkN, X, 0.8, Z + HD - 7.4);
  solid(X - 6, X + 6, Z + HD - 5, Z + HD); solid(X - 3, X + 3, Z + HD - 7.4, Z + HD - 5);
  const poleM = new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 1, roughness: 0.15, emissive: 0x332233 });
  CLUB.pole = new V3(X, 0.8, Z + HD - 4.2);
  add(new THREE.CylinderGeometry(0.05, 0.05, H - 0.8, 10), poleM, X, 0.8 + (H - 0.8) / 2, CLUB.pole.z);
  CLUB.podiums = [new V3(X - 8.5, 1, Z + 1.5), new V3(X + 8.5, 1, Z + 1.5)];
  for (const p of CLUB.podiums) {
    add(new THREE.CylinderGeometry(1.2, 1.3, 1, 20), stageM, p.x, 0.5, p.z);
    add(new THREE.TorusGeometry(1.25, 0.04, 6, 30).rotateX(Math.PI / 2), cyanN, p.x, 1, p.z);
    add(new THREE.CylinderGeometry(0.045, 0.045, H - 1, 10), poleM, p.x, 1 + (H - 1) / 2, p.z);
    solid(p.x - 1.2, p.x + 1.2, p.z - 1.2, p.z + 1.2);
  }
  // sign over the stage
  const sm = new THREE.MeshBasicMaterial({ map: signTex('VELVET ROOM', 'rgba(0,0,0,0)', '#ff4fd8', 512, 128), transparent: true, toneMapped: false });
  add(new THREE.PlaneGeometry(8, 2), sm, X, H - 1.4, Z + HD - 0.1, Math.PI);
  // bar
  const barM = new THREE.MeshStandardMaterial({ color: 0x2a0f22, roughness: 0.3, metalness: 0.3 });
  add(new THREE.BoxGeometry(1.6, 1.1, 10), barM, X - HW + 3.2, 0.55, Z - 1);
  add(new THREE.BoxGeometry(1.7, 0.06, 10.1), goldN, X - HW + 3.2, 1.12, Z - 1);
  solid(X - HW + 2.4, X - HW + 4, Z - 6, Z + 4);
  add(new THREE.BoxGeometry(0.4, 0.05, 9), basic(0x3a2030), X - HW + 0.5, 1.6, Z - 1); add(new THREE.BoxGeometry(0.4, 0.05, 9), basic(0x3a2030), X - HW + 0.5, 2.3, Z - 1);
  const bottleGeo = new THREE.BoxGeometry(0.12, 0.4, 0.12), bc = [0x5cff8a, 0xffc23d, 0xff4fd8, 0x22e4ff, 0xff6a3d];
  for (let k = 0; k < 34; k++) add(bottleGeo, glowM(bc[k % 5]), X - HW + 0.5, k % 2 ? 1.83 : 2.53, Z - 5.2 + (k >> 1) * 0.5);
  for (let k = 0; k < 4; k++) add(new THREE.CylinderGeometry(0.3, 0.25, 0.8, 10), barM, X - HW + 5.2, 0.4, Z - 4.5 + k * 2.4);
  // DJ booth
  add(new THREE.BoxGeometry(2.4, 1.2, 3.2), barM, X + HW - 2.4, 0.6, Z - 1);
  add(new THREE.BoxGeometry(0.06, 0.9, 3), cyanN, X + HW - 3.65, 0.6, Z - 1);
  add(new THREE.BoxGeometry(1.6, 0.1, 1), basic(0x111111), X + HW - 2.4, 1.25, Z - 1);
  solid(X + HW - 3.6, X + HW - 1.2, Z - 2.6, Z + 0.6);
  // sofas
  const sofaM = new THREE.MeshLambertMaterial({ color: 0x8a1f5e });
  for (const sx of [-1, 1]) {
    const cx = X + sx * 9.5, cz = Z - HD + 1.4;
    add(new THREE.BoxGeometry(6, 0.5, 1.6), sofaM, cx, 0.25, cz); add(new THREE.BoxGeometry(6, 1.1, 0.4), sofaM, cx, 0.55, cz - 0.8);
    solid(cx - 3, cx + 3, cz - 1, cz + 0.8, 1);
  }
  add(new THREE.BoxGeometry(2.4, 3, 0.2), glowM(0x3a1540), X, 1.5, Z - HD + 0.15);
  add(new THREE.BoxGeometry(2.6, 0.08, 0.1), pinkN, X, 3.05, Z - HD + 0.2);
  // dance floor tiles (animated colours)
  const tiles = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.9, 1.9).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), 24);
  const o = new THREE.Object3D(); let n = 0;
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) { o.position.set(X - 5 + i * 2, 0.02, Z - 4 + j * 2); o.updateMatrix(); tiles.setMatrixAt(n, o.matrix); tiles.setColorAt(n, new THREE.Color(0x220022)); n++; }
  g.add(tiles); CLUB.tiles = tiles;
  // mirror ball + light cones
  CLUB.ball = add(new THREE.IcosahedronGeometry(0.55, 1), new THREE.MeshStandardMaterial({ color: 0xcccccc, metalness: 1, roughness: 0.15, emissive: 0x554455, flatShading: true }), X, H - 1.1, Z - 1);
  const coneGeo = new THREE.ConeGeometry(1.8, 5.5, 18, 1, true).translate(0, -2.75, 0);
  [0xff4fd8, 0x22e4ff, 0xffc23d, 0x8a5cff].forEach((c, k) => {
    const cone = add(coneGeo, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.11, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }), X - 6 + k * 4, H - 0.1, Z + 1);
    cone.userData.ph = k * 1.7; CLUB.cones.push(cone);
  });
  // people
  const SK = SKINS, outfits = [[0xff4fd8, 0x1a1a1a], [0xffc23d, 0x2a1a10], [0x22e4ff, 0x101830], [0xc0c0c0, 0x111111], [0xb3122e, 0x111111]];
  const dancerLook = k => ({ shirt: outfits[k][0], sleeves: SK[(k * 2) % SK.length], pants: outfits[k][1], skin: SK[(k * 2) % SK.length], hair: [0x1a1010, 0xc9a35a, 0x6a2a1a, 0x111111, 0xe0c080][k % 5] });
  const mk = (look, x, z, ry) => { const h = new Human(look); h.g.position.set(x, groundAtClub(x, z), z); h.g.rotation.y = ry; h.gun.visible = false; return h; };
  CLUB.dancers.push({ h: mk(dancerLook(0), X, CLUB.pole.z - 0.6, Math.PI), pole: CLUB.pole, ang: 0, style: 2 });
  CLUB.podiums.forEach((p, k) => CLUB.dancers.push({ h: mk(dancerLook(k + 1), p.x, p.z, Math.PI + (k ? 0.5 : -0.5)), pole: p, ang: k * 3, style: k }));
  CLUB.bartender = mk({ shirt: 0x111111, sleeves: 0x111111, pants: 0x111111, skin: SK[1], hair: 0x6a2a1a }, X - HW + 1.6, Z - 1, Math.PI / 2);
  CLUB.dj = mk({ shirt: 0x2a2a2a, pants: 0x1a1a1a, skin: SK[3], beanie: 0xff4fd8, shades: true }, X + HW - 1.2, Z - 1, -Math.PI / 2);
  for (let k = 0; k < 6; k++) CLUB.crowd.push({ h: mk({ shirt: pick(SHIRTS), pants: pick(PANTS), skin: pick(SK), hair: pick(HAIRS) }, X - 4.5 + (k % 3) * 4 + rand(-0.6, 0.6), Z - 3 + Math.floor(k / 3) * 3 + rand(-0.5, 0.5), rand(-0.5, 0.5)), style: 1, off: rand(0, 6) });
  for (let k = 0; k < 4; k++) CLUB.crowd.push({ h: mk({ shirt: pick(SHIRTS), pants: pick(PANTS), skin: pick(SK), hair: pick(HAIRS) }, X - 4 + k * 2.6, Z + HD - 8.4, 0), style: 'cheer', off: rand(0, 6) });
  for (const sx of [-1, 1]) for (let k = 0; k < 2; k++) CLUB.seated.push(mk({ shirt: pick(SHIRTS), pants: pick(PANTS), skin: pick(SK), hair: pick(HAIRS) }, X + sx * 9.5 - 1.8 + k * 3.4, Z - HD + 1.55, 0));
  g.visible = false; CLUB.built = true;
}
function groundAtClub(x, z) {
  for (const p of CLUB.podiums || []) if (dist2(x, z, p.x, p.z) < 1.3 * 1.3) return 1;
  if (Math.abs(x - INT.x) < 6 && z > INT.z + INT.hd - 7.4) return 0.8;
  return 0;
}
// ---------------------------------------------------------------- outside: entrance, bouncer
function buildClubEntrance() {
  const b = specialPos('club'); CLUB.block = b;
  const door = frontOf(b, 2.2);
  CLUB.door = door;
  CLUB.bouncer = new Human({ shirt: 0x111111, sleeves: 0x111111, pants: 0x111111, skin: 0x5c3a26, hair: 0x0a0a0a, shades: true });
  CLUB.bouncer.gun.visible = false; CLUB.bouncer.g.position.set(door.x + 2.6, CURB, door.z + 1.2); CLUB.bouncer.g.rotation.y = Math.PI;
  const rope = new THREE.Mesh(new THREE.BoxGeometry(3, 0.05, 0.05), new THREE.MeshBasicMaterial({ color: 0xb3122e })); rope.position.set(door.x - 3.4, CURB + 0.9, door.z + 0.6); worldGroup.add(rope);
  for (const dx of [-4.9, -1.9]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 1, 8), new THREE.MeshStandardMaterial({ color: 0xffc23d, metalness: 0.8, roughness: 0.3 })); post.position.set(door.x + dx, CURB + 0.5, door.z + 0.6); worldGroup.add(post); }
  const add = (type, pos, r, color, check, extra = {}) => { const m = makeMarker(color, r * 0.6, 1.6, extra.arrow !== false); m.position.copy(pos); POI.push(Object.assign({ type, pos, r, marker: m, color, custom: true, check }, extra)); };
  add('club', door, 2.4, 0xff4fd8, () => {
    if (player.car) return { prompt: 'The Velvet Room: park up and walk in.' };
    if (wanted.stars > 0) return { prompt: "The bouncer won't let you in with the cops on your tail." };
    if (mission && !mission.side) return { prompt: 'Finish the job first, then party.' };
    return { prompt: `Press <kbd>${keyName('use')}</kbd> to enter <b>The Velvet Room</b>`, act: enterClub };
  }, { name: 'Velvet Room', icon: 'C' });
  const X = INT.x, Z = INT.z, HD = INT.hd, HW = INT.hw;
  const inside = { hidden: true, arrow: false };
  add('clubexit', new V3(X, 0, Z - HD + 1.6), 1.3, 0xffffff, () => ({ prompt: `Press <kbd>${keyName('use')}</kbd> to leave the club`, act: exitClub }), inside);
  add('clubbar', new V3(X - HW + 4.9, 0, Z - 1), 1.6, 0xffc23d, () => ({ prompt: `Press <kbd>${keyName('use')}</kbd> to buy a drink: $20`, act: buyDrink }), inside);
  add('clubtip', new V3(X, 0, Z + HD - 8.6), 1.6, 0xff4fd8, () => ({ prompt: `Press <kbd>${keyName('use')}</kbd> to tip the dancers: $10`, act: tipDancer }), inside);
  add('clubvip', new V3(X + 4.6, 0, Z + HD - 8.6), 1.4, 0xffd23d, () => ({ prompt: `Press <kbd>${keyName('use')}</kbd> for the VIP stage show: $150`, act: vipShow }), inside);
  add('clubdj', new V3(X + HW - 4.6, 0, Z - 1), 1.5, 0x22e4ff, () => ({ prompt: `Press <kbd>${keyName('use')}</kbd> to request a track`, act: requestTrack }), inside);
}
// ---------------------------------------------------------------- enter / leave
function enterClub() {
  SFX.ui();
  fade(() => {
    const v = vehicles.find(v => v.stolen && !v.dead && dist2(v.pos.x, v.pos.z, player.pos.x, player.pos.z) < 60 * 60);
    if (v) { v.persistent = true; CLUB.parked = v; }
    game.inClub = true; document.body.classList.add('inclub'); CLUB.group.visible = true;
    player.pos.set(INT.x, 0, INT.z - INT.hd + 3); player.vel.set(0, 0, 0); player.heading = 0; cam.yaw = 0; cam.pitch = -0.12;
    radio.override = CLUB_TRACKS[CLUB.track]; setRadio(true); if (musicBus) musicBus.gain.value = Math.max(0.35, settings.music) * 0.75;
    say('bartender', "Welcome to the Velvet Room! Drinks at the bar, the show's on the stage.");
  });
}
function exitClub() {
  SFX.ui();
  fade(() => {
    game.inClub = false; document.body.classList.remove('inclub'); CLUB.group.visible = false; CLUB.vip = false;
    player.pos.set(CLUB.door.x, CURB, CLUB.door.z - 3.2); player.vel.set(0, 0, 0); player.heading = Math.PI; cam.yaw = Math.PI; cam.pitch = -0.15;
    radio.override = null; setRadio(false); if (musicBus) musicBus.gain.value = settings.music * 0.55;
    cineLight.intensity = 0;
    if (CLUB.parked) { CLUB.parked.persistent = false; CLUB.parked = null; }
  });
}
function pay(n) { if (hooks.owns('club')) return true; if (player.money < n) { toast(`You need <b>${fmtMoney(n)}</b>.`); SFX.fail(); return false; } addMoney(-n, true); return true; }
function buyDrink() {
  if (!pay(20)) return;
  player.drunk = Math.min(3, (player.drunk || 0) + 1); player.drunkT = 25 + player.drunk * 10;
  if (AC) { const t = AC.currentTime; tone('sine', 2100, t, 0.25, 0.08); tone('sine', 2650, t + 0.06, 0.2, 0.06); }
  say('bartender', player.drunk >= 3 ? 'Easy, tiger. That one is your last.' : pick(['One Velvet Sunrise, coming up.', 'Here you go. Enjoy.', 'On the house? Nice try. That is twenty.']));
}
function tipDancer() {
  if (!pay(10)) return;
  CLUB.dancers.forEach(d => d.spin = 1.6);
  for (let k = 0; k < 18; k++) glow.emit(INT.x + rand(-3, 3), rand(1.5, 3), CLUB.pole.z - 1 + rand(-1, 1), { vx: rand(-1, 1), vy: rand(0.5, 2), vz: rand(-1, 1), life: rand(1, 2), size: 0.22, end: 0.1, grav: 1.5, color: 0x5cff8a });
  SFX.cash(); say('dancer', pick(['Thanks, hon!', "You're sweet!", 'Big tipper in the house!']));
}
function requestTrack() {
  CLUB.track = (CLUB.track + 1) % CLUB_TRACKS.length; radio.override = CLUB_TRACKS[CLUB.track]; radio.step = 0;
  say('dj', pick(['You got it, boss!', 'Turning it up!', "This one's a banger!"]));
}
function vipShow() {
  if (!pay(150)) return;
  CLUB.vip = true; const P = CLUB.pole;
  playScene({ title: 'VIP SHOW', sub: 'THE VELVET ROOM', S: player.pos.clone(), face: 0, player: 'keep', cast: [], lines: [
    { who: 'host', shot: { pos: [P.x - 7, 3.4, P.z - 8], look: [P.x, 2, P.z], drift: [7, -0.6, 0], fov: 55 }, text: 'Ladies and gentlemen, welcome to the main event at the Velvet Room!' },
    { who: 'host', shot: { pos: [P.x + 4, 1.1, P.z - 3.4], look: [P.x, 2.6, P.z], drift: [-2.5, 0.4, 0], fov: 50 }, text: 'Put your hands together for the one and only Starla!' },
    { who: 'dancer', shot: { pos: [P.x, 2.3, P.z - 4.4], look: [P.x, 2.2, P.z], drift: [0, 0.2, 1.2], fov: 45 }, text: "This one's for you, high roller!" },
    { who: 'host', shot: { pos: [P.x - 8, 4.6, P.z - 2], look: [P.x, 2, P.z], drift: [2, -1, -4], fov: 55 }, text: 'Remember, folks: tip your bartenders, and get a cab home!' },
  ] }, () => { CLUB.vip = false; toast('What a show. Respect +1.', 2.5); });
}
// ---------------------------------------------------------------- per-frame
let tileT = 0;
function updateClub(dt) {
  if (!CLUB.built) return;
  if (CLUB.bouncer) { const f = focusPos(); const near = dist2(f.x, f.z, CLUB.door.x, CLUB.door.z) < 25 * 25; CLUB.bouncer.pose(near ? 'cross' : 'hips', game.elapsed, false); }
  if (player.drunkT > 0) { player.drunkT -= dt; if (player.drunkT <= 0) { player.drunk = 0; toast('You sobered up.', 2); } }
  if (!game.inClub) return;
  const t = (CLUB.t += dt), X = INT.x;
  for (const d of CLUB.dancers) {
    d.spin = Math.max(0, (d.spin || 0) - dt);
    const fast = CLUB.vip || d.spin > 0;
    d.ang += dt * (fast ? 2.2 : 0.7);
    const r = 0.6, px = d.pole.x + Math.sin(d.ang) * r, pz = d.pole.z + Math.cos(d.ang) * r;
    d.h.g.position.set(px, groundAtClub(px, pz), pz);
    d.h.g.rotation.y = d.ang + Math.PI + (fast ? Math.sin(t * 4) * 0.4 : 0);
    const style = fast ? (Math.floor(t * 1.5) % 3) : (Math.floor((t + d.ang) / 4) % 2 ? d.style : 2);
    d.h.dance(t * (fast ? 1.4 : 1) + d.ang, style);
  }
  for (const c of CLUB.crowd) {
    if (c.style === 'cheer') { const k = Math.floor(t / 2 + c.off) % 3; if (k === 0 || CLUB.vip) c.h.dance(t + c.off, 0); else c.h.pose('idle', t + c.off, false); }
    else c.h.dance(t * 0.9 + c.off, (Math.floor(t / 5 + c.off) % 2));
  }
  for (const s of CLUB.seated) s.sit(t);
  CLUB.bartender.pose(Math.floor(t / 3) % 2 ? 'idle' : 'hips', t, false);
  CLUB.dj.dance(t, 1); CLUB.dj.legL.rotation.x = CLUB.dj.legR.rotation.x = 0;
  CLUB.ball.rotation.y += dt * 0.8;
  CLUB.cones.forEach((c, k) => { const a = t * (CLUB.vip ? 2.2 : 0.9) + c.userData.ph; c.rotation.set(Math.sin(a) * 0.55, 0, Math.cos(a * 1.3) * 0.5); c.material.opacity = CLUB.vip ? 0.18 : 0.1; });
  tileT -= dt;
  if (tileT <= 0) {
    tileT = 60 / 118 / 2; const col = new THREE.Color(), pal = [0xff4fd8, 0x22e4ff, 0xffc23d, 0x8a5cff, 0x1a0a1a];
    for (let i = 0; i < 24; i++) { col.set(pal[(i * 7 + Math.floor(t * 4)) % pal.length]).multiplyScalar(0.55); CLUB.tiles.setColorAt(i, col); }
    CLUB.tiles.instanceColor.needsUpdate = true;
  }
  if (CLUB.vip && Math.random() < dt * 25) glow.emit(X + rand(-5, 5), INT.h - 0.5, CLUB.pole.z - rand(0, 3), { vy: -1.5, vx: rand(-0.5, 0.5), life: 2.5, size: 0.14, end: 0.1, grav: 0.4, color: pick([0xff4fd8, 0xffc23d, 0x22e4ff]) });
  if (game.state !== 'cutscene') { cineLight.position.set(X, 4.5, INT.z + 1); cineLight.distance = 34; cineLight.color.setHex(0xffb0e8); cineLight.intensity = 40; }
}
function applyDrunk() {
  const d = player.drunk || 0; if (!d) return;
  const t = game.elapsed;
  if (player.car) I.steer = clamp(I.steer + Math.sin(t * 1.3) * 0.18 * d, -1, 1);
  else if (Math.hypot(I.mx, I.my) > 0.2) { I.mx += Math.sin(t * 1.7) * 0.22 * d; }
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get CLUB() { return CLUB; }, get INT() { return INT; }, get collideInterior() { return collideInterior; } });

export { CLUB, applyDrunk, buildClub, buildClubEntrance, updateClub };

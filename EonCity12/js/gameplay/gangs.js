// gameplay/gangs.js — gangs, turf, graffiti tags and gang wars
// Code moved verbatim from the single-file EonCity.html (former section 14_streetlife)
import * as THREE from 'three';
import { hooks, defineHooks } from '../core/hooks.js';
import { V3, clamp, dist2, mulberry32, pick, rand, randi } from '../core/utils.js';
import { game } from '../core/state.js';
import { camera } from '../core/renderer.js';
import { I } from '../core/input.js';
import { AC, att, noise } from '../audio/audio-core.js';
import { SFX } from '../audio/sfx.js';
import { BLOCK, CURB, HALF, SIDEW, blocks, cellOf, worldGroup } from '../world/grid.js';
import { canvasTex } from '../world/textures.js';
import { cornerPos, lineClear } from '../world/city.js';
import { addTracer, glow } from '../core/particles.js';
import { HAIRS, SKINS } from '../entities/human.js';
import { Vehicle, vehicles } from '../entities/vehicle.js';
import { laneSeg, validDir } from '../world/navigation.js';
import { addMoney, cam, focusPos, keyName, lerpAngle, player } from './player.js';
import { _hp, _m, gunshotEvent } from './combat.js';
import { Ped, peds } from './peds.js';
import { crime } from './police.js';
import { bigText, setPrompt, toast } from '../ui/hud.js';
import { textMsg } from './phone.js';
import { addCustomPOI } from './business.js';

// ---------------------------------------------------------------- gangs, turf & graffiti
const GANGS = {
  serpents: { name: 'Serpents', color: 0x2ee06a, css: '#2ee06a', shirt: 0x1f6b3a, pants: 0x111111, car: 0x1f6b3a, words: ['SRPNTZ', 'SSS', 'SERPS'], area: [6, 8, 0, 3] },
  kings: { name: 'Westside Kings', color: 0xffc61a, css: '#ffc61a', shirt: 0x5a2d91, pants: 0x1a1a2a, car: 0x5a2d91, words: ['KINGZ', 'WSK', 'K1NGS'], area: [0, 2, 0, 2] },
  crows: { name: 'Crows', color: 0x4f8bff, css: '#4f8bff', shirt: 0x14213d, pants: 0x2b2b2b, car: 0x14213d, words: ['CROWS', 'KAW', 'CRW'], area: [0, 3, 7, 8] },
};
const GANG_IDS = Object.keys(GANGS);
const TAGS = [];
const gangOf = (x, z) => { const i = cellOf(x), j = cellOf(z); for (const id of GANG_IDS) { const a = GANGS[id].area; if (i >= a[0] && i <= a[1] && j >= a[2] && j <= a[3]) return id; } return null; };
const turfOwner = id => { const t = TAGS.filter(q => q.gang === id), mine = t.filter(q => q.owner === 'player').length; return mine > t.length / 2 ? 'player' : id; };
const turfHeld = id => TAGS.every(q => q.gang !== id || q.owner === 'player');
// London gang look on the Gangster1 base model: puffer jacket over a hoodie (hood up), ski mask, joggers, gloves.
// Every member wears something in the gang's colours: the hoodie, the puffer or the joggers
const mixHex = (a, b, t) => { const A = new THREE.Color(a), B = new THREE.Color(b); return A.lerp(B, t).getHex(); };
function gangLookGlb(id) {
  const G = GANGS[id], r = Math.random(), dark = c => mixHex(mixHex(c, 0x3a3a3a, 0.35), 0x0a0a0a, 0.55);
  const look = { glb: true, role: 'gang', female: false, age: 'adult', skin: pick(SKINS), outer: 'puffer', top: 'hoodie', bottom: 'joggers',
    outerC: pick([0x101010, 0x141414, 0x1b1b1d, 0x232427, 0x151a24, 0x23261d]), shirt: pick([0x3a3a3c, 0x2a2a2c, 0x1a1a1a, 0x4a4b4e, 0x5b5c5f]),
    pants: pick([0x101010, 0x161616, 0x232325, 0x2e2f33, 0x161a26]), mask: Math.random() < 0.85 ? pick([0x0a0a0a, 0x101010, 0x151515]) : pick([0x1c1f2a, 0x26221c]),
    shoes: 0x151515, bodyT: pick(['avg', 'avg', 'slim', 'heavy']), build: rand(0.98, 1.06), armed: false };
  if (r < 0.45) look.shirt = dark(G.color); else if (r < 0.75) look.outerC = G.shirt; else look.pants = dark(G.shirt);
  return look;
}
function gangLook(id) {
  if (hooks.glbPeopleReady && hooks.glbPeopleReady({ role: 'gang' })) return gangLookGlb(id);
  const G = GANGS[id], r = Math.random();
  const skin = pick(SKINS), look = { shirt: r < 0.6 ? G.shirt : 0x1a1a1a, sleeves: Math.random() < 0.4 ? skin : G.shirt, pants: G.pants, skin, hair: pick(HAIRS), hairStyle: pick(['buzz', 'short', 'afro', 'mohawk', 'slick']), shoes: pick([0xf2f2f2, 0x151515, G.color]), build: rand(0.98, 1.07) };
  if (Math.random() < 0.3) look.jacket = Math.random() < 0.5 ? G.shirt : 0x1a1a1a; if (Math.random() < 0.3) look.beard = true;
  if (r < 0.35) { look.cap = true; look.capColor = G.color; } else if (r < 0.75) look.beanie = G.color; else look.shades = true;
  return look;
}
// spray-paint style tag textures
const tagTexCache = {};
function tagTex(word, color, seed) {
  const key = word + color + seed; if (tagTexCache[key]) return tagTexCache[key];
  const rnd = mulberry32(seed * 977 + word.length * 31);
  const t = canvasTex(512, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.save(); g.translate(w / 2, h / 2); g.rotate((rnd() - 0.5) * 0.25);
    const fs = Math.min(200, 880 / word.length); g.font = `900 ${fs}px Impact, "Arial Black", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 26; g.strokeStyle = '#0b0b0b'; g.strokeText(word, 0, 6);
    g.lineWidth = 12; g.strokeStyle = '#ffffff'; g.strokeText(word, 0, 6);
    g.fillStyle = color; g.fillText(word, 0, 6);
    // drips
    g.fillStyle = color; for (let k = 0; k < 9; k++) { const x = (rnd() - 0.5) * fs * word.length * 0.55, y = fs * 0.3 + rnd() * 10; g.fillRect(x, y, 4 + rnd() * 3, 18 + rnd() * 40); }
    // overspray speckle
    for (let k = 0; k < 500; k++) { g.globalAlpha = rnd() * 0.5; g.fillRect((rnd() - 0.5) * w * 0.9, (rnd() - 0.5) * h * 0.8, 2, 2); }
    g.restore();
  });
  t.premultiplyAlpha = false; tagTexCache[key] = t; return t;
}
const playerTagTex = s => tagTex(['EON', 'E0N', 'EONZ'][s % 3], '#22e4ff', 900 + s);
function buildTags() {
  let id = 0;
  for (const gid of GANG_IDS) {
    const G = GANGS[gid], [i0, i1, j0, j1] = G.area;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const b = blocks[i][j]; if (!b || b.type !== 'city' || b.special) continue;
      // find a building wall that faces the street, wide enough for a tag
      let best = null;
      for (const a of b.boxes) {
        if (a.bottom !== undefined || a.top - CURB < 4) continue;
        const faces = [[a.minZ, (a.minX + a.maxX) / 2, 0, -1, a.maxX - a.minX, b.cz - BLOCK / 2 + SIDEW - a.minZ], [a.maxZ, (a.minX + a.maxX) / 2, 0, 1, a.maxX - a.minX, a.maxZ - (b.cz + BLOCK / 2 - SIDEW)],
          [a.minX, (a.minZ + a.maxZ) / 2, -1, 0, a.maxZ - a.minZ, b.cx - BLOCK / 2 + SIDEW - a.minX], [a.maxX, (a.minZ + a.maxZ) / 2, 1, 0, a.maxZ - a.minZ, a.maxX - (b.cx + BLOCK / 2 - SIDEW)]];
        for (const [edge, mid, nx, nz, width, gap] of faces) {
          if (width < 5 || gap < -4.5) continue;              // must be at most ~4.5 m back from the pavement
          const sc = width - Math.abs(gap) * 2 + ((i * 3 + j) % 4 === faces.indexOf(faces.find(f => f[0] === edge)) ? 3 : 0);
          if (!best || sc > best.sc) best = { sc, x: nz ? mid : edge + nx * 0.06, z: nz ? edge + nz * 0.06 : mid, nx, nz, b };
        }
      }
      if (!best) continue;
      const seed = id * 7 + 3, mat = new THREE.MeshLambertMaterial({ map: tagTex(pick2(G.words, seed), G.css, seed), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.1), mat); m.position.set(best.x, CURB + 1.85, best.z); m.rotation.y = Math.atan2(best.nx, best.nz); worldGroup.add(m);
      TAGS.push({ id: id++, gang: gid, owner: gid, x: best.x, z: best.z, nx: best.nx, nz: best.nz, mesh: m, mat, seed, standX: best.x + best.nx * 1.6, standZ: best.z + best.nz * 1.6, fade: 1 });
    }
  }
  for (const t of TAGS) { const o = addCustomPOI('tag', new V3(t.standX, CURB, t.standZ), 2.2, GANGS[t.gang].color, '✱', () => tagCheck(t)); o.hidden = true; o.noMarker = true; o.marker.visible = false; t.poi = o; }
}
const pick2 = (arr, seed) => arr[seed % arr.length];
function setTagOwner(t, owner, animate) {
  t.owner = owner;
  t.mat.map = owner === 'player' ? playerTagTex(t.seed) : tagTex(pick2(GANGS[t.gang].words, t.seed + (animate ? 1 : 0)), GANGS[t.gang].css, t.seed + (animate ? 1 : 0));
  t.mat.needsUpdate = true; t.fade = animate ? 0 : 1; t.mat.opacity = t.fade;
}
// player tagging
const SPRAY = { t: 0, tag: null, dur: 2.6 };
function tagCheck(t) {
  if (player.car || SPRAY.tag) return null;
  if (t.owner === 'player') return { prompt: '<b>Your tag.</b> Eon crew turf.' };
  return { prompt: `Press <kbd>${keyName('use')}</kbd> to spray over the <b style="color:${GANGS[t.gang].css}">${GANGS[t.gang].name}</b> tag`, act: () => startSpray(t) };
}
function startSpray(t) { SPRAY.tag = t; SPRAY.t = 0; player.heading = Math.atan2(-t.nx, -t.nz); cam.yaw = lerpAngle(cam.yaw, player.heading, 0.5); crime('vandal', player.pos); gangAlert(t.gang, player.pos, 30, true); }
function updateSpray(dt) {
  const t = SPRAY.tag; if (!t) return;
  if (player.car || player.dead || game.state !== 'play' || Math.hypot(I.mx || 0, I.my || 0) > 0.3 || dist2(player.pos.x, player.pos.z, t.standX, t.standZ) > 9) { SPRAY.tag = null; return; }
  SPRAY.t += dt; player.vel.x = player.vel.z = 0; player.heading = Math.atan2(-t.nx, -t.nz);
  const h = player.human; h.armR.rotation.set(-1.6 + Math.sin(SPRAY.t * 9) * 0.25, 0, Math.cos(SPRAY.t * 7) * 0.3); h.foreR.rotation.set(-0.15, 0, 0);
  sprayMist(player.pos.x + Math.sin(player.heading) * 0.6, CURB + 1.6 + Math.sin(SPRAY.t * 5) * 0.4, player.pos.z + Math.cos(player.heading) * 0.6, -t.nx, -t.nz, 0x22e4ff);
  if (SPRAY.t > 0.3 && SPRAY.t - dt <= 0.3) sprayHiss(player.pos);
  t.mat.opacity = SPRAY.t < SPRAY.dur * 0.5 ? 1 - SPRAY.t / (SPRAY.dur * 0.5) : 0;
  setPrompt(`Spraying… <b>${Math.round(SPRAY.t / SPRAY.dur * 100)}%</b>`);
  if (SPRAY.t >= SPRAY.dur) {
    SPRAY.tag = null; setTagOwner(t, 'player', true); t.fade = 0.5;
    player.stats.tags = (player.stats.tags || 0) + 1; addMoney(50, true); SFX.cash();
    const left = TAGS.filter(q => q.gang === t.gang && q.owner !== 'player').length;
    if (left === 0) {
      addMoney(2500, true); SFX.pass();
      bigText('TURF TAKEN', `${GANGS[t.gang].name} territory is now <b style="color:#22e4ff">Eon crew</b> turf · +$2,500`, '#22e4ff', 4.5);
      for (const p of peds) if (p.gang === t.gang && p.alive && !p.mission) { p.aggro = true; }
    } else toast(`Tag sprayed. <b>${left}</b> ${GANGS[t.gang].name} tag${left > 1 ? 's' : ''} left on this turf.`, 3);
  }
}
function sprayMist(x, y, z, nx, nz, color) {
  for (let k = 0; k < 2; k++) glow.emit(x, y, z, { vx: nx * rand(2.5, 4) + rand(-0.5, 0.5), vy: rand(-0.3, 0.4), vz: nz * rand(2.5, 4) + rand(-0.5, 0.5), life: rand(0.2, 0.4), size: 0.3, end: 0.9, color });
}
function sprayHiss(pos) { if (!AC) return; const d = camera.position.distanceTo(pos); noise(AC.currentTime, 1.6, att(d, 0.08), 'highpass', 3500); }
// ---------------------------------------------------------------- gang members
const GANGSTATE = { hostile: {}, warT: 150, raidT: 200, spawnT: 0, cars: 0, groups: new Map() };
function gangAlert(gid, pos, r, vsPlayer) {
  for (const p of peds) if (p.alive && p.gang === gid && dist2(p.pos.x, p.pos.z, pos.x, pos.z) < r * r) { p.aggro = true; if (vsPlayer) p.foe = 'player'; if (p.state !== 'fight') p.state = 'fight'; p.h.gun.visible = true; }
  if (vsPlayer) GANGSTATE.hostile[gid] = 45;
}
function spawnGangster(gid, x, z, state) {
  const p = new Ped('gang', x, z, { look: gangLook(gid) }); p.gang = gid; p.health = 70; p.state = state || 'hang'; p.h.gun.visible = false;
  if (GANGSTATE.hostile[gid] > 0) { p.aggro = true; p.foe = 'player'; p.state = 'fight'; p.h.gun.visible = true; }
  return p;
}
function nearestFoe(p, range) {
  let best = null, bd = range * range;
  for (const q of peds) {
    if (!q.alive || q === p) continue;
    const rival = (q.kind === 'gang' && q.gang !== p.gang) || (q.kind === 'cop' && (p.copFight || q.gangFoe === p.gang));
    if (!rival) continue;
    const d = dist2(q.pos.x, q.pos.z, p.pos.x, p.pos.z); if (d < bd) { bd = d; best = q; }
  }
  return best;
}
function shootPed(p, dt, q, rate = 1, acc = 0.45, dmg = 14) {
  p.heading = lerpAngle(p.heading, Math.atan2(q.pos.x - p.pos.x, q.pos.z - p.pos.z), 1 - Math.exp(-12 * dt));
  p.shootT -= dt; if (p.shootT > 0) return;
  p.shootT = rand(0.8, 1.4) / rate;
  _m.set(0, -0.8, 0.035); p.h.g.updateMatrixWorld(true); p.h.armR.localToWorld(_m);
  const d = Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z), hit = Math.random() < clamp(acc - d * 0.01, 0.12, 0.6);
  _hp.set(q.pos.x + (hit ? 0 : rand(-1.2, 1.2)), q.pos.y + 1.2 + (hit ? 0 : rand(-0.3, 0.8)), q.pos.z + (hit ? 0 : rand(-1.2, 1.2)));
  addTracer(_m, _hp); glow.emit(_m.x, _m.y, _m.z, { life: 0.05, size: 0.6, end: 0.2, color: 0xffd080 });
  SFX.shot('pistol', camera.position.distanceTo(p.pos)); gunshotEvent(p.pos, false);
  if (hit) { _hv2.set(q.pos.x - p.pos.x, 0, q.pos.z - p.pos.z).normalize(); q.hurt(dmg, _hv2, 'npc'); if (q.kind === 'gang') { q.aggro = true; q.state = 'fight'; q.h.gun.visible = true; } if (q.kind === 'cop' && p.gang) q.gangFoe = p.gang; }
}
const _hv2 = new V3();
// the AI for a gang member; returns true while aiming
function gangAI(p, dt) {
  const f = focusPos();
  if (p.state === 'fight' || p.aggro) {
    p.state = 'fight'; p.h.gun.visible = true;
    // pick a target: the player if they're the problem, otherwise rivals or cops
    let q = null, tp = null;
    const pd = Math.hypot(f.x - p.pos.x, f.z - p.pos.z);
    if (p.foe === 'player' && !player.dead && pd < 70) tp = f;
    else { p.tgtT = (p.tgtT || 0) - dt; if (p.tgtT <= 0 || !p.tgt || !p.tgt.alive) { p.tgtT = 1; p.tgt = nearestFoe(p, p.warUntil > game.elapsed ? 80 : 45); } q = p.tgt; if (q) tp = q.pos; }
    if (!tp) { p.calmT = (p.calmT || 0) + dt; if (p.calmT > 12) { p.aggro = false; p.state = 'hang'; p.calmT = 0; p.h.gun.visible = false; } p.civAIwalk(dt); return false; }
    p.calmT = 0;
    const sees = p.canSee(tp.x, tp.y + 1.2, tp.z, dt, 50), d = Math.hypot(tp.x - p.pos.x, tp.z - p.pos.z);
    if (sees && d < 30) { if (q) shootPed(p, dt, q); else p.shootAt(dt, tp, !!player.car, 1.0, 0.5, 7); if (d > 10) p.moveToward(tp.x, tp.z, 1.5, dt); return true; }
    let a = Math.atan2(tp.x - p.pos.x, tp.z - p.pos.z); if (p.stuckT > 0.6) { p.sideT = 1; p.side = Math.random() < 0.5 ? -1.3 : 1.3; p.stuckT = 0; } if (p.sideT > 0) { p.sideT -= dt; a += p.side; }
    p.moveToward(p.pos.x + Math.sin(a) * 5, p.pos.z + Math.cos(a) * 5, 5.2, dt, true);
    return false;
  }
  // provoked by the player pointing a gun at the crew, or a rival walking up
  if (p.state === 'hang') {
    const c = p.hangAt; if (!c) { p.state = 'walk'; return false; }
    const d = p.moveToward(c.x, c.z, 1.4, dt);
    if (d < 0.3) { p.heading = lerpAngle(p.heading, Math.atan2(c.cx - p.pos.x, c.cz - p.pos.z), 1 - Math.exp(-4 * dt)); p.speedNow = 0; }
    p.rivalT = (p.rivalT || 0) - dt;
    if (p.rivalT <= 0) { p.rivalT = 0.8; const r = nearestFoe(p, 28); if (r && r.kind === 'gang' && lineClear(p.pos.x, 1.6, p.pos.z, r.pos.x, 1.6, r.pos.z)) gangAlert(p.gang, p.pos, 25, false); }
    return false;
  }
  if (p.state === 'tagwalk') {
    const t = p.tagTarget; if (!t) { p.state = 'hang'; return false; }
    p.walkT = (p.walkT || 0) + dt;
    if (p.stuckT > 0.6) { p.stuckT = 0; p.sideT = 1.1; p.side = Math.random() < 0.5 ? -1.4 : 1.4; }
    const dd = Math.hypot(t.standX - p.pos.x, t.standZ - p.pos.z); let a = Math.atan2(t.standX - p.pos.x, t.standZ - p.pos.z);
    if (p.sideT > 0) { p.sideT -= dt; a += p.side; }
    const d = p.sideT > 0 ? (p.moveToward(p.pos.x + Math.sin(a) * 3, p.pos.z + Math.cos(a) * 3, 1.8, dt, true), dd) : p.moveToward(t.standX, t.standZ, 1.8, dt, dd > 2.5);
    if (p.walkT > 45) { p.state = 'hang'; p.tagTarget = null; p.walkT = 0; return false; }
    if (d < 0.6) { p.state = 'tagging'; p.t = 0; p.walkT = 0; if (t.owner === 'player') { t.mat.opacity = 1; } }
    return false;
  }
  if (p.state === 'tagging') {
    const t = p.tagTarget; p.t += dt; p.heading = Math.atan2(-t.nx, -t.nz);
    if (p.t > 0.25 && p.t - dt <= 0.25) sprayHiss(p.pos);
    sprayMist(p.pos.x + Math.sin(p.heading) * 0.6, CURB + 1.6 + Math.sin(p.t * 5) * 0.4, p.pos.z + Math.cos(p.heading) * 0.6, -t.nx, -t.nz, GANGS[p.gang].color);
    if (p.t > 1.5 && !p.flipped) { p.flipped = true; const was = t.owner; setTagOwner(t, p.gang, true); if (was === 'player' && dist2(f.x, f.z, t.x, t.z) < 160 * 160) toast(`<b style="color:${GANGS[p.gang].css}">${GANGS[p.gang].name}</b> re-tagged a wall on your turf!`, 3); }
    if (p.flipped) t.fade = Math.min(1, (p.t - 1.5) / 2.5);
    if (p.t > 4.2) { p.flipped = false; p.tagTarget = null; p.state = p.hangAt ? 'hang' : 'walk'; }
    return false;
  }
  p.civAIwalk(dt);
  return false;
}
function gangAfterAnimate(p) {
  if (p.state === 'tagging') { const s = Math.sin(p.t * 9); p.h.armR.rotation.set(-1.6 + s * 0.25, 0, Math.cos(p.t * 7) * 0.3); p.h.foreR.rotation.set(-0.15, 0, 0); }
  else if (p.state === 'hang' && p.speedNow < 0.1) { const k = Math.sin(game.elapsed * 1.3 + p.pos.x); if (k > 0.6) { p.h.armR.rotation.set(-0.6 - (k - 0.6) * 1.2, 0, -0.25); p.h.foreR.rotation.set(-1.2, 0, 0); } p.h.armL.rotation.set(0.15, -0.35, 0.45); p.h.foreL.rotation.set(-1.4, 0, 0); }
}
// keep crews on the corners of gang turf near the player; tagging, wars and raids
function manageGangs(dt) {
  if (game.state !== 'play' && game.state !== 'menu') return;
  for (const id of GANG_IDS) GANGSTATE.hostile[id] = Math.max(0, (GANGSTATE.hostile[id] || 0) - dt);
  for (const t of TAGS) if (t.fade < 1 && !SPRAY.tag) { t.fade = Math.min(1, t.fade + dt * 0.5); t.mat.opacity = t.fade; }
  GANGSTATE.spawnT -= dt; if (GANGSTATE.spawnT > 0) return; GANGSTATE.spawnT = 0.5;
  const f = focusPos(), G = GANGSTATE.groups;
  let calm = 0; for (const p of peds) if (p.kind === 'gang' && p.alive && !p.aggro) calm++;
  for (const gid of GANG_IDS) {
    if (turfHeld(gid)) continue;
    const [i0, i1, j0, j1] = GANGS[gid].area;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const b = blocks[i][j], key = i * 100 + j, d2 = dist2(b.cx, b.cz, f.x, f.z), grp = G.get(key);
      if (!grp && calm < 12 && d2 < 125 * 125 && d2 > 40 * 40 && !b.special && b.type !== 'park') {
        const k = (i * 3 + j) % 4, [cx0, cz0] = cornerPos(i, j, k), cx = cx0 + (k === 1 || k === 2 ? -3 : 3), cz = cz0 + (k >= 2 ? -2 : 2);
        if (dist2(cx, cz, f.x, f.z) < 40 * 40) continue;
        const n = randi(2, 4), members = [];
        for (let m = 0; m < n; m++) { const a = m / n * Math.PI * 2, x = cx + Math.sin(a) * 1.3, z = cz + Math.cos(a) * 1.3, p = spawnGangster(gid, x, z, 'hang'); p.hangAt = { x, z, cx, cz }; members.push(p); }
        G.set(key, { gid, members, b, tagT: rand(20, 60) }); calm += n;
      } else if (grp) {
        grp.members = grp.members.filter(p => peds.includes(p));
        if (d2 > 190 * 190 || !grp.members.length) { for (const p of grp.members) if (p.alive && !p.aggro) p.dispose(); G.delete(key); continue; }
        // send a crew member to (re)tag a nearby wall now and then
        grp.tagT -= 0.5;
        if (grp.tagT <= 0) {
          grp.tagT = rand(40, 90);
          const idle = grp.members.find(p => p.alive && p.state === 'hang'); if (!idle) continue;
          const cands = TAGS.filter(t => t.gang === gid && dist2(t.x, t.z, idle.pos.x, idle.pos.z) < 70 * 70);
          const t = cands.find(q => q.owner === 'player') || (Math.random() < 0.4 ? pick(cands) : null);
          if (t && !peds.some(q => q.tagTarget === t)) { idle.state = 'tagwalk'; idle.tagTarget = t; }
        }
      }
    }
  }
  // drive-bys: gang cars cruising their turf
  let gc = 0; for (const v of vehicles) if (v.gang && !v.dead) gc++;
  if (gc < 2 && Math.random() < 0.15) {
    const gid = gangOf(f.x, f.z) || pick(GANG_IDS), [i0, i1, j0, j1] = GANGS[gid].area;
    if (!turfHeld(gid)) for (let tries = 0; tries < 8; tries++) {
      const i = randi(i0, i1 + 1), j = randi(j0, j1 + 1), d = randi(0, 3); if (!validDir(i, j, d)) continue;
      const s = laneSeg(i, j, d), tt = rand(4, s.len - 4), x = s.ax + s.dx * tt, z = s.az + s.dz * tt, dd = dist2(x, z, f.x, f.z);
      if (dd < 80 * 80 || dd > 200 * 200 || vehicles.some(o => dist2(o.pos.x, o.pos.z, x, z) < 100)) continue;
      const v = new Vehicle(Math.random() < 0.6 ? 'muscle' : 'sedan', x, z, Math.atan2(s.dx, s.dz), GANGS[gid].car);
      v.driver = 'ai'; v.ai = { mode: 'traffic', seg: s, cruise: rand(9, 12) }; v.gang = gid; v.crew = 2; break;
    }
  }
  // turf wars: a rival crew rolls up on a group near you
  GANGSTATE.warT -= 0.5;
  if (GANGSTATE.warT <= 0 && game.state === 'play') {
    GANGSTATE.warT = 10;
    const groups = [...G.values()].filter(g => g.members.some(p => p.alive) && dist2(g.b.cx, g.b.cz, f.x, f.z) < 140 * 140);
    if (groups.length) {
      const g = pick(groups), rival = pick(GANG_IDS.filter(x => x !== g.gid)), m0 = g.members[0].pos;
      let sx = 0, sz = 0, bd = -1;
      for (let k = 0; k < 8; k++) { const a = k / 8 * 6.28, x = m0.x + Math.sin(a) * 34, z = m0.z + Math.cos(a) * 34, d = dist2(x, z, f.x, f.z); if (Math.abs(x) < HALF && Math.abs(z) < HALF && d > bd) { bd = d; sx = x; sz = z; } }
      if (bd > 28 * 28) {
        GANGSTATE.warT = rand(150, 300);
        for (let k = 0; k < 3; k++) { const p = spawnGangster(rival, sx + rand(-2, 2), sz + rand(-2, 2), 'fight'); p.aggro = true; p.h.gun.visible = true; p.tgt = g.members[k % g.members.length]; p.tgtT = 3; p.warUntil = game.elapsed + 90; p.runTo = null; }
        toast(`<b style="color:${GANGS[rival].css}">${GANGS[rival].name}</b> are hitting <b style="color:${GANGS[g.gid].css}">${GANGS[g.gid].name}</b> turf!`, 3.5);
      }
    }
  }
  // raids on turf you've taken
  GANGSTATE.raidT -= 0.5;
  if (GANGSTATE.raidT <= 0 && game.state === 'play') {
    GANGSTATE.raidT = rand(200, 360);
    const mine = TAGS.filter(t => t.owner === 'player' && dist2(t.x, t.z, f.x, f.z) < 180 * 180 && dist2(t.x, t.z, f.x, f.z) > 35 * 35);
    if (mine.length) {
      const t = pick(mine), a = rand(0, 6.28);
      for (let k = 0; k < 3; k++) { const p = spawnGangster(t.gang, t.standX + Math.sin(a) * 30 + rand(-2, 2), t.standZ + Math.cos(a) * 30 + rand(-2, 2), k === 0 ? 'tagwalk' : 'walk'); if (k === 0) p.tagTarget = t; }
      textMsg('rosa', `${GANGS[t.gang].name} crew spotted heading for one of your tags. Defend your turf.`);
    }
  }
}
// gang members in a car get out and fight if you shoot at or ram it
function gangCarHit(v) {
  if (!v.gang || !v.crew || v.dead) return;
  const [fx, fz] = v.fwd();
  for (let k = 0; k < v.crew; k++) { const s = k ? 1 : -1, p = spawnGangster(v.gang, v.pos.x - fz * s * (v.t.W / 2 + 0.8), v.pos.z + fx * s * (v.t.W / 2 + 0.8), 'fight'); p.aggro = true; p.foe = 'player'; p.h.gun.visible = true; }
  v.crew = 0; v.driver = null; v.ai = { mode: 'parked' }; GANGSTATE.hostile[v.gang] = 45;
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get GANGS() { return GANGS; }, get GANGSTATE() { return GANGSTATE; }, get GANG_IDS() { return GANG_IDS; }, get SPRAY() { return SPRAY; }, get TAGS() { return TAGS; }, get buildTags() { return buildTags; }, get gangAI() { return gangAI; }, get gangAfterAnimate() { return gangAfterAnimate; }, get gangAlert() { return gangAlert; }, get gangCarHit() { return gangCarHit; }, get manageGangs() { return manageGangs; }, get setTagOwner() { return setTagOwner; }, get shootPed() { return shootPed; }, get turfHeld() { return turfHeld; }, get updateSpray() { return updateSpray; } });

export { GANGS, GANGSTATE, SPRAY, TAGS, gangAlert, gangLook, spawnGangster };

// gameplay/crowd.js — what makes the streets feel alive: walking groups and couples, people hanging out,
// little things people do (texting, phone calls, window shopping, sitting on benches, chatting),
// personal space, reactions to the player (bumps, near misses, the horn, a drawn gun), varied panic,
// onlookers, dog walkers, voices and screams, and soft contact shadows under everyone.
import * as THREE from 'three';
import { hooks, defineHooks } from '../core/hooks.js';
import { V3, angDiff, clamp, dist2, lerp, pick, rand, randi } from '../core/utils.js';
import { settings } from '../core/settings.js';
import { game } from '../core/state.js';
import { HQ, camera, scene } from '../core/renderer.js';
import { I } from '../core/input.js';
import { AC, noiseBuf, sfxBus, tone } from '../audio/audio-core.js';
import { BLOCK, CURB, N, blocks, cellOf } from '../world/grid.js';
import { collideCircle, cornerPos, groundAt } from '../world/city.js';
import { NIGHT } from '../world/sky.js';
import { inCarBox, vehicles } from '../entities/vehicle.js';
import { cam, camShake, damagePlayer, focusPos, keyName, lerpAngle, player } from './player.js';
import { Ped, peds, solidAt } from './peds.js';
import { wanted } from './police.js';
import { FEMALE, VOICE, subCur, voiceFor } from './dialogue.js';
import { SFX } from '../audio/sfx.js';
import { weather } from '../world/weather.js';
import { PEOPLE_U, faceExpr, faceSay, peopleMat, propGeo, randomCivLook2 } from '../entities/people.js';
import { TALK, blOf, blendTable, listenLayer, lookAt, lookAway, playGesture, setStance, standLayer, talkLayer } from '../entities/body-language.js';
import { PHONE, SPEAK, civSay, civVocal, updateVoices } from './voices.js';
import { animateDog, disposeDog, dogBark, makeDog, updateLeash } from '../entities/dogs.js';

const CROWD = { groups: [], dogs: [], incidents: [], seats: null, hangT: 4, voiceT: 0, screamT: 0, shadow: null, seen: new WeakSet() };
const _v = new V3(), _w = new V3();
let HANDZ = 0.22, HANDGAP = 0.52;
const isCiv = p => p.alive && p.kind === 'civ' && !p.mission && !p.island && !p.runTo;
const cr = p => p.cr || (p.cr = { scene: null, group: null, react: null, look: 0, nextScene: rand(10, 35), chatCool: rand(5, 20), voice: (p.h.look.female ? 'civf' : 'civm') + randi(0, 5), bumps: 0, hurry: 0, fled: false });

// ---------------------------------------------------------------- crowd density through the day
function crowdDensity() {
  const h = game.time;
  let d = h < 5 ? 0.3 : h < 7 ? lerp(0.3, 0.85, (h - 5) / 2) : h < 19 ? 1 : h < 23 ? lerp(1, 0.6, (h - 19) / 4) : 0.4;
  if (weather.rain > 0.3) d *= 0.72;
  return d;
}

// ---------------------------------------------------------------- voices (browser speech) and screams (synth)
const LINES = {
  bump: ['Hey, watch it!', 'Excuse me!', 'What is your problem?', 'Watch where you are going!', 'Rude!', 'Seriously?', 'Easy, pal!', 'Do you mind?'],
  shove: ['Ow! Are you insane?', 'Hey! What the hell?', 'You could have hurt me!', 'Unbelievable!'],
  nearMiss: ['Are you crazy?!', 'Slow down!', 'Learn to drive!', 'Whoa!', 'Maniac!', 'Watch the road!'],
  horn: ["I'm walking here!", 'Alright, alright!', 'Calm down!', 'Yeah, yeah.'],
  gun: ['Whoa, put that away!', 'Is that a gun?', 'I don\'t want any trouble.', 'Easy there...'],
  panic: ['Run!', 'He\'s got a gun!', 'Somebody call the cops!', 'Help!', 'Get down!'],
  gawk: ['Oh my god...', 'Did you see that?', 'Someone call an ambulance!', 'This city, man.', 'No way...'],
  greetDay: ['Morning.', 'Hey.', 'Nice day, huh?', 'Hi there.'], greetNight: ['Evening.', 'Hey.', 'Night.'],
  dog: ['Good boy!', 'Come on, buddy.', 'Leave it!', 'Heel!'],
};
for (let k = 0; k < 6; k++) FEMALE.add('civf' + k);
function say(p, cat, force) {   // a line from the voices library, in this person's own voice
  return civSay(p, cat, { force, expr: cat === 'shove' || cat === 'bump' || cat === 'nearMiss' || cat === 'insultBack' || cat === 'fight' ? 'angry' : cat === 'panic' || cat === 'aimed' || cat === 'scared' ? 'scared' : undefined, hot: cat === 'shove' || cat === 'nearMiss' || cat === 'panic' || cat === 'fight' });
}
function scream(p) {
  if (!AC || CROWD.screamT > 0) return;
  const d = camera.position.distanceTo(p.pos); if (d > 60) return;
  CROWD.screamT = rand(0.4, 1.0); faceExpr(p.h, 'scared', 2); faceSay(p.h, 0.9, 1.4);
  civVocal(p, 'scream', { maxD: 60, vol: 1.1 });
}
function mumble(p, dt) {   // talking we can't make out: speech-like babble in their own voice (real lines on the phone up close)
  if (!AC || game.state !== 'play' || SPEAK.cur === p) return;
  const c = cr(p); c.mumT = (c.mumT || 0) - dt; if (c.mumT > 0) return;
  const d = camera.position.distanceTo(p.pos); if (d > 13) { c.mumT = 1; return; }
  const S = c.scene;
  if (S && S.type === 'call' && d < 12 && Math.random() < 0.6 && civSay(p, pick(PHONE), { maxD: 12 })) { c.mumT = rand(4, 7); return; }
  const len = civVocal(p, 'babble', { vol: S && S.type === 'call' ? 0.4 : 0.5, excited: c.group && c.group.mood === 'argue' });
  faceSay(p.h, len || 0.8); c.mumT = (len || 1) + rand(0.4, 1.8);
}
// ---------------------------------------------------------------- props: a phone for anyone who needs one
function phoneOf(p) {
  const h = p.h;
  if (h.look.prop === 'phone' && h.prop) return h.prop;
  if (!h.tmpPhone) { const m = new THREE.Mesh(propGeo('phone', 0), peopleMat); m.position.set(0, -0.33, 0.035); m.rotation.set(-0.3, 0, 0); h.foreR.add(m); h.tmpPhone = m; }
  return h.tmpPhone;
}
function showPhone(p, on) { const c = cr(p); const ph = phoneOf(p); ph.visible = on || (p.h.look.prop === 'phone' && !c.scene); }

// ---------------------------------------------------------------- park benches (4 per park, 2 seats each)
function seats() {
  if (CROWD.seats) return CROWD.seats;
  const S = [];
  for (const col of blocks) for (const b of col) {
    if (b.type !== 'park') continue;
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2, bx = b.cx + Math.sin(a) * 8, bz = b.cz + Math.cos(a) * 8, ax = Math.cos(a), az = -Math.sin(a);
      for (const s of [-0.55, 0.55]) S.push({ x: bx + ax * s + Math.sin(a) * 0.08, z: bz + az * s + Math.cos(a) * 0.08, h: a + Math.PI, block: b, p: null });
    }
  }
  return (CROWD.seats = S);
}

// ---------------------------------------------------------------- scenes: little things people do
function startScene(p, type, opt = {}) {
  const c = cr(p);
  if (c.scene) endScene(p);
  c.scene = Object.assign({ type, t: 0, dur: 5, face: p.heading }, opt);
  c.baseSpeed = p.walkSpeed;
  if (!c.scene.walking) p.state = 'crowd';
  if (type === 'text' || type === 'call' || (type === 'gawk' && c.scene.film) || (type === 'bench' && c.scene.phone)) showPhone(p, true);
}
function endScene(p, resume = true) {
  const c = cr(p), S = c.scene; if (!S) return;
  if (S.seat && S.seat.p === p) S.seat.p = null;
  if (c.baseSpeed) p.walkSpeed = c.baseSpeed;
  c.scene = null; if (p.h.tmpPhone || p.h.prop) showPhone(p, false);
  if (resume && p.state === 'crowd') { const P = p.path; if (P && P.route && P.ri < P.route.length) p.setWalk(P.dest); else { p.state = 'walk'; p.path = null; } }   // carry on to where they were going
  c.nextScene = rand(14, 45);
}
function nearBuilding(p) {   // walking along a block edge with a building there? → face it
  const P = p.path; if (!P) return null;
  const b = blocks[P.i] && blocks[P.i][P.j]; if (!b || b.type === 'park' || b.type === 'lot') return null;
  const dx = b.cx - p.pos.x, dz = b.cz - p.pos.z, ax = Math.abs(dx), az = Math.abs(dz);
  return ax > az ? Math.atan2(Math.sign(dx), 0) : Math.atan2(0, Math.sign(dz));
}
function pickScene(p) {
  const c = cr(p), L = p.h.look, P = p.path;
  // sit on a park bench?
  if (P && blocks[P.i] && blocks[P.i][P.j] && blocks[P.i][P.j].type === 'park' && L.gait !== 'jog' && Math.random() < 0.55) {
    let best = null, bd = 30 * 30;
    for (const s of seats()) { if (s.p || s.block !== blocks[P.i][P.j]) continue; const d = dist2(s.x, s.z, p.pos.x, p.pos.z); if (d < bd) { bd = d; best = s; } }
    if (best) { best.p = p; startScene(p, 'bench', { seat: best, dur: rand(20, 60), phone: Math.random() < 0.4, sitting: false }); return; }
  }
  if (L.gait === 'jog') { if (Math.random() < 0.5) startScene(p, 'stretch', { dur: rand(3, 5) }); return; }
  const r = Math.random(), wf = nearBuilding(p);
  if (r < 0.2) startScene(p, 'text', { dur: rand(4, 9) });
  else if (r < 0.36) { const walking = Math.random() < 0.55; startScene(p, 'call', { dur: rand(8, 18), walking }); if (walking) p.walkSpeed = c.baseSpeed * 0.7; }
  else if (r < 0.56 && wf !== null) startScene(p, 'window', { dur: rand(5, 12), face: wf, hands: Math.random() < 0.5 ? 'cross' : 'pockets' });
  else if (r < 0.66) startScene(p, 'watch', { dur: 2.4 });
  else if (r < 0.74) startScene(p, 'lace', { dur: 3.4 });
  else if (r < 0.86) startScene(p, 'look', { dur: rand(3.5, 5.5) });
  else if (r < 0.92) startScene(p, 'stretch', { dur: 3 });
  else c.nextScene = rand(8, 20);
}
function sceneMove(p, dt) {
  const c = cr(p), S = c.scene; S.t += dt;
  if (S.type === 'bench') {
    if (!S.sitting) {
      const d = p.moveToward(S.seat.x, S.seat.z, p.walkSpeed, dt);
      if (d < 0.25) { S.sitting = true; S.t = 0; p.pos.x = S.seat.x; p.pos.z = S.seat.z; }
      else if (S.t > 25 || p.stuckT > 2) { endScene(p); return; }
    } else { p.vel.x = p.vel.z = 0; p.heading = lerpAngle(p.heading, S.seat.h, 1 - Math.exp(-8 * dt)); p.pos.x = S.seat.x; p.pos.z = S.seat.z; }
    if (S.sitting && S.t > S.dur) endScene(p);
    return;
  }
  if (S.type === 'gawk') {
    if (!S.there) { const d = p.moveToward(S.spot.x, S.spot.z, p.walkSpeed * 1.2, dt, true); if (d < 0.5 || p.stuckT > 1.5) { S.there = true; S.t = 0; say(p, 'gawk'); } if (S.t > 20) endScene(p); return; }
    p.heading = lerpAngle(p.heading, Math.atan2(S.at.x - p.pos.x, S.at.z - p.pos.z), 1 - Math.exp(-5 * dt));
    if (S.t > S.dur) endScene(p);
    return;
  }
  if (S.type === 'chat') {
    const o = S.with; if (!o || !o.alive || !o.cr || !o.cr.scene || o.cr.scene.with !== p) { endScene(p); return; }
    const d = Math.hypot(o.pos.x - p.pos.x, o.pos.z - p.pos.z);
    if (d < 0.95) { const a = Math.atan2(p.pos.x - o.pos.x, p.pos.z - o.pos.z); p.moveToward(p.pos.x + Math.sin(a), p.pos.z + Math.cos(a), 0.6, dt); }
    p.heading = lerpAngle(p.heading, Math.atan2(o.pos.x - p.pos.x, o.pos.z - p.pos.z), 1 - Math.exp(-6 * dt));
    if (S.t > S.dur) { endScene(p); if (o.cr && o.cr.scene && o.cr.scene.type === 'chat') endScene(o); }
    else if (d < 2.4 && Math.random() < dt * 0.25) mumble(p, 0.3);
    return;
  }
  p.heading = lerpAngle(p.heading, S.face, 1 - Math.exp(-5 * dt));
  if (S.type === 'call') mumble(p, dt);
  if (S.t > S.dur) { endScene(p); if (S.type === 'watch') { c.hurry = 12; } }
}

// ---------------------------------------------------------------- reactions
function react(p, type, opt = {}) { const c = cr(p); if (c.scene) endScene(p, false); c.react = Object.assign({ type, t: 0 }, opt); }
function reactMove(p, dt) {
  const c = cr(p), R = c.react; R.t += dt;
  const fp = R.from || player.pos;
  if (R.type === 'dive') {
    if (R.t < 0.45) { p.moveToward(R.to.x, R.to.z, 6.5, dt); p.heading = lerpAngle(p.heading, Math.atan2(R.to.x - p.pos.x, R.to.z - p.pos.z), 1 - Math.exp(-12 * dt)); }
    if (R.t > 1.6) { c.react = null; if (R.shout) { say(p, 'nearMiss', true); c.react = { type: 'angry', t: 0, from: R.from, dur: 1.6 }; } }
    return;
  }
  if (R.type === 'listen') {
    p.heading = lerpAngle(p.heading, Math.atan2(player.pos.x - p.pos.x, player.pos.z - p.pos.z), 1 - Math.exp(-6 * dt));
    if (!R.done && R.t > 1.05) { R.done = true; talkReply(p, R); if (c.react !== R) return; }
    if (R.t > R.dur) { c.react = null; if (R.then === 'flee') p.flee(player.pos, rand(5, 8)); else if (R.then === 'away') { c.hurry = 4; p.heading += Math.PI; } }
    return;
  }
  if (R.type === 'brawl') { brawlMove(p, R, dt); return; }
  if (R.type === 'stumble') { if (R.t < 0.35) p.moveToward(p.pos.x + R.dx, p.pos.z + R.dz, 2.2, dt); if (R.t > 0.6) c.react = { type: 'angry', t: 0, from: player.pos.clone(), dur: 1.6 }; return; }
  if (R.type === 'down') { if (R.t < 0.25) p.moveToward(p.pos.x + R.dx, p.pos.z + R.dz, 3, dt); if (R.t > 2.6) { c.react = { type: 'angry', t: 0, from: player.pos.clone(), dur: 1.4 }; } return; }
  if (R.type === 'angry' || R.type === 'startle' || R.type === 'nervous' || R.type === 'cower') {
    p.heading = lerpAngle(p.heading, Math.atan2(fp.x - p.pos.x, fp.z - p.pos.z), 1 - Math.exp(-7 * dt));
    if (R.t > (R.dur || 1)) { c.react = null; if (R.then === 'flee') p.flee(fp, rand(5, 9)); else if (R.type === 'nervous' || c.bumps >= 3) { c.bumps = 0; p.flee(fp, 5); } }
  }
}

// ---------------------------------------------------------------- talking to people: greet (G) or insult (V)
const TALKTO = { cool: 0 };
function talkTarget() {
  const P = player; if (P.car || P.plane || P.para || P.dead || P.swim || game.state !== 'play') return null;
  let best = null, bd = 3.4;
  for (const p of peds) {
    if (!isCiv(p) || p.state === 'flee') continue; const c = p.cr; if (c && c.react && (c.react.type === 'brawl' || c.react.type === 'down' || c.react.type === 'cower')) continue;
    const d = Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z); if (d > bd) continue;
    if (Math.abs(angDiff(P.heading, Math.atan2(p.pos.x - P.pos.x, p.pos.z - P.pos.z))) > 1.1 && d > 1.4) continue;
    best = p; bd = d;
  }
  return best;
}
// shown in the prompt when someone is close; G / V (D-pad ▶ / ◀, HI / OI!) talk to them
function talkPrompt() {
  TALKTO.cool -= game.dtLast;
  const p = talkTarget(); if (!p) return null;
  game.ctxTalk = p;
  if (TALKTO.cool <= 0 && (I.greet || I.insult)) talkTo(p, I.greet ? 'greet' : 'insult');
  return `<kbd>${keyName('greet')}</kbd> Greet · <kbd>${keyName('insult')}</kbd> Insult`;
}
function talkTo(p, kind) {
  const P = player, c = cr(p), night = game.time > 19 || game.time < 5;
  TALKTO.cool = 1.8;
  if (hooks.playerSay) hooks.playerSay(kind === 'greet' ? (night ? 'greetNight' : 'greet') : 'insult', { force: true });
  if (hooks.heroGesture) hooks.heroGesture(kind === 'greet' ? 'wave' : 'fistshake', p);
  if (c.group && c.group.kind === 'hang') { /* the whole group turns to look */ for (const m of c.group.members) if (m !== p && m.alive) m.crowdLook = { x: P.pos.x, y: P.pos.y + 1.6, z: P.pos.z, w: 1 }; }
  if (c.scene) endScene(p, false);
  react(p, 'listen', { dur: 4, from: P.pos.clone(), talk: kind });
}
// how they answer depends on who they are, whether you're armed or wanted, and their temper
function talkReply(p, R) {
  const c = cr(p), P = player, L = p.h.look, temper = c.temper === undefined ? (c.temper = Math.random() * (L.age === 'old' ? 0.6 : 1) * (L.female ? 0.8 : 1)) : c.temper;
  const afraid = (P.weapon !== 'fist') || wanted.stars >= 3;
  if (R.talk === 'greet') {
    if (afraid) { say(p, 'scared', true); faceExpr(p.h, 'scared', 3); R.then = 'flee'; R.dur = R.t + 1.4; return; }
    const r = Math.random();
    if (r < 0.62 - temper * 0.35) { say(p, 'replyNice', true); faceExpr(p.h, 'happy', 3); playGesture(p.h, Math.random() < 0.6 ? 'wave' : 'nod', false); R.dur = R.t + 2.4; }
    else if (r < 0.85 - temper * 0.2) { say(p, 'replyShy', true); faceExpr(p.h, 'surprised', 2); playGesture(p.h, 'headtilt', false); R.dur = R.t + 1.6; c.hurry = 3; }
    else { say(p, 'replyRude', true); faceExpr(p.h, 'disgust', 3); playGesture(p.h, 'shake', false); R.dur = R.t + 1.8; }
    return;
  }
  // insulted
  if (afraid || (L.age === 'old' && temper < 0.5)) { say(p, 'scared', true); faceExpr(p.h, 'scared', 3); R.then = 'flee'; R.dur = R.t + 1.2; return; }
  if (temper > 0.72 && L.age !== 'old') { say(p, 'fight', true); faceExpr(p.h, 'angry', 20); c.react = c.brawl = { type: 'brawl', t: 0, swing: rand(0.6, 1.1), punch: 0, side: 1, from: P.pos.clone() }; return; }
  if (temper > 0.3) { say(p, 'insultBack', true); faceExpr(p.h, 'angry', 4); playGesture(p.h, 'fistshake', false); R.type = 'angry'; R.dur = R.t + 2.2; return; }
  say(p, 'replyShy', true); faceExpr(p.h, 'sad', 4); R.then = 'away'; R.dur = R.t + 1.4;
}
// a fistfight: square up, close in, throw punches; give up when hurt or after a while
function brawlMove(p, R, dt) {
  const P = player, dx = P.pos.x - p.pos.x, dz = P.pos.z - p.pos.z, d = Math.hypot(dx, dz);
  p.heading = lerpAngle(p.heading, Math.atan2(dx, dz), 1 - Math.exp(-10 * dt));
  if (P.car || P.dead || R.t > 16 || d > 14 || p.health < 14) { cr(p).brawl = null; cr(p).react = null; if (p.health < 14 || P.car) p.flee(P.pos, 8); else say(p, 'insultBack'); return; }
  if (d > 1.05) p.moveToward(P.pos.x, P.pos.z, d > 3 ? 3.6 : 1.6, dt);
  R.swing -= dt; R.punch = Math.max(0, R.punch - dt);
  if (R.swing <= 0 && d < 1.45) {
    R.swing = rand(0.75, 1.3); R.punch = 0.42; R.side = -R.side; R.hit = false;
    civVocal(p, 'effort', { vol: 0.9 });
  }
  if (R.punch > 0 && R.punch < 0.28 && !R.hit) { R.hit = true; if (d < 1.4 && Math.random() < 0.62) { damagePlayer(rand(4, 8)); SFX.punch(); camShake(0.25); } }
}

// ---------------------------------------------------------------- the AI hook: returns true when the crowd system moved this ped
function crowdAI(p, dt) {
  if (!isCiv(p)) return false;
  const c = cr(p);
  if (p.state === 'flee' && c.brawl && p.health >= 14 && !player.car) { p.state = 'walk'; c.react = c.brawl; civVocal(p, 'grunt'); }
  if (p.state === 'flee') {
    if (c.scene) endScene(p, false);
    if (c.react && c.react.type !== 'cower') c.react = null;
    if (!c.fled) {   // panic: cower, or run (screaming, hands over the head…)
      c.fled = true; const d = Math.hypot(p.fleeFrom.x - p.pos.x, p.fleeFrom.z - p.pos.z);
      c.fleeStyle = pick(['run', 'run', 'hands', 'flail']);
      if (d < 12 && Math.random() < 0.3) { c.react = { type: 'cower', t: 0, dur: rand(1.6, 3.6), from: p.fleeFrom.clone() }; }
      if (Math.random() < 0.55) scream(p); else if (Math.random() < 0.35) say(p, 'panic');
    }
    if (c.react && c.react.type === 'cower') { reactMove(p, dt); if (!c.react) p.t = Math.max(p.t, 4); return true; }
    return false;
  }
  c.fled = false;
  if (p.state !== 'walk' && p.state !== 'crowd') { if (c.scene) endScene(p, false); return false; }
  if (c.react) { reactMove(p, dt); return true; }
  if (c.scene) { if (!c.scene.walking) { sceneMove(p, dt); return true; } sceneMove(p, dt); if (!c.scene) return true; }
  // group members follow their leader
  const G = c.group;
  if (G && G.leader !== p) {
    const L = G.leader;
    if (!L.alive || !peds.includes(L) || dist2(L.pos.x, L.pos.z, p.pos.x, p.pos.z) > 30 * 30) { leaveGroup(p); return false; }
    if (L.state === 'flee') { p.flee(L.fleeFrom, rand(6, 10)); return false; }
    if (G.kind === 'hang') { standInCircle(p, G, dt); return true; }
    const slot = G.members.indexOf(p), gap = G.hand ? HANDGAP : 0.85, hx = Math.sin(L.heading), hz = Math.cos(L.heading);
    let side = slot === 1 ? -1 : 1;
    const lead = (L.speedNow || 0) > 0.2 ? 0.16 : 0;
    let tx = L.pos.x - hz * side * gap + hx * lead, tz = L.pos.z + hx * side * gap + hz * lead;   // beside the leader, on their right
    // that spot is a lamp post, a bin or a wall: the other side, or just behind
    if (solidAt(tx, tz)) { side = -side; tx = L.pos.x - hz * side * gap + hx * lead; tz = L.pos.z + hx * side * gap + hz * lead; if (solidAt(tx, tz)) { tx = L.pos.x - hx * 0.9 - hz * side * 0.25; tz = L.pos.z - hz * 0.9 + hx * side * 0.25; } }
    const d = Math.hypot(tx - p.pos.x, tz - p.pos.z), Ls = L.speedNow || 0;
    if (d > 0.12) p.moveToward(tx, tz, clamp(Ls + (d - 0.1) * 2, 0.4, 4.5), dt, d > 1.5);   // catching up: round lamp posts
    if (d < 0.8) p.heading = lerpAngle(p.heading, Ls > 0.2 ? L.heading : Math.atan2(L.pos.x - p.pos.x, L.pos.z - p.pos.z), 1 - Math.exp(-6 * dt));
    if (G.hand && d < 0.4) p.h.phase = L.h.phase;   // couples walk in step
    return true;
  }
  if (G && G.kind === 'hang') { standInCircle(p, G, dt); return true; }
  // solo walkers: sometimes stop and do something
  if (!G && p.state === 'walk') {
    c.nextScene -= dt; if (c.hurry > 0) { c.hurry -= dt; }
    if (c.nextScene <= 0 && !c.dog) { pickScene(p); if (c.scene && !c.scene.walking) return true; }
  }
  return false;
}

// ---------------------------------------------------------------- groups
function leaveGroup(p) { const c = cr(p), G = c.group; if (!G) return; G.members = G.members.filter(m => m !== p); c.group = null; if (G.leader === p && G.members.length) { G.leader = G.members[0]; if (G.members.length < 2) cr(G.members[0]).group = null; } }
function makeGroup(leader, n, kind, opt = {}) {
  const G = Object.assign({ leader, members: [leader], kind, talk: 0, speaker: leader, t: 0, mood: pick(['happy', 'happy', 'calm', 'calm', 'calm', 'argue']) }, opt);
  cr(leader).group = G;
  for (let k = 0; k < n; k++) {
    const a = rand(0, 6.28), x = leader.pos.x + Math.sin(a) * 0.9, z = leader.pos.z + Math.cos(a) * 0.9;
    const m = new Ped('civ', x, z, opt.looks ? { look: opt.looks[k] } : {}); m.setWalk(); m.heading = leader.heading;
    cr(m).group = G; G.members.push(m);
  }
  const slow = Math.min(...G.members.map(m => m.walkSpeed)); for (const m of G.members) { m.walkSpeed = slow; cr(m).baseSpeed = slow; }
  CROWD.groups.push(G); return G;
}
function standInCircle(p, G, dt) {
  const i = G.members.indexOf(p), n = G.members.length, a = G.ang + i / n * Math.PI * 2, r = 0.55 + n * 0.12;
  const tx = G.cx + Math.sin(a) * r, tz = G.cz + Math.cos(a) * r, d = Math.hypot(tx - p.pos.x, tz - p.pos.z);
  if (d > 0.15) p.moveToward(tx, tz, 1.4, dt); else p.heading = lerpAngle(p.heading, Math.atan2(G.cx - p.pos.x, G.cz - p.pos.z), 1 - Math.exp(-5 * dt));
}
// a new civilian appeared: maybe they're with friends, or walking the dog
function crowdSpawned(p) {
  if (!isCiv(p) || p.cr) return;
  const L = p.h.look, r = Math.random();
  if (L.gait === 'jog') return;
  if (r < 0.17) {
    const n = Math.random() < 0.3 ? 2 : 1, couple = n === 1 && Math.random() < 0.55;
    let looks;
    if (couple) { let o = randomCivLook2(), k = 0; while (o.female === L.female && k++ < 12) o = randomCivLook2(); if (L.age === 'old') { o.age = 'old'; } looks = [o]; }
    makeGroup(p, n, 'walk', { hand: couple && Math.random() < 0.45, couple, looks });
  } else if (r < 0.25 && L.gait !== 'phone') {
    const d = makeDog(); d.pos.set(p.pos.x + 1, p.pos.y, p.pos.z); d.heading = p.heading;
    const D = { dog: d, owner: p, sniffT: rand(10, 25), wait: false };
    cr(p).dog = D; CROWD.dogs.push(D); p.walkSpeed = Math.min(p.walkSpeed, 1.35);
  }
}
// groups of 2-4 people standing around chatting (park fountains, street corners)
function spawnHangout(f) {
  const ci = clamp(cellOf(f.x) + randi(-2, 2), 0, N - 1), cj = clamp(cellOf(f.z) + randi(-2, 2), 0, N - 1), b = blocks[ci][cj];
  let x, z;
  if (b.type === 'park') { const a = rand(0, 6.28), r = rand(11, 16); x = b.cx + Math.sin(a) * r; z = b.cz + Math.cos(a) * r; }
  else { const k = randi(0, 3), [x0, z0] = cornerPos(ci, cj, k), [x1, z1] = cornerPos(ci, cj, (k + 1) % 4), t = rand(0.25, 0.75); x = lerp(x0, x1, t); z = lerp(z0, z1, t); }
  const d2 = dist2(x, z, f.x, f.z); if (d2 < 30 * 30 || d2 > 95 * 95) return;
  camera.getWorldDirection(_w); if (d2 < 60 * 60 && ((x - camera.position.x) * _w.x + (z - camera.position.z) * _w.z) > 0) return;   // not right in front of you
  const lead = new Ped('civ', x + 0.7, z); lead.setWalk();
  const G = makeGroup(lead, randi(1, 3), 'hang', { cx: x, cz: z, ang: rand(0, 6.28), dur: rand(40, 110) });
  for (const m of G.members) { m.state = 'walk'; cr(m).nextScene = 1e9; }
}

// ---------------------------------------------------------------- poses on top of the walk cycle
function crowdOverlay(p) {
  if (!p.alive || !p.cr) return;
  const c = p.cr, h = p.h, t = game.elapsed, sp = p.speedNow || 0, S = c.scene, R = c.react;
  p.crowdBusy = !!(S || R);
  if (p.state === 'flee') faceExpr(h, 'scared', 0.5);
  if (p.state === 'flee' && !R && sp > 2.5) {
    if (c.fleeStyle === 'hands') { h.armL.rotation.set(-2.5, 0.3, 0.3); h.armR.rotation.set(-2.5, -0.3, -0.3); h.foreL.rotation.x = -1.9; h.foreR.rotation.x = -1.9; h.chest.rotation.x = 0.25; }
    else if (c.fleeStyle === 'flail') { h.armL.rotation.set(-1.8 + Math.sin(t * 13) * 0.8, 0, 0.8); h.armR.rotation.set(-1.8 + Math.cos(t * 12) * 0.8, 0, -0.8); h.foreL.rotation.x = -0.4; h.foreR.rotation.x = -0.4; }
  }
  if (R && (R.type === 'listen' || R.type === 'brawl')) {
    if (R.type === 'listen') { standLayer(h, game.dtLast, t, 1); listenLayer(h, t, 0.6); const P = player; lookAt(h, P.pos.x, P.pos.y + 1.6, P.pos.z, 1, game.dtLast, { speed: 8 }); }
    else {   // fists up, bob, punch
      const P = player; h.body.position.y -= 0.04; h.legL.rotation.x -= 0.25; h.kneeL.rotation.x += 0.3; h.legR.rotation.x += 0.15; h.kneeR.rotation.x += 0.2;
      blendTable(h, TALK.fist, 1); blendTable(h, { aL: [-1.08, 0.36, -0.48], fL: [-1.87, 0, 0] }, 1);
      h.chest.rotation.y += Math.sin(t * 5) * 0.1; h.body.position.y += Math.abs(Math.sin(t * 6)) * 0.02;
      if (R.punch > 0) { const u = 1 - R.punch / 0.42, k = u < 0.35 ? u / 0.35 : Math.max(0, 1 - (u - 0.35) / 0.65), right = R.side > 0;
        const A = right ? h.armR : h.armL, F = right ? h.foreR : h.foreL; A.rotation.set(-1.45 * k + A.rotation.x * (1 - k), A.rotation.y * (1 - k), A.rotation.z * (1 - k)); F.rotation.x = lerp(F.rotation.x, -0.15, k);
        h.chest.rotation.y += (right ? 0.4 : -0.4) * k; }
      lookAt(h, P.pos.x, P.pos.y + 1.6, P.pos.z, 1, game.dtLast, { speed: 10 }); faceExpr(h, 'angry', 0.5);
    }
    return;
  }
  if (R) {
    const k = R.t;
    faceExpr(h, R.type === 'cower' || R.type === 'nervous' ? 'scared' : R.type === 'down' ? 'pain' : R.type === 'angry' ? 'angry' : 'surprised', 0.4);
    if (R.type === 'angry') faceSay(h, 0.2, 0.8);
    if (R.type === 'cower') { h.legL.rotation.set(-1.15, 0, 0.1); h.legR.rotation.set(-1.0, 0, -0.1); h.kneeL.rotation.x = 1.95; h.kneeR.rotation.x = 1.85; h.body.position.y = -0.46; h.chest.rotation.x = 0.55; h.armL.rotation.set(-2.6, 0.5, 0.2); h.armR.rotation.set(-2.6, -0.5, -0.2); h.foreL.rotation.x = -2.1; h.foreR.rotation.x = -2.1; h.headG.rotation.x = 0.45; h.body.rotation.z = Math.sin(t * 28) * 0.015; }
    else if (R.type === 'dive') { const e = Math.min(1, k / 0.35), up = clamp((k - 0.8) / 0.7, 0, 1); h.body.rotation.x = 1.25 * e * (1 - up); h.body.position.y = -0.55 * e * (1 - up); h.armL.rotation.set(-2.6 * (1 - up), 0, 0.3); h.armR.rotation.set(-2.6 * (1 - up), 0, -0.3); h.legL.rotation.x = 0.3 * e * (1 - up); h.legR.rotation.x = -0.2 * e * (1 - up); }
    else if (R.type === 'stumble') { const e = Math.sin(Math.min(1, k / 0.6) * Math.PI); h.body.rotation.x = -0.32 * e; h.armL.rotation.set(-0.6 * e, 0, 0.9 * e); h.armR.rotation.set(-0.6 * e, 0, -0.9 * e); h.headG.rotation.x = -0.2 * e; }
    else if (R.type === 'down') { const lie = k < 1.5 ? Math.min(1, k / 0.35) : 1 - clamp((k - 1.5) / 1.0, 0, 1); h.body.rotation.x = -1.45 * lie; h.body.position.y = 0.16 * lie; h.armL.rotation.set(-0.6 * lie, 0, 0.9 * lie); h.armR.rotation.set(-0.4 * lie, 0, -1.0 * lie); h.legL.rotation.x = -0.5 * lie; h.kneeL.rotation.x = 0.9 * lie; if (k > 1.5) { const g = Math.sin(Math.PI * clamp((k - 1.5), 0, 1)); h.kneeL.rotation.x += 1.2 * g; h.kneeR.rotation.x = 1.2 * g; h.legL.rotation.x -= 0.7 * g; h.legR.rotation.x = -0.7 * g; h.body.position.y -= 0.25 * g; } }
    else if (R.type === 'angry') { h.armR.rotation.set(-2.1, 0, -0.25); h.foreR.rotation.x = -1.1 + Math.sin(t * 16) * 0.35; h.armL.rotation.set(-0.3, 0, 0.5); h.foreL.rotation.x = -0.4; h.chest.rotation.x = -0.06; }
    else if (R.type === 'startle') { const e = Math.max(0, 1 - k / 0.5); h.body.position.y = 0.08 * e; h.armL.rotation.set(-1.4 * e, 0, 0.5 * e); h.armR.rotation.set(-1.4 * e, 0, -0.5 * e); h.foreL.rotation.x = -1.2 * e; h.foreR.rotation.x = -1.2 * e; if (k > 0.5) { h.armR.rotation.set(-0.3, 0, -0.6); h.armL.rotation.set(-0.3, 0, 0.6); h.foreR.rotation.x = -0.9; h.foreL.rotation.x = -0.9; } }
    else if (R.type === 'nervous') { h.armL.rotation.set(-0.5, 0, 0.3); h.armR.rotation.set(-0.5, 0, -0.3); h.foreL.rotation.x = -1.3; h.foreR.rotation.x = -1.3; h.chest.rotation.x = -0.08; }
    return;
  }
  if (S) {
    const st = S.t;
    switch (S.type) {
      case 'text': h.armR.rotation.set(-0.75, 0.25, -0.1); h.foreR.rotation.set(-1.6, 0, 0); h.armL.rotation.set(-0.6, -0.25, 0.1); h.foreL.rotation.set(-1.6, 0, 0); h.headG.rotation.set(0.5, 0, 0); h.chest.rotation.x = 0.06; break;
      case 'call': { h.armR.rotation.set(-0.45, 0, -0.5); h.foreR.rotation.set(-2.35, 0, 0); h.headG.rotation.z = -0.15; const g = Math.sin(st * 1.3) > 0.2; if (g && sp < 0.3) { h.armL.rotation.set(-0.5 + Math.sin(st * 5.5) * 0.25, 0, 0.15); h.foreL.rotation.set(-1.1 + Math.sin(st * 4) * 0.3, 0, 0); } h.headG.rotation.y = Math.sin(st * 0.7) * 0.3; break; }
      case 'window': if (S.hands === 'cross') h.pose('cross', t, false); else { h.armL.rotation.set(0.12, 0, 0.22); h.armR.rotation.set(0.12, 0, -0.22); h.foreL.rotation.set(-0.55, 0, 0); h.foreR.rotation.set(-0.55, 0, 0); } h.headG.rotation.set(-0.05, Math.sin(st * 0.45) * 0.45, 0); h.hips.rotation.z = Math.sin(st * 0.4) * 0.03; break;
      case 'watch': { const e = Math.sin(Math.min(1, st / 2.4) * Math.PI); h.armL.rotation.set(-1.15 * e, 0.9 * e, 0.15); h.foreL.rotation.set(-1.7 * e, 0, 0); h.headG.rotation.set(0.35 * e, 0.3 * e, 0); break; }
      case 'lace': { const e = Math.min(1, st / 0.5) * Math.min(1, (S.dur - st) / 0.5); h.body.position.y = -0.48 * e; h.legL.rotation.x = -1.45 * e; h.kneeL.rotation.x = 1.5 * e; h.legR.rotation.x = 0.25 * e; h.kneeR.rotation.x = 1.6 * e; h.chest.rotation.x = 0.55 * e; h.armL.rotation.set(-0.9 * e, 0, 0); h.armR.rotation.set(-1.0 * e, 0, 0); h.foreL.rotation.x = -0.5 * e + Math.sin(st * 9) * 0.1 * e; h.foreR.rotation.x = -0.5 * e; h.headG.rotation.x = 0.4 * e; break; }
      case 'look': h.headG.rotation.set(-0.05, Math.sin(st * 1.6) * 0.75, 0); if (st > S.dur - 1.3) h.pose('shrug', st * 3, false); break;
      case 'stretch': { const e = Math.sin(Math.min(1, st / S.dur) * Math.PI); h.armL.rotation.set(-0.2, 0, 2.6 * e); h.armR.rotation.set(-0.2, 0, -2.6 * e); h.foreL.rotation.x = -0.3 * e; h.foreR.rotation.x = -0.3 * e; h.chest.rotation.x = -0.18 * e; h.headG.rotation.x = -0.25 * e; break; }
      case 'bench': if (S.sitting) { h.sit(t); if (S.phone) { h.armR.rotation.set(-0.9, 0.25, -0.1); h.foreR.rotation.set(-1.4, 0, 0); h.armL.rotation.set(-0.8, -0.25, 0.1); h.foreL.rotation.set(-1.4, 0, 0); h.headG.rotation.x = 0.45; } else { h.headG.rotation.y = Math.sin(t * 0.3 + p.pos.x) * 0.5; } } break;
      case 'chat': {
        S.spT = (S.spT || 0) - game.dtLast;
        const talking = S.spT > 0 ? !!S.speaking : Math.floor((st + (S.lead ? 0 : 2.2)) / 2.2) % 2 === 0, o = S.with;
        if (talking && S.spT <= 0 && S.lead) mumble(p, game.dtLast);
        standLayer(h, game.dtLast, t, 1);
        if (talking) { talkLayer(h, t, 1); faceSay(h, 0.25); } else listenLayer(h, t, 1);
        if (o && o.alive) lookAt(h, o.pos.x, o.pos.y + 1.55, o.pos.z, 1, game.dtLast, { speed: 6 });
        break;
      }
      case 'gawk': if (S.there) { if (S.film) { h.armR.rotation.set(-1.35, 0.35, 0); h.foreR.rotation.set(-1.0, 0, 0); h.armL.rotation.set(-1.3, -0.35, 0); h.foreL.rotation.set(-1.0, 0, 0); } else if (S.hands) { h.armL.rotation.set(-2.5, 0.2, 0.6); h.armR.rotation.set(-2.5, -0.2, -0.6); h.foreL.rotation.x = -2.2; h.foreR.rotation.x = -2.2; } else h.pose('cross', t, false); } break;
    }
    return;
  }
  // hanging out in a circle: take turns talking, others listen, nod and laugh
  const G = c.group;
  if (G && G.kind === 'hang' && sp < 0.3) {
    const talking = G.speaker === p && G.talk > 0, laugh = G.laughT > 0 && !talking ? Math.min(1, G.laughT * 2) : 0;
    // everyone keeps their own stance (peopleOverlay); the speaker's hands move with the words, the rest listen
    if (talking) { talkLayer(h, t, 1, { hot: G.mood === 'argue' }); faceSay(h, 0.25); if (G.mood === 'argue') faceExpr(h, 'angry', 0.3); }
    else { listenLayer(h, t, 1, laugh); if (laugh) { faceExpr(h, 'laugh', 0.3); faceSay(h, 0.2, 0.7); } else if (G.mood === 'happy') faceExpr(h, 'happy', 0.3); }
    // look at the speaker (the speaker looks round the group)
    let tgt = talking ? G.members[Math.floor(t / 2.3 + G.members.indexOf(p)) % G.members.length] : G.speaker;
    if (tgt === p) tgt = G.members.find(m => m !== p);
    if (tgt && tgt.alive) lookAt(h, tgt.pos.x, tgt.pos.y + 1.55, tgt.pos.z, 1, game.dtLast, { speed: 5 });
    return;
  }
  // walking together: hold hands, look at each other while talking
  if (G && G.kind === 'walk' && sp > 0.2) {
    const i = G.members.indexOf(p);
    if (G.hand && G.members.length === 2) { if (i === 0) { h.armR.rotation.set(-0.1, 0, HANDZ); h.foreR.rotation.x = -0.15; } else { h.armL.rotation.set(-0.1, 0, -HANDZ); h.foreL.rotation.x = -0.15; } }
    if (G.talk > 0) { const other = G.members[i === 0 ? 1 : 0]; if (other) { lookAt(h, other.pos.x, other.pos.y + 1.55, other.pos.z, G.speaker === p ? 0.7 : 0.85, game.dtLast, { maxYaw: 0.9 }); if (G.speaker === p) { faceSay(h, 0.25); if (!(G.hand && i === 0)) { h.foreR.rotation.x = -1.0 + Math.sin(t * 5) * 0.3; h.armR.rotation.x -= 0.25; } } else if (G.laughT > 0) faceExpr(h, 'laugh', 0.3); } }
  }
  // walking a dog: leash hand forward
  if (c.dog) { h.armL.rotation.set(-0.35, 0, 0.12); h.foreL.rotation.x = -0.7; }
  // eye contact: glance at the player when close
  if (c.look > 0.05 && !G) { const fp = focusPos(); p.crowdLook = { x: fp.x, y: fp.y + 1.6, z: fp.z, w: c.look }; }
}

// ---------------------------------------------------------------- contact shadows
function buildCrowd() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(cv);
  const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.5, depthWrite: false, color: 0x000000, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), 120);
  m.count = 0; m.frustumCulled = false; m.renderOrder = 2; scene.add(m); CROWD.shadow = m; CROWD.so = new THREE.Object3D();
}
function placeShadows() {
  const m = CROWD.shadow; if (!m) return;
  const o = CROWD.so, cp = camera.position; let n = 0;
  m.material.opacity = (HQ() ? 0.34 : 0.5) * (1 - NIGHT * 0.35);
  const put = (x, y, z, sx, sz, ry) => { if (n >= 120) return; o.position.set(x, y + 0.035, z); o.rotation.set(0, ry, 0); o.scale.set(sx, 1, sz); o.updateMatrix(); m.setMatrixAt(n++, o.matrix); };
  for (const p of peds) {
    if (dist2(p.pos.x, p.pos.z, cp.x, cp.z) > 80 * 80 || !p.h.g.visible) continue;
    const y = groundAt(p.pos.x, p.pos.z); if (p.pos.y > y + 1.2) continue;
    if (!p.alive) put(p.pos.x + Math.sin(p.h.g.rotation.y) * 0.5 * (p.fallSign || 1), y, p.pos.z + Math.cos(p.h.g.rotation.y) * 0.5 * (p.fallSign || 1), 0.9, 1.9, p.h.g.rotation.y);
    else { const sit = p.cr && p.cr.scene && p.cr.scene.sitting; put(p.pos.x, sit ? y + 0.47 + CURB * 0 : y, p.pos.z, sit ? 1.0 : 0.85, sit ? 1.1 : 0.85, p.heading); }
  }
  for (const D of CROWD.dogs) { const d = D.dog; put(d.pos.x, groundAt(d.pos.x, d.pos.z), d.pos.z, d.B.r * 3.2 * d.sc, d.B.len * 1.5 * d.sc, d.heading); }
  if (!player.car && !player.plane && player.human && player.human.g.visible && !player.swim) { const y = groundAt(player.pos.x, player.pos.z); if (player.pos.y < y + 1.5) put(player.pos.x, y, player.pos.z, 0.9, 0.9, 0); }
  m.count = n; m.instanceMatrix.needsUpdate = true;
}

// ---------------------------------------------------------------- dogs
function updateDogs(dt, alive) {
  for (let i = CROWD.dogs.length - 1; i >= 0; i--) {
    const D = CROWD.dogs[i], d = D.dog, o = D.owner;
    if (!alive.has(o) || dist2(d.pos.x, d.pos.z, focusPos().x, focusPos().z) > 190 * 190) { disposeDog(d); CROWD.dogs.splice(i, 1); if (o.cr) o.cr.dog = null; continue; }
    let tx, tz, spd;
    const fleeing = o.alive && o.state === 'flee';
    if (!o.alive) {   // stays by its owner
      tx = o.pos.x + 0.8; tz = o.pos.z + 0.4; spd = 2; d.mode = 'sit';
    } else {
      const hx = Math.sin(o.heading), hz = Math.cos(o.heading), os = o.speedNow || 0;
      D.sniffT -= dt;
      if (D.sniffT <= 0 && os > 0.3 && !fleeing && o.state === 'walk' && !o.cr.scene && !o.cr.react) { D.sniffT = rand(14, 32); D.sniff = rand(3.5, 7); D.sx = d.pos.x + hx * 0.6; D.sz = d.pos.z + hz * 0.6; if (Math.random() < 0.3) say(o, 'dog'); }
      if (D.sniff > 0) { D.sniff -= dt; tx = D.sx; tz = D.sz; spd = 1.2; o.cr.waitDog = D.sniff > 0; }
      else { o.cr.waitDog = false; const lead = os > 0.3 ? 0.9 : 0.4; tx = o.pos.x - hz * 0.55 + hx * lead; tz = o.pos.z + hx * 0.55 + hz * lead; spd = fleeing ? 6 : clamp(os * 1.25 + 0.6, 0.6, 4); }
    }
    const dx = tx - d.pos.x, dz = tz - d.pos.z, L = Math.hypot(dx, dz);
    let s = 0; if (L > 0.15) { s = Math.min(spd, L * 3); d.pos.x += dx / L * s * dt; d.pos.z += dz / L * s * dt; d.heading = lerpAngle(d.heading, Math.atan2(dx, dz), 1 - Math.exp(-8 * dt)); }
    else if (o.alive) d.heading = lerpAngle(d.heading, o.heading, 1 - Math.exp(-2 * dt));
    // keep the leash short: never more than 2.2 m from the owner
    const ox = d.pos.x - o.pos.x, oz = d.pos.z - o.pos.z, od = Math.hypot(ox, oz); if (od > 2.2 && o.alive) { d.pos.x = o.pos.x + ox / od * 2.2; d.pos.z = o.pos.z + oz / od * 2.2; }
    _v.set(d.pos.x, 0, d.pos.z); collideCircle(_v, 0.22, 0.3); d.pos.x = _v.x; d.pos.z = _v.z;
    // jump out of the way of cars
    for (const v of vehicles) { if (v.speed < 3 || dist2(v.pos.x, v.pos.z, d.pos.x, d.pos.z) > 25) continue; const loc = inCarBox(v, d.pos.x, d.pos.z, 0.6); if (loc) { const [fx, fz] = v.fwd(), sd = Math.sign(loc[0]) || 1; d.pos.x += fz * sd * 0.5; d.pos.z -= fx * sd * 0.5; } }
    d.pos.y = groundAt(d.pos.x, d.pos.z); d.speed = s;
    if (o.alive) d.mode = D.sniff > 0 && L < 0.5 ? 'sniff' : s < 0.2 && (o.speedNow || 0) < 0.2 ? (D.idle = (D.idle || 0) + dt) > 3 ? 'sit' : 'stand' : 'walk';
    if (s > 0.2) D.idle = 0;
    animateDog(d, dt);
    // barks: at the player, at gunfire, when the owner is hurt
    d.barkT -= dt;
    const pd = Math.hypot(player.pos.x - d.pos.x, player.pos.z - d.pos.z);
    if (d.barkT <= 0 && (fleeing || !o.alive || (pd < 5 && !player.car && Math.random() < 0.4))) { d.barkT = rand(1.2, 3); dogBark(d, camera.position.distanceTo(d.pos)); }
    else if (d.barkT <= 0) d.barkT = rand(4, 9);
    // leash from the owner's left hand to the collar
    d.leash.visible = o.alive && !fleeing;
    if (d.leash.visible) { o.h.g.updateMatrixWorld(true); _v.set(0, -0.31, 0.02); (o.h.attL || o.h.foreL).localToWorld(_v); updateLeash(d, _v); }
  }
}

// a group laughs together (the speaker grins, the others laugh out loud)
function groupLaugh(G) {
  G.laughT = 1.4;
  let n = 0; for (const m of G.members) if (m !== G.speaker && Math.random() < 0.75 && n++ < 2) civVocal(m, 'laugh', { vol: 0.8 });
}
// the groups and pairs we might overhear: an adapter the voices module can drive (who is speaking, for how long)
function voiceGroups() {
  const L = CROWD.vg || (CROWD.vg = []); L.length = 0;
  for (const G of CROWD.groups) {
    if (G.kind !== 'hang' && !(G.kind === 'walk' && G.members.length === 2)) continue;
    L.push(G.va || (G.va = { get members() { return G.members; }, get mood() { return G.mood; }, get kind() { return G.kind; }, get rain() { return weather.rain > 0.3; },
      setSpeaker: (sp, est) => { G.speaker = sp; G.talk = est + 0.3; G.scripted = est + 1.2; }, laugh: () => groupLaugh(G) }));
  }
  for (const p of peds) {
    const S = p.cr && p.cr.scene; if (!S || S.type !== 'chat' || !S.lead || !S.with || !S.with.alive) continue;
    L.push(S.va || (S.va = { members: [p, S.with], mood: 'calm', kind: 'chat', rain: false,
      setSpeaker: (sp, est) => { for (const q of [p, S.with]) { const Q = q.cr && q.cr.scene; if (Q && Q.type === 'chat') { Q.speaking = q === sp; Q.spT = est + 0.3; Q.dur = Math.max(Q.dur, Q.t + est + 3); } } }, laugh: () => civVocal(S.with, 'laugh', { vol: 0.7 }) }));
  }
  return L;
}
// things people say or do on their own near the camera: muttering, whistling, a cough, a comment on the weather
function ambientVoices(dt) {
  CROWD.ambT = (CROWD.ambT || 5) - dt; if (CROWD.ambT > 0) return; CROWD.ambT = rand(3, 8);
  const near = peds.filter(p => isCiv(p) && !(p.cr && (p.cr.group || p.cr.scene || p.cr.react)) && p.state !== 'flee' && camera.position.distanceTo(p.pos) < 13);
  if (!near.length) return; const p = pick(near), r = Math.random();
  const P = player;
  if (r < 0.3) say(p, weather.rain > 0.4 && Math.random() < 0.6 ? 'rain' : (game.time > 22 || game.time < 5) && Math.random() < 0.5 ? 'night' : 'mutter');
  else if (r < 0.45) civVocal(p, 'whistle');
  else if (r < 0.6) civVocal(p, pick(['cough', 'sniff', 'sigh', 'hmm', 'cough', 'sneeze']), { vol: 0.8 });
  else if (r < 0.7 && P.car && !P.car.dead && P.car.speed > 3 && Math.hypot(P.car.pos.x - p.pos.x, P.car.pos.z - p.pos.z) < 16 && (P.car.t.max || 0) >= 50) say(p, 'car');
  else if (r < 0.78 && wanted.stars >= 2 && !P.car && p.pos.distanceTo(P.pos) < 9) say(p, 'wanted');
}

// ---------------------------------------------------------------- steering round people
// p walks; o is someone (or the player) at relative position (rx, rz) moving with velocity ov. Predict the closest
// approach; if they'd bump within ~2.5 s, steer sideways (head-on: both keep to their right; someone standing or
// slower: pass on the side with more room) and slow down behind people in the way. Sets p.avoLat (+ = right), p.avoSlow.
function avoid(p, opos, ov, rx, rz, o, rad = 0) {
  if (p.state !== 'walk' || (p.speedNow || 0) < 0.15 || (p.kind !== 'civ' && p.kind !== 'cop') || p.mission || p.runTo) return;
  const c = p.cr; if (c && c.scene && !c.scene.walking) return;
  if (c && c.group && c.group.leader !== p) return;                 // group members keep their place by the leader
  if (o && c && c.group && o.cr && o.cr.group === c.group) return;  // and nobody dodges their own friends
  if (o && c && c.dog && o === c.dog) return;
  const fx = Math.sin(p.heading), fz = Math.cos(p.heading), ahead = rx * fx + rz * fz; if (ahead < -0.1) return;
  const lat = -rx * fz + rz * fx;   // + = they're on my right
  const vx = p.vel.x, vz = p.vel.z, wx = ov.x - vx, wz = ov.z - vz, w2 = wx * wx + wz * wz;
  const tca = clamp(w2 > 1e-4 ? -(rx * wx + rz * wz) / w2 : 9, 0, 9); if (tca > 2.6) return;
  const cx = rx + wx * tca, cz = rz + wz * tca, dmin = Math.hypot(cx, cz);
  const still = Math.hypot(ov.x, ov.z) < 0.3, oc = o && o.cr, R = 0.78 + rad + (still ? 0.12 : 0) + (oc && oc.group ? 0.12 : 0) + (c && c.group ? 0.25 : 0);
  if (dmin > R) return;
  const urg = Math.sqrt((1 - tca / 2.6) * (1 - dmin / R)), along = ov.x * fx + ov.z * fz, headOn = along < -0.3;
  const side = headOn ? (lat > 0.35 ? -1 : 1) : (Math.abs(lat) < 0.08 ? (p.path && p.path.lane < 0 ? -1 : 1) : lat > 0 ? -1 : 1);
  p.avoLat += side * urg * 1.9; if (urg > p.avoMax) { p.avoMax = urg; p.avoSide = side; }
  if (!headOn && ahead > 0 && ahead < 1.7 && Math.abs(lat) < 0.62) p.avoSlow = Math.max(p.avoSlow, clamp(1 - along / Math.max(p.speedNow, 0.3), 0, 1) * (1 - ahead / 1.7));
}
// a walker got where they were going: sometimes they stop there for a while (window shopping, a bench, a call…)
function pedArrived(p) {
  if (!isCiv(p)) return; const c = cr(p);
  if (!c.group && !c.dog && !c.scene && Math.random() < 0.55) pickScene(p);
}

// ---------------------------------------------------------------- per-frame
function updateCrowd(dt) {
  updateVoices(dt, voiceGroups()); ambientVoices(dt);
  CROWD.voiceT -= dt; CROWD.screamT -= dt;
  PEOPLE_U.uDay.value = lerp(1, 0.35, NIGHT);
  if (!CROWD.shadow) buildCrowd();
  const alive = new Set(peds), fp = focusPos(), pl = player;
  // tidy up groups and bench seats
  for (let i = CROWD.groups.length - 1; i >= 0; i--) {
    const G = CROWD.groups[i]; G.members = G.members.filter(m => alive.has(m) && m.alive);
    if (G.members.length < 2) { for (const m of G.members) if (m.cr) m.cr.group = null; CROWD.groups.splice(i, 1); continue; }
    if (!G.members.includes(G.leader)) G.leader = G.members[0];
    G.t += dt; G.talk -= dt; G.laughT = (G.laughT || 0) - dt; G.scripted = (G.scripted || 0) - dt;
    if (G.scripted <= 0 && G.talk < -rand(2, 6)) { G.talk = rand(2, 5); G.speaker = pick(G.members); }
    if (G.scripted <= 0 && G.speaker && G.speaker.alive && G.talk > 0) mumble(G.speaker, dt);
    if (G.kind === 'hang') {
      if (G.talk > 0 && G.scripted <= 0 && Math.random() < dt * 0.15) groupLaugh(G);
      if (G.t > G.dur || G.members.some(m => m.state === 'flee')) {   // break up and walk off together
        G.kind = 'walk'; G.leader.state = 'walk'; G.leader.setWalk(); for (const m of G.members) { cr(m).nextScene = rand(20, 50); m.state = 'walk'; }
      }
    }
  }
  if (CROWD.seats) for (const s of CROWD.seats) if (s.p && (!alive.has(s.p) || !s.p.alive || !(s.p.cr && s.p.cr.scene && s.p.cr.scene.seat === s))) s.p = null;
  // dog walkers wait while the dog sniffs
  for (const D of CROWD.dogs) { const o = D.owner; if (o.alive && o.cr && o.cr.waitDog && o.state === 'walk' && !o.cr.scene && !o.cr.react) { o.vel.x = 0; o.vel.z = 0; } }
  // hangouts
  CROWD.hangT -= dt;
  if (CROWD.hangT <= 0 && game.state === 'play') { CROWD.hangT = rand(5, 9); const nh = CROWD.groups.filter(g => g.kind === 'hang').length; if (nh < (HQ() ? 3 : 1) * crowdDensity() + 0.5 && wanted.stars === 0) spawnHangout(fp); }
  // personal space + reactions
  const L = []; for (const p of peds) if (p.alive && dist2(p.pos.x, p.pos.z, fp.x, fp.z) < 75 * 75) L.push(p);
  for (const p of L) if (p.kind === 'civ' && !p.cr && !p.mission) cr(p);
  const onFoot = !pl.car && !pl.plane && !pl.dead && !pl.para, psp = Math.hypot(pl.vel.x, pl.vel.z);
  for (const p of L) { p.avoLat = 0; p.avoSlow = 0; p.avoMax = 0; p.avoSide = 1; }
  const ZERO = { x: 0, z: 0 };
  for (const G of CROWD.groups) if (G.kind === 'hang' && G.cx !== undefined) {   // a group standing around: one obstacle, walk round it
    const r = 0.55 + G.members.length * 0.12;
    for (const p of L) { const dx = G.cx - p.pos.x, dz = G.cz - p.pos.z; if (dx * dx + dz * dz < 36 && !(p.cr && p.cr.group === G)) avoid(p, null, ZERO, dx, dz, null, r); }
  }
  if (onFoot) for (const p of L) { const dx = pl.pos.x - p.pos.x, dz = pl.pos.z - p.pos.z, d2 = dx * dx + dz * dz; if (d2 < 20) avoid(p, pl.pos, pl.vel, dx, dz, null); }
  for (let i = 0; i < L.length; i++) {
    const a = L[i];
    for (let j = i + 1; j < L.length; j++) {
      const b = L[j], dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d2 = dx * dx + dz * dz;
      if (d2 > 4.5 * 4.5) continue;
      if (Math.abs(a.pos.y - b.pos.y) < 1.2) { avoid(a, b.pos, b.vel, dx, dz, b); avoid(b, a.pos, a.vel, -dx, -dz, a); }
      if (d2 > 2.6 * 2.6) continue;
      const d = Math.sqrt(d2) || 0.001, ga = a.cr && a.cr.group, min = ga && ga === (b.cr && b.cr.group) && ga.hand ? 0.55 : 0.62;
      if (d < min && Math.abs(a.pos.y - b.pos.y) < 1) { const push = (min - d) / 2, nx = dx / d, nz = dz / d; a.pos.x -= nx * push; a.pos.z -= nz * push; b.pos.x += nx * push; b.pos.z += nz * push; }
      // two strangers meet: sometimes they stop for a chat
      if (d < 2.2 && isCiv(a) && isCiv(b) && a.cr && b.cr && !a.cr.scene && !b.cr.scene && !a.cr.group && !b.cr.group && !a.cr.dog && !b.cr.dog && a.state === 'walk' && b.state === 'walk' && a.cr.chatCool <= 0 && b.cr.chatCool <= 0) {
        a.cr.chatCool = b.cr.chatCool = rand(40, 80);
        if (Math.cos(a.heading - b.heading) < -0.3 && Math.random() < 0.14) { const dur = rand(6, 14); startScene(a, 'chat', { with: b, dur, lead: true, listen: pick(['idle', 'cross', 'hips']) }); startScene(b, 'chat', { with: a, dur, lead: false, listen: pick(['idle', 'cross', 'hips']) }); }
      }
    }
    if (a.cr) a.cr.chatCool -= dt;
  }
  for (const p of L) if (p.kind === 'civ' && p.alive) { _v.copy(p.pos); collideCircle(p.pos, 0.33, 0.5); }
  // the player on foot: personal space, bumps, eye contact, nervous around a drawn gun
  if (onFoot) {
    const armed = pl.weapon !== 'fist';
    for (const p of L) {
      if (!isCiv(p)) continue;
      const c = cr(p), dx = p.pos.x - pl.pos.x, dz = p.pos.z - pl.pos.z, d = Math.hypot(dx, dz) || 0.01;
      if (d < 0.62 && Math.abs(p.pos.y - pl.pos.y) < 1) {
        const push = 0.62 - d; p.pos.x += dx / d * push * 0.8; p.pos.z += dz / d * push * 0.8; pl.pos.x -= dx / d * push * 0.2; pl.pos.z -= dz / d * push * 0.2;
        if (psp > 2.2 && !c.react && p.state !== 'flee' && (c.bumpCD || 0) <= 0) {
          c.bumpCD = 1.5; c.bumps++;
          if (c.scene && c.scene.type === 'bench' && c.scene.sitting) { say(p, 'bump'); }
          else if (psp > 6.5 && Math.random() < 0.45) { react(p, 'down', { dx: dx / d * 0.8, dz: dz / d * 0.8 }); say(p, 'shove', true); SFX.thud(0.35); }
          else { react(p, 'stumble', { dx: dx / d * 0.5, dz: dz / d * 0.5 }); say(p, psp > 6 ? 'shove' : 'bump'); }
        }
      }
      c.bumpCD = (c.bumpCD || 0) - dt;
      // eye contact
      const want = d < 7 && p.state !== 'flee' && !c.react ? (p.gp ? p.gp.look : 0.6) * (armed ? 1 : 0.8) : 0;
      c.look = lerp(c.look, want, 1 - Math.exp(-3 * dt));
      // nervous when you walk around with a gun out
      if (armed && d < 7 && !c.react && p.state === 'walk' && !c.scene && Math.random() < dt * 0.5) { react(p, 'nervous', { dur: rand(1.2, 2.2), from: pl.pos.clone() }); say(p, 'gun'); }
      // aimed at: freeze or cower, beg, then run
      if (armed && I.aim && d < 16 && !c.react && p.state !== 'flee' && Math.abs(angDiff(cam.yaw, Math.atan2(p.pos.x - pl.pos.x, p.pos.z - pl.pos.z))) < 0.16 && Math.random() < dt * 4) { if (c.scene) endScene(p, false); react(p, Math.random() < 0.55 ? 'cower' : 'nervous', { dur: rand(1.8, 3.2), from: pl.pos.clone(), then: 'flee' }); say(p, 'aimed', true); civVocal(p, 'gasp'); }
      // say hello now and then if you walk past calmly
      if (!armed && d < 2.6 && psp < 2.5 && psp > 0.4 && c.look > 0.5 && !c.greeted && Math.random() < dt * 0.4) { c.greeted = true; if (Math.random() < 0.35) say(p, game.time > 18 || game.time < 5 ? 'greetNight' : 'greetDay'); }
    }
  } else for (const p of L) if (p.cr) p.cr.look = lerp(p.cr.look, 0, 1 - Math.exp(-3 * dt));
  // cars: near misses make people dive out of the way; the horn startles them
  for (const v of vehicles) {
    if (v.speed < 6 || v.dead) continue;
    const vx = v.vel.x / v.speed, vz = v.vel.y / v.speed;
    for (const p of L) {
      if (!isCiv(p) || (p.cr && p.cr.react) || p.state === 'board') continue;
      const dx = p.pos.x - v.pos.x, dz = p.pos.z - v.pos.z, ahead = dx * vx + dz * vz, lat = dx * vz - dz * vx;
      if (ahead < 0 || ahead > v.speed * 0.85 + 2 || Math.abs(lat) > v.t.W / 2 + 0.6) continue;
      const side = lat >= 0 ? 1 : -1, to = { x: p.pos.x + vz * side * 2.6, z: p.pos.z - vx * side * 2.6 };
      react(p, 'dive', { to, from: v.pos.clone(), shout: v === pl.car });
      if (Math.random() < 0.6) scream(p);
    }
  }
  if (pl.car && I.horn) {
    const v = pl.car, fx = Math.sin(v.heading), fz = Math.cos(v.heading);
    for (const p of L) {
      if (!isCiv(p) || p.state === 'flee' || (p.cr && p.cr.react)) continue;
      const dx = p.pos.x - v.pos.x, dz = p.pos.z - v.pos.z, d = Math.hypot(dx, dz); if (d > 14 || (dx * fx + dz * fz) / (d || 1) < 0.3) continue;
      react(p, 'startle', { dur: rand(1.2, 2), from: v.pos.clone() }); if (Math.random() < 0.5) say(p, 'horn');
    }
  }
  // onlookers gather after someone is killed (once things calm down)
  for (const p of peds) if (!p.alive && !CROWD.seen.has(p)) { CROWD.seen.add(p); CROWD.incidents.push({ pos: p.pos.clone(), t: 0 }); }
  for (let i = CROWD.incidents.length - 1; i >= 0; i--) {
    const X = CROWD.incidents[i]; X.t += dt;
    if (X.t > 4 && !X.done) {
      X.done = true; let n = 0;
      for (const p of L) {
        if (n >= 4 || !isCiv(p) || p.state !== 'walk' || (p.cr && (p.cr.scene || p.cr.group || p.cr.dog))) continue;
        const d = Math.hypot(p.pos.x - X.pos.x, p.pos.z - X.pos.z); if (d < 12 || d > 50) continue;
        const a = Math.atan2(p.pos.x - X.pos.x, p.pos.z - X.pos.z) + rand(-0.4, 0.4), r = rand(6, 10);
        startScene(p, 'gawk', { at: X.pos, spot: { x: X.pos.x + Math.sin(a) * r, z: X.pos.z + Math.cos(a) * r }, dur: rand(10, 22), film: Math.random() < 0.45, hands: Math.random() < 0.35 }); n++;
      }
    }
    if (X.t > 60) CROWD.incidents.splice(i, 1);
  }
  updateDogs(dt, alive);
  placeShadows();
}
function resetCrowd() {
  for (const D of CROWD.dogs) disposeDog(D.dog);
  CROWD.dogs.length = 0; CROWD.groups.length = 0; CROWD.incidents.length = 0; if (CROWD.seats) for (const s of CROWD.seats) s.p = null;
}

defineHooks({ get pedArrived() { return pedArrived; }, get talkPrompt() { return talkPrompt; }, get crowdDbg() { return { talkTo, talkReply, setHandZ: (z, g) => { HANDZ = z; if (g) HANDGAP = g; }, spawnHangout, makeGroup, startScene, react, crowdSpawned, seats, cr, makeDog }; }, get resetCrowd() { return resetCrowd; }, get crowdAI() { return crowdAI; }, get crowdOverlay() { return crowdOverlay; }, get crowdSpawned() { return crowdSpawned; }, get crowdDensity() { return crowdDensity; }, get CROWD() { return CROWD; } });

export { CROWD, crowdDensity, resetCrowd, updateCrowd };

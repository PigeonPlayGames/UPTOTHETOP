// entities/hero-life.js — the player's body language: idle stances that change over time, weight shifts and breathing,
// fidgets (watch, neck, knuckles, stretch…), out of breath after sprinting, hurt when low on health, a low-ready stance
// with a gun after a fight, cold-weather idles, sitting down after a long wait, little steps when turning on the spot,
// looking at whatever is interesting (or where the camera looks), and leaning/banking when running.
import { hooks, defineHooks } from '../core/hooks.js';
import { angDiff, clamp, dist2, lerp, pick, rand } from '../core/utils.js';
import { game } from '../core/state.js';
import { I } from '../core/input.js';
import { cam, player } from '../gameplay/player.js';
import { peds } from '../gameplay/peds.js';
import { vehicles } from './vehicle.js';
import { weather } from '../world/weather.js';
import { vocal } from '../audio/vocal.js';
import { GESTURES, STANCES, blOf, blendTable, lookAt, lookAway, playGesture, setStance, standLayer } from './body-language.js';

const HL = { fg: null, fgT: 0, fgK: 0, fgAt: null, sitK: 0, fat: 0, tiredT: 0, ready: 0, idleT: 0, stT: 0, gNext: 4, lastH: null, turnRate: 0, stepPh: 0, lastSp: 0, acc: 0, roll: 0, pitch: 0, lookT: 0, look: null, upper: 0, hurtK: 0 };
const _t = { x: 0, y: 0, z: 0 };
function resetHeroLife() { Object.assign(HL, { fat: 0, tiredT: 0, ready: 0, idleT: 0, stT: 0, gNext: 4, lastH: null, turnRate: 0, roll: 0, pitch: 0, look: null, upper: 0 }); }
const IDLE_STANCES = ['relaxed', 'relaxed', 'crossed', 'hipL', 'hipR', 'thumbs', 'hips', 'front'];
const FIDGETS = ['watch', 'neck', 'scratch', 'shoulders', 'look', 'look', 'knuckles', 'collar', 'headtilt', 'stretch', 'shift', 'sniff', 'chin'];
function heroLife(dt, aiming) {
  const p = player, h = p.human; if (!h || p.car || p.dead) { HL.roll = HL.pitch = HL.sitK = 0; return; }
  const B = blOf(h), t = game.elapsed, sp = Math.hypot(p.vel.x, p.vel.z);
  // ---- fatigue, readiness, health
  if (I.sprint && sp > 6 && p.onGround) HL.fat = Math.min(1, HL.fat + dt / 7); else HL.fat = Math.max(0, HL.fat - dt / (sp < 0.5 ? 9 : 16));
  if (aiming || I.aim || p.fireT > 0) HL.ready = 5; else HL.ready = Math.max(0, HL.ready - dt);
  const hurt = p.health < 35, armed = p.weapon !== 'fist', cold = weather.rain > 0.45 || (game.time > 23 || game.time < 5.5);
  // ---- turning rate & acceleration (for stepping on the spot and leaning)
  if (HL.lastH === null) HL.lastH = p.heading;
  const dH = angDiff(HL.lastH, p.heading); HL.lastH = p.heading;
  HL.turnRate = lerp(HL.turnRate, dH / Math.max(dt, 1e-3), 1 - Math.exp(-10 * dt));
  HL.acc = lerp(HL.acc, (sp - HL.lastSp) / Math.max(dt, 1e-3), 1 - Math.exp(-6 * dt)); HL.lastSp = sp;
  // ---- standing still?
  const still = sp < 0.3 && p.onGround && !aiming && !I.aim && p.fireT <= 0 && !(p.landT > 0) && !p.exiting && !p.entering && !p.swim && !p.para && game.state === 'play' && !(p.knockT > 0) && !(p.getUpT > 0);
  B.stillK = lerp(B.stillK || 0, still ? 1 : 0, 1 - Math.exp(-(still ? 2.6 : 10) * dt));
  if (still) HL.idleT += dt; else { HL.idleT = 0; if (B.st === 'sitGround') { setStance(h, 'relaxed'); B.sk = 1; B.prev = null; } }
  if (HL.fat > 0.6 && still && HL.tiredT <= 0 && B.st !== 'tired' && B.st !== 'winded') HL.tiredT = 2.8;
  if (HL.tiredT > 0) HL.tiredT -= dt;
  // ---- choose a stance
  let want;
  if (HL.tiredT > 0) want = 'tired';
  else if (HL.fat > 0.3 && B.st === 'tired' || B.st === 'winded' && HL.fat > 0.25) want = 'winded';
  else if (hurt) want = 'hurt';
  else if (armed && HL.ready > 0) want = 'ready';
  else if (HL.idleT > 45) want = 'sitGround';
  else {
    HL.stT -= dt;
    if (HL.stT <= 0 || ['tired', 'winded', 'hurt', 'ready', 'sitGround'].includes(B.st)) {
      HL.stT = rand(14, 26);
      want = HL.idleT < 10 ? 'relaxed' : cold && Math.random() < 0.5 ? 'cold' : pick(IDLE_STANCES.filter(s => !(armed && (s === 'crossed' || s === 'front' || s === 'hipR'))));
    } else want = B.st;
  }
  if (want !== B.st) setStance(h, want);
  // ---- the standing layer (stance, weight shift, breathing, gestures)
  const breath = 1 + HL.fat * 2.6 + (hurt ? 0.4 : 0);
  // panting after a sprint (heard more when standing still)
  HL.pantT = (HL.pantT || 0) - dt;
  if (HL.fat > 0.35 && HL.pantT <= 0) { HL.pantT = 0.75 / (0.6 + HL.fat * 0.6); heroVocal('pant', { k: HL.fat * (still ? 1 : 0.6) }); }
  if (B.stillK > 0.01) {
    standLayer(h, dt, t, B.stillK, { breath, weight: B.st === 'tired' || B.st === 'sitGround' ? 0 : B.st === 'hurt' ? 0.5 : 1 });
    if (B.st === 'tired' || B.st === 'winded') { const hv = Math.sin(t * 7.5) * 0.04 * HL.fat * B.stillK; h.chest.rotation.x += hv; h.headG.rotation.x -= hv * 0.5; }
    // fidgets
    if (still && !B.g && HL.idleT > 4 && !['tired', 'winded', 'sitGround'].includes(B.st)) {
      HL.gNext -= dt;
      if (HL.gNext <= 0) {
        HL.gNext = rand(6, 13);
        let pool = FIDGETS;
        if (hurt) pool = ['look', 'headtilt', 'shift'];
        else if (B.st === 'ready') pool = ['look', 'look', 'shift'];
        else if (cold) pool = ['rub', 'shiver', 'stamp', 'collar', 'look', 'sniff'];
        else if (game.time > 22.5 || game.time < 5) pool = FIDGETS.concat(['yawn', 'yawn']);
        else if (weather.rain < 0.1 && game.time > 11 && game.time < 16) pool = FIDGETS.concat(['wipe']);
        let g = pick(pool);
        if (armed && g !== 'look' && g !== 'shift' && g !== 'headtilt' && g !== 'shoulders' && g !== 'watch') g = pick(['look', 'shift', 'shoulders', 'watch']);
        playGesture(h, g, false);
        if (g === 'cough' || g === 'yawn' || g === 'sniff') heroVocal(g);
      }
    }
  } else h.body.position.x = 0;
  // ---- little steps when turning on the spot
  if (B.stillK > 0.3 && Math.abs(HL.turnRate) > 0.9 && B.st !== 'sitGround') {
    HL.stepPh += dt * 9; const k = clamp((Math.abs(HL.turnRate) - 0.9) / 1.5, 0, 1) * B.stillK, s = Math.sin(HL.stepPh);
    h.legL.rotation.x -= Math.max(0, s) * 0.35 * k; h.kneeL.rotation.x += Math.max(0, s) * 0.7 * k;
    h.legR.rotation.x -= Math.max(0, -s) * 0.35 * k; h.kneeR.rotation.x += Math.max(0, -s) * 0.7 * k;
    h.body.position.y += Math.abs(s) * 0.012 * k;
  }
  // ---- a gesture that plays even while walking (waving at someone, pointing at them)
  if (HL.fg) {
    const G = GESTURES[HL.fg]; HL.fgT += dt; const u = HL.fgT / G.d;
    if (u >= 1 || p.car) { HL.fg = null; HL.fgK = 0; }
    else {
      const k = HL.fgK = u < 0.2 ? u / 0.2 : u > 0.8 ? (1 - u) / 0.2 : 1;
      blendTable(h, { aR: G.aR, fR: G.fR }, k);
      if (G.osc === 'wave') h.foreR.rotation.z += Math.sin(t * 11) * 0.4 * k; else if (G.osc === 'fR') h.foreR.rotation.x += Math.sin(t * 22) * 0.18 * k;
      if (HL.fgAt && HL.fgAt.alive) { const o = HL.fgAt; lookAt(h, o.pos.x, o.pos.y + 1.55, o.pos.z, 1, dt, { speed: 9 }); }
    }
  }
  // ---- hurt while moving: hold the side, hunch a little
  HL.hurtK = lerp(HL.hurtK, hurt && !still && sp > 0.4 && !aiming && !armed ? 1 : 0, 1 - Math.exp(-5 * dt));
  if (HL.hurtK > 0.01) { blendTable(h, { aL: STANCES.hurt.aL, fL: STANCES.hurt.fL }, HL.hurtK); h.chest.rotation.x += 0.12 * HL.hurtK; }
  HL.upper = HL.hurtK;
  HL.sitK = B.st === 'sitGround' ? B.stillK * B.sk : B.prev === 'sitGround' ? B.stillK * (1 - B.sk) : 0;
  // ---- flinch when hit
  if (p.hitT > 0) { p.hitT -= dt; const k = Math.sin(Math.PI * clamp(1 - p.hitT / 0.32, 0, 1)); h.chest.rotation.x -= 0.22 * k; h.headG.rotation.x -= 0.28 * k; h.headG.rotation.z += 0.12 * k; h.body.position.y -= 0.03 * k; if (h.fx) h.fx.expr = 'pain'; }
  // ---- looking around
  if (!HL.fg) heroLook(dt, still, sp, aiming);
  // ---- lean into turns and acceleration when running (applied to the whole body)
  const run = clamp((sp - 2.5) / 4, 0, 1);
  HL.roll = lerp(HL.roll, clamp(-HL.turnRate * sp * 0.022, -0.22, 0.22) * run, 1 - Math.exp(-8 * dt));
  HL.pitch = lerp(HL.pitch, clamp(HL.acc * 0.012, -0.12, 0.14) * (p.onGround ? 1 : 0) + run * 0.04, 1 - Math.exp(-6 * dt));
}
// the player's own non-verbal sounds
function heroVocal(kind, opt = {}) { const p = player; return vocal(kind, Object.assign({ x: p.pos.x, y: p.pos.y + 1.6, z: p.pos.z, female: false, pitch: 0.92 }, opt)); }
// what the player looks at: something interesting nearby, otherwise wherever the camera is looking
function heroLook(dt, still, sp, aiming) {
  const p = player, h = p.human;
  if (aiming || I.aim || p.fireT > 0 || p.entering || p.swim || p.para || game.state !== 'play') { lookAway(h, dt); HL.look = null; return; }
  HL.lookT -= dt;
  if (HL.lookT <= 0) {
    HL.lookT = rand(0.6, 1.4); HL.look = null; let best = 0;
    // a person close by (more interesting if they are talking or looking at us)
    for (const o of peds) {
      if (!o.alive || o.kind === 'gang' && !o.aggro) continue;
      const d2 = dist2(o.pos.x, o.pos.z, p.pos.x, p.pos.z); if (d2 > 36) continue;
      const sc = (1 - Math.sqrt(d2) / 6) * (o.kind === 'cop' ? 1.4 : 1) * (o.state === 'flee' ? 1.5 : 1) * (Math.random() < 0.6 ? 1 : 0.3);
      if (sc > best) { best = sc; HL.look = { ped: o }; }
    }
    // a car going past fast
    for (const v of vehicles) {
      if (v.dead || v.speed < 7) continue; const d2 = dist2(v.pos.x, v.pos.z, p.pos.x, p.pos.z); if (d2 > 225) continue;
      const sc = (1 - Math.sqrt(d2) / 15) * clamp(v.speed / 15, 0, 1.4) * (v.t.police ? 1.6 : 1);
      if (sc > best) { best = sc; HL.look = { car: v }; }
    }
    if (best < 0.25) HL.look = null;
  }
  const L = HL.look;
  if (L && L.ped && L.ped.alive) { const o = L.ped; lookAt(h, o.pos.x, o.pos.y + 1.55, o.pos.z, still ? 0.95 : 0.7, dt, { speed: 4 }); return; }
  if (L && L.car && !L.car.dead) { lookAt(h, L.car.pos.x, L.car.pos.y + 0.9, L.car.pos.z, still ? 0.9 : 0.6, dt, { speed: 6 }); return; }
  // the camera's look direction, if it is in front of us
  const yaw = cam.yaw, rel = angDiff(p.heading, yaw);
  if (Math.abs(rel) < 1.6) { const pt = cam.pitch || 0; _t.x = p.pos.x + Math.sin(yaw) * 12; _t.z = p.pos.z + Math.cos(yaw) * 12; _t.y = p.pos.y + 1.55 + Math.tan(clamp(pt + 0.15, -0.6, 0.6)) * 7; lookAt(h, _t.x, _t.y, _t.z, still ? 0.85 : 0.5, dt, { speed: 3.5 }); }
  else lookAway(h, dt);
}

// late-bound access for modules that load earlier (they call hooks.<name>)
// make the player gesture at someone (greet / insult)
function heroGesture(g, at) { HL.fg = g; HL.fgT = 0; HL.fgAt = at || null; }
defineHooks({ get heroGesture() { return heroGesture; }, get heroVocal() { return heroVocal; }, get heroLife() { return heroLife; }, get HL() { return HL; }, get resetHeroLife() { return resetHeroLife; } });

export { HL, heroLife, resetHeroLife };

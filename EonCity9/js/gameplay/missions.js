// gameplay/missions.js — mission framework and the basic missions
// Code moved verbatim from the single-file EonCity.html (former section 05_game)
import { hooks, defineHooks } from '../core/hooks.js';
import { V3, angDiff, clamp, dist2, fmtMoney, pick, rand, randi } from '../core/utils.js';
import { game } from '../core/state.js';
import { SFX } from '../audio/sfx.js';
import { BLOCK, CURB, N, blockC, blocks, nodeOf } from '../world/grid.js';
import { makeMarker, removeObj } from '../core/particles.js';
import { Vehicle } from '../entities/vehicle.js';
import { DIRS, nodeX, validDir } from '../world/navigation.js';
import { addMoney, focusPos, player } from './player.js';
import { Ped } from './peds.js';
import { navTo, speedControl } from './traffic.js';
import { setStars, wanted } from './police.js';
import { bigText, toast } from '../ui/hud.js';
import { POI } from './interactions.js';

// ---------------------------------------------------------------- missions
let mission = null;
function sidewalkSpot(minD, maxD, from) {
  for (let t = 0; t < 60; t++) {
    const i = randi(0, N - 1), j = randi(0, N - 1), b = blocks[i][j];
    const side = randi(0, 3), off = rand(-20, 20), e = BLOCK / 2 - 2;
    const x = b.cx + (side === 0 ? off : side === 1 ? e : side === 2 ? off : -e), z = b.cz + (side === 0 ? -e : side === 1 ? off : side === 2 ? e : off);
    const d = Math.sqrt(dist2(x, z, from.x, from.z));
    if (d >= minD && d <= maxD) return new V3(x, CURB, z);
  }
  return new V3(blockC(1), CURB, blockC(1) - 30);
}
function startMission(giver) {
  const lvl = player.jobs[giver] || 0;
  let m = null;
  if (giver === 'vinnie') m = lvl % 2 === 0 ? mStealCar(lvl) : mCourier(lvl);
  else if (giver === 'fixer') m = mHit(lvl);
  else if (giver === 'nitro') m = mRace(lvl);
  if (!m) return;
  m.giver = giver; m.markers = m.markers || []; m.blips = m.blips || [];
  mission = m; SFX.ui();
  bigText(m.title.toUpperCase(), m.subtitle || '', '#ff2e88', 2.6);
}
function endMission(pass, msg = '', reward = 0, silent = false) {
  if (!mission) return; const m = mission; mission = null;
  if (m.cleanup) m.cleanup();
  for (const mk of m.markers) removeObj(mk);
  game.freezeCar = 0;
  if (m.story) hooks.storyEnded(m, pass);
  if (m.side) { if (!silent && msg) { toast(msg, 3); SFX.fail(); } return; }
  if (pass) {
    addMoney(reward); player.jobs[m.giver] = (player.jobs[m.giver] || 0) + 1; player.stats.missions++;
    bigText('MISSION PASSED', '+' + fmtMoney(reward), '#ffc23d', 4); SFX.pass(); hooks.saveTo('auto', true);
  } else if (!silent) { bigText('MISSION FAILED', msg, '#ff4d4d', 3.5); SFX.fail(); }
}
function mStealCar(lvl) {
  const f = player.pos;
  const lots = blocks.flat().filter(b => b.type === 'lot').sort((a, b) => dist2(b.cx, b.cz, f.x, f.z) - dist2(a.cx, a.cz, f.x, f.z));
  const b = lots[randi(0, Math.min(2, lots.length - 1))];
  const s = pick(b.slots); if (s.car && s.car !== player.car) s.car.dispose();
  const type = pick(['sports', 'muscle']);
  const car = new Vehicle(type, s.x, s.z, s.h, type === 'sports' ? 0xffc23d : 0xd42a2a); car.persistent = true; s.car = car; car.slot = s;
  const home = POI.find(o => o.giver === 'vinnie').pos;
  const reward = 1000 + lvl * 250; let marker = null;
  const carBlip = { x: car.pos.x, z: car.pos.z, color: '#ffd23d', edge: true };
  return {
    kind: 'steal', title: 'Hot Property', subtitle: 'Vinnie has a buyer waiting', stage: 0, timer: null,
    obj: `Steal the ${car.t.name} from the parking lot.`, blips: [carBlip],
    update(dt) {
      carBlip.x = car.pos.x; carBlip.z = car.pos.z;
      if (car.dead) return endMission(false, 'The car was destroyed.');
      if (this.stage === 0 && player.car === car) {
        this.stage = 1; setStars(Math.max(wanted.stars, 1)); toast('The alarm went off — get it to Vinnie!');
        this.timer = Math.round(Math.sqrt(dist2(car.pos.x, car.pos.z, home.x, home.z)) / 12) + 40;
        marker = makeMarker(0xffd23d, 2.4, 2.6); marker.position.copy(home); this.markers.push(marker);
      }
      if (this.stage === 1) {
        this.timer -= dt; if (this.timer <= 0) return endMission(false, 'Out of time.');
        const inIt = player.car === car;
        this.obj = inIt ? `Bring the ${car.t.name} to Vinnie's Auto. Damage lowers the price.` : 'Get back in the car!';
        this.blips = inIt ? [{ x: home.x, z: home.z, color: '#ffd23d', edge: true }] : [carBlip];
        if (inIt && dist2(car.pos.x, car.pos.z, home.x, home.z) < 25 && car.speed < 7) {
          const pay = Math.round(reward * (0.35 + 0.65 * car.health / car.t.hp) / 10) * 10;
          car.persistent = false; return endMission(true, '', pay);
        }
      }
    },
    cleanup() { car.persistent = false; },
  };
}
function mCourier(lvl) {
  const stops = [sidewalkSpot(90, 220, player.pos)];
  for (let k = 0; k < 2 + Math.min(lvl, 2); k++) stops.push(sidewalkSpot(150, 320, stops[stops.length - 1]));
  const reward = 600 + lvl * 200 + stops.length * 150;
  const mk = makeMarker(0x22e4ff, 2.2, 2.4);
  let i = 0;
  const legTime = (a, b) => Math.round(Math.sqrt(dist2(a.x, a.z, b.x, b.z)) / 11) + 22;
  const m = {
    kind: 'courier', title: 'Special Delivery', subtitle: 'No questions asked', markers: [mk], timer: legTime(player.pos, stops[0]),
    obj: 'Pick up the package.', blips: [],
    update(dt) {
      const s = stops[i]; mk.position.copy(s); this.blips = [{ x: s.x, z: s.z, color: '#22e4ff', edge: true }];
      this.timer -= dt; if (this.timer <= 0) return endMission(false, 'Too slow. The client walked.');
      const f = focusPos(), sp = player.car ? player.car.speed : 0;
      if (dist2(f.x, f.z, s.x, s.z) < 16 && sp < 10) {
        i++; SFX.beep(true);
        if (i >= stops.length) return endMission(true, '', reward + Math.round(this.timer) * 10);
        this.timer += legTime(s, stops[i]);
        toast(i === 1 ? 'Package collected.' : 'Delivered. Next drop marked.', 2);
        this.obj = `Deliver the package (${i}/${stops.length - 1}).`;
      }
    },
  };
  return m;
}
function mHit(lvl) {
  const f = player.pos;
  const parks = blocks.flat().filter(b => b.type === 'park').sort((a, b) => dist2(b.cx, b.cz, f.x, f.z) - dist2(a.cx, a.cz, f.x, f.z));
  const b = parks[randi(0, 1)];
  const tx = b.cx + rand(-12, 12), tz = b.cz + (Math.random() < 0.5 ? -12 : 12);
  const target = new Ped('target', tx, tz); target.mission = true; target.health = 60 + lvl * 15;
  const guards = [];
  for (let k = 0; k < 2 + Math.min(lvl, 3); k++) { const a = k * 2.1; const g = new Ped('guard', tx + Math.sin(a) * 3, tz + Math.cos(a) * 3); g.mission = true; g.heading = a; g.health = 80 + lvl * 10; guards.push(g); }
  const reward = 1600 + lvl * 350;
  const m = {
    kind: 'hit', title: 'Clean Sweep', subtitle: 'The Fixer wants someone gone', stage: 0, alarmed: false,
    obj: 'Take out the target in the park. He has bodyguards.', blips: [],
    onAlarm() { if (this.alarmed) return; this.alarmed = true; target.aggro = true; guards.forEach(g => g.aggro = true); toast('The target is running!'); },
    onGunshot(pos) { if (dist2(pos.x, pos.z, target.pos.x, target.pos.z) < 60 * 60) this.onAlarm(); },
    onPedHurt(p) { if (p === target || guards.includes(p)) this.onAlarm(); },
    update(dt) {
      if (this.stage === 0) {
        this.blips = [{ x: target.pos.x, z: target.pos.z, color: '#ff3b3b', edge: true }].concat(guards.filter(g => g.alive).map(g => ({ x: g.pos.x, z: g.pos.z, color: '#ff8a8a', edge: false, small: true })));
        if (!target.alive) { this.stage = 1; setStars(Math.max(wanted.stars, 2)); this.obj = 'Target down. Lose the cops.'; this.blips = []; toast('Contract complete — now disappear.'); return; }
        if (this.alarmed && dist2(target.pos.x, target.pos.z, player.pos.x, player.pos.z) > 260 * 260) return endMission(false, 'The target got away.');
      } else if (wanted.stars === 0) return endMission(true, '', reward);
    },
    cleanup() { for (const p of [target, ...guards]) { p.mission = false; if (p.alive && p.kind === 'guard') p.aggro = false; } },
  };
  return m;
}
function mRace(lvl) {
  const car = player.car; if (!car) return null;
  const [fx, fz] = car.fwd();
  let ci = nodeOf(car.pos.x + fx * 20), cj = nodeOf(car.pos.z + fz * 20);
  let pd = 0, bd = -2; DIRS.forEach(([dx, dz], d) => { const s = dx * fx + dz * fz; if (s > bd) { bd = s; pd = d; } });
  const cps = [], seen = new Set([ci + ',' + cj]);
  cps.push({ x: nodeX(ci), z: nodeX(cj) });
  for (let k = 0; k < 8 + Math.min(lvl, 4); k++) {
    let opts = [0, 1, 2, 3].filter(d => d !== (pd + 2) % 4 && validDir(ci, cj, d) && !seen.has((ci + DIRS[d][0]) + ',' + (cj + DIRS[d][1])));
    if (!opts.length) break;
    const d = (opts.includes(pd) && Math.random() < 0.45) ? pd : pick(opts);
    ci += DIRS[d][0]; cj += DIRS[d][1]; pd = d; seen.add(ci + ',' + cj); cps.push({ x: nodeX(ci), z: nodeX(cj) });
  }
  const rivals = [], rx = -fz, rz = fx;
  const slots = [[-4.2, -1], [4.2, -7], [-4.2, -8.5]];
  slots.forEach(([s, b], k) => {
    const type = pick(['sports', 'muscle', 'sports']);
    const v = new Vehicle(type, car.pos.x + rx * s + fx * b, car.pos.z + rz * s + fz * b, car.heading);
    v.persistent = true; v.driver = 'ai'; v.ai = { mode: 'race', cp: 0, skill: clamp(rand(0.84, 0.94) + lvl * 0.02, 0.8, 1.02), done: false, navT: 0 };
    rivals.push(v);
  });
  const mkA = makeMarker(0x22e4ff, 6, 4), mkB = makeMarker(0x22e4ff, 3.5, 2, false); mkB.children[0].material.opacity = 0.25;
  const reward = 1500 + lvl * 300;
  game.freezeCar = 4;
  const m = {
    kind: 'race', title: 'Street Kings', subtitle: 'First across the line takes the pot', cps, rivals, pcp: 0, countdown: 4, finishers: [], markers: [mkA, mkB], outT: 0, lastCount: 5,
    score(v) { const cp = v.ai.done ? cps.length : v.ai.cp; const t = cps[Math.min(cp, cps.length - 1)]; return cp * 10000 - Math.sqrt(dist2(v.pos.x, v.pos.z, t.x, t.z)); },
    playerScore() { const f = focusPos(), t = cps[Math.min(this.pcp, cps.length - 1)]; return this.pcp * 10000 - Math.sqrt(dist2(f.x, f.z, t.x, t.z)); },
    update(dt) {
      if (this.countdown > 0) {
        this.countdown -= dt; game.freezeCar = this.countdown;
        const c = Math.ceil(this.countdown);
        if (c !== this.lastCount && c <= 3) { this.lastCount = c; if (c > 0) { bigText(String(c), '', '#fff', 0.9); SFX.beep(false); } }
        if (this.countdown <= 0) { bigText('GO!', '', '#8dff7a', 1); SFX.beep(true); game.freezeCar = 0; }
      }
      const f = focusPos(), t = cps[this.pcp];
      mkA.position.set(t.x, 0, t.z);
      const n = cps[this.pcp + 1]; mkB.visible = !!n; if (n) mkB.position.set(n.x, 0, n.z);
      this.blips = [{ x: t.x, z: t.z, color: '#22e4ff', edge: true }].concat(n ? [{ x: n.x, z: n.z, color: '#22e4ff', edge: false, small: true }] : []).concat(rivals.filter(v => !v.dead).map(v => ({ x: v.pos.x, z: v.pos.z, color: '#ff8a30', edge: false, small: true })));
      if (dist2(f.x, f.z, t.x, t.z) < 12 * 12 && this.countdown <= 0) {
        this.pcp++; SFX.beep(true);
        if (this.pcp >= cps.length) {
          const place = this.finishers.length + 1;
          if (place === 1) return endMission(true, '', reward);
          return endMission(false, `You finished ${['1st', '2nd', '3rd', '4th'][place - 1]}.`);
        }
      }
      if (!player.car) { this.outT += dt; if (this.outT > 15) return endMission(false, 'You abandoned the race.'); } else this.outT = 0;
      const ps = this.playerScore(); let pos = 1; for (const v of rivals) if (this.score(v) > ps) pos++;
      this.obj = this.countdown > 0 ? 'Get ready…' : `Position <b>${pos}/4</b> · Checkpoint ${this.pcp + 1}/${cps.length}`;
    },
    cleanup() { for (const v of rivals) { v.persistent = false; if (v.ai && !v.dead) v.ai = { mode: 'leave', tx: nodeX(randi(0, N)), tz: nodeX(randi(0, N)) }; } },
  };
  return m;
}
function raceDrive(v, dt) {
  const m = mission;
  if (!m || m.kind !== 'race') { v.ai = { mode: 'leave', tx: nodeX(randi(0, N)), tz: nodeX(randi(0, N)) }; return; }
  if (m.countdown > 0) { v.throttle = 0; v.brake = 1; v.steer = 0; return; }
  const ai = v.ai;
  if (ai.done) { speedControl(v, 0); v.steer = 0; return; }
  const cp = m.cps[ai.cp];
  if (dist2(v.pos.x, v.pos.z, cp.x, cp.z) < 12 * 12) { ai.cp++; if (ai.cp >= m.cps.length) { ai.done = true; m.finishers.push(v); return; } }
  const c = m.cps[ai.cp], nx = m.cps[ai.cp + 1], prev = m.cps[ai.cp - 1] || { x: v.pos.x, z: v.pos.z };
  let max = v.t.max * ai.skill;
  const lead = m.score(v) - m.playerScore(); if (lead > 2500) max *= 0.84; else if (lead < -2500) max *= 1.08;
  if (nx) {
    const a1 = Math.atan2(c.x - prev.x, c.z - prev.z), a2 = Math.atan2(nx.x - c.x, nx.z - c.z);
    const dd = Math.sqrt(dist2(v.pos.x, v.pos.z, c.x, c.z));
    if (Math.abs(angDiff(a1, a2)) > 0.5 && dd < Math.max(14, v.speed * 1.7)) max = Math.min(max, 15);
  }
  navTo(v, c.x, c.z, dt, max);
}

// setters: other modules cannot assign to an imported variable
function setMission(v) { return (mission = v); }

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get endMission() { return endMission; }, get mission() { return mission; }, get raceDrive() { return raceDrive; }, get startMission() { return startMission; } });

export { endMission, mission, setMission, sidewalkSpot, startMission };

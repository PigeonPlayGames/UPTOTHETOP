// gameplay/story.js — story missions and progression
// Code moved verbatim from the single-file EonCity.html (former section 07_story)
import * as THREE from 'three';
import { hooks, defineHooks } from '../core/hooks.js';
import { V3, clamp, dist2, pick, rand, randi } from '../core/utils.js';
import { game } from '../core/state.js';
import { touchMode } from '../core/input.js';
import { SFX } from '../audio/sfx.js';
import { BLOCK, CURB, HALF, LANE, LIMIT, ROAD, blockC, blocks, nodeOf, roadC, worldGroup } from '../world/grid.js';
import { signTex } from '../world/textures.js';
import { lambert, signMats } from '../world/batches.js';
import { groundAt, specialPos } from '../world/city.js';
import { animMarker, fxDust, makeMarker, removeObj } from '../core/particles.js';
import { Human, SKINS } from '../entities/human.js';
import { Vehicle, paintMat, vehicles } from '../entities/vehicle.js';
import { DIRS, nodeX, validDir } from '../world/navigation.js';
import { exitVehicle, focusPos, player } from './player.js';
import { Ped } from './peds.js';
import { navTo, spawnRoadCar, speedControl } from './traffic.js';
import { clearWanted, setStars, wanted } from './police.js';
import { bigText, toast } from '../ui/hud.js';
import { POI } from './interactions.js';
import { endMission, mission, setMission, sidewalkSpot } from './missions.js';
import { startTips } from '../ui/menus.js';
import { saveTo } from './saves.js';
import { clearWaypoint, setWaypoint, waypoint } from '../ui/gps.js';
import { CAST, SERPENT_LOOK, castOf } from '../data/looks.js';
import { say } from './dialogue.js';
import { textMsg } from './phone.js';
import { playScene } from './cutscenes.js';

// ---------------------------------------------------------------- places
// meeting spots: on the south sidewalk of a block, facing the road
const SPOTS = { club: { i: 6, j: 7, off: 16 }, vinnie: { i: 1, j: 6, off: -16 }, hale: { i: 4, j: 2, off: 16 }, dex: { i: 2, j: 6, off: 9 }, lin: { i: 5, j: 5, off: 8 }, tower: { i: 4, j: 4, off: -9 } };
function spotOf(d) {
  const b = blocks[d.i][d.j], S = new V3(b.cx + d.off, CURB, b.cz - BLOCK / 2 + 3.6);
  return { b, S, face: Math.PI, P: new V3(S.x, CURB, S.z - 2.3), lane: { x: S.x + 7, z: b.cz - BLOCK / 2 - ROAD / 2 + LANE, h: Math.PI / 2 } };
}
function roadPointNear(x, z) {
  const ix = roadC(nodeOf(x)), iz = roadC(nodeOf(z));
  if (Math.abs(z - iz) <= Math.abs(x - ix)) return { x: clamp(x, -HALF + 12, HALF - 12), z: iz + LANE, h: Math.PI / 2 };
  return { x: ix - LANE, z: clamp(z, -HALF + 12, HALF - 12), h: 0 };
}
function clearAround(x, z, r) { for (let i = vehicles.length - 1; i >= 0; i--) { const v = vehicles[i]; if (v !== player.car && !v.persistent && dist2(v.pos.x, v.pos.z, x, z) < r * r) v.dispose(); } }
function spawnAt(type, rp, color) { clearAround(rp.x, rp.z, 6); const v = new Vehicle(type, rp.x, rp.z, rp.h, color); v.persistent = true; return v; }
function makeRoute(x, z, n) {
  let i = nodeOf(x), j = nodeOf(z), pd = -1; const out = [], seen = new Set([i + ',' + j]);
  for (let k = 0; k < n; k++) {
    const opts = [0, 1, 2, 3].filter(d => validDir(i, j, d) && d !== (pd + 2) % 4 && !seen.has((i + DIRS[d][0]) + ',' + (j + DIRS[d][1])));
    if (!opts.length) break;
    const d = (pd >= 0 && opts.includes(pd) && Math.random() < 0.5) ? pd : pick(opts);
    i += DIRS[d][0]; j += DIRS[d][1]; pd = d; seen.add(i + ',' + j); out.push({ x: nodeX(i), z: nodeX(j) });
  }
  return out;
}
function routeDriver(route, speed, loop) {
  let idx = 0;
  return (v, dt) => {
    if (idx >= route.length) {
      if (loop && route.length) { const l = route[route.length - 1]; route.push(...makeRoute(l.x, l.z, 6)); }
      else { speedControl(v, 0); v.steer = 0; v.ai.arrived = true; return; }
    }
    const p = route[idx];
    if (dist2(v.pos.x, v.pos.z, p.x, p.z) < 10 * 10) { idx++; return; }
    navTo(v, p.x, p.z, dt, typeof speed === 'function' ? speed(v) : speed);
  };
}
function gang(x, z, look, hp = 80) { const g = new Ped('guard', x, z, { look: look || SERPENT_LOOK() }); g.mission = true; g.health = hp; return g; }
function buildStoryProps() {
  const sp = spotOf(SPOTS.lin), sm = new THREE.MeshBasicMaterial({ map: signTex('GOLDEN LOTUS', '#1c0a12', '#ffc23d', 512, 128), toneMapped: false }); signMats.push(sm);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.75), sm); board.position.set(sp.S.x, CURB + 4.1, sp.S.z + 1.3); board.rotation.y = Math.PI; worldGroup.add(board);
  for (const s of [-3, 3]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, 4.2, 0.15), lambert(0x222222)); post.position.set(sp.S.x + s, CURB + 2.1, sp.S.z + 1.35); worldGroup.add(post); }
  const dx = spotOf(SPOTS.dex), sm2 = new THREE.MeshBasicMaterial({ map: signTex('ARCADE', '#08161c', '#5cff8a', 512, 128), toneMapped: false }); signMats.push(sm2);
  const b2 = new THREE.Mesh(new THREE.PlaneGeometry(4, 1), sm2); b2.position.set(dx.S.x, CURB + 3, dx.S.z + 1.6); b2.rotation.y = Math.PI; worldGroup.add(b2);
  const kiosk = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.5, 1.6), lambert(0x2a2d36)); kiosk.position.set(dx.S.x, CURB + 1.25, dx.S.z + 2.5); kiosk.castShadow = true; worldGroup.add(kiosk);
}
// ---------------------------------------------------------------- story missions
function mFresh() {
  const hosp = specialPos('hospital'), pickP = new V3(hosp.cx + 12, CURB, hosp.cz - BLOCK / 2 + 2.2), drop = spotOf(SPOTS.club).P;
  const tito = new Ped('civ', pickP.x, pickP.z, { look: CAST.tito.look }); tito.mission = true; tito.state = 'hail'; tito.health = 300;
  const mk = makeMarker(0xffd23d, 2.2, 2.4); mk.visible = false;
  return {
    kind: 'story', stage: 0, markers: [mk], blips: [], obj: '', car: null,
    update(dt) {
      const car = player.car;
      if (this.stage === 0) {
        if (!tito.alive) return endMission(false, 'Tito got hurt. Rosa is not going to like this.');
        this.blips = [{ x: tito.pos.x, z: tito.pos.z, color: '#ffd23d', edge: true }];
        this.obj = car ? 'Pick up <b>Tito</b> outside the hospital. Pull up next to him.' : 'Get a car, then pick up <b>Tito</b> outside the hospital.';
        if (car && dist2(car.pos.x, car.pos.z, tito.pos.x, tito.pos.z) < 9 * 9 && car.speed < 2) { this.stage = 1; tito.state = 'board'; tito.boardTo = car.pos; this.bt = 0; this.obj = 'Wait for Tito to get in…'; }
      } else if (this.stage === 1) {
        this.bt += dt;
        if (!car || car.speed > 3) { tito.state = 'hail'; this.stage = 0; return; }
        if (dist2(car.pos.x, car.pos.z, tito.pos.x, tito.pos.z) < 2.8 * 2.8 || this.bt > 4) {
          tito.dispose(); this.car = car; this.stage = 2; mk.visible = true; mk.position.copy(drop);
          say('tito', 'Yo! Aunt Rosa sent you? Nice ride.'); say('tito', "Don't tell her about the hospital. Wait… she knows. Everybody knows.");
        }
      } else {
        if (this.car.dead) return endMission(false, 'Tito was in that car!');
        if (player.car !== this.car) { this.obj = 'Get back in the car. Tito is waiting.'; this.blips = [{ x: this.car.pos.x, z: this.car.pos.z, color: '#ffd23d', edge: true }]; return; }
        this.obj = 'Drive <b>Tito</b> back to the Lucky Club.'; this.blips = [{ x: drop.x, z: drop.z, color: '#ffd23d', edge: true }];
        if (dist2(car.pos.x, car.pos.z, drop.x, drop.z) < 8 * 8 && car.speed < 2.5) {
          const q = new Ped('civ', drop.x + 2, drop.z, { look: CAST.tito.look }); q.setWalk();
          say('tito', 'Thanks, cuz. You drive like a maniac. I love it.');
          return endMission(true, '', 500);
        }
      }
    },
    cleanup() { if (tito.alive && this.stage < 2) { tito.mission = false; tito.state = 'walk'; } },
  };
}
function mCollect() {
  const home = spotOf(SPOTS.club).P, stops = []; let from = home;
  for (let k = 0; k < 3; k++) { const s = sidewalkSpot(110, 280, from); stops.push(s); from = s; }
  const mks = stops.map(s => { const m = makeMarker(0xffd23d, 1.6, 2.2); m.position.copy(s); return m; });
  const homeMk = makeMarker(0xff4d6d, 2, 2.4); homeMk.visible = false; homeMk.position.copy(home);
  const lines = ["Rosa's money? Already? Fine… here. Take it.", "Tell her I said… nothing. Here. Count it if you want."];
  return {
    kind: 'story', stage: 'collect', got: 0, markers: mks.concat([homeMk]), blips: [], obj: '', car: null, owner: null,
    update(dt) {
      const f = focusPos();
      if (this.stage === 'collect') {
        this.blips = stops.filter((s, i) => mks[i].visible).map(s => ({ x: s.x, z: s.z, color: '#ffd23d', edge: true }));
        this.obj = `Collect from the shops <b>${this.got}/3</b>. Walk up to each one.`;
        stops.forEach((s, i) => {
          if (!mks[i].visible || player.car || dist2(f.x, f.z, s.x, s.z) > 2.6 * 2.6) return;
          mks[i].visible = false; this.got++;
          if (this.got < 3) { say('shop', lines[this.got - 1]); SFX.cash(); }
          else {
            say('shop', 'Rosa can come get it herself!'); say('you', "He's running. Of course he's running.");
            const rp = roadPointNear(s.x, s.z); this.car = spawnAt('sedan', rp, 0x7d6a52); this.car.health = 160;
            this.car.driver = 'ai'; this.car.ai = { mode: 'flee', navT: 0, speedK: 0.72 }; this.stage = 'chase';
          }
        });
      } else if (this.stage === 'chase') {
        const v = this.car; this.blips = [{ x: v.pos.x, z: v.pos.z, color: '#ff3b3b', edge: true }];
        this.obj = 'Stop the shopkeeper. Ram his car until it gives up.';
        if (v.dead) return endMission(false, 'The money went up in flames with his car.');
        if (v.health < 45) {
          v.ai = { mode: 'parked' }; v.driver = null;
          const [fx, fz] = v.fwd(); const o = new Ped('civ', v.pos.x - fz * 2, v.pos.z + fx * 2, { look: { shirt: 0xe0e0e0, pants: 0x5a4a3a, skin: 0xb07a55, hair: 0x888888 } });
          o.mission = true; o.state = 'surrender'; this.owner = o; this.stage = 'grab'; say('shop', "Okay! Okay! Don't hurt me!");
        }
        if (dist2(v.pos.x, v.pos.z, f.x, f.z) > 400 * 400) return endMission(false, 'He got away with the money.');
      } else if (this.stage === 'grab') {
        const o = this.owner; this.blips = [{ x: o.pos.x, z: o.pos.z, color: '#ffd23d', edge: true }];
        this.obj = 'Walk up to the shopkeeper and take the cash.';
        if (!o.alive) { this.stage = 'return'; say('you', 'Guess I\'ll take it off him then.'); }
        else if (!player.car && dist2(f.x, f.z, o.pos.x, o.pos.z) < 2.6 * 2.6) { say('shop', 'Take it! Take it all!'); SFX.cash(); o.mission = false; o.state = 'walk'; o.flee(f, 8); this.stage = 'return'; }
      } else {
        homeMk.visible = true; this.blips = [{ x: home.x, z: home.z, color: '#ff4d6d', edge: true }];
        this.obj = 'Bring the money back to <b>Rosa</b> at the Lucky Club.';
        if (dist2(f.x, f.z, home.x, home.z) < 4 * 4 && (!player.car || player.car.speed < 3)) { say('rosa', 'All of it. Good. You might last a while here.'); return endMission(true, '', 1200); }
      }
    },
    cleanup() { if (this.car) { this.car.persistent = false; } if (this.owner && this.owner.alive) { this.owner.mission = false; this.owner.state = 'walk'; } },
  };
}
function mShopping() {
  const drop = spotOf(SPOTS.vinnie).P, lots = blocks.flat().filter(b => b.type === 'lot');
  const types = ['sports', 'muscle', 'taxi'], cols = [0xffc23d, 0x2a6bd4, 0xf2c200];
  const cars = types.map((t, k) => {
    const b = lots[(k * 2 + randi(0, 1)) % lots.length], s = pick(b.slots);
    if (s.car && s.car !== player.car) s.car.dispose();
    const v = new Vehicle(t, s.x, s.z, s.h, cols[k]); v.persistent = true; v.slot = s; s.car = v; v.wanted = true; return v;
  });
  const mk = makeMarker(0xff9a3d, 3, 2.4); mk.position.copy(drop);
  const lines = ['Beautiful. Look at those lines.', 'Easy, easy… okay, you parked it. Mostly.', 'And the taxi! My buyer is going to cry.'];
  return {
    kind: 'story', done: 0, markers: [mk], blips: [], obj: '',
    update(dt) {
      for (const v of cars) if (v.wanted && v.dead) return endMission(false, `The ${v.t.name} was wrecked. Vinnie can't sell scrap.`);
      const left = cars.filter(v => v.wanted);
      this.blips = left.filter(v => v !== player.car).map(v => ({ x: v.pos.x, z: v.pos.z, color: '#ffd23d', edge: true }));
      const inOne = left.includes(player.car);
      if (inOne) this.blips.push({ x: drop.x, z: drop.z, color: '#ff9a3d', edge: true });
      this.obj = inOne ? `Deliver the ${player.car.t.name} to Vinnie's garage <b>(${this.done}/3)</b>.` : `Steal the cars on Vinnie's list: Nova GT, Brawler, Cabbie <b>(${this.done}/3)</b>.`;
      if (inOne && !player.car.alarmed) { player.car.alarmed = true; setStars(Math.max(wanted.stars, 1)); toast('Car alarm! Lose the heat or just floor it.', 2); }
      if (inOne && dist2(player.car.pos.x, player.car.pos.z, drop.x, drop.z) < 9 * 9 && player.car.speed < 3) {
        const v = player.car; v.wanted = false; exitVehicle(); fxDust(v.pos.x, 0.5, v.pos.z, 8); v.dispose();
        say('vinnie', lines[this.done]); this.done++; SFX.cash();
        if (this.done >= 3) return endMission(true, '', 2000);
      }
    },
    cleanup() { for (const v of cars) v.persistent = false; },
  };
}
function mShadow() {
  const sp = spotOf(SPOTS.hale);
  const car = spawnAt('sedan', { x: sp.lane.x + 14, z: sp.lane.z, h: Math.PI / 2 }, 0x2a2d33); car.health = 250;
  const ride = spawnAt('sedan', { x: sp.lane.x - 6, z: sp.lane.z, h: Math.PI / 2 }, 0x4a5568); ride.persistent = false;
  const route = makeRoute(car.pos.x + 20, car.pos.z, 7);
  car.driver = 'ai'; car.ai = { mode: 'scripted', navT: 0, drive: null };
  let moss = null, dealer = null;
  const m = {
    kind: 'story', stage: 'wait', t: 0, spotT: 0, lostT: 0, markers: [], blips: [], obj: '', meter: null,
    onAlarm() { if (moss) moss.aggro = true; if (dealer) dealer.aggro = true; },
    onGunshot() { if (this.stage === 'meet') this.onAlarm(); },
    update(dt) {
      this.t += dt; const f = focusPos();
      if (this.stage === 'wait') {
        this.obj = 'Moss is about to leave. Get in the unmarked car behind his.';
        this.blips = [{ x: car.pos.x, z: car.pos.z, color: '#ff3b3b', edge: true }];
        if (player.car || this.t > 14) { this.stage = 'tail'; this.t = 0; car.ai.drive = routeDriver(route, 12.5, false); say('hale', 'He\'s moving. Keep your distance.'); }
        return;
      }
      if (this.stage === 'tail') {
        if (car.dead) return endMission(false, 'You were supposed to follow him, not blow him up.');
        const d = Math.sqrt(dist2(f.x, f.z, car.pos.x, car.pos.z));
        this.blips = [{ x: car.pos.x, z: car.pos.z, color: '#ff3b3b', edge: true }];
        this.meter = { v: clamp(d / 140, 0, 1), zone: [16 / 140, 95 / 140], label: d < 16 ? 'TOO CLOSE!' : d > 95 ? 'LOSING HIM' : 'DISTANCE ' + Math.round(d) + ' M' };
        this.obj = 'Follow <b>Moss</b>. Not too close, not too far.';
        if (this.t > 5) {
          if (d < 16) { this.spotT += dt; if (this.spotT > 3) return endMission(false, 'Moss spotted you.'); } else this.spotT = Math.max(0, this.spotT - dt);
          if (d > 95) { this.lostT += dt; if (this.lostT > 8) return endMission(false, 'You lost him.'); } else this.lostT = 0;
        }
        if (car.ai.arrived) {
          this.stage = 'meet'; this.meter = null; car.ai = { mode: 'parked' }; car.driver = null;
          const [fx, fz] = car.fwd();
          moss = new Ped('guard', car.pos.x - fz * 2, car.pos.z + fx * 2, { look: CAST.moss.look }); moss.mission = true; moss.health = 110;
          dealer = new Ped('guard', car.pos.x - fz * 2 + fx * 4, car.pos.z + fx * 2 + fz * 4, { look: { shirt: 0x8a1f1f, sleeves: 0x8a1f1f, pants: 0x111111, skin: 0x8a5a3c, hair: 0x111111, shades: true, armed: true } }); dealer.mission = true; dealer.health = 100;
          moss.heading = Math.atan2(dealer.pos.x - moss.pos.x, dealer.pos.z - moss.pos.z); dealer.heading = moss.heading + Math.PI;
          if (d < 70) { say('moss', 'You got the money?'); say('dealer', 'You got the names? Hale\'s people, all of them.'); }
        }
        return;
      }
      if (this.stage === 'meet') {
        this.obj = 'Take out <b>Moss</b> and the dealer.';
        this.blips = [moss, dealer].filter(p => p.alive).map(p => ({ x: p.pos.x, z: p.pos.z, color: '#ff3b3b', edge: true }));
        if (!moss.alive && !dealer.alive) { say('hale', 'Clean work. I\'ll make sure the report says "accident".'); return endMission(true, '', 2500); }
      }
    },
    cleanup() { car.persistent = false; if (car.ai && car.ai.mode === 'scripted') car.ai = { mode: 'parked' }; for (const p of [moss, dealer]) if (p && p.alive) { p.mission = false; p.aggro = false; } },
  };
  return m;
}
function mHotSeat() {
  const sp = spotOf(SPOTS.dex);
  const car = spawnAt('muscle', sp.lane, 0x2f8a5a); car.health = 420;
  const zone = new V3(LIMIT - 13, 0, rand(-120, 120));
  const mk = makeMarker(0xff3b3b, 10, 3); mk.position.copy(zone); mk.visible = false;
  return {
    kind: 'story', stage: 'get', fuse: 0, beepT: 0, markers: [mk], blips: [], obj: '', meter: null,
    update(dt) {
      const kmh = Math.abs(car.vF) * 3.6, inIt = player.car === car;
      if (this.stage === 'get') {
        this.obj = "Get in Dex's car."; this.blips = [{ x: car.pos.x, z: car.pos.z, color: '#5cff8a', edge: true }];
        if (inIt) { this.stage = 'arm'; say('dex', 'Okay, okay. Get it over sixty and keep it there!'); }
      } else if (this.stage === 'arm') {
        this.obj = 'Get the car over <b>60 km/h</b> to arm the bomb.';
        this.meter = { v: clamp(kmh / 120, 0, 1), zone: [60 / 120, 1], label: Math.round(kmh) + ' KM/H' };
        if (inIt && kmh > 60) { this.stage = 'drive'; mk.visible = true; setWaypoint(zone.x, zone.z); say('dex', "It's armed! Don't drop below fifty! Beach! Go go go!"); }
      } else if (this.stage === 'drive' || this.stage === 'bail') {
        if (car.dead) { if (this.stage === 'bail' && !player.car && !player.dead) { say('dex', 'Did it blow? It blew. Okay. Good. My car… good.'); return endMission(true, '', 3000); } return endMission(false, 'Boom. That was not the beach.'); }
        this.blips = [{ x: zone.x, z: zone.z, color: '#ff3b3b', edge: true }];
        const slow = kmh < 50;
        this.fuse = slow ? this.fuse + dt : Math.max(0, this.fuse - dt * 0.5);
        this.meter = { v: clamp(kmh / 120, 0, 1), zone: [50 / 120, 1], label: slow ? `SPEED UP! ${Math.max(0, 1.6 - this.fuse).toFixed(1)}s` : Math.round(kmh) + ' KM/H' };
        this.beepT -= dt; if (this.beepT <= 0) { this.beepT = slow ? 0.15 : 0.6; SFX.beep(slow); }
        if (this.fuse > 1.6) { car.explode(); return; }
        if (this.stage === 'drive') {
          this.obj = 'Keep it above <b>50 km/h</b> and get to the beach.';
          if (!inIt) { this.obj = "You bailed too early! Get clear!"; }
          if (dist2(car.pos.x, car.pos.z, zone.x, zone.z) < 16 * 16) { this.stage = 'bail'; bigText('BAIL OUT!', touchMode ? 'Tap EXIT' : 'Press F', '#ff3b3b', 2); say('dex', 'NOW! JUMP!'); }
        } else this.obj = player.car ? `<b>Jump out now!</b> (${touchMode ? 'EXIT' : 'F'})` : 'Get clear of the car!';
        if (!inIt && this.stage === 'drive' && !car.dead) this.earlyBail = true;
        if (this.earlyBail && car.dead) return endMission(false, 'You ditched it before the beach.');
      }
    },
    cleanup() { car.persistent = false; clearWaypoint(); },
  };
}
function mTurf() {
  const b = blocks[7][6], center = new V3(b.cx, CURB, b.cz);
  const w1 = []; for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; w1.push(gang(b.cx + Math.sin(a) * rand(8, 20), b.cz + Math.cos(a) * rand(6, 18))); }
  let w2 = [], van = null;
  return {
    kind: 'story', stage: 'go', markers: [], blips: [], obj: '',
    onAlarm() { w1.forEach(g => g.aggro = true); },
    onGunshot(pos) { if (dist2(pos.x, pos.z, center.x, center.z) < 80 * 80) this.onAlarm(); },
    update(dt) {
      const f = focusPos(), d2 = dist2(f.x, f.z, center.x, center.z);
      if (this.stage === 'go') {
        this.obj = 'Take back Rosa\'s car lot from the <b>Serpents</b>.';
        this.blips = d2 > 90 * 90 ? [{ x: center.x, z: center.z, color: '#ff3b3b', edge: true }] : w1.filter(g => g.alive).map(g => ({ x: g.pos.x, z: g.pos.z, color: '#ff3b3b', edge: false, small: true }));
        if (d2 < 60 * 60 && !this.taunt) { this.taunt = true; say('serpent', 'This lot belongs to Viktor now!'); }
        if (w1.every(g => !g.alive)) {
          this.stage = 'wave2'; say('rosa', 'More of them coming. A van. Get ready.');
          const r = spawnRoadCar('van', 90, 170, false);
          if (r) { van = r.v; van.persistent = true; van.driver = 'ai'; van.ai = { mode: 'scripted', drive: (v, dt) => { if (dist2(v.pos.x, v.pos.z, center.x, center.z) < 20 * 20) { speedControl(v, 0); v.ai.arrived = true; } else navTo(v, center.x, center.z, dt, 22); } }; }
          this.t2 = 0;
        }
      } else if (this.stage === 'wave2') {
        this.t2 += dt; this.obj = 'Serpent reinforcements incoming!';
        if (van && !van.dead) this.blips = [{ x: van.pos.x, z: van.pos.z, color: '#ff3b3b', edge: true }];
        if (!van || van.dead || (van.ai && van.ai.arrived) || this.t2 > 25) {
          const p = van && !van.dead ? van.pos : center;
          for (let k = 0; k < 4; k++) { const g = gang(p.x + rand(-3, 3), p.z + rand(-3, 3)); g.aggro = true; w2.push(g); }
          if (van) { van.ai = { mode: 'parked' }; van.driver = null; }
          this.stage = 'fight2';
        }
      } else if (this.stage === 'fight2') {
        this.obj = 'Wipe out the last of the Serpents.';
        this.blips = w2.filter(g => g.alive).map(g => ({ x: g.pos.x, z: g.pos.z, color: '#ff3b3b', edge: true, small: true }));
        if (w2.every(g => !g.alive)) { say('rosa', "That's my lot. Viktor is going to hear about this."); return endMission(true, '', 3500); }
      }
    },
    cleanup() { for (const g of w1.concat(w2)) if (g.alive) { g.mission = false; } if (van) van.persistent = false; },
  };
}
function mScore() {
  const r = spawnRoadCar('van', 140, 230, false);
  const truck = r ? r.v : spawnAt('van', roadPointNear(player.pos.x + 150, player.pos.z), 0x30343c);
  truck.paint.material = paintMat(0x30343c); truck.color = 0x30343c; truck.persistent = true; truck.health = 480;
  truck.driver = 'ai'; truck.ai = { mode: 'scripted', drive: routeDriver(makeRoute(truck.pos.x, truck.pos.z, 8), v => (v.health < 480 ? 24 : 15), true) };
  let guards = [], bag = null;
  return {
    kind: 'story', stage: 'chase', markers: [], blips: [], obj: '', meter: null,
    update(dt) {
      const f = focusPos();
      if (this.stage === 'chase') {
        if (truck.dead) return endMission(false, "The cash burned with the truck. Lin wanted it intact.");
        this.blips = [{ x: truck.pos.x, z: truck.pos.z, color: '#ff3b3b', edge: true }];
        this.meter = { v: clamp((truck.health - 130) / 350, 0, 1), zone: [0, 1], label: 'TRUCK ARMOR' };
        this.obj = 'Find the <b>armored truck</b> and wreck it until it stops.';
        if (truck.health < 130) {
          this.stage = 'guards'; this.meter = null; truck.ai = { mode: 'parked' }; truck.driver = null; truck.health = Math.max(truck.health, 60);
          const [fx, fz] = truck.fwd();
          for (const s of [-1, 1]) { const g = new Ped('guard', truck.pos.x - fz * s * 2, truck.pos.z + fx * s * 2, { look: { shirt: 0x6b6f78, sleeves: 0x6b6f78, pants: 0x2b2b2b, skin: pick(SKINS), cap: true, capColor: 0x2b2b2b, armed: true } }); g.mission = true; g.aggro = true; g.health = 90; guards.push(g); }
          say('guard', 'Hold it right there!'); setStars(Math.max(wanted.stars, 2));
        }
        if (dist2(truck.pos.x, truck.pos.z, f.x, f.z) > 450 * 450) return endMission(false, 'The truck got away.');
      } else if (this.stage === 'guards') {
        this.blips = guards.filter(g => g.alive).map(g => ({ x: g.pos.x, z: g.pos.z, color: '#ff3b3b', edge: true, small: true }));
        this.obj = 'Deal with the guards.';
        if (guards.every(g => !g.alive)) {
          this.stage = 'grab'; const [fx, fz] = truck.fwd();
          bag = makeMarker(0x5cff8a, 1.4, 2); bag.position.set(truck.pos.x - fx * (truck.t.L / 2 + 1.2), CURB * 0, truck.pos.z - fz * (truck.t.L / 2 + 1.2)); this.markers.push(bag);
        }
      } else if (this.stage === 'grab') {
        if (truck.dead && !this.grabbed) return endMission(false, 'The cash burned with the truck.');
        this.blips = [{ x: bag.position.x, z: bag.position.z, color: '#5cff8a', edge: true }];
        this.obj = 'Grab the cash from the back of the truck.';
        if (!player.car && dist2(f.x, f.z, bag.position.x, bag.position.z) < 2.4 * 2.4) { bag.visible = false; SFX.cash(); setStars(Math.max(wanted.stars, 4)); say('lin', 'You have it? Wonderful. Now lose those police.'); this.stage = 'escape'; }
      } else if (this.stage === 'escape') {
        this.blips = []; this.obj = 'You have the cash. <b>Lose the cops.</b>';
        if (wanted.stars === 0) return endMission(true, '', 6000);
      }
    },
    cleanup() { truck.persistent = false; for (const g of guards) if (g.alive) g.mission = false; },
  };
}
function mFinale() {
  const b = blocks[4][4], cx = b.cx, cz = b.cz;
  const guards = []; for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2 + 0.2; guards.push(gang(cx + Math.sin(a) * (k % 2 ? 24 : 26), cz + Math.cos(a) * (k % 2 ? 24 : 26), null, 90)); }
  const vik = new Ped('guard', cx + 4, cz - 25, { look: CAST.viktor.look }); vik.mission = true; vik.health = 340;
  const car = spawnAt('sports', { x: cx + 14, z: cz - BLOCK / 2 - ROAD / 2 + LANE, h: Math.PI / 2 }, 0xeeeeee);
  let boss = vik;
  return {
    kind: 'story', stage: 'fight', markers: [], blips: [], obj: '',
    onAlarm() { guards.forEach(g => g.aggro = true); vik.aggro = true; },
    onGunshot(pos) { if (dist2(pos.x, pos.z, cx, cz) < 90 * 90) this.onAlarm(); },
    update(dt) {
      const f = focusPos();
      if (this.stage === 'fight') {
        this.obj = 'Storm the Eon Tower plaza. Find <b>Viktor Krane</b>.';
        this.blips = [{ x: vik.pos.x, z: vik.pos.z, color: '#ff3b3b', edge: true }].concat(guards.filter(g => g.alive).map(g => ({ x: g.pos.x, z: g.pos.z, color: '#ff8a8a', edge: false, small: true })));
        if (!this.taunt && dist2(f.x, f.z, cx, cz) < 70 * 70) { this.taunt = true; say('viktor', "Rosa's errand runner. Come up here and say hello."); }
        if (!vik.alive) return this.win();
        if (vik.health < 170) {
          this.stage = 'run'; say('viktor', 'Enough! You want this city? Catch me!');
          vik.runTo = car.pos; vik.runSpeed = 6.5; vik.onArrive = () => {
            if (player.car === car || car.dead) { vik.runTo = null; vik.aggro = true; boss = vik; this.stage = 'last'; return; }
            const hp = vik.health; vik.dispose(); car.driver = 'ai'; car.ai = { mode: 'flee', navT: 0, speedK: 0.9 }; car.health = 260; this.vikHp = hp; this.stage = 'chase';
          };
        }
      } else if (this.stage === 'run') {
        this.blips = [{ x: vik.pos.x, z: vik.pos.z, color: '#ff3b3b', edge: true }];
        this.obj = "Viktor's running for his car. Stop him!";
        if (!vik.alive) return this.win();
      } else if (this.stage === 'chase') {
        this.blips = [{ x: car.pos.x, z: car.pos.z, color: '#ff3b3b', edge: true }];
        this.obj = "Chase down Viktor's <b>Nova GT</b>. Wreck it.";
        if (car.dead) { say('you', 'Nobody walks away from that.'); return this.win(); }
        if (car.health < 90) {
          car.ai = { mode: 'parked' }; car.driver = null;
          const [fx, fz] = car.fwd(); boss = new Ped('guard', car.pos.x - fz * 2, car.pos.z + fx * 2, { look: CAST.viktor.look }); boss.mission = true; boss.aggro = true; boss.health = 140;
          say('viktor', 'You think this ends with me? This city eats people like you!'); this.stage = 'last';
        }
      } else if (this.stage === 'last') {
        this.blips = [{ x: boss.pos.x, z: boss.pos.z, color: '#ff3b3b', edge: true }];
        this.obj = 'Finish <b>Viktor Krane</b>.';
        if (!boss.alive) return this.win();
      }
    },
    win() { endMission(true, '', 15000); },
    outro() { setTimeout(() => { if (game.state === 'play' && !player.dead) playOutro(); }, 3200); },
    cleanup() { car.persistent = false; for (const g of guards) if (g.alive) g.mission = false; },
  };
}
// ---------------------------------------------------------------- the campaign
const STORY = [
  { id: 's1', who: 'rosa', spot: 'club', title: 'FRESH START', mission: mFresh,
    text: 'New in town? I can always use a driver. Come see me outside the Lucky Club. — Rosa',
    lines: [
      { who: 'rosa', shot: 'establish', text: "So you're the one who's been joyriding through my streets." },
      { who: 'you', shot: 'you', text: 'Your streets?' },
      { who: 'rosa', shot: 'close', anim: 'hips', text: 'Every block from the beach to the Tower. Some people just don\'t know it yet.' },
      { who: 'rosa', shot: 'two', anim: 'point', text: "My nephew Tito is at the hospital. Nothing serious. He's an idiot." },
      { who: 'rosa', shot: 'boss', text: "Pick him up and bring him back here. Don't scratch him." },
      { who: 'you', shot: 'closeyou', text: 'And what do I get?' },
      { who: 'rosa', shot: 'low', anim: 'cross', text: 'Five hundred. And a reason to keep your phone on.' },
    ] },
  { id: 's2', who: 'rosa', spot: 'club', title: 'COLLECTIONS', mission: mCollect,
    text: 'Tito says you drive like a maniac. Good. I have more work. Lucky Club.',
    lines: [
      { who: 'rosa', shot: 'wide', text: 'Tito made it home in one piece. I\'m impressed.' },
      { who: 'rosa', shot: 'close', text: 'Three shop owners are behind on what they owe me.' },
      { who: 'rosa', shot: 'two', anim: 'point', text: 'Go say hello. Smile. Collect.' },
      { who: 'you', shot: 'you', text: "And if they don't pay?" },
      { who: 'rosa', shot: 'close', anim: 'shrug', text: 'Then you stop smiling.' },
    ] },
  { id: 's3', who: 'vinnie', spot: 'vinnie', title: 'SHOPPING LIST', mission: mShopping,
    text: 'Rosa vouched for you. Got a big order. Come see me by the garage. — V',
    lines: [
      { who: 'vinnie', shot: 'establish', anim: 'wave', text: "Ah, Rosa's new driver! Come in, come in. Mind the oil." },
      { who: 'vinnie', shot: 'close', text: 'I got a buyer up the coast. Very particular taste.' },
      { who: 'vinnie', shot: 'two', anim: 'point', text: 'A Nova GT, a Brawler, and, don\'t laugh, a Cabbie.' },
      { who: 'you', shot: 'closeyou', text: 'A taxi?' },
      { who: 'vinnie', shot: 'boss', anim: 'shrug', text: 'Rich people. They like irony. Bring all three to my garage.' },
      { who: 'vinnie', shot: 'two2', text: "They're parked in lots around town. Alarms, probably. You'll manage." },
    ] },
  { id: 's4', who: 'hale', spot: 'hale', title: 'SHADOW', mission: mShadow,
    text: 'This is Captain Hale. We need to talk. Police station, side entrance. Come alone.',
    lines: [
      { who: 'hale', shot: 'establish', anim: 'cross', text: "Relax. If I wanted you in a cell, you'd be in one." },
      { who: 'hale', shot: 'close', text: 'One of my detectives is selling information. Detective Moss.' },
      { who: 'hale', shot: 'two', anim: 'point', text: "He's leaving the station right now. Follow him. See who he meets." },
      { who: 'hale', shot: 'close', text: "Stay close, but not too close. If he makes you, it's over." },
      { who: 'you', shot: 'you', text: "And when I find out who he's meeting?" },
      { who: 'hale', shot: 'low', anim: 'cross', text: 'Then make sure neither of them talks to anyone again.' },
    ] },
  { id: 's5', who: 'dex', spot: 'dex', title: 'HOT SEAT', mission: mHotSeat,
    text: 'yo. rosa gave me ur number. im in the park. its urgent. like REALLY urgent',
    lines: [
      { who: 'dex', shot: 'establish', anim: 'wave', text: 'Oh thank god. Okay. Do not freak out.' },
      { who: 'dex', shot: 'close', anim: 'point', text: 'Somebody put a bomb in my car. Like, an actual bomb.' },
      { who: 'dex', shot: 'two', text: 'If it drops under fifty, it goes boom. There was a note. A rude note.' },
      { who: 'you', shot: 'closeyou', text: 'Why is that my problem?' },
      { who: 'dex', shot: 'boss', anim: 'shrug', text: "Because I'll pay you three grand and I can't drive." },
      { who: 'dex', shot: 'close', text: 'Get it over sixty, take it to the beach, and jump out. Easy!' },
    ] },
  { id: 's6', who: 'rosa', spot: 'club', title: 'TURF WAR', mission: mTurf,
    text: 'The Serpents hit my car lot. I need you. Now.',
    lines: [
      { who: 'rosa', shot: 'wide', anim: 'cross', text: "The Serpents took my car lot this morning. Viktor Krane's crew." },
      { who: 'rosa', shot: 'close', text: 'Nobody takes from me.' },
      { who: 'rosa', shot: 'two', anim: 'point', text: 'Take this. Clear them out. All of them.', ev: () => { const s = player.inv.smg; s.owned = true; s.ammo += 150; if (s.mag < 30) s.mag = 30; player.armor = 100; } },
      { who: 'you', shot: 'you', text: 'How many are there?' },
      { who: 'rosa', shot: 'low', text: "Enough that I'm giving you a machine gun and a vest." },
    ] },
  { id: 's7', who: 'lin', spot: 'lin', title: 'THE SCORE', mission: mScore,
    text: 'Rosa says you are reliable. I have a proposal. Come by the restaurant. — Lin',
    lines: [
      { who: 'lin', shot: 'establish', text: 'Come, come. You look hungry. Everyone who works for Rosa looks hungry.' },
      { who: 'lin', shot: 'close', text: "Every night an armored truck carries Viktor's money through this city." },
      { who: 'lin', shot: 'low', anim: 'hips', text: 'Tonight, it carries it to me.' },
      { who: 'you', shot: 'you', text: "Armored trucks don't stop for anyone." },
      { who: 'lin', shot: 'two', anim: 'shrug', text: 'Then make it stop. Wreck it, take the cash, lose the police.' },
      { who: 'lin', shot: 'close', text: 'Six thousand for you. The rest feeds my family. Very big family.' },
    ] },
  { id: 's8', who: 'rosa', spot: 'club', title: 'TOP OF THE WORLD', mission: mFinale,
    text: 'Hale sold us out to Viktor Krane. It ends tonight. Meet me at the club.',
    lines: [
      { who: 'rosa', shot: 'establish', anim: 'cross', text: 'Hale was working for Viktor the whole time.' },
      { who: 'rosa', shot: 'close', text: 'The money, the lot, the rat. All of it was Viktor cleaning house.' },
      { who: 'rosa', shot: 'two', anim: 'point', text: "He's at the Eon Tower plaza with every Serpent he has left." },
      { who: 'you', shot: 'closeyou', text: "Then that's where I'm going." },
      { who: 'rosa', shot: 'low', text: 'End it. Then this city is ours.' },
    ] },
];
const FLAVOR = [
  { at: 50, who: 'vinnie', text: "Heard there's a new face in town. I buy cars, no questions asked. Look for the pink V on your map." },
  { at: 150, who: 'nitro', text: 'Street races every night. Bring something fast to the pink R marker. Winner takes the pot.' },
  { at: 260, who: 'fixer', text: 'I have contracts that need a steady hand. Find me at the pink F. — The Fixer' },
  { at: 380, who: 'dispatch', text: 'EON CABS: drivers wanted! Hop in any Cabbie and press J to start your shift.' },
];
// ---------------------------------------------------------------- story state, meetings
const meet = { step: -1, marker: null, actor: null, sp: null };
function freshStory() { return { step: 0, avail: false, nextT: 25, playT: 0, flav: [] }; }
function refreshMeet() {
  const st = player.story;
  const want = st && st.avail && st.step < STORY.length && (!mission || mission.side) ? st.step : -1;
  if (want === meet.step) return;
  if (meet.marker) removeObj(meet.marker); if (meet.actor) meet.actor.dispose();
  meet.marker = meet.actor = null; meet.step = want;
  if (want < 0) return;
  const d = STORY[want], sp = spotOf(SPOTS[d.spot]), col = parseInt(castOf(d.who).color.slice(1), 16);
  meet.sp = sp; meet.marker = makeMarker(col, 1.5, 2.2); meet.marker.position.copy(sp.P);
  meet.actor = new Human(Object.assign({}, castOf(d.who).look)); meet.actor.gun.visible = false;
  meet.actor.g.position.set(sp.S.x, groundAt(sp.S.x, sp.S.z), sp.S.z); meet.actor.g.rotation.y = sp.face;
}
function updateStory(dt) {
  const st = player.story; if (!st) return;
  st.playT += dt;
  for (const fl of FLAVOR) if (st.playT > fl.at && !st.flav.includes(fl.who)) { st.flav.push(fl.who); textMsg(fl.who, fl.text); break; }
  if (!st.avail && st.step < STORY.length && !mission) {
    st.nextT -= dt;
    if (st.nextT <= 0) {
      st.avail = true; const d = STORY[st.step];
      textMsg(d.who, d.text, d.id);
      if (!waypoint) { const sp = spotOf(SPOTS[d.spot]); setWaypoint(sp.P.x, sp.P.z); }
    }
  }
  refreshMeet();
  game.meetPrompt = null;
  if (meet.step >= 0 && meet.actor) {
    animMarker(meet.marker, game.elapsed);
    const sp = meet.sp, f = focusPos(), d2 = dist2(f.x, f.z, sp.P.x, sp.P.z);
    meet.actor.pose(d2 < 30 * 30 ? 'wave' : 'idle', game.elapsed, false);
    if (d2 < 3.4 * 3.4 && !player.dead && (!player.car || player.car.speed < 5)) {
      if (wanted.stars > 0) game.meetPrompt = `<b>Lose the cops</b> before meeting ${castOf(STORY[meet.step].who).name}.`;
      else startStory();
    }
  }
}
function startStory() {
  const st = player.story, d = STORY[st.step], sp = meet.sp;
  if (mission && mission.side) endMission(false, '', 0, true);
  if (meet.marker) removeObj(meet.marker); if (meet.actor) meet.actor.dispose(); meet.marker = meet.actor = null;
  if (waypoint && dist2(waypoint.x, waypoint.z, sp.P.x, sp.P.z) < 30 * 30) clearWaypoint();
  meet.step = -2;
  playScene({ title: d.title, sub: castOf(d.who).name, S: sp.S, face: sp.face, cast: [{ id: d.who, rel: [0, 0] }], lines: d.lines }, () => {
    const m = d.mission(); if (!m) return;
    m.story = true; m.giver = 'story'; m.title = d.title;
    m.markers = m.markers || []; m.blips = m.blips || [];
    setMission(m); meet.step = -1;
    bigText(d.title, castOf(d.who).name, castOf(d.who).color, 2.6); SFX.ui();
  });
}
function storyEnded(m, pass) {
  const st = player.story;
  if (pass) {
    st.step++; st.avail = false; st.nextT = rand(18, 30);
    player.stats.story = st.step;
    if (st.step >= STORY.length) setTimeout(() => textMsg('rosa', "The city's yours, kid. Don't spend it all at once."), 20000);
    if (m.outro) m.outro();
  } else {
    const d = STORY[st.step];
    setTimeout(() => { if (player.story === st && st.avail) textMsg(d.who, 'That went sideways. Come back when you\'re ready.', d.id); }, 5000);
  }
}
function playOutro() {
  clearWanted(true);
  const sp = spotOf(SPOTS.tower);
  playScene({ title: 'THE END?', sub: 'EON CITY', S: sp.S, face: sp.face, cast: [{ id: 'rosa', rel: [0, 0] }], lines: [
    { who: 'rosa', shot: { pos: [sp.S.x + 30, 60, sp.S.z - 40], look: [blockC(4), 90, blockC(4)], drift: [0, -30, 10], fov: 55 }, text: "It's done." },
    { who: 'rosa', shot: 'two', text: 'No Viktor. No Hale. No Serpents.' },
    { who: 'you', shot: 'closeyou', text: 'So what now?' },
    { who: 'rosa', shot: 'close', anim: 'point', text: 'Now? Now we own the city.' },
    { who: 'rosa', shot: { pos: [sp.S.x, 3, sp.S.z - 12], look: [blockC(4), 120, blockC(4)], drift: [0, 1, -4], fov: 60 }, text: 'Try not to get bored.' },
  ] }, showCredits);
}
function showCredits() {
  const d = document.createElement('div'); d.id = 'credits';
  d.innerHTML = '<div class="t">EON CITY</div><p>STORY COMPLETE</p><p style="opacity:.7;max-width:80vw">The city is still yours: Eon Chips, races, taxi fares, vigilante and odd jobs are all out there.</p><p style="font-size:13px;opacity:.55;margin-top:18px">AN EON GAMES PRODUCTION</p>';
  document.body.appendChild(d); SFX.pass();
  const close = () => d.remove(); d.onclick = close; setTimeout(close, 9000);
  saveTo('auto', true);
}
function playIntro() {
  const safe = POI.find(o => o.type === 'safe').pos, p = player.pos, tx = blockC(4);
  playScene({ title: 'EON CITY', sub: 'EON GAMES PRESENTS', S: new V3(p.x, CURB, p.z + 2.3), face: Math.PI, player: 'keep', cast: [], lines: [
    { who: 'you', shot: { pos: [tx + 180, 120, tx - 160], look: [tx, 60, tx], drift: [-60, -30, 40], fov: 55 }, text: 'Eon City. Bright lights, fast cars, and nobody asks where you came from.', dur: 5.5 },
    { who: 'you', shot: { pos: [p.x - 60, 3.2, p.z - 9], look: [p.x, 2, p.z - 6], drift: [40, 0, 0], fov: 55 }, text: 'I rolled in with five hundred bucks, a pistol and no plan.', dur: 5 },
    { who: 'you', shot: { pos: [p.x + 0.6, p.y + 1.7, p.z - 2.4], look: [p.x, p.y + 1.6, p.z], drift: [0, 0, 0.6], fov: 45 }, text: "They say if you're useful here, the city finds you.", dur: 4.5 },
    { who: 'you', shot: { pos: [p.x - 1.2, p.y + 0.5, p.z - 3], look: [p.x, p.y + 1.9, p.z], drift: [0.6, 0, 0], fov: 50 }, text: 'Time to get useful.', dur: 3 },
  ] }, startTips);
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get SPOTS() { return SPOTS; }, get STORY() { return STORY; }, get freshStory() { return freshStory; }, get playIntro() { return playIntro; }, get spotOf() { return spotOf; }, get storyEnded() { return storyEnded; } });

export { SPOTS, STORY, buildStoryProps, meet, spawnAt, spotOf, updateStory };

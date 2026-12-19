// gameplay/side-jobs.js — taxi and vigilante side jobs
// Code moved verbatim from the single-file EonCity.html (former section 06_extras)
import { hooks, defineHooks } from '../core/hooks.js';
import { dist2, fmtMoney, pick, randi } from '../core/utils.js';
import { SFX } from '../audio/sfx.js';
import { N } from '../world/grid.js';
import { makeMarker } from '../core/particles.js';
import { nodeX } from '../world/navigation.js';
import { addMoney, focusPos, player } from './player.js';
import { Ped, peds } from './peds.js';
import { spawnRoadCar } from './traffic.js';
import { toast } from '../ui/hud.js';
import { endMission, mission, setMission, sidewalkSpot } from './missions.js';

// ---------------------------------------------------------------- side jobs: taxi & vigilante
function startSide(kind) {
  if (mission) return;
  const m = kind === 'taxi' ? mTaxi() : mVigilante(); if (!m) return;
  m.giver = kind; m.markers = m.markers || []; m.blips = m.blips || [];
  setMission(m); SFX.ui();
  toast(kind === 'taxi' ? '<b>Taxi</b>: pick up fares and get them there fast. Tips for speed, bonuses for streaks.' : '<b>Vigilante</b>: chase down fleeing suspects. Wreck their car, then deal with them.', 3.5);
}
function mTaxi() {
  const m = {
    kind: 'taxi', side: true, title: 'Taxi', stage: 'pickup', ped: null, dest: null, streak: 0, earned: 0, timer: null, outT: 0, mk: null, markers: [], blips: [], obj: '',
    newFare() {
      this.timer = null; this.stage = 'pickup';
      const f = focusPos(); let best = null, bd = 1e9;
      for (const p of peds) { if (!p.alive || p.kind !== 'civ' || p.mission) continue; const d = dist2(p.pos.x, p.pos.z, f.x, f.z); if (d > 20 * 20 && d < 110 * 110 && d < bd) { bd = d; best = p; } }
      if (!best) { const sp = sidewalkSpot(40, 120, f); best = new Ped('civ', sp.x, sp.z); }
      best.mission = true; best.state = 'hail'; this.ped = best; this.obj = 'Pick up the passenger waving you down.';
    },
    update(dt) {
      const car = player.car;
      if (!car || car.type !== 'taxi' || car.dead) { this.outT += dt; this.obj = 'Get back in your cab!'; if (this.outT > 12) return endMission(false, 'You abandoned the taxi.'); return; }
      this.outT = 0;
      if (this.stage === 'pickup') {
        const p = this.ped;
        if (!p || !p.alive) { if (p) p.mission = false; toast('Your passenger is gone. Finding another fare…', 2); return this.newFare(); }
        this.blips = [{ x: p.pos.x, z: p.pos.z, color: '#ffd23d', edge: true }];
        if (dist2(car.pos.x, car.pos.z, p.pos.x, p.pos.z) < 8 * 8 && car.speed < 2) { this.stage = 'board'; p.state = 'board'; p.boardTo = car.pos; this.boardT = 0; this.obj = 'Wait for them to get in…'; }
      } else if (this.stage === 'board') {
        const p = this.ped; this.boardT += dt;
        if (!p.alive) { this.stage = 'pickup'; return; }
        if (car.speed > 3) { p.state = 'hail'; this.stage = 'pickup'; this.obj = 'Stop next to the passenger.'; return; }
        if (dist2(car.pos.x, car.pos.z, p.pos.x, p.pos.z) < 2.8 * 2.8 || this.boardT > 4) {
          p.mission = false; p.dispose(); this.ped = null; SFX.ui();
          this.dest = sidewalkSpot(140, 420, car.pos);
          const d = Math.sqrt(dist2(car.pos.x, car.pos.z, this.dest.x, this.dest.z));
          this.timer = Math.round(d / 11) + 20; this.fare = Math.round((25 + d * 0.35) / 5) * 5; this.stage = 'ride';
          if (!this.mk) { this.mk = makeMarker(0xffd23d, 2.4, 2.4); this.markers.push(this.mk); }
          this.mk.visible = true; this.mk.position.copy(this.dest);
          this.obj = `Drive your passenger to the marked stop. Fare: ${fmtMoney(this.fare)}`;
        }
      } else if (this.stage === 'ride') {
        this.timer -= dt; this.blips = [{ x: this.dest.x, z: this.dest.z, color: '#ffd23d', edge: true }];
        if (this.timer <= 0) { toast('Too slow. Your passenger bailed.', 2.5); SFX.fail(); this.streak = 0; const q = new Ped('civ', car.pos.x + 2, car.pos.z); q.flee(car.pos, 6); this.mk.visible = false; return this.newFare(); }
        if (dist2(car.pos.x, car.pos.z, this.dest.x, this.dest.z) < 7 * 7 && car.speed < 2.5) {
          this.streak++; const tip = Math.round(this.timer) * 3 + (this.streak > 1 ? this.streak * 25 : 0), pay = Math.round((this.fare + tip) * (hooks.owns('cabs') ? 1.5 : 1));
          addMoney(pay); this.earned += pay; player.stats.fares = (player.stats.fares || 0) + 1;
          toast(`Fare <b>${fmtMoney(this.fare)}</b> + tip <b>${fmtMoney(tip)}</b>${this.streak > 1 ? ` · streak ×${this.streak}` : ''}${hooks.owns('cabs') ? ' · <b style="color:var(--green)">+50% Cab Co.</b>' : ''}`, 3);
          const q = new Ped('civ', this.dest.x, this.dest.z); q.setWalk(); this.mk.visible = false;
          this.newFare();
        }
      }
    },
    cleanup() { if (this.ped && this.ped.alive) { this.ped.mission = false; this.ped.state = 'walk'; this.ped.path = null; } if (this.earned) toast(`Taxi shift earnings: <b>${fmtMoney(this.earned)}</b>`, 3); },
  };
  m.newFare(); return m;
}
function mVigilante() {
  const m = {
    kind: 'vigilante', side: true, title: 'Vigilante', level: 1, stage: 'chase', car: null, sus: null, timer: 0, outT: 0, earned: 0, retry: 0, markers: [], blips: [], obj: '',
    spawn() {
      const r = spawnRoadCar(pick(['muscle', 'sports', 'sedan', 'muscle']), 110, 220, false);
      if (!r) { this.retry = 1; return; }
      const v = r.v; v.driver = 'ai'; v.ai = { mode: 'flee', navT: 0, speedK: Math.min(0.95, 0.72 + this.level * 0.03) }; v.persistent = true; v.health = v.t.hp * (1 + this.level * 0.1);
      this.car = v; this.stage = 'chase'; this.timer = 90 + this.level * 10; this.obj = `Level ${this.level}: wreck the suspect's car.`;
    },
    win(msg) {
      const pay = 200 + this.level * 150; addMoney(pay); this.earned += pay; player.stats.vigil = Math.max(player.stats.vigil || 0, this.level);
      toast(`${msg} <b>+${fmtMoney(pay)}</b> · level ${this.level} cleared`, 3); SFX.pass();
      if (this.car) this.car.persistent = false; if (this.sus) this.sus.mission = false;
      this.sus = null; this.level++; this.retry = 2.5; this.blips = []; this.obj = 'Dispatch is finding the next suspect…';
    },
    update(dt) {
      const pc = player.car;
      if (!pc || !pc.t.police || pc.dead) { this.outT += dt; this.obj = 'Get back in a police car!'; if (this.outT > 15) return endMission(false, 'Vigilante ended.'); } else this.outT = 0;
      if (this.retry > 0) { this.retry -= dt; if (this.retry <= 0) this.spawn(); return; }
      this.timer -= dt; if (this.timer <= 0) return endMission(false, 'The suspect got away.');
      const v = this.car;
      if (this.stage === 'chase') {
        this.blips = [{ x: v.pos.x, z: v.pos.z, color: '#ff3b3b', edge: true }];
        if (v.dead) return this.win('The suspect went up in flames.');
        if (v.health < v.t.hp * 0.35) {
          v.ai = { mode: 'parked' }; v.driver = null;
          const [fx, fz] = v.fwd(); const s = new Ped('guard', v.pos.x - fz * (v.t.W / 2 + 0.9), v.pos.z + fx * (v.t.W / 2 + 0.9));
          s.mission = true; s.aggro = true; s.health = 50 + this.level * 8; this.sus = s; this.stage = 'foot';
          this.obj = 'The suspect is on foot and armed. Take them down!'; toast('Suspect bailed out!', 2);
        }
        if (dist2(v.pos.x, v.pos.z, player.pos.x, player.pos.z) > 430 * 430) return endMission(false, 'The suspect got away.');
      } else if (this.stage === 'foot') {
        const s = this.sus; this.blips = [{ x: s.pos.x, z: s.pos.z, color: '#ff3b3b', edge: true }];
        if (!s.alive) return this.win('Suspect down.');
      }
    },
    cleanup() {
      if (this.car) { this.car.persistent = false; if (this.car.ai && this.car.ai.mode === 'flee') this.car.ai = { mode: 'leave', tx: nodeX(randi(0, N)), tz: nodeX(randi(0, N)) }; }
      if (this.sus && this.sus.alive) { this.sus.mission = false; this.sus.aggro = false; }
      if (this.earned) toast(`Vigilante earnings: <b>${fmtMoney(this.earned)}</b>`, 3);
    },
  };
  m.spawn(); return m;
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get startSide() { return startSide; } });

export { startSide };

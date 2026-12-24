// Mission runner. A mission is an async function that reads like a script; every wait is polled
// from the game loop, so pausing, failing and retrying all work cleanly.
import * as THREE from 'three';
import { Actor, Fighter } from '../entities/actor.js';
import { Vehicle } from '../entities/vehicle.js';
import { LOOKS } from '../entities/person.js';
import { pick, rand } from '../core/util.js';

export const CAST = { Cal: { v: 0, pitch: 0.92 }, Josie: { f: 1, v: 0, pitch: 1.08 }, Fitch: { v: 1, pitch: 0.72, rate: 0.95 }, Odile: { f: 1, v: 1, pitch: 0.92 }, Vane: { v: 2, pitch: 0.82, rate: 0.98 }, Pike: { v: 3, pitch: 1.12, rate: 1.12 }, Tideman: { v: 2, pitch: 0.8 }, Passenger: { f: 1, v: 2 }, Dispatch: { f: 1, v: 1 } };
class Stop extends Error {}
export class Npc extends Actor { constructor(g, look, x, z, a, move = 'idle') { super(g, look, x, z, a, { hp: 999, kind: 'npc' }); this.move = move; this.god = true; } think(dt) { this.st.move = this.move; this.speed = 0; if (this.watch) { const p = this.g.player.pos; if (p.distanceTo(this.pos) < 9) this.face(p.x, p.z, dt, 4); } } }

export class Missions {
  constructor(g) { this.g = g; this.active = null; this.waits = []; this.junk = []; this.goal = null; this.foes = []; }
  get busy() { return !!this.active; }
  async start(def, retry = false) {
    if (this.active) return; const g = this.g; this.active = def; this.waits = []; this.junk = []; this.foes = []; this.retry = retry; this.reason = null; this.snap = { hp: g.player.hp, armour: g.player.armour, w: JSON.stringify(g.player.weapons), cash: g.player.cash }; g.hud.hint(''); g.objective = null; if (!def.side) { g.police.reset(); g.hud.card(def.title, def.no ? `Mission ${def.no} of 6` : 'Job'); }
    try { await def.run(this, g, g.player); if (this.active !== def) return; this.finish(def); } catch (e) { if (!(e instanceof Stop)) console.error(e); if (this.active === def) this.failed(def, e instanceof Stop ? e.message : 'Something went wrong'); }
  }
  finish(def) { const g = this.g; this.clean(); this.active = null; g.hud.objective(''); if (def.pay) g.player.earn(def.pay); if (!def.side) { g.hud.card(def.passText || 'Job done', def.title, def.pay ? `£${def.pay.toLocaleString('en-GB')} earned` : '', 'good'); g.audio.ui('pass'); g.story = Math.max(g.story, def.no); g.save(); } def.after?.(g); }
  failed(def, why) { const g = this.g; this.clean(); this.active = null; g.endScene(); g.hud.objective(''); g.hud.card('Washed out', def.title, why, 'bad'); g.audio.ui('fail'); if (!def.side && !g.player.dead && !g.respawning) { g.police.reset(); setTimeout(() => { if (!this.active) g.hud.hint(`Go back to the marker, or press {job} to retry <b>${def.title}</b>.`, 12); }, 2600); this.last = def; } }
  fail(why) { if (!this.active) return; this.reason = why; for (const w of this.waits) w.no(new Stop(why)); this.waits = []; }
  abort() { this.fail('You walked away'); }
  clean() { const g = this.g; this.waits = []; this.goal = null; this.guard = null; g.hud.timer(null, null); g.hud.bar(null, null); for (const j of this.junk) { if (j instanceof Vehicle) { j.god = false; if (!j.driver?.isPlayer) { j.mission = false; if (j.driver && !j.driver.isPlayer) { j.driver = null; j.ctl.throttle = 0; j.ctl.brake = 1; j.holdBrake = true; } g.traffic.cars.push(j); j.keep = false; } else j.mission = false; } else if (j instanceof Fighter) { if (!j.dead) j.state = 'leave', (j.leaveTo = { x: j.pos.x + rand(-60, 60), z: j.pos.z + rand(-60, 60) }); } else if (j instanceof Npc) { g.npcs.splice(g.npcs.indexOf(j), 1); j.remove(); } else j.remove?.(); } this.junk = []; this.foes = []; g.police.off = false; g.traffic.density = 1; g.crowd.density = 1; }
  update(dt) { if (this.guard && this.active) { const r = this.guard(); if (r) return this.fail(r); } for (const w of [...this.waits]) { w.t += dt; let ok = false; try { ok = w.fn(w.t, dt); } catch (e) { console.error(e); ok = true; } if (ok) { const i = this.waits.indexOf(w); if (i >= 0) this.waits.splice(i, 1); w.yes(ok); } } }

  // ---- script vocabulary ----
  until(fn) { return new Promise((yes, no) => { if (!this.active) return no(new Stop('')); this.waits.push({ fn, yes, no, t: 0 }); }); }
  wait(s) { return this.until((t) => t >= s); }
  obj(t) { this.g.hud.objective(t); }
  own(j) { this.junk.push(j); return j; }
  car(id, x, z, a, o = {}) { const c = new Vehicle(this.g, id, x, z, a, o); c.mission = true; c.keep = true; this.g.vehicles.push(c); return this.own(c); }
  foe(x, z, o = {}) { const g = this.g, f = new Fighter(g, o.look || pick(LOOKS.thug), x, z, o.a ?? rand(0, 6.28), { hp: 80, team: 'tide', kind: 'gang', weapon: 'fists', ...o }); g.fighters.push(f); this.foes.push(f); return this.own(f); }
  npc(who, x, z, a, move) { const n = new Npc(this.g, LOOKS[who][0], x, z, a, move); this.g.npcs.push(n); return this.own(n); }
  /** Drive or walk to a place. */
  async reach(x, z, r, text, { car = null, stop = false, foot = false } = {}) { const g = this.g, p = g.player; if (text) this.obj(text); this.goal = { x, z, r, y: g.city.ground(x, z) }; await this.until(() => { const d = Math.hypot(p.pos.x - x, p.pos.z - z); this.goal.hint = car && p.vehicle !== car; if (car && !car.gone && p.vehicle !== car) { this.alt = car; return false; } this.alt = null; return d < r && (!stop || p.speed < 1.2) && (!foot || !p.vehicle); }); this.goal = null; this.alt = null; g.audio.ui('check'); }
  async getIn(c, text) { this.obj(text); this.alt = c; await this.until(() => this.g.player.vehicle === c); this.alt = null; }
  async clear(list, text) { if (text) this.obj(text); await this.until(() => list.every((f) => f.dead || f.gone)); }
  /** Lines spoken during play (phone or shouted). */
  async say(lines) { const g = this.g; for (const [who, text] of lines) { g.hud.sub(who, text); g.audio.say(text, CAST[who]); g.audio.duck(true); await this.until((t) => t > lineTime(text)); } g.hud.sub(); g.audio.duck(false); }
  talk(lines) { this.say(lines).catch(() => {}); }
  /** A cutscene: [{ who, text, from, to, look, look2, fov, time, act }] */
  async scene(shots) { const g = this.g; if (this.retry && !shots.keep) { for (const s of shots) s.act?.(); return; } g.startScene(); try { for (const s of shots) { s.act?.(); this.voice(s.text ? s : null); if (s.from) g.shot = { ...s, t: 0, time: s.time || (s.text ? lineTime(s.text) + 0.6 : 3.5) }; if (s.text) { g.hud.sub(s.who, s.text); g.audio.say(s.text, CAST[s.who]); } else g.hud.sub(); g.sceneSkip = false; const T = s.time || lineTime(s.text || ''); await this.until((t) => t > T || (g.sceneSkip && t > 0.25)); } } finally { this.voice(null); g.endScene(); } }
  /** Whoever has the line moves their hands and mouth; the other one listens. */
  voice(s) { const g = this.g, P = g.player, all = [P, ...g.npcs, ...this.foes]; for (const a of all) if (a.person) a.person.speaking = false; g.talking = false; for (const n of g.npcs) if (n.move === 'talk') n.move = 'idle'; if (!s) return; const sp = s.sp || (s.who === 'Cal' && !s.phone ? P : null); if (!sp?.person) return; sp.person.speaking = true; if (sp === P) g.talking = true; else if (sp.move === 'idle') sp.move = 'talk'; }
  /** Over-the-shoulder framing for a speaker, with a slow push in. */
  ots(sp, li, side = 1) { const a = () => sp.pos, b = () => li.pos, mk = (back, off, h) => () => { const p = a(), q = b(), dx = p.x - q.x, dz = p.z - q.z, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l; return { x: q.x - ux * back + uz * off * side, y: q.y + h, z: q.z - uz * back - ux * off * side }; }; return { from: mk(1.15, 0.62, 1.68), to: mk(0.75, 0.55, 1.66), look: () => ({ x: a().x, y: a().y + sp.person.eye - 0.09, z: a().z }), fov: 34, sp }; }
  stand(x, z, a) { const p = this.g.player; if (p.vehicle) p.leave(true); p.rag = null; p.place(x, z, a); p.speed = 0; }
}
export const lineTime = (t) => Math.max(1.9, t.split(/\s+/).length * 0.335 + 0.95);
export { THREE };

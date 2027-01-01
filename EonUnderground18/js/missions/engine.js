// Mission runner. A mission is an async function that reads like a script; every wait is polled
// from the game loop, so pausing, failing and retrying all work cleanly.
import * as THREE from 'three';
import { Actor, Fighter } from '../entities/actor.js';
import { Vehicle } from '../entities/vehicle.js';
import { LOOKS } from '../entities/person.js';
import { voiceOf } from '../audio/voice.js';
import { pick, rand } from '../core/util.js';

class Stop extends Error {}
export class Npc extends Actor { constructor(g, look, x, z, a, move = 'idle') { super(g, look, x, z, a, { hp: 999, kind: 'npc' }); this.move = move; this.god = true; } think(dt) { this.st.move = this.move; this.speed = 0; if (this.watch) this.g.buying?.habits(this, dt); if (this.watch) { const p = this.g.player.pos; if (p.distanceTo(this.pos) < 9) this.face(p.x, p.z, dt, 4); } } }

export class Missions {
  constructor(g) { this.g = g; this.active = null; this.waits = []; this.junk = []; this.goal = null; this.foes = []; }
  get busy() { return !!this.active; }
  async start(def, retry = false) {
    if (this.active) return; const g = this.g, run = (this.run = {}); this.active = def; this.waits = []; this.junk = []; this.foes = []; this.retry = retry; this.reason = null; this.snap = { hp: g.player.hp, armour: g.player.armour, w: JSON.stringify(g.player.weapons), cash: g.player.cash }; g.hud.hint(''); g.objective = null; if (!def.side) { g.police.reset(); g.hud.card(def.title, def.no ? `Mission ${def.no} of 6` : 'Job'); }
    try { await def.run(this, g, g.player); if (this.run !== run || this.active !== def) return; this.finish(def); } catch (e) { if (!(e instanceof Stop)) console.error(e); if (this.run === run && this.active === def) this.failed(def, e instanceof Stop ? e.message : 'Something went wrong'); }
  }
  finish(def) { const g = this.g; this.clean(); this.active = null; g.hud.objective(''); if (def.pay) g.player.earn(def.pay); if (!def.side) { g.hud.card(def.passText || 'Job done', def.title, def.pay ? `£${def.pay.toLocaleString('en-GB')} earned` : '', 'good'); g.audio.ui('pass'); g.story = Math.max(g.story, def.no); g.save(); } def.after?.(g); }
  failed(def, why) { const g = this.g; this.clean(); this.active = null; g.endScene(); g.hud.objective(''); g.hud.card('Washed out', def.title, why, 'bad'); g.audio.ui('fail'); if (!def.side && !g.player.dead && !g.respawning) { g.police.reset(); setTimeout(() => { if (!this.active) g.hud.hint(`Go back to the marker, or press {job} to retry <b>${def.title}</b>.`, 12); }, 2600); this.last = def; } }
  fail(why) { if (!this.active) return; this.reason = why; for (const w of this.waits) w.no(new Stop(why)); this.waits = []; }
  abort() { this.fail('You walked away'); }
  /** Put it down at once and say nothing: the game itself is starting again or going back to the title. */
  drop() { this.last = null; if (!this.active) return; const w = this.waits; this.run = null; this.active = null; this.clean(); for (const q of w) q.no(new Stop('')); this.g.endScene(); }
  clean() { const g = this.g; this.waits = []; this.goal = null; this.guard = null; g.hud.timer(null, null); g.hud.bar(null, null); for (const j of this.junk) { if (j instanceof Vehicle) { j.god = false; if (!j.driver?.isPlayer) { j.mission = false; if (j.driver && !j.driver.isPlayer) { j.driver = null; j.ctl.throttle = 0; j.ctl.brake = 1; j.holdBrake = true; } g.traffic.cars.push(j); j.keep = false; } else j.mission = false; } else if (j instanceof Fighter) { if (!j.dead) j.state = 'leave', (j.leaveTo = { x: j.pos.x + rand(-60, 60), z: j.pos.z + rand(-60, 60) }); } else if (j instanceof Npc) { g.npcs.splice(g.npcs.indexOf(j), 1); j.remove(); } else j.remove?.(); } this.junk = []; this.foes = []; g.police.quiet = false; g.police.max = 5; g.traffic.density = 1; g.crowd.density = 1; }
  update(dt) { if (this.guard && this.active) { const r = this.guard(); if (r) return this.fail(r); } for (const w of [...this.waits]) { w.t += dt; let ok = false; try { ok = w.fn(w.t, dt); } catch (e) { console.error(e); ok = true; } if (ok) { const i = this.waits.indexOf(w); if (i >= 0) this.waits.splice(i, 1); w.yes(ok); } } }

  // ---- script vocabulary ----
  until(fn) { return new Promise((yes, no) => { if (!this.active) return no(new Stop('')); this.waits.push({ fn, yes, no, t: 0 }); }); }
  wait(s) { return this.until((t) => t >= s); }
  obj(t) { this.g.hud.objective(t); }
  own(j) { this.junk.push(j); return j; }
  car(id, x, z, a, o = {}) { const c = new Vehicle(this.g, id, x, z, a, o); c.mission = true; c.keep = true; this.g.vehicles.push(c); return this.own(c); }
  foe(x, z, o = {}) { const g = this.g, f = new Fighter(g, o.look || pick(LOOKS.thug), x, z, o.a ?? rand(0, 6.28), { hp: 80, team: 'tide', kind: 'gang', weapon: 'fists', ...o }); g.fighters.push(f); this.foes.push(f); return this.own(f); }
  npc(who, x, z, a, move) { const n = new Npc(this.g, LOOKS[who][0], x, z, a, move); this.g.npcs.push(n); return this.own(n); }
  /** Nobody stops to talk with the police at the door: shake them off, then come back. */
  async calm(x, z, r, text) { if (this.g.police.stars) await this.reach(x, z, r, text, { calm: true }); }
  /** Drive or walk to a place. calm: not while the police are after him. */
  async reach(x, z, r, text, { car = null, stop = false, foot = false, calm = false } = {}) { const g = this.g, p = g.player; let hot = false; if (text) this.obj(text); this.goal = { x, z, r, y: g.city.ground(x, z) }; await this.until(() => { const d = Math.hypot(p.pos.x - x, p.pos.z - z); if (calm && hot !== g.police.stars > 0) { hot = !hot; this.obj(hot ? 'Lose the <b>police</b> first' : text); } if (hot) return false; this.goal.hint = car && p.vehicle !== car; if (car && !car.gone && p.vehicle !== car) { this.alt = car; return false; } this.alt = null; return d < r && (!stop || p.speed < 1.2) && (!foot || !p.vehicle); }); this.goal = null; this.alt = null; g.audio.ui('check'); }
  async getIn(c, text) { this.obj(text); this.alt = c; await this.until(() => this.g.player.vehicle === c); this.alt = null; }
  async clear(list, text) { if (text) this.obj(text); await this.until(() => list.every((f) => f.dead || f.gone)); }
  /** Whose mouth a line comes out of, if they are anywhere near: Cal himself, someone standing by, or a man with a grudge. */
  mouth(who) {
    const g = this.g, p = g.player; if (who === 'Cal') return p; if (who === 'Passenger') return this.fare || null; const near = (l, r) => l.filter((a) => !a.dead && !a.gone && a.person && a.pos.distanceTo(p.pos) < r).sort((a, b) => a.pos.distanceTo(p.pos) - b.pos.distanceTo(p.pos))[0];
    return who === 'Tideman' ? near(this.foes, 70) : near(g.npcs.filter((n) => n.person.look.model === who.toLowerCase()), 18) || near(this.foes.filter((f) => f.name === who), 130) || null;
  }
  /** Lines spoken during play: shouted across the quay, or on the phone if the other one is not here. */
  async say(lines) {
    const g = this.g, V = g.audio.talk, clips = lines.map(([who, text]) => (who === 'Passenger' ? V.street.clips.get(`${voiceOf(this.fare || {})}|taxi|${text}`) : V.find(who, text))); V.ready(clips); V.makeWay(); this.speaking = true; const call = lines.some(([w]) => w !== 'Cal' && w !== 'Passenger' && !this.mouth(w)); let L = null; g.phone = call && !g.player.vehicle && !g.player.armed;
    try {
      for (let i = 0; i < lines.length; i++) { const [who, text] = lines[i], a = this.mouth(who), far = a ? a.pos.distanceTo(g.player.pos) : 0; g.hud.sub(who, text); g.audio.duck(true); L = V.play(clips[i], { person: a?.person, pos: a && a !== g.player && who !== 'Passenger' ? a.pos : null, how: !a && who !== 'Passenger' ? 'phone' : far > 40 ? 'mega' : null, ref: far > 40 ? 60 : 16 }); const T = lineTime(text), c = clips[i]; await this.until((t) => (c ? t > 0.4 && (L.over || t > c.d + 1.5) : t > T)); if (i < lines.length - 1) await this.wait(0.22); }
    } catch (e) { L?.stop(0.2); throw e; } finally { this.speaking = false; g.phone = false; g.hud.sub(); g.audio.duck(false); }
  }
  talk(lines) { this.say(lines).catch(() => {}); }
  /** A cutscene: [{ who, text, from, to, look, look2, fov, time, act, phone }] */
  async scene(shots) {
    const g = this.g, V = g.audio.talk; if (this.retry && !shots.keep) { for (const s of shots) s.act?.(); return; } const clips = shots.map((s) => (s.text ? V.find(s.who, s.text) : null)); V.hush(); V.ready(clips);
    g.startScene(); let L = null;
    try {
      for (let i = 0; i < shots.length; i++) {
        const s = shots[i], c = clips[i]; s.act?.(); L?.stop(); const sp = this.voice(s.text ? s : null), T = Math.max(s.time || 0, s.text ? (c ? c.d + 0.32 : lineTime(s.text)) : 1.9); if (s.from) g.shot = { ...s, t: 0, time: T + 0.6 }; g.hud.sub(s.text && s.who, s.text); L = s.text ? V.play(c, { person: sp?.person, pos: sp && sp !== g.player ? sp.pos : null, how: s.phone && s.who !== 'Cal' ? 'phone' : null, flat: true }) : null; g.sceneSkip = false; await this.until((t) => (t > T && (!c || L.over || t > T + 1)) || (g.sceneSkip && t > 0.25));
      }
    } finally { L?.stop(0.12); this.voice(null); g.phone = false; for (const a of [g.player, ...g.npcs, ...this.foes]) if (a.person) a.person.mood = {}; g.endScene(); }
  }
  /** Whoever has the line uses their hands; the other one listens and watches. Returns the speaker. */
  voice(s) { const g = this.g, P = g.player; g.talking = false; for (const n of [...g.npcs, ...this.foes]) if (n.move === 'talk' || n.idle === 'talk') { n.move = 'idle'; if (n.idle) n.idle = 'idle'; } if (!s) return null; g.phone = !!s.phone; const sp = s.sp || (s.who === 'Cal' ? (s.off ? null : P) : null); if (!sp?.person) return null; if (sp === P) g.talking = !s.phone; else if ('move' in sp) sp.move = 'talk'; else sp.idle = 'talk'; return sp; }
  /** Over-the-shoulder framing for a speaker, with a slow push in. */
  ots(sp, li, side = 1) { const a = () => sp.pos, b = () => li.pos, mk = (back, off, h) => () => { const p = a(), q = b(), dx = p.x - q.x, dz = p.z - q.z, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l; return { x: q.x - ux * back + uz * off * side, y: q.y + h, z: q.z - uz * back - ux * off * side }; }; return { from: mk(0.62, 0.52, 1.64), to: mk(0.34, 0.47, 1.62), look: () => ({ x: a().x, y: a().y + sp.person.eye - 0.1, z: a().z }), fov: 27, sp }; }
  stand(x, z, a) { const p = this.g.player; if (p.vehicle) p.leave(true); p.rag = null; p.place(x, z, a); p.speed = 0; }
}
export const lineTime = (t) => Math.max(1.9, t.split(/\s+/).length * 0.335 + 0.95);
export { THREE };

// The people indoors: shopkeepers, receptionists, customers, barbers at work, and whoever answers the door at home.
import { Vector3 } from 'three';
import { Actor, Civilian, attend } from './actor.js';
import { LOOKS, randomLook } from './person.js';
import { clamp, pick, rand, wrapAngle, damp } from '../core/util.js';

const eyeA = new Vector3(), eyeB = new Vector3();
const SMART = new Set(['office', 'hotel', 'agent', 'infirmary']);
export function lookFor(trade, role) { if (role === 'officer' || (trade === 'police' && role === 'keeper')) return { ...pick(LOOKS.police) }; if (role === 'worker') return { ...pick(LOOKS.worker), quick: 1 }; for (let k = 0; k < 8; k++) { const l = randomLook(SMART.has(trade) && role === 'keeper' ? 'The Exchange' : ''); if (role === 'keeper' && /run|hood/.test(l.model)) continue; if (role === 'resident' && /coat/.test(l.model)) continue; return l; } return randomLook(''); }

export class Local extends Actor {
  constructor(g, site, look, x, z, a, o = {}) {
    super(g, look, x, z, a, { hp: 55 }); this.site = site; this.indoor = true; this.role = o.role || 'guest'; this.home = { x, z, a }; this.brave = Math.random(); this.pace = Math.min(1.35, this.person.pace); this.next = rand(4, 16); this.seat = o.seat || null; this.state = this.seat ? 'sit' : this.role === 'keeper' || this.role === 'cutter' ? 'post' : 'stand'; this.pose = o.pose || pick(['idle', 'idle', 'text', 'phone']); this.lift = this.seat ? this.seat.y - 0.47 : 0; this.cash = Math.random() < 0.5 ? Math.round(rand(5, 60)) : 0; if (this.seat) { this.pos.x = this.seat.x; this.pos.z = this.seat.z; }
  }
  say(k, o = {}) { const V = this.g.audio?.talk; if (!V) return null; return V.bark(this, k, { gap: 1.2, far: 15, ...o }); }
  collide() { if (this.state !== 'lower' && (!this.seat || this.state !== 'sit')) super.collide(); }
  /** Walk along a planned way; true once there. */
  follow(dt, pace = this.pace) { const w = this.way2; if (!w || !w.length) return true; const last = w.length === 1, d = this.go(w[0].x, w[0].z, last ? Math.min(pace, 0.35 + Math.hypot(w[0].x - this.pos.x, w[0].z - this.pos.z) * 2.4) : pace, dt, false); this.collide(); this.wayT = (this.wayT || 0) + dt; if (d < (last ? 0.14 : 0.35) || this.wayT > 6) { w.shift(); this.wayT = 0; } return !w.length; }
  walkTo(x, z, then = 'stand', y = null) { this.way2 = this.g.rooms.path(this.site, this.pos.x, this.pos.z, x, z, this.pos.y, y) || [{ x, z }]; this.then = then; this.state = 'go'; this.wayT = 0; }
  /** Go and sit down. q: a seat in the world, with up for how far off the ground floor it is. */
  settle(q) { const y = this.site.f.y + (q.up || 0); this.chair = q; this.lowT = 0; this.walkTo(q.x + Math.sin(q.a) * 0.52, q.z + Math.cos(q.a) * 0.52, 'lower', y); }
  /** Keep after somebody who will not leave, at arm's length, telling him what you think of it. */
  shadow(dt, p, pd) {
    const st = this.st, high = p.pos.y - this.pos.y; if ((this.losT = (this.losT || 0) - dt) <= 0) { this.losT = 0.5; eyeA.copy(this.pos).y += 1.5; eyeB.copy(p.pos).y += 1.4; this.sees = this.g.city.clearLine(eyeA, eyeB); } const far = pd > 2.3 || Math.abs(high) > 0.4 || !this.sees; st.move = 'walk'; this.busyT = Math.max(0, (this.busyT || 0) - dt);
    if (this.g.rooms.here !== this.site || p.dead) { this.state = 'door'; return; } if (far) { this.folT = (this.folT || 0) - dt; if (this.folT <= 0 || !this.way2?.length) { this.folT = 0.7; this.wayT = 0; this.way2 = this.g.rooms.path(this.site, this.pos.x, this.pos.z, p.pos.x, p.pos.z, this.pos.y, p.pos.y); } this.follow(dt, 2.1); } else { st.move = this.busyT > 0 ? 'talk' : 'idle'; this.way2 = null; this.halt(9, dt); this.face(p.pos.x, p.pos.z, dt, 7); }
    if ((this.yellT = (this.yellT ?? 5) - dt) < 0) { this.yellT = rand(6, 10); this.busyT = 1.6; this.say(p.pos.y - this.site.f.y > 1 ? 'notup' : 'intrude', { gap: 0 }); }
  }
  think(dt) {
    const g = this.g, st = this.st, p = g.player, dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z, pd = Math.hypot(dx, dz); st.look = null; st.guard = false; this.next -= dt; const seen = pd < 5.5 && Math.abs(p.pos.y - this.pos.y) < 1.5; if (seen && this.state !== 'flee') st.look = clamp(wrapAngle(Math.atan2(dx, dz) - this.heading), -1.1, 1.1);
    st.dir = 0; st.calm = false; g.buying?.habits(this, dt); if (this.state === 'serve' || this.state === 'mark') { const q = this.state === 'serve' ? this.spot : this.markT; if (!q) { this.state = this.state === 'serve' ? 'post' : 'stand'; return; } attend(this, q, dt); return; }
    if (this.state === 'sit') { st.move = 'sit'; this.speed = 0; this.heading = this.seat.a; if (this.site.r === null) this.gone = true; }
    else if (this.state === 'post') { st.move = this.busyT > 0 ? 'talk' : this.role === 'cutter' ? 'text' : 'idle'; this.busyT = Math.max(0, (this.busyT || 0) - dt); this.halt(8, dt); const off = Math.hypot(this.home.x - this.pos.x, this.home.z - this.pos.z); if (off > 0.45) this.walkTo(this.home.x, this.home.z, 'post'); const a = seen && pd < 3.2 && this.role === 'keeper' ? this.home.a + clamp(wrapAngle(Math.atan2(dx, dz) - this.home.a), -0.7, 0.7) : this.home.a; this.heading += clamp(wrapAngle(a - this.heading), -3 * dt, 3 * dt); }
    else if (this.state === 'stand') { st.move = this.pose; this.halt(8, dt); if (this.faceA != null) this.heading += clamp(wrapAngle(this.faceA - this.heading), -3 * dt, 3 * dt); if (this.next <= 0 && this.role === 'guest') { this.next = rand(9, 24); const s = this.site.r?.spots.filter((q) => q.kind === 'browse' || q.kind === 'stand'); if (s?.length && Math.random() < 0.75) { const q = pick(s), w = g.rooms.world(this.site, q.x, q.z); this.faceA = this.site.f.a + q.a; this.walkTo(w.x + rand(-0.25, 0.25), w.z + rand(-0.25, 0.25)); } this.pose = pick(['idle', 'idle', 'text', 'phone']); } }
    else if (this.state === 'go') { st.move = 'walk'; if (this.follow(dt)) { this.state = this.then; this.onThere?.(); this.onThere = null; } }
    else if (this.state === 'lower') { const q = this.chair, k0 = this.lowT; this.lowT += dt; this.halt(10, dt); this.heading += clamp(wrapAngle(q.a - this.heading), -6 * dt, 6 * dt); const u = clamp((this.lowT - 0.45) / 0.85, 0, 1), k = u * u * (3 - 2 * u); if (k0 < 0.45) { this.from0 = { x: this.pos.x, z: this.pos.z }; st.move = 'idle'; } else { st.move = 'sit'; st.sit = Math.min(1, k); this.pos.x = this.from0.x + (q.x - this.from0.x) * k; this.pos.z = this.from0.z + (q.z - this.from0.z) * k; } this.lift = (q.y - 0.47) * k; if (u >= 1) { st.sit = undefined; this.seat = q; this.state = 'sit'; } }
    else if (this.state === 'shadow') this.shadow(dt, p, pd);
    else if (this.state === 'door') { st.move = this.busyT > 0 ? 'talk' : 'idle'; this.busyT = Math.max(0, (this.busyT || 0) - dt); this.halt(10, dt); this.face(p.pos.x, p.pos.z, dt, 7); }
    else if (this.state === 'hands') { st.move = 'hands'; this.speed = 0; this.face(p.pos.x, p.pos.z, dt, 9); }
    else if (this.state === 'cower') { st.move = 'cower'; this.speed = 0; this.fear -= dt; if (this.fear <= 0) this.state = this.role === 'keeper' || this.role === 'cutter' ? 'post' : 'stand'; }
    else if (this.state === 'flee') { st.move = 'walk'; const s = this.site; if (s && g.rooms.inside(this.pos.x, this.pos.z) === s) { if (this.follow(dt, 4.4 + this.brave)) { this.way2 = g.rooms.path(s, this.pos.x, this.pos.z, s.out.x, s.out.z, this.pos.y) || [{ x: s.out.x, z: s.out.z }]; } } else { this.jx ??= rand(-4, 4); this.from = Math.hypot(dx, dz) < 9 ? p.pos : s ? { x: s.f.x, z: s.f.z } : p.pos; this.fear = 9; this.lookBack = 0; this.flee(dt); if (this.camD > 42) this.gone = true; } }
    else if (this.state === 'leave') { st.move = 'walk'; if (this.follow(dt) && this.camD > 14) this.gone = true; }
  }
  update(dt) { this.sy = (this.state === 'sit' || this.state === 'lower') && !this.rag ? this.lift : 0; if (this.state !== 'lower') this.st.sit = undefined; super.update(dt); }
  scare(from, amount = 8) {
    if (this.state === 'lower') { this.seat = this.chair; this.state = 'sit'; } if (this.dead || this.rag || this.state === 'flee' || (this.state === 'hands' && amount < 20)) return; if (this.state === 'sit') this.stand(); if (this.person.hold?.on) this.g.buying?.spill(this); this.st.screen = false; this.markT = this.markS = null; if (Math.random() < 0.5) this.say('scared', { far: 30 }); if (this.role === 'keeper' || this.role === 'cutter' || this.role === 'resident') { this.state = 'cower'; this.fear = amount * rand(0.9, 1.6); if (this.role !== 'resident') this.g.indoors?.panic(this.site); return; } this.state = Math.random() < 0.25 ? 'cower' : 'flee'; this.fear = amount * rand(0.8, 1.4); this.way2 = null; this.wayT = 0;
  }
  stand() { const s = this.seat; if (!s) return; this.seat = null; this.lift = 0; this.state = 'stand'; this.pos.x += Math.sin(s.a) * 0.45; this.pos.z += Math.cos(s.a) * 0.45; super.collide(); }
  shove(x, z, sp) { if (this.state !== 'sit') super.shove(x, z, sp); }
  onHurt(by) { if (this.state === 'sit') this.stand(); if (this.role === 'officer' || this.site?.trade === 'police') { this.g.police.crime('cophit', this.pos, true); } this.scare(by?.pos || this.pos, 14); if (this.role === 'keeper') this.g.indoors?.panic(this.site); }
  onUp() { this.state = 'stand'; this.scare(this.lastBy?.pos || this.g.player.pos, 10); }
}
/** Once out in the street they run like anybody else, and are not seen again. */
for (const k of ['flee', 'escape']) Local.prototype[k] = Civilian.prototype[k];
Local.prototype.reattach = function () { if (this.camD > 24) this.gone = true; };

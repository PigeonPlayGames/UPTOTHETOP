// What goes on in people's heads: noticing things, deciding what to do about them, and standing up for themselves.
import * as THREE from 'three';
import { Civilian, nearestRing } from './actor.js';
import { Driver } from './traffic.js';
import { Haul, door, doorOpen, getIn, getOut, hasDoors, stand } from './doors.js';
import { edgePoint, nearestRoad } from '../world/layout.js';
import { clamp, damp, pick, rand } from '../core/util.js';

const v = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
/** How far off each kind of thing gets noticed, and how close anyone cares to stand. */
const NOTICE = { crash: [26, 6.5], fire: [44, 15], ill: [18, 3.4], fight: [17, 6.5], theft: [18, 6] };

export class Minds {
  constructor(g) { this.g = g; this.events = []; this.t = 0; this.lifeT = 5; }
  reset() { this.events = []; }

  // ---- noticing -------------------------------------------------------------------------------------------
  /** Something has happened that people nearby would notice. The same thing twice is one event. */
  note(kind, pos, o = {}) { const old = this.events.find((e) => e.kind === kind && flat(e, pos) < 9); if (old) { old.x = pos.x; old.z = pos.z; old.till = Math.max(old.till, this.g.time + (o.life ?? 9)); return Object.assign(old, o); } const e = { kind, x: pos.x, y: pos.y ?? 0, z: pos.z, till: this.g.time + (o.life ?? 9), seen: new WeakSet(), n: 0, ...o }; this.events.push(e); return e; }
  update(dt) {
    const g = this.g; this.t -= dt; this.lifeT -= dt; if (this.lifeT <= 0) { this.lifeT = rand(7, 14); if (!g.cutscene && g.state === 'play') this.everyday(); } this.aimedAt(dt); if (this.t > 0) return; this.t = 0.25;
    this.events = this.events.filter((e) => e.till > g.time && !e.over); if (!this.events.length || g.cutscene) return;
    for (const c of g.crowd.list) { if (c.dead || c.rag || c.act || c.indoor || c.vis || c.camD > 95 || (c.state !== 'walk' && c.state !== 'stand') || c.markS) continue; for (const e of this.events) { const d = flat(c.pos, e), [far] = NOTICE[e.kind] || [20]; if (d > far || e.seen.has(c) || e.who === c) continue; e.seen.add(c); if (e.n >= 7 && Math.random() < 0.75) continue; if (this.react(c, e, d)) { e.n++; break; } } }
  }
  /** One person, one event: walk on, stop and look, film it, ring somebody, go and help, or keep well away. */
  react(c, e, d) {
    const r = Math.random(), g = this.g; if (e.kind === 'fire') { if (d < 10) { c.scare(e, 3); c.after = () => this.watch(c, e); return true; } if (!e.called && r < 0.5) { e.called = true; return this.ring(c, e, 'fire'); } if (r < 0.85) return this.watch(c, e, r < 0.25); return false; }
    if (e.kind === 'ill') { if (!e.helper && c.brave > 0.35 && !g.quality.low) { e.helper = c; return this.help(c, e); } if (!e.called && r < 0.7) { e.called = true; return this.ring(c, e, 'help'); } return r < 0.7 && this.watch(c, e); }
    if (e.kind === 'crash') { if (!e.called && e.hurt && r < 0.6) { e.called = true; return this.ring(c, e, 'help'); } return r < 0.62 && this.watch(c, e, r < 0.17); }
    if (e.kind === 'fight') { if (c.brave < 0.35) { c.dir *= -1; c.pace = Math.max(c.pace, 1.55); return true; } return r < 0.6 && this.watch(c, e, r < 0.2); }
    return r < 0.45 && this.watch(c, e);
  }
  /** Do something out of the ordinary. The plan runs every frame until it returns false. */
  plan(c, fn) { c.vis = null; c.markS = null; c.mate = null; c.mind = fn; c.state = 'mind'; c.st.dir = 0; return true; }
  /** Stop and look from a sensible distance, sometimes through a phone. */
  watch(c, e, film = false) {
    const keep = (NOTICE[e.kind]?.[1] || 6) * rand(0.9, 1.4), g = this.g; let t = rand(6, 15), to = null; const d = flat(c.pos, e); if (d < keep) { const k = (keep - d) / Math.max(0.5, d); to = { x: c.pos.x + (c.pos.x - e.x) * k, z: c.pos.z + (c.pos.z - e.z) * k }; if (!g.city.clearLine(v.copy(c.pos).setY(c.pos.y + 1), v2.set(to.x, g.city.ground(to.x, to.z) + 1, to.z))) to = null; }
    const pose = film ? 'text' : Math.random() < 0.25 ? 'talk' : 'idle'; if (film && !g.quality.low) c.st.screen = true; const spoke = Math.random() < 0.5 ? rand(0.6, 3) : 99; let s = 0; return this.plan(c, (dt) => { s += dt; t -= dt; const st = c.st; if (to && c.go(to.x, to.z, 1.7, dt) > 0.6 && s < 5) { st.move = 'walk'; } else { to = null; st.move = pose; c.halt(8, dt); c.face(e.x, e.z, dt, 5); } if (s > spoke && s - dt <= spoke) c.say(e.kind === 'fire' ? pick(['fire', 'gawk']) : 'gawk'); if (t > 0 && (e.till > g.time || t > 3)) return true; if (film) st.screen = false; return false; });
  }
  /** Phone for help. */
  ring(c, e, kind) { let t = 0; c.say(kind); return this.plan(c, (dt) => { t += dt; c.st.move = 'phone'; c.halt(8, dt); c.face(e.x, e.z, dt, 4); if (t > 2.4 && !e.reported) { e.reported = true; this.g.rescue?.reported(e); } return t < 7.5; }); }
  /** Kneel down beside somebody who is hurt and stay until the professionals take over. */
  help(c, e) { let t = 0, said = false; const a = rand(0, 6.28); return this.plan(c, (dt) => { t += dt; const q = e.who?.pos || e, x = q.x + Math.sin(a) * 0.72, z = q.z + Math.cos(a) * 0.72, st = c.st; if (e.taken || t > 60 || e.over || (e.who && !e.who.rag && !e.who.dead && !e.who.lying)) { if (e.taken && t > 2) return this.watch(c, e), true; return false; } const d = Math.hypot(x - c.pos.x, z - c.pos.z); if (d > 0.35 && t < 14) { c.go(x, z, d > 3 ? 4.2 : 1.8, dt); st.move = 'walk'; } else { c.halt(12, dt); c.face(q.x, q.z, dt, 8); st.move = 'kneel'; if (!said && t > 1) { said = true; c.say('help'); } } return true; }); }

  /** Anyone Cal points a gun at puts their hands up, and runs as soon as it looks elsewhere. */
  aimedAt(dt) {
    const g = this.g, p = g.player; this.aimT = (this.aimT || 0) - dt; if (this.aimT > 0) return; this.aimT = 0.12; if (!p.aimPose || p.dead || g.cutscene || p.vehicle) return; const d3 = g.camera.getWorldDirection(v3); for (const c of g.crowd.list) { if (c.dead || c.rag || c.act || c.indoor || c.camD > 20 || c.state === 'flee' || c.state === 'fight') continue; v.copy(c.pos).setY(c.pos.y + 1.2).sub(g.camera.position); const l = v.length(); if (v.dot(d3) / l < 0.985 || !g.city.clearLine(v2.copy(p.pos).setY(p.pos.y + 1.5), v.copy(c.pos).setY(c.pos.y + 1.3))) continue; c.heldT = g.time; if (c.mindK === 'hands') continue; this.stickUp(c); }
  }
  stickUp(c) { const g = this.g; if (c.person.hold?.on) g.buying?.spill(c); c.st.screen = false; c.say('plead'); c.mindK = 'hands'; this.plan(c, (dt) => { const p = g.player.pos, d = flat(c.pos, p); c.st.move = 'hands'; c.face(p.x, p.z, dt, 9); if (d < 5) { const s = Math.min(1.1, (5 - d) * 0.6); c.speed = damp(c.speed, s, 6, dt); c.pos.x += ((c.pos.x - p.x) / d) * c.speed * dt; c.pos.z += ((c.pos.z - p.z) / d) * c.speed * dt; c.st.dir = Math.PI; c.collide(); } else c.speed = damp(c.speed, 0, 8, dt); if (g.time - c.heldT < 1.3 && !g.player.dead) return true; c.mindK = null; c.st.dir = 0; c.scare(p, 11); return true; }); }

  // ---- cars and their owners --------------------------------------------------------------------------------
  /** Pulled out of their own car. What they do about it depends on their nerve, and on what is being pointed at them. */
  robbed(q, c, by, gun = false) {
    if (q.dead || q.rag) return; const g = this.g, old = /old/.test(q.person.look.model || ''); q.lastBy = by; c.owner = q; q.car = c; this.note('theft', c.pos, { life: 6, who: q }); if (q.tag === 'story') return; const nerve = q.brave - (gun || by.armed ? 0.55 : 0) - (old ? 0.2 : 0) - (g.police.stars > 2 ? 0.15 : 0);
    if (nerve > 0.5) this.claim(q, c, by); else if (nerve > 0.24) this.protest(q, c, by); else { setTimeout(() => !q.dead && q.say(gun ? 'plead' : 'scared'), 300); q.scare(by.pos, 9); q.after = () => this.report(q); }
  }
  /** Fight for it: go for him on foot, haul him back out if the car is still there, run after it if it is not, and drive off if he lets it go. */
  claim(q, c, by) {
    const g = this.g, daze = rand(0.9, 1.7); let t = 0, chase = 0, knock = 0, sour = 0, haul = null, shout = 1.2; q.claiming = c; const say = (k) => { if ((shout -= 0) <= 0) { shout = rand(2.6, 4.5); q.say(k); } };
    const go = (dt) => {
      t += dt; shout -= dt; if (t < daze) { q.halt(7, dt); q.st.move = 'idle'; q.st.guard = false; q.face(by.pos.x, by.pos.z, dt, 5); return true; } /* it takes a moment to sink in */ const st = q.st, inside = by.vehicle === c, near = flat(q.pos, c.pos); if (c.gone || c.dead || q.hp < 14 || t > 90) { q.claiming = null; return this.report(q); }
      if (by.dead || (!inside && by.entering?.c !== c && (flat(by.pos, q.pos) > 9 || by.vehicle || sour > 15))) return near < 70 && !(c.driver && !c.driver.isPlayer) ? this.fetchBack(q, c) : this.report(q);
      if (inside) {
        if (c.speed > 2.6 || near > 7) { chase += dt; say('chase'); st.move = 'walk'; st.guard = false; q.go(c.pos.x, c.pos.z, 5.7, dt); if (chase > 11 || near > 42) { q.claiming = null; return this.giveUp(q); } return true; }
        // still here: round to the driver's door, bang on the glass, then open it
        const l = c.contains(q.pos.x, q.pos.z, 30) || { lx: -9, lz: 0 }, W = c.spec.W / 2 + 0.6, z = (l.lz > 0 ? 1 : -1) * (c.spec.L / 2 + 0.6); if (l.lx > -c.spec.W / 2 + 0.1 && Math.abs(l.lz) < Math.abs(z) - 0.15) c.world(W + 0.1, 0, z, v); else if (l.lx > -c.spec.W / 2) c.world(-W, 0, z, v); else stand(c, -1, v); const d = Math.hypot(v.x - q.pos.x, v.z - q.pos.z), last = l.lx <= -c.spec.W / 2; st.guard = false; if (!(last && d < 0.4)) { st.move = 'walk'; knock = 0; q.go(v.x, v.z, last && d < 1.5 ? 2.2 : 4.4, dt, false); say('mycar'); return true; }
        q.halt(12, dt); q.face(c.pos.x, c.pos.z, dt, 10); st.move = 'idle'; if (c.doors?.[-1]?.k > 0.25) knock = Math.max(knock, 0.9); /* not shut yet */ knock += dt; if (knock < 0.9) { if (!q.person.reach) { q.person.reach = { k: 'knock', t: 0 }; g.audio?.hit(g.audio.ready && g.audio.out(q.pos, 0.5, 0.1), 'shard', 0.2, 0.7); } say('mycar'); return true; }
        if (!hasDoors(c) || c.mission || by.god || g.cutscene) return this.giveUp(q); door(c, -1, true); if (doorOpen(c, -1) < 0.7) return true; knock = -2.5; by.leave(true); by.free(); by.held = q; haul = new Haul(g, c, q, by, { side: -1 }); haul.step(1e-3); g.audio?.talk.cal('pulled', { gap: 0 }); q.act = (d2) => { if (!haul.step(d2)) return true; by.held = null; by.root.rotation.set(0, by.heading, 0); g.cam.kick(0.4); by.busy = 0.25; sour += 4; q.cool = 0.5; return false; }; return true;
      }
      // on foot: fists up, and at him
      const d = flat(by.pos, q.pos); if (d < 5) sour += dt; if (by.armed && by.aimPose && d < 14) { q.claiming = null; q.scare(by.pos, 10); q.after = () => this.report(q); return true; } say('mycar'); this.note('fight', q.pos, { life: 4, who: q }); q.brawl(by, dt); return true;
    };
    q.say('mycar'); q.resume = () => this.plan(q, go); this.plan(q, go);
  }
  /** The car is there for the taking: get in and drive away. */
  fetchBack(q, c) {
    q.claiming = null; let t = 0; if (c.driver) return this.report(q); return this.plan(q, (dt) => {
      t += dt; if (c.gone || c.dead || c.driver || t > 25) return this.report(q); const l = c.contains(q.pos.x, q.pos.z, 60) || { lx: -9, lz: 0 }, W = c.spec.W / 2 + 0.6, z = (l.lz > 0 ? 1 : -1) * (c.spec.L / 2 + 0.6); if (l.lx > c.spec.W / 2 - 0.1 && Math.abs(l.lz) < Math.abs(z) - 0.15) c.world(W + 0.1, 0, z, v); else if (l.lx > -c.spec.W / 2) c.world(-W, 0, z, v); else stand(c, -1, v); q.st.guard = false; q.st.move = 'walk'; const d = q.go(v.x, v.z, flat(q.pos, c.pos) > 6 ? 4.6 : 2.2, dt, false); if (d > 0.45 || l.lx > -c.spec.W / 2) return true; if (Math.random() < 0.6) q.say('gotback'); this.driveOff(q, c); return true;
    });
  }
  /** Get in and join the traffic. */
  driveOff(q, c, then) { const look = q.person.look; getIn(q, c, -1, () => { q.gone = true; this.join(c, look); then?.(); }); }
  join(c, look) { const g = this.g, n = nearestRoad(c.pos.x, c.pos.z), a = edgePoint(n.e, clamp(n.t - 0.02, 0, 1), 0), b = edgePoint(n.e, clamp(n.t + 0.02, 0, 1), 0), dir = (b[0] - a[0]) * c.fwd.x + (b[1] - a[1]) * c.fwd.z >= 0 ? 1 : -1, d = new Driver(g, c, n.e, dir, clamp(dir > 0 ? n.t : 1 - n.t, 0, 0.96)); if (look) d.look = look; if (!g.city.clearLine(v.copy(c.pos).setY(c.pos.y + 0.8), v2.copy(c.pos).addScaledVector(c.fwd, c.spec.L / 2 + 2).setY(c.pos.y + 0.8))) d.back = 2.2; /* nose against a wall: out backwards first */ c.owned = c.isMine = c.keep = false; c.owner = null; c.holdBrake = false; c.lights.haz = 0; c.handOn = false; g.traffic.parked = g.traffic.parked.filter((o) => o !== c); if (!g.traffic.cars.includes(c)) g.traffic.cars.push(c); return d; }
  /** Out of breath, hands on hips, and then on to the police. */
  giveUp(q) { let t = 0; q.claiming = null; q.say('lostit'); return this.plan(q, (dt) => { t += dt; q.halt(5, dt); q.st.guard = false; q.st.move = t > 1.6 ? 'talk' : 'idle'; return t < 4 ? true : this.report(q); }); }
  report(q) { let t = 0; q.st.guard = false; q.resume = null; if (q.dead) return false; return this.plan(q, (dt) => { t += dt; q.halt(6, dt); q.st.move = 'phone'; if (t > 0.5 && t - dt <= 0.5) q.say('report'); return t < rand(8, 9); }); }
  /** Keep back, shout about it, and ring the police. */
  protest(q, c, by) { let t = 0; q.say('mycar'); return this.plan(q, (dt) => { t += dt; const p = by.pos, d = flat(q.pos, p) || 1, st = q.st; q.face(p.x, p.z, dt, 7); if (d < 3.2 && t > 0.8 && by.speed > 0.6 && !by.vehicle) { q.scare(p, 7); q.after = () => this.report(q); return true; } if (d < 5) { q.speed = damp(q.speed, 1.5, 6, dt); q.pos.x += ((q.pos.x - p.x) / d) * q.speed * dt; q.pos.z += ((q.pos.z - p.z) / d) * q.speed * dt; st.dir = Math.PI; st.move = 'walk'; q.collide(); } else { q.speed = damp(q.speed, 0, 8, dt); st.dir = 0; st.move = 'talk'; if (t > 3.4 && t - dt <= 3.4) q.say(pick(['mycar', 'lostit'])); } if (t < 6.5) return true; st.dir = 0; return this.report(q); }); }
  /** Cal has taken an empty car. If its owner is standing there, or somebody nearby is, they have something to say. */
  taken(c, by) { const g = this.g, o = c.owner; if (o && !o.dead && !o.gone && !o.rag) return this.robbed(o, c, by, by.armed); if (g.missions.active || c.mission || c.owned) return; for (const q of g.crowd.list) if (!q.dead && !q.rag && !q.act && !q.indoor && q.state === 'walk' && flat(q.pos, c.pos) < 13 && Math.random() < 0.22) { q.brave = Math.max(q.brave, 0.4 + Math.random() * 0.5); return this.robbed(q, c, by, by.armed); } }

  // ---- after a bump -------------------------------------------------------------------------------------------
  /** Two cars have touched. Once they have stopped, whoever was hit may get out to look at the damage and say something about it. */
  bumped(c, other, dv, at) {
    const g = this.g, D = c.driver; if (!(D instanceof Driver) || c.cop || dv < 3.4 || c.spec.bike || !hasDoors(c) || c.dead || D.leaving || c.health < 150 || g.cutscene || c.mission || c.crew || c.people || g.camera.position.distanceTo(c.pos) > 90 || Math.random() > (dv > 6 ? 0.85 : 0.55)) return false; D.leaving = true; D.shock = Math.max(D.shock, 3.2); const spot = c.local(at, new THREE.Vector3()); setTimeout(() => this.getOutToLook(c, D, other, spot), 1300 + Math.random() * 900); return true;
  }
  getOutToLook(c, D, other, spot, done) {
    const g = this.g; if (c.gone || c.dead || c.driver !== D || c.speed > 1.2 || g.state === 'menu') { if (D) D.leaving = false; return null; } const q = this.stepOut(c, D.look); if (!q) { D.leaving = false; return null; } c.lights.haz = 1; const p = g.player, mine = other?.isMine || other === p.vehicle; q.out = true; let t = 0, stage = 0; const front = spot.z > 0 ? 1 : -1, W = c.spec.W / 2 + 0.7;
    const look = (dt) => {
      const st = q.st; t += dt; if (c.gone || c.dead) return this.report(q); if (c.driver) return this.robbed(q, c, p), true; if (stage === 0) { c.world(-W, 0, front * (c.spec.L / 2 - 0.4), v); st.move = 'walk'; if (q.go(v.x, v.z, 1.5, dt, false) < 0.5 || t > 6) { stage = 1; t = 0; } return true; }
      if (stage === 1) { c.world(clamp(spot.x, -W, W), 0, front * c.spec.L / 2, v); q.halt(9, dt); q.face(v.x, v.z, dt, 7); st.move = 'idle'; st.crouch = t > 0.7 && t < 2.6; if (t > 3) { st.crouch = false; stage = 2; t = 0; } return true; }
      if (stage === 2) { const him = mine ? p : other?.owner && !other.owner.dead ? other.owner : null, d = him ? flat(him.pos, q.pos) : 99; if (!him || d > 24) { stage = 3; t = 0; return true; } q.face(him.pos.x, him.pos.z, dt, 7); if (d > 4 && !(mine && p.vehicle && p.vehicle.speed > 2)) { st.move = 'walk'; q.go(him.pos.x, him.pos.z, 1.7, dt); } else { q.halt(9, dt); st.move = 'talk'; } if (t > 0.6 && t - dt <= 0.6) q.say(q.fault ? 'sorry' : 'bumped'); if (mine && t > 4 && d < 5 && !p.vehicle && !p.armed && q.brave > 0.8 && !q.fault) { q.state = 'fight'; q.fear = 12; q.after = () => this.plan(q, look); stage = 3; t = 0; return true; } if (t > 5 && t - dt <= 5) q.say(q.fault ? 'sorry' : 'bumped'); if (t > 9.5) { stage = 3; t = 0; } return true; }
      if (done) return done(q); if (c.health < 260 || c.wheels.some((w) => w.burst)) return this.report(q); return this.fetchBack(q, c);
    }; q.plan0 = look; return q;
  }
  /** Somebody has taken the driver out: whoever else was in there leaves by the other doors. */
  bail(c, from) { const g = this.g, n = nearestRing(c.pos.x, c.pos.z, -1, 200), L = (c.people || []).slice(1); c.people = null; if (!n || !hasDoors(c)) return; L.forEach((look, i) => { const q = new Civilian(g, n.r, n.s, 1, look); q.brave = 0.3; g.crowd.list.push(q); getOut(q, c, 1, () => { q.say('scared'); q.scare(from, 9); }, { wait: 0.35 + i * 0.9, leave: true }); }); }
  /** A driver becomes somebody standing in the road beside the car, by way of the door. */
  stepOut(c, look, then) { const g = this.g, n = nearestRing(c.pos.x, c.pos.z, -1, 200); if (!n) return null; const q = new Civilian(g, n.r, n.s, 1, look); c.driver = null; c.ctl.brake = 1; c.ctl.throttle = 0; c.owner = q; q.car = c; g.traffic.vacate(c); g.crowd.list.push(q); getOut(q, c, -1, () => { if (q.plan0) this.plan(q, q.plan0); then?.(q); }); return q; }

  // ---- ordinary life --------------------------------------------------------------------------------------------
  /** Now and then somebody walks to their car and drives off, or gets out of one and goes about their day. */
  everyday() {
    const g = this.g, near = g.traffic.parked.filter((c) => !c.gone && !c.dead && !c.driver && !c.keep && !c.cop && !c.crew && !c.owned && !c.spec.bike && !c.owner && hasDoors(c) && c.asleep && g.camera.position.distanceTo(c.pos) < 70); if (!near.length || g.police.stars > 1) return; const c = pick(near); stand(c, -1, v); v2.copy(v); g.city.resolveCircle(v2, 0.3, c.pos.y); if (v2.distanceTo(v) > 0.3) return;
    if (Math.random() < 0.45 && !g.inView(c.pos)) { const q = this.stepOut(c, undefined); if (q) { q.act = ((act) => { let t = rand(1, 5); return (dt) => ((t -= dt) > 0 ? true : act(dt)); })(q.act); q.after = null; setTimeout(() => { if (c.owner === q) c.owner = null; }, 15000); } return; }
    let best = null, bd = 26; for (const q of g.crowd.list) { if (q.dead || q.rag || q.act || q.indoor || q.vis || q.mate || q.state !== 'walk' || q.markS) continue; const d = flat(q.pos, c.pos); if (d < bd && d > 5 && g.city.clearLine(v.copy(q.pos).setY(q.pos.y + 1), v2.copy(c.pos).setY(c.pos.y + 1.9))) { bd = d; best = q; } } if (!best) return; const q = best; c.owner = q; let t = 0;
    this.plan(q, (dt) => { t += dt; if (c.gone || c.dead || c.driver || t > 30) { if (c.owner === q) c.owner = null; if (c.driver?.isPlayer && t < 30) { this.robbed(q, c, g.player); return true; } return false; } const l = c.contains(q.pos.x, q.pos.z, 60) || { lx: -9, lz: 0 }, W = c.spec.W / 2 + 0.6, z = (l.lz > 0 ? 1 : -1) * (c.spec.L / 2 + 0.7); if (l.lx > c.spec.W / 2 - 0.1 && Math.abs(l.lz) < Math.abs(z) - 0.15) c.world(W + 0.1, 0, z, v); else if (l.lx > -c.spec.W / 2) c.world(-W, 0, z, v); else stand(c, -1, v); if (l.lx > -c.spec.W / 2 && !g.traffic.roadClear(c.pos, c.pos)) { q.halt(8, dt); q.st.move = 'idle'; return true; } q.st.move = 'walk'; const d = q.go(v.x, v.z, q.pace, dt, false); if (d > 0.4 || l.lx > -c.spec.W / 2) return true; const look = q.person.look; getIn(q, c, -1, () => { q.gone = true; c.driver = { look, update() {}, guest: true }; let n = 0; const wait = () => { if (c.gone || c.driver?.look !== look) return; if (n++ < 14 && !g.traffic.roadClear(c.pos, c.pos)) return void setTimeout(wait, 500); this.join(c, look); }; setTimeout(wait, 1600); }); return true; });
  }
}

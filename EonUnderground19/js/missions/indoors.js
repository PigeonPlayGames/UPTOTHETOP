// Life behind the doors: staffing the shops, serving at the counter, hold-ups, and calling at people's houses.
import { nearestRoad } from '../world/layout.js';
import * as THREE from 'three';
import { Local, lookFor } from '../entities/locals.js';
import { Civilian } from '../entities/actor.js';
import { TRADE, WARDROBE, BAGGED } from './trades.js';
import { USUAL } from './buying.js';
import { Item } from '../entities/items.js';
import { Vehicle } from '../entities/vehicle.js';
import { pick, rand, rng, wrapAngle } from '../core/util.js';

const WIDE = 1.68; // how far a front door opens, in radians
const v = new THREE.Vector3(), v2 = new THREE.Vector3();
const TITLES = { cafe: 'café', bakery: 'bakery', chippy: 'chip shop', news: 'newsagent', grocer: 'greengrocer', chemist: 'chemist', barber: 'barber', salon: 'hair salon', laundry: 'launderette', pawn: 'pawnbroker', records: 'record shop', books: 'bookshop', clothes: 'clothes shop', shoes: 'shoe shop', hardware: 'hardware shop', florist: 'florist', butcher: 'butcher', fish: 'fishmonger', wine: 'wine shop', phones: 'phone shop', hot: 'takeaway', gym: 'gym', taxi: 'taxi office', toys: 'toy shop', bikes: 'bike shop', antiques: 'antiques shop', pub: 'pub' };
const VERB = { barber: 'Sit down with the barber', salon: 'Talk to the stylist', pub: 'Order at the bar', cafe: 'Order', chippy: 'Order', hot: 'Order', bakery: 'Buy something', agent: 'Ask the agent', taxi: 'Take a taxi', gym: 'Sign in', hotel: 'Talk to reception', office: 'Talk to reception', infirmary: 'Talk to reception', police: 'Talk to the desk sergeant', laundry: 'Drop off your clothes', phones: 'Look at the phones', tackle: 'Browse Tackle & Marine' };

export class Indoors {
  constructor(g) { this.g = g; g.indoors = this; this.rooms = g.rooms; this.rooms.staff = () => this.staff(); this.max = g.quality.low ? 4 : g.quality.name === 'medium' ? 9 : 15; this.call = null; this.rung = new Map(); this.held = new Map(); this.looted = new Map(); this.greeted = new Map(); g.wardrobe = { own: new Set(['jacket0', 'trousers0', 'shirt0', 'shoes0', 'hair0']), on: {}, fit: 0 }; }
  count() { return this.g.crowd.list.reduce((n, c) => n + (c.indoor && !c.dead ? 1 : 0), 0); }

  // ---- who is in ---------------------------------------------------------------------------------------------
  /** Fills the nearest rooms with people, one at a time, and lets them go again further off. */
  staff() {
    const g = this.g, R = this.rooms, hour = g.sky.hour; if (g.state !== 'play') return; const reach = g.quality.low ? 15 : 24; let room = this.max - this.count();
    for (const s of R.live) {
      s.people = s.people.filter((a) => !a.gone); if (s.kind === 'house') continue; if (s.dist > reach + 9 && s.people.length) { for (const a of s.people) if (!a.dead && a.camD > 20) a.gone = true; if (!s.people.some((a) => !a.gone)) s.staffed = 0; continue; } if (s.dist > reach || R.fast) continue; if (!s.staffed) { s.plan = this.plan(s, hour); s.staffed = 1; }
      if (!s.plan.length || room <= 0) continue; const q = s.plan.shift(), w = R.world(s, q.x, q.z), a = new Local(g, s, q.look || lookFor(s.trade, q.role), w.x, w.z, s.f.a + q.a, { role: q.role, seat: q.seat ? { x: w.x, z: w.z, a: s.f.a + q.a, y: q.y } : null, pose: q.pose }); a.pos.y = s.f.y; a.camD = 30; g.crowd.list.push(a); s.people.push(a); g.buying?.guest(a, s); if (q.role === 'keeper') s.keeper = a; return;
    }
  }
  plan(s, hour) {
    const r = s.r, l = [], late = hour > 22 || hour < 6, T = s.trade; if (r.keeper) l.push({ role: 'keeper', ...r.keeper }); const chairs = r.spots.filter((q) => q.kind === 'chair'), cut = r.spots.filter((q) => q.kind === 'cutter'); if (cut.length && !late) { const k = Math.floor(rand(0, cut.length)); l.push({ role: 'cutter', ...cut[k] }); l.push({ role: 'guest', seat: true, y: 0.54, x: chairs[k].x, z: chairs[k].z, a: chairs[k].a }); }
    for (const q of r.spots) if (q.kind === 'officer' || q.kind === 'worker') l.push({ role: q.kind, pose: q.kind === 'worker' ? 'text' : 'idle', ...q }); const busy = T === 'pub' ? (hour > 17 || late ? 6 : 3) : T === 'cafe' ? (late ? 1 : 4) : T === 'infirmary' || T === 'hotel' ? 3 : ['chippy', 'hot', 'laundry', 'office', 'gym', 'police'].includes(T) ? 2 : 2; let n = Math.round(busy * rand(0.5, 1.15) * (late ? 0.5 : 1));
    const seats = [...r.seats].sort(() => Math.random() - 0.5), stand = r.spots.filter((q) => ['browse', 'stand', 'play', 'darts'].includes(q.kind)).sort(() => Math.random() - 0.5), sitting = ['pub', 'cafe', 'infirmary', 'hotel', 'police', 'chippy', 'laundry', 'taxi', 'office'].includes(T) ? 0.75 : 0; const taken = []; while (n-- > 0) { const sit = Math.random() < sitting && seats.length, q = sit ? seats.pop() : stand.pop(); if (!q) continue; if (r.keeper && Math.hypot(q.x - r.keeper.x, q.z - r.keeper.z) < 1.1) continue; if (taken.some((t) => Math.hypot(t.x - q.x, t.z - q.z) < 0.7)) continue; taken.push(q); l.push(sit ? { role: 'guest', seat: true, ...q } : { role: 'guest', ...q, pose: q.kind === 'play' ? 'text' : undefined }); } return l;
  }
  /** Now and then somebody walking past goes in for a look round. */
  visits(dt) {
    const g = this.g; this.vT = (this.vT ?? 3) - dt; if (this.vT > 0) return; this.vT = rand(1.5, 4); if (this.count() > this.max) return; const s = this.rooms.live.filter((q) => q.kind === 'shop' && q.k >= 1 && (q.r.spots.some((o) => o.kind === 'browse') || USUAL[q.trade]))[Math.floor(rand(0, this.rooms.live.length))]; if (!s) return; const c = g.crowd.list.find((q) => q instanceof Civilian && q.state === 'walk' && !q.mate && !q.vis && Math.hypot(q.pos.x - s.out.x, q.pos.z - s.out.z) < 5); if (!c) return; const sp = g.buying.waitAt(s), w = this.rooms.world(s, sp.x, sp.z), p = this.rooms.path(s, c.pos.x, c.pos.z, w.x, w.z); if (!p) return; c.st.screen = false; c.vis = { s, way: p, stay: rand(12, 28), a: s.f.a + sp.a, t: 0, buy: !!USUAL[s.trade] && !!s.r.serve && (Math.random() < 0.7 || !s.r.spots.some((o) => o.kind === 'browse')) }; c.state = 'visit';
  }

  // ---- each frame ------------------------------------------------------------------------------------------------
  update(dt) {
    const g = this.g, p = g.player, R = this.rooms; this.visits(dt); this.door(dt); this.rummaging(dt); const s = R.here;
    if (s !== this.was) { if (this.was?.kind === 'house' && this.was.live) this.leftHome(this.was); this.was = s; this.since = g.time; if (s && s.kind === 'shop' && s.keeper && !s.keeper.dead && !p.vehicle && g.time - (this.greeted.get(s.id) ?? -999) > 90) { this.greeted.set(s.id, g.time); setTimeout(() => { if (R.here === s && s.keeper?.state === 'post') { const L = s.keeper.say(s.trade === 'pub' ? 'pub' : 'shop'); if (L) s.keeper.busyT = 1.6; } }, 900); } if (s) this.enterNote(s); }
    if (s) this.holdUp(dt, s); for (const q of R.live) if (q.alarm > 0) { q.alarm -= dt; q.bellT = (q.bellT || 0) - dt; if (q.bellT <= 0) { q.bellT = 0.42; g.audio?.alarm({ x: q.at.x, y: q.f.y + 3.4, z: q.at.z }); } }
    if (g.cam.tipsy) g.cam.tipsy = Math.max(0, g.cam.tipsy - dt / 45); if (s?.kind === 'house') this.visitHome(dt, s);
  }
  enterNote(s) { const g = this.g; if (s.kind === 'house') return g.once('upstairs', s.invited ? 'Make yourself at home: sit down, have your tea, and go up the stairs for a look round.' : 'Nobody asked you in. Be quick, or the police will hear about it. There’s more upstairs.'); if (s.trade === 'home' && s.kind === 'shop') { g.audio?.talk.cal('home', { gap: 200 }); g.hud.hint('Cal’s flat. Sleep in the <b>bed</b> to heal and save, or change at the <b>wardrobe</b>.', 8); } else if (!this.tipped && s.kind === 'shop' && s.r.serve) { this.tipped = true; g.hud.hint('Walk up to the counter and press {use} to be served.', 7); } }

  // ---- counters and other things to use -------------------------------------------------------------------------------
  /** What the player could do right here: [prompt, action] with an optional second action on the other key. */
  offer() {
    const g = this.g, p = g.player, R = this.rooms, s = R.here; if (p.vehicle || p.rag) return null; if (!s) return this.atDoor(); const loc = (q) => { const w = R.world(s, q.x, q.z); return Math.hypot(w.x - p.pos.x, w.z - p.pos.z); }, r = s.r;
    if (r.serve) { const k = s.keeper, d = Math.min(loc(r.serve), k && !k.dead ? k.pos.distanceTo(p.pos) - 0.75 : 9); if (d < 1.15 && s.kind !== 'house') { if (s.robbed) return ['Nobody wants to serve you', null]; if (k?.state === 'serve') return ['They’re serving somebody. One moment', null]; if (!k || k.dead || k.state !== 'post') return s.trade === 'home' ? null : [k && k.state === 'hands' ? 'Hold steady' : 'Nobody is serving', null]; if (g.police.stars > 1 && s.trade !== 'police') return ['Lose the police first', null]; return [`{use} ${VERB[s.trade] || 'Buy something'}`, () => this.serve(s)]; } }
    for (const q of r.spots) { const d = loc(q); if (q.kind === 'bed' && d < 1.2 && s.trade === 'home') return g.missions.active ? ['Not until the job is done', null] : g.police.stars ? ['Lose the police first', null] : ['{use} Sleep until later and save', () => g.rest()]; if (q.kind === 'wardrobe' && d < 1.0 && s.trade === 'home') return ['{use} Change clothes', () => this.clothes()]; if (q.kind === 'play' && d < 0.8) return ['{use} Play, £1', () => this.play()]; if (q.kind === 'lift' && d < 1.1) return ['{use} Call the lift', () => { g.audio?.ui('msg'); const k = s.keeper; if (k) k.say('desk'); else g.hud.toast('Residents only'); }]; if (q.kind === 'darts' && d < 0.9) return ['{use} Throw three darts', () => this.darts()]; if (q.kind === 'loot' && d < 1.6) return g.time - (this.looted.get(s.id) ?? -9999) < 900 ? null : ['{use} Search the crates', () => this.search(s)]; }
    if (s.kind === 'house') return this.drawers(s);
    return null;
  }
  /** Somebody else's drawers: only when nobody is there to see, or nobody dares to say anything. */
  drawers(s) {
    const g = this.g, p = g.player, a = s.keeper; if (a && !a.dead && !a.gone && !a.rag && !['cower', 'flee'].includes(a.state)) return null; if (!a && !s.empty) return null; let b = null, bd = 0.95; s.r.spots.forEach((q, i) => { if (q.kind !== 'drawer' || Math.abs((q.up || 0) + s.f.y - p.pos.y) > 1) return; const w = this.rooms.world(s, q.x, q.z), d = Math.hypot(w.x - p.pos.x, w.z - p.pos.z); if (d < bd && g.time - (this.looted.get(s.id + ':' + i) ?? -9999) > 1800) { bd = d; b = { q, i }; } }); if (!b || this.rummage) return null;
    return ['{use} Go through the drawers', () => { const w = this.rooms.world(s, b.q.x, b.q.z); this.looted.set(s.id + ':' + b.i, g.time); this.rummage = { s, q: b.q, t: 0, k: 0 }; p.markT = { x: w.x, z: w.z, a: s.f.a + b.q.a }; }];
  }
  /** Step up to it, have a look, and see what there is. */
  rummaging(dt) {
    const J = this.rummage, g = this.g, p = g.player; if (!J) return; const end = () => { this.rummage = null; p.markT = null; p.stoop = 0; }; if (p.dead || p.rag || p.vehicle || this.rooms.here !== J.s) return end(); J.t += dt;
    if (J.k === 0) { if (p.markT?.there || J.t > 1.5) { J.k = 1; J.t = 0; if (J.q.tall) p.person.reach = { t: 0, k: 'ring' }; else p.stoop = 1; g.audio?.snack('thump', p.pos); } return; } if (J.k === 1) { if (J.t > 0.45) { J.k = 2; g.audio?.snack('rustle', p.pos); } return; } if (J.t < 1.35) return;
    end(); g.audio?.snack('thump', p.pos, 0.7); const k = Math.random(), V = g.audio?.talk; if (k < 0.3) { if (!V?.cal('nothing', { gap: 0 })) g.hud.toast('Nothing in here'); } else { if (k > 0.82) { p.goods = (p.goods || 0) + 1; g.hud.toast('Something the pawnbroker might like', 'stunt'); } else p.earn(Math.round(rand(6, 48)), 'Found in a drawer'); V?.cal('found', { gap: 8, chance: 0.6 }); } if (Math.random() < 0.12) g.police.crime('trespass', p.pos, true);
  }
  serve(s) {
    const g = this.g, T = TRADE[s.trade] || TRADE.news, k = s.keeper; if (s.trade === 'tackle') return g.menu.tackle(); if (T.talk) { k.busyT = 2.2; k.say(T.talk, { gap: 0 }); return; } if (!T.rows) return; let spent = g.player.cash; if (s.trade === 'barber') k.say('chop', { gap: 0 });
    g.menu.shop(s.name, T.note, () => { if (g.player.cash < spent) { spent = g.player.cash; k.busyT = 1.4; this.bought = true; } return T.rows.flatMap((f) => f(g)); }); g.menu.onClose = () => { const b = this.bought || g.player.cash < spent; this.bought = false; setTimeout(() => { if (!k.dead && k.state === 'post') { if (b && s.trade in BAGGED && g.rooms.here === s && !g.buying.full('bag') && !g.buying.H.side('bag')) return g.buying.order(s, { kind: 'bag', style: BAGGED[s.trade], prep: 'pack', say: 'askthis', price: 0 }); k.busyT = 1.3; k.say(b ? 'sold' : 'leave', { gap: 0 }); } }, 250); };
  }
  clothes() { const g = this.g, rows = () => Object.entries(WARDROBE).flatMap(([k, [, l]]) => l.map(([, n], i) => ({ n, i, k })).filter((q) => g.wardrobe.own.has(q.k + q.i)).map((q) => { const on = (g.wardrobe.on[q.k] || 0) === q.i; return { label: q.n, note: on ? 'You’re wearing it' : '', tag: on ? 'On' : 'Wear', can: !on, fn: () => { g.wear(q.k, q.i); g.audio.ui('swap'); this.freshLook(); } }; })); g.menu.shop('Wardrobe', 'Clothes you buy in town end up here.', rows); }
  /** New clothes or hair: harder to recognise, if nobody is looking. */
  freshLook(quiet = false) { const P = this.g.police; if (P.stars && !P.seen && !P.copNear(this.g.player.pos, 30) && P.stars < 4) { P.clear(); for (const u of P.units) P.standDown(u); this.g.hud.toast('They’re looking for somebody else now'); } else if (!quiet) P.heat = Math.max(0, P.heat - 8); }
  chop() { const g = this.g; g.hud.fade(1, 0.3); g.hold = true; setTimeout(() => { g.hud.fade(0, 0.7); g.hold = false; this.freshLook(true); g.hud.toast('Tidy'); }, 700); }
  train() { const g = this.g; g.hud.fade(1, 0.5); g.hold = true; setTimeout(() => { g.wardrobe.fit = Math.min(5, (g.wardrobe.fit || 0) + 1); g.sky.snap((g.sky.hour + 1) % 24); g.hud.fade(0, 0.9); g.hold = false; g.hud.toast(`Fitness ${g.wardrobe.fit} of 5`); }, 1100); }
  cab(q) { const g = this.g; g.hud.fade(1, 0.6); g.hold = true; g.audio?.door(g.player.pos); setTimeout(() => { g.player.place(q.x, q.z, q.a); g.sky.snap((g.sky.hour + 0.3) % 24); g.hud.fade(0, 1); g.hold = false; }, 1200); }
  buyRide(id) { const g = this.g, s = this.rooms.here, o = s ? s.out : g.player.pos, r = nearestRoad(o.x, o.z), a = s ? s.f.a + Math.PI / 2 : 0; const x = o.x + (r.x - o.x) * 0.35, z = o.z + (r.z - o.z) * 0.35, c = new Vehicle(g, id, x, z, a, { paint: pick([0x2f7f86, 0xb3261e, 0xe2a21b]), parked: true }); c.owned = c.keep = true; g.vehicles.push(c); g.hud.toast('Parked outside', 'stunt'); }
  markLantern() { const g = this.g; let b = null, bd = 1e9; for (const i of g.lanterns.items) { if (i.gone) continue; const d = i.root.position.distanceTo(g.player.pos); if (d < bd) { bd = d; b = i; } } if (!b) return g.hud.toast('Every lantern has been found'); g.way = { x: b.root.position.x, z: b.root.position.z }; g.hud.gpsT = 0; g.hud.toast('Marked on your chart'); }
  /** The nearest shop of every kind, as things to choose from. */
  directory() { const g = this.g, p = g.player.pos, best = {}; for (const s of g.city.sites) { if (s.kind !== 'shop' || !TITLES[s.trade]) continue; const d = Math.hypot(s.at.x - p.x, s.at.z - p.z); if (d > 12 && (!best[s.trade] || d < best[s.trade].d)) best[s.trade] = { d, s }; } return Object.entries(best).map(([k, { d, s }]) => ({ label: `Nearest ${TITLES[k]}`, note: `${s.name}, ${Math.round(d / 10) * 10} m`, tag: 'Mark it', fn: () => { g.way = { x: s.out.x, z: s.out.z }; g.hud.gpsT = 0; g.hud.toast(`${s.name} marked`); }, close: true })); }
  play() { const g = this.g; if (this.gameT > g.time || g.player.cash < 1) return; g.player.earn(-1); this.gameT = g.time + 4.2; for (let i = 0; i < 16; i++) setTimeout(() => g.audio?.blip(rand(300, 1400), 0.07), i * 230); setTimeout(() => { const n = Math.round(Math.pow(Math.random(), 1.6) * 990) * 10 + 100, hi = g.best.arcade || 4000; g.hud.toast(`${n} points`, n > hi ? 'stunt' : '', n > hi ? 'New high score' : `High score ${hi}`); if (n > hi) { g.best.arcade = n; g.player.earn(25); } }, 4000); }
  darts() { const g = this.g; if (this.gameT > g.time) return; this.gameT = g.time + 2.6; let sum = 0; const l = []; for (let i = 0; i < 3; i++) setTimeout(() => { const tip = g.cam.tipsy || 0, r = Math.random() + tip * 0.12, n = r < 0.05 ? 50 : r < 0.13 ? 60 : r < 0.92 ? Math.ceil(rand(0, 20)) : 0; sum += n; l.push(n || 'miss'); g.audio?.impact(g.player.pos, 0.18, 'light'); if (i === 2) { g.hud.toast(`${l.join(', ')}. ${sum}`, sum >= 100 ? 'stunt' : ''); if (sum >= 100) g.player.earn(20, 'Won a pint’s worth'); } }, 350 + i * 750); }
  search(s) { const g = this.g, p = g.player; this.looted.set(s.id, g.time); g.audio?.impact(p.pos, 0.3, 'light'); const r = Math.random(); if (r < 0.45) { const n = Math.ceil(rand(0, 3)); p.goods = (p.goods || 0) + n; g.hud.toast(`Found ${n} thing${n > 1 ? 's' : ''} worth selling`, '', 'A pawnbroker or antiques shop will take them'); } else if (r < 0.75) p.earn(Math.round(rand(40, 160)), 'Petty cash'); else if (r < 0.9 && p.weapons.pistol) { p.give('pistol', 24); g.hud.toast('24 rounds'); } else g.hud.toast('Only packing straw'); const w = s.people.find((a) => a.role === 'worker' && !a.dead); if (w) { w.say('angry', { gap: 0 }); g.police.crime('trespass', p.pos, true); } }

  // ---- hold-ups ----------------------------------------------------------------------------------------------------------
  holdUp(dt, s) {
    const g = this.g, p = g.player, k = s.keeper; if (!k || k.dead || k.rag || s.kind === 'house' || s.trade === 'home') return; const dx = k.pos.x - p.pos.x, dz = k.pos.z - p.pos.z, d = Math.hypot(dx, dz), aim = p.armed && p.aimPose && d < 7.5 && Math.abs(wrapAngle(Math.atan2(dx, dz) - g.cam.yaw)) < 0.3 && g.city.clearLine(v.copy(p.pos).setY(p.pos.y + 1.5).clone(), v.copy(k.pos).setY(k.pos.y + 1.5));
    if (s.trade === 'police' && aim) { g.police.crime('cophit', p.pos, true); return; }
    if (aim && k.state !== 'cower') { this.aimT = (this.aimT || 0) + dt; if ((k.state === 'post' || k.state === 'serve') && this.aimT > 0.35) { k.state = 'hands'; k.say('heldup', { gap: 0 }); this.robT = 0; g.audio?.talk.cal('rob', { gap: 20, chance: 0.8 }); for (const a of s.people) if (a !== k && !a.dead) a.scare(p.pos, 14); } if (k.state === 'hands') { this.robT = (this.robT || 0) + dt; if (this.robT > 2.6 && !s.robbed) { s.robbed = true; const n = g.time - (this.held.get(s.id) ?? -9999) < 1200 ? Math.round(rand(3, 15)) : Math.round(rand(70, 260) * (s.kind === 'lobby' ? 0.5 : 1)); this.held.set(s.id, g.time); g.audio?.ui('cash'); p.earn(n, 'From the till'); g.police.crime('rob', p.pos, true); s.alarm = 24; } } }
    else { this.aimT = 0; if (k.state === 'hands') { this.dropT = (this.dropT || 0) + dt; if (this.dropT > 1.2) { this.dropT = 0; if (s.robbed) { k.say('alarm', { gap: 0 }); k.state = 'cower'; k.fear = 25; } else { k.state = 'cower'; k.fear = 12; g.police.crime('rob', p.pos, true); s.alarm = 16; } } } else this.dropT = 0; }
  }
  /** The keeper has been frightened by something else. */
  panic(s) { if (!s || s.alarm > 0 || s.kind === 'house') return; const g = this.g, near = this.rooms.here === s || s.dist < 8; if (near && g.time - (g.player.stats.lastPanic || -99) > 6) { g.player.stats.lastPanic = g.time; s.alarm = 12; g.police.crime('assault', g.player.pos, true); } }

  // ---- front doors ---------------------------------------------------------------------------------------------------------
  /** The house door the player is standing at, if any. */
  facing() { const p = this.g.player, o = this.g.city.open; let b = null, bd = 1.7; for (const d of o.near) { if (d.shop || d.site.kind !== 'house') continue; const x = d.x + Math.sin(d.a) * 0.75, z = d.z + Math.cos(d.a) * 0.75, q = Math.hypot(x - p.pos.x, z - p.pos.z); if (q < bd && Math.abs(p.pos.y - d.y) < 1.2) { const ang = Math.abs(wrapAngle(Math.atan2(d.x - p.pos.x, d.z - p.pos.z) - p.heading)); if (ang < 1.5) { bd = q; b = d; } } } return b; }
  /** Who lives here: always the same people at the same address. */
  folk(s) { if (s.folk) return s.folk; const R = rng(s.id * 31 + 5), kind = R.pick(['gossip', 'gossip', 'no', 'no', 'tip', 'gift', 'tea', 'tea', 'tea', 'tea']); return (s.folk = { kind, look: null, voice: null, home: R(), brave: R() }); }
  addr(s) { return `${s.num} ${s.street}`; }
  atDoor() {
    const g = this.g, c = this.call; if (c && c.who && c.stage === 'talk' && c.who.pos.distanceTo(g.player.pos) < 3.4) { if (c.said) return null; return ['{use} Say hello  {alt} Sorry, wrong house', () => this.greet(), () => this.sorry()]; } if (c && c.stage !== 'done') return c.stage === 'wait' ? ['Somebody might be coming', null] : null;
    const d = this.facing(); if (d) { if (d.t > 0.3) return null; return [d.bell ? '{use} Ring the bell  {alt} Knock' : '{use} Knock', () => (d.bell ? this.ring(d) : this.knock(d)), () => this.knock(d)]; }
    for (const s of this.rooms.near) if (s.phone && Math.hypot(s.phone.x - g.player.pos.x, s.phone.z - g.player.pos.z) < 1.5) return ['{use} Press a buzzer', () => this.buzz(s)]; return null;
  }
  ring(d) { this.g.audio?.bell(d); this.gesture(d, 'ring'); this.calling(d, 'ring'); }
  knock(d) { this.g.audio?.knock(d); this.gesture(d, 'knock'); this.calling(d, 'knock'); }
  gesture(d, k) { const p = this.g.player; p.person.reach = { t: 0, k }; p.heading = Math.atan2(d.x - p.pos.x, d.z - p.pos.z); }
  calling(d) {
    const g = this.g, s = d.site, f = this.folk(s), h = g.sky.hour, late = h > 22.5 || h < 6.5, last = this.rung.get(s.id), again = last && g.time - last.t < 100, n = again ? last.n + 1 : 1; this.rung.set(s.id, { t: g.time, n }); s.called = true; this.rooms.t = 0; const home = f.home < (late ? 0.86 : h > 17 ? 0.84 : 0.66); if (s.keeper && !s.keeper.gone && !s.keeper.dead) return;
    this.call = { d, s, f, t: 0, stage: 'wait', late, n, home, who: null, wait: rand(1.5, 2.8) + (late ? 1.2 : 0), spoke: false };
  }
  voiceAt(d, f) { return { pos: new THREE.Vector3(d.x, d.y + 1.5, d.z), person: null, voiceId: (f.voice ??= pick(['m1', 'm2', 'm3', 'f1', 'f2', 'f3'])), camD: 4 }; }
  /** A visit to somebody's door, from the bell to the goodbye. */
  door(dt) {
    const c = this.call; if (!c) return; const g = this.g, V = g.audio?.talk, p = g.player, s = c.s, d = c.d, far = Math.hypot(p.pos.x - d.x, p.pos.z - d.z); c.t += dt; const a = c.who; if (a && (a.dead || a.gone || a.rag)) { this.call = null; if (d.goal) d.goal = a.dead || a.rag ? WIDE : 0; return; }
    if (c.stage === 'wait') {
      if (!c.home) { if (c.t > 4.2) { V?.cal('nobody', { gap: 12, chance: 0.8 }); if (!V?.on) g.hud.toast('No answer'); s.empty = true; this.call = null; } return; }
      if (!c.spoke && c.t > c.wait * 0.55) { c.spoke = true; const w = this.voiceAt(d, c.f); if (c.n > 4) { V?.bark(w, 'threat', { how: 'door', gap: 0 }); g.police.crime('nuisance', p.pos, true); this.call = null; return; } V?.bark(w, c.n > 2 ? 'again' : 'who', { how: 'door', gap: 0, chance: c.n > 2 ? 1 : 0.75 }); }
      if (c.t > c.wait + 1.0 && s.live && s.r?.keeper) { const k = s.r.keeper, w = this.rooms.world(s, k.x, k.z), look = (c.f.look ??= this.lookLike(c.f)); const b = (c.who = s.keeper = new Local(g, s, look, w.x, w.z, s.f.a + k.a, { role: 'resident' })); b.voiceId = c.f.voice; b.state = 'go'; b.then = 'door'; const t = this.rooms.world(s, s.door.x + 0.12, s.door.z - 0.72); b.way2 = [{ x: t.x, z: t.z }]; b.camD = 5; b.pos.y = s.f.y; g.crowd.list.push(b); s.people.push(b); this.company(s, c.f); c.stage = 'open'; c.t = 0; } else if (c.t > 9) this.call = null; return;
    }
    if (c.stage === 'open') { if (c.t > 0.55 && d.goal !== WIDE) { d.goal = WIDE; d.v = 1.6; g.audio?.unlatch(d); } if (c.t > 1.35) { c.stage = 'talk'; c.t = 0; a.busyT = 1.8; a.say(c.n > 2 ? 'again' : c.late && c.n === 1 ? 'late' : 'open', { gap: 0 }); } return; }
    if (c.stage === 'talk') { if (far > 5.5 || c.t > 16) this.farewell(c); else if (c.said && c.t > c.until) { if (c.reply) { const r = c.reply; c.reply = null; r(); } else this.farewell(c); } return; }
    if (c.stage === 'tea') { if (this.rooms.here !== s && (far > 9 || c.t > 45)) this.farewell(c); return; }
    if (c.stage === 'bye') { if (c.t > 1.3 && !c.shut && !this.blocking(d)) { c.shut = true; d.goal = 0; d.v = -1.8; } if (c.t > 2.6 && d.t < 0.05) { a.gone = true; s.keeper = null; this.call = null; } }
  }
  /** About half the time somebody else is in too: in front of the television, at the table, or upstairs at a desk. */
  company(s, f) {
    if (s.kin !== undefined || !s.r) return; s.kin = null; f.kin ??= rng(s.id * 17 + 3)() < 0.55; if (!f.kin) return; const l = s.r.seats.filter((q) => Math.hypot(q.x - s.r.host.x, q.z - s.r.host.z) > 1.2 || q.up); if (!l.length) return; const q = pick(l), w = this.rooms.world(s, q.x, q.z), v2 = (f.voice2 ??= pick(['m1', 'm2', 'm3', 'f1', 'f2', 'f3'].filter((k) => k !== f.voice))), a = (s.kin = new Local(this.g, s, (f.look2 ??= this.lookLike({ voice: v2 })), w.x, w.z, s.f.a + q.a, { role: 'family', seat: { x: w.x, z: w.z, a: s.f.a + q.a, y: q.y } })); a.pos.y = s.f.y + (q.up || 0); a.voiceId = v2; a.camD = 12; this.g.crowd.list.push(a); s.people.push(a);
  }
  blocking(d) { const p = this.g.player, s = this.rooms.here; return s === d.site || Math.hypot(p.pos.x - d.x, p.pos.z - d.z) < 0.6; }
  lookLike(f) { const m = f.voice?.[0] || pick(['m', 'f']); for (let k = 0; k < 14; k++) { const l = lookFor('home', 'resident'); if (l.g === m && (f.voice?.[1] === '3') === /old/.test(l.model)) return l; } for (let k = 0; k < 14; k++) { const l = lookFor('home', 'resident'); if (l.g === m) return l; } return lookFor('home', 'resident'); }
  farewell(c) { c.stage = 'bye'; c.t = 0; const a = c.who; if (this.g.player.pos.distanceTo(a.pos) < 8) { a.busyT = 1; a.say(c.cross ? 'no' : 'bye', { gap: 0.4 }); } }
  sorry() { const c = this.call, g = this.g, L = g.audio?.talk.cal('doorsorry', { gap: 0 }); c.said = true; c.t = 0; c.until = (L?.d || 1.5) + 0.2; c.reply = () => this.farewell(c); }
  greet() {
    const c = this.call, g = this.g, p = g.player, a = c.who, hi = g.audio?.talk.cal('doorhi', { gap: 0 }); c.said = true; c.t = 0; c.until = (hi?.d || 1.6) + 0.25; let k = c.f.kind; if (c.n > 2) k = 'no'; const fl = g.buying.flowers(); if (fl) k = pick(['tea', 'gift', 'tip']); if ((k === 'gift' || k === 'tip') && c.f.gave) k = 'gossip'; if (k === 'tip' && !g.lanterns.items.some((i) => !i.gone)) k = 'gossip'; if (c.late && k !== 'no' && Math.random() < 0.5) k = 'no'; if (p.armed) k = 'no';
    const answer = () => { a.busyT = 2.6; const L = a.say(k, { gap: 0 }), dur = (L?.d || 2.2) + 0.7; c.t = 0; c.until = dur; if (k === 'gift') { c.f.gave = true; c.reply = () => p.earn(Math.round(rand(8, 30)), 'A kindness'); } else if (k === 'tip') { c.f.gave = true; c.reply = () => this.markLantern(); } else if (k === 'no') c.cross = true; else if (k === 'tea') { c.s.invited = g.time; c.stage = 'tea'; const R = this.rooms, q = c.s.r.host || c.s.r.keeper, w = R.world(c.s, q.x, q.z); a.then = 'door'; setTimeout(() => { if (!a.gone && !a.dead) { a.walkTo(w.x, w.z, 'door'); a.onThere = () => a.say('guest', { gap: 0 }); } }, dur * 700); g.hud.hint('You’ve been asked in. Step inside.', 6); } };
    c.reply = fl && !p.armed ? () => { c.t = 0; c.until = 15; g.buying.give(p, a, fl, { still: a, end: () => { if (this.call === c && a.state !== 'cower') { a.state = 'door'; c.t = 0; c.until = 0.1; c.reply = answer; } } }); } : answer;
  }
  /** Being inside somebody's home, asked or not. */
  visitHome(dt, s) {
    const g = this.g, p = g.player, a = s.keeper, c = this.call, k = s.kin, high = p.pos.y - s.f.y, here = a && !a.dead && !a.gone && !a.rag, long = s.invited ? g.time - s.invited : 1e9, ok = long < 260 && !p.armed && !s.shout; s.inT = (s.inT || 0) + dt;
    if (k && !k.dead && !k.gone && !k.rag && k.state === 'sit' && Math.abs(k.pos.y - p.pos.y) < 1.2 && Math.hypot(k.pos.x - p.pos.x, k.pos.z - p.pos.z) < 4.4 && s.inT > 0.8 && (s.kinT = (s.kinT || 0) - dt) <= 0) { s.kinT = 0.4; if (g.city.clearLine(v.copy(p.pos).setY(p.pos.y + 1.5), v2.copy(k.pos).setY(k.pos.y + 1.1))) { if (!ok) k.scare(p.pos, 14); else if (!s.met) s.met = !!k.say('company', { gap: 1 }); } }
    if (ok) {
      if (s.inT > 4 && !s.tea) { s.tea = true; s.teaT = s.inT; const H = g.buying.H, m = H.free() && new Item('mug', { style: Math.floor(rand(0, 5)), hp: 100, from: s }), end = () => { g.audio?.talk.cal('tea', { gap: 0 }); if (a && !a.dead && a.state === 'mark') a.state = 'door'; }; if (!m) { p.hp = 100; g.hud.toast('Tea and a biscuit', '', 'Full health'); } else if (here && a.state === 'door' && a.pos.distanceTo(p.pos) < 3.6) g.buying.give(a, p, m, { still: p, end }); else { H.take(m, H.free(), { snap: true }); g.buying.got(m, s); end(); } }
      if (!here) return; if (high > 0.7 && !s.shown) s.shown = !!a.say('upstairs', { gap: 0, far: 30 }); if (long > 150 && !s.hinted && a.pos.distanceTo(p.pos) < 7) s.hinted = !!a.say('geton', { gap: 1 });
      if (s.tea && s.inT > s.teaT + 7 && a.state === 'door' && !a.sat) { a.sat = true; const l = s.r.seats.filter((q) => !q.up).map((q) => ({ ...q, ...this.rooms.world(s, q.x, q.z), y: q.y, a: s.f.a + q.a })).filter((q) => Math.hypot(q.x - p.pos.x, q.z - p.pos.z) > 0.7 && !s.people.some((o) => o !== a && Math.hypot(o.pos.x - q.x, o.pos.z - q.z) < 0.6)).sort((x, y) => Math.hypot(x.x - a.pos.x, x.z - a.pos.z) - Math.hypot(y.x - a.pos.x, y.z - a.pos.z)); if (l[0]) a.settle(l[0]); } return;
    }
    s.invited = 0; if (!here || ['cower', 'flee', 'hands'].includes(a.state)) return; if (!s.shout) { s.shout = 1; if (a.seat) a.stand(); a.say('intrude', { gap: 0 }); a.state = 'door'; if (c) c.stage = 'done'; s.warnT = 0; } else if ((s.warnT += dt) > 5 && s.shout === 1) { s.shout = 2; g.police.crime('trespass', p.pos, true); a.say('threat', { gap: 0 }); if (a.brave > 0.4) { a.state = 'shadow'; a.yellT = 6; } else { a.state = 'flee'; a.fear = 30; a.way2 = null; } }
  }
  /** Leaving again: shut up shop. */
  leftHome(s) { const cross = s.shout > 0; s.inT = s.shout = s.invited = s.teaT = 0; s.tea = s.met = s.shown = s.hinted = false; const a = s.keeper, d = s.leaves[0]; if (d.kicked || (a && ['cower', 'flee'].includes(a.state))) { this.call = null; return; } if (a && !a.dead && !a.gone && !a.rag) { if (!cross && this.g.player.pos.distanceTo(a.pos) < 9) a.say('bye', { gap: 0 }); if (a.seat) a.stand(); a.sat = false; this.call = { d, s, f: this.folk(s), who: a, stage: 'bye', t: 0.4, n: 1 }; a.state = 'door'; } else { this.call = null; d.goal = 0; } }
  buzz(s) { const g = this.g, V = g.audio?.talk; if (this.buzzT > g.time) return; this.buzzT = g.time + 5; g.audio?.buzzer(s.phone); const w = { pos: new THREE.Vector3(s.phone.x, s.phone.y, s.phone.z), person: null, voiceId: pick(['m1', 'm2', 'm3', 'f1', 'f2', 'f3']), camD: 2 }; if (Math.random() < 0.25) return void setTimeout(() => g.hud.toast('No answer'), 2600); setTimeout(() => V?.bark(w, 'who', { how: 'phone', gap: 0 }), 1500); setTimeout(() => V?.cal('doorhi', { gap: 0 }), 3300); setTimeout(() => { w.saidT = -9; V?.bark(w, pick(['no', 'gossip', 'gossip', 'bye']), { how: 'phone', gap: 0 }); if (Math.random() < 0.5) g.audio?.buzzer(s.phone); }, 5400); }

  // ---- rough stuff ------------------------------------------------------------------------------------------------------------
  /** A punch or a shot lands on a front door. */
  strike(d, n = 1) {
    const g = this.g, s = d.site, V = g.audio?.talk; if (d.shop || d.t > 0.5) return false; d.hits = (d.hits || 0) + n; d.hitT = g.time; g.audio?.thud(d); g.cam.kick(0.12); s.called = true; this.rooms.t = 0; const f = this.folk(s), home = f.home < 0.75; if (d.hits === 2 && home) V?.bark(this.voiceAt(d, f), 'bang', { how: 'door', gap: 0 }); if (d.hits < 4 || !s.live) return true;
    d.hits = 0; d.kicked = true; d.goal = WIDE; d.v = 9; g.audio?.burst2(d); g.fx.dust(v.set(d.x, d.y + 1, d.z), 8, [0.5, 0.42, 0.34], 0.4); V?.cal('kick', { gap: 0 }); g.police.crime('break', g.player.pos, home); if (home && !s.keeper) { const k = s.r.inside, w = this.rooms.world(s, k.x, k.z), b = (s.keeper = new Local(g, s, (f.look ??= this.lookLike(f)), w.x, w.z, s.f.a, { role: 'resident' })); b.voiceId = f.voice; b.pos.y = s.f.y; b.state = 'door'; g.crowd.list.push(b); s.people.push(b); s.shout = 0; this.company(s, f); setTimeout(() => b.say('intrude', { gap: 0 }), 500); } else s.empty = !home; if (this.call?.d === d) this.call = null; return true;
  }
  punch() { const d = this.facing(); return d ? this.strike(d) : false; }
  reset() { this.call = this.rummage = null; this.rung.clear(); this.was = null; }
  save() { const w = this.g.wardrobe; return { own: [...w.own], on: w.on, fit: w.fit, goods: this.g.player.goods || 0 }; }
  load(d) { const g = this.g, w = g.wardrobe; w.own = new Set(['jacket0', 'trousers0', 'shirt0', 'shoes0', 'hair0', ...(d?.own || [])]); w.on = {}; w.fit = d?.fit || 0; g.player.goods = d?.goods || 0; for (const k in WARDROBE) g.wear(k, d?.on?.[k] || 0, false); w.on.phone = d?.on?.phone || 0; }
}

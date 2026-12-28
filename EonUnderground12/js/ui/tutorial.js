// The tutorial. It teaches by doing: one small card at a time, showing the controls for whatever is being used (keys and
// mouse, controller or touchscreen), and it moves on when the thing has been done. The basics come first; the rest turns up
// the first time it matters. Skip a step with N, hold N to switch it all off, or use the buttons on the card.
import { sat } from '../core/util.js';
const $ = (s) => document.querySelector(s);
const MOUSE = { move: '<rect x="7" y="4" width="26" height="42" rx="13"/><path d="M20 4v14"/><path d="M-3 25l-6 0m2-3l-3 3 3 3M43 25l6 0m-2-3l3 3-3 3"/>', left: '<path class="hot" d="M20 4v16H7v-3A13 13 0 0 1 20 4z"/><rect x="7" y="4" width="26" height="42" rx="13"/><path d="M20 4v16M7 20h26"/>', right: '<path class="hot" d="M20 4v16h13v-3A13 13 0 0 0 20 4z"/><rect x="7" y="4" width="26" height="42" rx="13"/><path d="M20 4v16M7 20h26"/>' };
const mouse = (k) => `<svg viewBox="0 0 40 50" class="${k === 'move' ? 'drift' : ''}">${MOUSE[k]}</svg>`, cap = (code, label = code.replace('Key', '')) => `<span class="cap" data-c="${code}">${label}</span>`, pad = (...l) => `<div>${l.map((t) => `<span class="cap pad">${t}</span>`).join('')}</div>`;
const WASD = `<div>${cap('KeyW')}</div><div>${cap('KeyA')}${cap('KeyS')}${cap('KeyD')}</div>`;
const near = (g) => { const p = g.player, m = g.missions.alt; if (m && !m.dead && m.pos.distanceTo(p.pos) < 30) return m; return g.vehicles.find((c) => !c.dead && !c.noEnter && c.speed < 2 && (c.owned || !g.missions.active) && c.pos.distanceTo(p.pos) < 16) || null; };
const foe = (g) => g.fighters.some((f) => f.team === 'tide' && !f.dead && f.state === 'fight' && f.pos.distanceTo(g.player.pos) < 9);

/**
 * Every lesson. text and caps: [keys and mouse, controller, touch]. when: is this the moment? done: 0 to 1, how far they have got.
 * on: what to light up on the screen. ghost: a finger to copy. info: seconds to leave it up when there is nothing to do.
 * soft: seconds after which it stops insisting. now: worth interrupting something else for.
 */
const LESSONS = [
  // ---- things that cannot wait
  { id: 'fight', now: 1, title: 'Fight back', when: (g) => !g.player.vehicle && !g.player.armed && foe(g), caps: [mouse('left'), pad('RT / R2')], on: ['fire'], text: ['Click to punch. Keep clicking and the punches run together. Keep moving so he misses.', 'Pull the right trigger to punch. Keep going and the punches run together.', 'Tap <b>Fire</b> to punch. Keep tapping and the punches run together.'], done: (g, i, s) => (s.n = (s.n || 0) + (i.firePress ? 1 : 0)) / 4 },
  { id: 'police', now: 1, title: 'The police want you', when: (g) => g.police.stars > 0, on: ['#lamps'], info: 14, text: ['The blue lamps, top right, show how badly, and blue dots on the dial are officers. Get out of sight and stay away from the blue circle on the dial until they give up.'], done: (g) => (g.police.stars ? 0 : 1) },
  { id: 'gun', now: 1, title: 'Shoot', when: (g) => g.player.armed && !g.player.vehicle, caps: [mouse('right') + mouse('left'), pad('LT / L2', 'RT / R2')], on: ['aim', 'fire'], text: ['Hold the right button to aim and click the left to fire. {R} reloads. {1}–{5} or the wheel change weapon.', 'Hold the left trigger to aim, pull the right one to fire. {B / ○} reloads, {RB / R1} changes weapon.', 'Tap <b>Aim</b>, then <b>Fire</b>. Drag your finger on Fire to steer the shot. <b>Load</b> reloads and <b>Swap</b> changes weapon.'], done: (g, i, s) => { if (i.aim) s.a = Math.min(0.5, (s.a || 0) + 0.02); if (i.aim && i.firePress) s.f = 0.5; return (s.a || 0) + (s.f || 0); }, soft: 45 },
  { id: 'hurt', now: 1, title: 'You are hurt', when: (g) => g.player.hp < 42 && !foe(g), on: ['#dial'], info: 12, text: ['The green gauge round the dial is your health. Eat something, sleep at Cal’s flat, or see the infirmary.'] },
  // ---- driving, as soon as there is a wheel in your hands
  { id: 'drive', n: 1, car: 1, title: 'Drive', when: (g) => !!g.player.vehicle, caps: [WASD, pad('Left stick', 'RT / R2')], on: ['gas'], ghost: 'steer', text: ['{W} to go, {A} and {D} to steer. Follow the orange line on the dial.', 'Right trigger to go, left stick to steer. Follow the orange line on the dial.', 'Hold <b>Go</b> with your right thumb. Drag left and right with the other to steer.'], done: (g, i, s, dt) => (s.d = (s.d || 0) + g.player.speed * dt) / 90 },
  { id: 'brake', n: 1, car: 1, title: 'Brake', when: (g) => !!g.player.vehicle, caps: [`<div>${cap('KeyS')}</div>`, pad('LT / L2')], on: ['brake'], text: ['{S} slows you down. Keep holding it to go backwards.', 'The left trigger slows you down. Keep holding it to go backwards.', '<b>Brake</b> slows you down. Keep holding it to go backwards.'], done: (g, i, s, dt) => { if (i.brake > 0.2) s.b = (s.b || 0) + dt; return (s.b || 0) / 0.9; } },
  { id: 'hand', n: 1, car: 1, title: 'Handbrake', when: (g) => !!g.player.vehicle && g.player.speed > 6, caps: [`<div>${cap('Space')}</div>`, pad('A / ✕')], on: ['hand'], text: ['Turn, and tap {Space} to swing the back of the car round.', 'Turn, and tap {A / ✕} to swing the back of the car round.', 'Turn, and tap <b>Drift</b> to swing the back of the car round.'], done: (g, i, s, dt) => { if (i.hand) s.b = (s.b || 0) + dt; return (s.b || 0) / 0.3; }, soft: 25 },
  { id: 'radio', n: 1, car: 1, title: 'Change the radio', when: (g) => !!g.player.vehicle, caps: [`<div>${cap('KeyQ')}</div>`, pad('D-pad right')], on: ['radio'], text: ['{Q} finds another station. It only plays while you are in a vehicle.', 'Right on the D-pad finds another station. It only plays while you are in a vehicle.', '<b>Radio</b> finds another station. It only plays while you are in a vehicle.'], done: (g, i, s) => (s.r = s.r || i.radio ? 1 : 0), soft: 20 },
  { id: 'out', n: 1, car: 1, title: 'Get out', when: (g) => !!g.player.vehicle && g.player.speed < 4, caps: [`<div>${cap('KeyF')}</div>`, pad('Y / △')], on: ['enter'], text: ['Stop, then press {F}.', 'Stop, then press {Y / △}.', 'Stop, then tap <b>Exit</b>.'], done: (g) => (g.player.vehicle ? 0 : 1), after: 1 },
  { id: 'bike', title: 'On two wheels', when: (g) => !!g.player.vehicle?.spec.bike, info: 10, text: ['Bikes stop and turn faster than cars, but hit something hard and you come off.'] },
  // ---- on foot
  { id: 'look', n: 1, foot: 1, title: 'Look around', when: (g) => !g.player.vehicle, caps: [mouse('move'), pad('Right stick')], ghost: 'look', text: ['Move the mouse. If nothing happens, click the game first.', 'Push the right stick.', 'Drag a finger across the right side of the screen.'], done: (g, i, s) => (s.a = (s.a || 0) + Math.abs(i.lx) + Math.abs(i.ly)) / 2.4 },
  { id: 'walk', n: 1, foot: 1, title: 'Walk', when: (g) => !g.player.vehicle && !g.player.swimming, caps: [WASD, pad('Left stick')], ghost: 'move', text: ['Use {W} {A} {S} {D}. You go the way you are looking.', 'Push the left stick. You go the way you are looking.', 'Put a finger on the left side of the screen and drag. You go the way you are looking.'], done: (g, i, s, dt) => (s.d = (s.d || 0) + g.player.speed * dt) / 6 },
  { id: 'run', n: 1, foot: 1, title: 'Run', when: (g) => !g.player.vehicle && !g.player.swimming, caps: [`<div>${cap('ShiftLeft', 'Shift')}</div>`, pad('A / ✕')], on: ['sprint'], text: ['Hold {Shift} while you walk. The thin orange line on the dial is your breath.', 'Hold {A / ✕} while you walk. The thin orange line on the dial is your breath.', 'Tap <b>Run</b> to switch running on and off, or push the stick right to its edge.'], done: (g, i, s, dt) => { if (i.sprint && g.player.speed > 3.4) s.t = (s.t || 0) + dt; return (s.t || 0) / 1.4; } },
  { id: 'jump', n: 1, foot: 1, title: 'Jump', when: (g) => !g.player.vehicle && !g.player.swimming, caps: [`<div>${cap('Space')}</div>`, pad('X / □')], on: ['jump'], text: ['Press {Space}.', 'Press {X / □}.', 'Tap <b>Jump</b>.'], done: (g, i, s) => (s.j = s.j || i.jump ? 1 : 0), soft: 20 },
  { id: 'way', n: 1, foot: 1, title: 'Follow the orange line', when: (g) => !g.player.vehicle && !!g.hud.gps, on: ['#dial'], info: 9, text: ['The dial shows the streets around you. The orange line leads to your next job, and coloured dots are places to visit.'] },
  { id: 'car', n: 1, foot: 1, title: 'Get in a car', when: (g) => !g.player.vehicle && !!near(g), caps: [`<div>${cap('KeyF')}</div>`, pad('Y / △')], on: ['enter'], text: ['Walk up to the car and press {F}. It works on almost anything with wheels.', 'Walk up to the car and press {Y / △}. It works on almost anything with wheels.', 'Walk up to the car and tap <b>Car</b>. It works on almost anything with wheels.'], done: (g) => (g.player.vehicle ? 1 : 0), after: 1 },
  { id: 'use', foot: 1, title: 'Talk, buy and use things', when: (g) => !g.player.vehicle && /\{use\}/.test(g.hud.pr || ''), caps: [`<div>${cap('KeyE')}</div>`, pad('D-pad down')], on: ['use'], text: ['When words appear low on the screen, press {E} to do what they say.', 'When words appear low on the screen, press down on the D-pad to do what they say.', 'When words appear low on the screen, tap <b>Use</b> to do what they say.'], done: (g, i, s) => (s.u = s.u || i.use ? 1 : 0), after: 1 },
  { id: 'crouch', foot: 1, title: 'Keep low', want: 1, when: (g) => !g.player.vehicle, caps: [`<div>${cap('KeyC')}</div>`, pad('R3')], on: ['crouch'], text: ['{C} crouches. People are slower to notice you, and one punch from behind finishes a man who has not.', 'Click the right stick to crouch. People are slower to notice you, and one punch from behind finishes a man who has not.', '<b>Duck</b> makes you harder to notice, and one punch from behind finishes a man who has not seen you.'], done: (g, i, s) => (s.c = s.c || g.player.crouched ? 1 : 0), soft: 25 },
  // ---- once the town is yours
  { id: 'map', free: 1, title: 'Open the chart', when: () => true, caps: [`<div>${cap('KeyM')}</div>`, pad('D-pad up')], on: ['#tmap'], text: ['{M} opens the chart. Click anywhere on it and the orange line will take you there.', 'Up on the D-pad opens the chart, with everything there is to do.', '<b>Map</b> opens the chart. Tap anywhere on it and the orange line will take you there.'], done: (g, i, s) => (s.m = s.m || i.map ? 1 : 0), after: 1, soft: 30 },
  { id: 'phone', free: 1, foot: 1, title: 'Your phone', when: (g) => !g.player.vehicle, caps: [`<div>${cap('KeyT')}</div>`, pad('D-pad left')], on: ['phone'], text: ['{T} takes it out and puts it away. With it out, {E} rings somebody, such as a cab.', 'Left on the D-pad takes it out and puts it away.', '<b>Phone</b> takes it out and puts it away. With it out, <b>Use</b> rings somebody, such as a cab.'], done: (g, i, s) => (s.p = s.p || i.phone ? 1 : 0), soft: 25 },
  { id: 'free', free: 1, title: 'That’s the lot', when: () => true, info: 11, text: ['The game saves by itself. Races, fares, deliveries and shops are on the chart. You can switch this tutorial back on in Settings.'] },
];
const BASICS = LESSONS.filter((l) => l.n);

export class Tutorial {
  constructor(g) {
    this.g = g; this.el = $('#tut'); this.cur = null; this.gap = 1.4; this.want = new Set(); this.lit = []; this.held = 0; this.sig = '';
    this.el.querySelector('[data-a=skip]').addEventListener('click', () => this.skip()); this.el.querySelector('[data-a=off]').addEventListener('click', () => this.off()); g.bus.on('inputMode', () => this.cur && this.paint());
  }
  get on() { return !!this.g.settings.tutorial; }
  known(id) { return this.g.settings.learned.includes(id); }
  /** Start from the first lesson. */
  begin() { const S = this.g.settings; S.tutorial = true; S.learned = []; this.want.clear(); this.close(); this.gap = 1.2; this.g.saveSettings(); }
  off(say = true) { this.g.settings.tutorial = false; this.close(); this.g.saveSettings(); if (say) this.g.hud.toast('Tutorial off', '', 'Turn it back on in Settings'); }
  /** The story asks for a lesson. True if the tutorial will show it, so that the usual hint can stay away. */
  covers(id) { if (!this.on) return false; if (!LESSONS.some((l) => l.id === id)) return false; this.want.add(id); return true; }
  learn(id) { const L = this.g.settings.learned; if (!L.includes(id)) L.push(id); this.g.saveSettings(); }
  skip() { if (!this.cur) return; this.learn(this.cur.id); this.g.audio?.ui('move'); this.close(); this.gap = 0.5; }
  close() { document.body.classList.remove('lesson'); this.cur = null; this.ok = 0; this.el.hidden = true; this.el.className = ''; this.sig = ''; this.light([]); }
  light(on, ghost = null) { for (const e of this.lit) e.classList.remove('teach'); this.lit = on.map((q) => $(/^[#.]/.test(q) ? q : `#touch .${this.g.player?.vehicle ? 'tcar' : 'tfoot'} [data-b=${q}]`)).filter(Boolean); for (const e of this.lit) e.classList.add('teach'); const h = $('#ghost'); h.hidden = !ghost || this.g.input.mode !== 'touch'; h.className = ghost || ''; }
  /** What to teach now, if anything. */
  pick() {
    const g = this.g, p = g.player, free = !g.missions.active && !g.police.stars, basics = BASICS.every((l) => l.soft || this.known(l.id)); for (const l of LESSONS) { if (this.known(l.id) || (l.want && !this.want.has(l.id)) || (l.free && !(free && basics)) || (l.car && !p.vehicle) || (l.foot && p.vehicle)) continue; if (g.police.stars && !l.now && !l.car) continue; let yes = false; try { yes = l.when(g); } catch { yes = false; } if (yes) return l; } return null;
  }
  paint() {
    const l = this.cur, g = this.g, m = g.input.mode === 'mouse' ? 0 : g.input.mode === 'pad' ? 1 : 2, e = this.el, i = BASICS.indexOf(l), text = l.text[m] ?? l.text[0]; e.querySelector('.caps').innerHTML = l.caps?.[m] || ''; e.querySelector('small').textContent = i >= 0 ? `Tutorial, ${BASICS.filter((b) => this.known(b.id) || b === l).length} of ${BASICS.length}` : 'Tutorial'; e.querySelector('.say>b').textContent = l.title; e.querySelector('p').innerHTML = text.replace(/\{([^}]+)\}/g, '<kbd>$1</kbd>');
    e.querySelector('[data-a=skip]').innerHTML = `${l.info ? 'Got it' : 'Skip'}${m === 0 ? ' <kbd>N</kbd>' : ''}`; e.querySelector('[data-a=off]').innerHTML = `Turn off${m === 0 ? ' <kbd>Hold N</kbd>' : m === 1 ? ' <kbd>Hold View</kbd>' : ''}<u></u>`; e.classList.toggle('info', !!l.info); this.light(l.on || [], l.ghost); this.car = !!g.player.vehicle;
  }
  show(l) { this.cur = l; this.t = 0; this.s = {}; this.ok = 0; this.el.className = ''; this.el.hidden = false; document.body.classList.add('lesson'); void this.el.offsetWidth; this.paint(); }
  update(dt, inp) {
    const g = this.g; if (!this.on) { if (this.cur) this.close(); return; } if (g.cutscene || g.respawning || g.player.dead || g.hold || g.calling && !this.cur) { if (!this.el.hidden) { this.el.hidden = true; document.body.classList.remove('lesson'); this.light([]); this.away = true; } return; }
    if (this.away) { this.away = false; if (this.cur) { this.el.hidden = false; document.body.classList.add('lesson'); this.paint(); } }
    // N: a tap skips this step, holding it switches the tutorial off. On a controller, hold the View button
    const k = g.input.k.has('KeyN') || (g.input.mode === 'pad' && inp.viewHeld); if (this.cur) { if (k) { this.held += dt; this.el.querySelector('.act u').style.width = sat(this.held / 0.9) * 100 + '%'; if (this.held > 0.9) { this.held = -99; return this.off(); } } else { if (this.held > 0 && this.held < 0.45 && g.input.mode !== 'pad') { this.held = 0; return this.skip(); } if (this.held) this.el.querySelector('.act u').style.width = 0; this.held = 0; } } else if (!k) this.held = 0;
    if (!this.cur) { this.gap -= dt; if (this.gap > 0) return; this.gap = 0.3; const l = this.pick(); if (l) this.show(l); return; }
    const l = this.cur; this.t += dt; if (this.ok) { this.ok -= dt; if (this.ok <= 0) { this.close(); this.gap = 0.35; } return; }
    if (g.input.mode === 'mouse') for (const c of this.el.querySelectorAll('.cap[data-c]')) c.classList.toggle('on', g.input.k.has(c.dataset.c) || (c.dataset.c === 'ShiftLeft' && g.input.k.has('ShiftRight'))); if (this.car !== !!g.player.vehicle) this.paint();
    let v = l.done ? sat(l.done(g, inp, this.s, dt)) : 0; if (l.info) v = Math.max(v, this.t / l.info); this.el.querySelector('.say u').style.width = sat(v) * 100 + '%';
    if (v >= 1 && this.t > (l.info ? 0 : 0.7)) { this.learn(l.id); this.el.classList.add('ok'); this.light([]); this.ok = l.info ? 0.05 : 1; if (!l.info) g.audio?.ui('check'); return; }
    if (l.soft && this.t > l.soft) { this.learn(l.id); this.close(); this.gap = 0.6; return; }
    // the moment has passed, or something more pressing has come up: put this one away and come back to it
    this.chk = (this.chk || 0) - dt; if (this.chk < 0) { this.chk = 0.4; let still = true; try { still = l.when(g); } catch { still = false; } if (!l.info && (!still || (l.car && !g.player.vehicle) || (l.foot && g.player.vehicle)) && !(l.after && l.done(g, inp, this.s, 0) >= 1)) { if (this.t > 0.6) { this.close(); this.gap = 0.5; } return; } if (!l.now) { const q = this.pick(); if (q?.now) { this.close(); this.show(q); } } }
  }
}

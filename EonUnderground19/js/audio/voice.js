// Everything people say. Each line was recorded once and comes with the list of sounds in it, which the speaker's lips follow.
import { clamp, pick, rand } from '../core/util.js';
import { lips } from '../entities/face.js';

/** The look on someone's face while they say a line. */
export const MOODS = { calm: {}, warm: { smile: 0.42, browUp: 0.18 }, smug: { smile: 0.36, squint: 0.3, browUp: 0.22 }, dry: { smile: 0.1, browDown: 0.14, squint: 0.18 }, stern: { browDown: 0.55, frown: 0.14 }, menace: { browDown: 0.7, squint: 0.45, smile: 0.08 }, angry: { browDown: 0.95, squint: 0.35 }, worry: { browUp: 0.8, frown: 0.32 }, sad: { browUp: 0.55, frown: 0.5, squint: 0.2 }, fear: { browUp: 1, frown: 0.4 } };
const THUG = { thug1: 't1', thug2: 't2', thug3: 't3', thug4: 't1' }, COP = { cop1: 'c1', cop2: 'c3', cop3: 'c2', swat: 'c1' };
/** Which of the recorded voices a passer-by has: men and women, young and old, and always the same one for the same person. */
export function voiceOf(a) { if (a.voiceId) return a.voiceId; const L = a.person?.look || {}, m = L.model || ''; return (a.voiceId = THUG[m] || COP[m] || (/old/.test(m) ? (L.g === 'f' ? 'f3' : 'm3') : (L.g === 'f' ? 'f' : 'm') + (Math.random() < 0.5 ? 1 : 2))); }

/** Shouts that may break in on somebody else. */
const URGENT = new Set(['scared', 'hurt', 'down', 'spot', 'robbed', 'heldup', 'mycar', 'chase', 'plead', 'help', 'fire', 'water', 'room', 'lift', 'medic']);
class Line {
  constructor(V, clip) { this.V = V; this.clip = clip; this.d = clip?.d || 0; this.gt = V.g.time; this.at = null; this.dead = false; }
  /** Seconds into the line: from the sound itself while it can be heard, from the game's clock when it cannot. */
  now() { const c = this.V.A.c; if (this.held != null) return this.held; if (this.at == null && this.due) { const w = this.V.g.time - this.gt; if (w < 1) return -0.15; this.due = false; this.gt += w; } return this.at != null ? c.currentTime - this.at - (c.outputLatency || c.baseLatency || 0) : this.V.g.time - this.gt; }
  stopSrc() { try { this.src.stop(); } catch { /* it had already ended */ } }
  get over() { return this.dead || this.now() > this.d; }
  stop(fade = 0.05) { if (this.dead) return; this.dead = true; const t = this.V.A.c?.currentTime; if (this.src) { try { this.g.gain.setTargetAtTime(0, t, fade / 3); this.src.stop(t + fade * 2); } catch { /* it had already ended */ } } if (this.person?.speech?.line === this) this.person.hushFace(); }
}

export class Voices {
  constructor(A) { this.A = A; this.g = A.g; this.story = new Pack('assets/voice/story.pak'); this.street = new Pack('assets/voice/street.pak'); this.indoors = new Pack('assets/voice/indoors.pak'); this.live = []; this.heard = {}; this.load = this.story.load().then(() => this.street.load()).then(() => this.indoors.load()).then(() => { this.kinds = null; }); }
  get on() { return this.g.settings.voices !== false; }
  find(who, text) { return this.story.clips.get(`${who}|${text}`); }
  /** A random line of a kind in someone's voice, not one they said a moment ago. */
  any(id, kind) { this.kinds ??= (() => { const m = new Map(); for (const k of [...this.street.clips.keys(), ...this.indoors.clips.keys()]) { const [a, b] = k.split('|'), q = a + '|' + b; (m.get(q) || m.set(q, []).get(q)).push(k); } return m; })(); const L = this.kinds.get(id + '|' + kind); if (!L) return null; const fresh = L.filter((k) => !(this.g.time - (this.heard[k.split('|')[2]] ?? -99) < 45)); const k = pick(fresh.length ? fresh : L); this.heard[k.split('|')[2]] = this.g.time; return this.street.clips.get(k) || this.indoors.clips.get(k); }
  /** Get the next lines ready so that there is no pause before them. */
  ready(list) { if (this.A.ready) for (const c of list) if (c) void this.story.sound(c, this.A.c); }
  /**
   * Say a clip. who: the person whose mouth moves; pos: where it comes from (none: in your ear).
   * how: 'phone' | 'radio' | 'mega' for a line heard through something; flat: keep it in the middle, for scenes.
   */
  play(clip, { person = null, pos = null, how = null, vol = 1, ref = 7, flat = false } = {}) {
    const L = new Line(this, clip); if (!clip) return L; L.person = person; if (person) { const force = (clip.x ? 1.18 : 1) * (how === 'mega' ? 1.1 : 1); person.speak(lips(clip.v), () => L.now(), force); person.speech.line = L; person.mood = MOODS[clip.m] || MOODS.calm; }
    const A = this.A; if (!A.ready || !this.on || A.c.state !== 'running') return L; this.live.push(L); L.pos = pos; L.ref = ref; L.vol = vol; L.flat = flat; L.how = how; L.loud = vol * (pos && !flat && how !== 'phone' ? Math.min(1, A.at(pos, ref).v * 1.25) : 1); L.story = !!(this.g.missions?.speaking || this.g.cutscene); const pack = this.story.clips.get(clip.k) === clip ? this.story : this.indoors.clips.get(clip.k) === clip ? this.indoors : this.street, asked = A.c.currentTime;
    const go = (buf) => { if (!buf || L.dead) { L.due = false; return; } const c = A.c, t = c.currentTime + 0.01; if (t - asked > 1.2) return L.stop(); const s = c.createBufferSource(); s.buffer = buf; const g = (L.g = c.createGain()), p = (L.pan = c.createStereoPanner()); let n = s; const add = (x) => { L.first ??= x; n.connect(x); n = x; return x; }, eq = (type, f, q = 0.7, gain = 0) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = gain; return add(b); };
      if (how) { const [lo, hi, dr] = { phone: [330, 3400, 1.7], radio: [520, 2700, 3.4], mega: [480, 3900, 3], door: [90, 620, 1.1] }[how]; eq('highpass', lo); eq('highpass', lo); eq('lowpass', hi); eq('peaking', how === 'phone' ? 1700 : how === 'door' ? 240 : 1500, 1, how === 'phone' || how === 'door' ? 3 : 6); const w = c.createWaveShaper(), cv = new Float32Array(513); for (let i = 0; i < 513; i++) { const x = i / 256 - 1; cv[i] = Math.tanh(x * dr * 1.6) / Math.tanh(dr * 1.6) * (how === 'phone' ? 0.8 : 0.62); } w.curve = cv; add(w); eq('lowpass', hi); } else L.air = eq('lowpass', 16000, 0.4);
      n.connect(g); g.connect(p); p.connect(A.speech); L.send = c.createGain(); p.connect(L.send); L.send.connect(A.verb2); L.src = s; L.at = t; this.place(L, true); s.start(t, clip.lead || 0); s.onended = () => { L.ended = true; }; if (how === 'radio') { A.squelch(0, L.pos); L.tail = true; } };
    L.due = true; if (clip.a) go(clip.a); else pack.sound(clip, A.c).then(go); return L;
  }
  /** Follow the speaker: louder when near, to the side they are on, duller and more echo when far. */
  place(L, snap = false) { const A = this.A, t = A.c.currentTime, set = (p, v) => (snap ? p.setValueAtTime(v, t) : p.setTargetAtTime(v, t, 0.06)); const own = !L.pos || L.how === 'phone', a = own ? { v: 1, pan: 0, d: 0 } : A.at(L.pos, L.ref); L.loud = L.vol * (L.flat ? 1 : Math.min(1, a.v * 1.25)); set(L.g.gain, L.loud); set(L.pan.pan, clamp(a.pan * (L.flat ? 0.3 : 0.9), -0.85, 0.85)); set(L.send.gain, own ? (L.how ? 0.0 : 0.05) : (L.how === 'mega' ? 0.5 : 0.07) + a.d * 0.008); if (L.air) set(L.air.frequency, L.flat ? 15000 : Math.max(1400, 15000 / (1 + a.d / 16))); }
  update() { const A = this.A; for (let i = this.live.length - 1; i >= 0; i--) { const L = this.live[i]; if (L.dead || L.ended || (L.at == null && this.g.time - L.gt > 3)) { if (L.tail && !L.dead) A.squelch(0, L.pos); this.live.splice(i, 1); continue; } if (L.g) this.place(L); } }
  /** Is somebody near enough to hear already speaking? One voice at a time, or nobody can be followed. */
  talking(v = 0.2) { return !!this.g.cutscene || !!this.g.missions?.speaking || this.live.some((L) => !L.over && L.loud > v); }
  /** Everybody else stops for a line that matters. */
  makeWay() { for (const L of this.live) if (!L.story) L.stop(0.18); this.q = []; }
  hush() { for (const L of this.live) L.stop(0.08); this.live = []; }
  /** Stop in the middle of a sentence when the game is paused, and pick it up from there afterwards. */
  hold() { for (const L of this.live) if (L.src && !L.over) { L.held = Math.max(0, L.now()); L.src.onended = null; L.stopSrc(); } }
  release() { const c = this.A.c; for (const L of this.live) if (L.held != null && !L.dead) { const s = c.createBufferSource(); s.buffer = L.clip.a; s.connect(L.first); const t = c.currentTime + 0.03; s.start(t, (L.clip.lead || 0) + L.held); L.at = t - L.held; L.src = s; L.held = null; s.onended = () => { L.ended = true; }; } }
  /** A new game starts its clock again. */
  reset() { this.hush(); this.heard = {}; this.lastT = this.calT = -99; this.q = []; }

  // ---- people in the street --------------------------------------------------------------------------
  /** Someone says something of a kind if they are near enough to hear and nobody else is talking over them. */
  bark(a, kind, { far = 26, gap = 2.2, how = null, chance = 1, text = true, vol = 1 } = {}) {
    const g = this.g, id = voiceOf(a), d = a.camD ?? g.camera.position.distanceTo(a.pos); if (g.cutscene || a.dead || d > far || Math.random() > chance || g.time - (this.lastT ?? -9) < gap || g.time - (a.saidT ?? -9) < (gap ? 3.5 : (a.saidD || 0) + 0.15) /* an answer does not wait, but nobody talks over himself */ || (gap && (URGENT.has(kind) ? this.live.filter((l) => !l.over && l.loud > 0.2).length > 1 : this.talking()))) return null; const c = this.any(id, kind); if (!c) return null; this.lastT = a.saidT = g.time; a.saidD = c.d; const L = this.play(c, { person: a.person, pos: a.pos, how, ref: c.x ? 13 : 7, vol }); if (text) g.hud.bark(a, c.k.split('|')[2], Math.max(1.6, c.d + 0.5)); return L;
  }
  /** The player says something under his breath. Not too often: a running commentary gets old. */
  cal(kind, { gap = 14, chance = 1, sub = true } = {}) { const g = this.g; if (g.cutscene || g.missions?.speaking || g.player.dead || Math.random() > chance || g.time - (this.calT ?? -99) < gap || (gap && this.talking(0.3))) return null; const c = this.any('cal', kind); if (!c) return null; this.calT = g.time; const L = this.play(c, { person: g.player.person, pos: null, vol: 0.95 }); if (sub) g.hud.sub('Cal', c.k.split('|')[2], c.d + 0.7); return L; }
  /** Whose police radio Cal could hear: the car he is sitting in, his own scanner, or an officer close by. None: he hears nothing. */
  nearRadio() { const g = this.g, p = g.player; if (p.vehicle?.cop || g.wardrobe?.own.has('scanner')) return { pos: null }; let b = null, bd = 20; for (const u of g.police.units) { if (u.dead || u.gone) continue; const d = u.pos.distanceTo(p.pos); if (d < bd) { bd = d; b = u; } } return b ? { pos: b.pos } : null; }
  /** Police control, coming out of whichever radio is nearest. Lines wait their turn, and are dropped if there is no turn to be had. */
  control(...kinds) {
    const g = this.g; this.q ??= []; if (!this.nearRadio() || this.q.length > 2) return; for (const k of kinds) this.q.push(k); if (this.qT) return; this.qT = true; const nap = (ms) => new Promise((r) => setTimeout(r, ms));
    const next = async () => { while (this.q.length) { for (let i = 0; i < 40 && this.talking(0.15); i++) await nap(120); const from = this.nearRadio(), k = this.q.shift(); if (!k || !from || this.talking(0.15) || g.state !== 'play') { this.q.length = 0; break; } const c = k.startsWith('at:') ? this.street.clips.get(`control|at|Last seen near ${k.slice(3)}.`) : this.any('control', k); if (!c || !this.on) continue; const L = this.play(c, { how: 'radio', vol: from.pos ? 0.75 : 0.4, pos: from.pos, ref: 4 }); while (!L.over && !L.ended && g.state !== 'menu') await nap(90); await nap(380); } this.qT = false; }; void next();
  }
}

// ---- Sound packs: many short recordings bundled into one file, with a list at the front saying where each one is
export class Pack {
  constructor(url) { this.url = url; this.clips = new Map(); this.groups = {}; this.last = {}; this.ok = false; }
  async load() {
    try {
      const r = await fetch(this.url + (globalThis.EON_BUILD || ''), { priority: 'low' }); if (!r.ok) throw new Error(r.status); const buf = await r.arrayBuffer(), n = new DataView(buf).getUint32(4, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))); this.buf = buf; this.base = 8 + n; this.groups = h.groups || {}; for (const k in h.clips) this.clips.set(k, { ...h.clips[k], k }); this.ok = true;
    } catch (e) { console.warn(`Sound pack ${this.url} is missing, carrying on without it.`, e); }
    return this;
  }
  /** Decoded sound for a clip, kept for next time. */
  async sound(c, ctx) {
    if (c.a) return c.a; return (c.p ??= new Promise((yes) => { const data = this.buf.slice(this.base + c.o, this.base + c.o + c.l); const done = (a) => { c.a = a; c.p = null; if (a && !c.loop) c.lead = lead(a, c.m0); yes(a); }; const p = ctx.decodeAudioData(data, done, () => done(null)); p?.catch?.(() => done(null)); }));
  }
  /** One of a family of similar sounds, never the same one twice running. */
  any(name) { const n = this.groups[name]; if (!n) return null; let i = Math.floor(rand(0, n)); if (n > 1 && i === this.last[name]) i = (i + 1) % n; this.last[name] = i; return this.clips.get(name + i); }
}
/** Browsers add a few hundredths of a second of silence when they unpack an mp3, and not all the same amount. Find it, so that lips and sound start together. */
function lead(a, m0 = 0) { const d = a.getChannelData(0); let m = 0; for (let i = 0; i < d.length; i++) { const x = Math.abs(d[i]); if (x > m) m = x; } const t = m * 0.08; let i = 0; while (i < d.length && Math.abs(d[i]) <= t) i++; return Math.min(0.2, Math.max(0, i / a.sampleRate - m0)); }

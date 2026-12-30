// The dial: Eon Radio plays your own .mp3 files (the lists are just below); the other four stations are
// original generative music, composed live with a small sequencer.
import { rand, pick } from '../core/util.js';

// ==== tracks ============================================================
// The music you supply. Put the .mp3 files in the music folder (or right beside index.html).
// Anything missing is skipped: the title falls back to the built-in synth and the station drops off the dial.
export const THEME = ['EonUnderground2.mp3'];
export const SONGS = [['EonRadio1.mp3'], ['EonRadio2.mp3'], ['EonRadio3.mp3'], ['EonRadio4.mp3']];
export const SPEECH = [['EonRadioSpeech1.mp3'], ['EonRadioSpeech2.mp3'], ['EonRadioSpeech3.mp3', 'EonRadioSpeech3mp3']]; // the second spelling is there in case the dot is missing
const FOLDERS = ['music/', ''];

/** The first address that answers for a list of possible names, or null. */
async function find(names) { for (const n of names) for (const f of FOLDERS) { try { const r = await fetch(f + n, { method: 'HEAD' }); if (r.ok && !/text\/html/.test(r.headers.get('content-type') || '')) return f + n; } catch { /* offline or blocked: treat as missing */ } } return null; }
let found = null;
export const tracks = () => (found ??= Promise.all([find(THEME), Promise.all(SONGS.map(find)), Promise.all(SPEECH.map(find))]).then(([theme, songs, speech]) => ({ theme, songs: songs.filter(Boolean), speech: speech.filter(Boolean) })));

/** One streaming player that fades in and out. */
class Deck {
  constructor(c, out, loop = false) { this.c = c; this.el = new Audio(); this.el.preload = 'auto'; this.el.loop = loop; this.g = c.createGain(); this.g.gain.value = 0; c.createMediaElementSource(this.el).connect(this.g); this.g.connect(out); this.want = false; }
  load(url) { if (this.url !== url) { this.url = url; this.el.src = url; } }
  play(fade = 0.4, at = null) { this.want = true; clearTimeout(this.t); if (at != null) { const go = () => { try { this.el.currentTime = Math.min(at, Math.max(0, (this.el.duration || at) - 1)); } catch { /* not seekable yet */ } }; this.el.readyState ? go() : this.el.addEventListener('loadedmetadata', go, { once: true }); } this.g.gain.setTargetAtTime(1, this.c.currentTime, fade); return this.el.play()?.catch(() => {}); }
  stop(fade = 0.25) { this.want = false; this.g.gain.setTargetAtTime(0, this.c.currentTime, fade); clearTimeout(this.t); this.t = setTimeout(() => { if (!this.want) this.el.pause(); }, fade * 5000); }
  /** Browsers refuse to start sound before the first tap or key press, so callers retry. */
  nudge() { if (this.want && this.el.paused && !this.el.ended && this.c.state === 'running') this.el.play()?.catch(() => {}); }
}

/** Title music. */
export class Theme {
  constructor(a) { this.d = new Deck(a.c, a.music, true); this.ok = null; tracks().then((t) => { this.ok = !!t.theme; if (t.theme) this.d.load(t.theme); if (this.on) this.set(true); this.ready?.(this.ok); }); }
  set(on, fade = 0.45) { this.on = on; if (!this.ok) return; on ? this.d.play(0.7) : this.d.stop(fade); }
}

/** Eon Radio: a song, a bit of chat, another song. It carries on while you are out of the car, like a real station. */
export class Station {
  constructor(a) { this.d = new Deck(a.c, a.music); this.d.el.addEventListener('ended', () => this.on && this.next()); this.d.el.addEventListener('error', () => { if (this.on && this.d.url) setTimeout(() => this.on && this.next(), 400); }); this.i = -1; this.list = []; this.ok = null; tracks().then((t) => { this.t = t; this.ok = t.songs.length > 0; this.ready?.(this.ok); }); }
  /** Lines up all the songs in a fresh order with a speech clip after each. */
  queue() { const s = [...this.t.songs]; for (let i = s.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [s[i], s[j]] = [s[j], s[i]]; } if (s.length > 1 && s[0] === this.last) s.push(s.shift()); this.last = s[s.length - 1]; this.n ??= 0; this.list = []; for (const u of s) { this.list.push(u); if (this.t.speech.length) this.list.push(this.t.speech[this.n++ % this.t.speech.length]); } this.i = 0; }
  next(at = null) { if (++this.i >= this.list.length) this.queue(); this.d.load(this.list[this.i]); this.d.play(0.05, at ?? 0); }
  play() { if (!this.ok) return; this.on = true; if (this.i < 0 || !this.list.length) { this.queue(); this.d.load(this.list[0]); this.d.play(0.3, 0); return; } const gone = (performance.now() - (this.left || performance.now())) / 1000, el = this.d.el, dur = el.duration || 0, at = (this.at || 0) + gone; if (dur && at > dur - 2) return this.next(); this.d.play(0.3, at); }
  stop() { if (this.on) { this.left = performance.now(); this.at = this.d.el.currentTime; } this.on = false; this.d.stop(0.15); }
  /** What is on air now. */
  get now() { const u = this.list[this.i]; return u && this.on ? (this.t.speech.includes(u) ? 'on air' : `track ${this.t.songs.indexOf(u) + 1}`) : ''; }
}

// ==== radio ============================================================
const N = (m) => 440 * Math.pow(2, (m - 69) / 12);
export const STATIONS = [
  { name: 'Eon Radio', tag: 'the sound of the Underground', kind: 'mp3' },
  { name: 'Tidal FM 98.4', tag: 'night-drive synth', bpm: 104, kind: 'synth', prog: [[45, 0], [41, 1], [48, 1], [43, 1]] },
  { name: 'Breaker 92', tag: 'drum and bass from the docks', bpm: 172, kind: 'dnb', prog: [[38, 0], [38, 0], [34, 1], [36, 1]] },
  { name: 'Low Water Lounge', tag: 'dusty late-night beats', bpm: 78, kind: 'lofi', prog: [[50, 2], [43, 3], [48, 2], [45, 2]] },
  { name: 'Foghorn Rock', tag: 'loud, proud, slightly rusty', bpm: 138, kind: 'rock', prog: [[40, 0], [43, 1], [45, 1], [40, 0]] },
  { name: 'Radio off', off: true },
];
const CH = [[0, 3, 7, 10], [0, 4, 7, 11], [0, 3, 7, 10, 14], [0, 4, 7, 10, 14]];
export class Radio {
  constructor(a) { this.a = a; const c = a.c; this.bus = c.createGain(); this.bus.gain.value = 0; this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 14000; this.bus.connect(this.lp); this.lp.connect(a.music); const d = (this.delay = c.createDelay(1)); d.delayTime.value = 0.28; const f = c.createGain(); f.gain.value = 0.34; d.connect(f); f.connect(d); d.connect(this.bus); this.i = 0; this.step = 0; this.next = 0; this.on = false; this.st = STATIONS[0]; this.menu = false; this.live = new Station(a); this.title = new Theme(a); this.live.ready = (ok) => { if (!ok && this.i === 0) { this.i = 1; if (this.waiting) this.play(1); } else if (ok && this.waiting) this.play(0); }; this.title.ready = (ok) => { if (this.menu && !ok) this.synth(); }; }
  enter() { this.title.set(false, 0.12); this.menu = false; this.play(this.i); } leave() { if (!this.menu) this.stop(); }
  play(i) { if (STATIONS[i].kind === 'mp3' && this.live.ok === false) i++; this.i = i; this.st = STATIONS[i]; const t = this.a.c.currentTime; this.waiting = false; if (this.st.off) return this.stop(); if (this.st.kind === 'mp3') { this.on = false; this.bus.gain.setTargetAtTime(0, t, 0.15); if (this.live.ok) this.live.play(); else this.waiting = true; return; } this.live.stop(); this.on = true; this.step = Math.floor(rand(0, 4)) * 64; this.next = t + 0.12; this.seed = Math.floor(rand(0, 1e6)); this.bus.gain.setTargetAtTime(0.5, t, 0.25); this.delay.delayTime.value = (60 / this.st.bpm) * 0.75; }
  stop() { this.waiting = false; this.live.stop(); this.on = false; this.bus.gain.setTargetAtTime(0, this.a.c.currentTime, 0.2); }
  cycle() { this.play((this.i + 1) % STATIONS.length); return STATIONS[this.i]; }
  /** Built-in title music, used when the theme song is not there. */
  synth() { const keep = this.i; this.play(1); this.i = keep; }
  /** Title screen music on or off. */
  theme(on) { if (this.menu === on) return; this.menu = on; if (on) { this.stop(); this.title.set(true); if (this.title.ok === false) this.synth(); } else { this.title.set(false); if (!this.a.mine) this.stop(); } }
  r(n) { const x = Math.sin(this.seed * 0.013 + n * 78.233) * 43758.5453; return x - Math.floor(x); }
  /** One piece of music at a time, and only where it belongs: the theme on the title screen, the radio inside a vehicle. Checked every frame, so nothing can be left playing. */
  tidy() {
    const a = this.a, g = a.g, title = g.state === 'menu' && this.menu, car = g.state !== 'menu' && g.player?.vehicle ? 1 : 0; if (!title && this.title.d.want) this.title.set(false, 0.2); if (!title) this.menu = false; if (a.mine && !car) { a.mine = null; this.stop(); } if (!car && (this.live.on || this.live.d.want || (this.on && !title))) this.stop();
    if (this.on && (this.live.on || this.live.d.want)) this.live.stop(); if (title && this.title.d.want && (this.on || this.live.on)) this.stop();
  }
  update() { this.tidy(); this.title.d.nudge(); this.live.d.nudge(); if (!this.on) return; const c = this.a.c, spb = 60 / this.st.bpm / 4; if (this.next < c.currentTime - 0.2) this.next = c.currentTime + 0.05; while (this.next < c.currentTime + 0.22) { this.tick(this.next, spb); this.next += spb; this.step++; } }
  osc(t, type, f, dur, vol, { cut = 3000, cut1 = 600, q = 1, a = 0.005, det = 0, send = 0, bend = 1 } = {}) { const c = this.a.c, g = c.createGain(), fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = q; fl.frequency.setValueAtTime(cut, t); fl.frequency.exponentialRampToValueAtTime(Math.max(60, cut1), t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.setValueAtTime(vol, t + Math.max(a, dur * 0.55)); g.gain.exponentialRampToValueAtTime(0.0006, t + dur); for (const d of det ? [-det, det] : [0]) { const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f * bend, t); if (bend !== 1) o.frequency.exponentialRampToValueAtTime(f, t + 0.05); o.detune.value = d; o.connect(fl); o.start(t); o.stop(t + dur + 0.02); } fl.connect(g); g.connect(this.bus); if (send) { const s = c.createGain(); s.gain.value = send; g.connect(s); s.connect(this.delay); } }
  kick(t, v = 0.9) { const c = this.a.c, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.11); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.26); o.connect(g); g.connect(this.bus); o.start(t); o.stop(t + 0.28); }
  hit(t, dur, vol, type, f, q = 0.7) { const c = this.a.c, s = c.createBufferSource(); s.buffer = this.a.noise; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); s.connect(fl); fl.connect(g); g.connect(this.bus); s.start(t, Math.random()); s.stop(t + dur + 0.01); }
  tick(t, spb) {
    const k = this.st.kind, s = this.step % 16, bar = Math.floor(this.step / 16), sec = Math.floor(bar / 8) % 4, ch = this.st.prog[Math.floor(bar / (k === 'dnb' ? 2 : 1)) % 4], root = ch[0], ct = CH[ch[1]], full = sec > 0, r = (n) => this.r(this.step * 3 + n), scale = [0, 3, 5, 7, 10, 12, 15];
    if (k === 'synth') { if (s % 4 === 0 && (full || bar % 8 > 3)) this.kick(t, 0.75); if (s % 8 === 4 && full) { this.hit(t, 0.2, 0.32, 'bandpass', 1800); this.hit(t, 0.12, 0.2, 'highpass', 5000); } if (s % 2 === 0) this.hit(t, 0.035, s % 4 === 2 ? 0.13 : 0.06, 'highpass', 8500); if (s % 2 === 0) this.osc(t, 'sawtooth', N(root - 12 + (s % 8 === 6 ? 12 : 0)), spb * 1.8, 0.2, { cut: 900 + sec * 260, cut1: 220, q: 6 }); if (s === 0) for (const n of ct) this.osc(t, 'sawtooth', N(root + 12 + n), spb * 15.6, 0.032, { cut: 900, cut1: 1900, a: 0.35, det: 9 }); if (full) { const a = [0, 2, 1, 3, 2, 1, 3, 0][(this.step + bar) % 8]; this.osc(t, 'square', N(root + 24 + ct[a % ct.length]), spb * 1.1, 0.035, { cut: 2600, cut1: 700, send: 0.5 }); } if (sec > 1 && s % 4 === 0 && r(1) > 0.4) this.osc(t, 'sawtooth', N(root + 24 + ct[Math.floor(r(2) * ct.length)] + (r(3) > 0.8 ? 12 : 0)), spb * 3.6, 0.062, { cut: 3400, cut1: 1400, a: 0.03, det: 6, send: 0.6, bend: 0.97 }); }
    if (k === 'dnb') { const K = [0, 10], S = [4, 12]; if (K.includes(s)) this.kick(t, 0.95); if (S.includes(s)) { this.hit(t, 0.16, 0.5, 'bandpass', 1900); this.osc(t, 'triangle', 210, 0.11, 0.35, { cut: 2000, cut1: 300 }); } if ((s === 7 || s === 15) && r(1) > 0.45) this.hit(t, 0.07, 0.16, 'bandpass', 2300); this.hit(t, s % 4 === 2 ? 0.07 : 0.026, s % 2 ? 0.07 : 0.14, 'highpass', 9000); if (full && [0, 3, 6, 11, 14].includes(s)) this.osc(t, 'sawtooth', N(root - 12 + (r(4) > 0.75 ? 7 : 0)), spb * 2.6, 0.26, { cut: 500 + 1400 * r(5), cut1: 150, q: 8, det: 14 }); if (s === 0 && bar % 2 === 0) for (const n of ct) this.osc(t, 'triangle', N(root + 24 + n), spb * 30, 0.034, { cut: 700, cut1: 2400, a: 0.6, det: 7, send: 0.4 }); if (sec > 1 && s % 3 === 0 && r(6) > 0.5) this.osc(t, 'square', N(root + 36 + scale[Math.floor(r(7) * 5)]), spb * 1.4, 0.026, { cut: 3000, cut1: 900, send: 0.7 }); }
    if (k === 'lofi') { const sw = s % 2 ? spb * 0.28 : 0; t += sw; if (s === 0 || s === 7 || (s === 10 && r(1) > 0.4)) this.kick(t, 0.62); if (s === 4 || s === 12) { this.hit(t, 0.13, 0.26, 'bandpass', 1500, 0.9); } if (s % 2 === 0) this.hit(t, 0.03, 0.06 + r(2) * 0.05, 'highpass', 7600); if (s === 0 || (s === 10 && r(3) > 0.5)) for (const [i, n] of ct.entries()) this.osc(t + i * 0.014, 'triangle', N(root + 12 + n), spb * (s ? 5 : 9), 0.075, { cut: 1500, cut1: 420, a: 0.008, det: 5, send: 0.2 }); if (s === 0 || s === 6 || s === 11) this.osc(t, 'sine', N(root - 12 + (s === 11 ? 7 : 0)), spb * 4, 0.34, { cut: 500, cut1: 200 }); if (full && r(4) > 0.72) this.osc(t, 'sine', N(root + 24 + ct[Math.floor(r(5) * ct.length)]), spb * 3, 0.09, { cut: 3000, cut1: 1500, send: 0.55 }); if (s % 5 === 0) this.hit(t, 0.02, 0.014, 'highpass', 4000); }
    if (k === 'rock') { if ([0, 6, 8].includes(s) || (s === 14 && r(1) > 0.6)) this.kick(t, 0.85); if (s === 4 || s === 12) { this.hit(t, 0.19, 0.5, 'bandpass', 1500); this.hit(t, 0.1, 0.2, 'highpass', 4200); } if (s % 2 === 0) this.hit(t, sec > 1 ? 0.12 : 0.04, 0.12, 'highpass', 6800); if (s % 2 === 0) { const mute = s % 8 !== 0 && s % 8 !== 6; for (const n of [0, 7, 12]) this.osc(t, 'sawtooth', N(root + n), spb * (mute ? 1.2 : 3.4), mute ? 0.075 : 0.115, { cut: mute ? 900 : 2600, cut1: mute ? 400 : 1500, q: 2, det: 11 }); this.osc(t, 'square', N(root - 12), spb * 1.8, 0.15, { cut: 600, cut1: 260 }); } if (sec > 1 && s % 2 === 0 && r(2) > 0.35) this.osc(t, 'sawtooth', N(root + 24 + scale[Math.floor(r(3) * 6)]), spb * (r(4) > 0.7 ? 3.6 : 1.8), 0.068, { cut: 3800, cut1: 2000, det: 5, bend: r(5) > 0.6 ? 0.94 : 1, send: 0.35 }); }
    void pick;
  }
}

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

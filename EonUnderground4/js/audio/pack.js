// Sound packs: many short recordings bundled into one file, with a list at the front saying where each one is.
import { rand } from '../core/util.js';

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

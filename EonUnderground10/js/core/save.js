// Saving to this browser. Wrapped in try/catch so private windows still play.
const KEY = 'eon-underground-save-1', SET = 'eon-underground-settings-1';
const parse = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
// saves made while the game was called Eon Undertow still load
const read = (k) => parse(k) ?? parse(k.replace('underground', 'undertow'));
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
export const loadSave = () => read(KEY); export const hasSave = () => !!read(KEY); export const writeSave = (d) => write(KEY, d);
export const DEFAULTS = { quality: null, adaptive: true, master: 0.8, music: 0.55, sfx: 0.9, voice: 1, voices: true, sens: 1, invert: false, rumble: true, fov: 1 };
export const loadSettings = () => ({ ...DEFAULTS, ...(read(SET) || {}) }); export const writeSettings = (s) => write(SET, s);

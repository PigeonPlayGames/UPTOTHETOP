// Saving to this browser. Wrapped in try/catch so private windows still play.
const KEY = 'eon-undertow-save-1', SET = 'eon-undertow-settings-1';
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
export const loadSave = () => read(KEY); export const hasSave = () => !!read(KEY); export const writeSave = (d) => write(KEY, d);
export const DEFAULTS = { quality: null, adaptive: true, master: 0.8, music: 0.55, sfx: 0.9, voices: true, sens: 1, invert: false, rumble: true, fov: 1 };
export const loadSettings = () => ({ ...DEFAULTS, ...(read(SET) || {}) }); export const writeSettings = (s) => write(SET, s);

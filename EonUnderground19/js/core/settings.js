// Saves, settings and graphics presets. Everything stored in the browser is wrapped in try/catch, so private windows still play.
const KEY = 'eon-underground-save-1', SET = 'eon-underground-settings-1';
const parse = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
// saves made while the game was called Eon Undertow still load
const read = (k) => parse(k) ?? parse(k.replace('underground', 'undertow'));
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
export const loadSave = () => read(KEY); export const hasSave = () => !!read(KEY); export const writeSave = (d) => write(KEY, d);
/** tutorial: whether it is switched on; learned: the lessons already done, so none is shown twice. */
export const DEFAULTS = { quality: null, adaptive: true, master: 0.8, music: 0.55, sfx: 0.9, voice: 1, voices: true, sens: 1, invert: false, aimHelp: 'full', rumble: true, fov: 1, tutorial: false, learned: [] };
export const loadSettings = () => ({ ...DEFAULTS, learned: [], ...(read(SET) || {}) }); export const writeSettings = (s) => write(SET, s);

// ---- graphics
export const PRESETS = {
  low: { name: 'low', view: 520, haze: 1.9, low: true, tex: 128, scale: 0.75, msaa: 0, shadows: 1024, shadowDist: 90, ao: false, bloomMips: 4, propDist: 110, leaves: 12, traffic: 10, peds: 10, aniso: 2 },
  medium: { name: 'medium', view: 950, haze: 1.25, low: false, tex: 256, scale: 1.15, msaa: 2, shadows: 2048, shadowDist: 150, ao: false, bloomMips: 5, propDist: 150, leaves: 19, traffic: 16, peds: 18, aniso: 4 },
  high: { name: 'high', view: 9999, haze: 1, low: false, tex: 512, scale: 1.5, msaa: 4, shadows: 2560, shadowDist: 240, ao: true, bloomMips: 6, propDist: 190, leaves: 26, traffic: 22, peds: 26, aniso: 8 },
  ultra: { name: 'ultra', view: 9999, haze: 1, low: false, tex: 512, scale: 2, msaa: 4, shadows: 4096, shadowDist: 320, ao: true, bloomMips: 6, propDist: 240, leaves: 32, traffic: 28, peds: 34, aniso: 16 },
};
export function guessQuality() {
  const touch = matchMedia('(pointer: coarse)').matches; if (touch) return (navigator.hardwareConcurrency || 4) >= 8 ? 'medium' : 'low';
  try { const g = document.createElement('canvas').getContext('webgl2'), e = g.getExtension('WEBGL_debug_renderer_info'), n = e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''; if (/swiftshader|llvmpipe|basic render/i.test(n)) return 'low'; if (/rtx|radeon rx|apple m[1-9]|arc\(tm\) a/i.test(n)) return 'high'; if (/intel.*(uhd|hd graphics)/i.test(n)) return 'low'; } catch { /* keep default */ }
  return 'medium';
}

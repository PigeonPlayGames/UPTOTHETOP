// core/settings.js — player settings and localStorage save helpers
// Code moved verbatim from the single-file EonCity.html (former section 01_core)
import { IS_TOUCH } from './utils.js';

// ---------------------------------------------------------------- settings / storage
const settings = (() => {
  const s = { quality: IS_TOUCH ? 'low' : 'high', sens: 1, music: 0.7, sfx: 0.9, voice: true, invertY: false, vibe: true };
  try { Object.assign(s, JSON.parse(localStorage.getItem('eoncity_settings') || '{}')); } catch (e) { }
  return s;
})();
function saveSettings() { try { localStorage.setItem('eoncity_settings', JSON.stringify(settings)); } catch (e) { } }
function loadSave() { try { return JSON.parse(localStorage.getItem('eoncity_save_v1') || 'null'); } catch (e) { return null; } }
function writeSave(data) { try { localStorage.setItem('eoncity_save_v1', JSON.stringify(data)); return true; } catch (e) { return false; } }

export { saveSettings, settings };

// ui/settings-ui.js — settings screen
// Code moved verbatim from the single-file EonCity.html (former section 10_polish)
import { $ } from '../core/utils.js';
import { saveSettings, settings } from '../core/settings.js';
import { buzz } from '../core/input.js';
import { SFX } from '../audio/sfx.js';

// ---------------------------------------------------------------- settings chips (menu + pause)
function bindChips(attr, isOn, set) {
  const all = () => document.querySelectorAll(`[${attr}]`);
  const sync = () => all().forEach(c => c.classList.toggle('on', isOn(c.getAttribute(attr))));
  all().forEach(c => c.onclick = () => { set(c.getAttribute(attr)); saveSettings(); sync(); SFX.ui(); });
  sync(); return sync;
}
function wireSettings() {
  const openS = () => { $('settings').classList.remove('hidden'); SFX.ui(); };
  $('bSettings').onclick = openS; $('bPSettings').onclick = openS; $('bSetBack').onclick = () => { $('settings').classList.add('hidden'); SFX.ui(); };
  bindChips('data-sens', v => +v === settings.sens, v => settings.sens = +v);
  bindChips('data-inv', v => (v === '1') === !!settings.invertY, v => settings.invertY = v === '1');
  bindChips('data-vibe', v => (v === '1') === !!settings.vibe, v => { settings.vibe = v === '1'; if (settings.vibe) buzz(60); });
}

export { wireSettings };

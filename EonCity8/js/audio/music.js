// audio/music.js — main menu music (eoncity.mp3)
// Code moved verbatim from the single-file EonCity.html (former section 06_extras)
import { hooks, defineHooks } from '../core/hooks.js';
import { $, clamp } from '../core/utils.js';
import { settings } from '../core/settings.js';
import { game } from '../core/state.js';
// =====================================================================
//  EXTRAS — menu music, save slots, collectibles, full map & GPS,
//  side jobs (taxi / vigilante), garage, touch UI state
// =====================================================================

// ---------------------------------------------------------------- menu music (eoncity.mp3, next to this file)
const menuMusic = new Audio();
menuMusic.src = 'eoncity.mp3'; menuMusic.loop = true; menuMusic.preload = 'auto';
let musicOK = true, musicWaiting = false, musicFadeT = null;
menuMusic.addEventListener('error', () => { musicOK = false; $('soundHint').classList.add('hidden'); });
const menuMusicVol = () => clamp(settings.music, 0, 1) * 0.9;
function fadeAudio(el, to, ms, done) {
  clearInterval(musicFadeT);
  const from = el.volume, t0 = performance.now();
  musicFadeT = setInterval(() => {
    const k = Math.min(1, (performance.now() - t0) / ms);
    try { el.volume = clamp(from + (to - from) * k, 0, 1); } catch (e) { }
    if (k >= 1) { clearInterval(musicFadeT); if (done) done(); }
  }, 40);
}
function playMenuMusic() {
  if (!musicOK) return;
  if (settings.music <= 0) { menuMusic.pause(); return; }
  if (game.state !== 'loading' && game.state !== 'menu') return;
  if (!menuMusic.paused && !musicWaiting) { fadeAudio(menuMusic, menuMusicVol(), 600); return; }
  try { menuMusic.volume = 0; } catch (e) { }
  const ok = () => { musicWaiting = false; $('soundHint').classList.add('hidden'); if (game.state !== 'menu' && game.state !== 'loading') { menuMusic.pause(); return; } fadeAudio(menuMusic, menuMusicVol(), 1200); };
  const p = menuMusic.play();
  if (p && p.then) p.then(ok).catch(() => { musicWaiting = true; if (musicOK) $('soundHint').classList.remove('hidden'); });
  else ok();
}
function stopMenuMusic() { musicWaiting = false; $('soundHint').classList.add('hidden'); if (menuMusic.paused) return; fadeAudio(menuMusic, 0, 900, () => menuMusic.pause()); }
// browsers only allow sound after the first tap / click / key press — start the song then
['pointerdown', 'keydown', 'touchstart'].forEach(ev => addEventListener(ev, () => { if (musicWaiting) playMenuMusic(); }, { capture: true, passive: true }));
playMenuMusic();

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get menuMusic() { return menuMusic; }, get menuMusicVol() { return menuMusicVol; }, get playMenuMusic() { return playMenuMusic; }, get stopMenuMusic() { return stopMenuMusic; } });

export { menuMusic };

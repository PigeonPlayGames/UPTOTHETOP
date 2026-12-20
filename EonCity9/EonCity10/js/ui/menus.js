// ui/menus.js — pause/main menu, new game, fullscreen, menu wiring
// Code moved verbatim from the single-file EonCity.html (former section 05_game)
import { hooks, defineHooks } from '../core/hooks.js';
import { $, V3, clamp, dist2, fmtMoney } from '../core/utils.js';
import { saveSettings, settings } from '../core/settings.js';
import { game } from '../core/state.js';
import { applyQuality } from '../core/renderer.js';
import { lockPointer, setupTouch, touchMode } from '../core/input.js';
import { AC, initAudio, musicBus } from '../audio/audio-core.js';
import { SFX } from '../audio/sfx.js';
import { setEngine, setHorn, setSiren } from '../audio/engine.js';
import { radio, setRadio } from '../audio/radio.js';
import { LIMIT } from '../world/grid.js';
import { collideCircle, groundAt } from '../world/city.js';
import { Human } from '../entities/human.js';
import { CAR_TYPES } from '../data/vehicles.js';
import { Vehicle, _cp, vehicles } from '../entities/vehicle.js';
import { cam, enterVehicle, exitVehicle, freshInventory, freshStats, keyName, player } from '../gameplay/player.js';
import { peds } from '../gameplay/peds.js';
import { clearWanted } from '../gameplay/police.js';
import { hc, setVis, toast } from './hud.js';
import { POI } from '../gameplay/interactions.js';
import { endMission, mission } from '../gameplay/missions.js';

// ---------------------------------------------------------------- pause / menus
function pauseGame() {
  if (game.state !== 'play') return;
  game.state = 'pause'; setEngine(false); if (AC) setSiren(0); setHorn(false);
  const s = player.stats;
  $('statsList').innerHTML = [['Completion', hooks.completion() + '%'], ['Cash', fmtMoney(player.money)], ['Story', (player.story ? player.story.step : 0) + ' / ' + hooks.STORY.length], ['Jobs done', s.missions], ['Eon Chips', hooks.chipsGot() + ' / ' + hooks.CHIP_TOTAL], ['Stunt jumps', player.stunts.length + ' / ' + hooks.RAMPS.length], ['Businesses', hooks.bizOwned() + ' / ' + hooks.BIZ.length], ['Best jump', (s.bestJump || 0) + ' m'], ['Gang turf taken', hooks.GANG_IDS.filter(hooks.turfHeld).length + ' / ' + hooks.GANG_IDS.length], ['Tags sprayed', s.tags || 0], ['Taxi fares', s.fares || 0], ['Vigilante best', 'Level ' + (s.vigil || 0)], ['Cars taken', s.cars], ['Takedowns', s.kills], ['Cops dropped', s.cops], ['Distance', (s.dist / 1000).toFixed(1) + ' km'], ['Busted / flatlined', s.arrests + ' / ' + s.deaths]].map(([a, b]) => `<span>${a}</span><span>${b}</span>`).join('');
  document.querySelectorAll('[data-m]').forEach(c => c.classList.toggle('on', +c.dataset.m === settings.music));
  $('pause').classList.remove('hidden'); setVis('touchUI', false);
}
function resumeGame() { $('pause').classList.add('hidden'); $('controls').classList.add('hidden'); $('slots').classList.add('hidden'); $('settings').classList.add('hidden'); game.state = 'play'; if (touchMode) setVis('touchUI', true); lockPointer(); SFX.ui(); }
function showMenu() {
  game.state = 'menu';
  setVis('hud', false); setVis('touchUI', false);
  $('pause').classList.add('hidden');
  $('menu').classList.remove('hidden');
  const has = hooks.anySave();
  $('bContinue').style.display = has ? '' : 'none';
  $('bLoad').style.display = has ? '' : 'none';
  document.querySelectorAll('[data-q]').forEach(c => c.classList.toggle('on', c.dataset.q === settings.quality));
  document.querySelectorAll('[data-m]').forEach(c => c.classList.toggle('on', +c.dataset.m === settings.music));
  hooks.playMenuMusic();
  hooks.heliRemove(); hooks.resetWeather();
}
function newGame(save) {
  initAudio(); hooks.stopMenuMusic(); goFullscreen();
  if (mission) endMission(false, '', 0, true);
  if (player.car) { const v = player.car; player.car = null; v.driver = null; }
  if (player.plane) hooks.planeDetach(player.plane);
  player.para = null; if (hooks.chute) hooks.chute.visible = false;
  if (hooks.AP.built) hooks.AP.planes.forEach(hooks.resetPlane);
  setRadio(false); setSiren(0); hooks.heliRemove(); hooks.resetWeather();
  player.inv = save && save.inv ? save.inv : freshInventory();
  player.money = save ? save.money : 500; player.stats = Object.assign(freshStats(), save && save.stats || {});
  player.jobs = save && save.jobs || {}; player.weapon = save && save.weapon || 'fist'; player.armor = save && save.armor || 0;   // a new game starts empty-handed (the pistol is in the inventory)
  player.health = save && save.health ? clamp(save.health, 1, 100) : 100;
  player.dead = false; player.knockT = 0; player.reloadT = 0; player.vel.set(0, 0, 0);
  player.garage = save && Array.isArray(save.garage) ? save.garage.slice(0, 3) : [];
  hooks.setChips(save && save.chips || []);
  hooks.clearWaypoint();
  game.time = save && typeof save.time === 'number' ? save.time : 12;
  if (!player.human) player.human = new Human(hooks.PLAYER_LOOK);
  const h = player.human; h.fall = 0; h.body.rotation.set(0, 0, 0); h.body.position.y = 0; h.g.visible = true;
  const safe = POI.find(o => o.type === 'safe').pos;
  const spawn = new V3(safe.x, 0, safe.z - 3.5); let yaw = Math.PI;
  if (save && Array.isArray(save.pos)) { const sx = +save.pos[0] || 0, sz = +save.pos[1] || 0; if (hooks.isLand(sx, sz)) _cp.set(sx, 0, sz); else _cp.set(clamp(sx, -LIMIT + 2, LIMIT - 2), 0, clamp(sz, -LIMIT + 2, LIMIT - 2)); collideCircle(_cp, 1.2, 0.5); spawn.set(_cp.x, 0, _cp.z); yaw = +save.heading || 0; }
  spawn.y = groundAt(spawn.x, spawn.z);
  player.pos.copy(spawn); player.heading = yaw; cam.yaw = yaw; cam.pitch = -0.15; cam.lock = null;
  clearWanted(true);
  for (let i = vehicles.length - 1; i >= 0; i--) { const v = vehicles[i], d = dist2(v.pos.x, v.pos.z, spawn.x, spawn.z); if ((d < 15 * 15 && v.driver !== 'ai') || d < 7 * 7) v.dispose(); }
  for (let i = peds.length - 1; i >= 0; i--) if (peds[i].kind !== 'civ' && !peds[i].mission) peds[i].dispose();
  $('menu').classList.add('hidden'); $('pause').classList.add('hidden'); $('slots').classList.add('hidden');
  setVis('hud', true); setVis('touchUI', touchMode);
  game.state = 'play'; game.autoT = 0; lockPointer();
  if (save && save.car && CAR_TYPES[save.car.type]) { const v = new Vehicle(save.car.type, spawn.x, spawn.z, yaw, save.car.color); v.stolen = true; enterVehicle(v); }
  if (game.inClub) { game.inClub = false; document.body.classList.remove('inclub'); hooks.CLUB.group.visible = false; }
  radio.override = null; player.drunk = 0; player.drunkT = 0; hooks.CLUB.vip = false;
  setTimeout(hooks.spawnShowcase, 200);
  player.story = save && save.story ? Object.assign(hooks.freshStory(), save.story) : hooks.freshStory();
  player.msgs = save && Array.isArray(save.msgs) ? save.msgs : [];
  hooks.resetCityLife(save); if (hooks.resetCrowd) hooks.resetCrowd(); if (hooks.resetHeroLife) hooks.resetHeroLife();
  hooks.subQ.length = 0; hooks.setSubCur(null); setVis('sub', false);
  if (!save) hooks.playIntro(); else toast('Welcome back to <b>Eon City</b>.', 3);
}
function startTips() {
  {
    const tips = [
      `Keep an eye on your <b>phone</b> (${touchMode ? '✉ button' : 'TAB'}). People will text you with work.`,
      `Walk up to any car and press <b>${keyName('enter')}</b> to take it — whether or not it's yours.`,
      'Crimes near cops earn wanted stars. Break line of sight until the stars stop flashing.',
      `Open the <b>map</b> (${touchMode ? 'MAP button' : 'M'}) and tap a spot to set a GPS route.`,
      'Your <b>Safehouse</b> (cyan) is right here: save your game and park up to 3 cars in the garage.',
    ];
    tips.forEach((t, k) => setTimeout(() => { if (game.state === 'play') toast(t, 5.5); }, 1200 + k * 6500));
  }
}
function placeCarHud() { const ch = $('carHud'); if (touchMode) { if (ch.parentNode !== $('topRight')) $('topRight').appendChild(ch); } else if (ch.parentNode !== $('hud')) $('hud').appendChild(ch); }
function onTouchModeChange() {
  placeCarHud();
  if (game.state === 'play') setVis('touchUI', touchMode);
  checkRotate(); hc.cross = null;
}
function checkRotate() { const show = touchMode && innerHeight > innerWidth && !game.rotateOk; $('rotate').classList.toggle('hidden', !show); if (show && game.state === 'play') pauseGame(); }
addEventListener('resize', () => { checkRotate(); });
function goFullscreen() {
  if (!touchMode) return;
  const el = document.documentElement, rq = el.requestFullscreen || el.webkitRequestFullscreen;
  if (!rq || document.fullscreenElement || document.webkitFullscreenElement) return;
  try {
    const p = rq.call(el, { navigationUI: 'hide' });
    const lock = () => { try { const q = screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape'); if (q && q.catch) q.catch(() => { }); } catch (e) { } };
    if (p && p.then) p.then(lock).catch(() => { }); else lock();
  } catch (e) { }
}
function wireMenus() {
  $('bNew').onclick = () => { SFX.ui(); newGame(null); };
  $('bContinue').onclick = () => { SFX.ui(); newGame(hooks.latestSave()); };
  $('bLoad').onclick = () => { SFX.ui(); hooks.openSlots('load'); };
  $('bSave').onclick = () => { SFX.ui(); hooks.openSlots('save'); };
  $('bPLoad').onclick = () => { SFX.ui(); hooks.openSlots('load'); };
  $('bPMap').onclick = () => { $('pause').classList.add('hidden'); game.state = 'play'; hooks.openMap(); };
  $('bControls').onclick = () => { $('controls').classList.remove('hidden'); };
  $('bPControls').onclick = () => { $('controls').classList.remove('hidden'); };
  $('bCtlBack').onclick = () => { $('controls').classList.add('hidden'); };
  $('bResume').onclick = resumeGame;
  $('bMapClose').onclick = hooks.closeMap;
  $('bRotateOk').onclick = () => { game.rotateOk = true; checkRotate(); goFullscreen(); };
  $('bQuit').onclick = () => { $('pause').classList.add('hidden'); if (!player.dead) hooks.saveTo('auto', true); if (mission) endMission(false, '', 0, true); if (player.car) exitVehicle(); if (player.human) player.human.g.visible = false; setRadio(false); setSiren(0); showMenu(); };
  document.querySelectorAll('[data-q]').forEach(c => c.onclick = () => { settings.quality = c.dataset.q; saveSettings(); applyQuality(); document.querySelectorAll('[data-q]').forEach(x => x.classList.toggle('on', x.dataset.q === settings.quality)); });
  document.querySelectorAll('[data-m]').forEach(c => c.onclick = () => {
    settings.music = +c.dataset.m; saveSettings(); if (musicBus) musicBus.gain.value = settings.music * 0.55;
    document.querySelectorAll('[data-m]').forEach(x => x.classList.toggle('on', +x.dataset.m === settings.music));
    if (game.state === 'menu') { if (settings.music > 0) { if (hooks.menuMusic.paused) hooks.playMenuMusic(); else hooks.menuMusic.volume = hooks.menuMusicVol(); } else hooks.stopMenuMusic(); }
  });
  setupTouch();
  if (touchMode) document.body.classList.add('touch');
  placeCarHud();
  document.querySelectorAll('[data-v]').forEach(c => c.onclick = () => { settings.voice = c.dataset.v === '1'; saveSettings(); if (!settings.voice) hooks.stopSpeech(); else hooks.speak('you', 'Voices on.'); document.querySelectorAll('[data-v]').forEach(x => x.classList.toggle('on', x.dataset.v === (settings.voice ? '1' : '0'))); });
  document.querySelectorAll('[data-v]').forEach(x => x.classList.toggle('on', x.dataset.v === (settings.voice ? '1' : '0')));
  checkRotate();
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get onTouchModeChange() { return onTouchModeChange; }, get pauseGame() { return pauseGame; } });

export { newGame, pauseGame, resumeGame, showMenu, startTips, wireMenus };

// ui/hud.js — HUD, toasts, big text, prompts
// Code moved verbatim from the single-file EonCity.html (former section 05_game)
import { hooks, defineHooks } from '../core/hooks.js';
import { $, clamp, fmtMoney } from '../core/utils.js';
import { game } from '../core/state.js';
import { I, touchMode } from '../core/input.js';
import { STATIONS, radio } from '../audio/radio.js';
import { WEAPONS } from '../data/weapons.js';
import { player } from '../gameplay/player.js';
import { wanted } from '../gameplay/police.js';
// =====================================================================
//  GAME — missions, shops, pickups, HUD, minimap, camera, menus, loop
// =====================================================================

// ---------------------------------------------------------------- UI helpers
function toast(html, dur = 3) {
  const box = $('toasts'); while (box.children.length > 3) box.firstChild.remove();
  const el = document.createElement('div'); el.className = 'toast'; el.innerHTML = html; box.appendChild(el);
  setTimeout(() => el.remove(), dur * 1000);
}
let bigTimer = null;
function bigText(t, s = '', color = '#fff', dur = 3) {
  const el = $('bigText');
  el.innerHTML = `<div class="t" style="color:${color}">${t}</div>${s ? `<div class="s">${s}</div>` : ''}`;
  clearTimeout(bigTimer); bigTimer = setTimeout(() => el.innerHTML = '', dur * 1000);
}
function fade(cb) { const f = $('fade'); f.style.opacity = 1; setTimeout(() => { cb(); f.style.opacity = 0; }, 650); }
function showRadio() { $('radio').textContent = '♪ ' + STATIONS[radio.station].name; }
const hc = {};
function setText(id, v) { if (hc[id] !== v) { hc[id] = v; $(id).textContent = v; } }
function setHTML(id, v) { if (hc[id] !== v) { hc[id] = v; $(id).innerHTML = v; } }
function setVis(id, on) { const k = id + '_v'; if (hc[k] !== on) { hc[k] = on; $(id).classList.toggle('hidden', !on); } }
function setPrompt(html) { setVis('prompt', !!html); if (html) setHTML('prompt', html); }
// ---------------------------------------------------------------- HUD
const pad2 = n => String(n).padStart(2, '0');
function updateHUD() {
  const p = player;
  setText('money', fmtMoney(p.money));
  const h = Math.floor(game.time), m = Math.floor((game.time - h) * 60);
  setText('clock', pad2(h) + ':' + pad2(m));
  const starKey = wanted.stars + (wanted.stars > 0 && !wanted.seen ? 'f' : '');
  if (hc.stars !== starKey) { hc.stars = starKey; const sp = $('stars').children; for (let i = 0; i < 5; i++) sp[i].classList.toggle('on', i < wanted.stars); $('stars').classList.toggle('flashing', wanted.stars > 0 && !wanted.seen); }
  const w = WEAPONS[p.weapon], inv = p.inv[p.weapon];
  setText('wName', w.name);
  setText('wAmmo', w.melee ? '' : p.reloadT > 0 ? 'RELOAD' : `${inv.mag} / ${inv.ammo}`);
  const hp = Math.round(clamp(p.health, 0, 100)); if (hc.hp !== hp) { hc.hp = hp; $('hpBar').style.width = hp + '%'; $('hpWrap').classList.toggle('low', hp < 25); }
  const ar = Math.round(p.armor); if (hc.ar !== ar) { hc.ar = ar; $('arBar').style.width = ar + '%'; }
  setVis('carHud', !!(p.car || p.plane));
  if (p.plane) hooks.planeHUD();
  if (p.car || hc.indOn) { hooks.indicatorHUD(); hc.indOn = !!p.car; }
  if (p.car) { setText('speed', String(Math.round(Math.abs(p.car.vF) * 3.6))); const ch = Math.round(clamp(p.car.health / p.car.t.hp, 0, 1) * 100); if (hc.ch !== ch) { hc.ch = ch; $('carHp').style.width = ch + '%'; } }
  const aiming = !p.car && I.aim && p.weapon !== 'fist';
  if (hc.cross !== aiming) { hc.cross = aiming; $('crosshair').className = aiming ? '' : 'small'; }
  setVis('crosshair', game.state === 'play' && !p.plane && !(p.car && !I.fire));
  if (touchMode) hooks.updateTouchUI();
  setVis('mission', !!hooks.mission);
  const un = hooks.unreadCount(); setVis('phoneBadge', un > 0); if (un) { setText('phoneN', String(un)); setText('phoneKey', touchMode ? '' : 'TAB'); }
  const mt = hooks.mission && hooks.mission.meter; setVis('mMeterWrap', !!mt);
  if (mt) { $('mMeterI').style.left = (mt.v * 100).toFixed(1) + '%'; $('mMeterZ').style.left = (mt.zone[0] * 100) + '%'; $('mMeterZ').style.width = ((mt.zone[1] - mt.zone[0]) * 100) + '%'; setText('mMeterLbl', mt.label || ''); }
  if (hooks.mission) {
    setText('mTitle', hooks.mission.title.toUpperCase());
    setHTML('mObj', hooks.mission.obj || '');
    if (hooks.mission.timer != null && hooks.mission.timer > 0) { const t = Math.ceil(hooks.mission.timer); setText('mTimer', Math.floor(t / 60) + ':' + pad2(t % 60)); $('mTimer').classList.toggle('urgent', t <= 10); } else setText('mTimer', '');
  }
  const hurt = Math.max(p.hurtFlash, p.health < 25 ? 0.35 + 0.25 * Math.sin(game.elapsed * 6) : 0);
  const hk = Math.round(hurt * 20);
  if (hc.hurt !== hk) { hc.hurt = hk; $('dmg').style.boxShadow = `inset 0 0 160px 40px rgba(200,0,0,${(hurt * 0.55).toFixed(2)})`; }
  hooks.drawMinimap();
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get setPrompt() { return setPrompt; }, get showRadio() { return showRadio; }, get toast() { return toast; } });

export { bigText, fade, hc, pad2, setPrompt, setText, setVis, showRadio, toast, updateHUD };

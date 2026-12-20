// gameplay/saves.js — save slots
// Code moved verbatim from the single-file EonCity.html (former section 06_extras)
import { hooks, defineHooks } from '../core/hooks.js';
import { $, fmtMoney } from '../core/utils.js';
import { game } from '../core/state.js';
import { isLocked, lockPointer, touchMode } from '../core/input.js';
import { SFX } from '../audio/sfx.js';
import { setEngine } from '../audio/engine.js';
import { player } from './player.js';
import { wanted } from './police.js';
import { setVis, toast } from '../ui/hud.js';
import { mission } from './missions.js';
import { newGame, pauseGame } from '../ui/menus.js';

// ---------------------------------------------------------------- saves (autosave + 3 slots)
const SLOTS = ['auto', '1', '2', '3'];
const slotKey = k => 'eoncity_save_' + k;
function readSlot(k) { try { const s = JSON.parse(localStorage.getItem(slotKey(k)) || 'null'); return s && typeof s === 'object' ? s : null; } catch (e) { return null; } }
function migrateLegacy() {
  try {
    const old = localStorage.getItem('eoncity_save_v1');
    if (old && !localStorage.getItem(slotKey('auto'))) { const s = JSON.parse(old); s.savedAt = s.savedAt || Date.now(); localStorage.setItem(slotKey('auto'), JSON.stringify(s)); }
  } catch (e) { }
}
function latestSave() { let best = null; for (const k of SLOTS) { const s = readSlot(k); if (s && (!best || (s.savedAt || 0) > (best.savedAt || 0))) best = s; } return best; }
function anySave() { return SLOTS.some(k => readSlot(k)); }
function completion() {
  const s = player.stats || {};
  const j = player.jobs || {}, odd = (j.vinnie || 0) + (j.fixer || 0) + (j.nitro || 0), story = player.story ? player.story.step : 0;
  return Math.round(30 * story / hooks.STORY.length + 12 * Math.min(odd, 10) / 10 + 25 * hooks.chipsGot() / hooks.CHIP_TOTAL + 8 * Math.min(s.fares || 0, 20) / 20 + 8 * Math.min(s.vigil || 0, 10) / 10 + 8 * (player.stunts || []).length / hooks.RAMPS.length + 9 * hooks.bizOwned() / hooks.BIZ.length);
}
function buildSave() {
  const p = player, v = p.car;
  return {
    v: 2, savedAt: Date.now(), money: p.money, inv: p.inv, weapon: p.weapon, stats: p.stats, jobs: p.jobs, time: game.time,
    armor: Math.round(p.armor), health: Math.max(1, Math.round(p.health)), pos: game.inClub ? [hooks.CLUB.door.x, hooks.CLUB.door.z - 2] : [+p.pos.x.toFixed(1), +p.pos.z.toFixed(1)], heading: +p.heading.toFixed(2),
    car: v && !v.dead && !v.t.police ? { type: v.type, color: v.color } : null, garage: p.garage, chips: hooks.chips.filter(c => c.got).map(c => c.id), completion: completion(),
    story: p.story, msgs: (p.msgs || []).slice(0, 15), biz: p.biz, stunts: p.stunts, tags: hooks.TAGS.filter(t => t.owner === 'player').map(t => t.id),
  };
}
function saveTo(k, quiet) {
  if (!player.stats || player.dead) return false;
  let ok = false;
  try { localStorage.setItem(slotKey(k), JSON.stringify(buildSave())); ok = true; } catch (e) { }
  if (ok) { const el = $('saveIcon'); el.classList.remove('show'); void el.offsetWidth; el.classList.add('show'); }
  if (!quiet) toast(ok ? (k === 'auto' ? 'Game saved.' : `Saved to slot ${k}.`) : 'Could not save: this browser is blocking storage.');
  return ok;
}
const saveOnLeave = () => { if (['play', 'pause', 'shop', 'map', 'slots'].includes(game.state)) saveTo('auto', true); };
document.addEventListener('visibilitychange', () => { if (document.hidden) { saveOnLeave(); if (game.state === 'play') pauseGame(); } });
addEventListener('pagehide', saveOnLeave);
function openSlots(mode) {
  if (game.state === 'play') { game.state = 'slots'; if (isLocked()) { game.ignoreUnlock = true; document.exitPointerLock(); } setVis('touchUI', false); setEngine(false); }
  renderSlots(mode); $('slots').classList.remove('hidden');
}
function closeSlots() { $('slots').classList.add('hidden'); if (game.state === 'slots') { game.state = 'play'; setVis('touchUI', touchMode); lockPointer(); } }
function renderSlots(mode) {
  const list = mode === 'load' ? SLOTS : ['1', '2', '3'];
  const fmtD = t => t ? new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  const note = mode === 'save' && (mission || wanted.stars) ? '<div style="opacity:.75;margin-bottom:10px;font-size:15px">Saving keeps your cash, weapons, cars and progress, but not the job in progress or your wanted level.</div>' : '';
  $('slotsPanel').innerHTML = `<h2>${mode === 'load' ? 'LOAD GAME' : 'SAVE GAME'}</h2>${note}` + list.map(k => {
    const sv = readSlot(k), name = k === 'auto' ? 'AUTOSAVE' : 'SLOT ' + k;
    return `<div class="slot ${sv ? '' : 'empty'}" data-k="${k}"><div>${name}<small>${sv ? `${fmtMoney(sv.money || 0)} · ${sv.completion || 0}% complete · ${fmtD(sv.savedAt)}` : 'Empty'}</small></div><div class="go">${mode === 'load' ? (sv ? 'LOAD' : '') : (sv ? 'OVERWRITE' : 'SAVE')}</div></div>`;
  }).join('') + `<button class="btn alt" id="slotsBack" style="margin-top:12px">BACK</button>`;
  $('slotsPanel').querySelectorAll('.slot').forEach(el => el.onclick = () => {
    const k = el.dataset.k;
    if (mode === 'load') { const sv = readSlot(k); if (!sv) return; SFX.ui(); newGame(sv); }
    else if (saveTo(k)) { SFX.pickup(); renderSlots('save'); }
  });
  $('slotsBack').onclick = () => { SFX.ui(); closeSlots(); };
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get anySave() { return anySave; }, get completion() { return completion; }, get latestSave() { return latestSave; }, get openSlots() { return openSlots; }, get saveTo() { return saveTo; } });

export { buildSave, closeSlots, migrateLegacy, readSlot, saveTo };

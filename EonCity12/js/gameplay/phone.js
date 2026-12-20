// gameplay/phone.js — phone and text messages
// Code moved verbatim from the single-file EonCity.html (former section 07_story)
import { hooks, defineHooks } from '../core/hooks.js';
import { $ } from '../core/utils.js';
import { game } from '../core/state.js';
import { buzz, gpPressed, isLocked, lockPointer, pollGamepad, pressed, touchMode } from '../core/input.js';
import { AC, mf, tone } from '../audio/audio-core.js';
import { SFX } from '../audio/sfx.js';
import { setEngine, setHorn, setSiren } from '../audio/engine.js';
import { player } from './player.js';
import { setVis, toast } from '../ui/hud.js';
import { setWaypoint } from '../ui/gps.js';
import { castOf } from '../data/looks.js';
import { clockStr } from './dialogue.js';

// ---------------------------------------------------------------- phone
let peekT = null;
function textMsg(from, text, meet) {
  if (!player.msgs) player.msgs = [];
  player.msgs.unshift({ from, text, t: clockStr(), read: false, meet: meet || null });
  if (player.msgs.length > 25) player.msgs.length = 25;
  const c = castOf(from), pk = $('phonePeek');
  pk.innerHTML = `<div class="av" style="background:${c.color}">${c.name[0]}</div><div style="min-width:0"><div class="nm" style="color:${c.color}">${c.name}</div><div class="tx">${text}</div><div class="hint">${touchMode ? 'TAP ✉ TO READ' : 'PRESS TAB TO READ'}</div></div>`;
  pk.classList.add('hidden'); void pk.offsetWidth; if (game.state === 'play') pk.classList.remove('hidden');
  clearTimeout(peekT); peekT = setTimeout(() => pk.classList.add('hidden'), 6500);
  if (AC) { const t = AC.currentTime; [76, 83, 88, 83, 88].forEach((m, i) => tone('sine', mf(m), t + i * 0.085, 0.13, 0.1)); }
  buzz(120);
}
const unreadCount = () => (player.msgs || []).reduce((n, m) => n + (m.read ? 0 : 1), 0);
function openPhone() {
  if (game.state !== 'play') return;
  game.state = 'phone'; if (isLocked()) { game.ignoreUnlock = true; document.exitPointerLock(); }
  setEngine(false); if (AC) setSiren(0); setHorn(false); setVis('touchUI', false); $('phonePeek').classList.add('hidden');
  renderPhone(); $('phone').classList.remove('hidden'); SFX.ui();
}
function renderPhone() {
  $('phClock').textContent = clockStr();
  const st = player.story, msgs = player.msgs || [];
  $('phList').innerHTML = msgs.map((m, i) => {
    const c = castOf(m.from), canGps = m.meet && st && st.avail && hooks.STORY[st.step] && hooks.STORY[st.step].id === m.meet;
    return `<div class="msg ${m.read ? '' : 'unread'}"><div class="av" style="background:${c.color}">${c.name[0]}</div><div style="flex:1;min-width:0"><div class="nm" style="color:${c.color}">${c.name}<span>${m.t}</span></div><div class="tx">${m.text}</div>${canGps ? `<button class="gps" data-gps="1">📍 SET GPS TO MEET</button>` : ''}</div></div>`;
  }).join('') || '<div style="opacity:.6;padding:30px 10px;text-align:center">No messages yet.<br>Someone will be in touch.</div>';
  msgs.forEach(m => m.read = true);
  $('phList').querySelectorAll('[data-gps]').forEach(b => b.onclick = () => { const sp = hooks.spotOf(hooks.SPOTS[hooks.STORY[player.story.step].spot]); setWaypoint(sp.P.x, sp.P.z); SFX.beep(true); closePhone(); toast('GPS set. Follow the route on your map.', 2.5); });
}
function closePhone() { $('phone').classList.add('hidden'); if (game.state === 'phone') { game.state = 'play'; setVis('touchUI', touchMode); lockPointer(); } }
function phoneInput() { const gp = pollGamepad(); if (pressed.Tab || pressed.KeyN || pressed.Escape || (gp && gpPressed[14])) closePhone(); for (const k in pressed) delete pressed[k]; }
$('phClose').onclick = closePhone;

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get unreadCount() { return unreadCount; } });

export { closePhone, openPhone, phoneInput, textMsg };

// ui/touch-ui.js — on-screen touch controls
// Code moved verbatim from the single-file EonCity.html (former section 06_extras)
import { hooks, defineHooks } from '../core/hooks.js';
import { $ } from '../core/utils.js';
import { game } from '../core/state.js';
import { touch } from '../core/input.js';
import { player } from '../gameplay/player.js';

// ---------------------------------------------------------------- touch UI state
let tuiKey = '', weapT = 0;
function updateTouchUI() {
  const p = player, inCar = !!(p.car || p.plane), ui = $('touchUI');
  const un = hooks.unreadCount();
  const key = [inCar, game.ctxCar, game.ctxUse, game.ctxJob, touch.aimToggle, p.weapon, un, !!game.ctxTalk].join('|');
  if (key !== tuiKey) {
    tuiKey = key;
    const q = b => ui.querySelector(`[data-b="${b}"]`);
    ui.classList.toggle('incar', inCar);
    q('car').classList.toggle('off', !game.ctxCar); q('car').textContent = inCar ? 'EXIT' : 'ENTER';
    q('use').classList.toggle('off', !game.ctxUse); q('greet').classList.toggle('off', !game.ctxTalk); q('insult').classList.toggle('off', !game.ctxTalk);
    q('job').classList.toggle('off', !game.ctxJob); if (game.ctxJob) q('job').textContent = game.ctxJob;
    q('aim').classList.toggle('on', touch.aimToggle); q('aim').classList.toggle('off', p.weapon === 'fist');
    q('reload').classList.toggle('off', p.weapon === 'fist');
    q('fire').textContent = p.weapon === 'fist' ? 'PUNCH' : 'FIRE';
    q('phone').classList.toggle('on', un > 0); q('phone').dataset.n = String(un);
    document.body.classList.toggle('incar', inCar);
    document.body.classList.toggle('aiming', touch.aimToggle && !inCar);
    weapT = 0;
  }
  weapT -= 1 / 60;
  if (weapT <= 0) {
    weapT = 1;
    const r = $('weapon').getBoundingClientRect(), b = $('weapBtn');
    Object.assign(b.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', right: 'auto', bottom: 'auto' });
  }
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get updateTouchUI() { return updateTouchUI; } });

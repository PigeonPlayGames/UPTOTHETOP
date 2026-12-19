// gameplay/shop.js — gun shop
// Code moved verbatim from the single-file EonCity.html (former section 05_game)
import { hooks, defineHooks } from '../core/hooks.js';
import { $, fmtMoney } from '../core/utils.js';
import { game } from '../core/state.js';
import { gpPressed, isLocked, lockPointer, pollGamepad, pressed, touchMode } from '../core/input.js';
import { SFX } from '../audio/sfx.js';
import { setEngine, setSiren } from '../audio/engine.js';
import { CAR_TYPES } from '../data/vehicles.js';
import { addMoney, player } from './player.js';
import { switchWeapon } from './combat.js';
import { setVis, toast } from '../ui/hud.js';

// ---------------------------------------------------------------- shop / spray / save
let shopSel = 0;
function shopItems() {
  const inv = player.inv;
  if (game.shopKind === 'dealer') return hooks.dealerItems();
  if (game.shopKind === 'metro') return hooks.metroItems();
  if (game.shopKind === 'garage') return player.garage.map((c, i) => ({ label: (CAR_TYPES[c.type] || CAR_TYPES.sedan).name, sub: 'Take it out for a drive', price: 0, color: c.color, buy() { hooks.takeOutCar(i); } }));
  return [
    { label: 'Pistol ammo', sub: '+36 rounds', price: 60, buy() { inv.pistol.owned = true; inv.pistol.ammo += 36; } },
    inv.smg.owned ? { label: 'SMG ammo', sub: '+90 rounds', price: 120, buy() { inv.smg.ammo += 90; } }
      : { label: 'SMG', sub: 'Fully automatic. Comes with 90 rounds.', price: 650, buy() { inv.smg.owned = true; inv.smg.mag = 30; inv.smg.ammo += 60; switchWeapon('smg'); } },
    inv.shotgun.owned ? { label: 'Shotgun shells', sub: '+24 shells', price: 110, buy() { inv.shotgun.ammo += 24; } }
      : { label: 'Shotgun', sub: 'Devastating up close. Comes with 24 shells.', price: 900, buy() { inv.shotgun.owned = true; inv.shotgun.mag = 6; inv.shotgun.ammo += 18; switchWeapon('shotgun'); } },
    { label: 'Body armor', sub: 'Soaks up most incoming damage', price: 250, buy() { player.armor = 100; }, disabled: player.armor >= 100 },
    { label: 'First aid kit', sub: 'Restore full health', price: 80, buy() { player.health = 100; }, disabled: player.health >= 100 },
  ].map(it => hooks.owns('pawn') ? Object.assign(it, { price: Math.round(it.price * 0.75 / 5) * 5 }) : it);
}
function renderShop() {
  const items = shopItems();
  const gar = game.shopKind === 'garage';
  $('shopPanel').innerHTML = `<h2>${gar ? 'GARAGE' : game.shopKind === 'dealer' ? 'EON MOTORS' : game.shopKind === 'metro' ? 'EON METRO · ' + hooks.METRO.stations[hooks.METRO.from].name.toUpperCase() : 'ARMORY'}${game.shopKind === 'armory' && hooks.owns('pawn') ? ' <small style="font-size:14px;color:var(--green)">25% OFF · LUCKY PAWN</small>' : ''}</h2><div style="font-family:var(--hud);font-size:24px;color:var(--green);margin-bottom:10px">${gar ? player.garage.length + ' / 3 CARS' : fmtMoney(player.money)}</div>` +
    items.map((it, i) => `<div class="item ${it.disabled || player.money < it.price ? 'no' : ''}" data-i="${i}" style="${i === shopSel ? 'background:rgba(34,228,255,.18)' : ''}"><div>${gar ? `<span style="display:inline-block;width:14px;height:14px;border-radius:3px;margin-right:8px;vertical-align:-1px;background:#${it.color.toString(16).padStart(6, '0')}"></span>` : `${i + 1}. `}${it.label}<small>${it.disabled ? 'Already maxed' : it.sub}</small></div><div class="p">${gar ? 'TAKE OUT' : fmtMoney(it.price)}</div></div>`).join('') +
    `<button class="btn alt" id="shopLeave" style="margin-top:12px">LEAVE</button>`;
  $('shopPanel').querySelectorAll('.item').forEach(el => el.onclick = () => buyItem(+el.dataset.i));
  $('shopLeave').onclick = closeShop;
}
function buyItem(i) {
  const it = shopItems()[i]; if (!it) return;
  if (it.disabled) return;
  if (player.money < it.price) { SFX.fail(); toast("You can't afford that."); return; }
  addMoney(-it.price, true); it.buy(); SFX.pickup(); renderShop();
}
function openShop(kind = 'armory') {
  game.shopKind = kind; game.shopOpen = true; game.state = 'shop'; shopSel = 0; setVis('touchUI', false);
  if (isLocked()) { game.ignoreUnlock = true; document.exitPointerLock(); }
  renderShop(); $('shop').classList.remove('hidden'); setEngine(false); setSiren(0);
}
function closeShop() { game.shopOpen = false; game.state = 'play'; $('shop').classList.add('hidden'); setVis('touchUI', touchMode); lockPointer(); SFX.ui(); }
function shopInput() {
  const gp = pollGamepad(), n = shopItems().length;
  if (!n || pressed.Escape || pressed.KeyE || (gp && gpPressed[1])) { if (game.shopOpen) closeShop(); }
  else if (pressed.ArrowDown || pressed.KeyS || (gp && gpPressed[13])) { shopSel = (shopSel + 1) % n; renderShop(); }
  else if (pressed.ArrowUp || pressed.KeyW || (gp && gpPressed[12])) { shopSel = (shopSel + n - 1) % n; renderShop(); }
  else if (pressed.Enter || pressed.Space || (gp && gpPressed[0])) buyItem(shopSel);
  else for (let k = 1; k <= n; k++) if (pressed['Digit' + k]) buyItem(k - 1);
  for (const k in pressed) delete pressed[k];
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get openShop() { return openShop; } });

export { closeShop, openShop, shopInput };

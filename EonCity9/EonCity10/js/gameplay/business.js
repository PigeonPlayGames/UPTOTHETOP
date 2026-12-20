// gameplay/business.js — businesses you can buy
// Code moved verbatim from the single-file EonCity.html (former section 11_business)
import * as THREE from 'three';
import { hooks, defineHooks } from '../core/hooks.js';
import { V3, fmtMoney } from '../core/utils.js';
import { game } from '../core/state.js';
import { HQ } from '../core/renderer.js';
import { SFX } from '../audio/sfx.js';
import { BLOCK, CURB, blocks, worldGroup } from '../world/grid.js';
import { signTex } from '../world/textures.js';
import { signMats } from '../world/batches.js';
import { makeMarker } from '../core/particles.js';
import { addMoney, keyName, player } from './player.js';
import { bigText, toast } from '../ui/hud.js';
import { POI } from './interactions.js';
import { saveTo } from './saves.js';
import { CAST } from '../data/looks.js';
import { textMsg } from './phone.js';
import { CLUB } from './club.js';

// ---------------------------------------------------------------- businesses
const BIZ = [
  { id: 'diner', name: "Rosie's Diner", block: [3, 1], off: -14, price: 5000, rate: 60, perk: 'Eat here free any time — full health.', sign: ['#ffefd6', '#c2185b'] },
  { id: 'wash', name: 'Sparkle Car Wash', block: [6, 4], off: 10, price: 8000, rate: 90, perk: 'Free resprays and repairs at every Spray Shop.', sign: ['#0b3c5d', '#7fe7ff'] },
  { id: 'cabs', name: 'Eon Cab Co.', block: [1, 4], off: -8, price: 11000, rate: 120, perk: 'Taxi fares pay 50% more.', sign: ['#ffd23d', '#111111'] },
  { id: 'pawn', name: 'Lucky Pawn', block: [7, 8], off: 6, price: 14000, rate: 150, perk: '25% off everything at the Armory.', sign: ['#173d1f', '#ffd23d'] },
  { id: 'club', name: 'The Velvet Room', club: true, price: 25000, rate: 300, perk: 'Drinks, tips, the DJ and the VIP room are on the house.', sign: ['#1a0610', '#ff4fd8'] },
];
const TILL_HOURS = 12;
const owns = id => !!(player.biz && player.biz[id]);
const bizOwned = () => BIZ.filter(b => owns(b.id)).length;
CAST.marco = { name: 'MARCO (ACCOUNTANT)', color: '#5cff8a', pitch: 1.05 };
function bizSignTex(b, owned) {
  return owned ? signTex(b.name.toUpperCase(), b.sign[0], b.sign[1], 512, 128) : signTex('FOR SALE · ' + fmtMoney(b.price), '#f4f1ea', '#c2185b', 512, 128);
}
function buildBusinesses() {
  const poleMat = new THREE.MeshLambertMaterial({ color: 0x2b2e33 });
  for (const b of BIZ) {
    let pos;
    if (b.club) { const d = CLUB.door; pos = new V3(d.x + 8.5, CURB, d.z); }
    else { const bl = blocks[b.block[0]][b.block[1]]; pos = new V3(bl.cx + b.off, CURB, bl.cz - BLOCK / 2 + 2.2); }
    b.pos = pos;
    // pylon sign
    const g = new THREE.Group(); g.position.set(pos.x + 3, CURB, pos.z - 1.2);
    const pole = new THREE.Mesh(new THREE.BoxGeometry(0.22, 4.2, 0.22), poleMat); pole.position.y = 2.1; pole.castShadow = HQ(); g.add(pole);
    b.signMat = new THREE.MeshBasicMaterial({ map: bizSignTex(b, false), toneMapped: false }); signMats.push(b.signMat);
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.1), b.signMat); panel.position.set(0, 4.2, -0.12); panel.rotation.y = Math.PI; g.add(panel);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.1), b.signMat); back.position.set(0, 4.2, 0.12); g.add(back);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.3, 0.2), poleMat); frame.position.y = 4.2; g.add(frame);
    worldGroup.add(g);
    b.poi = addCustomPOI('biz', pos, 2.6, 0xc9ced6, '$', () => bizCheck(b));
    b.poi.name = b.name;
  }
}
function addCustomPOI(type, pos, r, color, icon, check) {
  const m = makeMarker(color, r * 0.55, 1.8); m.position.copy(pos);
  const o = { type, pos, r, marker: m, color, icon, custom: true, check }; POI.push(o); return o;
}
function bizCheck(b) {
  const own = owns(b.id), till = own ? Math.floor(player.biz[b.id].till) : 0;
  if (!own) {
    if (player.car) return { prompt: `<b>${b.name}</b> is for sale — ${fmtMoney(b.price)}. Walk up to buy it.` };
    return { prompt: `Press <kbd>${keyName('use')}</kbd> to buy <b>${b.name}</b> — ${fmtMoney(b.price)} · earns ${fmtMoney(b.rate)}/hr`, act: () => buyBiz(b) };
  }
  if (till >= 1) { collectBiz(b); return null; }
  if (b.id === 'diner' && !player.car) return player.health < 100 ? { prompt: `Press <kbd>${keyName('use')}</kbd> to grab a meal on the house`, act: eatMeal } : { prompt: `<b>${b.name}</b> — yours. Earnings collect here.` };
  return { prompt: `<b>${b.name}</b> — yours. Earnings collect here (${fmtMoney(b.rate)}/hr).` };
}
function buyBiz(b) {
  if (player.money < b.price) { SFX.fail(); toast(`You need <b>${fmtMoney(b.price)}</b> to buy ${b.name}.`); return; }
  addMoney(-b.price, true); player.biz[b.id] = { till: 0, full: false };
  b.signMat.map = bizSignTex(b, true); b.signMat.needsUpdate = true; b.poi.color = 0x5cff8a;
  SFX.pass(); bigText('PROPERTY BOUGHT', b.name, '#5cff8a', 4);
  setTimeout(() => toast(`<b>Perk:</b> ${b.perk}`, 6), 1200);
  if (bizOwned() === BIZ.length) setTimeout(() => textMsg('marco', 'Every business on my books is now yours. Eon City runs on your money. Nice work, boss.'), 6000);
  else if (bizOwned() === 1) setTimeout(() => textMsg('marco', `Marco here, your new accountant. ${b.name} earns ${fmtMoney(b.rate)} an hour. Swing by to collect — the till holds ${TILL_HOURS} hours, max.`), 5000);
  saveTo('auto', true);
}
function collectBiz(b) {
  const st = player.biz[b.id], n = Math.floor(st.till); if (n < 1) return;
  st.till -= n; st.full = false; addMoney(n, true); SFX.cash();
  toast(`<b>${b.name}</b>: collected <b style="color:var(--green)">${fmtMoney(n)}</b>`, 2.5);
  player.stats.bizEarned = (player.stats.bizEarned || 0) + n;
}
function eatMeal() { player.health = 100; SFX.pickup(); toast('Burger, fries and a shake. Health restored.', 2.5); }
function updateBusiness(dt) {
  if (!player.biz) return;
  const hrs = dt / 60;
  for (const b of BIZ) {
    const st = player.biz[b.id]; if (!st) continue;
    const cap = b.rate * TILL_HOURS;
    st.till = Math.min(cap, st.till + b.rate * hrs);
    if (st.till >= cap && !st.full) { st.full = true; if (game.state === 'play' && !game.inClub) textMsg('marco', `The till at ${b.name} is full (${fmtMoney(cap)}). Go collect before it stops earning.`); }
  }
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get BIZ() { return BIZ; }, get bizOwned() { return bizOwned; }, get owns() { return owns; } });

export { BIZ, addCustomPOI, bizSignTex, buildBusinesses, owns, updateBusiness };

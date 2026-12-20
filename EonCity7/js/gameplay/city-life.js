// gameplay/city-life.js — builds/updates/resets ramps, businesses and dealer
// Code moved verbatim from the single-file EonCity.html (former section 11_business)
import { hooks, defineHooks } from '../core/hooks.js';
import { game } from '../core/state.js';
import { player } from './player.js';
import { glbParts } from '../entities/glb-cars.js';
import { RAMPS, buildRamps, updateWorks } from '../world/roadworks.js';
import { stunt } from './stunts.js';
import { BIZ, bizSignTex, buildBusinesses, owns, updateBusiness } from './business.js';
import { DEALER, buildDealer, nudgeChips, refreshDealerDisplay } from './dealer.js';

// ---------------------------------------------------------------- glue
function buildCityLife() { buildRamps(); buildBusinesses(); buildDealer(); nudgeChips(); }
function updateCityLife(dt) {
  updateBusiness(dt); updateWorks(dt);
  if (!DEALER.suvShown && glbParts.suv) refreshDealerDisplay();
}
function resetCityLife(save) {
  player.biz = {}; player.stunts = [];
  if (save && save.biz && typeof save.biz === 'object') for (const b of BIZ) if (save.biz[b.id]) player.biz[b.id] = { till: Math.max(0, +save.biz[b.id].till || 0), full: false };
  if (save && Array.isArray(save.stunts)) player.stunts = save.stunts.filter(n => Number.isInteger(n) && n >= 0 && n < RAMPS.length);
  for (const b of BIZ) { b.signMat.map = bizSignTex(b, owns(b.id)); b.signMat.needsUpdate = true; b.poi.color = owns(b.id) ? 0x5cff8a : 0xc9ced6; }
  stunt.on = false; game.slow = 1;
  hooks.resetMetro(); hooks.resetStreetLife(save);
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get resetCityLife() { return resetCityLife; } });

export { buildCityLife, updateCityLife };

// core/performance.js — dynamic resolution
// Code moved verbatim from the single-file EonCity.html (former section 10_polish)
import { hooks, defineHooks } from './hooks.js';
import { game } from './state.js';
import { HQ, renderer } from './renderer.js';

// ---------------------------------------------------------------- automatic resolution scaling
const dynRes = { t: 0, pr: 0 };
function updateDynRes(dt) {
  dynRes.t += dt; if (dynRes.t < 2.5 || !game.fps) return; dynRes.t = 0;
  const base = Math.min(devicePixelRatio || 1, HQ() ? 1.5 : 1);
  if (!dynRes.pr) dynRes.pr = base;
  let pr = dynRes.pr;
  if (game.fps < 38 && pr > base * 0.6) pr = Math.max(base * 0.6, pr - 0.1);
  else if (game.fps > 57 && pr < base) pr = Math.min(base, pr + 0.05);
  if (Math.abs(pr - dynRes.pr) > 0.001) { dynRes.pr = pr; renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight); }
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get dynRes() { return dynRes; } });

export { dynRes, updateDynRes };

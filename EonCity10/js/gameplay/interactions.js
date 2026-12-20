// gameplay/interactions.js — points of interest, spray tags, save points
// Code moved verbatim from the single-file EonCity.html (former section 05_game)
import { hooks } from '../core/hooks.js';
import { V3, dist2, pick } from '../core/utils.js';
import { game } from '../core/state.js';
import { I, touchMode } from '../core/input.js';
import { SFX } from '../audio/sfx.js';
import { BLOCK, CURB } from '../world/grid.js';
import { frontOf, specialPos, specialsOf } from '../world/city.js';
import { makeMarker } from '../core/particles.js';
import { paintMat, vehicles } from '../entities/vehicle.js';
import { laneSeg } from '../world/navigation.js';
import { addMoney, focusPos, keyName, player } from './player.js';
import { clearWanted, wanted } from './police.js';
import { fade, setPrompt, toast } from '../ui/hud.js';

// ---------------------------------------------------------------- points of interest
const POI = [];
function buildPOIs() {
  const add = (type, pos, r, color, extra) => { const m = makeMarker(color, Math.min(r * 0.6, 2.6), 2.2); m.position.copy(pos); const o = Object.assign({ type, pos, r, marker: m, color }, extra); POI.push(o); return o; };
  add('job', frontOf(specialPos('vinnie')), 2.6, 0xff2e88, { giver: 'vinnie', name: "Vinnie's Auto", desc: 'car jobs', icon: 'V' });
  add('job', frontOf(specialPos('fixer')), 2.6, 0xff2e88, { giver: 'fixer', name: 'The Fixer', desc: 'contract work', icon: 'F' });
  const s = laneSeg(7, 4, 0);
  add('job', new V3((s.ax + s.bx) / 2, 0, (s.az + s.bz) / 2), 5, 0xff2e88, { giver: 'nitro', name: 'Nitro', desc: 'street races', needCar: true, icon: 'R' });
  add('armory', frontOf(specialPos('armory')), 2.4, 0x5cff8a, { name: 'Armory', icon: 'A' });
  for (const b of specialsOf('spray')) add('spray', frontOf(b, 4), 4.2, 0xb06cff, { name: 'Spray Shop', icon: 'S' });
  const sh = specialPos('safehouse');
  add('safe', new V3(sh.cx - 16, CURB, sh.cz - BLOCK / 2 + 2.2), 2.4, 0x22e4ff, { name: 'Safehouse', icon: 'H' });
  add('garage', frontOf(sh, 4), 4.2, 0x22e4ff, { name: 'Garage', icon: 'G' });
}
function checkInteractions() {
  game.usedThisFrame = false;
  const p = player, f = focusPos(); let prompt = null, ctxUse = false;
  for (const o of POI) {
    o.marker.visible = !o.noMarker && !(o.type === 'job' && hooks.mission);
    if (p.plane || p.para) continue;
    if (dist2(f.x, f.z, o.pos.x, o.pos.z) > o.r * o.r || Math.abs((o.pos.y || 0) - f.y) > 4) continue;
    if (o.custom) { const r = o.check(); if (!r) continue; prompt = r.prompt; if (r.act) { ctxUse = true; if (I.use) { game.usedThisFrame = true; r.act(); } } continue; }
    if (o.type === 'job') {
      if (hooks.mission) continue;
      if (o.needCar && !p.car) { prompt = `<b>${o.name}</b>: come back with a car to race.`; continue; }
      if (!o.needCar && p.car) { prompt = `Get out of the car to talk to ${o.name}.`; continue; }
      prompt = `Press <kbd>${keyName('use')}</kbd> ${o.name} — ${o.desc}`; ctxUse = true;
      if (I.use) { game.usedThisFrame = true; hooks.startMission(o.giver); }
    } else if (o.type === 'armory') {
      if (p.car) continue; prompt = `Press <kbd>${keyName('use')}</kbd> to shop at the Armory`; ctxUse = true;
      if (I.use) { game.usedThisFrame = true; hooks.openShop(); }
    } else if (o.type === 'spray') {
      if (!p.car) { prompt = 'Drive a vehicle in here to respray it.'; continue; }
      prompt = `Press <kbd>${keyName('use')}</kbd> Respray &amp; repair — ${hooks.owns('wash') ? 'free (Sparkle Car Wash)' : '$100'}`; ctxUse = true;
      if (I.use) { game.usedThisFrame = true; doSpray(); }
    } else if (o.type === 'safe') {
      if (p.car) continue; prompt = `Press <kbd>${keyName('use')}</kbd> to save &amp; rest`; ctxUse = true;
      if (I.use) { game.usedThisFrame = true; doSave(); }
    } else if (o.type === 'garage') {
      const n = player.garage.length;
      if (p.car) { prompt = n >= 3 ? 'Your garage is full (3/3). Take a car out first.' : `Press <kbd>${keyName('use')}</kbd> to park this ${p.car.t.name} in your garage (${n}/3)`; ctxUse = n < 3; if (I.use && n < 3) { game.usedThisFrame = true; hooks.storeCar(); } }
      else if (n) { prompt = `Press <kbd>${keyName('use')}</kbd> to open your garage (${n}/3)`; ctxUse = true; if (I.use) { game.usedThisFrame = true; hooks.openGarage(); } }
      else prompt = 'Your garage is empty. Drive a car in here to keep it.';
    }
  }
  if (!prompt && hooks.mission && hooks.mission.prompt) prompt = hooks.mission.prompt;
  if (!prompt && game.meetPrompt) prompt = game.meetPrompt;
  let ctxCar = !!p.car || !!p.plane;
  if (p.plane && !prompt) prompt = hooks.planePrompt();
  if (!p.car && !p.plane && !p.para && !p.dead) { const pn = hooks.planeNearPrompt(); if (pn) { ctxCar = true; if (!prompt) prompt = pn.prompt; } }
  if (!p.car && !p.plane && !p.para && !p.dead) {
    let best = null, bd = 4.2 * 4.2;
    for (const v of vehicles) { if (v.dead) continue; const d = dist2(v.pos.x, v.pos.z, p.pos.x, p.pos.z); if (d < bd) { bd = d; best = v; } }
    if (best && !(best.ai && best.ai.mode === 'race')) { ctxCar = true; if (!prompt) prompt = `Press <kbd>${keyName('enter')}</kbd> to ${best.driver === 'ai' || best.copsInside ? 'steal' : 'get in'} the ${best.t.name}`; }
  }
  const sideKind = p.car && !p.car.dead ? (p.car.type === 'taxi' ? 'taxi' : p.car.t.police ? 'vigilante' : null) : null;
  game.ctxJob = sideKind && (!hooks.mission || hooks.mission.side) ? (hooks.mission && hooks.mission.side ? 'STOP' : sideKind === 'taxi' ? 'TAXI' : 'VIGIL') : null;
  if (!prompt && sideKind && !hooks.mission && p.car.speed < 3) { prompt = `Press <kbd>${touchMode ? 'JOB' : 'J'}</kbd> to start ${sideKind === 'taxi' ? 'taxi fares' : 'vigilante'}`; }
  if (I.job && game.ctxJob) { if (hooks.mission && hooks.mission.side) { hooks.endMission(false, '', 0, true); toast(sideKind === 'taxi' ? 'Taxi shift over.' : 'Off duty.'); } else { game.sideHinted = true; hooks.startSide(sideKind); } }
  game.ctxTalk = null; if (!prompt && hooks.talkPrompt) { const tp = hooks.talkPrompt(); if (tp) prompt = tp; }
  game.ctxUse = ctxUse; game.ctxCar = ctxCar;
  if (wanted.arrestT > 0.2) prompt = '<b style="color:#6cb6ff">GETTING ARRESTED — MOVE!</b>';
  setPrompt(prompt);
}
let sprayCD = 0;
function doSpray() {
  const v = player.car; if (!v || sprayCD > 0) return;
  const cost = hooks.owns('wash') ? 0 : 100;
  if (player.money < cost) { toast('A respray costs <b>$100</b>.'); return; }
  if (wanted.stars > 0 && wanted.seen) { toast('The cops saw you pull in — lose them first!'); return; }
  sprayCD = 4; if (cost) addMoney(-cost, true); SFX.ui();
  fade(() => {
    v.health = v.t.hp; v.burnT = 0;
    const cols = v.t.colors.length > 1 ? v.t.colors.filter(c => c !== v.color) : [0x2a2a2a, 0xe8e8e8, 0x7a1f1f, 0x1f4f7a];
    v.color = pick(cols);
    if (v.glb) { const m = hooks.glbMat(v.type, v.color); v.paint.material = m; for (const w of v.wheels) w.piv.children.forEach(c => c.material = m); }
    else v.paint.material = paintMat(v.color);
    const had = wanted.stars > 0; clearWanted(true);
    toast(had ? 'Fresh paint. The cops have no idea who you are.' : 'Fresh paint, fixed engine. Looking sharp.', 3);
  });
}
function doSave() { player.health = 100; SFX.pickup(); toast('Rested. Health restored.', 2); hooks.openSlots('save'); }

// setters: other modules cannot assign to an imported variable
function setSprayCD(v) { return (sprayCD = v); }

export { POI, buildPOIs, checkInteractions, setSprayCD, sprayCD };

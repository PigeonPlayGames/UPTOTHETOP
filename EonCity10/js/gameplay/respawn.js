// gameplay/respawn.js — wasted/busted and respawning
// Code moved verbatim from the single-file EonCity.html (former section 05_game)
import { hooks, defineHooks } from '../core/hooks.js';
import { dist2, fmtMoney } from '../core/utils.js';
import { game } from '../core/state.js';
import { SFX } from '../audio/sfx.js';
import { setEngine, setHorn } from '../audio/engine.js';
import { setRadio } from '../audio/radio.js';
import { frontOf, groundAt, specialPos } from '../world/city.js';
import { addMoney, cam, player } from './player.js';
import { peds } from './peds.js';
import { clearWanted } from './police.js';
import { bigText, fade, toast } from '../ui/hud.js';
import { endMission, mission } from './missions.js';

// ---------------------------------------------------------------- death / arrest / respawn
function playerDown(kind) {
  if (player.dead) return;
  player.dead = true; game.state = 'down'; game.downKind = kind; game.downT = 0;
  setHorn(false); setRadio(false); setEngine(false);
  if (player.plane) hooks.planeDetach(player.plane);
  if (player.para) { player.para = null; if (hooks.chute) hooks.chute.visible = false; }
  if (player.car) { const v = player.car; v.driver = null; v.throttle = 0; player.car = null; player.human.g.visible = true; player.pos.set(v.pos.x - Math.cos(v.heading) * 2.2, groundAt(v.pos.x, v.pos.z), v.pos.z + Math.sin(v.heading) * 2.2); player.human.g.position.copy(player.pos); }
  if (mission) endMission(false, '', 0, true);
  if (kind === 'dead') { player.stats.deaths++; bigText('FLATLINED', '', '#ff3b3b', 4); }
  else { player.stats.arrests++; bigText('ARRESTED', '', '#6cb6ff', 4); }
  SFX.fail();
}
function updateDown(dt) {
  game.downT += dt;
  const h = player.human;
  if (game.downKind === 'dead') hooks.heroDie(h, game.downT);
  else { h.armL.rotation.x = h.armR.rotation.x = -2.9; h.legL.rotation.x = h.legR.rotation.x = 0; }
  if (game.downT > 4.5 && !game.respawning) { game.respawning = true; respawn(game.downKind); }
}
function respawn(kind) {
  fade(() => {
    const b = specialPos(kind === 'dead' ? 'hospital' : 'police'), pos = frontOf(b, 2.2);
    player.pos.copy(pos); player.vel.set(0, 0, 0); player.health = 100; player.dead = false; player.knockT = 0; player.reloadT = 0; player.getUpT = 0; player.entering = null; player.exiting = null;
    const h = player.human; h.fall = 0; h.body.rotation.set(0, 0, 0); h.body.position.y = 0; h.g.visible = true;
    const fee = Math.min(player.money, kind === 'dead' ? 100 + Math.round(player.money * 0.05) : 200 + Math.round(player.money * 0.1));
    addMoney(-fee, true);
    if (kind !== 'dead') { player.inv.smg.ammo = 0; player.inv.smg.mag = 0; player.inv.shotgun.ammo = 0; player.inv.shotgun.mag = 0; }
    player.weapon = 'fist';   // back on the street empty-handed
    clearWanted(true);
    for (const p of peds) if (p.kind === 'cop' && dist2(p.pos.x, p.pos.z, pos.x, pos.z) < 60 * 60) p.dispose();
    cam.yaw = Math.PI; cam.pitch = -0.15;
    game.state = 'play'; game.respawning = false;
    toast(kind === 'dead' ? `Hospital bill: <b>${fmtMoney(fee)}</b>` : `Bail &amp; fines: <b>${fmtMoney(fee)}</b>. Your heavy weapons' ammo was confiscated.`, 4);
  });
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get playerDown() { return playerDown; } });

export { updateDown };

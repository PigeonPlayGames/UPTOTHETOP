// gameplay/stunts.js — stunt jumps and bonuses
// Code moved verbatim from the single-file EonCity.html (former section 11_business)
import { hooks, defineHooks } from '../core/hooks.js';
import { V3, clamp, fmtMoney, lerp } from '../core/utils.js';
import { game } from '../core/state.js';
import { camera } from '../core/renderer.js';
import { SFX } from '../audio/sfx.js';
import { addMoney, cam, player } from './player.js';
import { bigText, toast } from '../ui/hud.js';
import { RAMPS } from '../world/roadworks.js';

const stunt = { on: false, car: null, ramp: null, x: 0, z: 0, real: 0, landT: -1, camPos: new V3(), maxY: 0, result: null };
function stuntStart(v, r) {
  if (stunt.on || !r || v.speed < 14) return;
  Object.assign(stunt, { on: true, car: v, ramp: r, x: v.pos.x, z: v.pos.z, real: 0, landT: -1, maxY: v.pos.y, result: null });
  v.airHit = false;
  // side-on camera parked down the cross street
  const side = Math.random() < 0.5 ? 1 : -1, rx = r.dz * side, rz = -r.dx * side;
  stunt.camPos.set(r.nx + rx * 15 - r.dx * 6, 3.2, r.nz + rz * 15 - r.dz * 6);
  game.slow = 0.35;
}
function stuntLand(v) {
  if (!stunt.on || stunt.car !== v || stunt.landT >= 0) return;
  stunt.landT = stunt.real;
  const dist = Math.hypot(v.pos.x - stunt.x, v.pos.z - stunt.z), air = v.airT, ok = !v.airHit && !v.dead && dist >= 22 && air >= 0.8;
  const s = player.stats; s.bestJump = Math.max(s.bestJump || 0, Math.round(dist));
  const line = `${Math.round(dist)} m · ${air.toFixed(1)} s air · ${Math.max(0, stunt.maxY).toFixed(1)} m high`;
  if (!ok) { toast(v.airHit ? 'Stunt failed — you clipped something.' : `Not enough air. ${line}`, 2.5); return; }
  if (!player.stunts.includes(stunt.ramp.id)) {
    player.stunts.push(stunt.ramp.id);
    const bonus = Math.round((400 + dist * 12) / 10) * 10;
    addMoney(bonus, true); SFX.pass();
    bigText('UNIQUE STUNT BONUS!', `+${fmtMoney(bonus)} &nbsp;·&nbsp; ${line} &nbsp;·&nbsp; ${player.stunts.length}/${RAMPS.length}`, '#ffd23d', 4);
    if (player.stunts.length === RAMPS.length) setTimeout(() => { addMoney(10000, true); bigText('ALL STUNT JUMPS!', '+$10,000 — the city\'s best stunt driver', '#ffd23d', 5); SFX.pass(); }, 4200);
  } else { toast(`<b>Stunt</b> — ${line}`, 3); SFX.cash(); }
}
function updateStunt(rdt) {
  if (!stunt.on) return;
  stunt.real += rdt;
  const v = stunt.car, gone = !v || v !== player.car || v.dead || player.dead || game.state !== 'play';
  if (v && v.air) stunt.maxY = Math.max(stunt.maxY, v.pos.y);
  const t = stunt.real;
  game.slow = stunt.landT >= 0 ? lerp(0.35, 1, clamp((t - stunt.landT) / 0.35, 0, 1)) : t < 1.6 ? 0.35 : lerp(0.35, 1, clamp((t - 1.6) / 0.4, 0, 1));
  if (gone || (stunt.landT >= 0 && t - stunt.landT > 0.75) || t > 4) { stunt.on = false; game.slow = 1; cam.yaw = v ? v.heading : cam.yaw; }
}
function stuntCamera() {
  if (!stunt.on || !player.car) return false;
  const v = player.car;
  camera.position.copy(stunt.camPos);
  camera.lookAt(v.pos.x, v.pos.y + 1, v.pos.z);
  const d = camera.position.distanceTo(v.pos), fov = clamp(1500 / Math.max(d, 8), 30, 70);
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix(); }
  cam.fov = fov; cam.yaw = v.heading;
  return true;
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get stuntCamera() { return stuntCamera; }, get stuntLand() { return stuntLand; }, get stuntStart() { return stuntStart; } });

export { stunt, updateStunt };

// entities/hero-moves.js — extra hero animation layers (punches, jumps, idle, death)
// Code moved verbatim from the single-file EonCity.html (former section 22_avatar)
import { hooks, defineHooks } from '../core/hooks.js';
import { clamp, lerp, smooth } from '../core/utils.js';
import { game } from '../core/state.js';
import { I } from '../core/input.js';
import { WEAPONS } from '../data/weapons.js';
import { player } from '../gameplay/player.js';
import { surfaceAt } from '../world/interiors.js';
import { stepEnter } from '../gameplay/car-entry.js';

// ---------------------------------------------------------------- extra procedural layers for the hero
function heroSpecial(dt) {
  const p = player, h = p.human;
  if (p.entering) { stepEnter(dt); return true; }
  if (p.getUpT > 0) {
    p.getUpT -= dt; const k = clamp(p.getUpT / 0.8, 0, 1), e = k * k;
    p.vel.set(0, 0, 0); p.pos.y = surfaceAt(p.pos.x, p.pos.z, p.pos.y);
    h.g.position.copy(p.pos); h.animate(0, dt);
    h.body.rotation.x = -1.35 * e; h.body.position.y = 0.16 * e - 0.25 * Math.sin(Math.PI * (1 - k)) * (1 - e);
    h.kneeL.rotation.x = h.kneeR.rotation.x = 1.4 * Math.sin(Math.PI * k);
    h.legL.rotation.x = h.legR.rotation.x = -0.9 * Math.sin(Math.PI * k);
    h.armL.rotation.set(-0.6 * k, 0, 0.5 * k); h.armR.rotation.set(-0.6 * k, 0, -0.5 * k);
    return true;
  }
  return false;
}
function heroKnockPose(h, k) {   // tumbling after being hit
  const t = game.elapsed;
  h.armL.rotation.set(-2.2 * k + Math.sin(t * 11) * 0.3, 0, 0.7 * k); h.armR.rotation.set(-2.0 * k + Math.cos(t * 10) * 0.3, 0, -0.7 * k);
  h.foreL.rotation.x = -0.6; h.foreR.rotation.x = -0.5;
  h.legL.rotation.x = -0.6 * k; h.legR.rotation.x = 0.2 * k; h.kneeL.rotation.x = 0.8 * k; h.kneeR.rotation.x = 0.3 * k;
  h.headG.rotation.x = 0.4 * k;
}
function heroOverlay(dt, aiming) {
  const p = player, h = p.human, t = game.elapsed;
  if (aiming && !p.car) {
    const sw = Math.sin(h.phase) * clamp(Math.hypot(p.vel.x, p.vel.z) / 5, 0, 1);
    h.armR.rotation.set(-Math.PI / 2 + 0.02, -0.06, 0); h.foreR.rotation.set(-0.2, 0, 0);
    h.armL.rotation.set(0.08 + sw * 0.4, 0, 0.14); h.foreL.rotation.set(-0.3 - Math.max(0, sw) * 0.4, 0, 0);
    h.chest.rotation.y = 0.04;
  }
  // recoil after a shot
  if (h.recoil > 0) { if (aiming || p.aimT > 0) { h.armR.rotation.x -= 0.28 * h.recoil; h.foreR.rotation.x = -0.35 * h.recoil; h.chest.rotation.x = -0.06 * h.recoil; h.headG.rotation.x -= 0.04 * h.recoil; } h.recoil = Math.max(0, h.recoil - dt * 7); }
  // punches: alternating jab / cross with a guard
  if (p.weapon === 'fist') {
    const dur = 1 / WEAPONS.fist.rate, el = dur - p.fireT;
    if (p.fireT > 0 && el < 0.45) {
      const k = el < 0.12 ? smooth(0, 0.12, el) : 1 - smooth(0.16, 0.45, el), left = (p.punchN || 0) % 2 === 1;
      const A = left ? h.armL : h.armR, F = left ? h.foreL : h.foreR, O = left ? h.armR : h.armL, OF = left ? h.foreR : h.foreL, s = left ? -1 : 1;
      A.rotation.set(-1.15 - 0.4 * k, s * 0.15 * (1 - k), -s * 0.1); F.rotation.set(-1.9 * (1 - k) - 0.1, 0, 0);
      O.rotation.set(-0.95, -s * 0.35, s * 0.2); OF.rotation.set(-2.0, 0, 0);
      h.chest.rotation.y = s * 0.45 * k - s * 0.1; h.hips.rotation.y = s * 0.15 * k; h.body.rotation.x = 0.08 * k;
      h.headG.rotation.y = -h.chest.rotation.y * 0.5;
    } else if (I.aim) { h.armR.rotation.set(-0.95, 0.35, -0.2); h.foreR.rotation.set(-2.0, 0, 0); h.armL.rotation.set(-0.95, -0.35, 0.2); h.foreL.rotation.set(-2.0, 0, 0); }
  }
  // jumping, falling, landing
  if (!p.onGround) {
    p.airT = (p.airT || 0) + dt;
    if (p.vel.y < -9 && p.airT > 0.7) {   // long drop: flail
      h.armL.rotation.set(-2.4 + Math.sin(t * 12) * 0.5, 0, 0.6); h.armR.rotation.set(-2.4 + Math.cos(t * 12) * 0.5, 0, -0.6);
      h.legL.rotation.x = -0.4 + Math.sin(t * 9) * 0.3; h.legR.rotation.x = -0.1 - Math.sin(t * 9) * 0.3; h.kneeL.rotation.x = 0.5; h.kneeR.rotation.x = 0.7;
    } else {
      const d = smooth(2.5, -3.5, p.vel.y), up = 1 - d, e = smooth(0, 0.12, p.airT);   // 0 = rising, 1 = coming down
      h.legL.rotation.x = lerp(-0.3, lerp(-1.15, -0.6, d), e); h.kneeL.rotation.x = lerp(0.5, lerp(1.7, 0.7, d), e);
      h.legR.rotation.x = lerp(0.1, lerp(0.45, -0.25, d), e); h.kneeR.rotation.x = lerp(0.4, lerp(1.2, 0.55, d), e);
      h.body.rotation.x = 0.1 * up - 0.04 * d; h.headG.rotation.x = -0.08 * up;
      if (!aiming) { h.armL.rotation.set(lerp(0.2, lerp(0.55, -0.35, d), e), 0, lerp(0.12, 0.7, d)); h.armR.rotation.set(lerp(-0.2, lerp(-1.3, -0.35, d), e), 0, -lerp(0.12, 0.7, d)); h.foreL.rotation.x = -0.5; h.foreR.rotation.x = lerp(-1.2, -0.4, d); }
    }
  } else {
    if ((p.airT || 0) > 0.22) p.landT = 0.26 * clamp(p.airT / 0.6, 0.6, 1.4);
    p.airT = 0;
  }
  if (p.landT > 0) {
    p.landT -= dt; const k = Math.sin(Math.PI * clamp(1 - p.landT / 0.3, 0, 1));
    h.legL.rotation.x -= 0.55 * k; h.legR.rotation.x -= 0.45 * k; h.kneeL.rotation.x += 1.0 * k; h.kneeR.rotation.x += 0.9 * k;
    h.body.position.y -= 0.22 * k; h.body.rotation.x += 0.18 * k; if (!aiming) { h.armL.rotation.z += 0.3 * k; h.armR.rotation.z -= 0.3 * k; }
  }
  // stepping out of a car
  if (p.exiting) { p.exiting.t += dt; const k = 1 - smooth(0, 0.45, p.exiting.t); h.body.position.y -= 0.22 * k; h.body.rotation.x += 0.18 * k; h.armR.rotation.x = Math.min(h.armR.rotation.x, -0.5 * k); if (p.exiting.t > 0.5) p.exiting = null; }
  // idle life: weight shifts, looking around, a stretch now and then
  const sp = Math.hypot(p.vel.x, p.vel.z);
  if (sp < 0.2 && p.onGround && !aiming && !I.aim && p.fireT <= 0) {
    p.idleT = (p.idleT || 0) + dt; const it = p.idleT;
    h.hips.rotation.z = Math.sin(it * 0.45) * 0.035; h.chest.rotation.z = -Math.sin(it * 0.45) * 0.03;
    h.legL.rotation.z = 0.03 + Math.max(0, Math.sin(it * 0.45)) * 0.04; h.legR.rotation.z = -0.03 + Math.min(0, Math.sin(it * 0.45)) * 0.04;
    h.headG.rotation.y = Math.sin(it * 0.31) * 0.35 * smooth(2, 4, it); h.headG.rotation.x = Math.sin(it * 0.17) * 0.06;
    h.armL.rotation.z = 0.09 + Math.sin(it * 0.8) * 0.02; h.armR.rotation.z = -0.09 - Math.sin(it * 0.8) * 0.02;
    const cyc = it % 14; if (it > 8 && cyc > 10 && cyc < 12.5) { const k = Math.sin(Math.PI * (cyc - 10) / 2.5); h.chest.rotation.x = -0.12 * k; h.armL.rotation.set(0.1, 0, 0.09 + 0.5 * k); h.armR.rotation.set(0.1, 0, -0.09 - 0.5 * k); h.headG.rotation.y += 0.4 * k; }
  } else p.idleT = 0;
}
function heroDie(h, t) {
  h.relax(0);
  const k1 = smooth(0, 0.35, t), k2 = smooth(0.22, 0.95, t), bounce = Math.max(0, Math.sin(Math.min(1, (t - 0.95) / 0.25) * Math.PI)) * (t > 0.95 ? 0.04 : 0);
  h.kneeL.rotation.x = 1.3 * k1 * (1 - k2 * 0.75); h.kneeR.rotation.x = 1.1 * k1 * (1 - k2 * 0.6);
  h.legL.rotation.x = -0.75 * k1 * (1 - k2 * 0.6); h.legR.rotation.x = -0.5 * k1 * (1 - k2 * 0.7) + 0.15 * k2;
  h.body.position.y = -0.38 * k1 * (1 - k2) + 0.12 * k2 + bounce; h.body.rotation.set(-1.52 * k2, 0, 0.22 * k2);
  h.chest.rotation.set(0.25 * k1 * (1 - k2), 0.2 * k2, 0);
  h.armL.rotation.set(-0.5 * k1 - 2.0 * k2, 0, 0.3 + 0.5 * k2); h.armR.rotation.set(-0.3 * k1 - 1.6 * k2, 0, -0.3 - 0.8 * k2);
  h.foreL.rotation.x = -0.5 * k1; h.foreR.rotation.x = -0.8 * k1 * (1 - k2) - 0.2;
  h.headG.rotation.set(0.35 * k1 * (1 - k2) - 0.2 * k2, 0.5 * k2, 0);
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get heroDie() { return heroDie; }, get heroKnockPose() { return heroKnockPose; }, get heroOverlay() { return heroOverlay; }, get heroSpecial() { return heroSpecial; } });

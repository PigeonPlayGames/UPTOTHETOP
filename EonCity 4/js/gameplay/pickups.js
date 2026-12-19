// gameplay/pickups.js — health/armour/money pickups
// Code moved verbatim from the single-file EonCity.html (former section 05_game)
import * as THREE from 'three';
import { hooks, defineHooks } from '../core/hooks.js';
import { dist2, fmtMoney, randi } from '../core/utils.js';
import { game } from '../core/state.js';
import { scene } from '../core/renderer.js';
import { SFX } from '../audio/sfx.js';
import { LIMIT, N, PARKS, blockC } from '../world/grid.js';
import { mergeGeos } from '../world/batches.js';
import { cornerPos, groundAt, specialPos } from '../world/city.js';
import { removeObj } from '../core/particles.js';
import { addMoney, focusPos, player } from './player.js';
import { switchWeapon } from './combat.js';
import { toast } from '../ui/hud.js';

// ---------------------------------------------------------------- pickups
const pickups = [];
const PK = {
  cash: { geo: new THREE.BoxGeometry(0.55, 0.28, 0.28), mat: new THREE.MeshStandardMaterial({ color: 0x4caf50, emissive: 0x1d6b20, emissiveIntensity: 0.6 }) },
  health: { geo: mergeGeos([new THREE.BoxGeometry(0.6, 0.2, 0.2), new THREE.BoxGeometry(0.2, 0.6, 0.2)]), mat: new THREE.MeshStandardMaterial({ color: 0xff3333, emissive: 0xaa0000, emissiveIntensity: 0.8 }) },
  armor: { geo: new THREE.BoxGeometry(0.5, 0.6, 0.22), mat: new THREE.MeshStandardMaterial({ color: 0x3a8cff, emissive: 0x0a3a99, emissiveIntensity: 0.8 }) },
  ammo: { geo: new THREE.BoxGeometry(0.4, 0.3, 0.3), mat: new THREE.MeshStandardMaterial({ color: 0xffc23d, emissive: 0x8a5a00, emissiveIntensity: 0.7 }) },
  smg: { geo: mergeGeos([new THREE.BoxGeometry(0.8, 0.18, 0.12), new THREE.BoxGeometry(0.12, 0.35, 0.1).translate(0, -0.2, 0)]), mat: new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0x22e4ff, emissiveIntensity: 0.35 }) },
  shotgun: { geo: new THREE.BoxGeometry(1.1, 0.16, 0.12), mat: new THREE.MeshStandardMaterial({ color: 0x5a3a22, emissive: 0xff8a30, emissiveIntensity: 0.35 }) },
};
function spawnPickup(type, x, z, amount = 0, respawn = 0) {
  const m = new THREE.Mesh(PK[type].geo, PK[type].mat); m.position.set(x, groundAt(x, z) + 0.7, z); scene.add(m);
  pickups.push({ type, x, z, amount, respawn, mesh: m, active: true, timer: 0, life: respawn ? Infinity : 45 });
}
function collectPickup(k) {
  const p = player, inv = p.inv;
  switch (k.type) {
    case 'cash': addMoney(k.amount); toast(`+<b>${fmtMoney(k.amount)}</b>`, 1.2); return true;
    case 'health': if (p.health >= 100) return false; p.health = Math.min(100, p.health + 50); SFX.pickup(); toast('Health', 1.2); return true;
    case 'armor': if (p.armor >= 100) return false; p.armor = 100; SFX.pickup(); toast('Body armor', 1.2); return true;
    case 'ammo': inv.pistol.ammo += k.amount || 12; SFX.pickup(); toast(`Pistol ammo +${k.amount || 12}`, 1.2); return true;
    case 'smg': { const first = !inv.smg.owned; inv.smg.owned = true; inv.smg.ammo += 60; SFX.pickup(); toast(first ? '<b>SMG</b> picked up' : 'SMG ammo +60', 1.6); if (first) switchWeapon('smg'); return true; }
    case 'shotgun': { const first = !inv.shotgun.owned; inv.shotgun.owned = true; inv.shotgun.ammo += 16; SFX.pickup(); toast(first ? '<b>Shotgun</b> picked up' : 'Shotgun shells +16', 1.6); if (first) switchWeapon('shotgun'); return true; }
  }
  return false;
}
function updatePickups(dt) {
  const f = focusPos(), r = player.car ? 2.8 : 1.4;
  for (let i = pickups.length - 1; i >= 0; i--) {
    const k = pickups[i];
    if (!k.active) { k.timer -= dt; if (k.timer <= 0) { k.active = true; k.mesh.visible = true; } continue; }
    k.mesh.rotation.y += dt * 2; k.mesh.position.y = groundAt(k.x, k.z) + 0.7 + Math.sin(game.elapsed * 3 + k.x) * 0.12;
    k.life -= dt;
    if (k.life <= 0) { removeObj(k.mesh); pickups.splice(i, 1); continue; }
    if (game.state === 'play' && !player.dead && dist2(f.x, f.z, k.x, k.z) < r * r && Math.abs(f.y - (k.mesh.position.y - 0.7)) < 2) {
      if (collectPickup(k)) { if (k.respawn) { k.active = false; k.mesh.visible = false; k.timer = k.respawn; } else { removeObj(k.mesh); pickups.splice(i, 1); } }
    }
  }
}
function placeWorldPickups() {
  for (const key of PARKS) { const [i, j] = key.split(',').map(Number); spawnPickup('health', blockC(i) + 6, blockC(j) + 6, 0, 60); }
  const pol = specialPos('police'); spawnPickup('armor', pol.cx + 26, pol.cz - 29.5, 0, 90);
  spawnPickup('armor', blockC(4) - 6, blockC(6) - 6, 0, 120);
  spawnPickup('shotgun', LIMIT - 8, LIMIT - 8, 0, 180);
  spawnPickup('smg', -LIMIT + 8, LIMIT - 10, 0, 180);
  const arm = specialPos('armory'); spawnPickup('ammo', arm.cx - 6, arm.cz - 29.5, 24, 60);
  for (let k = 0; k < 6; k++) { const i = randi(0, N - 1), j = randi(0, N - 1); const [x, z] = cornerPos(i, j, randi(0, 3)); spawnPickup(k < 3 ? 'health' : 'ammo', x, z, 12, 90); }
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get spawnPickup() { return spawnPickup; } });

export { pickups, placeWorldPickups, updatePickups };

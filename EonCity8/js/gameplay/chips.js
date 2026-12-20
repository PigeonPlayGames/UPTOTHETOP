// gameplay/chips.js — collectible chips
// Code moved verbatim from the single-file EonCity.html (former section 06_extras)
import * as THREE from 'three';
import { hooks, defineHooks } from '../core/hooks.js';
import { dist2, mulberry32, rand } from '../core/utils.js';
import { game } from '../core/state.js';
import { scene } from '../core/renderer.js';
import { SFX } from '../audio/sfx.js';
import { HALF, N, blocks } from '../world/grid.js';
import { blockAt, groundAt } from '../world/city.js';
import { fxSparks, glow } from '../core/particles.js';
import { addMoney, focusPos, player } from './player.js';
import { bigText, toast } from '../ui/hud.js';
import { POI } from './interactions.js';
import { saveTo } from './saves.js';

// ---------------------------------------------------------------- Eon Chips (30 hidden collectibles)
const CHIP_TOTAL = 30, chips = [];
const chipGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.12, 6).rotateX(Math.PI / 2);
const chipMat = new THREE.MeshStandardMaterial({ color: 0xff2e88, emissive: 0xff2e88, emissiveIntensity: 0.9, metalness: 0.4, roughness: 0.3 });
function placeChips() {
  const r = mulberry32(4242);
  const ok = (x, z) => {
    const b = blockAt(x, z);
    if (b) { for (const a of b.boxes) if (x > a.minX - 1.2 && x < a.maxX + 1.2 && z > a.minZ - 1.2 && z < a.maxZ + 1.2) return false; for (const t of b.trees) if (dist2(x, z, t.x, t.z) < (t.r + 1) ** 2) return false; }
    return !chips.some(c => dist2(c.x, c.z, x, z) < 70 * 70) && !POI.some(o => dist2(o.pos.x, o.pos.z, x, z) < 15 * 15);
  };
  const add = (x, z) => { const m = new THREE.Mesh(chipGeo, chipMat); const y = groundAt(x, z) + 1; m.position.set(x, y, z); scene.add(m); chips.push({ id: chips.length, x, z, y, mesh: m, got: false }); };
  let tries = 0;
  while (chips.length < 5 && tries++ < 600) {
    const side = Math.floor(r() * 4), t = (r() * 2 - 1) * (HALF - 10), off = HALF + 14 + r() * 12;
    const x = side < 2 ? t : (side === 2 ? off : -off), z = side < 2 ? (side === 0 ? off : -off) : t;
    if (ok(x, z)) add(x, z);
  }
  tries = 0;
  while (chips.length < CHIP_TOTAL && tries++ < 30000) {
    const b = blocks[Math.floor(r() * N)][Math.floor(r() * N)];
    const x = b.cx + (r() * 2 - 1) * 25, z = b.cz + (r() * 2 - 1) * 25;
    if (ok(x, z)) add(x, z);
  }
}
const chipsGot = () => chips.reduce((n, c) => n + (c.got ? 1 : 0), 0);
function setChips(ids) { const s = new Set(ids); for (const c of chips) { c.got = s.has(c.id); c.mesh.visible = !c.got; } }
function updateChips(dt) {
  const f = focusPos(), r = player.car ? 3 : 1.8;
  for (const c of chips) {
    if (c.got) continue;
    const d2 = dist2(f.x, f.z, c.x, c.z);
    if (d2 > 160 * 160) continue;
    c.mesh.rotation.y += dt * 2.2; c.mesh.position.y = c.y + Math.sin(game.elapsed * 2.5 + c.id) * 0.15;
    if (d2 < 45 * 45 && Math.random() < dt * 3) glow.emit(c.x + rand(-0.4, 0.4), c.y + rand(-0.3, 0.5), c.z + rand(-0.4, 0.4), { vy: 0.8, life: 0.7, size: 0.35, end: 0.05, color: 0xff6fb5 });
    if (d2 < r * r && Math.abs(f.y + 1 - c.y) < 2.2) {
      c.got = true; c.mesh.visible = false; addMoney(100, true); SFX.pickup(); fxSparks(c.x, c.y, c.z, 12, 0xff6fb5);
      const n = chipsGot();
      toast(`Eon Chip <b>${n}/${CHIP_TOTAL}</b> · +$100`, 2.2);
      if (n === CHIP_TOTAL) {
        addMoney(10000);
        if (player.garage.length < 3) player.garage.push({ type: 'sports', color: 0xd4af37 });
        bigText('ALL EON CHIPS FOUND', '+$10,000 and a gold Nova GT in your garage', '#ffc23d', 5); SFX.pass();
      }
      saveTo('auto', true);
    }
  }
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get CHIP_TOTAL() { return CHIP_TOTAL; }, get chips() { return chips; }, get chipsGot() { return chipsGot; }, get setChips() { return setChips; } });

export { chips, placeChips, updateChips };

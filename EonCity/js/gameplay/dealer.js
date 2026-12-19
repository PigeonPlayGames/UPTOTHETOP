// gameplay/dealer.js — Eon Motors car dealer
// Code moved verbatim from the single-file EonCity.html (former section 11_business)
import * as THREE from 'three';
import { hooks, defineHooks } from '../core/hooks.js';
import { V3, dist2, pick } from '../core/utils.js';
import { HQ } from '../core/renderer.js';
import { BLOCK, CURB, LANE, ROAD, allBoxes, blocks, worldGroup } from '../world/grid.js';
import { signTex } from '../world/textures.js';
import { signMats } from '../world/batches.js';
import { blockAt, groundAt } from '../world/city.js';
import { removeObj } from '../core/particles.js';
import { CAR_TYPES } from '../data/vehicles.js';
import { Vehicle, vehicles } from '../entities/vehicle.js';
import { enterVehicle, keyName, player } from './player.js';
import { bigText, toast } from '../ui/hud.js';
import { POI } from './interactions.js';
import { closeShop, openShop } from './shop.js';
import { chips } from './chips.js';
import { spawnAt } from './story.js';
import { glbParts } from '../entities/glb-cars.js';
import { addCustomPOI } from './business.js';

// ---------------------------------------------------------------- Eon Motors dealership
const DEALER = { block: [1, 3], display: [], stock: [['sedan', 3000], ['taxi', 3500], ['van', 4500], ['muscle', 9000], ['sports', 15000], ['suv', 18000]] };
function buildDealer() {
  const b = blocks[DEALER.block[0]][DEALER.block[1]]; DEALER.b = b;
  b.type = 'dealer'; b.slots.length = 0;
  // showroom roof on the sales booth + pylon sign
  const g = new THREE.Group(); g.position.set(b.cx - 4, CURB, b.cz - BLOCK / 2 + 1.4);
  const poleMat = new THREE.MeshLambertMaterial({ color: 0x23262b });
  const pole = new THREE.Mesh(new THREE.BoxGeometry(0.4, 7, 0.4), poleMat); pole.position.y = 3.5; g.add(pole);
  const sm = new THREE.MeshBasicMaterial({ map: signTex('EON MOTORS', '#0c0f16', '#22e4ff', 512, 128), toneMapped: false }); signMats.push(sm);
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.75), sm); p.position.set(0, 7, s * 0.16); p.rotation.y = s < 0 ? Math.PI : 0; g.add(p); }
  const fr = new THREE.Mesh(new THREE.BoxGeometry(7.3, 2, 0.28), poleMat); fr.position.y = 7; g.add(fr);
  const neon = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.12, 0.34), new THREE.MeshBasicMaterial({ color: 0xff2e88, toneMapped: false })); neon.position.y = 5.95; g.add(neon);
  worldGroup.add(g);
  // open-air showroom: canopy on slim columns, plinths for the display cars
  const canopyMat = new THREE.MeshLambertMaterial({ color: 0xe9edf2 }), plinthMat = new THREE.MeshLambertMaterial({ color: 0xcfd5dc });
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(47, 0.35, 10), canopyMat); canopy.position.set(b.cx - 3.5, CURB + 5.2, b.cz - 11); canopy.castShadow = HQ(); worldGroup.add(canopy);
  const strip = new THREE.Mesh(new THREE.BoxGeometry(47.2, 0.14, 0.14), new THREE.MeshBasicMaterial({ color: 0x22e4ff, toneMapped: false })); strip.position.set(b.cx - 3.5, CURB + 5.05, b.cz - 16.05); worldGroup.add(strip);
  for (let k = 0; k < 4; k++) for (const dz of [-15.6, -6.4]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 5.1, 8), poleMat); c.position.set(b.cx - 26.5 + k * 15.33, CURB + 2.55, b.cz + dz); worldGroup.add(c); }
  for (let k = 0; k < 6; k++) { const p = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.3, 0.16, 28), plinthMat); p.position.set(b.cx - 22 + k * 7.4, CURB + 0.08, b.cz - 12); p.receiveShadow = HQ(); worldGroup.add(p); }
  // bunting over the forecourt
  const flagMat = [0xff2e88, 0x22e4ff, 0xffd23d].map(c => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));
  const fg = new THREE.ConeGeometry(0.25, 0.55, 3).rotateX(Math.PI);
  for (let k = 0; k < 26; k++) { const f = new THREE.Mesh(fg, flagMat[k % 3]); f.position.set(b.cx - 27 + k * 2.1, CURB + 4.2 - Math.sin(k / 25 * Math.PI) * 0.8, b.cz - 20); worldGroup.add(f); }
  for (const x of [-28, 28]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.15, 4.6, 0.15), poleMat); p.position.set(b.cx + x, CURB + 2.3, b.cz - 20); worldGroup.add(p); }
  DEALER.poi = addCustomPOI('dealer', new V3(b.cx - 8, CURB, b.cz - 22), 2.6, 0x22e4ff, 'M', () => player.car ? { prompt: '<b>Eon Motors</b> — park up and walk in to browse.' } : { prompt: `Press <kbd>${keyName('use')}</kbd> to browse cars at <b>Eon Motors</b>`, act: () => openShop('dealer') });
  DEALER.poi.name = 'Eon Motors';
  refreshDealerDisplay();
}
function refreshDealerDisplay() {
  const b = DEALER.b; if (!b) return;
  for (const d of DEALER.display) { removeObj(d.v.mesh); const i = b.boxes.indexOf(d.box); if (i >= 0) b.boxes.splice(i, 1); const k = allBoxes.indexOf(d.box); if (k >= 0) allBoxes.splice(k, 1); }
  DEALER.display.length = 0;
  const types = DEALER.stock.map(s => s[0]).filter(t => !CAR_TYPES[t].glb || glbParts[t]);
  types.forEach((type, k) => {
    const x = b.cx - 22 + k * 7.4, z = b.cz - 12, t = CAR_TYPES[type];
    const v = new Vehicle(type, x, z, Math.PI + (k % 2 ? 0.25 : -0.25), t.colors[0]);
    const i = vehicles.indexOf(v); if (i >= 0) vehicles.splice(i, 1);
    v.pos.y = CURB + 0.16; v.visuals(1);
    const r = Math.max(t.L, t.W) / 2 * 0.85, box = { minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r, top: CURB + 1.4 };
    b.boxes.push(box); allBoxes.push(box);
    DEALER.display.push({ v, box });
  });
  DEALER.suvShown = !!glbParts.suv;
}
function dealerItems() {
  return DEALER.stock.filter(([t]) => !CAR_TYPES[t].glb || glbParts[t]).map(([type, price]) => {
    const t = CAR_TYPES[type];
    return { label: t.name, sub: `Top speed ${Math.round(t.max * 3.6)} km/h · toughness ${t.hp} · ${t.van ? 'roomy' : t.grip > 8 ? 'grips hard' : t.acc > 20 ? 'quick' : 'easy to drive'}`, price, buy() { buyCar(type); } };
  });
}
function buyCar(type) {
  closeShop();
  const b = DEALER.b, rp = { x: b.cx + 6, z: b.cz - BLOCK / 2 - ROAD / 2 + LANE, h: Math.PI / 2 };
  const t = CAR_TYPES[type], v = spawnAt(type, rp, pick(t.colors)); v.persistent = false; v.owned = true;
  enterVehicle(v);
  bigText('NEW WHEELS', t.name, '#22e4ff', 3);
  setTimeout(() => toast('Park it in your <b>garage</b> at the safehouse to keep it.', 4), 1500);
  player.stats.carsBought = (player.stats.carsBought || 0) + 1;
}
// move any Eon Chip that now sits inside new props
function nudgeChips() {
  for (const c of chips) {
    const blk = blockAt(c.x, c.z), inBox = blk && blk.boxes.some(a => c.x > a.minX - 1 && c.x < a.maxX + 1 && c.z > a.minZ - 1 && c.z < a.maxZ + 1);
    const nearPoi = POI.some(o => (o.type === 'biz' || o.type === 'dealer') && dist2(o.pos.x, o.pos.z, c.x, c.z) < 16);
    if (!inBox && !nearPoi) continue;
    c.x = blk ? blk.cx + (c.id % 2 ? 6 : -6) : c.x; c.z = blk ? blk.cz + 6 : c.z + 4; c.y = groundAt(c.x, c.z) + 1;
    c.mesh.position.set(c.x, c.y, c.z);
  }
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get DEALER() { return DEALER; }, get dealerItems() { return dealerItems; }, get refreshDealerDisplay() { return refreshDealerDisplay; } });

export { DEALER, buildDealer, nudgeChips, refreshDealerDisplay };

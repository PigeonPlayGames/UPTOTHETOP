// gameplay/garage.js — garage storage
// Code moved verbatim from the single-file EonCity.html (former section 06_extras)
import { hooks, defineHooks } from '../core/hooks.js';
import { dist2 } from '../core/utils.js';
import { SFX } from '../audio/sfx.js';
import { BLOCK, CURB, LANE, ROAD } from '../world/grid.js';
import { specialPos } from '../world/city.js';
import { CAR_TYPES } from '../data/vehicles.js';
import { Vehicle, vehicles } from '../entities/vehicle.js';
import { cam, enterVehicle, exitVehicle, player } from './player.js';
import { wanted } from './police.js';
import { fade, toast } from '../ui/hud.js';
import { closeShop, openShop } from './shop.js';
import { mission } from './missions.js';
import { saveTo } from './saves.js';

// ---------------------------------------------------------------- garage at the safehouse
function storeCar() {
  const v = player.car; if (!v || v.dead) return;
  if (mission && !mission.side) { toast('Finish the job first.'); return; }
  if (wanted.stars > 0) { toast("You can't park up while the cops are on you."); return; }
  if (v.t.police) { toast("You can't keep a police car here, it's too hot."); return; }
  SFX.ui();
  fade(() => {
    if (player.car !== v) return;
    player.garage.push({ type: v.type, color: v.color });
    exitVehicle(); v.dispose();
    const sh = specialPos('safehouse'); player.pos.set(sh.cx - 6, CURB, sh.cz - BLOCK / 2 + 2); player.heading = Math.PI; cam.yaw = Math.PI;
    toast(`${v.t.name} parked in your garage (${player.garage.length}/3).`, 2.5); saveTo('auto', true);
  });
}
function openGarage() { openShop('garage'); }
function takeOutCar(i) {
  const c = player.garage.splice(i, 1)[0]; if (!c || !CAR_TYPES[c.type]) return;
  closeShop();
  const sh = specialPos('safehouse'), x = sh.cx, z = sh.cz - BLOCK / 2 - ROAD / 2 + LANE;
  for (let k = vehicles.length - 1; k >= 0; k--) if (dist2(vehicles[k].pos.x, vehicles[k].pos.z, x, z) < 7 * 7 && vehicles[k] !== player.car) vehicles[k].dispose();
  fade(() => { const v = new Vehicle(c.type, x, z, Math.PI / 2, c.color); v.stolen = true; enterVehicle(v); saveTo('auto', true); });
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get openGarage() { return openGarage; }, get storeCar() { return storeCar; }, get takeOutCar() { return takeOutCar; } });

export { openGarage, storeCar };

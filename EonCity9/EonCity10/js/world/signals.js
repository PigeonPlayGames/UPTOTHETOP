// world/signals.js — traffic lights and pedestrian crossing rules
// Code moved verbatim from the single-file EonCity.html (former section 14_streetlife)
import * as THREE from 'three';
import { hooks, defineHooks } from '../core/hooks.js';
import { game } from '../core/state.js';
import { HQ } from '../core/renderer.js';
import { CURB, LANE, N, ROAD, worldGroup } from './grid.js';
import { DIRS, nodeX, validDir } from './navigation.js';
// =====================================================================
//  STREET LIFE — traffic lights, smarter pedestrians & drivers,
//  police searches & roadblocks, gangs with turf, graffiti tagging
// =====================================================================

// ---------------------------------------------------------------- traffic lights
const _off = new THREE.Color(0x1c1f22);
const SIG = { cycle: 30, green: 12.5, half: 15, nodes: new Set(), lenses: null, heads: [], t: 0 };
const sigKey = (i, j) => i * 100 + j;
const hasSignal = (i, j) => SIG.nodes.has(sigKey(i, j));
// local phase time for an axis: 0 = traffic moving north/south, 1 = east/west
function sigLocal(i, j, axis) { const t = (game.elapsed + ((i * 7 + j * 13) % 10) * 3) % SIG.cycle; return axis === 0 ? t : (t + SIG.half) % SIG.cycle; }
function sigState(i, j, axis) { const l = sigLocal(i, j, axis); return l < SIG.green ? 0 : l < SIG.half ? 1 : 2; } // 0 green, 1 amber, 2 red
function buildSignals() {
  const deg = (i, j) => DIRS.filter((_, d) => validDir(i, j, d)).length;
  const heads = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
    if (deg(i, j) < 3) continue;
    SIG.nodes.add(sigKey(i, j));
    for (let d = 0; d < 4; d++) {
      // a head for traffic arriving from direction d (travelling along DIRS[d] into this node)
      const [dx, dz] = DIRS[d], fi = i - dx, fj = j - dz; if (fi < 0 || fj < 0 || fi > N || fj > N || !validDir(fi, fj, d)) continue;
      const rx = -dz, rz = dx, nx = nodeX(i), nz = nodeX(j);
      heads.push({ i, j, axis: dz !== 0 ? 0 : 1, px: nx - dx * (ROAD / 2 + 1.6) + rx * (ROAD / 2 + 0.9), pz: nz - dz * (ROAD / 2 + 1.6) + rz * (ROAD / 2 + 0.9), hx: nx - dx * (ROAD / 2 + 1.6) + rx * (LANE - 0.3), hz: nz - dz * (ROAD / 2 + 1.6) + rz * (LANE - 0.3), yaw: Math.atan2(-dx, -dz), rx, rz });
    }
  }
  SIG.heads = heads;
  const n = heads.length, dum = new THREE.Object3D();
  const metal = new THREE.MeshLambertMaterial({ color: 0x2b3036 }), black = new THREE.MeshLambertMaterial({ color: 0x0f1113 }), white = new THREE.MeshLambertMaterial({ color: 0xe9e9e4 });
  const poleM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.085, 0.11, 1, 10), metal, n * 2);       // pole + base
  const armM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.06, 1, 8).rotateZ(Math.PI / 2), metal, n);
  const houseM = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), black, n * 2 + n * 6);             // housings + visors
  const boardM = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), white, n * 2);                     // white-bordered backboards
  const lens = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.105, 0.105, 0.03, 16).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), n * 6);
  poleM.castShadow = armM.castShadow = houseM.castShadow = HQ();
  const put = (im, idx, x, y, z, yaw, sx, sy, sz) => { dum.position.set(x, y, z); dum.rotation.set(0, yaw, 0); dum.scale.set(sx, sy, sz); dum.updateMatrix(); im.setMatrixAt(idx, dum.matrix); };
  // head-local offset (lx across, lz towards the traffic) -> world
  const at = (h, bx, bz, lx, lz) => [bx + lx * Math.cos(h.yaw) + lz * Math.sin(h.yaw), bz - lx * Math.sin(h.yaw) + lz * Math.cos(h.yaw)];
  let vi = n * 2;
  heads.forEach((h, k) => {
    put(poleM, k * 2, h.px, CURB + 3.0, h.pz, 0, 1, 6.0, 1); put(poleM, k * 2 + 1, h.px, CURB + 0.15, h.pz, 0, 2.2, 0.3, 2.2);
    const al = Math.hypot(h.hx - h.px, h.hz - h.pz) + 0.15; put(armM, k, (h.px + h.hx) / 2, CURB + 5.85, (h.pz + h.hz) / 2, h.yaw, al, 1, 1);
    // main head over the lane, and a second one on the pole at eye level
    const H2 = at(h, h.px, h.pz, 0, 0.18);
    const heads2 = [[h.hx, CURB + 5.15, h.hz, 1.0], [H2[0], CURB + 2.75, H2[1], 0.82]];
    heads2.forEach(([x, y, z, sc], m) => {
      put(houseM, k * 2 + m, x, y, z, h.yaw, 0.36 * sc, 1.06 * sc, 0.26 * sc);
      const [bx, bz] = at(h, x, z, 0, -0.15 * sc); put(boardM, k * 2 + m, bx, y, bz, h.yaw, 0.62 * sc, 1.32 * sc, 0.03);
      for (let c = 0; c < 3; c++) {
        const ly = y + (0.33 - c * 0.33) * sc, [lx, lz] = at(h, x, z, 0, 0.135 * sc), [vx, vz] = at(h, x, z, 0, 0.2 * sc);
        dum.position.set(lx, ly, lz); dum.rotation.set(0, h.yaw, 0); dum.scale.setScalar(sc); dum.updateMatrix(); lens.setMatrixAt(k * 6 + m * 3 + c, dum.matrix); lens.setColorAt(k * 6 + m * 3 + c, _off);
        put(houseM, vi++, vx, ly + 0.12 * sc, vz, h.yaw, 0.27 * sc, 0.025, 0.16 * sc);
      }
    });
  });
  for (const im of [poleM, armM, houseM, boardM, lens]) { im.instanceMatrix.needsUpdate = true; worldGroup.add(im); }
  SIG.lenses = lens;
}
const _lc = [new THREE.Color(0xff2a1a), new THREE.Color(0xffb020), new THREE.Color(0x2bff6a)];
function updateSignals(dt) {
  SIG.t -= dt; if (SIG.t > 0 || !SIG.lenses) return; SIG.t = 0.2;
  const L = SIG.lenses;
  SIG.heads.forEach((h, k) => {
    const s = sigState(h.i, h.j, h.axis);
    for (let m = 0; m < 2; m++) { const b = k * 6 + m * 3; L.setColorAt(b, s === 2 ? _lc[0] : _off); L.setColorAt(b + 1, s === 1 ? _lc[1] : _off); L.setColorAt(b + 2, s === 0 ? _lc[2] : _off); }
  });
  L.instanceColor.needsUpdate = true;
}
// AI cars: stop at the line on red / amber. Returns a speed cap.
function signalCap(v, s, tp) {
  if (!hasSignal(s.ti, s.tj)) return 99;
  const toEnd = s.len - tp; if (toEnd > 45 || toEnd < -2) return 99;
  const st = sigState(s.ti, s.tj, s.dz !== 0 ? 0 : 1); if (st === 0) return 99;
  const dStop = toEnd - 3.4 - v.t.L * 0.5;
  if (dStop < -0.6) return 99;                                     // already over the line: clear the junction
  if (st === 1 && dStop < v.speed * v.speed / 14) return 99;       // too close to stop on amber
  v.ai.atLight = true;
  return dStop < 1.2 ? 0 : Math.min(14, dStop * 0.75);
}
// ---------------------------------------------------------------- pedestrians
function sigRedLeft(i, j, axis) { return SIG.cycle - sigLocal(i, j, axis); }
function pedCrossOK(w) {
  if (!hasSignal(w.node[0], w.node[1])) return true;
  return sigState(w.node[0], w.node[1], w.axis) === 2 && sigRedLeft(w.node[0], w.node[1], w.axis) > 7;
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get hasSignal() { return hasSignal; }, get signalCap() { return signalCap; } });

export { SIG, buildSignals, pedCrossOK, sigState, updateSignals };

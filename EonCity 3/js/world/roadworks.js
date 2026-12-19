// world/roadworks.js — roadworks stunt ramps
// Code moved verbatim from the single-file EonCity.html (former section 11_business)
import * as THREE from 'three';
import { hooks, defineHooks } from '../core/hooks.js';
import { dist2, rand } from '../core/utils.js';
import { game } from '../core/state.js';
import { HQ, camera } from '../core/renderer.js';
import { SFX } from '../audio/sfx.js';
import { ROAD, worldGroup } from './grid.js';
import { canvasTex, signTex } from './textures.js';
import { lambert } from './batches.js';
import { blockAt } from './city.js';
import { vehicles } from '../entities/vehicle.js';
import { DIRS, nodeX } from './navigation.js';
import { player } from '../gameplay/player.js';
// =====================================================================
//  CITY LIFE — stunt jumps, businesses you can buy, Eon Motors dealership
// =====================================================================

// ---------------------------------------------------------------- stunt jumps
const RAMP_L = 8, RAMP_W = 3.4, RAMP_H = 2.4;
// [node i, node j, direction] — the ramp sits on the road centre line and launches the car over the next junction
const RAMP_DEFS = [[1, 2, 1], [3, 6, 0], [5, 3, 3], [8, 5, 2], [2, 8, 3], [6, 1, 0], [4, 7, 1], [7, 3, 1], [3, 4, 2], [6, 6, 3]];
const RAMPS = [];
let _rampHit = null;
// textures for the two kinds of roadworks: steel road plates and a dirt/rubble pile
const plateTex = canvasTex(128, 256, (g, w, h) => {
  g.fillStyle = '#6d7379'; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 2;
  for (let y = 4; y < h; y += 12) for (let x = (y / 12 % 2) * 8 + 4; x < w; x += 16) { g.beginPath(); g.moveTo(x - 4, y + 2); g.lineTo(x + 4, y - 2); g.stroke(); }
  g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, h / 2 - 2, w, 4); g.fillRect(w / 2 - 2, 0, 4, h);
  g.fillStyle = 'rgba(120,60,20,.35)'; for (let i = 0; i < 40; i++) { g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 2 + Math.random() * 7, 0, 7); g.fill(); }
  g.fillStyle = '#ffc61a'; g.fillRect(0, h - 14, w, 14); g.fillStyle = '#222'; for (let x = 0; x < w; x += 24) { g.beginPath(); g.moveTo(x, h - 14); g.lineTo(x + 12, h - 14); g.lineTo(x + 4, h); g.lineTo(x - 8, h); g.fill(); }
});
const dirtTex = canvasTex(128, 256, (g, w, h) => {
  g.fillStyle = '#7a5b3c'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) { const c = 70 + Math.random() * 70 | 0; g.fillStyle = `rgb(${c + 30},${c + 8},${c - 20})`; g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 4, 2 + Math.random() * 3); }
  g.fillStyle = 'rgba(0,0,0,.25)'; for (let y = 10; y < h; y += 22) g.fillRect(0, y, w, 3); // tyre-packed ridges
});
const cribTex = canvasTex(128, 64, (g, w, h) => {
  g.fillStyle = '#4a3a2a'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 16) { g.fillStyle = y % 32 ? '#8a6a45' : '#7a5c3b'; g.fillRect(0, y + 1, w, 14); }
  g.fillStyle = 'rgba(0,0,0,.3)'; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 2, h);
});
const WORKS = { props: [], lamps: [] };
function rampGeometry() {
  const w = RAMP_W / 2, L = RAMP_L, H = RAMP_H, pos = [], uv = [];
  const quad = (a, b, c, d, uvs) => { pos.push(...a, ...b, ...c, ...a, ...c, ...d); uv.push(...uvs[0], ...uvs[1], ...uvs[2], ...uvs[0], ...uvs[2], ...uvs[3]); };
  const tri = (a, b, c, uvs) => { pos.push(...a, ...b, ...c); uv.push(...uvs); };
  quad([-w, 0, 0], [w, 0, 0], [w, H, L], [-w, H, L], [[0, 0], [1, 0], [1, 1], [0, 1]]); // top slope (textured)
  const top = pos.length / 3;
  quad([-w, 0, L], [-w, H, L], [w, H, L], [w, 0, L], [[0, 0], [0, 1], [1, 1], [1, 0]]); // back
  tri([-w, 0, 0], [-w, H, L], [-w, 0, L], [0, 0, 1, 1, 1, 0]); tri([w, 0, 0], [w, 0, L], [w, H, L], [0, 0, 1, 0, 1, 1]); // sides
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals(); g.addGroup(0, top, 0); g.addGroup(top, pos.length / 3 - top, 1);
  return g;
}
function buildRamps() {
  const geo = rampGeometry();
  const kinds = [
    [new THREE.MeshLambertMaterial({ map: plateTex, side: THREE.DoubleSide }), new THREE.MeshLambertMaterial({ map: cribTex, side: THREE.DoubleSide })],
    [new THREE.MeshLambertMaterial({ map: dirtTex, side: THREE.DoubleSide }), new THREE.MeshLambertMaterial({ map: dirtTex, side: THREE.DoubleSide })],
  ];
  const red = lambert(0xd8322c), white = lambert(0xf0f0ec), orange = lambert(0xff6a1a), dark = lambert(0x2b2d31), pipeM = lambert(0x3d6f9e);
  const amber = new THREE.MeshBasicMaterial({ color: 0xffa21a, toneMapped: false }); WORKS.amber = amber;
  const patchM = new THREE.MeshLambertMaterial({ color: 0x3a3029, polygonOffset: true, polygonOffsetFactor: -2 });
  const barrierG = new THREE.BoxGeometry(0.45, 0.9, 1.9), coneG = new THREE.ConeGeometry(0.22, 0.72, 10), bandG = new THREE.CylinderGeometry(0.13, 0.16, 0.12, 10), baseG = new THREE.BoxGeometry(0.46, 0.05, 0.46);
  RAMP_DEFS.forEach(([i, j, d], id) => {
    const [dx, dz] = DIRS[d], nx = nodeX(i + dx), nz = nodeX(j + dz);
    const ex = nx - dx * (ROAD / 2 + 0.6), ez = nz - dz * (ROAD / 2 + 0.6), sx = ex - dx * RAMP_L, sz = ez - dz * RAMP_L;
    const kind = id % 2, yaw = Math.atan2(dx, dz);
    const site = new THREE.Group(); site.position.set(sx, 0, sz); site.rotation.y = yaw; worldGroup.add(site);
    // local frame: +z along the ramp, +x lateral
    const ramp = new THREE.Mesh(geo, kinds[kind]); ramp.position.y = 0.005; ramp.castShadow = HQ(); ramp.receiveShadow = HQ(); site.add(ramp);
    const patch = new THREE.Mesh(new THREE.PlaneGeometry(4.2, RAMP_L + 9).rotateX(-Math.PI / 2), patchM); patch.position.set(0, 0.012, RAMP_L / 2 - 2.5); site.add(patch);
    if (kind === 0) { // steel plates propped on a stack of pipes
      for (const [z, y] of [[RAMP_L - 0.55, 0.45], [RAMP_L - 0.55, 1.35], [RAMP_L - 1.45, 0.45]]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 4.3, 14).rotateZ(Math.PI / 2), pipeM); p.position.set(0, y, z); p.castShadow = HQ(); site.add(p); }
    } else { // rubble at the foot of the dirt pile
      for (let k = 0; k < 7; k++) { const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.25 + Math.random() * 0.3), lambert(0x6b6258)); r.position.set((Math.random() < 0.5 ? -1 : 1) * (1.8 + Math.random() * 0.3), 0.15, Math.random() * RAMP_L); r.rotation.set(Math.random() * 3, Math.random() * 3, 0); site.add(r); }
    }
    // red/white water barriers down both sides (solid), amber lamps on the end ones
    for (const lx of [-2.0, 2.0]) {
      for (let z = -3; z < RAMP_L + 1.5; z += 2) {
        const b = new THREE.Mesh(barrierG, ((z + 3) / 2) % 2 ? white : red); b.position.set(lx, 0.45, z + 0.95); b.castShadow = HQ(); site.add(b);
      }
      for (const z of [-2.2, RAMP_L + 1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.22, 0.2), amber); l.position.set(lx, 1.02, z); site.add(l); WORKS.lamps.push(l); }
      // collision box for the barrier run (world AABB)
      const u0 = -3, u1 = RAMP_L + 1.9, w0 = lx - 0.23, w1 = lx + 0.23;
      const xs = [sx + dx * u0 + -dz * w0, sx + dx * u1 + -dz * w1], zs = [sz + dz * u0 + dx * w0, sz + dz * u1 + dx * w1];
      const box = { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs), top: 1.0 };
      const blk = blockAt((xs[0] + xs[1]) / 2, (zs[0] + zs[1]) / 2); if (blk) blk.boxes.push(box);
    }
    // knockable cones (tapering in) and a ROAD CLOSED board across the approach
    const local = (lx, lz) => [sx + dx * lz - dz * lx, sz + dz * lz + dx * lx];
    for (const [lx, lz] of [[-2.5, -12], [-2.3, -9], [-2.1, -6], [2.5, -12], [2.3, -9], [2.1, -6], [0, RAMP_L + 2.4], [-1.1, RAMP_L + 2.4], [1.1, RAMP_L + 2.4]]) {
      const g = new THREE.Group(); const c = new THREE.Mesh(coneG, orange); c.position.y = 0.38; g.add(c); const bnd = new THREE.Mesh(bandG, white); bnd.position.y = 0.42; g.add(bnd); g.add(new THREE.Mesh(baseG, dark));
      const [x, z] = local(lx, lz); addWorksProp(g, x, z, yaw, 0.35, 0.8);
    }
    const sign = new THREE.Group();
    const board = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.75), new THREE.MeshLambertMaterial({ map: signTex('ROAD CLOSED', '#f4f1ea', '#d8322c', 256, 112), side: THREE.DoubleSide })); board.position.y = 1.1; board.rotation.x = -0.12; sign.add(board);
    for (const s of [-0.8, 0.8]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.4, 0.06), dark); leg.position.set(s, 0.7, 0); leg.rotation.x = 0.12; sign.add(leg); }
    const sl = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.18), amber); sl.position.y = 1.6; sign.add(sl); WORKS.lamps.push(sl);
    const [gx, gz] = local(0, -16); addWorksProp(sign, gx, gz, yaw + Math.PI, 0.9, 1.4);
    RAMPS.push({ id, sx, sz, ex, ez, dx, dz, nx, nz, mesh: site });
  });
}
function addWorksProp(g, x, z, yaw, r, h) {
  g.position.set(x, 0, z); g.rotation.y = yaw; worldGroup.add(g);
  WORKS.props.push({ g, r, h, home: { x, z, yaw }, x, y: 0, z, vx: 0, vy: 0, vz: 0, spin: 0, tilt: 0, down: false, t: 0 });
}
// cones and signs get sent flying by cars, then quietly reset later
function updateWorks(dt) {
  const blink = Math.floor(game.elapsed * 2) % 2 === 0;
  WORKS.amber.color.setHex(blink ? 0xffa21a : 0x4a2a08);
  const cp = camera.position;
  for (const p of WORKS.props) {
    if (p.down) {
      p.t += dt;
      if (p.y > 0 || p.vy > 0) { p.vy -= 18 * dt; p.x += p.vx * dt; p.y = Math.max(0, p.y + p.vy * dt); p.z += p.vz * dt; if (p.y === 0 && p.vy < 0) { p.vy = Math.abs(p.vy) > 2 ? -p.vy * 0.25 : 0; p.vx *= 0.6; p.vz *= 0.6; } }
      else { p.vx *= Math.exp(-4 * dt); p.vz *= Math.exp(-4 * dt); p.x += p.vx * dt; p.z += p.vz * dt; }
      p.tilt = Math.min(Math.PI / 2, p.tilt + dt * 9); p.g.rotation.y += p.spin * dt; p.spin *= Math.exp(-2 * dt);
      p.g.rotation.x = p.tilt; p.g.position.set(p.x, p.y + (p.tilt > 1 ? p.r * 0.5 : 0), p.z);
      if (p.t > 45 && dist2(p.home.x, p.home.z, cp.x, cp.z) > 90 * 90) { p.down = false; p.x = p.home.x; p.z = p.home.z; p.y = 0; p.tilt = 0; p.g.position.set(p.x, 0, p.z); p.g.rotation.set(0, p.home.yaw, 0); }
      continue;
    }
    if (dist2(p.x, p.z, cp.x, cp.z) > 120 * 120) continue;
    for (const v of vehicles) {
      if (v.dead && v.speed < 1) continue;
      const rr = p.r + 1.1; if (dist2(v.pos.x, v.pos.z, p.x, p.z) > rr * rr || v.speed < 2 || v.pos.y > p.h + 0.3) continue;
      p.down = true; p.t = 0; p.vx = v.vel.x * 0.8 + rand(-1, 1); p.vz = v.vel.y * 0.8 + rand(-1, 1); p.vy = 2 + v.speed * 0.12; p.spin = rand(-8, 8); p.y = 0.01;
      if (v === player.car) { SFX.thud(0.15); v.vF *= 0.995; }
      break;
    }
  }
}
// height of any ramp under (x, z); sets _rampHit
function rampHeight(x, z) {
  for (const r of RAMPS) {
    const ox = x - r.sx, oz = z - r.sz, u = ox * r.dx + oz * r.dz;
    if (u < 0 || u > RAMP_L) continue;
    if (Math.abs(-ox * r.dz + oz * r.dx) > RAMP_W / 2) continue;
    _rampHit = r; return RAMP_H * u / RAMP_L;
  }
  _rampHit = null; return 0;
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get RAMPS() { return RAMPS; }, get _rampHit() { return _rampHit; }, get rampHeight() { return rampHeight; } });

export { RAMPS, buildRamps, rampHeight, updateWorks };

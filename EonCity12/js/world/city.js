// world/city.js — city generation, buildings, lamps, ground height, collision, specials
// Code moved verbatim from the single-file EonCity.html (former section 02_world)
import * as THREE from 'three';
import { hooks } from '../core/hooks.js';
import { V3, clamp, lerp, mulberry32, spick, sr, srand } from '../core/utils.js';
import { BLOCK, BRIDGE_Z, CURB, HALF, LINK_X, LINK_Z, LOTS, N, PARKS, ROAD, SIDEW, SPECIAL, allBoxes, blockC, blocks, cellOf, lamps, roadC, worldGroup } from './grid.js';
import { asphaltTex, signTex } from './textures.js';
import { asphaltMat } from './surfaces.js';
import { Batch, bBuildings, bDash, bFoliage, bGrass, bLotTop, bNeon, bPalmL, bPalmT, bPath, bProps, bSidewalk, bTrunk, bWhite, lambert, lampHeadGeo, lampHeadMat, lampPoleGeo, poolGeo, poolMat, signMats, stdMat, unitBox } from './batches.js';

function colBox(w, h, d, x, y, z, color) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.translate(x, y, z); g.deleteAttribute('uv');
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
// ---------------------------------------------------------------- generation
const PAL_GLASS = [0x5b7a99, 0x6c8fa8, 0x3f5c78, 0x88a0b5, 0x4d6b7f, 0x7aa0b0];
const PAL_MID = [0xb8a48a, 0xa0948a, 0x9a6b55, 0xc9c1b2, 0x8c8f94, 0xb07a5f, 0xa3a7a0];
const PAL_OUT = [0xd8cbb0, 0xc77d5b, 0xe0d6c4, 0x9fb3a0, 0xd9a48a, 0xe6c98f, 0xb9c4cf];
const NEON = [0xff2e88, 0x22e4ff, 0xb06cff, 0xffc23d, 0x5cff8a];
const BLDS = [];
function addBuilding(b, x0, x1, z0, z1, h, color, collide = true) {
  BLDS.push({ b, x0, x1, z0, z1, h, color });
  const box = { minX: x0, maxX: x1, minZ: z0, maxZ: z1, top: CURB + h };
  if (collide) { b.boxes.push(box); allBoxes.push(box); }
  bBuildings.add((x0 + x1) / 2, CURB, (z0 + z1) / 2, x1 - x0, h, z1 - z0, 0, color);
  return box;
}
function addLamp(b, x, z, ry) {
  const L = { x, z, ry, fallen: false, idx: lamps.length, block: b };
  lamps.push(L); b.lamps.push(L);
}
function addTree(b, x, z, s) {
  bTrunk.add(x, CURB, z, s, 2.6 * s, s);
  bFoliage.add(x, CURB + 3.6 * s, z, 2.2 * s, 2.0 * s, 2.2 * s, sr(0, 6), hooks.treeTint(x, z));
  b.trees.push({ x, z, r: 0.5 * s });
}
// ---------------------------------------------------------------- building dressing (own RNG so the city layout never changes)
const bTank = new Batch(new THREE.CylinderGeometry(0.5, 0.5, 1, 14).translate(0, 0.5, 0), stdMat(0xffffff, { roughness: 0.8 }), { cast: true });
const bDeco = new Batch(unitBox, stdMat(0xffffff, { roughness: 0.75 }), { cast: true, receive: true });
const AWNINGS = [0x2f6b3a, 0x8a1f2a, 0x1f3f75, 0xc9a227, 0x3a3f47, 0xd9673a, 0x5a2d91, 0x2a8a8a];
function decorateBuildings() {
  const R = mulberry32(5150), rr = (a, b) => a + (b - a) * R(), rp = a => a[Math.floor(R() * a.length)];
  for (const B of BLDS) {
    const b = B.b; if (b.type !== 'city' || b.special) continue;
    const { x0, x1, z0, z1, h } = B, w = x1 - x0, d = z1 - z0, top = CURB + h, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    // parapet ring around the roof
    const ph = 0.7, pt = 0.3, pc = new THREE.Color(B.color).multiplyScalar(0.85).getHex();
    bDeco.add(cx, top, z0 + pt / 2, w, ph, pt, 0, pc); bDeco.add(cx, top, z1 - pt / 2, w, ph, pt, 0, pc);
    bDeco.add(x0 + pt / 2, top, cz, pt, ph, d - pt * 2, 0, pc); bDeco.add(x1 - pt / 2, top, cz, pt, ph, d - pt * 2, 0, pc);
    // rooftop clutter: water tank on legs, vents, stairwell hut
    if (h < 40 && R() < 0.4 && w > 10 && d > 10) {
      const tx = cx + rr(-w / 4, w / 4), tz = cz + rr(-d / 4, d / 4), tr = rr(1.3, 2);
      for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) bDeco.add(tx + lx * tr * 0.6, top, tz + lz * tr * 0.6, 0.18, 2.2, 0.18, 0, 0x3a3a3a);
      bTank.add(tx, top + 2.2, tz, tr * 2, rr(2.4, 3.4), tr * 2, 0, rp([0x8a6a4a, 0x7a5a3c, 0x9a9a9a]));
      bTank.add(tx, top + 4.8, tz, tr * 1.2, 0.5, tr * 1.2, 0, 0x5a4a3a);
    }
    if (R() < 0.6 && w > 8 && d > 8) bDeco.add(cx + rr(-w / 3, w / 3), top, cz + rr(-d / 3, d / 3), rr(2.5, 3.5), 2.6, rr(2.5, 3.5), 0, new THREE.Color(B.color).multiplyScalar(0.75).getHex());
    // street-facing ground floors: awnings and small lit signs over the shop windows
    const faces = [
      { gap: z0 - (b.cz - BLOCK / 2 + SIDEW), len: w, at: t => [x0 + t, z0], n: [0, -1] }, { gap: (b.cz + BLOCK / 2 - SIDEW) - z1, len: w, at: t => [x0 + t, z1], n: [0, 1] },
      { gap: x0 - (b.cx - BLOCK / 2 + SIDEW), len: d, at: t => [x0, z0 + t], n: [-1, 0] }, { gap: (b.cx + BLOCK / 2 - SIDEW) - x1, len: d, at: t => [x1, z0 + t], n: [1, 0] },
    ];
    for (const F of faces) {
      if (F.gap > 4.5 || F.len < 8) continue;
      const col = rp(AWNINGS), bays = Math.floor(F.len / 5);
      for (let k = 0; k < bays; k++) {
        if (R() < 0.45) continue;
        const t = (k + 0.5) * (F.len / bays), [px, pz] = F.at(t), dep = 1.4, wd = 4.2;
        const ax = px + F.n[0] * dep / 2, az = pz + F.n[1] * dep / 2, alongX = F.n[1] !== 0;
        bDeco.add(ax, CURB + 3.0, az, alongX ? wd : dep, 0.14, alongX ? dep : wd, 0, col);
        bDeco.add(px + F.n[0] * (dep - 0.05), CURB + 2.72, pz + F.n[1] * (dep - 0.05), alongX ? wd : 0.06, 0.3, alongX ? 0.06 : wd, 0, col);
        if (R() < 0.35) bNeon.add(px + F.n[0] * 0.12, CURB + 3.45, pz + F.n[1] * 0.12, alongX ? 2.2 : 0.12, 0.42, alongX ? 0.12 : 2.2, 0, rp(NEON));
      }
    }
    // fire escapes on mid-rise buildings (side faces)
    if (h > 12 && h < 34 && R() < 0.45) {
      const F = R() < 0.5 ? { x: x0, n: -1 } : { x: x1, n: 1 }, len = Math.min(5, d * 0.4), zc = cz + rr(-d / 4, d / 4);
      if (d > 10) for (let y = CURB + 3.6; y < top - 2; y += 3.4) {
        const px = F.x + F.n * 0.6;
        bDeco.add(px, y, zc, 1.2, 0.07, len, 0, 0x2a2a2a);                              // platform
        bDeco.add(F.x + F.n * 1.17, y + 0.07, zc, 0.05, 0.95, len, 0, 0x2a2a2a);       // railing
        bDeco.add(px, y + 1.0, zc, 1.2, 0.05, 0.05, 0, 0x2a2a2a);
        for (const s of [-1, 1]) bDeco.add(F.x + F.n * 0.6, y + 0.07, zc + s * len / 2, 1.2, 0.95, 0.05, 0, 0x2a2a2a);
        bDeco.add(F.x + F.n * 0.6, y - 3.3, zc + len / 2 - 0.4, 0.5, 3.3, 0.08, 0, 0x2a2a2a);   // ladder
      }
    }
  }
}
function generateCity() {
  for (let i = 0; i < N; i++) {
    blocks.push([]);
    for (let j = 0; j < N; j++) {
      const cx = blockC(i), cz = blockC(j), key = i + ',' + j;
      const b = { i, j, cx, cz, type: 'city', boxes: [], trees: [], lamps: [], slots: [], special: SPECIAL[key] || null };
      blocks[i].push(b);
      if (PARKS.has(key)) b.type = 'park'; else if (LOTS.has(key)) b.type = 'lot';
      bSidewalk.add(cx, 0, cz, BLOCK, CURB, BLOCK);
      const d = Math.hypot(cx, cz) / HALF;
      const maxH = lerp(100, 13, Math.pow(clamp(d, 0, 1), 0.75));
      const pal = d < 0.42 ? PAL_GLASS : d < 0.85 ? PAL_MID : PAL_OUT;
      const inner = BLOCK / 2 - SIDEW;
      const x0 = cx - inner, x1 = cx + inner, z0 = cz - inner, z1 = cz + inner;
      if (b.type === 'park') {
        bGrass.add(cx, CURB, cz, BLOCK - 6, 0.06, BLOCK - 6);
        bPath.add(cx, CURB + 0.03, cz, 4, 0.06, BLOCK - 6); bPath.add(cx, CURB + 0.03, cz, BLOCK - 6, 0.06, 4);
        // fountain
        bProps.add(cx, CURB, cz, 7, 0.8, 7, Math.PI / 4, 0xb9b4a8);
        bProps.add(cx, CURB, cz, 1.2, 2.6, 1.2, 0, 0xd8d2c4);
        b.trees.push({ x: cx, z: cz, r: 4.6 });
        for (let k = 0; k < 26; k++) {
          const tx = cx + sr(-25, 25), tz = cz + sr(-25, 25);
          if (Math.abs(tx - cx) < 4 || Math.abs(tz - cz) < 4) continue;
          addTree(b, tx, tz, sr(0.8, 1.4));
        }
        // benches
        for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; bProps.add(cx + Math.sin(a) * 8, CURB, cz + Math.cos(a) * 8, 2.4, 0.5, 0.7, a, 0x6b4a32); }
      } else if (b.type === 'lot') {
        bLotTop.add(cx, CURB, cz, BLOCK - 6, 0.04, BLOCK - 6);
        for (const row of [-1, 1]) for (let k = -4; k <= 4; k++) {
          const sx = cx + k * 5.6, sz = cz + row * 13;
          bWhite.add(sx - 2.8, CURB + 0.08, sz, 0.16, 1, 5.5);
          b.slots.push({ x: sx, z: sz + row * 0.2, h: row > 0 ? Math.PI : 0, car: null, used: false });
        }
        // booth
        addBuilding(b, cx + 20, cx + 25, cz - 3, cz + 3, 3.2, 0xd8cbb0);
      } else if (b.special === 'tower') {
        // the ground floor is a walk-in glass lobby (see interiors); the tower proper starts above it
        const up = { minX: cx - 18, maxX: cx + 18, minZ: cz - 18, maxZ: cz + 18, top: CURB + 70, bottom: CURB + 6.9 }; b.boxes.push(up); allBoxes.push(up);
        bBuildings.add(cx, CURB + 6.9, cz, 36, 63.1, 36, 0, 0x2c3e55);
        bBuildings.add(cx, CURB + 70, cz, 28, 45, 28, 0, 0x34506e);
        bBuildings.add(cx, CURB + 115, cz, 18, 40, 18, 0, 0x3d5d80);
        bProps.add(cx, CURB + 155, cz, 1.2, 26, 1.2, 0, 0xcccccc);
        bNeon.add(cx, CURB + 70, cz, 28.6, 0.6, 28.6, 0, 0xff2e88);
        bNeon.add(cx, CURB + 115, cz, 18.6, 0.6, 18.6, 0, 0x22e4ff);
        const tex = signTex('EON', 'rgba(0,0,0,0)', '#ff2e88', 512, 200);
        const sm = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }); signMats.push(sm);
        for (let k = 0; k < 4; k++) {
          const p = new THREE.Mesh(new THREE.PlaneGeometry(16, 6.25), sm);
          const a = k * Math.PI / 2; p.position.set(cx + Math.sin(a) * 9.1, CURB + 140, cz + Math.cos(a) * 9.1); p.rotation.y = a;
          worldGroup.add(p);
        }
        // plaza ring
        bPath.add(cx, CURB, cz, BLOCK - 6, 0.05, BLOCK - 6);
        for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 + 0.39; addTree(b, cx + Math.sin(a) * 24, cz + Math.cos(a) * 24, 1); }
      } else if (b.special) {
        const info = SPECIAL_INFO[b.special];
        const h = info.h;
        addBuilding(b, x0 + 2, x1 - 2, z0 + 1, z1 - 8, h, info.color);
        // sign facing south (toward -z road)
        const sm = new THREE.MeshBasicMaterial({ map: signTex(info.label, info.bg, info.fg), toneMapped: false }); signMats.push(sm);
        const p = new THREE.Mesh(new THREE.PlaneGeometry(16, 4), sm);
        p.position.set(cx, CURB + Math.min(h - 3, 7.5), z0 + 0.9); p.rotation.y = Math.PI; worldGroup.add(p);
        if (b.special === 'spray' || b.special === 'safehouse') { // garage door
          bProps.add(cx, CURB, z0 + 0.95, 9, 4.4, 0.2, 0, 0x50545c);
        }
        if (b.special === 'safehouse') bProps.add(cx - 16, CURB, z0 + 0.95, 1.7, 2.6, 0.2, 0, 0x3b2a20);
        bNeon.add(cx, CURB + Math.min(h - 3, 7.5) - 2.4, z0 + 0.9, 17, 0.25, 0.25, 0, info.neon);
      } else {
        // normal city block: subdivide into lots
        const r = srand(); let lots;
        const g = 3;
        if (r < 0.18 && d < 0.5) lots = [[x0, x1, z0, z1]];
        else if (r < 0.48) {
          if (srand() < 0.5) { const s = lerp(x0 + 20, x1 - 20, srand()); lots = [[x0, s - g / 2, z0, z1], [s + g / 2, x1, z0, z1]]; }
          else { const s = lerp(z0 + 20, z1 - 20, srand()); lots = [[x0, x1, z0, s - g / 2], [x0, x1, s + g / 2, z1]]; }
        } else {
          const sx = lerp(x0 + 20, x1 - 20, srand()), sz = lerp(z0 + 20, z1 - 20, srand());
          lots = [[x0, sx - g / 2, z0, sz - g / 2], [sx + g / 2, x1, z0, sz - g / 2], [x0, sx - g / 2, sz + g / 2, z1], [sx + g / 2, x1, sz + g / 2, z1]];
        }
        for (const L of lots) {
          const a0 = L[0] + sr(0, 2.5), a1 = L[1] - sr(0, 2.5), c0 = L[2] + sr(0, 2.5), c1 = L[3] - sr(0, 2.5);
          let h = Math.max(7, maxH * (0.3 + 0.7 * srand()));
          if (srand() < 0.12) h = Math.max(6, h * 0.4);
          const col = spick(pal);
          addBuilding(b, a0, a1, c0, c1, h, col);
          const w = a1 - a0, dd = c1 - c0, mx = (a0 + a1) / 2, mz = (c0 + c1) / 2;
          if (h > 28 && srand() < 0.55) {
            const th = h * sr(0.2, 0.45);
            bBuildings.add(mx, CURB + h, mz, w * 0.65, th, dd * 0.65, 0, col);
            if (srand() < 0.5) bProps.add(mx, CURB + h + th, mz, 0.4, sr(6, 14), 0.4, 0, 0xbbbbbb);
          } else {
            const nAC = 1 + Math.floor(srand() * 3);
            for (let k = 0; k < nAC; k++) bProps.add(mx + sr(-w / 3, w / 3), CURB + h, mz + sr(-dd / 3, dd / 3), sr(1.5, 3), sr(0.8, 1.6), sr(1.5, 3), 0, 0x8e9196);
          }
          if (srand() < (d < 0.6 ? 0.45 : 0.15)) {
            const nc = spick(NEON), side = srand() < 0.5;
            if (srand() < 0.5) bNeon.add(side ? a0 - 0.1 : a1 + 0.1, CURB + 4, mz, 0.35, h * 0.75, 0.35, 0, nc);
            else bNeon.add(mx, CURB + 3.6, c0 - 0.15, w * 0.7, 0.3, 0.25, 0, nc);
          }
        }
      }
      // street lamps around the block edge
      const e = BLOCK / 2 - 0.8;
      for (const k of [-21, 0, 21]) {
        if (!(k === 0 && b.special && b.special !== 'tower')) addLamp(b, cx + k, cz - e, Math.PI);
        addLamp(b, cx + k, cz + e, 0);
        addLamp(b, cx - e, cz + k, -Math.PI / 2);
        addLamp(b, cx + e, cz + k, Math.PI / 2);
      }
    }
  }
  // road markings
  for (let k = 0; k <= N; k++) for (let s = 0; s < N; s++) {
    const a = roadC(s) + ROAD / 2, c = roadC(k);
    for (let t = 2; t < BLOCK; t += 4.5) { bDash.add(a + t, 0.035, c, 2.2, 1, 0.24); bDash.add(c, 0.035, a + t, 0.24, 1, 2.2); }
  }
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
    const x = roadC(i), z = roadC(j);
    for (let st = -6.5; st <= 6.6; st += 1.6) {
      if (i < N) bWhite.add(x + ROAD / 2 + 1.6, 0.04, z + st, 2.6, 1, 0.7);
      if (i > 0) bWhite.add(x - ROAD / 2 - 1.6, 0.04, z + st, 2.6, 1, 0.7);
      if (j < N) bWhite.add(x + st, 0.04, z + ROAD / 2 + 1.6, 0.7, 1, 2.6);
      if (j > 0) bWhite.add(x + st, 0.04, z - ROAD / 2 - 1.6, 0.7, 1, 2.6);
    }
  }
  // beach palms + seawall
  for (let k = 0; k < 64; k++) {
    const side = k % 4, t = sr(-HALF, HALF), off = 387 + (sr(14, 26) - 14) * 0.4; // seaward of the metro viaduct (381 ± 2.3)
    const x = side === 0 ? t : side === 1 ? t : side === 2 ? off : -off, z = side === 0 ? off : side === 1 ? -off : t;
    const h = sr(7, 11), rot = sr(0, 6); if (x > HALF && Math.abs(z - BRIDGE_Z) < 11) continue; if ((x < -HALF && LINK_Z.some(c => Math.abs(z - c) < 9)) || (Math.abs(z) > HALF && LINK_X.some(c => Math.abs(x - c) < 9))) continue; bPalmT.add(x, 0, z, 1, h, 1, 0); bPalmL.add(x, h, z, 1, 1, 1, rot, hooks.treeTint(x, z, 'palm'));
  }

  decorateBuildings();
  [bBuildings, bSidewalk, bGrass, bPath, bLotTop, bProps, bDash, bWhite, bNeon, bTrunk, bFoliage, bPalmT, bPalmL, bTank, bDeco].forEach(b => b.build());
  // lamps
  const lp = new Batch(lampPoleGeo, stdMat(0x3a3d42, { roughness: 0.6 }), { cast: true });
  const lh = new Batch(lampHeadGeo, lampHeadMat);
  const pools = new Batch(poolGeo, poolMat);
  lamps.forEach(L => { lp.add(L.x, CURB, L.z, 1, 1, 1, L.ry); lh.add(L.x, CURB, L.z, 1, 1, 1, L.ry); pools.add(L.x + Math.sin(L.ry) * 2.6, 0.06, L.z + Math.cos(L.ry) * 2.6, 1, 1, 1, 0); });
  lampMeshes.pole = lp.build(); lampMeshes.head = lh.build(); lampMeshes.pool = pools.build();
  lampMeshes.pool.renderOrder = 2;

  // ground planes
  const city = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2 + ROAD, HALF * 2 + ROAD).rotateX(-Math.PI / 2), asphaltMat(new THREE.MeshStandardMaterial({ map: asphaltTex, color: 0xffffff, roughness: 0.95 })));   // patches and wear: world/surfaces.js
  city.receiveShadow = true; worldGroup.add(city);
  // the land around the city is the mainland terrain (18_mainland.js)
  cityGround = city;
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1b6c88, roughness: 0.25, metalness: 0.1 }));
  sea.position.y = -0.7; worldGroup.add(sea); seaMesh = sea;

  // rooftop billboards advertising the other Eon Games
  const ads = [['EON GAMES', '#0b0d14', '#ff2e88'], ['VELOCITY', '#081020', '#22e4ff'], ['EON LEAGUE', '#101808', '#8dff7a'], ['ORRERY', '#120a1c', '#ffc23d'], ['EON ARENA', '#1a0808', '#ff5a4f'], ['EXPANSE', '#08161a', '#5cf0d0']];
  let placed = 0;
  for (const bx of allBoxes) {
    if (placed >= ads.length) break;
    const h = bx.top - CURB, w = bx.maxX - bx.minX;
    if (h < 14 || h > 40 || w < 16 || srand() > 0.25) continue;
    const ad = ads[placed++];
    const sm = new THREE.MeshBasicMaterial({ map: signTex(ad[0], ad[1], ad[2], 512, 160), toneMapped: false, side: THREE.DoubleSide }); signMats.push(sm);
    const bd = new THREE.Mesh(new THREE.PlaneGeometry(14, 4.4), sm);
    bd.position.set((bx.minX + bx.maxX) / 2, bx.top + 4.4, bx.minZ + 2); worldGroup.add(bd);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(14.4, 2.3, 0.3), lambert(0x333333)); leg.position.set(bd.position.x, bx.top + 1.15, bd.position.z + 0.2); worldGroup.add(leg);
  }
}
const lampMeshes = {};
let cityGround = null;
let seaMesh = null;
const SPECIAL_INFO = {
  police: { label: 'POLICE', bg: '#0a1a40', fg: '#7fb2ff', color: 0x6c7a8a, h: 14, neon: 0x3f7bff },
  hospital: { label: 'HOSPITAL', bg: '#f4f4f4', fg: '#d42a2a', color: 0xe8e6e0, h: 22, neon: 0xff4040 },
  safehouse: { label: 'SAFEHOUSE', bg: '#08161c', fg: '#22e4ff', color: 0x7a6b5c, h: 12, neon: 0x22e4ff },
  armory: { label: 'ARMORY', bg: '#0b1408', fg: '#5cff8a', color: 0x5d5a52, h: 9, neon: 0x5cff8a },
  spray: { label: 'SPRAY SHOP', bg: '#140a1c', fg: '#c38bff', color: 0x8c7f99, h: 8, neon: 0xb06cff },
  vinnie: { label: "VINNIE'S AUTO", bg: '#1c0a12', fg: '#ff2e88', color: 0x9a6b55, h: 10, neon: 0xff2e88 },
  club: { label: 'VELVET ROOM', bg: '#1a0614', fg: '#ff4fd8', color: 0x2a1830, h: 12, neon: 0xff4fd8 },
  fixer: { label: 'LUCKY CLUB', bg: '#1c0a12', fg: '#ff2e88', color: 0x4a3a52, h: 16, neon: 0xff2e88 },
};
function knockLamp(L) {
  if (L.fallen) return; L.fallen = true;
  const o = new THREE.Object3D(); o.position.set(L.x, CURB, L.z); o.rotation.set(0, L.ry, 0); o.rotateX(Math.PI / 2 - 0.08); o.updateMatrix();
  lampMeshes.pole.setMatrixAt(L.idx, o.matrix); lampMeshes.head.setMatrixAt(L.idx, o.matrix);
  lampMeshes.pole.instanceMatrix.needsUpdate = true; lampMeshes.head.instanceMatrix.needsUpdate = true;
  o.scale.set(0, 0, 0); o.updateMatrix(); lampMeshes.pool.setMatrixAt(L.idx, o.matrix); lampMeshes.pool.instanceMatrix.needsUpdate = true;
}
// ---------------------------------------------------------------- queries
function blockAt(x, z) { const i = cellOf(x), j = cellOf(z); return (i < 0 || j < 0 || i >= N || j >= N) ? null : blocks[i][j]; }
function groundAt(x, z) { if (Math.abs(x) > HALF + 8 || Math.abs(z) > HALF + 8) return hooks.groundOuter(x, z); const b = blockAt(x, z); return (b && Math.abs(x - b.cx) < BLOCK / 2 && Math.abs(z - b.cz) < BLOCK / 2) ? CURB : 0; }
function onRoad(x, z) { return groundAt(x, z) === 0 && Math.abs(x) < HALF + ROAD / 2 && Math.abs(z) < HALF + ROAD / 2; }
const _hit = { nx: 0, nz: 0, depth: 0 };
// push a circle (p.x, p.z, radius r) out of static geometry. Returns hit info or null.
function collideCircle(p, r, y = 0, withLamps = true) {
  if (p.z > hooks.INT.z - 200) return hooks.collideInterior(p, r);
  let hit = null; _hit.lamp = null;
  const b = blockAt(p.x, p.z);
  if (b) {
    for (const a of b.boxes) {
      if (y > a.top || (a.bottom !== undefined && y + 1.9 < a.bottom)) continue;
      const cx = clamp(p.x, a.minX, a.maxX), cz = clamp(p.z, a.minZ, a.maxZ);
      let dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) { const d = Math.sqrt(d2), push = r - d; dx /= d; dz /= d; p.x += dx * push; p.z += dz * push; hit = _hit; _hit.nx = dx; _hit.nz = dz; _hit.depth = push; }
      else {
        const l = p.x - a.minX, rr = a.maxX - p.x, t = p.z - a.minZ, bt = a.maxZ - p.z, m = Math.min(l, rr, t, bt);
        hit = _hit; _hit.depth = m + r;
        if (m === l) { p.x = a.minX - r; _hit.nx = -1; _hit.nz = 0; } else if (m === rr) { p.x = a.maxX + r; _hit.nx = 1; _hit.nz = 0; }
        else if (m === t) { p.z = a.minZ - r; _hit.nx = 0; _hit.nz = -1; } else { p.z = a.maxZ + r; _hit.nx = 0; _hit.nz = 1; }
      }
    }
    if (y < 3) for (const t of b.trees) {
      let dx = p.x - t.x, dz = p.z - t.z; const d2 = dx * dx + dz * dz, rr = r + t.r;
      if (d2 < rr * rr && d2 > 1e-8) { const d = Math.sqrt(d2); dx /= d; dz /= d; p.x = t.x + dx * rr; p.z = t.z + dz * rr; hit = _hit; _hit.nx = dx; _hit.nz = dz; _hit.depth = rr - d; }
    }
    if (withLamps && y < 3) for (const L of b.lamps) {
      if (L.fallen) continue;
      let dx = p.x - L.x, dz = p.z - L.z; const d2 = dx * dx + dz * dz, rr = r + 0.2;
      if (d2 < rr * rr && d2 > 1e-8) { const d = Math.sqrt(d2); dx /= d; dz /= d; p.x = L.x + dx * rr; p.z = L.z + dz * rr; hit = _hit; _hit.nx = dx; _hit.nz = dz; _hit.depth = rr - d; _hit.lamp = L; return hit; }
    }
  }
  { const oh = hooks.collideOuter(p, r, y); if (oh) hit = oh; }
  { const ih = hooks.collideIsland(p, r, y); if (ih) hit = ih; if (hooks.ISL.handled) return hit; }
  { const mh = hooks.collideMainland(p, r, y); if (mh) hit = mh; }
  return hit;
}
// ray vs building boxes; returns distance (or maxT)
function rayBuildings(ox, oy, oz, dx, dy, dz, maxT) {
  let best = maxT;
  const ix = 1 / (dx || 1e-9), iy = 1 / (dy || 1e-9), iz = 1 / (dz || 1e-9);
  for (const a of allBoxes) {
    let t1 = (a.minX - ox) * ix, t2 = (a.maxX - ox) * ix; let tmin = Math.min(t1, t2), tmax = Math.max(t1, t2);
    t1 = ((a.bottom || 0) - oy) * iy; t2 = (a.top - oy) * iy; tmin = Math.max(tmin, Math.min(t1, t2)); tmax = Math.min(tmax, Math.max(t1, t2));
    t1 = (a.minZ - oz) * iz; t2 = (a.maxZ - oz) * iz; tmin = Math.max(tmin, Math.min(t1, t2)); tmax = Math.min(tmax, Math.max(t1, t2));
    if (tmax >= Math.max(tmin, 0) && tmin < best) best = Math.max(tmin, 0);
  }
  return best;
}
function lineClear(ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.hypot(dx, dy, dz) || 1;
  return rayBuildings(ax, ay, az, dx / L, dy / L, dz / L, L) >= L - 0.01;
}
// sidewalk perimeter corner of block (i,j); k: 0..3 (-x-z, +x-z, +x+z, -x+z)
function cornerPos(i, j, k) { const o = BLOCK / 2 - 2; const sx = (k === 1 || k === 2) ? 1 : -1, sz = k >= 2 ? 1 : -1; return [blockC(i) + sx * o, blockC(j) + sz * o]; }
function specialPos(type) {
  for (const col of blocks) for (const b of col) if (b.special === type) return b;
  return null;
}
function specialsOf(type) { const r = []; for (const col of blocks) for (const b of col) if (b.special === type) r.push(b); return r; }
// position on the sidewalk in front (south side) of a special block
function frontOf(b, off = 2.2) { return new V3(b.cx, CURB, b.cz - BLOCK / 2 + off); }

export { _hit, blockAt, cityGround, colBox, collideCircle, cornerPos, frontOf, generateCity, groundAt, knockLamp, lampMeshes, lineClear, rayBuildings, seaMesh, specialPos, specialsOf };

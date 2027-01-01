// Assembles Harrowmouth: geometry, street furniture, light map, ground queries and colliders.
import * as THREE from 'three';
import { Builder, frame } from './builder.js';
import { buildGround, KERB } from './ground.js';
import { buildCounty } from './county.js';
import { railNear } from './railway.js';
import { Architect, populate, within } from './buildings.js';
import { buildLandmarks, reserveSites, POI } from './landmarks.js';
import { Props } from './props.js';
import { Openings } from './openings.js';
import { signSheet } from './signs.js';
import { roomSheets } from './roomart.js';
import { blocks, nodes, edges, edgePoint, blockPoint, blockRing, P, terrain, inland, coast, deckAt, platformAt, cellType, PAVE, PAVED, RB_IN, RB_R, COAST_X, COAST_Z, EAST } from './layout.js';
import { worldMaterial, U, MAP_SIZE, MAP_ORIGIN } from '../render/materials.js';
import { rng, sat, smooth } from '../core/util.js';
import { invP, LO, NU2, NV2 } from './layout.js';
const inTown = (x, z) => { const [u, v] = invP(x, z); return u > LO - 0.09 && u < LO + NU2 + 0.09 && v > LO - 0.09 && v < LO + NV2 + 0.09; };

const TILE = 256; // metres to a square of the surface map
export class City {
  constructor(scene, quality) { this.scene = scene; this.q = quality; this.solids = []; this.parking = []; this.ramps = []; this.lamps = []; this.anim = []; }

  async build(progress) {
    const b = new Builder(), props = (this.props = new Props(this.scene, this.q)), sites = reserveSites(), R = rng(2024);
    const arch = (this.arch = new Architect(b, props)); this.lots = sites;
    await progress('Laying the streets', 0.1); this.mask = buildGround(b);
    await progress('Raising the old town', 0.3); const lm = buildLandmarks(arch, props, this.scene, sites); this.anim = lm.anim; this.ramps = lm.ramps; populate(arch, Object.values(sites)); this.solids = arch.solids;
    await progress('Planting and lighting', 0.55); this.paintSurface(); this.dress(b, arch, props, R);
    await progress('Baking street light', 0.7); this.paintLight(arch);
    this.material = worldMaterial(); U.uShopSigns.value = signSheet(this.q.low, this.q.aniso); U.uRooms.value = roomSheets(this.q.low ? 256 : 512, this.q.aniso); this.meshes = b.meshes(this.material); for (const m of this.meshes) this.scene.add(m);
    this.fine = new Map(); for (const r of arch.recs) { const k = Math.floor(r.x / 60) + ',' + Math.floor(r.z / 60); let c = this.fine.get(k); if (!c) this.fine.set(k, (c = { x: (Math.floor(r.x / 60) + 0.5) * 60, z: (Math.floor(r.z / 60) + 0.5) * 60, recs: [], n: 0, ms: null })); c.recs.push(r); } this.sites = arch.sites; this.open = new Openings(this.scene, arch, this.q);
    props.build(); props.buildLeaves(); this.buildBeacons(props); this.index();
    await progress('Opening the harbour', 0.8);
  }

  /** Greenery, lamps, bins, parked-car bays. */
  dress(b, arch, props, R) {
    const lamp = (x, z, a, warm = 1) => { props.add('lamp', x, terrain(x, z) + KERB, z, a); this.lamps.push([x + Math.sin(a) * 1.9, z + Math.cos(a) * 1.9, 17, warm]); };
    // junctions: four lamps round every roundabout, and a little spill from the traffic lights everywhere else
    for (const n of nodes) {
      if (!n.rb) { this.lamps.push([n.x, n.z, 24, 0.42]); continue; } if (n.free) { const w = n.way.map((d) => Math.atan2(d[1], d[0])).sort((p, q) => p - q); w.forEach((a, k) => { let c = w[(k + 1) % w.length]; while (c <= a + 0.01) c += Math.PI * 2; const m = (a + c) / 2, x = n.x + Math.cos(m) * (RB_R + 0.8), z = n.z + Math.sin(m) * (RB_R + 0.8); lamp(x, z, Math.atan2(n.x - x, n.z - z)); }); continue; } const e = 1e-3, a = P(n.i + e, n.j), c = P(n.i, n.j + e), lu = Math.hypot(a[0] - n.x, a[1] - n.z) / e, lv = Math.hypot(c[0] - n.x, c[1] - n.z) / e, r = (RB_R + 0.6) * Math.SQRT1_2;
      for (const su of [-1, 1]) for (const sv of [-1, 1]) { const q = P(n.i + (su * r) / lu, n.j + (sv * r) / lv); lamp(q[0], q[1], Math.atan2(n.x - q[0], n.z - q[1])); }
    }
    for (const e of edges) {
      if (e.line === 'c') continue; const n = Math.max(1, Math.round(e.len / 27)), outer = (s) => !(e.line === 'u' ? cellType(e.idx + (s > 0 ? 0 : -1), e.a.j) : cellType(e.a.i, e.idx + (s > 0 ? 0 : -1))) && !(e.line === 'v' && e.idx === 9); // nothing but fields on that side
      for (let k = 0; k < n; k++) for (const s of e.main ? [-1, 1] : [k % 2 ? 1 : -1]) { const t = (k + 0.5) / n, p = edgePoint(e, t, s * (e.half + 0.55)), c = edgePoint(e, t, 0); lamp(p[0], p[1], Math.atan2(c[0] - p[0], c[1] - p[1]), e.idx === 9 && e.line === 'v' ? 2 : 1); }
      const at = (t, s, off) => { const p = edgePoint(e, t, s * (e.half + off)), c = edgePoint(e, t, 0); return [p[0], terrain(...p) + KERB, p[1], Math.atan2(c[0] - p[0], c[1] - p[1])]; };
      for (const s of [-1, 1]) {
        for (let d = 12; d < e.len - 12; d += R.range(16, 38)) { const [x, y, z, a] = at(d / e.len, s, 0.7), r = R(); if (r < 0.3) props.add('bin', x, y, z, a); else if (r < 0.36) props.add('kiosk', x, y, z, a); else if (r < 0.42) props.add('postbox', x, y, z, a); else if (r < 0.52 && e.main) for (let k = 0; k < 4; k++) { const q = at((d + k * 1.6) / e.len, s, 0.35); props.add('bollard', q[0], q[1], q[2], 0); } }
        if (!outer(s) && e.main && e.idx !== 9) for (let d = 14; d < e.len - 10; d += 21) { const [x, y, z] = at(d / e.len, s, 1.1); if (R.chance(0.6)) props.tree(b, x, y, z, R.range(0.75, 0.95), R); }
        if (!e.main) for (let d = 13; d < e.len - 13; d += 6.4) if (R.chance(0.34)) { const p = edgePoint(e, d / e.len, s * (e.half - 1.05)), q = edgePoint(e, d / e.len + 0.01, s * (e.half - 1.05)); const dir = s > 0 === (e.line === 'u') ? 1 : -1; /* parked facing the flow, British side */ this.parking.push({ x: p[0], z: p[1], a: Math.atan2((q[0] - p[0]) * dir, (q[1] - p[1]) * dir), e }); }
      }
    }
    buildCounty(this, b, arch, props, (x, z, a, y = null) => { props.add('lamp', x, y ?? Math.max(terrain(x, z), deckAt(x, z)) + KERB, z, a); this.lamps.push([x + Math.sin(a) * 1.9, z + Math.cos(a) * 1.9, 19, 1]); });
    for (const n of nodes) { if (!n.signal) continue; n.lights = []; for (const [arm, ox, oz, a] of [['n', 1, -1, Math.PI], ['s', -1, 1, 0], ['e', 1, 1, Math.PI / 2], ['w', -1, -1, -Math.PI / 2]]) { if (!n[arm]) continue; const hu = 8.4, hv = 8.4; let px = n.x + ox * (arm === 'n' || arm === 's' ? hu : 14.5), pz = n.z + oz * (arm === 'e' || arm === 'w' ? hv : 14.5); const nearE = edges.filter((e) => e.a === n || e.b === n); /* where a road leaves the junction at an angle, keep the post on the pavement */ for (const e of nearE) { let bd = 1e9, bx = 0, bz = 0; for (let d = 0; d <= Math.min(40, e.len); d += 0.5) { const q = edgePoint(e, (e.a === n ? d : e.len - d) / e.len, 0), k = Math.hypot(px - q[0], pz - q[1]); if (k < bd) { bd = k; bx = q[0]; bz = q[1]; } } const m = e.half + 1.2; if (bd < m && bd > 0.1) { px = bx + ((px - bx) / bd) * m; pz = bz + ((pz - bz) / bd) * m; } } const it = props.add('signal', px, terrain(px, pz) + KERB, pz, a, { node: n, arm }); n.lights.push(it); } }
    for (const n of nodes) if (n.rb) { props.tree(b, n.x + 2, n.y + 0.7, n.z + 1, 1.25, R); props.tree(b, n.x - 2.4, n.y + 0.7, n.z - 1.6, 1.05, R); }
    // block interiors
    const clear = (bl, x, z, m) => !(bl.placed || []).some((p) => { const c = Math.cos(p.a), s = Math.sin(p.a), dx = x - p.x, dz = z - p.z; return Math.abs(dx * c - dz * s) < p.w / 2 + m && Math.abs(dx * s + dz * c) < p.d / 2 + m; }) && within(bl, x, z, PAVE + 1);
    for (const bl of blocks) {
      const T = bl.type, n = { T: 12, V: 26, F: 34, N: 46, S: 3, O: 9, H: 5, I: 5, W: 3 }[T] || 0;
      for (let i = 0; i < n * bl.w * bl.h; i++) { const p = blockPoint(bl, R(), R(), PAVE + 1.5); if (clear(bl, p[0], p[1], 1.8)) props.tree(b, p[0], terrain(...p) + KERB, p[1], R.range(0.7, 1.35), R, R.pick([[1, 1, 1], [1.12, 1, 0.75], [0.8, 0.95, 0.85]])); }
      if (T === 'W' || T === 'I' || T === 'D') for (let i = 0; i < 26; i++) { const p = blockPoint(bl, R(), R(), PAVE + 1); if (!clear(bl, p[0], p[1], 0.9)) continue; const k = R.pick(['crate', 'pallet', 'barrel', 'crate', 'cone']); for (let j = 0; j < R.int(1, 3); j++) props.add(k, p[0] + R.range(-1.4, 1.4), terrain(...p) + KERB, p[1] + R.range(-1.4, 1.4), R() * 6); }
      if (T === 'V') for (let i = 0; i < 90 * bl.h; i++) { const t = i / (90 * bl.h), ring = this.ringCache || null; void ring; void t; }
      if (T === 'F' || T === 'O' || T === 'N') for (let i = 0; i < 6 * bl.w * bl.h; i++) { const p = blockPoint(bl, R(), R(), PAVE + 2); if (clear(bl, p[0], p[1], 1.2)) props.add('bench', p[0], terrain(...p) + KERB, p[1], R() * 6); }
    }
    // trees on the moor and all round the coast, thicker in some places than others
    for (let i = 0, n = 0; i < 2600 && n < 620; i++) { const moor = i % 5 < 3, x = moor ? R.range(-900, 800) : R.chance(0.5) ? R.range(-930, -722) : R.range(752, 860), z = moor ? R.range(-1020, -636) : R.range(-620, 430), e = coast(x, z), h = terrain(x, z); if (e < 34 || h < 2.6 || railNear(x, z, 14) || (x > COAST_X && Math.abs(z - 15) < 26) || Math.abs(terrain(x + 2, z) - terrain(x - 2, z)) + Math.abs(terrain(x, z + 2) - terrain(x, z - 2)) > 2.6) continue; if (0.5 + 0.5 * Math.sin(x * 0.019 + 2 * Math.sin(z * 0.011)) * Math.sin(z * 0.023 + x * 0.006) < R()) continue; n++; props.tree(b, x, h, z, R.range(1, 2.1), R, R.pick([[0.85, 0.92, 0.8], [0.95, 0.95, 0.8], [0.78, 0.88, 0.76]])); }
    for (let x = -735; x < 400; x += 24) { if ((x > -396 && x < -364) || (x > 222 && x < 242)) continue; props.add('globe', x, terrain(x, 458) + KERB, 459.4, 0); this.lamps.push([x, 459.4, 15, 1]); if (Math.floor(x / 24) % 2) props.add('bench', x + 8, terrain(x, 458) + KERB, 457.6, 0); }
    for (let x = 436; x < 744; x += 32) for (const z of [470, 511, 547, 583, 620]) { props.add('lamp', x + (z % 2) * 3, 3.33, z, Math.PI); this.lamps.push([x + (z % 2) * 3, z - 1.9, 25, 1]); }
    for (let z = 474; z < 600; z += 14) this.lamps.push([-380, z, 16, 1]); for (let zz = 472; zz < 700; zz += 24) this.lamps.push([233, zz, 15, 1]);
    for (let i = 0; i < 9; i++) this.lamps.push([-405 + (i % 3) * 25, 612 + Math.floor(i / 3) * 24, 18, 1.2]);
    const gy = POI.garageYard; for (const [dx, dz] of [[0, 0], [6, -4], [-5, 5]]) this.lamps.push([gy.x + dx, gy.z + dz, 16, 0.9]);
    const mk = POI.market; for (let k = 0; k < 10; k++) { const a = (k / 10) * 6.283, x = mk.x - 11 + Math.cos(a) * 32, z = mk.z - 2 + Math.sin(a) * 15; props.add('globe', x, terrain(x, z) + KERB, z, a); this.lamps.push([x, z, 17, 1.1]); }
  }

  /** Half-metre picture telling tyres and feet where the carriageway is, in squares, and only where there is any. */
  paintSurface() {
    const k = (this.sk = this.q.low ? 1 : 2), n = (this.sn = TILE * k + 1), c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true }); this.surf = new Map();
    const shapes = []; const add = (pts) => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } shapes.push({ pts, x0, x1, z0, z1 }); };
    for (const e of edges) { const m = Math.max(16, Math.round(e.len / 5)), run = e.line === 'c' ? 24 : m; for (let q = 0; q < m; q += run) { const p = [], t = Math.min(m, q + run); for (let i = q; i <= t; i++) p.push(edgePoint(e, i / m, -e.half)); for (let i = t; i >= q; i--) p.push(edgePoint(e, i / m, e.half)); add(p); } }
    for (const q of nodes) add(q.ring); for (const [x0, z0, x1, z1] of Object.values(PAVED)) add([[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);
    const tiles = new Map(); for (const s of shapes) for (let i = Math.floor((s.x0 - 1) / TILE); i <= Math.floor((s.x1 + 1) / TILE); i++) for (let j = Math.floor((s.z0 - 1) / TILE); j <= Math.floor((s.z1 + 1) / TILE); j++) { const key = i * 1000 + j; if (!tiles.has(key)) tiles.set(key, { i, j, l: [] }); tiles.get(key).l.push(s); }
    for (const [key, t] of tiles) { g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, n, n); g.setTransform(k, 0, 0, k, -t.i * TILE * k, -t.j * TILE * k); g.fillStyle = g.strokeStyle = '#fff'; g.lineWidth = 0.3; for (const s of t.l) { g.beginPath(); for (const p of s.pts) g.lineTo(p[0], p[1]); g.closePath(); g.fill(); g.stroke(); } const d = g.getImageData(0, 0, n, n).data, out = new Uint8Array(n * n); for (let i = 0; i < out.length; i++) out[i] = d[i * 4]; this.surf.set(key, out); } c.width = 1;
  }
  /** 0 on pavement or grass, 1 on the road. */
  road(x, z) { const ti = Math.floor(x / TILE), tj = Math.floor(z / TILE), s = this.surf.get(ti * 1000 + tj); if (!s) return 0; const px = (x - ti * TILE) * this.sk, pz = (z - tj * TILE) * this.sk, i = px | 0, j = pz | 0, fx = px - i, fz = pz - j, n = this.sn, o = j * n + i; return ((s[o] * (1 - fx) + s[o + 1] * fx) * (1 - fz) + (s[o + n] * (1 - fx) + s[o + n + 1] * fx) * fz) / 255; }

  /** Bare land without piers, for the physics terrain. */
  groundNatural(x, z) { return terrain(x, z) + KERB * (1 - this.road(x, z)); }
  /** Height of whatever you would stand on at (x, z). */
  ground(x, z, crisp = false) { // wheels roll up a soft kerb, shoes stand on the real one
    const fl = this.rooms ? this.rooms.floor(x, z, crisp) : null; if (fl !== null && fl.in) return fl.y; let r = this.road(x, z); if (crisp) r = smooth(0.36, 0.64, r); let h = terrain(x, z) + KERB * (1 - r); const p = platformAt(x, z); if (p > h) h = p;
    for (const n of this.rbs) { if (Math.abs(x - n.x) > RB_IN) continue; const d = Math.hypot(x - n.x, z - n.z); if (d < RB_IN) h = Math.max(h, terrain(x, z) + (d > RB_IN - 1.4 ? 0.24 : 0.26 + 0.5 * sat((RB_IN - 1.4 - d) / 5))); }
    for (const r of this.ramps) { const dx = x - r.x, dz = z - r.z; if (dx * dx + dz * dz > 200) continue; const c = Math.cos(r.a), s = Math.sin(r.a), lx = dx * c - dz * s, lz = dx * s + dz * c; if (Math.abs(lx) < r.w / 2 && Math.abs(lz) < r.l / 2) h = Math.max(h, r.y + ((lz + r.l / 2) / r.l) * r.h); }
    return fl !== null ? Math.max(h, fl.y) : h;
  }
  normal(x, z, out) { const e = 0.6, a = this.ground(x - e, z) - this.ground(x + e, z), c = this.ground(x, z - e) - this.ground(x, z + e); return out.set(a, 2 * e, c).normalize(); }
  /** What tyres and shoes are touching. */
surface(x, z) {
    const fl = this.rooms?.floor(x, z); if (fl?.in) return fl.soft ? 'sand' : fl.hard ? 'pave' : 'wood'; if (x > COAST_X && deckAt(x, z) > 0) return 'road'; if (this.road(x, z) > 0.5) return 'road';
    if (x > EAST) { if (terrain(x, z) < 0.1) return 'water'; if (z > 480 && x > 1470 && x < 2800) for (const k in PAVED) { const q = PAVED[k]; if (x > q[0] && x < q[2] && z > q[1] && z < q[3]) return 'road'; } if (x > 1935 && x < 2085 && z > 503 && z < 563) return 'pave'; if (inland(x, z) < 40) return 'sand'; const bl = blocks.find((b) => b.c > 50 && within(b, x, z)); return bl ? ('TVFN'.includes(bl.type) ? 'grass' : 'pave') : inTown(x, z) ? 'pave' : 'grass'; }
    if (z > COAST_Z || x > COAST_X) { const p = platformAt(x, z); if (p > 0) return x < -300 || (x > 50 && x < 70) ? 'wood' : 'road'; } if (z > COAST_Z || x > COAST_X || x < -760 || z < -615) { const h = terrain(x, z); return h < 0.1 ? 'water' : h < 2.4 && coast(x, z) < 90 ? 'sand' : 'grass'; }
    if (z > 447) return 'pave'; const bl = blocks.find((b) => 'PTVFK'.includes(b.type) && within(b, x, z)); return bl || x < -712 ? 'grass' : 'pave';
  }

  paintLight(arch) {
    const S = this.q.low ? 1024 : 2048, S2 = S * 2, k = S / MAP_SIZE[1], mk = () => { const c = document.createElement('canvas'); c.width = S2; c.height = S; const g = c.getContext('2d'); g.setTransform(k, 0, 0, k, -MAP_ORIGIN[0] * k, -MAP_ORIGIN[1] * k); return [c, g]; };
    const [c, g] = mk(); g.fillStyle = '#000'; g.fillRect(-4000, -4000, 12000, 8000); g.globalCompositeOperation = 'lighter';
    const pool = (x, z, r, col, a = 1) => { const q = g.createRadialGradient(x, z, 0, x, z, r); q.addColorStop(0, `rgba(${col},${a})`); q.addColorStop(0.25, `rgba(${col},${a * 0.62})`); q.addColorStop(0.6, `rgba(${col},${a * 0.2})`); q.addColorStop(1, `rgba(${col},0)`); g.fillStyle = q; g.fillRect(x - r, z - r, r * 2, r * 2); };
    for (const [x, z, r, w] of this.lamps) pool(x, z, r, w === 2 ? '255,214,160' : '255,176,98', Math.min(1, w) * 0.92);
    const R = rng(8); const shopsAt = new Set('SMH'); for (const bl of blocks) if (shopsAt.has(bl.type)) for (const p of bl.placed || []) { const fx = p.x + Math.sin(p.a) * (p.d / 2 + 2), fz = p.z + Math.cos(p.a) * (p.d / 2 + 2); pool(fx, fz, 9, R.pick(['255,205,140', '255,190,120', '120,220,255', '255,110,140', '255,225,170', '120,255,200']), 0.5); }
    this.lightCanvas = c; const t = new THREE.CanvasTexture(c); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.colorSpace = THREE.NoColorSpace; U.uLightMap.value = t;
    const [c2, h] = mk(); h.fillStyle = '#fff'; h.fillRect(-4000, -4000, 12000, 8000); h.fillStyle = '#4a4a4a'; for (const [x, z, a, w, d, open] of arch.footprints) { if (open) continue; h.save(); h.translate(x, z); h.rotate(-a); h.fillRect(-w / 2 - 0.4, -d / 2 - 0.4, w + 0.8, d + 0.8); h.restore(); } h.fillStyle = 'rgba(70,75,60,.5)'; for (const tr of this.props.trees) { h.beginPath(); h.arc(tr.x, tr.z, tr.r * 6, 0, 7); h.fill(); }
    const small = document.createElement('canvas'); small.width = S; small.height = S / 2; const sg = small.getContext('2d'); sg.imageSmoothingQuality = 'high'; sg.drawImage(c2, 0, 0, S, S / 2); const s2 = document.createElement('canvas'); s2.width = S; s2.height = S / 2; const q2 = s2.getContext('2d'); q2.globalAlpha = 1; q2.drawImage(small, 0, 0); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { q2.globalAlpha = 0.2; q2.drawImage(small, dx * 1.6, dy * 1.6); }
    const ao = new THREE.CanvasTexture(s2); ao.flipY = false; ao.colorSpace = THREE.NoColorSpace; U.uAoMap.value = ao;
  }
  /** Sills, mouldings, pipes and the like, for the blocks nearest the camera. A little is built each frame, nearest first, and forgotten again far away. */
  detail(cam, budget = 3) {
    const R = this.q.low ? 46 : this.q.name === 'medium' ? 85 : 120; let best = null, bd = 1e9; if (!this.fineNear || Math.hypot(cam.x - this.fx, cam.z - this.fz) > 8) { this.fx = cam.x; this.fz = cam.z; this.fineNear = []; for (const c of this.fine.values()) { c.d = Math.hypot(c.x - cam.x, c.z - cam.z); if (c.d < R + 40) this.fineNear.push(c); else if (c.ms && c.d > R + 110) { for (const m of c.ms) { m.removeFromParent(); m.geometry.dispose(); } c.ms = null; c.n = 0; } else if (c.ms) for (const m of c.ms) m.visible = false; else if (c.b) { c.b = null; c.n = 0; } } }
    for (const c of this.fineNear) { if (c.ms) { for (const m of c.ms) m.visible = true; } else if (c.d < bd) { bd = c.d; best = c; } } if (!best) return; const t0 = performance.now(); best.b ??= new Builder(1e6); best.b.at(0, 0); while (best.n < best.recs.length) { this.arch.detail(best.recs[best.n++], best.b); if (performance.now() - t0 > budget) return; }
    best.ms = best.b.meshes(this.material); best.b = null; for (const m of best.ms) { m.userData.small = true; if (this.q.low) m.castShadow = false; this.scene.add(m); }
  }
  buildBeacons(props) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(props.beacons.flat(), 3)); this.beaconMat = new THREE.PointsMaterial({ color: 0xff2a1a, size: 2.4, sizeAttenuation: true, transparent: true, depthWrite: false }); this.beaconMat.color.multiplyScalar(4); this.scene.add(new THREE.Points(g, this.beaconMat)); }

  /** 2D grid over all solid footprints for fast character collision and line of sight. */
  index() { this.rbs = nodes.filter((n) => n.rb); this.sgrid = new Map(); this.solids.forEach((s) => this.addSolid(s)); this.tgrid = new Map(); for (const t of this.props.trees) { const K = new Set(); for (const i of [-1, 1]) for (const j of [-1, 1]) K.add(Math.floor((t.x + i) / 24) * 1000 + Math.floor((t.z + j) / 24)); for (const k of K) { if (!this.tgrid.has(k)) this.tgrid.set(k, []); this.tgrid.get(k).push(t); } } }
  addSolid(s) { const r = Math.hypot(s.hx, s.hz) + 0.5; s.cos = Math.cos(s.a); s.sin = Math.sin(s.a); s.cells = []; for (let i = Math.floor((s.x - r) / 24); i <= Math.floor((s.x + r) / 24); i++) for (let j = Math.floor((s.z - r) / 24); j <= Math.floor((s.z + r) / 24); j++) { const k = i * 1000 + j; let l = this.sgrid.get(k); if (!l) this.sgrid.set(k, (l = [])); l.push(s); s.cells.push(k); } }
  removeSolid(s) { for (const k of s.cells || []) { const l = this.sgrid.get(k), i = l.indexOf(s); if (i >= 0) l.splice(i, 1); } s.cells = null; }
  /** Is there a hedge just here? */
  brush(x, z) { for (const s of this.solidsNear(x, z)) if (s.soft) { const dx = x - s.x, dz = z - s.z; if (Math.abs(dx * s.cos - dz * s.sin) < 1.5 && Math.abs(dx * s.sin + dz * s.cos) < s.hz + 0.8) return true; } return false; }
  solidsNear(x, z) { return this.sgrid.get(Math.floor(x / 24) * 1000 + Math.floor(z / 24)) || []; }
  /** Push a circle out of walls. Returns true if it touched something. */
  resolveCircle(p, r, y, h = 1.7) {
    let hit = false;
    for (const s of this.solidsNear(p.x, p.z)) { if (s.under || y > s.y1 - 0.35 || y + h < s.y0) continue; const dx = p.x - s.x, dz = p.z - s.z; if (s.r) { const d = Math.hypot(dx, dz), m = r + s.r; if (d < m) { const k = d > 1e-4 ? 1 / d : 0; p.x = s.x + (k ? dx * k : 1) * m; p.z = s.z + dz * k * m; hit = true; } continue; } const lx = dx * s.cos - dz * s.sin, lz = dx * s.sin + dz * s.cos, cx = Math.max(-s.hx, Math.min(s.hx, lx)), cz = Math.max(-s.hz, Math.min(s.hz, lz)); let nx = lx - cx, nz = lz - cz; const d = Math.hypot(nx, nz); if (d >= r) continue; let push;
      if (d > 1e-5) { nx /= d; nz /= d; push = r - d; } else { const px = s.hx - Math.abs(lx), pz = s.hz - Math.abs(lz); if (px < pz) { nx = Math.sign(lx) || 1; nz = 0; push = px + r; } else { nx = 0; nz = Math.sign(lz) || 1; push = pz + r; } }
      p.x += (nx * s.cos + nz * s.sin) * push; p.z += (-nx * s.sin + nz * s.cos) * push; hit = true; }
    const gx = Math.floor(p.x / 24), gz = Math.floor(p.z / 24), l = this.tgrid.get(gx * 1000 + gz); if (l) for (const t of l) { const dx = p.x - t.x, dz = p.z - t.z, d = Math.hypot(dx, dz), m = r + t.r * 0.7; if (d < m && d > 1e-4) { p.x += (dx / d) * (m - d); p.z += (dz / d) * (m - d); hit = true; } }
    return hit;
  }
  /** Distance along a ray to the first building or the ground, or Infinity. */
  raycast(o, d, max, see = false) { const R = this.rooms, e = R?.eye; if (R) R.eye = -1e9; /* floors upstairs are solids, the land is not */ const t = this.ray(o, d, max, see); if (R) R.eye = e; return t; }
  ray(o, d, max, see) {
    let best = max; const cells = new Set(), step = 10; for (let t = 0; t <= max; t += step) { const x = o.x + d.x * t, z = o.z + d.z * t; for (const ox of [-6, 6]) for (const oz of [-6, 6]) cells.add(Math.floor((x + ox) / 24) * 1000 + Math.floor((z + oz) / 24)); }
    const seen = new Set(); let nrm = null; this.hitSolid = null;
    for (const c of cells) for (const s of this.sgrid.get(c) || []) { if (s.open || seen.has(s) || (see && s.kind === 'glass')) continue; seen.add(s); const dx = o.x - s.x, dz = o.z - s.z, ox = dx * s.cos - dz * s.sin, oz = dx * s.sin + dz * s.cos, vx = d.x * s.cos - d.z * s.sin, vz = d.x * s.sin + d.z * s.cos; let t0 = 0, t1 = best, ax = -1, ok = true;
      if (s.r) { /* an upright drum: where the ray meets the circle, then the top */ const A = d.x * d.x + d.z * d.z, B = dx * d.x + dz * d.z, C = dx * dx + dz * dz - s.r * s.r, D = B * B - A * C; let t = Infinity, top = false; if (C > 0 && A > 1e-9 && D > 0 && B < 0) t = (-B - Math.sqrt(D)) / A; let y = o.y + d.y * t; if (!(t < best && y >= s.y0 && y <= s.y1)) { t = Infinity; if (d.y < 0 && o.y > s.y1) { const u = (s.y1 - o.y) / d.y, ex = dx + d.x * u, ez = dz + d.z * u; if (ex * ex + ez * ez < s.r * s.r) { t = u; top = true; } } } if (t < best && t > 0) { best = t; this.hitSolid = s; nrm = top ? [0, 1, 0] : [(dx + d.x * t) / s.r, 0, (dz + d.z * t) / s.r]; } continue; }
      for (const [p, v, lo, hi, i] of [[ox, vx, -s.hx, s.hx, 0], [o.y, d.y, s.y0, s.y1, 1], [oz, vz, -s.hz, s.hz, 2]]) { if (Math.abs(v) < 1e-7) { if (p < lo || p > hi) { ok = false; break; } continue; } let a = (lo - p) / v, b = (hi - p) / v; if (a > b) [a, b] = [b, a]; if (a > t0) { t0 = a; ax = i; } if (b < t1) t1 = b; if (t0 > t1) { ok = false; break; } }
      if (ok && t0 < best && t0 > 0) { best = t0; this.hitSolid = s; nrm = ax === 1 ? [0, -Math.sign(d.y), 0] : ax === 0 ? [-Math.sign(vx) * s.cos, 0, Math.sign(vx) * s.sin] : [-Math.sign(vz) * s.sin, 0, -Math.sign(vz) * s.cos]; } }
    for (let t = 1.5, pt = 0; t < best; pt = t, t += 1.5 + t * 0.02) { const y = o.y + d.y * t; if (y < 90 && y < this.ground(o.x + d.x * t, o.z + d.z * t)) { let a = pt, b = t; for (let k = 0; k < 6; k++) { const m = (a + b) / 2; if (o.y + d.y * m < this.ground(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m; } best = b; nrm = [0, 1, 0]; this.hitSolid = null; break; } }
    this.hitNormal = nrm; return best;
  }
  clearLine(a, b) { const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = Math.hypot(dx, dy, dz); if (l < 0.5) return true; return this.raycast(a, { x: dx / l, y: dy / l, z: dz / l }, l, true) >= l - 0.4; }

  update(dt, cam, night) { for (const f of this.anim) f(dt, night, cam); this.detail(cam); this.open.update(dt, cam); this.props.update(dt, cam, night); this.bt = (this.bt || 0) + dt; this.beaconMat.opacity = (0.35 + 0.65 * night) * (0.4 + 0.6 * smooth(0.2, 0.8, Math.sin(this.bt * 2.4) * 0.5 + 0.5)); }
}
export { POI };

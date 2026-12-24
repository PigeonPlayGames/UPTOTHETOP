// Procedural architecture. Each style writes real geometry (bays, cornices, chimneys, balconies)
// and registers a collider footprint: { x, z, a, hx, hz, y0, y1 }.
import { L, W, frame } from './builder.js';
import { P, blocks, blockPoint, PAVE, terrain, U, V, halfU, halfV, nodeAt, RB_R } from './layout.js';
import { rng, lerp, clamp } from '../core/util.js';

const BRICKS = [[0.86, 0.52, 0.42], [0.78, 0.44, 0.35], [0.98, 0.84, 0.62], [0.9, 0.74, 0.55], [0.7, 0.42, 0.36], [0.62, 0.5, 0.44]];
const PASTEL = [[0.98, 0.96, 0.9], [0.95, 0.86, 0.74], [0.78, 0.88, 0.9], [0.96, 0.8, 0.78], [0.86, 0.92, 0.82], [0.93, 0.9, 0.7], [0.8, 0.82, 0.92]];
const DOORS = [[0.55, 0.1, 0.1], [0.08, 0.22, 0.4], [0.08, 0.3, 0.2], [0.1, 0.1, 0.12], [0.75, 0.55, 0.12], [0.35, 0.5, 0.55], [0.4, 0.15, 0.35]];
const SHOPC = [[0.1, 0.26, 0.3], [0.35, 0.09, 0.09], [0.12, 0.14, 0.17], [0.08, 0.24, 0.16], [0.75, 0.7, 0.58], [0.18, 0.2, 0.4], [0.72, 0.42, 0.12]];
const STONE = [0.93, 0.88, 0.78], WHITE = [0.95, 0.94, 0.9], DARK = [0.2, 0.21, 0.22];

export class Architect {
  constructor(b, props) { this.b = b; this.props = props; this.solids = []; this.footprints = []; this.R = rng(4242); this.signI = 0; this.lots = []; }
  solid(f, x0, z0, x1, z1, y0, y1, kind = 'building') {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; const s = { x: f.x + cx * f.cos + cz * f.sin, z: f.z - cx * f.sin + cz * f.cos, a: f.a, hx: Math.abs(x1 - x0) / 2, hz: Math.abs(z1 - z0) / 2, y0: f.y + y0, y1: f.y + y1, kind };
    this.solids.push(s); return s;
  }
  /** Ground range under a footprint, so buildings on slopes get a plinth. */
  base(x, z, a, w, d) { let lo = 1e9, hi = -1e9; const c = Math.cos(a), s = Math.sin(a); for (const i of [-0.5, 0, 0.5]) for (const j of [-0.5, 0, 0.5]) { const h = terrain(x + i * w * c + j * d * s, z - i * w * s + j * d * c); lo = Math.min(lo, h); hi = Math.max(hi, h); } return [lo + 0.13, hi + 0.13]; }

  /** One wall of repeating facade cells. side: 0 front, 1 right, 2 back, 3 left. */
  wall(f, w, d, side, y0, floors, fh, cells, layerFn, tint, aoBase = false) {
    const pts = [[-w / 2, d / 2, w / 2, d / 2], [w / 2, d / 2, w / 2, -d / 2], [w / 2, -d / 2, -w / 2, -d / 2], [-w / 2, -d / 2, -w / 2, d / 2]][side];
    const at = (t, y) => { const x = lerp(pts[0], pts[2], t), z = lerp(pts[1], pts[3], t); return [f.x + x * f.cos + z * f.sin, f.y + y, f.z - x * f.sin + z * f.cos]; };
    for (let r = 0; r < floors; r++) for (let c = 0; c < cells; c++) {
      const y = y0 + r * fh, l = layerFn(r, c), lay = Array.isArray(l) ? l[0] : l, col = Array.isArray(l) ? l[1] : tint;
      this.b.quad(at(c / cells, y), at((c + 1) / cells, y), at((c + 1) / cells, y + fh), at(c / cells, y + fh), lay, [0, 0, 1, 1], col, aoBase && r === 0 ? 0.6 : 1, 1, this.R() * 0.98);
    }
  }
  plinth(f, w, d, lo, hi, tint = [0.6, 0.58, 0.55]) { if (hi - lo > 0.03 || true) this.b.box(f, -w / 2 - 0.05, lo - hi - 0.6, -d / 2 - 0.05, w / 2 + 0.05, 0.0, d / 2 + 0.05, L.stone, tint, { tile: 3, top: false, ao: 0.6 }); }
  parapet(f, w, d, y, h, lay, col, roof = L.gravel, rcol = [0.7, 0.7, 0.7]) {
    const b = this.b, t = 0.28; b.box(f, -w / 2, y, -d / 2, w / 2, y + 0.02, d / 2, roof, rcol, { sides: '', tile: 4 });
    b.box(f, -w / 2 - 0.06, y - 0.1, d / 2 - t, w / 2 + 0.06, y + h, d / 2 + 0.06, lay, col); b.box(f, -w / 2 - 0.06, y - 0.1, -d / 2 - 0.06, w / 2 + 0.06, y + h, -d / 2 + t, lay, col);
    b.box(f, -w / 2 - 0.06, y - 0.1, -d / 2 + t, -w / 2 + t, y + h, d / 2 - t, lay, col); b.box(f, w / 2 - t, y - 0.1, -d / 2 + t, w / 2 + 0.06, y + h, d / 2 - t, lay, col);
  }
  roofKit(f, w, d, y, n) { // plant, tanks and vents
    const R = this.R, b = this.b; for (let i = 0; i < n; i++) { const x = R.range(-w / 2 + 2, w / 2 - 2), z = R.range(-d / 2 + 2, d / 2 - 2), s = R.range(0.7, 1.8), h = R.range(0.7, 1.9); if (R.chance(0.7)) b.box(f, x - s, y, z - s * 0.7, x + s, y + h, z + s * 0.7, L.metal, [0.62, 0.65, 0.67], { top: L.shutter, tile: 1.6 }); else { const p = [f.x + x * f.cos + z * f.sin, f.z - x * f.sin + z * f.cos]; b.cyl(p[0], f.y + y, p[1], 0.35, 0.35, h + 0.6, 8, L.metal, [0.7, 0.7, 0.7]); } }
  }
  /** Pitched roof with the ridge along local x. */
  gable(f, w, d, y, h, over, lay = L.slate, col = W, wallLay = L.brick, wallCol = W) {
    const b = this.b, p = (x, yy, z) => [f.x + x * f.cos + z * f.sin, f.y + yy, f.z - x * f.sin + z * f.cos], x0 = -w / 2 - over * 0.4, x1 = w / 2 + over * 0.4, zz = d / 2 + over, yo = y - (h * over) / (d / 2), sl = Math.hypot(h, d / 2) / 4;
    b.quad(p(x0, yo, zz), p(x1, yo, zz), p(x1, y + h, 0), p(x0, y + h, 0), lay, [0, 0, w / 4, sl], col); b.quad(p(x1, yo, -zz), p(x0, yo, -zz), p(x0, y + h, 0), p(x1, y + h, 0), lay, [0, 0, w / 4, sl], col);
    b.triangle(p(w / 2, y, d / 2), p(w / 2, y, -d / 2), p(w / 2, y + h, 0), wallLay, [[0, 0], [d / 3, 0], [d / 6, h / 3]], wallCol); b.triangle(p(-w / 2, y, -d / 2), p(-w / 2, y, d / 2), p(-w / 2, y + h, 0), wallLay, [[0, 0], [d / 3, 0], [d / 6, h / 3]], wallCol);
    b.box(f, x0, yo - 0.04, d / 2 - 0.03, x1, yo - 0.01, zz, L.white, [0.8, 0.78, 0.74], { bottom: true, sides: 'lr' }); b.box(f, x0, yo - 0.04, -zz, x1, yo - 0.01, -d / 2 + 0.03, L.white, [0.8, 0.78, 0.74], { bottom: true, sides: 'lr' });
    b.box(f, x0, yo - 0.16, zz - 0.02, x1, yo + 0.02, zz + 0.1, L.white, [0.16, 0.16, 0.17]); b.box(f, x0, yo - 0.16, -zz - 0.1, x1, yo + 0.02, -zz + 0.02, L.white, [0.16, 0.16, 0.17]); b.box(f, x0, y + h - 0.05, -0.12, x1, y + h + 0.1, 0.12, L.slate, [0.6, 0.45, 0.4]);
  }
  chimney(f, x, z, y, h, col) { const b = this.b; b.box(f, x - 0.45, y - 1.6, z - 0.7, x + 0.45, y + h, z + 0.7, L.brick, col); b.box(f, x - 0.55, y + h, z - 0.8, x + 0.55, y + h + 0.14, z + 0.8, L.stone, STONE); for (const k of [-0.4, 0, 0.4]) { const px = f.x + x * f.cos + (z + k) * f.sin, pz = f.z - x * f.sin + (z + k) * f.cos; b.cyl(px, f.y + y + h + 0.1, pz, 0.14, 0.11, 0.5, 7, L.white, [0.72, 0.36, 0.24]); } }
  sign(f, x0, x1, y, h, z, idx) { const s = Math.floor(idx / 8), r = idx % 8, w = x1 - x0, asp = 8, use = Math.min(w, h * asp); const c = (x0 + x1) / 2, b = this.b, p = (x, yy) => [f.x + x * f.cos + z * f.sin, f.y + yy, f.z - x * f.sin + z * f.cos]; b.quad(p(c - use / 2, y), p(c + use / 2, y), p(c + use / 2, y + h), p(c - use / 2, y + h), L.signs0 + s, [0, 1 - (r + 0.97) / 8, 1, 1 - (r + 0.03) / 8], W, 1, 1, 0.5); }

  terrace(x, z, a, o = {}) {
    const R = this.R, b = this.b.at(x, z), w = o.w || 5.6, d = 8.4, fh = 2.9, col = o.col || R.pick(BRICKS), [lo, hi] = this.base(x, z, a, w, d), f = frame(x, hi, z, a), h = fh * 2; this.plinth(f, w, d, lo, hi);
    const stucco = o.stucco, win = stucco ? L.winStucco : L.winSash, wl = stucco ? L.stucco : L.brick, flip = o.flip ? 1 : -1;
    this.wall(f, w, d, 0, 0, 2, fh, 2, (r, c) => (r === 0 && (flip > 0 ? c === 1 : c === 0) ? [L.door, R.pick(DOORS)] : r === 0 ? wl : win), col, true);
    this.wall(f, w, d, 2, 0, 2, fh, 2, () => win, col, true); for (const s of [1, 3]) this.wall(f, w, d, s, 0, 2, fh, 3, () => wl, col, true);
    // canted bay window
    const bx = -flip * w * 0.25, bw = 1.15, bd = 0.85, q = (px, y, pz) => [f.x + px * f.cos + pz * f.sin, f.y + y, f.z - px * f.sin + pz * f.cos], z0 = d / 2, by = 2.75;
    for (const [p, c, s] of [[[bx - bw, z0], [bx - bw * 0.55, z0 + bd], 0.4], [[bx - bw * 0.55, z0 + bd], [bx + bw * 0.55, z0 + bd], 1], [[bx + bw * 0.55, z0 + bd], [bx + bw, z0], 0.4]]) b.quad(q(p[0], 0, p[1]), q(c[0], 0, c[1]), q(c[0], by, c[1]), q(p[0], by, p[1]), win, [0.5 - 0.26 * s - 0.04, 0.05, 0.5 + 0.26 * s + 0.04, 0.98], stucco ? col : WHITE, 0.7, 1, R());
    b.quad(q(bx - bw * 0.62, by, z0 + bd + 0.1), q(bx + bw * 0.62, by, z0 + bd + 0.1), q(bx + bw * 0.7, by + 0.55, z0), q(bx - bw * 0.7, by + 0.55, z0), L.slate, [0, 0, 0.6, 0.25]); b.quad(q(bx + bw * 0.62, by, z0 + bd + 0.1), q(bx + bw * 1.1, by, z0), q(bx + bw * 0.7, by + 0.55, z0), q(bx + bw * 0.7, by + 0.55, z0), L.slate, [0, 0, 0.3, 0.2]); b.quad(q(bx - bw * 1.1, by, z0), q(bx - bw * 0.62, by, z0 + bd + 0.1), q(bx - bw * 0.7, by + 0.55, z0), q(bx - bw * 0.7, by + 0.55, z0), L.slate, [0, 0, 0.3, 0.2]);
    const dx = flip * w * 0.25; b.box(f, dx - 0.75, -0.35, z0, dx + 0.75, 0.02, z0 + 0.7, L.stone, [0.8, 0.78, 0.74]); b.box(f, dx - 0.8, 2.72, z0, dx + 0.8, 2.86, z0 + 0.6, L.white, WHITE, { bottom: true });
    b.box(f, -w / 2, h - 0.18, z0, w / 2, h, z0 + 0.12, L.white, stucco ? WHITE : [0.75, 0.7, 0.62]); this.gable(f, w, d, h, 2.5, 0.32, L.slate, R.chance(0.2) ? [0.95, 0.62, 0.5] : W, wl, col); this.chimney(f, w / 2 - 0.1, 0, h + 2.5, 0.9, col);
    b.box(f, dx - 0.04, 0.2, z0 + 0.02, dx - 0.04, 0.2, z0 + 0.02, L.white, W); // hidden anchor keeps batches aligned
    // front garden wall and hedge
    const gz = z0 + 2.3; if (!o.noGarden) { b.box(f, -w / 2, lo - hi - 0.4, gz - 0.22, dx - 0.55 < 0 ? -w / 2 : dx - 0.55, 0.75, gz, L.brick, col, { top: L.stone }); if (dx - 0.55 > 0) b.box(f, -w / 2, lo - hi - 0.4, gz - 0.22, dx - 0.55, 0.72, gz, L.brick, col, { top: L.stone }); else b.box(f, dx + 0.55, lo - hi - 0.4, gz - 0.22, w / 2, 0.72, gz, L.brick, col, { top: L.stone }); if (R.chance(0.45)) b.box(f, bx - 1.1, 0, gz - 0.9, bx + 1.1, 1.25, gz - 0.26, L.hedge, [0.95, 1, 0.9], { tile: 1.6 }); }
    // back garden: party fence, shed, patio
    const g0 = -d / 2, gl = 12; for (let k = 0; k < 3; k++) { const za = g0 - (gl * k) / 3, zb = g0 - (gl * (k + 1)) / 3, pz = [f.x + (w / 2) * f.cos + zb * f.sin, f.z - (w / 2) * f.sin + zb * f.cos], dy = terrain(...pz) + 0.13 - hi; b.box(f, w / 2 - 0.05, Math.min(dy, 0) - 0.3, zb, w / 2 + 0.05, dy + 1.7, za, L.planks, [0.72, 0.62, 0.5], { tile: 2 }); }
    { const pb = [f.x + (g0 - gl) * f.sin, f.z + (g0 - gl) * f.cos], dy = terrain(...pb) + 0.13 - hi; b.box(f, -w / 2, dy - 0.4, g0 - gl - 0.05, w / 2, dy + 1.7, g0 - gl + 0.05, L.planks, [0.72, 0.62, 0.5], { tile: 2 }); if (R.chance(0.5)) { const sx = R.range(-1, 1); b.box(f, sx - 1, dy - 0.3, g0 - gl + 0.3, sx + 1, dy + 2, g0 - gl + 2, L.planks, R.pick([[0.6, 0.7, 0.6], [0.8, 0.65, 0.5], [0.5, 0.6, 0.7]]), { tile: 2, top: L.gravel }); } b.box(f, -w / 2 + 0.2, -0.4, g0 - 2.4, w / 2 - 0.2, 0.04, g0, L.paving, [0.9, 0.88, 0.84]); }
    if (R.chance(0.3)) b.box(f, -bx - 0.15, h - 1.1, z0, -bx + 0.15, h - 0.8, z0 + 0.35, L.white, [0.7, 0.7, 0.7]);
    this.solid(f, -w / 2, -d / 2, w / 2, d / 2, -3, h + 2.5); this.footprints.push([x, z, a, w, d]);
  }
  shop(x, z, a, w, d, o = {}) {
    const R = this.R, b = this.b.at(x, z), floors = o.floors ?? R.int(2, 4), fh = 3.25, gh = 4.1, [lo, hi] = this.base(x, z, a, w, d), f = frame(x, hi, z, a), style = o.style ?? R.int(0, 2), n = Math.max(2, Math.round(w / 2.9)), sn = Math.max(2, Math.round(d / 3.1)); this.plinth(f, w, d, lo, hi);
    const [win, wl, col] = style === 0 ? [L.winSash, L.brick, R.pick(BRICKS)] : style === 1 ? [L.winStucco, L.stucco, R.pick(PASTEL)] : [L.winStone, L.stone, [1, 0.96, 0.9]], sc = o.shopCol || R.pick(SHOPC), k = Math.max(1, Math.round(w / 4.6)), pub = o.pub;
    this.wall(f, w, d, 0, 0, 1, gh, k, () => [pub ? L.pubfront : R.pick([L.shopA, L.shopB, L.shopC]), sc], sc, true);
    for (const s of [1, 2, 3]) this.wall(f, w, d, s, 0, 1, gh, s === 2 ? n : sn, (r, c) => (s === 2 && c === 1 ? [L.shutter, [0.6, 0.6, 0.6]] : wl), col, true);
    this.wall(f, w, d, 0, gh, floors, fh, n, () => win, col); this.wall(f, w, d, 2, gh, floors, fh, n, () => win, col); for (const s of [1, 3]) this.wall(f, w, d, s, gh, floors, fh, sn, (r, c) => (c % 2 ? win : wl), col);
    const y = gh + floors * fh, z0 = d / 2; b.box(f, -w / 2, gh - 0.75, z0, w / 2, gh + 0.12, z0 + 0.22, L.white, sc.map((v) => v * 0.9 + 0.04)); const idx = o.sign ?? (this.signI = (this.signI + 1) % 16); this.sign(f, -w / 2 + 0.3, w / 2 - 0.3, gh - 0.68, 0.66, z0 + 0.235, idx);
    for (let i = 0; i <= k; i++) { const px = -w / 2 + (w * i) / k; b.box(f, px - 0.14, 0, z0, px + 0.14, gh - 0.7, z0 + 0.16, L.white, sc); }
    if (!pub && R.chance(0.5)) { const c2 = R.pick([[0.75, 0.2, 0.15], [0.15, 0.35, 0.3], [0.85, 0.8, 0.7], [0.2, 0.25, 0.45]]), p = (px, yy, pz) => [f.x + px * f.cos + pz * f.sin, f.y + yy, f.z - px * f.sin + pz * f.cos]; const m = Math.round(w / 0.8); for (let i = 0; i < m; i++) { const u0 = -w / 2 + 0.2 + ((w - 0.4) * i) / m, u1 = -w / 2 + 0.2 + ((w - 0.4) * (i + 1)) / m, c = i % 2 ? c2 : WHITE; b.quad(p(u0, gh - 1.45, z0 + 1.35), p(u1, gh - 1.45, z0 + 1.35), p(u1, gh - 0.78, z0 + 0.2), p(u0, gh - 0.78, z0 + 0.2), L.white, [0, 0, 1, 1], c); b.quad(p(u1, gh - 1.45, z0 + 1.34), p(u0, gh - 1.45, z0 + 1.34), p(u0, gh - 0.8, z0 + 0.2), p(u1, gh - 0.8, z0 + 0.2), L.white, [0, 0, 1, 1], c.map((v) => v * 0.5)); b.quad(p(u0, gh - 1.65, z0 + 1.35), p(u1, gh - 1.65, z0 + 1.35), p(u1, gh - 1.45, z0 + 1.35), p(u0, gh - 1.45, z0 + 1.35), L.white, [0, 0, 1, 1], c); } }
    if (style !== 0 || R.chance(0.5)) { for (let r = 1; r < floors; r++) b.box(f, -w / 2, gh + r * fh - 0.1, z0, w / 2, gh + r * fh + 0.06, z0 + 0.1, L.white, STONE); }
    if (R.chance(0.35) && floors <= 3) { this.gable(f, w, d, y, 2.6, 0.35, L.slate, W, wl, col); this.chimney(f, -w / 2 + 0.6, 0, y + 2.6, 0.8, col); } else { b.box(f, -w / 2 - 0.3, y - 0.05, z0, w / 2 + 0.3, y + 0.35, z0 + 0.45, L.white, style === 1 ? WHITE : STONE, { bottom: true }); this.parapet(f, w, d, y, 0.9, wl, col); this.roofKit(f, w, d, y, R.int(1, 3)); this.chimney(f, w / 2 - 0.6, -d * 0.2, y + 0.9, 1.2, style ? STONE : col); }
    this.solid(f, -w / 2, -d / 2, w / 2, d / 2, -3, y + 1); this.footprints.push([x, z, a, w, d]); return f;
  }
  office(x, z, a, w, d, floors) {
    const R = this.R, b = this.b.at(x, z), fh = 3.5, [lo, hi] = this.base(x, z, a, w, d), f = frame(x, hi, z, a), col = R.pick([[0.98, 0.95, 0.88], [0.85, 0.86, 0.88], [0.92, 0.8, 0.68], [0.7, 0.72, 0.75]]), n = Math.round(w / 5), m = Math.round(d / 5); this.plinth(f, w, d, lo, hi);
    for (let s = 0; s < 4; s++) { this.wall(f, w, d, s, 0, 1, 4.6, s % 2 ? m : n, () => (R.chance(0.75) ? L.curtain : L.stone), [0.9, 0.95, 1], true); this.wall(f, w, d, s, 4.6, floors, fh, s % 2 ? m : n, () => L.office, col); }
    const y = 4.6 + floors * fh; for (let i = 0; i <= n; i++) { const px = -w / 2 + (w * i) / n; for (const s of [-1, 1]) b.box(f, px - 0.22, 4.4, s * d / 2 - 0.1, px + 0.22, y, s * d / 2 + 0.28 * s + 0.1 * -s + (s > 0 ? 0.1 : -0.0), L.concrete, col, { top: false }); }
    b.box(f, -w / 2 - 0.4, 4.2, -d / 2 - 0.4, w / 2 + 0.4, 4.7, d / 2 + 0.4, L.concrete, col, { bottom: true }); this.parapet(f, w, d, y, 1.1, L.concrete, col); this.roofKit(f, w, d, y, 6); b.box(f, -4, y, -3, 3, y + 3.2, 3, L.concrete, col.map((v) => v * 0.8));
    this.solid(f, -w / 2, -d / 2, w / 2, d / 2, -3, y + 1); this.footprints.push([x, z, a, w, d]);
  }
  tower(x, z, a, w, d, floors) {
    const R = this.R, b = this.b.at(x, z), fh = 3.8, [lo, hi] = this.base(x, z, a, w, d), f = frame(x, hi, z, a), col = R.pick([[0.7, 0.9, 1.05], [0.85, 0.95, 0.95], [0.95, 0.9, 0.8], [0.6, 0.72, 0.85]]); this.plinth(f, w, d, lo, hi);
    let W0 = w, D0 = d, y = 0, left = floors; const steps = R.int(1, 3);
    for (let s = 0; s < 4; s++) this.wall(f, w + 1, d + 1, s, 0, 1, 6.2, Math.round((s % 2 ? d : w) / 4), () => L.curtain, [1, 1, 1], true); b.box(f, -w / 2 - 1.2, 6, -d / 2 - 1.2, w / 2 + 1.2, 6.6, d / 2 + 1.2, L.metal, [0.55, 0.57, 0.6], { bottom: true }); y = 6.6;
    for (let k = 0; k < steps; k++) { const n = k === steps - 1 ? left : Math.round((left * R.range(0.4, 0.6))); left -= n; for (let s = 0; s < 4; s++) this.wall(f, W0, D0, s, y, n, fh, Math.round((s % 2 ? D0 : W0) / 3.4), () => L.curtain, col); for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.box(f, sx * W0 / 2 - 0.35, y, sz * D0 / 2 - 0.35, sx * W0 / 2 + 0.35, y + n * fh + 1, sz * D0 / 2 + 0.35, L.metal, [0.75, 0.78, 0.8]); y += n * fh; this.parapet(f, W0, D0, y, 1.2, L.metal, [0.7, 0.73, 0.76]); if (k < steps - 1) { W0 *= R.range(0.7, 0.86); D0 *= R.range(0.7, 0.86); } if (left <= 0) break; }
    this.roofKit(f, W0, D0, y, 4); if (R.chance(0.6)) { const p = [f.x, f.z]; b.cyl(p[0], f.y + y, p[1], 0.35, 0.06, R.range(9, 20), 6, L.metal, [0.8, 0.8, 0.8]); this.props.beacons.push([p[0], f.y + y + 9.5, p[1]]); }
    this.solid(f, -w / 2 - 0.5, -d / 2 - 0.5, w / 2 + 0.5, d / 2 + 0.5, -3, y + 1); this.footprints.push([x, z, a, w + 1, d + 1]); return y;
  }
  flats(x, z, a, w, d, floors) {
    const R = this.R, b = this.b.at(x, z), fh = 2.8, [lo, hi] = this.base(x, z, a, w, d), f = frame(x, hi, z, a), col = R.pick([[0.95, 0.9, 0.82], [0.82, 0.85, 0.87], [0.9, 0.78, 0.7]]), acc = R.pick([[0.35, 0.55, 0.62], [0.72, 0.42, 0.25], [0.45, 0.55, 0.35]]), n = Math.round(w / 4.2), m = Math.round(d / 4.2); this.plinth(f, w, d, lo, hi);
    for (const s of [0, 1, 2, 3]) { this.wall(f, w, d, s, 0, 1, 3.4, s % 2 ? m : n, () => (R.chance(0.3) ? [L.shutter, acc] : L.concrete), [0.7, 0.7, 0.7], true); this.wall(f, w, d, s, 3.4, floors, fh, s % 2 ? m : n, (r, c) => (s % 2 ? L.flats : c % 3 === 1 ? L.balcony : L.flats), col); }
    for (const s of [-1, 1]) for (let c = 1; c < n; c += 3) for (let r = 0; r < floors; r++) { const x0 = -w / 2 + (w * c) / n + 0.2, x1 = x0 + w / n - 0.4, y = 3.4 + r * fh, z0 = s > 0 ? d / 2 : -d / 2 - 1.3, z1 = z0 + 1.3; b.box(f, x0, y - 0.14, z0, x1, y + 0.02, z1, L.concrete, col, { bottom: true }); const e = s > 0 ? z1 : z0; b.box(f, x0, y, e - 0.04, x1, y + 1, e + 0.04, L.white, acc); b.box(f, x0, y, z0, x0 + 0.06, y + 1, z1, L.white, acc); b.box(f, x1 - 0.06, y, z0, x1, y + 1, z1, L.white, acc); }
    const y = 3.4 + floors * fh; this.parapet(f, w, d, y, 1, L.concrete, col); this.roofKit(f, w, d, y, 5); b.box(f, -3, y, -2.4, 3, y + 3, 2.4, L.concrete, col);
    this.solid(f, -w / 2, -d / 2, w / 2, d / 2, -3, y + 1); this.footprints.push([x, z, a, w, d]);
  }
  annex(x, z, a, w, d, garages = false) {
    const R = this.R, b = this.b.at(x, z), [lo, hi] = this.base(x, z, a, w, d), f = frame(x, hi, z, a), fl = garages ? 1 : R.int(1, 2), fh = garages ? 2.6 : 3.2, col = R.pick(BRICKS), n = Math.max(1, Math.round(w / 3)), m = Math.max(1, Math.round(d / 3)); this.plinth(f, w, d, lo, hi);
    for (let s = 0; s < 4; s++) this.wall(f, w, d, s, 0, fl, fh, s % 2 ? m : n, (r, c) => (r === 0 && s === 0 ? (garages || c % 2 ? [L.garage, R.pick([[0.5, 0.6, 0.62], [0.75, 0.75, 0.72], [0.5, 0.25, 0.22]])] : L.brick) : (c + r) % 2 ? L.winSash : L.brick), col, true);
    if (R.chance(0.45)) this.gable(f, w, d, fl * fh, 1.6, 0.25, L.slate, W, L.brick, col); else { this.parapet(f, w, d, fl * fh, 0.35, L.brick, col); this.roofKit(f, w, d, fl * fh, R.int(0, 2)); }
    this.solid(f, -w / 2, -d / 2, w / 2, d / 2, -3, fl * fh + 0.4); this.footprints.push([x, z, a, w, d]);
  }
  warehouse(x, z, a, w, d, o = {}) {
    const R = this.R, b = this.b.at(x, z), floors = o.floors ?? R.int(2, 4), fh = 3.9, [lo, hi] = this.base(x, z, a, w, d), f = frame(x, hi, z, a), col = R.pick(BRICKS.slice(0, 5)), n = Math.round(w / 4), m = Math.round(d / 4); this.plinth(f, w, d, lo, hi);
    for (let s = 0; s < 4; s++) this.wall(f, w, d, s, 0, floors, fh, s % 2 ? m : n, (r, c) => (r === 0 && c % 3 === 1 && s % 2 === 0 ? [L.shutter, R.pick([[0.35, 0.5, 0.55], [0.65, 0.35, 0.25], [0.6, 0.62, 0.6]])] : L.warehouse), col, true);
    const y = floors * fh; b.box(f, -w / 2 - 0.12, y - 0.5, -d / 2 - 0.12, w / 2 + 0.12, y, d / 2 + 0.12, L.brick, col.map((v) => v * 0.85), { top: false }); this.gable(f, w, d, y, d * 0.2, 0.3, L.slate, [0.9, 0.9, 0.9], L.warehouseWall, col);
    b.box(f, -0.5, y + 1.2, d / 2, 0.5, y + 1.5, d / 2 + 2, L.rust, [0.4, 0.4, 0.42], { bottom: true }); if (o.sign != null) this.sign(f, -w * 0.3, w * 0.3, fh + 0.1, 1.4, d / 2 + 0.04, o.sign);
    this.solid(f, -w / 2, -d / 2, w / 2, d / 2, -3, y + 2); this.footprints.push([x, z, a, w, d]);
  }
  shed(x, z, a, w, d, h, o = {}) {
    const R = this.R, b = this.b.at(x, z), [lo, hi] = this.base(x, z, a, w, d), f = frame(x, hi, z, a), col = o.col || R.pick([[0.5, 0.62, 0.68], [0.75, 0.72, 0.65], [0.42, 0.5, 0.45], [0.7, 0.45, 0.35], [0.85, 0.86, 0.86]]), n = Math.max(1, Math.round(w / 5)), m = Math.round(d / 5); this.plinth(f, w, d, lo, hi);
    for (let s = 0; s < 4; s++) this.wall(f, w, d, s, 0, 1, h, s % 2 ? m : n, (r, c) => (s === 0 && (o.doors ? o.doors.includes(c) : c % 2 === 0) ? [L.shutter, o.doorCol || [0.75, 0.75, 0.75]] : s % 2 ? L.corrugated : L.indwin), col, true);
    this.gable(f, w, d, h, Math.min(3, d * 0.12), 0.25, L.corrugated, col.map((v) => v * 0.8), L.corrugated, col); if (o.sign != null) { b.box(f, -w * 0.32, h - 0.1, d / 2, w * 0.32, h + 1.35, d / 2 + 0.15, L.white, [0.1, 0.1, 0.1]); this.sign(f, -w * 0.32, w * 0.32, h, 1.25, d / 2 + 0.17, o.sign); }
    this.solid(f, -w / 2, -d / 2, w / 2, d / 2, -3, h + 1.5); this.footprints.push([x, z, a, w, d]); return f;
  }
  villa(x, z, a) {
    const R = this.R, b = this.b.at(x, z), w = R.range(9, 11.5), d = 9, fh = 3.2, [lo, hi] = this.base(x, z, a, w, d), f = frame(x, hi, z, a), st = R.chance(0.5), col = st ? R.pick(PASTEL) : R.pick(BRICKS), win = st ? L.winStucco : L.winSash, wl = st ? L.stucco : L.brick, y = fh * 2; this.plinth(f, w, d, lo, hi);
    this.wall(f, w, d, 0, 0, 2, fh, 3, (r, c) => (r === 0 && c === 1 ? [L.door, R.pick(DOORS)] : win), col, true); this.wall(f, w, d, 2, 0, 2, fh, 3, () => win, col, true); for (const s of [1, 3]) this.wall(f, w, d, s, 0, 2, fh, 3, (r, c) => (c === 1 ? win : wl), col, true);
    this.gable(f, w, d, y, 3.4, 0.5, L.slate, R.chance(0.4) ? [1, 0.6, 0.48] : W, wl, col); this.chimney(f, -w / 2 + 0.7, 0, y + 3.2, 1, col); this.chimney(f, w / 2 - 0.7, 0, y + 3.2, 1, col);
    b.box(f, -1.5, 2.9, d / 2, 1.5, 3.15, d / 2 + 1.6, L.white, WHITE, { bottom: true }); for (const s of [-1.3, 1.3]) b.box(f, s - 0.12, 0, d / 2 + 1.25, s + 0.12, 2.9, d / 2 + 1.5, L.white, WHITE); b.box(f, -1.4, lo - hi - 0.3, d / 2, 1.4, 0.02, d / 2 + 1.7, L.stone, STONE);
    this.solid(f, -w / 2, -d / 2, w / 2, d / 2, -3, y + 3); this.footprints.push([x, z, a, w, d]);
  }
  hotel(x, z, a, w, d, floors, sign) {
    const b = this.b.at(x, z), R = this.R, fh = 3.5, [lo, hi] = this.base(x, z, a, w, d), f = frame(x, hi, z, a), col = [1, 0.97, 0.9], n = Math.round(w / 3.4), m = Math.round(d / 3.4); this.plinth(f, w, d, lo, hi, STONE);
    for (let s = 0; s < 4; s++) this.wall(f, w, d, s, 0, floors, fh, s % 2 ? m : n, () => L.winStucco, col, true);
    for (let i = 0; i < 4; i++) { const cx = -w / 2 + (w * (i + 0.5)) / 4, bw = 2.2; for (let r = 0; r < floors; r++) for (const [p, q, s] of [[[-bw, 0], [-1.2, 1.5], 0.5], [[-1.2, 1.5], [1.2, 1.5], 1], [[1.2, 1.5], [bw, 0], 0.5]]) { const g = (k, y) => [f.x + (cx + k[0]) * f.cos + (d / 2 + k[1]) * f.sin, f.y + y, f.z - (cx + k[0]) * f.sin + (d / 2 + k[1]) * f.cos]; b.quad(g(p, r * fh), g(q, r * fh), g(q, r * fh + fh), g(p, r * fh + fh), L.winStucco, [0.5 - 0.42 * s, 0, 0.5 + 0.42 * s, 1], col, 1, 1, R()); } b.box(f, cx - 1.6, floors * fh, d / 2, cx + 1.6, floors * fh + 0.3, d / 2 + 1.5, L.white, WHITE); }
    for (let r = 1; r <= floors; r++) b.box(f, -w / 2 - 0.2, r * fh - 0.12, d / 2, w / 2 + 0.2, r * fh + 0.1, d / 2 + 0.3, L.white, WHITE); const y = floors * fh; this.gable(f, w, d, y, 4.2, 0.4, L.slate, W, L.stucco, col); b.box(f, -3.4, lo - hi, d / 2, 3.4, 0.05, d / 2 + 3, L.stone, STONE); b.box(f, -3.6, 3.3, d / 2, 3.6, 3.9, d / 2 + 3.4, L.white, [0.5, 0.12, 0.14], { bottom: true }); this.sign(f, -3.4, 3.4, 3.35, 0.5, d / 2 + 3.42, sign); for (const s of [-3.2, 3.2]) b.box(f, s - 0.1, 0, d / 2 + 3, s + 0.1, 3.3, d / 2 + 3.2, L.metal, [0.8, 0.7, 0.4]);
    this.solid(f, -w / 2, -d / 2, w / 2, d / 2 + 0.6, -3, y + 3); this.footprints.push([x, z, a, w, d]);
  }
}

// ---- placing buildings along the street frontages --------------------------------------------------
const sat2 = (A, B, pad = 0) => { // oriented rectangle overlap
  for (const [p, q] of [[A, B], [B, A]]) { const c = Math.cos(p.a), s = Math.sin(p.a), dx = q.x - p.x, dz = q.z - p.z, lx = dx * c - dz * s, lz = dx * s + dz * c, rc = Math.abs(Math.cos(q.a - p.a)), rs = Math.abs(Math.sin(q.a - p.a)); if (Math.abs(lx) > p.w / 2 + (q.w / 2) * rc + (q.d / 2) * rs + pad || Math.abs(lz) > p.d / 2 + (q.w / 2) * rs + (q.d / 2) * rc + pad) return false; }
  return true;
};
export function populate(arch, reserved) {
  const R = rng(31337);
  for (const bl of blocks) {
    const placed = reserved.filter((r) => r.block === bl.id || r.block == null).map((r) => ({ ...r })), T = bl.type; if ('PGYDKM'.includes(T) && T !== 'M' && T !== 'K') continue;
    const sides = [ // [from, to] along the building line, lattice functions, facing outwards
      { t0: bl.c, t1: bl.c + bl.w, p: (t, e) => P(t, V(bl.r, t, halfV(bl.r) + PAVE + e)), j: bl.r, row: true }, { t0: bl.r, t1: bl.r + bl.h, p: (t, e) => P(U(bl.c + bl.w, t, -(halfU(bl.c + bl.w) + PAVE + e)), t), j: bl.c + bl.w },
      { t0: bl.c + bl.w, t1: bl.c, p: (t, e) => P(t, V(bl.r + bl.h, t, -(halfV(bl.r + bl.h) + PAVE + e))), j: bl.r + bl.h, row: true }, { t0: bl.r + bl.h, t1: bl.r, p: (t, e) => P(U(bl.c, t, halfU(bl.c) + PAVE + e), t), j: bl.c },
    ];
    const rbs = [[bl.c, bl.r], [bl.c + bl.w, bl.r], [bl.c, bl.r + bl.h], [bl.c + bl.w, bl.r + bl.h]].map(([i, j]) => nodeAt(i, j)).filter((n) => n?.rb);
    const inside = (q) => { // all corners behind the building lines
      const c = Math.cos(q.a), s = Math.sin(q.a); for (const i of [-0.5, 0.5]) for (const j of [-0.5, 0.5]) { const x = q.x + i * q.w * c + j * q.d * s, z = q.z - i * q.w * s + j * q.d * c; for (const sd of sides) { const o = sd.p(sd.t0 + (sd.t1 - sd.t0) * 0.5, 0); void o; } for (const n of rbs) if (Math.hypot(x - n.x, z - n.z) < RB_R + PAVE) return false; if (!within(bl, x, z)) return false; } return true; };
    const tryPlace = (q, pad, fn) => { if (!inside(q) || placed.some((p) => sat2(p, q, pad))) return false; placed.push(q); fn(q); return true; };
    sides.forEach((sd, si) => {
      const len = (() => { let l = 0, p = sd.p(sd.t0, 0); for (let k = 1; k <= 10; k++) { const q = sd.p(lerp(sd.t0, sd.t1, k / 10), 0); l += Math.hypot(q[0] - p[0], q[1] - p[1]); p = q; } return l; })();
      const pose = (s, w, d, back) => { const t = lerp(sd.t0, sd.t1, clamp(s / len, 0, 1)), dt = ((sd.t1 - sd.t0) * (w / 2)) / len, a0 = sd.p(t - dt, 0), a1 = sd.p(t + dt, 0), dx = a1[0] - a0[0], dz = a1[1] - a0[1], l = Math.hypot(dx, dz), nx = dz / l, nz = -dx / l, off = back + d / 2, cx = (a0[0] + a1[0]) / 2, cz = (a0[1] + a1[1]) / 2; return { x: cx - nx * off, z: cz - nz * off, a: Math.atan2(nx, nz), w, d }; };
      let s = 8 + PAVE; const rowCol = R.pick(BRICKS), stucco = T === 'H' || (T === 'T' && R.chance(0.22)), pastel = () => R.pick(PASTEL); let flip = false, style = R.int(0, 2);
      while (s < len - 8) {
        let w, d, back = 0.1, fn, pad = -0.35, gap = 0;
        const main = sd.row ? sd.j === 5 || sd.j === 9 : sd.j === 6;
        if (T === 'T') { if (main && R.chance(0.8)) { w = R.range(7, 10); d = 11; fn = (q) => arch.shop(q.x, q.z, q.a, w, d); } else { w = 5.6; d = 8.4; back = 2.5; flip = !flip; const f2 = flip; fn = (q) => arch.terrace(q.x, q.z, q.a, { col: stucco ? pastel() : rowCol, stucco, flip: f2 }); if (R.chance(0.05)) gap = 4; } }
        else if (T === 'V') { w = 12; d = 9; back = 6.5; gap = R.range(5, 9); pad = 1; fn = (q) => { arch.villa(q.x, q.z, q.a); arch.lots.push({ ...q, kind: 'villa' }); }; }
        else if (T === 'S' || T === 'M' || T === 'H') { w = R.range(7, 12.5); d = R.range(11, 14); if (T === 'H' && sd.row && sd.j === 9) { w = 34; d = 14; back = 3; fn = (q) => arch.hotel(q.x, q.z, q.a, 32, 13, R.int(4, 5), 22); gap = 2; } else fn = (q) => arch.shop(q.x, q.z, q.a, w, d, { style: R.chance(0.7) ? style : R.int(0, 2), pub: R.chance(0.1), floors: T === 'M' ? 3 : undefined, sign: undefined }); if (T === 'M') { back = 0.1; } if (R.chance(0.08)) gap = 3.5; }
        else if (T === 'O') { const tall = R.chance(0.5); w = R.range(22, 30); d = R.range(20, 26); back = 3; gap = R.range(5, 9); pad = 3; fn = (q) => (tall ? arch.tower(q.x, q.z, q.a, w - 1, d - 1, R.int(12, 30)) : arch.office(q.x, q.z, q.a, w, d, R.int(4, 9))); }
        else if (T === 'F') { w = 30; d = 15; back = 9; gap = 14; pad = 9; fn = (q) => arch.flats(q.x, q.z, q.a, w, d, R.int(6, 15)); }
        else if (T === 'W') { w = R.range(24, 36); d = R.range(18, 24); back = 1.5; gap = R.range(4, 9); pad = 2; fn = (q) => (R.chance(0.62) ? arch.warehouse(q.x, q.z, q.a, w, d) : arch.shed(q.x, q.z, q.a, w, d, R.range(7, 10))); }
        else if (T === 'I') { w = R.range(20, 34); d = R.range(16, 24); back = 6; gap = R.range(6, 12); pad = 3; fn = (q) => arch.shed(q.x, q.z, q.a, w, d, R.range(6, 9)); }
        else break;
        const q = pose(s + w / 2, w, d, back); if (s + w > len - 6 || !tryPlace(q, pad, fn)) { s += 2.5; continue; }
        s += w + gap + (T === 'T' ? 0.02 : 0.05);
      }
    });
    if ('SH'.includes(T)) for (let i = 0; i < 70 * bl.w * bl.h; i++) { // workshops, extensions and garages behind the frontages
      const p = blockPoint(bl, R(), R(), PAVE + 6), al = placed.length ? R.pick(placed).a : 0, w = R.range(6, 14), d = R.range(5, 10), q = { x: p[0], z: p[1], a: al, w, d }; tryPlace(q, R.chance(0.6) ? -0.4 : 3.5, () => arch.annex(q.x, q.z, q.a, w, d)); }
    if (T === 'T') for (let i = 0; i < 12; i++) { const p = blockPoint(bl, R.range(0.3, 0.7), R.range(0.3, 0.7), PAVE + 10); const w = 14, d = 5.5, q = { x: p[0], z: p[1], a: placed[0]?.a || 0, w: w + 26, d: d + 26 }; if (tryPlace(q, 0, () => arch.annex(q.x, q.z, q.a, w, d, true))) break; }
    bl.placed = placed;
  }
}
/** Point inside the building line of a block? */
export function within(bl, x, z, ext = PAVE - 0.05) {
  let u = null; const inv = invCache(x, z); u = inv[0]; const v = inv[1];
  return u > U(bl.c, v, halfU(bl.c) + ext) && u < U(bl.c + bl.w, v, -(halfU(bl.c + bl.w) + ext)) && v > V(bl.r, u, halfV(bl.r) + ext) && v < V(bl.r + bl.h, u, -(halfV(bl.r + bl.h) + ext));
}
import { invP } from './layout.js';
let lk = '', lv = null; const invCache = (x, z) => { const k = x + ',' + z; if (k !== lk) { lk = k; lv = invP(x, z); } return lv; };

/** Pose of a building on one side of a block (0 north, 1 east, 2 south, 3 west), f = 0..1 along it. */
export function frontage(c, r, side, f, w, d, back = 0.1) {
  const bl = blocks.find((b) => c >= b.c && c < b.c + b.w && r >= b.r && r < b.r + b.h), e = PAVE;
  const S = [[(t) => P(t, V(bl.r, t, halfV(bl.r) + e)), bl.c, bl.c + bl.w], [(t) => P(U(bl.c + bl.w, t, -(halfU(bl.c + bl.w) + e)), t), bl.r, bl.r + bl.h], [(t) => P(t, V(bl.r + bl.h, t, -(halfV(bl.r + bl.h) + e))), bl.c + bl.w, bl.c], [(t) => P(U(bl.c, t, halfU(bl.c) + e), t), bl.r + bl.h, bl.r]][side];
  const t = lerp(S[1], S[2], f), g = 0.04 * Math.sign(S[2] - S[1]), a = S[0](t - g), b = S[0](t + g), m = S[0](t), dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), nx = dz / l, nz = -dx / l;
  return { block: bl.id, x: m[0] - nx * (back + d / 2), z: m[1] - nz * (back + d / 2), a: Math.atan2(nx, nz), w, d, nx, nz, front: [m[0] - nx * back, m[1] - nz * back] };
}

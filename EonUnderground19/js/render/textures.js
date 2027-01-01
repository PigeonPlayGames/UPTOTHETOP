// Paints every surface in the city at start-up: brick, slate, asphalt, windows, shopfronts...
// Each layer has three hand-drawn canvases: A = colour, H = height (becomes a normal map),
// M = material (red: roughness, green: how much the vertex tint applies, blue: glass / light mask).
// They are packed into two texture arrays so the whole city renders with one material.
import * as THREE from 'three';
import { rng } from '../core/util.js';

export const LAYERS = ['white', 'asphalt', 'street', 'mainroad', 'zebraS', 'zebraM', 'stopS', 'stopM', 'paving', 'kerb', 'cobble', 'grass', 'sand', 'concrete', 'brick', 'stone', 'stucco', 'slate', 'corrugated', 'gravel', 'planks',
  'shutter', 'garage', 'hedge', 'bark', 'container', 'rust', 'clock', 'metal', 'dirt', 'hazard', 'deck', 'timber', 'rock'];
export const L = Object.fromEntries(LAYERS.map((n, i) => [n, i]));
// Walls with windows are worked out in the shader (facade.js) and have numbers from 64 up.
Object.assign(L, { winSash: 70, winStucco: 71, winStone: 72, office: 73, curtain: 74, flats: 75, balcony: 76, warehouse: 77, indwin: 78, shopB: 79, lobby: 80, sign: 81, bay: 82, fan: 83, winSide: 84, warehouseWall: 69 });
export function buildTextures(size, anisotropy, onProgress) {
  const S = size, N = LAYERS.length, R = rng(77);
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d', { willReadFrequently: true }); g.scale(S / 256, S / 256); return g; };
  const A = mk(), H = mk(), M = mk();
  const a0 = new Uint8Array(S * S * 4 * N), a1 = new Uint8Array(S * S * 4 * N);
  const all = [A, H, M];
  // --- drawing helpers (all in 256-unit space) ---
  const fill = (g, c, x = 0, y = 0, w = 256, h = 256) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const gray = (v) => { v = Math.max(0, Math.min(255, v | 0)); return `rgb(${v},${v},${v})`; };
  const mat = (rough, tint, glass) => `rgb(${(rough * 255) | 0},${(tint * 255) | 0},${(glass * 255) | 0})`;
  const base = (col, h, rough, tint = 1, glass = 0) => { fill(A, col); fill(H, gray(h)); fill(M, mat(rough, tint, glass)); };
  /** A panel on all three canvases at once. */
  const box = (x, y, w, h, col, height, rough, tint = 0, glass = 0) => { fill(A, col, x, y, w, h); fill(H, gray(height), x, y, w, h); fill(M, mat(rough, tint, glass), x, y, w, h); };
  /** Tileable speckle: small blots wrapped at the edges. */
  const speckle = (n, r0, r1, colFn, ctxs = [A], alpha = 0.2) => {
    for (let i = 0; i < n; i++) {
      const x = R() * 256, y = R() * 256, r = R.range(r0, r1), c = colFn();
      for (const g of ctxs) { g.globalAlpha = alpha * R.range(0.4, 1); g.fillStyle = c; for (const ox of [0, x < r ? 256 : x > 256 - r ? -256 : 0]) for (const oy of [0, y < r ? 256 : y > 256 - r ? -256 : 0]) { if ((ox || oy) || true) { g.beginPath(); g.ellipse(x + ox, y + oy, r, r * R.range(0.6, 1), 0, 0, 7); g.fill(); } } g.globalAlpha = 1; }
    }
  };
  // Fine grain: per-pixel noise blended over the layer, so nothing reads as spots at a distance.
  const nc = document.createElement('canvas'); nc.width = nc.height = S; { const g = nc.getContext('2d'), d = g.createImageData(S, S); for (let i = 0; i < S * S; i++) { const v = R() * 255; d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v; d.data[i * 4 + 3] = 255; } g.putImageData(d, 0, 0); }
  const grain = (a = 0.3, h = 0.12, zoom = 1) => { for (const [g, al, op] of [[A, a, 'overlay'], [H, h, 'source-over']]) { if (!al) continue; g.save(); g.globalAlpha = al; g.globalCompositeOperation = op; const ox = R() * 256, oy = R() * 256, z = 256 * zoom; for (let x = -ox; x < 256; x += z) for (let y = -oy; y < 256; y += z) g.drawImage(nc, x, y, z, z); g.restore(); } };
  const grime = (strength = 0.25) => { const g = A.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, `rgba(20,16,12,${strength})`); g.addColorStop(0.12, 'rgba(20,16,12,0)'); g.addColorStop(0.85, 'rgba(20,16,12,0)'); g.addColorStop(1, `rgba(20,16,12,${strength})`); A.fillStyle = g; A.fillRect(0, 0, 256, 256); };
  const bricks = (col = '#b9ada2', mortar = '#8f877d', rows = 32) => {
    base(mortar, 96, 0.92, 1);
    const bh = 256 / rows, bw = bh * 3;
    const cols = Math.round(256 / bw), w = 256 / cols;
    for (let r = 0; r < rows; r++) for (let c = -1; c <= cols; c++) {
      const x = c * w + (r % 2 ? w / 2 : 0), y = r * bh, v = R.range(0.8, 1.14), warm = R.range(-8, 12);
      const [cr, cg, cb] = [parseInt(col.slice(1, 3), 16), parseInt(col.slice(3, 5), 16), parseInt(col.slice(5, 7), 16)];
      A.fillStyle = `rgb(${Math.min(255, cr * v + warm) | 0},${Math.min(255, cg * v) | 0},${Math.min(255, cb * v - warm * 0.4) | 0})`;
      A.fillRect(x + 0.45, y + 0.45, w - 0.9, bh - 0.9); fill(H, gray(150 + R.range(-16, 16)), x + 0.5, y + 0.5, w - 1, bh - 1);
    }
    grain(0.18, 0, 20);
  };
  const text = (g, s, x, y, px, col, font = '"Big Shoulders Display"', weight = 900, maxW = 1e4) => { g.font = `${weight} ${px}px ${font}, "Arial Narrow", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(s, x, y, maxW); };

  const asphalt = () => { base('#55565a', 120, 0.88, 0.4); grain(0.15, 0.08); grain(0.07, 0.03, 2.4); grain(0.16, 0, 20); };
  const wear = () => { for (let i = 0; i < 5; i++) { A.strokeStyle = 'rgba(25,25,27,.5)'; H.strokeStyle = 'rgba(70,70,70,.8)'; for (const g of [A, H]) { g.lineWidth = 0.8; g.beginPath(); let x = R() * 256, y = R() * 256; g.moveTo(x, y); const s = R(); for (let k = 0; k < 7; k++) { x += (s - 0.5) * 30 + (R() - 0.5) * 10; y += 9; g.lineTo(x, y); } g.stroke(); } } };
  const paint = (x, y, w, h, c = '#d9d8d2') => { A.globalAlpha = 0.86; fill(A, c, x, y, w, h); A.globalAlpha = 1; fill(H, gray(136), x, y, w, h); fill(M, mat(0.6, 0, 0), x, y, w, h); A.globalAlpha = 0.16; for (let i = 0; i < (w * h) / 16; i++) fill(A, '#48494b', x + R() * w, y + R() * h, 1.6, 1.6); A.globalAlpha = 1; };
  // Across-road scale: 256 units = full width. `m` converts metres to units.
  const roadLines = (width, main) => {
    const m = 256 / width, y = (v) => v * 32; // 8 m per tile lengthways
    const gutter = A.createLinearGradient(0, 0, 256, 0); for (const [p, a] of [[0, 0.5], [0.06, 0], [0.94, 0], [1, 0.5]]) gutter.addColorStop(p, `rgba(24,22,20,${a})`); A.fillStyle = gutter; A.fillRect(0, 0, 256, 256);
    if (main) { for (const s of [-1, 1]) { paint(128 + s * 0.12 * m - 0.05 * m, 0, 0.1 * m, 256); for (const k of [0, 4]) paint(128 + s * 3.55 * m - 0.06 * m, y(k), 0.12 * m, y(2)); } }
    else for (const k of [0, 4]) paint(128 - 0.06 * m, y(k), 0.12 * m, y(2.4));
    if (main) for (const s of [0, 1]) for (const o of [0.28, 0.52]) paint(s ? 256 - (o + 0.09) * m : o * m, 0, 0.09 * m, 256, '#c9a63a'); // double yellows
  };
  const zebra = (width) => { const n = Math.round(width / 1.1), w = 256 / n; for (let i = 0; i < n; i++) if (i % 2 === 0) paint(i * w + w * 0.1, 40, w * 0.95, 176); };
  const stop = (width) => { const m = 256 / width; paint(128, 150, 128 - 0.7 * m, 10); paint(128, 180, 128 - 0.7 * m, 5); };

  const painters = {
    white() { base('#ffffff', 128, 0.75, 1); },
    asphalt() { asphalt(); wear(); },
    street() { asphalt(); roadLines(10.4, false); wear(); },
    mainroad() { asphalt(); roadLines(14.4, true); wear(); },
    zebraS() { asphalt(); zebra(10.4); }, zebraM() { asphalt(); zebra(14.4); },
    stopS() { asphalt(); stop(10.4); }, stopM() { asphalt(); stop(14.4); },
    paving() { base('#6d6a64', 90, 0.85, 1); for (let r = 0; r < 4; r++) for (let c = -1; c < 3; c++) { const x = c * 128 + (r % 2) * 64, v = R.range(150, 178); A.fillStyle = `rgb(${v},${v - 3},${v - 10})`; A.fillRect(x + 1, r * 64 + 1, 126, 62); fill(H, gray(150 + R.range(-10, 10)), x + 1.4, r * 64 + 1.4, 125.2, 61.2); } grain(0.2, 0.06); grain(0.08, 0.02, 3); grain(0.16, 0, 18); },
    kerb() { base('#8d8b86', 90, 0.8, 1); for (let r = 0; r < 4; r++) { const v = R.range(158, 182); A.fillStyle = `rgb(${v},${v},${v - 4})`; A.fillRect(0, r * 64 + 1, 256, 62); fill(H, gray(150), 0, r * 64 + 1.5, 256, 61); } grain(0.22, 0.06); },
    cobble() { base('#4a463f', 60, 0.8, 1); for (let r = 0; r < 16; r++) for (let c = -1; c < 11; c++) { const w = 25.6, x = c * w + (r % 2) * 12.8, v = R.range(112, 160); A.fillStyle = `rgb(${v},${v - 4},${v - 12})`; for (const [g, col] of [[A, A.fillStyle], [H, gray(140 + R.range(-24, 24))]]) { g.fillStyle = col; g.beginPath(); g.roundRect(x + 1.3, r * 16 + 1.3, w - 2.6, 13.4, 4); g.fill(); } } speckle(160, 1, 4, () => '#33302b', [A], 0.3); },
    grass() { base('#5c6b38', 110, 0.95, 1); for (let i = 0; i < 5200; i++) { const x = R() * 256, y = R() * 256, v = R(); A.strokeStyle = `rgba(${60 + v * 70 | 0},${82 + v * 70 | 0},${34 + v * 34 | 0},.6)`; A.lineWidth = 0.9; const ex = x + R.range(-3, 3), ey = y - R.range(2, 7); H.strokeStyle = gray(82 + v * 66); H.lineWidth = 1.3; for (const g of [A, H]) { g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke(); } } grain(0.2, 0, 18); },
    sand() { base('#c9b48c', 128, 0.95, 1); grain(0.4, 0.2); for (let i = 0; i < 16; i++) { H.strokeStyle = 'rgba(90,90,90,.5)'; H.lineWidth = 4; H.beginPath(); for (let x = 0; x <= 256; x += 8) H.lineTo(x, i * 16 + 4 * Math.sin((x / 256) * 6.283 * 2 + i)); H.stroke(); } },
    concrete() { base('#a7a49c', 130, 0.86, 1); grain(0.2, 0.06); grain(0.2, 0, 22); for (const y of [0, 128]) { fill(A, 'rgba(50,48,44,.5)', 0, y, 256, 1.2); fill(H, gray(60), 0, y, 256, 1.6); } for (const x of [40, 128, 216]) for (const y of [30, 98, 158, 226]) { A.fillStyle = 'rgba(50,48,44,.55)'; A.beginPath(); A.arc(x, y, 1.6, 0, 7); A.fill(); } },
    brick() { bricks(); },
    stone() { base('#a49a86', 80, 0.82, 1); for (let r = 0; r < 8; r++) for (let c = -1; c < 5; c++) { const x = c * 64 + (r % 2) * 32, v = R.range(0.9, 1.08); A.fillStyle = `rgb(${200 * v | 0},${189 * v | 0},${165 * v | 0})`; A.fillRect(x + 0.8, r * 32 + 0.8, 62.4, 30.4); fill(H, gray(150 + R.range(-8, 8)), x + 1.4, r * 32 + 1.4, 61.2, 29.2); } speckle(200, 1, 5, () => R.pick(['#8c8370', '#ddd3bd']), [A], 0.08); },
    stucco() { base('#e9e5da', 128, 0.88, 1); grain(0.14, 0.1); grain(0.14, 0, 24); },
    slate() { base('#3c4148', 60, 0.62, 1); for (let r = 0; r < 16; r++) for (let c = -1; c < 13; c++) { const w = 21.33, x = c * w + (r % 2) * w / 2, v = R.range(0.8, 1.2); A.fillStyle = `rgb(${86 * v | 0},${93 * v | 0},${104 * v | 0})`; A.fillRect(x + 0.5, r * 16, w - 1, 15.2); const g = H.createLinearGradient(0, r * 16, 0, r * 16 + 16); g.addColorStop(0, gray(90)); g.addColorStop(0.92, gray(185)); g.addColorStop(1, gray(40)); H.fillStyle = g; H.fillRect(x + 0.5, r * 16, w - 1, 16); } speckle(40, 3, 12, () => R.pick(['#77803f', '#2c3036']), [A], 0.16); },
    corrugated() { base('#b4b8ba', 128, 0.45, 1); for (let i = 0; i < 16; i++) { for (const [g, a, b] of [[A, '#c4c8ca', '#8d9194'], [H, gray(210), gray(50)]]) { const l = g.createLinearGradient(i * 16, 0, i * 16 + 16, 0); l.addColorStop(0, b); l.addColorStop(0.3, a); l.addColorStop(0.7, a); l.addColorStop(1, b); g.fillStyle = l; g.fillRect(i * 16, 0, 16, 256); } } grain(0.16, 0, 16); fill(A, 'rgba(40,40,40,.35)', 0, 0, 256, 2); },
    gravel() { base('#77746d', 110, 0.95, 1); grain(0.6, 0.35); grain(0.2, 0.1, 3); },
    planks() { for (let i = 0; i < 8; i++) { const v = R.range(0.82, 1.1); box(i * 32, 0, 32, 256, `rgb(${148 * v | 0},${124 * v | 0},${96 * v | 0})`, 150 + R.range(-14, 14), 0.8, 1); for (let k = 0; k < 9; k++) { A.fillStyle = `rgba(60,44,30,${R.range(0.05, 0.22)})`; A.fillRect(i * 32 + R() * 30, 0, 1, 256); } fill(A, '#1f1812', i * 32, 0, 1.6, 256); fill(H, gray(10), i * 32, 0, 2, 256); } },
    shutter() { base('#8d9296', 128, 0.42, 1); for (let i = 0; i < 28; i++) { fill(A, `rgba(255,255,255,.13)`, 0, i * 9.14, 256, 3); fill(A, 'rgba(0,0,0,.3)', 0, i * 9.14 + 7, 256, 2); fill(H, gray(200), 0, i * 9.14, 256, 5); fill(H, gray(60), 0, i * 9.14 + 7, 256, 2); } for (const x of [0, 246]) box(x, 0, 10, 256, '#4b4f52', 230, 0.5, 0); fill(A, 'rgba(30,24,18,.25)', 0, 226, 256, 30); },
    garage() { base('#c9c9c9', 140, 0.4, 1); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { box(c * 64 + 6, r * 64 + 6, 52, 52, '#bdbdbd', 100, 0.4, 1); box(c * 64 + 11, r * 64 + 11, 42, 42, '#d0d0d0', 160, 0.4, 1); } },
    hedge() { base('#2f4522', 90, 0.95, 1); for (let i = 0; i < 2600; i++) { const v = R(), x = R() * 256, y = R() * 256; A.fillStyle = `rgb(${38 + v * 54 | 0},${62 + v * 70 | 0},${26 + v * 32 | 0})`; A.beginPath(); A.ellipse(x, y, 3.6, 2, R() * 3, 0, 7); A.fill(); H.fillStyle = gray(50 + v * 190); H.beginPath(); H.ellipse(x, y, 3.4, 2, R() * 3, 0, 7); H.fill(); } },
    bark() { base('#6d5f50', 90, 0.95, 1); for (let i = 0; i < 260; i++) { const x = R() * 256; for (const [g, c] of [[A, R.pick(['#473b30', '#87786a'])], [H, gray(R.range(30, 220))]]) { g.strokeStyle = c; g.globalAlpha = 0.6; g.lineWidth = R.range(1, 4); g.beginPath(); const y = R() * 256; g.moveTo(x, y); g.lineTo(x + R.range(-5, 5), y + R.range(20, 60)); g.stroke(); g.globalAlpha = 1; } } },
    container() { base('#c2c2c2', 128, 0.5, 1); for (let i = 0; i < 20; i++) { const x = i * 12.8; for (const [g, a, b] of [[A, '#d2d2d2', '#9a9a9a'], [H, gray(220), gray(40)]]) { const l = g.createLinearGradient(x, 0, x + 12.8, 0); l.addColorStop(0, b); l.addColorStop(0.35, a); l.addColorStop(0.65, a); l.addColorStop(1, b); g.fillStyle = l; g.fillRect(x, 0, 12.8, 256); } } for (const y of [0, 244]) box(0, y, 256, 12, '#a5a5a5', 235, 0.5, 1); for (let i = 0; i < 46; i++) { const x = R() * 256, y = R() < 0.5 ? 236 : 6; A.fillStyle = `rgba(96,52,26,${R.range(0.05, 0.28)})`; A.fillRect(x, y - (y > 100 ? R.range(0, 26) : 0), R.range(1, 7), R.range(8, 44)); } grain(0.12, 0); },
    rust() { base('#8a5a3a', 128, 0.88, 1); speckle(400, 2, 14, () => R.pick(['#5d3821', '#a8683c', '#74695f', '#3e2a1d']), [A, H], 0.3); },
    metal() { base('#b8bcc0', 128, 0.32, 1); grain(0.12, 0.04); grain(0.12, 0, 16); },
    dirt() { base('#6b5b47', 120, 0.96, 1); grain(0.4, 0.2); grain(0.2, 0.08, 6); grain(0.25, 0, 22); },
    hazard() { base('#d6a91a', 128, 0.5, 0.2); for (const g of [A]) { g.fillStyle = '#17181a'; for (let i = -4; i < 8; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64 + 32, 0); g.lineTo(i * 64 + 32 + 256, 256); g.lineTo(i * 64 + 256, 256); g.fill(); } } },
    deck() { painters.planks(); },
    timber() { base('#f2f2ee', 128, 0.42, 1); for (let i = 0; i < 46; i++) { const x = R() * 256; A.fillStyle = `rgba(60,56,50,${R.range(0.02, 0.07)})`; A.fillRect(x, 0, R.range(0.6, 2), 256); } grain(0.08, 0.03); grain(0.08, 0, 16); },
    // a weathered cliff: wavering beds of stone, split and cracked
    rock() { base('#8d8272', 118, 0.94, 1); const wav = (y, a, p, q) => (x) => y + a * Math.sin((x / 256) * 6.2832 + p) + a * 0.6 * Math.sin((x / 256) * 18.8496 + q) + a * 0.35 * Math.sin((x / 256) * 43.98 + p * 2); let y = -14, below = wav(y, 5, 1, 2); while (y < 262) { const h = R.range(7, 24), top = below, bot = wav(y + h, R.range(2, 6), R() * 6, R() * 6), v = R.range(-24, 20) | 0; for (const [g, c] of [[A, `rgba(${141 + v},${130 + v},${113 + (v * 0.85 | 0)},.8)`], [H, gray(104 + R.range(0, 64))]]) { g.fillStyle = c; g.beginPath(); for (let x = 0; x <= 256; x += 8) g.lineTo(x, top(x)); for (let x = 256; x >= 0; x -= 8) g.lineTo(x, bot(x)); g.fill(); } for (const [g, c, w] of [[A, 'rgba(52,44,36,.42)', 1.5], [H, gray(58), 2.2]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); for (let x = 0; x <= 256; x += 8) g.lineTo(x, bot(x)); g.stroke(); } below = bot; y += h; }
      for (let i = 0; i < 74; i++) { let x = R() * 256, z = R() * 256; const p = [[x, z]], n = 3 + (R() * 5 | 0); for (let k = 0; k < n; k++) p.push([(x += R.range(-6, 6)), (z += R.range(4, 11))]); for (const [g, c, w] of [[A, 'rgba(46,38,31,.4)', R.range(0.8, 1.8)], [H, gray(66), 2]]) { g.strokeStyle = c; g.lineWidth = w; for (const o of [0, -256, 256]) { g.beginPath(); p.forEach((q) => g.lineTo(q[0] + o, q[1])); g.stroke(); } } } speckle(160, 3, 15, () => R.pick(['#a69b86', '#6d6456', '#93896f', '#7d7f66']), [A], 0.22); speckle(60, 2, 8, () => gray(R.range(90, 150)), [H], 0.5); grain(0.35, 0.1); grain(0.25, 0, 12); },
    clock() { base('#d9cfb8', 130, 0.7, 0.3); for (const [g, c] of [[A, '#22262a'], [H, gray(200)]]) { g.fillStyle = c; g.beginPath(); g.arc(128, 128, 116, 0, 7); g.fill(); } A.fillStyle = '#f7efd8'; A.beginPath(); A.arc(128, 128, 104, 0, 7); A.fill(); M.fillStyle = mat(0.4, 0, 1); M.beginPath(); M.arc(128, 128, 104, 0, 7); M.fill(); A.strokeStyle = '#1b1d20'; for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; A.lineWidth = i % 3 ? 5 : 9; A.beginPath(); A.moveTo(128 + Math.cos(a) * 82, 128 + Math.sin(a) * 82); A.lineTo(128 + Math.cos(a) * 98, 128 + Math.sin(a) * 98); A.stroke(); } A.lineWidth = 9; A.beginPath(); A.moveTo(128, 138); A.lineTo(100, 78); A.stroke(); A.lineWidth = 6; A.beginPath(); A.moveTo(122, 134); A.lineTo(196, 98); A.stroke(); },
  };
  const NSTR = { asphalt: 0.8, street: 0.8, mainroad: 0.8, grass: 1.4, paving: 1.0, cobble: 1.8, brick: 1.1, slate: 1.5, rock: 2 };
  for (let k = 0; k < N; k++) {
    for (const g of all) { g.save(); g.globalAlpha = 1; }
    painters[LAYERS[k]](); for (const g of all) g.restore();
    const da = A.getImageData(0, 0, S, S).data, dh = H.getImageData(0, 0, S, S).data, dm = M.getImageData(0, 0, S, S).data;
    const o = k * S * S * 4, str = (NSTR[LAYERS[k]] || 1.2) * (S / 256) * 0.9;
    for (let y = 0; y < S; y++) {
      const yu = ((y - 1 + S) % S) * S, yd = ((y + 1) % S) * S, yy = y * S;
      for (let x = 0; x < S; x++) {
        const i = (yy + x) * 4, xl = (x - 1 + S) % S, xr = (x + 1) % S, q = o + ((S - 1 - y) * S + x) * 4; // stored bottom row first
        const dx = (dh[(yy + xl) * 4] - dh[(yy + xr) * 4]) * str, dy = (dh[(yd + x) * 4] - dh[(yu + x) * 4]) * str;
        const inv = 127 / Math.sqrt(dx * dx + dy * dy + 65025);
        a0[q] = da[i]; a0[q + 1] = da[i + 1]; a0[q + 2] = da[i + 2]; a0[q + 3] = dm[i + 1];
        a1[q] = 128 + dx * inv; a1[q + 1] = 128 + dy * inv; a1[q + 2] = dm[i]; a1[q + 3] = dm[i + 2];
      }
    }
    onProgress?.(k / N);
  }
  const make = (data, srgb) => {
    const t = new THREE.DataArrayTexture(data, S, S, N);
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true; t.anisotropy = anisotropy; t.needsUpdate = true; return t;
  };
  return { albedo: make(a0, true), surface: make(a1, false) };
}

/** Alpha-tested leaf cluster used by the trees. */
export function leafTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), R = rng(5);
  for (let i = 0; i < 1500; i++) {
    const a = R() * 6.283, r = Math.sqrt(R()) * 236 * (0.86 + 0.14 * Math.sin(a * 7 + 1)), x = 256 + Math.cos(a) * r, y = 256 + Math.sin(a) * r, v = R();
    g.fillStyle = `rgb(${74 + v * 84 | 0},${98 + v * 84 | 0},${40 + v * 38 | 0})`; g.save(); g.translate(x, y); g.rotate(R() * 6.283); g.beginPath(); g.ellipse(0, 0, 11.5, 5, 0, 0, 7); g.fill(); g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; return t;
}
/** Soft round sprite for smoke, light pools and glows. */
export function softTexture(power = 1.6) {
  const n = 64, d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const r = Math.min(1, Math.hypot(x - 31.5, y - 31.5) / 31.5), v = Math.pow(1 - r, power) * 255, i = (y * n + x) * 4; d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = v; }
  const t = new THREE.DataTexture(d, n, n); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

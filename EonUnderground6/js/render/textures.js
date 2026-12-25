// Paints every surface in the city at start-up: brick, slate, asphalt, windows, shopfronts...
// Each layer has three hand-drawn canvases: A = colour, H = height (becomes a normal map),
// M = material (red: roughness, green: how much the vertex tint applies, blue: glass / light mask).
// They are packed into two texture arrays so the whole city renders with one material.
import * as THREE from 'three';
import { rng } from '../core/util.js';

export const LAYERS = ['white', 'asphalt', 'street', 'mainroad', 'zebraS', 'zebraM', 'stopS', 'stopM', 'paving', 'kerb', 'cobble', 'grass', 'sand', 'concrete', 'brick', 'stone', 'stucco', 'slate', 'corrugated', 'gravel', 'planks',
  'winSash', 'winStucco', 'winStone', 'shopA', 'shopB', 'shopC', 'office', 'curtain', 'flats', 'balcony', 'warehouse', 'shutter', 'door', 'garage', 'indwin', 'hedge', 'bark', 'container', 'rust', 'signs0', 'signs1', 'signs2', 'signs3', 'clock', 'metal', 'dirt', 'pubfront', 'warehouseWall', 'hazard', 'deck'];
export const L = Object.fromEntries(LAYERS.map((n, i) => [n, i]));
/** 32 shop signs, eight rows per sheet. */
export const SIGNS = ['TIDEWAY FISH BAR', 'BRINE & BATTER', 'HARROW NEWS', 'KETTLE & CO', 'LANTERN LAUNDRY', 'DOCKSIDE PAWN', 'OTTOLINE FLOWERS', 'SALT RECORDS',
  'THE DROWNED BELL', 'THE KEEL', 'NIGHT OWL TAXIS', 'MOLLOY & SONS', 'ANCHOR HARDWARE', 'PEARL NAILS', 'QUAY PHARMACY', 'STARBOARD GYM',
  'RENNER MOTORS', 'TACKLE & MARINE', 'SPRAY & AWAY', 'GULL STREET BAKERY', 'SHIPPING FORECAST', 'VANE MARITIME', 'HARROW GRAND', 'PIER AMUSEMENTS',
  'HARROW INFIRMARY', 'HARBOUR POLICE', 'GULL ROOST FLATS', 'BONDED STORE 7', 'TIDAL FM 98.4', 'FERRY TICKETS', 'CHANNEL TOWAGE', 'HARROWMOUTH'];
const SIGN_COL = ['#123a52', '#8c2f22', '#c9b37e', '#22443a', '#e8e2d2', '#5a1f3a', '#2f5d4a', '#1c1c22', '#0f2a24', '#3a1414', '#e2a21b', '#20324f', '#a34a17', '#d98a9c', '#1d6b52', '#17191d', '#b3541e', '#1b4a4f', '#cf3f2e', '#f0dfb8', '#26394d', '#0d1a2b', '#f3ecdc', '#c22f3d', '#0f5fa8', '#12294d', '#3d3a34', '#4a2a1c', '#111318', '#175a66', '#7a1f1f', '#e8e2d2'];
const SIGN_INK = ['#fff', '#ffe9b0', '#241a10', '#f1e3bd', '#1f3a4a', '#ffd36b', '#fff4e4', '#e8c56a', '#e6c25a', '#e9c58d', '#141414', '#f2efe6', '#fff', '#3a1020', '#fff', '#ff5a36', '#fff', '#ffcf5e', '#fff', '#5a2f12', '#f2f6f8', '#9fd0e6', '#7a5a24', '#ffe27a', '#fff', '#fff', '#f0dfb8', '#e8d7b0', '#46e0c8', '#fff', '#fff', '#1f3a4a'];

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
  const interior = (x, y, w, h) => { // glass with a hint of room and sky
    const g = A.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#2b3a44'); g.addColorStop(0.5, '#1a242c'); g.addColorStop(1, '#10161b');
    A.fillStyle = g; A.fillRect(x, y, w, h); fill(H, gray(40), x, y, w, h); fill(M, mat(0.06, 0, 1), x, y, w, h);
  };
  const curtain = (x, y, w, h, c) => { A.fillStyle = c; A.fillRect(x, y, w, h); for (let i = 0; i < w; i += 2.4) { A.fillStyle = `rgba(0,0,0,${R.range(0.02, 0.16)})`; A.fillRect(x + i, y, 1.2, h); } fill(M, mat(0.35, 0, 0.62), x, y, w, h); };
  const sash = (x, y, w, h, frame = '#ece8df', panes = 2) => { // sliding sash window
    box(x - 4, y - 4, w + 8, h + 8, frame, 110, 0.5); interior(x, y, w, h);
    curtain(x, y, w * 0.2, h, '#a89a86'); curtain(x + w * 0.8, y, w * 0.2, h, '#a89a86');
    const bar = (bx, by, bw, bh) => box(bx, by, bw, bh, frame, 96, 0.5);
    bar(x, y + h / 2 - 2, w, 4); for (let i = 1; i < panes; i++) bar(x + (w * i) / panes - 1, y, 2, h);
    A.fillStyle = 'rgba(0,0,0,.45)'; A.fillRect(x, y, w, 3); A.fillRect(x, y, 2, h);
  };
  const lintel = (x, y, w, h, c = '#cfc6b4') => { box(x, y, w, h, c, 205, 0.8, 0.25); A.fillStyle = 'rgba(0,0,0,.35)'; A.fillRect(x, y + h, w, 2); };
  const text = (g, s, x, y, px, col, font = '"Big Shoulders Display"', weight = 900, maxW = 1e4) => { g.font = `${weight} ${px}px ${font}, "Arial Narrow", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(s, x, y, maxW); };

  const asphalt = () => { base('#55565a', 120, 0.88, 0.4); grain(0.22, 0.12); grain(0.07, 0.03, 2.4); grain(0.16, 0, 20); };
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

  const shopfront = (frame, stall, accent, doorAt) => {
    base('#c8c0b0', 150, 0.8, 1); box(0, 0, 256, 256, frame, 150, 0.45, 0.85);
    box(0, 206, 256, 50, stall, 165, 0.55, 0.85); box(0, 0, 256, 16, frame, 190, 0.5, 0.85);
    const ww = doorAt ? 160 : 232; const wx = 12;
    interior(wx, 26, ww, 178); // display
    for (let i = 0; i < 9; i++) { const h = R.range(18, 60), w = R.range(10, 26), x = wx + 6 + R() * (ww - w - 12); A.fillStyle = R.pick(['#d8a24a', '#c4533a', '#e7dcc4', '#4f8a8b', '#7d4f73', '#9bb36a']); A.globalAlpha = 0.75; A.fillRect(x, 200 - h, w, h); A.globalAlpha = 1; }
    A.fillStyle = 'rgba(255,214,150,.22)'; A.fillRect(wx, 26, ww, 60);
    for (const x of [wx + ww * 0.5 - 2]) box(x, 26, 4, 178, frame, 120, 0.45, 0.85);
    box(wx, 58, ww, 3, frame, 120, 0.45, 0.85);
    if (doorAt) { box(184, 20, 64, 236, accent, 120, 0.45, 0.6); interior(194, 34, 44, 130); box(232, 150, 4, 26, '#d9b15a', 190, 0.2); }
    grime(0.18);
  };

  const painters = {
    white() { base('#ffffff', 128, 0.75, 1); },
    asphalt() { asphalt(); wear(); },
    street() { asphalt(); roadLines(10.4, false); wear(); },
    mainroad() { asphalt(); roadLines(14.4, true); wear(); },
    zebraS() { asphalt(); zebra(10.4); }, zebraM() { asphalt(); zebra(14.4); },
    stopS() { asphalt(); stop(10.4); }, stopM() { asphalt(); stop(14.4); },
    paving() { base('#6d6a64', 90, 0.85, 1); for (let r = 0; r < 4; r++) for (let c = -1; c < 3; c++) { const x = c * 128 + (r % 2) * 64, v = R.range(150, 178); A.fillStyle = `rgb(${v},${v - 3},${v - 10})`; A.fillRect(x + 1, r * 64 + 1, 126, 62); fill(H, gray(150 + R.range(-10, 10)), x + 1.4, r * 64 + 1.4, 125.2, 61.2); } grain(0.4, 0.12); grain(0.16, 0, 18); },
    kerb() { base('#8d8b86', 90, 0.8, 1); for (let r = 0; r < 4; r++) { const v = R.range(158, 182); A.fillStyle = `rgb(${v},${v},${v - 4})`; A.fillRect(0, r * 64 + 1, 256, 62); fill(H, gray(150), 0, r * 64 + 1.5, 256, 61); } grain(0.4, 0.1); },
    cobble() { base('#4a463f', 60, 0.8, 1); for (let r = 0; r < 16; r++) for (let c = -1; c < 11; c++) { const w = 25.6, x = c * w + (r % 2) * 12.8, v = R.range(112, 160); A.fillStyle = `rgb(${v},${v - 4},${v - 12})`; for (const [g, col] of [[A, A.fillStyle], [H, gray(140 + R.range(-24, 24))]]) { g.fillStyle = col; g.beginPath(); g.roundRect(x + 1.3, r * 16 + 1.3, w - 2.6, 13.4, 4); g.fill(); } } speckle(160, 1, 4, () => '#33302b', [A], 0.3); },
    grass() { base('#5c6b38', 110, 0.95, 1); for (let i = 0; i < 5200; i++) { const x = R() * 256, y = R() * 256, v = R(); A.strokeStyle = `rgba(${60 + v * 70 | 0},${82 + v * 70 | 0},${34 + v * 34 | 0},.6)`; A.lineWidth = 0.9; A.beginPath(); A.moveTo(x, y); A.lineTo(x + R.range(-3, 3), y - R.range(2, 7)); A.stroke(); if (i % 3 === 0) { H.fillStyle = gray(70 + v * 130); H.fillRect(x, y, 1.6, 2.6); } } grain(0.2, 0, 18); },
    sand() { base('#c9b48c', 128, 0.95, 1); grain(0.4, 0.2); for (let i = 0; i < 16; i++) { H.strokeStyle = 'rgba(90,90,90,.5)'; H.lineWidth = 4; H.beginPath(); for (let x = 0; x <= 256; x += 8) H.lineTo(x, i * 16 + 4 * Math.sin((x / 256) * 6.283 * 2 + i)); H.stroke(); } },
    concrete() { base('#a7a49c', 130, 0.86, 1); grain(0.32, 0.1); grain(0.2, 0, 22); for (const y of [0, 128]) { fill(A, 'rgba(50,48,44,.5)', 0, y, 256, 1.2); fill(H, gray(60), 0, y, 256, 1.6); } for (const x of [40, 128, 216]) for (const y of [30, 98, 158, 226]) { A.fillStyle = 'rgba(50,48,44,.55)'; A.beginPath(); A.arc(x, y, 1.6, 0, 7); A.fill(); } },
    brick() { bricks(); },
    stone() { base('#a49a86', 80, 0.82, 1); for (let r = 0; r < 8; r++) for (let c = -1; c < 5; c++) { const x = c * 64 + (r % 2) * 32, v = R.range(0.9, 1.08); A.fillStyle = `rgb(${200 * v | 0},${189 * v | 0},${165 * v | 0})`; A.fillRect(x + 0.8, r * 32 + 0.8, 62.4, 30.4); fill(H, gray(150 + R.range(-8, 8)), x + 1.4, r * 32 + 1.4, 61.2, 29.2); } speckle(200, 1, 5, () => R.pick(['#8c8370', '#ddd3bd']), [A], 0.08); },
    stucco() { base('#e9e5da', 128, 0.88, 1); grain(0.14, 0.1); grain(0.14, 0, 24); },
    slate() { base('#3c4148', 60, 0.62, 1); for (let r = 0; r < 16; r++) for (let c = -1; c < 13; c++) { const w = 21.33, x = c * w + (r % 2) * w / 2, v = R.range(0.8, 1.2); A.fillStyle = `rgb(${86 * v | 0},${93 * v | 0},${104 * v | 0})`; A.fillRect(x + 0.5, r * 16, w - 1, 15.2); const g = H.createLinearGradient(0, r * 16, 0, r * 16 + 16); g.addColorStop(0, gray(90)); g.addColorStop(0.92, gray(185)); g.addColorStop(1, gray(40)); H.fillStyle = g; H.fillRect(x + 0.5, r * 16, w - 1, 16); } speckle(40, 3, 12, () => R.pick(['#77803f', '#2c3036']), [A], 0.16); },
    corrugated() { base('#b4b8ba', 128, 0.45, 1); for (let i = 0; i < 16; i++) { for (const [g, a, b] of [[A, '#c4c8ca', '#8d9194'], [H, gray(210), gray(50)]]) { const l = g.createLinearGradient(i * 16, 0, i * 16 + 16, 0); l.addColorStop(0, b); l.addColorStop(0.3, a); l.addColorStop(0.7, a); l.addColorStop(1, b); g.fillStyle = l; g.fillRect(i * 16, 0, 16, 256); } } grain(0.16, 0, 16); fill(A, 'rgba(40,40,40,.35)', 0, 0, 256, 2); },
    gravel() { base('#77746d', 110, 0.95, 1); grain(0.6, 0.35); grain(0.2, 0.1, 3); },
    planks() { for (let i = 0; i < 8; i++) { const v = R.range(0.82, 1.1); box(i * 32, 0, 32, 256, `rgb(${148 * v | 0},${124 * v | 0},${96 * v | 0})`, 150 + R.range(-14, 14), 0.8, 1); for (let k = 0; k < 9; k++) { A.fillStyle = `rgba(60,44,30,${R.range(0.05, 0.22)})`; A.fillRect(i * 32 + R() * 30, 0, 1, 256); } fill(A, '#1f1812', i * 32, 0, 1.6, 256); fill(H, gray(10), i * 32, 0, 2, 256); } },
    winSash() { bricks(); lintel(68, 44, 120, 22); lintel(66, 214, 124, 12); sash(82, 70, 92, 142); },
    winStucco() { painters.stucco(); lintel(64, 34, 128, 14, '#f4f1e8'); lintel(72, 216, 112, 10, '#f4f1e8'); sash(80, 56, 96, 158, '#f7f5ee'); },
    winStone() { painters.stone(); box(62, 40, 132, 190, '#d8cdb5', 190, 0.8, 0.4); sash(80, 58, 96, 160, '#3d3a35', 2); },
    shopA() { shopfront('#d8d8d8', '#b9b9b9', '#cfcfcf', true); }, shopB() { shopfront('#cfcfcf', '#9f9f9f', '#cfcfcf', false); },
    shopC() { shopfront('#dadada', '#c4c4c4', '#8a8a8a', true); },
    office() { painters.concrete(); box(0, 176, 256, 80, '#b1aea6', 185, 0.85, 1); interior(4, 34, 248, 142); for (let i = 0; i < 4; i++) { box(i * 64 - 3, 30, 6, 150, '#3b3e41', 120, 0.4); } box(0, 28, 256, 6, '#3b3e41', 120, 0.4); box(0, 174, 256, 5, '#c5c2ba', 215, 0.7, 1); for (let i = 0; i < 4; i++) if (R() < 0.7) { const h = R.range(20, 96); curtain(i * 64 + 3, 34, 58, h, '#c9c6ba'); } },
    curtain() { base('#5b6a74', 120, 0.12, 0.5); interior(0, 0, 256, 256); const g = A.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#3d5260'); g.addColorStop(1, '#22313b'); A.fillStyle = g; A.fillRect(0, 0, 256, 256); fill(M, mat(0.05, 0.6, 1)); for (const x of [0, 128]) box(x - 2, 0, 4, 256, '#8c959b', 170, 0.3); box(0, 0, 256, 4, '#8c959b', 170, 0.3); box(0, 200, 256, 56, '#2c3942', 60, 0.18, 0.6, 0); box(0, 198, 256, 3, '#8c959b', 170, 0.3); },
    flats() { painters.concrete(); box(20, 40, 216, 168, '#d7d4cc', 150, 0.8, 1); interior(30, 52, 122, 112); interior(164, 52, 62, 146); curtain(30, 52, 34, 112, '#c5b59a'); curtain(196, 52, 30, 146, '#8fa3a8'); box(88, 52, 4, 112, '#eee', 120, 0.5); box(152, 48, 12, 156, '#e6e6e2', 160, 0.6); box(30, 168, 122, 34, '#b8c2c4', 140, 0.7, 1); },
    balcony() { painters.concrete(); interior(28, 40, 200, 216); curtain(28, 40, 50, 216, '#bfae93'); curtain(190, 40, 38, 216, '#9a8f9f'); box(126, 40, 5, 216, '#ddd', 120, 0.5); box(22, 34, 212, 7, '#e8e6e0', 180, 0.6); },
    warehouse() { bricks('#ad9d90'); A.fillStyle = '#8f7c6c'; for (const [g, c] of [[A, '#a08672'], [H, gray(200)]]) { g.fillStyle = c; g.beginPath(); g.arc(128, 96, 72, Math.PI, 0); g.lineTo(200, 104); g.arc(128, 104, 60, 0, Math.PI, true); g.fill(); } A.save(); H.save(); M.save(); for (const g of all) { g.beginPath(); g.moveTo(70, 214); g.lineTo(70, 100); g.arc(128, 100, 58, Math.PI, 0); g.lineTo(186, 214); g.clip(); } interior(70, 40, 116, 176); for (let x = 70; x <= 186; x += 29) box(x - 1.5, 40, 3, 176, '#2d3330', 110, 0.5); for (let y = 70; y <= 214; y += 29) box(70, y - 1.5, 116, 3, '#2d3330', 110, 0.5); for (let i = 0; i < 5; i++) { fill(A, R.pick(['#6c7a78', '#0c1012', '#8c9a92']), 72 + R.int(0, 3) * 29, 72 + R.int(0, 4) * 29, 26, 26); } A.restore(); H.restore(); M.restore(); lintel(62, 214, 132, 12, '#b9ad9a'); },
    warehouseWall() { bricks('#ad9d90'); },
    shutter() { base('#8d9296', 128, 0.42, 1); for (let i = 0; i < 28; i++) { fill(A, `rgba(255,255,255,.13)`, 0, i * 9.14, 256, 3); fill(A, 'rgba(0,0,0,.3)', 0, i * 9.14 + 7, 256, 2); fill(H, gray(200), 0, i * 9.14, 256, 5); fill(H, gray(60), 0, i * 9.14 + 7, 256, 2); } for (const x of [0, 246]) box(x, 0, 10, 256, '#4b4f52', 230, 0.5, 0); fill(A, 'rgba(30,24,18,.25)', 0, 226, 256, 30); },
    door() { base('#cfcfcf', 150, 0.35, 1); box(0, 0, 256, 256, '#e9e5da', 200, 0.7, 0); box(48, 44, 160, 212, '#c9c9c9', 140, 0.3, 1); for (const [x, y, w, h] of [[66, 120, 54, 48], [136, 120, 54, 48], [66, 182, 54, 60], [136, 182, 54, 60]]) { box(x, y, w, h, '#b9b9b9', 110, 0.3, 1); box(x + 5, y + 5, w - 10, h - 10, '#cdcdcd', 160, 0.3, 1); } interior(66, 58, 54, 48); interior(136, 58, 54, 48); box(48, 8, 160, 28, '#e9e5da', 200, 0.6); interior(56, 12, 144, 20); box(194, 148, 6, 6, '#e0b85a', 230, 0.15); box(112, 172, 32, 6, '#e0b85a', 220, 0.15); },
    garage() { base('#c9c9c9', 140, 0.4, 1); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { box(c * 64 + 6, r * 64 + 6, 52, 52, '#bdbdbd', 100, 0.4, 1); box(c * 64 + 11, r * 64 + 11, 42, 42, '#d0d0d0', 160, 0.4, 1); } },
    indwin() { painters.corrugated(); box(0, 70, 256, 80, '#4a4f52', 90, 0.4); for (let i = 0; i < 6; i++) interior(i * 43 + 3, 75, 37, 70); },
    hedge() { base('#2f4522', 90, 0.95, 1); for (let i = 0; i < 2600; i++) { const v = R(), x = R() * 256, y = R() * 256; A.fillStyle = `rgb(${38 + v * 54 | 0},${62 + v * 70 | 0},${26 + v * 32 | 0})`; A.beginPath(); A.ellipse(x, y, 3.6, 2, R() * 3, 0, 7); A.fill(); H.fillStyle = gray(50 + v * 190); H.beginPath(); H.ellipse(x, y, 3.4, 2, R() * 3, 0, 7); H.fill(); } },
    bark() { base('#6d5f50', 90, 0.95, 1); for (let i = 0; i < 260; i++) { const x = R() * 256; for (const [g, c] of [[A, R.pick(['#473b30', '#87786a'])], [H, gray(R.range(30, 220))]]) { g.strokeStyle = c; g.globalAlpha = 0.6; g.lineWidth = R.range(1, 4); g.beginPath(); const y = R() * 256; g.moveTo(x, y); g.lineTo(x + R.range(-5, 5), y + R.range(20, 60)); g.stroke(); g.globalAlpha = 1; } } },
    container() { base('#c2c2c2', 128, 0.5, 1); for (let i = 0; i < 20; i++) { const x = i * 12.8; for (const [g, a, b] of [[A, '#d2d2d2', '#9a9a9a'], [H, gray(220), gray(40)]]) { const l = g.createLinearGradient(x, 0, x + 12.8, 0); l.addColorStop(0, b); l.addColorStop(0.35, a); l.addColorStop(0.65, a); l.addColorStop(1, b); g.fillStyle = l; g.fillRect(x, 0, 12.8, 256); } } for (const y of [0, 244]) box(0, y, 256, 12, '#a5a5a5', 235, 0.5, 1); for (let i = 0; i < 46; i++) { const x = R() * 256, y = R() < 0.5 ? 236 : 6; A.fillStyle = `rgba(96,52,26,${R.range(0.05, 0.28)})`; A.fillRect(x, y - (y > 100 ? R.range(0, 26) : 0), R.range(1, 7), R.range(8, 44)); } grain(0.12, 0); },
    rust() { base('#8a5a3a', 128, 0.88, 1); speckle(400, 2, 14, () => R.pick(['#5d3821', '#a8683c', '#74695f', '#3e2a1d']), [A, H], 0.3); },
    metal() { base('#b8bcc0', 128, 0.32, 1); grain(0.12, 0.04); grain(0.12, 0, 16); },
    dirt() { base('#6b5b47', 120, 0.96, 1); grain(0.4, 0.2); grain(0.2, 0.08, 6); grain(0.25, 0, 22); },
    hazard() { base('#d6a91a', 128, 0.5, 0.2); for (const g of [A]) { g.fillStyle = '#17181a'; for (let i = -4; i < 8; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64 + 32, 0); g.lineTo(i * 64 + 32 + 256, 256); g.lineTo(i * 64 + 256, 256); g.fill(); } } },
    deck() { painters.planks(); },
    clock() { base('#d9cfb8', 130, 0.7, 0.3); for (const [g, c] of [[A, '#22262a'], [H, gray(200)]]) { g.fillStyle = c; g.beginPath(); g.arc(128, 128, 116, 0, 7); g.fill(); } A.fillStyle = '#f7efd8'; A.beginPath(); A.arc(128, 128, 104, 0, 7); A.fill(); M.fillStyle = mat(0.4, 0, 1); M.beginPath(); M.arc(128, 128, 104, 0, 7); M.fill(); A.strokeStyle = '#1b1d20'; for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; A.lineWidth = i % 3 ? 5 : 9; A.beginPath(); A.moveTo(128 + Math.cos(a) * 82, 128 + Math.sin(a) * 82); A.lineTo(128 + Math.cos(a) * 98, 128 + Math.sin(a) * 98); A.stroke(); } A.lineWidth = 9; A.beginPath(); A.moveTo(128, 138); A.lineTo(100, 78); A.stroke(); A.lineWidth = 6; A.beginPath(); A.moveTo(122, 134); A.lineTo(196, 98); A.stroke(); },
    pubfront() { base('#d0d0d0', 150, 0.4, 0.9); box(0, 190, 256, 66, '#b4b4b4', 170, 0.4, 0.9); for (let i = 0; i < 3; i++) { box(i * 85 + 4, 20, 77, 166, '#c4c4c4', 180, 0.4, 0.9); interior(i * 85 + 12, 30, 61, 148); A.strokeStyle = '#c9a24c'; A.lineWidth = 1.6; for (let k = 1; k < 4; k++) { A.beginPath(); A.moveTo(i * 85 + 12 + k * 15, 30); A.lineTo(i * 85 + 12 + k * 15, 178); A.stroke(); } A.fillStyle = 'rgba(255,190,90,.28)'; A.fillRect(i * 85 + 12, 30, 61, 60); } },
  };
  for (let s = 0; s < 4; s++) painters['signs' + s] = () => {
    base('#222', 128, 0.45, 0);
    for (let r = 0; r < 8; r++) {
      const k = s * 8 + r, y = r * 32; box(0, y, 256, 32, SIGN_COL[k], 128, 0.4, 0, 0);
      A.strokeStyle = SIGN_INK[k]; A.globalAlpha = 0.5; A.lineWidth = 0.8; A.strokeRect(3, y + 3, 250, 26); A.globalAlpha = 1;
      text(A, SIGNS[k], 128, y + 17, 23, SIGN_INK[k], undefined, 900, 232); text(M, SIGNS[k], 128, y + 17, 23, mat(0.35, 0, 1), undefined, 900, 232); text(H, SIGNS[k], 128, y + 17, 23, gray(200), undefined, 900, 232);
    }
  };

  const NSTR = { asphalt: 0.8, street: 0.8, mainroad: 0.8, grass: 1.4, paving: 1.0, cobble: 1.8, brick: 1.1, winSash: 1.5, slate: 1.5, curtain: 0.5 };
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

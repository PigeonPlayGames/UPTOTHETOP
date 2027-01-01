// Every trade in town: what the shops are called, their colours and lettering, and the sheet all the signs are painted on.
import * as THREE from 'three';
const B = '"Big Shoulders Display"', A = '"Abril Fatface"', P = 'Pacifico', C = 'Cinzel', R = 'Righteous', W = '"Barlow Semi Condensed"';
// trade: [[name, board, lettering, font], ...]
export const TRADES = {
  cafe: [['Kettle & Co', '#22443a', '#f1e3bd', A], ['The Copper Urn', '#5a2f1c', '#f0c98a', C], ['Tide Table', '#2b5566', '#f4efe2', P], ['Crumb & Cup', '#d9c7a4', '#3b2417', A], ['Slow Mornings', '#7c8f6a', '#fbf6e6', P]],
  bakery: [['Gull Street Bakery', '#e9d9b6', '#5a2f12', A], ['Harrow Loaf', '#8a3b22', '#ffe9c4', C], ['Early Batch', '#20323a', '#f7d9a0', P], ['Proof', '#c9b392', '#2a1a10', R]],
  chippy: [['Tideway Fish Bar', '#123a52', '#ffffff', B], ['Brine & Batter', '#8c2f22', '#ffe9b0', B], ['The Golden Haddock', '#0f4a5c', '#ffcf5e', R], ['Salt & Scraps', '#d8d2c0', '#1c4a63', B]],
  news: [['Harrow News', '#c9b37e', '#241a10', B], ['Quick Stop', '#b3261e', '#ffffff', R], ['Late Stores', '#1f5a34', '#fff3c4', B], ['The Corner Ledger', '#26394d', '#f2f6f8', C], ['Eight Till Late', '#e2a21b', '#17191d', R]],
  grocer: [['Pip & Peel', '#3f6b34', '#fff3cf', P], ['Dunmore Grocers', '#1f3d2c', '#e9d08c', C], ['The Green Crate', '#cfd8b4', '#28401f', A]],
  chemist: [['Quay Pharmacy', '#1d6b52', '#ffffff', B], ['Ferris Chemist', '#e7eeea', '#1a6a4c', A], ['Wellhouse Pharmacy', '#1b4d7a', '#ffffff', R]],
  barber: [['Razor & Tide', '#17191d', '#e4e0d4', C], ['Blackwood Barbers', '#2a1a14', '#d9b06a', A], ['Short Back & Salt', '#7a1f1f', '#fff4e0', B], ['Mister Fen', '#23343c', '#e8c98c', P]],
  salon: [['Pearl Nails', '#d98a9c', '#3a1020', P], ['Halo Hair', '#efe6e2', '#7a3a5a', A], ['Studio Wren', '#4a3a55', '#f3e3ee', C]],
  laundry: [['Lantern Laundry', '#e8e2d2', '#1f3a4a', B], ['Spin Cycle', '#2a6f97', '#ffffff', R], ['Suds', '#f2b63c', '#1c3a4a', R]],
  pawn: [['Dockside Pawn', '#5a1f3a', '#ffd36b', B], ['Three Lanterns', '#1c1c22', '#e8c56a', C], ['Cash & Kind', '#7a1f1f', '#ffe27a', B]],
  records: [['Salt Records', '#1c1c22', '#ff7a3a', R], ['Flipside', '#d64a2f', '#fff1d8', R], ['Groove Harbour', '#33264d', '#ffd05a', B]],
  books: [['Foxed Pages', '#2f3d2c', '#efe0b8', A], ['Marginalia', '#4a1f28', '#f3ddb4', C], ['Shipping Forecast', '#26394d', '#f2f6f8', A]],
  clothes: [['Thread & Anchor', '#16202c', '#f0eadb', C], ['Harbour Street Outfitters', '#3a2e24', '#e8cf9c', A], ['Loom', '#d8cfc0', '#2b2623', A], ['Second Tide', '#2f7f86', '#ffffff', P]],
  shoes: [['Cobb & Welt', '#3b2418', '#efc98a', A], ['Sole Trader', '#20242a', '#ff9a4a', R]],
  hardware: [['Anchor Hardware', '#a34a17', '#ffffff', B], ['Nut & Bolt', '#2c4a34', '#ffd35a', B], ['Spindle & Sons', '#5c4326', '#fff0cf', C]],
  florist: [['Ottoline Flowers', '#2f5d4a', '#fff4e4', P], ['Petal & Stem', '#e7dfe6', '#4a2a52', A], ['Wildrose', '#a8506a', '#fff2f2', P]],
  butcher: [['Haslett Butchers', '#7a1414', '#ffffff', A], ['Prime Cut', '#f1ece2', '#8a1a1a', B], ['Molloy & Sons', '#20324f', '#f2efe6', C]],
  fish: [['Marsh & Daughter', '#174a66', '#ffffff', A], ['The Fresh Catch', '#dfe9ea', '#1a4f6b', B]],
  wine: [['The Cellar Door', '#3a1428', '#e8c98c', C], ['Cork & Barrel', '#4a2a1a', '#f3dfb4', A], ['Harbour Wines', '#1f2f26', '#e6cf95', B]],
  phones: [['Signal Repair', '#1c2b52', '#7fe0ff', R], ['Pocket & Wire', '#111318', '#6affb0', R]],
  agent: [['Fenwick Lettings', '#f0eee6', '#123a5a', B], ['Key & Quay', '#164a4a', '#ffffff', A]],
  hot: [['Hot Slice', '#c4281e', '#fff2c8', R], ['Saffron Gate', '#7a2a12', '#ffcf5e', P], ['The Noodle Boat', '#10191c', '#ff5a4a', R], ['Grill & Gable', '#e2a21b', '#3a1410', B]],
  gym: [['Starboard Gym', '#17191d', '#ff5a36', B], ['Iron Buoy', '#d6d2c6', '#17191d', B]],
  taxi: [['Night Owl Taxis', '#e2a21b', '#141414', B]],
  toys: [['Cog & Kite', '#2d6fa3', '#ffe06a', R], ['Pixel Pier', '#2a1746', '#5affd2', R]],
  bikes: [['Freewheel Cycles', '#1f5f5a', '#ffffff', R]],
  antiques: [['Attic & Eaves', '#3b3a2c', '#e8d29a', C], ['Oddments', '#5b2f3a', '#f2ddb8', A]],
  pub: [['The Keel', '#3a1414', '#e9c58d', C], ['The Lamplighter', '#14241c', '#e8c86a', A], ['The Idle Oar', '#1a2a44', '#f0dca4', C], ['The Blind Gull', '#2a2018', '#f1d9a0', A], ['The Ropewalk Arms', '#46240f', '#ffe0a0', C], ['The Old Signal', '#0f2a24', '#e6c25a', A]],
};
/** Boards with a job in the story, in the order the landmarks ask for them. */
const FIXED = [['Renner Motors', '#b3541e', '#fff', B], ['Tackle & Marine', '#1b4a4f', '#ffcf5e', B], ['Spray & Away', '#cf3f2e', '#fff', B], ['The Drowned Bell', '#0f2a24', '#e6c25a', C], ['Vane Maritime', '#0d1a2b', '#9fd0e6', C], ['Harrow Grand', '#f3ecdc', '#7a5a24', C], ['Pier Amusements', '#c22f3d', '#ffe27a', R], ['Harrow Infirmary', '#0f5fa8', '#fff', W], ['Harbour Police', '#12294d', '#fff', W], ['Harrow Fire Station', '#a3150f', '#fff', W], ['Gull Roost Flats', '#3d3a34', '#f0dfb8', A], ['Bonded Store 7', '#4a2a1a', '#e8d7b0', B],
  ['Harrow Sands', '#12363e', '#ffffff', W], ['Harrowmouth Central', '#12363e', '#ffffff', W], ['Saltmere', '#12363e', '#ffffff', W], ['Eastholm Airport', '#12363e', '#ffffff', W], ['Eastholm International', '#16222c', '#ffffff', B], ['Departures', '#e2a21b', '#17191d', W], ['Arrivals', '#17191d', '#ffd35a', W], ['Skylark Air', '#1f6d78', '#ffffff', R], ['Eastholm Flying Club', '#efe9d8', '#1b4a4f', A], ['Check-in', '#17191d', '#ffffff', W], ['Beacon Tunnel 1896', '#8f8a80', '#2b2a27', C], ['Danger: Trains', '#e2b21b', '#17191d', B], ['The Harrow Wheel', '#14333b', '#ffd98a', R], ['Tickets', '#c22f3d', '#fff3d6', R], ['Board here', '#1f6d78', '#fff3d6', R]];
export const BOARDS = [...FIXED.map((n) => ({ trade: null, n })), ...Object.entries(TRADES).flatMap(([trade, l]) => l.map((n) => ({ trade, n })))].map(({ trade, n }, i) => ({ i, trade, name: n[0], bg: n[1], ink: n[2], font: n[3] }));
const byName = new Map(BOARDS.map((b) => [b.name, b]));
export const board = (k) => (typeof k === 'number' ? BOARDS[k] : byName.get(k));
const COLS = 3, ROWS = Math.ceil(BOARDS.length / COLS), RW = 682, RH = 72;
export const SIGN_ASPECT = RW / RH;
/** Where a board is on the sheet: u0, v0, u1, v1. */
export const signUV = (i) => { const c = i % COLS, r = Math.floor(i / COLS), W2 = 2048, H2 = ROWS * RH; return [(c * RW + 2) / W2, 1 - (r * RH + RH - 2) / H2, (c * RW + RW - 2) / W2, 1 - (r * RH + 2) / H2]; };
export const hex = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
export function signSheet(low, aniso = 4) {
  const k = low ? 0.5 : 1, c = document.createElement('canvas'); c.width = 2048 * k; c.height = ROWS * RH * k; const g = c.getContext('2d'); g.scale(k, k); g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const b of BOARDS) {
    const x = (b.i % COLS) * RW, y = Math.floor(b.i / COLS) * RH, big = b.font === B, t = big || b.font === C ? b.name.toUpperCase() : b.name; g.save(); g.beginPath(); g.rect(x, y, RW, RH); g.clip(); g.fillStyle = b.bg; g.fillRect(x, y, RW, RH);
    for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(${i % 2 ? '0,0,0' : '255,255,255'},${0.012 + (i % 5) * 0.006})`; g.fillRect(x, y + ((i * 37) % RH), RW, 1.5); }
    let px = { [B]: 60, [A]: 50, [P]: 42, [C]: 44, [R]: 48, [W]: 50 }[b.font]; const set = () => { g.font = `${big ? 900 : b.font === C || b.font === W ? 700 : 400} ${px}px ${b.font}, Georgia, serif`; }; set(); if ('letterSpacing' in g) g.letterSpacing = b.font === C ? '3px' : big ? '2px' : '0px'; while (g.measureText(t).width > RW - 60 && px > 20) { px -= 1; set(); }
    const cy = y + RH / 2 + (b.font === P ? -2 : 3), w = g.measureText(t).width; g.fillStyle = 'rgba(0,0,0,.5)'; g.fillText(t, x + RW / 2 + 1.8, cy + 2.4); g.fillStyle = b.ink; g.fillText(t, x + RW / 2, cy); g.strokeStyle = b.ink; g.lineWidth = 2; g.globalAlpha = 0.75;
    if (w < RW - 170) for (const s of [-1, 1]) { const a = x + RW / 2 + s * (w / 2 + 22), e = x + RW / 2 + s * Math.min(RW / 2 - 14, w / 2 + 130); if (b.i % 3 === 0) { g.beginPath(); g.moveTo(a, y + RH / 2); g.lineTo(e, y + RH / 2); g.stroke(); } else if (b.i % 3 === 1) { g.beginPath(); g.arc(a + s * 4, y + RH / 2, 4, 0, 7); g.fill(); } } g.globalAlpha = 1; g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}

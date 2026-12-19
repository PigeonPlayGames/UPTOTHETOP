// world/navigation.js — road lanes and path-finding grid
// Code moved verbatim from the single-file EonCity.html (former section 03_actors)
import { pick } from '../core/utils.js';
import { LANE, N, ROAD, roadC } from './grid.js';

// ---------------------------------------------------------------- road graph helpers
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const nodeX = i => roadC(i);
function laneSeg(fi, fj, d) {
  const [dx, dz] = DIRS[d], ti = fi + dx, tj = fj + dz;
  const rx = -dz, rz = dx; // right of travel
  const ax = nodeX(fi) + dx * (ROAD / 2 + 0.5) + rx * LANE, az = nodeX(fj) + dz * (ROAD / 2 + 0.5) + rz * LANE;
  const bx = nodeX(ti) - dx * (ROAD / 2 + 0.5) + rx * LANE, bz = nodeX(tj) - dz * (ROAD / 2 + 0.5) + rz * LANE;
  return { fi, fj, ti, tj, d, dx, dz, ax, az, bx, bz, len: Math.hypot(bx - ax, bz - az) };
}
const validDir = (i, j, d) => { const ni = i + DIRS[d][0], nj = j + DIRS[d][1]; return ni >= 0 && nj >= 0 && ni <= N && nj <= N; };
function nextSeg(seg) {
  const opts = [];
  for (let d = 0; d < 4; d++) { if (d === (seg.d + 2) % 4) continue; if (validDir(seg.ti, seg.tj, d)) opts.push(d); }
  for (let k = 0; k < 2; k++) if (validDir(seg.ti, seg.tj, seg.d)) opts.push(seg.d); // prefer straight
  const d = opts.length ? pick(opts) : (seg.d + 2) % 4;
  return laneSeg(seg.ti, seg.tj, d);
}
// BFS distance field from a node over the 10x10 road grid
function bfsField(ti, tj) {
  const f = new Int16Array((N + 1) * (N + 1)).fill(999); const q = [[ti, tj]]; f[ti * (N + 1) + tj] = 0;
  while (q.length) { const [i, j] = q.shift(); const c = f[i * (N + 1) + j]; for (const [dx, dz] of DIRS) { const a = i + dx, b = j + dz; if (a < 0 || b < 0 || a > N || b > N) continue; const k = a * (N + 1) + b; if (f[k] > c + 1) { f[k] = c + 1; q.push([a, b]); } } }
  return f;
}

export { DIRS, bfsField, laneSeg, nextSeg, nodeX, validDir };

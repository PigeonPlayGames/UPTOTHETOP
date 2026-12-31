// Route finding over the road graph, used by the sat-nav, police and mission drivers.
import { edges, nodes, edgePoint } from './layout.js';
const RB = nodes.filter((n) => n.rb), samples = []; for (const e of edges) { const n = Math.max(12, Math.round(e.len / 11)); for (let k = 0; k <= n; k++) { const p = edgePoint(e, k / n, 0); samples.push([p[0], p[1], e, k / n]); } }
export function nearestRoad(x, z) { let b = null, bd = 1e9; for (const s of samples) { const d = (s[0] - x) ** 2 + (s[1] - z) ** 2; if (d < bd) { bd = d; b = s; } } return { x: b[0], z: b[1], e: b[2], t: b[3], d: Math.sqrt(bd) }; }
/** Polyline [x, z] from one place to another along the roads. */
export function route(x0, z0, x1, z1) {
  return bend(raw(x0, z0, x1, z1));
}
/** Send the line round roundabouts clockwise instead of over the island. */
function bend(p) { const out = []; for (let i = 0; i < p.length; i++) { const n = RB.find((r) => Math.hypot(r.x - p[i][0], r.z - p[i][1]) < 1); if (!n || !i || i === p.length - 1) { if (!n) out.push(p[i]); continue; } const ang = (q) => Math.atan2(q[1] - n.z, q[0] - n.x); const a0 = ang(p[i - 1]) + 0.3; let a1 = ang(p[i + 1]) - 0.3; while (a1 < a0 + 0.05) a1 += Math.PI * 2; if (a1 - a0 > Math.PI * 2) a1 -= Math.PI * 2; const m = Math.max(2, Math.ceil((a1 - a0) / 0.3)); for (let k = 0; k <= m; k++) { const a = a0 + ((a1 - a0) * k) / m; out.push([n.x + Math.cos(a) * 13.6, n.z + Math.sin(a) * 13.6]); } } return out; }
function raw(x0, z0, x1, z1) {
  const A = nearestRoad(x0, z0), B = nearestRoad(x1, z1), dist = new Float64Array(nodes.length).fill(1e9), prev = new Array(nodes.length).fill(null), open = new Set(), done = new Uint8Array(nodes.length);
  if (A.e === B.e) return [[A.x, A.z], ...seg(A.e, A.t, B.t), [x1, z1]];
  const near = (e) => e.len * (e.main ? 0.86 : 1); /* counted the same way as every other stretch, or it can look quicker to turn round */ for (const [n, t] of [[A.e.a, A.t], [A.e.b, 1 - A.t]]) { dist[n.id] = t * near(A.e); open.add(n); } const goal = new Map([[B.e.a.id, B.t * near(B.e)], [B.e.b.id, (1 - B.t) * near(B.e)]]); let end = null, ed = 1e9;
  while (open.size) { let c = null, cd = 1e9; for (const n of open) { const f = dist[n.id] + Math.hypot(n.x - x1, n.z - z1) * 0.9; if (f < cd) { cd = f; c = n; } } open.delete(c); if (done[c.id]) continue; done[c.id] = 1; if (dist[c.id] > ed) break; if (goal.has(c.id)) { const t = dist[c.id] + goal.get(c.id); if (t < ed) { ed = t; end = c; } } for (const o of c.out) { const nd = dist[c.id] + (o.e.len + 14) * (o.e.main ? 0.86 : 1); if (nd < dist[o.to.id]) { dist[o.to.id] = nd; prev[o.to.id] = { n: c, e: o.e, dir: o.dir }; open.add(o.to); } } }
  if (!end) return [[x0, z0], [x1, z1]]; const chain = []; let n = end; while (prev[n.id]) { chain.unshift(prev[n.id]); n = prev[n.id].n; } const out = [[A.x, A.z], ...seg(A.e, A.t, n === A.e.a ? 0 : 1)]; out.push([n.x, n.z]); for (const c of chain) { out.push(...seg(c.e, c.dir > 0 ? 0 : 1, c.dir > 0 ? 1 : 0)); const m = c.dir > 0 ? c.e.b : c.e.a; out.push([m.x, m.z]); } out.push(...seg(B.e, end === B.e.a ? 0 : 1, B.t), [B.x, B.z]); return out;
}
function seg(e, a, b) { const n = Math.max(1, Math.round((Math.abs(b - a) * e.len) / 11)), r = []; for (let k = 0; k <= n; k++) r.push(edgePoint(e, a + ((b - a) * k) / n, 0)); return r; }

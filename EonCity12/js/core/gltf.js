// core/gltf.js — loads a .glb once and shares it (the player avatar and the civilians use the same file), and
// keeps count of every file being loaded so the loading screen can wait for them (LOADS, loadProgress)
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const GLTF_CACHE = new Map();
const LOADS = new Map();   // url → { got, total (bytes, if known), done, failed }
function loadGLTF(url) {
  if (!GLTF_CACHE.has(url)) {
    const L = { got: 0, total: 0, done: false, failed: false }; LOADS.set(url, L);
    GLTF_CACHE.set(url, new Promise((resolve, reject) => {
      let loader; try { loader = new GLTFLoader(); } catch (e) { L.failed = L.done = true; reject(e); return; }
      loader.load(url, g => { L.done = true; g.scene.traverse(o => { if (o.isMesh) fixNormals(o.geometry); }); resolve(g); }, e => { L.got = e.loaded; if (e.total) L.total = e.total; }, err => { L.failed = L.done = true; reject(err); });
    }));
  }
  return GLTF_CACHE.get(url);
}
// A vertex normal of zero length (or NaN) in a model makes its lighting NaN; one such pixel becomes a black square
// once the bloom blurs it. Rebuild those normals from the triangles around them (SUV1.glb has four).
function fixNormals(G) {
  const N = G.attributes.normal, P = G.attributes.position; if (!N || !P) return 0;
  const n = N.count, bad = []; for (let i = 0; i < n; i++) { const l = Math.hypot(N.getX(i), N.getY(i), N.getZ(i)); if (!(l > 1e-6) || !Number.isFinite(l)) bad.push(i); }
  if (!bad.length) return 0;
  const want = new Set(bad), acc = new Float32Array(n * 3), idx = G.index ? G.index.array : null, tc = idx ? idx.length : n;
  const ax = [0, 0, 0], e1 = [0, 0, 0], e2 = [0, 0, 0];
  for (let t = 0; t + 2 < tc; t += 3) {
    const a = idx ? idx[t] : t, b = idx ? idx[t + 1] : t + 1, c = idx ? idx[t + 2] : t + 2;
    if (!want.has(a) && !want.has(b) && !want.has(c)) continue;
    for (let k = 0; k < 3; k++) { ax[k] = P.getComponent(a, k); e1[k] = P.getComponent(b, k) - ax[k]; e2[k] = P.getComponent(c, k) - ax[k]; }
    const fx = e1[1] * e2[2] - e1[2] * e2[1], fy = e1[2] * e2[0] - e1[0] * e2[2], fz = e1[0] * e2[1] - e1[1] * e2[0];
    for (const v of [a, b, c]) if (want.has(v)) { acc[v * 3] += fx; acc[v * 3 + 1] += fy; acc[v * 3 + 2] += fz; }
  }
  for (const v of bad) { let x = acc[v * 3], y = acc[v * 3 + 1], z = acc[v * 3 + 2], l = Math.hypot(x, y, z); if (!(l > 1e-12)) { x = 0; y = 1; z = 0; l = 1; } N.setXYZ(v, x / l, y / l, z / l); }
  N.needsUpdate = true; return bad.length;
}
// { done, of, frac (0–1, by bytes where the server says the size), failed }
function loadProgress() {
  let done = 0, failed = 0, got = 0, total = 0, unknown = 0;
  for (const L of LOADS.values()) { if (L.done) done++; if (L.failed) failed++; if (L.total) { got += L.done ? L.total : L.got; total += L.total; } else if (!L.done) unknown++; }
  const of = LOADS.size, byCount = of ? done / of : 1, byBytes = total ? got / total : byCount;
  return { done, of, failed, frac: unknown ? Math.min(byBytes, byCount + 0.5 / Math.max(1, of)) * 0.5 + byCount * 0.5 : byBytes * 0.7 + byCount * 0.3 };
}

export { LOADS, fixNormals, loadGLTF, loadProgress };

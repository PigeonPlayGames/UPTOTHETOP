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
      loader.load(url, g => { L.done = true; resolve(g); }, e => { L.got = e.loaded; if (e.total) L.total = e.total; }, err => { L.failed = L.done = true; reject(err); });
    }));
  }
  return GLTF_CACHE.get(url);
}
// { done, of, frac (0–1, by bytes where the server says the size), failed }
function loadProgress() {
  let done = 0, failed = 0, got = 0, total = 0, unknown = 0;
  for (const L of LOADS.values()) { if (L.done) done++; if (L.failed) failed++; if (L.total) { got += L.done ? L.total : L.got; total += L.total; } else if (!L.done) unknown++; }
  const of = LOADS.size, byCount = of ? done / of : 1, byBytes = total ? got / total : byCount;
  return { done, of, failed, frac: unknown ? Math.min(byBytes, byCount + 0.5 / Math.max(1, of)) * 0.5 + byCount * 0.5 : byBytes * 0.7 + byCount * 0.3 };
}

export { LOADS, loadGLTF, loadProgress };

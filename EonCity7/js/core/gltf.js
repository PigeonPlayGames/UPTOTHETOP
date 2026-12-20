// core/gltf.js — loads a .glb once and shares it (the player avatar and the civilians use the same file)
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const GLTF_CACHE = new Map();
function loadGLTF(url) {
  if (!GLTF_CACHE.has(url)) GLTF_CACHE.set(url, new Promise((resolve, reject) => {
    let loader; try { loader = new GLTFLoader(); } catch (e) { reject(e); return; }
    loader.load(url, resolve, undefined, reject);
  }));
  return GLTF_CACHE.get(url);
}

export { loadGLTF };

// core/renderer.js — WebGL renderer, quality settings, scene and camera
// Code moved verbatim from the single-file EonCity.html (former section 01_core)
import * as THREE from 'three';
import { hooks } from './hooks.js';
import { $, IS_TOUCH } from './utils.js';
import { settings } from './settings.js';

const HQ = () => settings.quality === 'high';
// ---------------------------------------------------------------- renderer
const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !IS_TOUCH, powerPreference: 'high-performance' });
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
function applyQuality() {
  if (typeof hooks.dynRes !== 'undefined') hooks.dynRes.pr = 0;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, HQ() ? 1.5 : 1));
  renderer.shadowMap.enabled = HQ();
  scene.traverse(o => { if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.needsUpdate = true); } });
}
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcfe6ff, 90, 420);
const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.3, 1600);
camera.position.set(0, 120, 200);
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
});

export { HQ, applyQuality, camera, canvas, renderer, scene };

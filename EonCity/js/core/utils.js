// core/utils.js — Three.js imports, maths helpers, seeded random numbers, DOM helper $
// Code moved verbatim from the single-file EonCity.html (former section 01_core)
import * as THREE from 'three';
// =====================================================================
//  EON CITY — an open-world crime sandbox for Eon Games
//  Single-file Three.js game. No external assets: all models, textures,
//  sound effects and radio music are generated in code.
// =====================================================================


// ---------------------------------------------------------------- utils
const V3 = THREE.Vector3;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));
const pick = a => a[Math.floor(Math.random() * a.length)];
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const srand = mulberry32(90210);
const sr = (a = 0, b = 1) => a + srand() * (b - a);
const spick = a => a[Math.floor(srand() * a.length)];
const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
const dist2 = (ax, az, bx, bz) => { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; };
const fmtMoney = n => '$' + Math.floor(n).toLocaleString('en-US');
const $ = id => document.getElementById(id);
const IS_TOUCH = (window.matchMedia && matchMedia('(pointer:coarse)').matches) || ('ontouchstart' in window && navigator.maxTouchPoints > 0);

export { $, IS_TOUCH, V3, angDiff, clamp, dist2, fmtMoney, lerp, mulberry32, pick, rand, randi, smooth, spick, sr, srand };

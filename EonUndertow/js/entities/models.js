// Loads the vehicle and character models and hands out ready-to-use meshes.
import * as THREE from 'three';
import { GLTFLoader } from '../../lib/GLTFLoader.js';
import { carMaterial, carGlassMaterial } from '../render/materials.js';

export const vehicles = {}; export const wheels = []; export const people = {};
const rename = (g) => { for (const [a, b] of [['_surf', 'aSurf'], ['color', 'aCol'], ['_part', 'aPart']]) if (g.attributes[a]) { g.setAttribute(b, g.attributes[a]); g.deleteAttribute(a); } return g; };
/** Vehicle names shown to the player. */
export const VEHICLE_NAMES = { wren: 'Wren', marlow: 'Marlow', taxi: 'Marlow Cab', police: 'Harbour Police', vesper: 'Vesper GT', stiletto: 'Razorbill', moorland: 'Moorland', haulier: 'Haulier', tor: 'Tor', drayman: 'Drayman', bus: 'Route 9' };
export const PAINTS = [0xb8bcc0, 0x17191c, 0xe9e8e2, 0x7d1a1d, 0x1c3a63, 0x4b5157, 0x23433a, 0x8a8172, 0x5b7f96, 0xa65a1e, 0x34495e, 0x6b1f3a];
export async function loadModels(base = 'assets/models/') {
  const loader = new GLTFLoader(), load = (f) => new Promise((ok, no) => loader.load(base + f, ok, undefined, no));
  const v = await load('vehicles.glb');
  v.scene.traverse((o) => { if (!o.isMesh) return; const [n, part] = o.name.split('_'); rename(o.geometry); if (n.startsWith('wheel')) { wheels[+n.slice(5)] = o.geometry; return; } vehicles[n] ??= { id: n }; vehicles[n][part] = o.geometry; if (part === 'body') vehicles[n].spec = o.userData; });
  const p = await load('people.glb').catch(() => null);
  if (p) { p.scene.traverse((o) => { if (o.isSkinnedMesh) people[o.name] = { geometry: rename(o.geometry), skeleton: o.skeleton }; }); people.root = p.scene; }
}
/** Build the visible part of a vehicle: body, glass and four wheels. */
export function makeVehicleMesh(id, paint) {
  const d = vehicles[id], s = d.spec, g = new THREE.Group(), mat = carMaterial(paint), body = new THREE.Mesh(d.body, mat), glass = new THREE.Mesh(d.glass, carGlassMaterial()); body.castShadow = body.receiveShadow = true; glass.renderOrder = 8; g.add(body, glass);
  const ws = []; for (const [x, z] of [[1, s.zf], [-1, s.zf], [1, s.zr], [-1, s.zr]]) { const h = new THREE.Group(), w = new THREE.Mesh(wheels[s.rim], mat); w.scale.set(s.wheelW * x, s.wheelR, s.wheelR * x); w.castShadow = true; h.position.set(x * (s.track - 0.02), s.wheelR, z); h.add(w); g.add(h); ws.push({ hub: h, spin: w }); }
  return { group: g, body, glass, wheels: ws, mat, u: mat.userData.u, spec: s };
}

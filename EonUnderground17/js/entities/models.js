// Loads the vehicle models and hands out ready-to-use meshes. People are in people.js.
import * as THREE from 'three';
import { GLTFLoader } from '../../lib/GLTFLoader.js';
import { carMaterial, carGlassMaterial } from '../render/materials.js';
import { readyCar } from './damage.js';
import { carArt, plates, signs, artQuality } from './carart.js';
export { artQuality };

export const vehicles = {}; export const wheels = [];
const rename = (g) => { for (const [a, b] of [['_surf', 'aSurf'], ['color', 'aCol'], ['uv', 'aUv']]) if (g.attributes[a]) { g.setAttribute(b, g.attributes[a]); g.deleteAttribute(a); } const q = g.attributes.position, p = new Float32Array(q.count * 3); for (let i = 0; i < q.count; i++) { p[i * 3] = q.getX(i) / 5000; p[i * 3 + 1] = q.getY(i) / 5000; p[i * 3 + 2] = q.getZ(i) / 5000; } g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.boundingBox = g.boundingSphere = null; g.computeBoundingSphere(); g.computeBoundingBox(); return g; };
/** Vehicle names shown to the player. */
export const VEHICLE_NAMES = { wren: 'Wren', marlow: 'Marlow', taxi: 'Marlow Cab', police: 'Harbour Police', vesper: 'Vesper GT', stiletto: 'Razorbill', moorland: 'Moorland', haulier: 'Haulier', tor: 'Tor', drayman: 'Drayman', bus: 'Route 9', ambulance: 'Ambulance', engine: 'Fire engine', skua: 'Skua', gannet: 'Gannet', petrel: 'Petrel' };
export const PAINTS = [0xb8bcc0, 0x17191c, 0xe9e8e2, 0x7d1a1d, 0x1c3a63, 0x4b5157, 0x23433a, 0x8a8172, 0x5b7f96, 0xa65a1e, 0x34495e, 0x6b1f3a];
export async function loadModels(base = 'assets/models/') {
  const loader = new GLTFLoader(), load = (f) => new Promise((ok, no) => loader.load(base + f + (globalThis.EON_BUILD || ''), ok, undefined, no));
  const fonts = Promise.all(['700 50px "Barlow Semi Condensed"', '900 100px "Big Shoulders Display"'].map((f) => document.fonts.load(f, 'AZ9'))).catch(() => {}), v = await load('vehicles.glb'); await fonts;
  v.scene.traverse((o) => { if (!o.isMesh) return; const [n, part] = o.name.split('_'); rename(o.geometry); if (n.startsWith('wheel')) { (wheels[+n.slice(5)] ??= {})[part] = o.geometry; return; } vehicles[n] ??= { id: n }; vehicles[n][part] = o.geometry; if (part === 'body') vehicles[n].spec = o.userData; }); for (const k in vehicles) { const s = vehicles[k].spec; if (vehicles[k].body) readyCar(vehicles[k].body); if (s.bike) Object.assign(s.ride, { y: s.seat[1] - 0.52, z: s.seat[2] }); }
}
/** Machines whose shape does not come out of the model file, by name: a function that makes one. */
export const SPECIAL = {};
/** Build the visible part of a vehicle: body, glass and wheels. `cab` holds everything that rocks on the springs. */
export function makeVehicleMesh(id, paint) {
  if (SPECIAL[id]) return SPECIAL[id](paint); if (vehicles[id].spec.bike) return makeBikeMesh(id, paint); const d = vehicles[id], s = d.spec, art = carArt(d.art || id, s), g = new THREE.Group(), cab = new THREE.Group(), mat = carMaterial(paint, art, s, plates(), signs()), body = new THREE.Mesh(d.body, mat), glass = new THREE.Mesh(d.glass, carGlassMaterial(id, art)); body.castShadow = body.receiveShadow = true; glass.renderOrder = 8; cab.add(body, glass); g.add(cab);
  const W = wheels[s.rim] || wheels[0], ws = []; for (const [x, z] of [[1, s.zf], [-1, s.zf], [1, s.zr], [-1, s.zr]]) { const h = new THREE.Group(), w = new THREE.Mesh(W.body, mat); w.scale.set(s.wheelW * x, s.wheelR, s.wheelR * x); w.castShadow = true; h.position.set(x * (s.track - 0.02), s.wheelR, z); h.add(w); g.add(h); ws.push({ hub: h, spin: w }); }
  // doors that were modelled as pieces of their own, each on its hinge
  const fold = {}; for (const [k, [hx, hz]] of Object.entries(s.hinges || {})) { const p = new THREE.Group(), q = new THREE.Mesh(d[k], mat); p.position.set(hx, 0, hz); q.position.set(-hx, 0, -hz); q.castShadow = true; p.add(q); cab.add(p); fold[k] = p; }
  return { group: g, cab, body, glass, wheels: ws, mat, u: mat.userData.u, spec: s, rims: W, geo: d, art, fold };
}
/** Motorbike: the forks, bars and front wheel turn together about the steering head. */
function makeBikeMesh(id, paint) {
  const d = vehicles[id], s = d.spec, g = new THREE.Group(), cab = new THREE.Group(), mat = carMaterial(paint, null, s, plates(), signs()), body = new THREE.Mesh(d.body, mat), fork = new THREE.Mesh(d.fork, mat), glass = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3)), mat); body.castShadow = body.receiveShadow = fork.castShadow = true; glass.visible = false; const stand = new THREE.Mesh(d.stand, mat); cab.add(body, stand); g.add(cab);
  const [hy, hz, rake] = s.head, S = new THREE.Group(), turn = new THREE.Group(), back = new THREE.Group(), V = new THREE.Group(), W = wheels[s.rim]; S.position.set(0, hy, hz); S.rotation.x = -rake; back.rotation.x = rake; V.position.set(0, -hy, -hz); S.add(turn); turn.add(back); back.add(V); V.add(fork); cab.add(S);
  const ws = [[V, s.zf], [g, s.zr]].map(([p, z]) => { const h = new THREE.Group(), w = new THREE.Mesh(W.body, mat); w.scale.set(s.wheelW, s.wheelR, s.wheelR); w.castShadow = true; h.position.set(0, s.wheelR, z); h.add(w); p.add(h); return { hub: h, spin: w }; });
  return { group: g, cab, body, glass, fork, stand, turn, wheels: ws, mat, u: mat.userData.u, spec: s, rims: W, geo: d };
}

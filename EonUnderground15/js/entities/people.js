// Loads the cast: bodies with three detail levels, faces, and the shared wardrobe textures.
// Clothes are stored in grey, so any garment can be any colour (see the looks in person.js).
import * as THREE from 'three';
import { MeshoptDecoder } from '../../lib/meshopt_decoder.js';

export const people = {};                       // name -> { lods: [near, mid, far], joints, head }
export const wardrobe = { det: null, skin: null, face: null };
export const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'jaw', 'lids', 'eyeL', 'eyeR', ...['L', 'R'].flatMap((s) => ['clav', 'arm', 'fore', 'twist', 'hand', 'thumb', 'fing', 'tips', 'thigh', 'shin', 'foot', 'toe'].map((b) => b + s))];
export const PARENT = { spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', jaw: 'head', lids: 'head', eyeL: 'head', eyeR: 'head' };
for (const s of ['L', 'R']) Object.assign(PARENT, { ['clav' + s]: 'chest', ['arm' + s]: 'clav' + s, ['fore' + s]: 'arm' + s, ['twist' + s]: 'fore' + s, ['hand' + s]: 'twist' + s, ['thumb' + s]: 'hand' + s, ['fing' + s]: 'hand' + s, ['tips' + s]: 'fing' + s, ['thigh' + s]: 'hips', ['shin' + s]: 'thigh' + s, ['foot' + s]: 'shin' + s, ['toe' + s]: 'foot' + s });

const bitmap = async (bytes) => createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
function reader(size) { const c = document.createElement('canvas'); c.width = size; c.height = size; const g = c.getContext('2d', { willReadFrequently: true }); return (img, sx, sy, sw, sh) => { g.drawImage(img, sx, sy, sw, sh, 0, 0, size, size); return g.getImageData(0, 0, size, size).data; }; }
function arrayTexture(data, size, n, aniso) { const t = new THREE.DataArrayTexture(data, size, size, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t; }

/** Reads a response while reporting how much has arrived. */
async function download(res, progress) { const total = +res.headers.get('content-length') || 0; if (!progress || !total || !res.body) return res.arrayBuffer(); const r = res.body.getReader(), out = new Uint8Array(total); let n = 0; for (;;) { const { done, value } = await r.read(); if (done) break; if (n + value.length > total) { const rest = [out.slice(0, n), value]; for (;;) { const q = await r.read(); if (q.done) break; rest.push(q.value); } return new Blob(rest).arrayBuffer(); } out.set(value, n); n += value.length; progress(n / total); } return n === total ? out.buffer : out.buffer.slice(0, n); }

export async function loadPeople(url, { size = 512, headScale = 1, aniso = 4, progress = null } = {}) {
  await MeshoptDecoder.ready; const res = await fetch(url); if (!res.ok) throw new Error(`Could not load ${url} (${res.status})`);
  const buf = await download(res, progress), dv = new DataView(buf), hl = dv.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl))), base = 8 + hl, bytes = ([o, l]) => new Uint8Array(buf, base + o, l);
  // face movements: how far each point of a face travels for each shape, shared by the whole cast
  { const F = head.face, ns = F.shapes.length, w = 1024, h = Math.ceil((F.n * ns * 2) / w), px = new Uint8Array(w * h * 4).fill(128); F.cols.forEach((b, s) => { const a = new Uint8Array(F.n * 8); MeshoptDecoder.decodeVertexBuffer(a, F.n, 8, bytes(b)); const q = new Int8Array(a.buffer); for (let i = 0; i < F.n; i++) for (let k = 0; k < 8; k++) px[((i * ns + s) * 2) * 4 + k] = q[i * 8 + k] + 128; }); const t = new THREE.DataTexture(px, w, h); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; wardrobe.face = t; wardrobe.faceScale = F.scale; }
  // geometry
  for (const [name, P] of Object.entries(head.people)) {
    const n = P.n, vb = (b, st) => { const out = new Uint8Array(n * st); MeshoptDecoder.decodeVertexBuffer(out, n, st, bytes(b)); return out; };
    const p16 = new Uint16Array(vb(P.pos, 8).buffer), pos = new Float32Array(n * 3), info = new Uint8Array(n * 4), nq = new Int8Array(vb(P.nrm, 4).buffer), nrm = new Int8Array(n * 4), uv = new Uint16Array(vb(P.uv, 4).buffer);
    for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { pos[i * 3 + k] = (p16[i * 4 + k] / 65535) * P.ext + P.lo[k]; nrm[i * 4 + k] = nq[i * 4 + k]; } const w = p16[i * 4 + 3]; info[i * 4] = (w >> 4) & 15; info[i * 4 + 1] = nq[i * 4 + 3]; info[i * 4 + 2] = w >> 8; info[i * 4 + 3] = w & 15; }
    const at = { position: new THREE.BufferAttribute(pos, 3), normal: new THREE.BufferAttribute(nrm, 4, true), uv: new THREE.BufferAttribute(uv, 2, true), aInfo: new THREE.BufferAttribute(info, 4), skinIndex: new THREE.BufferAttribute(vb(P.bi, 4), 4), skinWeight: new THREE.BufferAttribute(vb(P.bw, 4), 4, true), aFace: new THREE.BufferAttribute(new Uint16Array(vb(P.fx, 4).buffer), 2), aFist: new THREE.BufferAttribute(new Int16Array(vb(P.fq, 8).buffer), 4, true), aFistN: new THREE.BufferAttribute(vb(P.fm, 4).length ? new Int8Array(vb(P.fm, 4).buffer) : null, 4, true) };
    const lods = P.lods.map((l) => { const g = new THREE.BufferGeometry(), ix = new Uint8Array(l.n * 4); MeshoptDecoder.decodeIndexBuffer(ix, l.n, 4, bytes(l.b)); const u = new Uint32Array(ix.buffer); g.setIndex(new THREE.BufferAttribute(n < 65536 ? new Uint16Array(u) : u, 1)); for (const k in at) g.setAttribute(k, at[k]); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.4); return g; });
    const J = {}; for (const k in P.J) J[k] = new THREE.Vector3(...P.J[k]); people[name] = { name, lods, J, arms: elbowRoom(J, pos, at.skinIndex.array, at.skinWeight.array), tone: P.tone, inv: BONES.map((b) => new THREE.Matrix4().makeTranslation(-J[b].x, -J[b].y, -J[b].z)), headBytes: P.head };
  }
  // wardrobe: grey strips (light | normal x | normal y | mask) packed into one array texture
  const rd = reader(size), S2 = size * size, det = new Uint8Array(S2 * 4 * head.det.length), skin = new Uint8Array(S2 * 4 * head.skin.length);
  const names = [...head.det.map((n, i) => [n, i, det]), ...head.skin.map((n, i) => [n, i, skin])], imgs = await Promise.all(names.map(([n]) => bitmap(bytes(head.tex[n]))));
  names.forEach(([, i, out], k) => { const im = imgs[k], o = S2 * 4 * i; if (out === skin) out.set(rd(im, 0, 0, im.width, im.height), o); else { const w = im.height; for (let c = 0; c < 4; c++) { const d = rd(im, w * c, 0, w, w); for (let p = 0; p < S2; p++) out[o + p * 4 + c] = d[p * 4]; } } im.close(); });
  wardrobe.det = arrayTexture(det, size, head.det.length, aniso); wardrobe.skin = arrayTexture(skin, size, head.skin.length, aniso); wardrobe.skinNames = head.skin;
  // faces: one picture each, sent to the graphics card the first time that person appears
  await Promise.all(Object.values(people).map(async (p) => { let im = await bitmap(bytes(p.headBytes)); if (headScale < 1) { const s = Math.max(256, im.width * headScale), r = await createImageBitmap(im, { resizeWidth: s, resizeHeight: s, resizeQuality: 'high' }); im.close(); im = r; } const t = new THREE.Texture(im); t.flipY = false; t.wrapS = THREE.RepeatWrapping; t.anisotropy = aniso; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; p.head = t; delete p.headBytes; }));
  return people;
}

/** How far out the upper arms must hang to clear the ribs and the clothes on them: a T-shirt needs little, a jacket more. */
function elbowRoom(J, pos, si, sw) {
  const arm = J.armL.distanceTo(J.foreL), dir = J.foreL.clone().sub(J.armL).normalize(), ARMB = BONES.indexOf('armL'), trunk = new Set(['hips', 'spine', 'chest'].map((b) => BONES.indexOf(b))), top = J.armL.y - arm * 0.6, low = J.armL.y - arm * 1.25, half = [], sleeve = [], v = new THREE.Vector3();
  for (let i = 0; i < pos.length / 3; i++) { let k = 0; for (let j = 1; j < 4; j++) if (sw[i * 4 + j] > sw[i * 4 + k]) k = j; const b = si[i * 4 + k]; v.fromArray(pos, i * 3); if (trunk.has(b)) { if (v.y < top && v.y > low) half.push(Math.abs(v.x)); } else if (b === ARMB) { v.sub(J.armL); const t = v.dot(dir); if (t > arm * 0.45) sleeve.push(v.addScaledVector(dir, -t).length()); } }
  const p = (a, q) => a.sort((x, y) => x - y)[Math.floor(a.length * q)] || 0; return Math.min(0.3, Math.max(0.13, Math.asin(Math.min(0.4, Math.max(0, (p(half, 0.96) + p(sleeve, 0.6) * 0.92 - J.armL.x) / arm)))));
}

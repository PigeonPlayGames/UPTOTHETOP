// entities/dogs.js — dogs for dog walkers: low-poly breeds, trot / sniff / sit animation, leash, barks
import * as THREE from 'three';
import { clamp, lerp, pick, rand } from '../core/utils.js';
import { scene } from '../core/renderer.js';
import { AC, sfxBus, noiseBuf } from '../audio/audio-core.js';

// breed: body length/radius, leg length, head size, ear type, tail, coat colours [main, second, nose]
const BREEDS = {
  lab: { len: 0.62, r: 0.16, leg: 0.34, head: 0.12, ears: 'flop', tail: 'straight', coats: [[0xd8b070, 0xc89a58], [0x1c1a18, 0x2a2622], [0x5a3a22, 0x4a2e1a]] },
  shepherd: { len: 0.7, r: 0.17, leg: 0.4, head: 0.13, ears: 'point', tail: 'bushy', coats: [[0xb07a3a, 0x1a1410], [0x8a6a4a, 0x1a1410]], saddle: true },
  terrier: { len: 0.4, r: 0.11, leg: 0.2, head: 0.1, ears: 'point', tail: 'up', coats: [[0xe8e0d0, 0xc8b8a0], [0x9a9a9a, 0x6a6a6a], [0xc8a070, 0x8a6a4a]] },
  dachshund: { len: 0.6, r: 0.1, leg: 0.12, head: 0.1, ears: 'flop', tail: 'straight', coats: [[0x7a3a1a, 0x5a2a12], [0x1a1410, 0xa86a3a]] },
};
const dogMats = new Map();
const dogMat = c => { if (!dogMats.has(c)) dogMats.set(c, new THREE.MeshStandardMaterial({ color: c, roughness: 0.92 })); return dogMats.get(c); };
const leashMat = new THREE.LineBasicMaterial({ color: 0x1a1a1a });

function makeDog(kind) {
  kind = kind || pick(Object.keys(BREEDS));
  const B = BREEDS[kind], [c1, c2] = pick(B.coats), nose = dogMat(0x0e0e0e), m1 = dogMat(c1), m2 = dogMat(c2);
  const g = new THREE.Group(), sc = rand(0.92, 1.08);
  const add = (parent, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  const H = B.leg + B.r;   // back height
  const body = new THREE.Group(); body.position.y = H; g.add(body);
  add(body, new THREE.CapsuleGeometry(B.r, B.len - B.r * 2, 4, 10).rotateX(Math.PI / 2), m1);
  if (B.saddle) { const s = add(body, new THREE.CapsuleGeometry(B.r * 1.04, B.len * 0.45, 4, 10).rotateX(Math.PI / 2), m2, 0, B.r * 0.12, -B.len * 0.05); s.scale.set(1.02, 0.85, 1); }
  else add(body, new THREE.SphereGeometry(B.r * 0.9, 10, 6), m2, 0, -B.r * 0.25, B.len * 0.25).scale.set(1, 0.8, 1.1);   // lighter chest
  // head
  const head = new THREE.Group(); head.position.set(0, B.r * 0.9, B.len / 2 + B.head * 0.3); body.add(head);
  add(head, new THREE.SphereGeometry(B.head, 12, 8), m1, 0, B.head * 0.5, B.head * 0.2);
  add(head, new THREE.BoxGeometry(B.head * 0.9, B.head * 0.75, B.head * 1.3), B.saddle ? m1 : m2, 0, B.head * 0.25, B.head * 1.05);
  add(head, new THREE.SphereGeometry(B.head * 0.22, 8, 6), nose, 0, B.head * 0.45, B.head * 1.72);
  for (const s of [-1, 1]) {
    add(head, new THREE.SphereGeometry(B.head * 0.1, 6, 4), nose, s * B.head * 0.42, B.head * 0.72, B.head * 0.92);
    const ear = B.ears === 'point' ? add(head, new THREE.ConeGeometry(B.head * 0.32, B.head * 0.8, 4), B.saddle ? m2 : m1, s * B.head * 0.5, B.head * 1.25, B.head * 0.05)
      : add(head, new THREE.BoxGeometry(B.head * 0.22, B.head * 0.85, B.head * 0.55), m2, s * B.head * 0.92, B.head * 0.3, B.head * 0.1);
    ear.rotation.z = s * (B.ears === 'point' ? -0.25 : 0.25);
  }
  const collar = add(head, new THREE.TorusGeometry(B.head * 0.85, B.head * 0.12, 5, 14), dogMat(pick([0xd94040, 0x2a5ea8, 0x2c8a4b, 0x1a1a1a, 0xe6c229])), 0, -B.head * 0.15, -B.head * 0.5);
  collar.rotation.x = Math.PI / 2;
  // legs: a pivot at the shoulder / hip, the paw at the bottom
  const legs = [];
  for (const [x, z] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const pv = new THREE.Group(); pv.position.set(x * B.r * 0.55, -B.r * 0.4, z * (B.len / 2 - B.r * 0.7)); body.add(pv);
    add(pv, new THREE.CylinderGeometry(B.r * 0.28, B.r * 0.22, B.leg + B.r * 0.4, 6).translate(0, -(B.leg + B.r * 0.4) / 2, 0), m1);
    add(pv, new THREE.SphereGeometry(B.r * 0.3, 6, 4), z > 0 || !B.saddle ? m2 : m1, 0, -(B.leg + B.r * 0.4), B.r * 0.12).scale.set(1, 0.6, 1.3);
    legs.push(pv);
  }
  // tail
  const tail = new THREE.Group(); tail.position.set(0, B.r * 0.5, -B.len / 2 + B.r * 0.3); body.add(tail);
  const tl = B.tail === 'bushy' ? 0.36 : B.tail === 'up' ? 0.16 : 0.28;
  add(tail, new THREE.CylinderGeometry(B.r * (B.tail === 'bushy' ? 0.3 : 0.12), B.r * 0.08, tl, 6).translate(0, tl / 2, 0), B.tail === 'bushy' ? m2 : m1);
  tail.rotation.x = B.tail === 'up' ? -0.3 : -0.9;
  g.scale.setScalar(sc); scene.add(g);
  const leashGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(8 * 3), 3));
  const leash = new THREE.Line(leashGeo, leashMat); leash.frustumCulled = false; scene.add(leash);
  return { kind, B, g, body, head, legs, tail, collar, leash, sc, H, phase: rand(0, 6), wag: rand(0, 6), pos: g.position, heading: 0, speed: 0, mode: 'walk', modeT: 0, barkT: rand(4, 10) };
}
// pose the dog: mode walk | sniff | sit | stand
function animateDog(d, dt) {
  const B = d.B, sp = d.speed, run = clamp((sp - 2.2) / 2.5, 0, 1);
  d.phase += dt * (3 + sp * 4.2 / Math.max(0.6, B.leg * 3)); d.wag += dt * (d.mode === 'sit' ? 6 : 11 + run * 4);
  const amp = clamp(sp / 1.6, 0, 1) * (0.55 + run * 0.35), ph = d.phase;
  // trot: diagonal pairs move together (gallop-ish when running)
  const off = [0, Math.PI, Math.PI, 0].map((o, i) => o + (run > 0.5 && i >= 2 ? 0.8 : 0));
  d.legs.forEach((l, i) => { l.rotation.x = Math.sin(ph + off[i]) * amp; l.rotation.z = 0; });
  d.body.position.y = d.H + Math.abs(Math.sin(ph)) * 0.025 * amp; d.body.rotation.x = 0; d.body.rotation.z = Math.sin(ph) * 0.03 * amp;
  d.head.rotation.set(-Math.sin(ph * 2) * 0.04 * amp, Math.sin(d.wag * 0.13) * 0.25 * (sp < 0.2 ? 1 : 0.2), 0);
  d.tail.rotation.y = Math.sin(d.wag) * (d.mode === 'sit' ? 0.3 : 0.55);
  if (d.mode === 'sniff') { d.head.rotation.x = 0.75 + Math.sin(d.wag * 1.7) * 0.06; d.body.rotation.x = 0.12; d.head.rotation.y = Math.sin(d.wag * 0.4) * 0.4; }
  if (d.mode === 'sit') {
    d.body.rotation.x = -0.45; d.body.position.y = d.H * 0.72;
    d.legs[2].rotation.x = -1.2; d.legs[3].rotation.x = -1.2; d.legs[0].rotation.x = 0.45; d.legs[1].rotation.x = 0.45;
    d.head.rotation.x = -0.35 + d.head.rotation.x;
  }
  d.g.rotation.y = d.heading;
}
const _lh = new THREE.Vector3(), _lc = new THREE.Vector3();
function updateLeash(d, hand) {
  d.collar.getWorldPosition(_lc);
  const a = d.leash.geometry.attributes.position, L = hand.distanceTo(_lc), slack = clamp(1.9 - L, 0, 1.4) * 0.35;
  for (let k = 0; k < 8; k++) { const t = k / 7; _lh.lerpVectors(hand, _lc, t); _lh.y -= Math.sin(Math.PI * t) * slack; a.setXYZ(k, _lh.x, _lh.y, _lh.z); }
  a.needsUpdate = true;
}
function disposeDog(d) { scene.remove(d.g); scene.remove(d.leash); d.leash.geometry.dispose(); }
function dogBark(d, dist) {
  if (!AC || dist > 45) return;
  const v = 0.22 * clamp(1 - dist / 45, 0, 1), t0 = AC.currentTime, f = d.B.leg < 0.25 ? 1.6 : d.B.len > 0.65 ? 0.8 : 1.1;
  for (let k = 0; k < (Math.random() < 0.5 ? 1 : 2); k++) {
    const t = t0 + k * 0.22;
    const o = AC.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(420 * f, t); o.frequency.exponentialRampToValueAtTime(240 * f, t + 0.12);
    const bp = AC.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900 * f; bp.Q.value = 1.4;
    const n = AC.createBufferSource(); n.buffer = noiseBuf; const nf = AC.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 1400 * f; nf.Q.value = 0.9;
    const g = AC.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(bp); bp.connect(g); n.connect(nf); nf.connect(g); g.connect(sfxBus);
    o.start(t); o.stop(t + 0.18); n.start(t, Math.random()); n.stop(t + 0.18);
  }
}

export { BREEDS, animateDog, disposeDog, dogBark, makeDog, updateLeash };

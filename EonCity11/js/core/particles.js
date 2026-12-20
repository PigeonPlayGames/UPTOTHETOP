// core/particles.js — particle systems, hit effects, tracers, mission markers
// Code moved verbatim from the single-file EonCity.html (former section 03_actors)
import * as THREE from 'three';
import { lerp, rand } from './utils.js';
import { camera, scene } from './renderer.js';
import { canvasTex, softTex } from '../world/textures.js';
// =====================================================================
//  ACTORS — particles, markers, people, vehicles
// =====================================================================

// ---------------------------------------------------------------- particles
class ParticleSys {
  constructor(max, blending) {
    this.max = max; this.list = [];
    const mat = new THREE.MeshBasicMaterial({ map: softTex, transparent: true, depthWrite: false, blending, fog: true });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, new THREE.Color()); this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.renderOrder = 5;
    scene.add(this.mesh);
  }
  emit(x, y, z, o) {
    if (this.list.length >= this.max) this.list.shift();
    this.list.push({ x, y, z, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0, life: o.life || 1, max: o.life || 1, s0: o.size || 1, s1: o.end !== undefined ? o.end : (o.size || 1), g: o.grav || 0, drag: o.drag || 0, c: new THREE.Color(o.color || 0xffffff), c1: o.color2 !== undefined ? new THREE.Color(o.color2) : null });
  }
  update(dt) {
    const m = this.mesh, o = _po, col = _pc; let n = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i]; p.life -= dt;
      if (p.life <= 0) { this.list.splice(i, 1); continue; }
      p.vy -= p.g * dt; const dr = 1 - p.drag * dt; p.vx *= dr; p.vy *= dr; p.vz *= dr;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.05 && p.g > 0) { p.y = 0.05; p.vy *= -0.3; p.vx *= 0.7; p.vz *= 0.7; }
    }
    for (const p of this.list) {
      const k = 1 - p.life / p.max, s = lerp(p.s0, p.s1, k) * (k > 0.75 ? (1 - k) * 4 : 1);
      o.position.set(p.x, p.y, p.z); o.quaternion.copy(camera.quaternion); o.scale.set(s, s, s); o.updateMatrix();
      m.setMatrixAt(n, o.matrix);
      col.copy(p.c); if (p.c1) col.lerp(p.c1, k);
      m.setColorAt(n, col); n++;
    }
    m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }
}
const _po = new THREE.Object3D(), _pc = new THREE.Color();
const smoke = new ParticleSys(500, THREE.NormalBlending);
const glow = new ParticleSys(500, THREE.AdditiveBlending);
function fxSparks(x, y, z, n = 6, color = 0xffd27a) { for (let i = 0; i < n; i++) glow.emit(x, y, z, { vx: rand(-5, 5), vy: rand(1, 6), vz: rand(-5, 5), life: rand(0.15, 0.35), size: 0.25, end: 0.05, grav: 14, color }); }
function fxHit(x, y, z) { for (let i = 0; i < 5; i++) smoke.emit(x, y, z, { vx: rand(-1.5, 1.5), vy: rand(0, 2), vz: rand(-1.5, 1.5), life: rand(0.25, 0.5), size: 0.35, end: 0.1, grav: 6, color: 0x7a0f12 }); }
function fxDust(x, y, z, n = 4) { for (let i = 0; i < n; i++) smoke.emit(x, y, z, { vx: rand(-1, 1), vy: rand(0.5, 1.5), vz: rand(-1, 1), life: rand(0.4, 0.8), size: 0.4, end: 1.0, color: 0x9a9690 }); }
function fxExplosion(x, y, z) {
  for (let i = 0; i < 40; i++) glow.emit(x + rand(-1, 1), y + rand(0, 1.5), z + rand(-1, 1), { vx: rand(-9, 9), vy: rand(2, 12), vz: rand(-9, 9), life: rand(0.4, 0.9), size: rand(2, 4), end: 0.5, drag: 2.5, color: 0xffd060, color2: 0xff3300 });
  for (let i = 0; i < 30; i++) smoke.emit(x + rand(-2, 2), y + rand(0, 3), z + rand(-2, 2), { vx: rand(-3, 3), vy: rand(2, 7), vz: rand(-3, 3), life: rand(1.5, 3), size: rand(2, 3), end: rand(5, 8), drag: 1, color: 0x2a2624, color2: 0x55504c });
  fxSparks(x, y + 1, z, 24, 0xffa040);
  flash.position.set(x, y + 3, z); flash.intensity = 400;
}
const flash = new THREE.PointLight(0xff9a40, 0, 40, 1.6); scene.add(flash);
// tracers
const TRMAX = 40;
const trGeo = new THREE.BufferGeometry(); trGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRMAX * 6), 3));
const trMat = new THREE.LineBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.85, toneMapped: false });
const tracerLines = new THREE.LineSegments(trGeo, trMat); tracerLines.frustumCulled = false; scene.add(tracerLines);
const tracers = [];
function addTracer(a, b) { if (tracers.length >= TRMAX) tracers.shift(); tracers.push({ ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z, life: 0.06 }); }
function updateTracers(dt) {
  const arr = trGeo.attributes.position.array; let n = 0;
  for (let i = tracers.length - 1; i >= 0; i--) { tracers[i].life -= dt; if (tracers[i].life <= 0) tracers.splice(i, 1); }
  for (const t of tracers) { arr.set([t.ax, t.ay, t.az, t.bx, t.by, t.bz], n * 6); n++; }
  trGeo.setDrawRange(0, n * 2); trGeo.attributes.position.needsUpdate = true;
}
// ---------------------------------------------------------------- markers
const markerGradTex = canvasTex(4, 64, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,1)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
const markerCyl = new THREE.CylinderGeometry(1, 1, 1, 32, 1, true).translate(0, 0.5, 0);
const arrowGeo = new THREE.ConeGeometry(0.55, 1.1, 4).rotateX(Math.PI);
function makeMarker(color, r = 2.2, h = 2.4, arrow = true) {
  const g = new THREE.Group();
  const cyl = new THREE.Mesh(markerCyl, new THREE.MeshBasicMaterial({ color, map: markerGradTex, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  cyl.scale.set(r, h, r); g.add(cyl);
  if (arrow) { const a = new THREE.Mesh(arrowGeo, new THREE.MeshBasicMaterial({ color, toneMapped: false })); a.position.y = h + 1.6; g.add(a); g.userData.arrow = a; }
  g.userData.r = r; scene.add(g); return g;
}
// the glow column fades out as the camera comes inside it (from inside it would wash the whole screen)
function animMarker(m, t) {
  const c = m.children[0]; if (c && c.material && c.material.blending === THREE.AdditiveBlending) { const r = m.userData.r || 2, d = Math.hypot(camera.position.x - m.position.x, camera.position.z - m.position.z); if (m.userData.op === undefined) m.userData.op = c.material.opacity; const k = Math.min(1, Math.max(0, (d - r * 0.9) / (r * 1.4))); c.material.opacity = m.userData.op * k; c.visible = k > 0.03; if (m.userData.arrow) m.userData.arrow.visible = d > r * 0.8; }
  if (m.userData.arrow) { m.userData.arrow.position.y = m.children[0].scale.y + 1.4 + Math.sin(t * 3) * 0.3; m.userData.arrow.rotation.y = t * 2; } }
function removeObj(o) { if (o && o.parent) o.parent.remove(o); }

export { addTracer, animMarker, flash, fxDust, fxExplosion, fxHit, fxSparks, glow, makeMarker, removeObj, smoke, updateTracers };

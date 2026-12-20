// entities/car-lamps.js — glowing .glb lamps and indicators
// Code moved verbatim from the single-file EonCity.html (former section 23_vehicles2)
import * as THREE from 'three';
import { hooks, defineHooks } from '../core/hooks.js';
import { $ } from '../core/utils.js';
import { game } from '../core/state.js';
import { I } from '../core/input.js';
import { AC, tone } from '../audio/audio-core.js';
import { SFX } from '../audio/sfx.js';
import { nextSeg } from '../world/navigation.js';
import { player } from '../gameplay/player.js';
import { glbParts } from './glb-cars.js';

// ---------------------------------------------------------------- .glb lamps: the model's own light textures glow
const GLB_LAMP = { head: { value: 0.3 }, tail: { value: 0.5 } };
function glbLampZones(body, mat) {
  const pos = body.attributes.position, uv = body.attributes.uv, n = pos.count, zone = new Float32Array(n);
  body.computeBoundingBox(); const bb = body.boundingBox, hw = (bb.max.x - bb.min.x) / 2, H = bb.max.y - bb.min.y;
  let px = null, pw = 0, ph = 0;
  try {
    const img = mat.map && mat.map.image;
    if (img && uv) { pw = Math.min(512, img.width); ph = Math.min(512, img.height); const cv = document.createElement('canvas'); cv.width = pw; cv.height = ph; const g = cv.getContext('2d'); g.drawImage(img, 0, 0, pw, ph); px = g.getImageData(0, 0, pw, ph).data; }
  } catch (e) { px = null; }
  const acc = { f: [[0, 0, 0, 0, -1e9], [0, 0, 0, 0, -1e9]], r: [[0, 0, 0, 0, 1e9], [0, 0, 0, 0, 1e9]] };
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const front = z > bb.max.z - 0.75 && y > H * 0.25 && Math.abs(x) > hw * 0.52, rear = z < bb.min.z + 0.6 && y > H * 0.28 && Math.abs(x) > hw * 0.3;
    zone[i] = front ? 1 : rear ? -1 : 0;
    if (px && (front || rear)) {
      let u = uv.getX(i) % 1, v = uv.getY(i) % 1; if (u < 0) u += 1; if (v < 0) v += 1;
      const k = (Math.min(ph - 1, Math.floor(v * ph)) * pw + Math.min(pw - 1, Math.floor(u * pw))) * 4, r = px[k], gg = px[k + 1], b = px[k + 2], mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
      const side = x > 0 ? 0 : 1;
      if (front && mx > 190 && (mx - mn) / mx < 0.3) { const a = acc.f[side]; a[0] += x; a[1] += y; a[2] += z; a[3]++; a[4] = Math.max(a[4], z); }
      if (rear && r > 120 && r > 1.7 * Math.max(gg, b)) { const a = acc.r[side]; a[0] += x; a[1] += y; a[2] += z; a[3]++; a[4] = Math.min(a[4], z); }
    }
  }
  body.setAttribute('lampZone', new THREE.BufferAttribute(zone, 1));
  const pick = (a, fz) => a[3] > 2 ? { x: a[0] / a[3], y: a[1] / a[3], z: a[4] } : fz;
  return {
    fl: pick(acc.f[0], { x: hw * 0.8, y: H * 0.5, z: bb.max.z }), fr: pick(acc.f[1], { x: -hw * 0.8, y: H * 0.5, z: bb.max.z }),
    rl: pick(acc.r[0], { x: hw * 0.8, y: H * 0.55, z: bb.min.z }), rr: pick(acc.r[1], { x: -hw * 0.8, y: H * 0.55, z: bb.min.z }), hw,
  };
}
function glbLampShader(m) {
  m.onBeforeCompile = sh => {
    sh.uniforms.uLampHead = GLB_LAMP.head; sh.uniforms.uLampTail = GLB_LAMP.tail;
    sh.vertexShader = 'attribute float lampZone;\nvarying float vLampZone;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLampZone = lampZone;');
    sh.fragmentShader = 'uniform float uLampHead;\nuniform float uLampTail;\nvarying float vLampZone;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      #ifdef USE_MAP
      {
        vec3 lt = sampledDiffuseColor.rgb; float mx = max(lt.r, max(lt.g, lt.b)), mn = min(lt.r, min(lt.g, lt.b)), sat = (mx - mn) / max(mx, 1e-3);
        if (vLampZone > 0.5) totalEmissiveRadiance += vec3(1.0, 0.95, 0.82) * smoothstep(0.5, 0.82, mx) * (1.0 - smoothstep(0.2, 0.38, sat)) * uLampHead;
        if (vLampZone < -0.5) totalEmissiveRadiance += vec3(1.0, 0.07, 0.03) * smoothstep(0.1, 0.3, lt.r - max(lt.g, lt.b)) * uLampTail;
      }
      #endif`);
  };
  m.customProgramCacheKey = () => 'glbLamp';
  return m;
}
// ---------------------------------------------------------------- indicators
const indOn = new THREE.MeshBasicMaterial({ color: 0xffa21a, toneMapped: false });
const indGeo = new THREE.BoxGeometry(0.16, 0.07, 0.05), indSideGeo = new THREE.BoxGeometry(0.04, 0.06, 0.14);
function buildIndicators(v) {
  const t = v.t, L = [];
  let fl, rl;
  const gp = v.glb && glbParts[v.type];
  if (gp && gp.lamps) {
    const Lm = gp.lamps, out = (p, s) => ({ x: s * Math.min(gp.width / 2 - 0.06, Math.abs(p.x) + 0.12), y: p.y, z: p.z });
    fl = [out(Lm.fl, 1), out(Lm.fr, -1)]; rl = [out(Lm.rl, 1), out(Lm.rr, -1)];
  } else {
    const box = (m, front) => { if (m && m.geometry) { m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox; return { x: Math.min(t.W / 2 - 0.05, b.max.x + 0.02), y: (b.min.y + b.max.y) / 2, z: front ? b.max.z : b.min.z }; } return { x: t.W / 2 - 0.1, y: 0.3 + (t.H || 0.6) * 0.55, z: front ? t.L / 2 : -t.L / 2 }; };
    const f = box(v.headM, true), r = box(v.tailM, false);
    fl = [{ x: f.x, y: f.y, z: f.z }, { x: -f.x, y: f.y, z: f.z }]; rl = [{ x: r.x, y: r.y, z: r.z }, { x: -r.x, y: r.y, z: r.z }];
  }
  v.ind = v.ind || 0; v.indM = [[], []];       // [left lamps, right lamps]; the car's left is local +x
  const add = (p, side, front) => {
    const m = new THREE.Mesh(indGeo, indOn); m.position.set(p.x - Math.sign(p.x) * 0.06, p.y, p.z + (front ? 0.02 : -0.02)); m.visible = false; v.body.add(m); v.indM[side].push(m);
    const s = new THREE.Mesh(indSideGeo, indOn); s.position.set(p.x + Math.sign(p.x) * 0.01, p.y, p.z + (front ? -0.08 : 0.08)); s.visible = false; v.body.add(s); v.indM[side].push(s);
  };
  add(fl[0], 0, true); add(rl[0], 0, false); add(fl[1], 1, true); add(rl[1], 1, false);
}
function updateIndicators(v) {
  if (!v.indM) { if (v.dead) return; buildIndicators(v); }
  const blink = Math.floor(game.elapsed * 2.8 + (v.blinkPh || 0)) % 2 === 0, on = !v.dead && !v.drowned;
  const L = on && blink && (v.ind === -1 || v.ind === 2), R = on && blink && (v.ind === 1 || v.ind === 2);
  for (const m of v.indM[0]) m.visible = L; for (const m of v.indM[1]) m.visible = R;
}
// AI: signal the turn coming up at the next junction
function aiIndicate(v, s, tp) {
  const ai = v.ai;
  if (!ai.nextSeg && tp > s.len - 38) ai.nextSeg = nextSeg(s);
  let ind = 0;
  if (ai.nextSeg && tp > s.len - 38) { const n = ai.nextSeg, cr = s.dx * n.dz - s.dz * n.dx; ind = cr < -0.5 ? -1 : cr > 0.5 ? 1 : 0; }
  else if (ai.lastTurn && tp < 9) ind = ai.lastTurn;
  if (v.health < v.t.hp * 0.3 || (ai.waitT || 0) > 8) ind = 2;
  if (!v.blinkPh) v.blinkPh = Math.random() * 2;
  v.ind = ind;
}
// player: Z left · X right · B hazards (pad: LB cycles) — self-cancelling after the turn
const PIND = { lastStr: 0, peak: 0, tick: 0 };
function playerIndicators(v, dt) {
  let ch = null;
  if (I.indL) ch = v.ind === -1 ? 0 : -1;
  if (I.indR) ch = v.ind === 1 ? 0 : 1;
  if (I.haz) ch = v.ind === 2 ? 0 : 2;
  if (I.indPad) ch = v.ind === 0 ? -1 : v.ind === -1 ? 1 : v.ind === 1 ? 2 : 0;
  if (ch !== null) { v.ind = ch; PIND.peak = 0; SFX.click && SFX.click(); }
  // self-cancel once the wheel comes back after a proper turn the same way
  if (v.ind === -1 || v.ind === 1) {
    const s = v.steer * v.ind;      // steer < 0 turns left, > 0 turns right
    PIND.peak = Math.max(PIND.peak, s);
    if (PIND.peak > 0.45 && s < 0.08) { v.ind = 0; PIND.peak = 0; }
  }
  // the tick-tock
  if (v.ind && AC) { const ph = Math.floor(game.elapsed * 2.8 + (v.blinkPh || 0)); if (ph !== PIND.tick) { PIND.tick = ph; const t = AC.currentTime; tone('square', ph % 2 ? 1800 : 1500, t, 0.018, 0.035, null, 4000, 0.001); } }
}
function indicatorHUD() {
  let el = $('indHud');
  if (!el) {
    const c = $('carHud'); if (!c) return;
    el = document.createElement('div'); el.id = 'indHud'; el.innerHTML = '<span id="indL">◀</span><span id="indR">▶</span>';
    el.style.cssText = 'font-size:22px;letter-spacing:8px;margin-bottom:2px;color:#2a2f38'; c.insertBefore(el, c.firstChild);
  }
  const v = player.car, on = v && v.ind && Math.floor(game.elapsed * 2.8 + (v.blinkPh || 0)) % 2 === 0;
  const L = on && (v.ind === -1 || v.ind === 2), R = on && (v.ind === 1 || v.ind === 2);
  const k = (L ? 1 : 0) + (R ? 2 : 0) + (v && v.ind ? 4 : 0); if (el._k === k) return; el._k = k;
  el.style.display = v && v.ind ? '' : 'none';
  $('indL').style.color = L ? '#3cff6a' : '#2a2f38'; $('indR').style.color = R ? '#3cff6a' : '#2a2f38';
  $('indL').style.textShadow = L ? '0 0 10px #3cff6a' : 'none'; $('indR').style.textShadow = R ? '0 0 10px #3cff6a' : 'none';
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get aiIndicate() { return aiIndicate; }, get glbLampShader() { return glbLampShader; }, get glbLampZones() { return glbLampZones; }, get indicatorHUD() { return indicatorHUD; }, get playerIndicators() { return playerIndicators; }, get updateIndicators() { return updateIndicators; } });

export { GLB_LAMP };

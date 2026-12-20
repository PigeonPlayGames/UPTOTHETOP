// world/sky.js — sky dome, sun, hemisphere light, day/night cycle
// Code moved verbatim from the single-file EonCity.html (former section 02_world)
import * as THREE from 'three';
import { hooks } from '../core/hooks.js';
import { V3, clamp, lerp, smooth } from '../core/utils.js';
import { game } from '../core/state.js';
import { camera, renderer, scene } from '../core/renderer.js';
import { uNight } from './grid.js';
import { lampHeadMat, neonMat, poolMat, signMats } from './batches.js';
import { seaMesh } from './city.js';

// ---------------------------------------------------------------- sky & lighting
const skyUniforms = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunDir: { value: new V3(0, 1, 0) }, sunCol: { value: new THREE.Color(1, 0.9, 0.7) }, night: { value: 0 }, uTime: { value: 0 }, uCover: { value: 0.45 }, uCloudC: { value: new THREE.Color(1, 1, 1) } };
const sky = new THREE.Mesh(new THREE.SphereGeometry(1400, 32, 16), new THREE.ShaderMaterial({
  uniforms: skyUniforms, side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `uniform vec3 top; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 sunCol; uniform float night; uniform float uTime; uniform float uCover; uniform vec3 uCloudC; varying vec3 vDir;
    float hash(vec3 p){ p = fract(p*0.3183099+0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
    float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
    float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n2(p); p = p * 2.02 + vec2(5.3, 1.7); a *= 0.5; } return s; }
    void main(){ vec3 d = normalize(vDir); float h = d.y;
      vec3 col = mix(hor, top, pow(clamp(h,0.0,1.0), 0.5));
      if(h < 0.0) col = mix(hor, hor*0.55, clamp(-h*5.0,0.0,1.0));
      float s = max(dot(d, sunDir), 0.0);
      col += sunCol * (pow(s, 1200.0) * 6.0 + pow(s, 10.0) * 0.28) * (1.0 - night*0.9);
      float m = max(dot(d, -sunDir), 0.0); col += vec3(0.85,0.9,1.0) * pow(m, 2400.0) * 3.0 * night;
      float st = step(0.9972, hash(floor(d*220.0))) * night * clamp(h*3.0,0.0,1.0); col += vec3(st)*0.9;
      // clouds: a drifting layer above the city, lit from the sun's side, thinning towards the horizon
      if (h > 0.0) {
        vec2 cp = d.xz / (h + 0.1) * 1.35 + vec2(uTime * 0.006, uTime * 0.0025);
        float c = fbm(cp), c2 = fbm(cp * 2.3 + 7.1);
        float cov = smoothstep(0.62 - uCover * 0.32, 0.9 - uCover * 0.2, c * 0.8 + c2 * 0.25) * smoothstep(0.0, 0.16, h);
        float lit = clamp(0.55 + 0.45 * dot(normalize(vec3(d.x, 0.0, d.z) + 1e-4), normalize(vec3(sunDir.x, 0.0, sunDir.z) + 1e-4)), 0.0, 1.0);
        vec3 cc = mix(uCloudC * 0.72, uCloudC, lit) * mix(0.82, 1.0, smoothstep(0.35, 0.8, c2));
        col = mix(col, cc, cov * 0.92);
        col += sunCol * pow(s, 18.0) * cov * 0.5 * (1.0 - night);   // silver lining near the sun
      }
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
}));
sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);
const hemi = new THREE.HemisphereLight(0xbfd8ff, 0x5a5040, 0.9); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 2.4);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -95, right: 95, top: 95, bottom: -95, near: 1, far: 420 });
sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.4;
scene.add(sun, sun.target);
const C = (h) => new THREE.Color(h);
const SKY = { dayTop: C(0x3d8ee0), dayHor: C(0xc9e3ff), duskTop: C(0x2a3a7a), duskHor: C(0xff8a50), nightTop: C(0x03050d), nightHor: C(0x141a33) };
const _c1 = new THREE.Color(), _c2 = new THREE.Color();
let NIGHT = 0;
const _lm = new THREE.Matrix4(), _lmi = new THREE.Matrix4(), _lp = new V3(), _lv = new V3(), _v0 = new V3(), _up = new V3(0, 1, 0);
function updateSky(focus) {
  const a = (game.time / 24) * Math.PI * 2 - Math.PI / 2, el = Math.sin(a);
  const sd = skyUniforms.sunDir.value.set(Math.cos(a) * 0.82, el * 0.78, 0.5).normalize();   // never quite overhead: longer shadows give the streets depth
  const day = smooth(-0.1, 0.3, el), dusk = clamp(1 - Math.abs(el + 0.02) / 0.32, 0, 1);
  NIGHT = 1 - smooth(-0.2, 0.05, el); uNight.value = NIGHT; skyUniforms.night.value = NIGHT;
  _c1.copy(SKY.nightTop).lerp(SKY.dayTop, day).lerp(SKY.duskTop, dusk * 0.55);
  _c2.copy(SKY.nightHor).lerp(SKY.dayHor, day).lerp(SKY.duskHor, dusk * 0.8);
  skyUniforms.top.value.copy(_c1); skyUniforms.hor.value.copy(_c2);
  scene.fog.color.copy(_c2).lerp(_c1, 0.15);
  scene.fog.near = lerp(80, 170, day); scene.fog.far = lerp(380, 760, day);
  const up = el > -0.05;
  sun.intensity = up ? lerp(0.2, 2.9, day) * (1 - dusk * 0.35) : 0.32;
  sun.color.setRGB(1, lerp(0.62, 0.97, day), lerp(0.42, 0.92, day));
  if (!up) sun.color.setRGB(0.55, 0.65, 1.0);
  const ld = up ? sd : _v1.copy(sd).negate();
  // snap the shadow camera to whole shadow-map texels so shadows don't shimmer as the view moves
  const texel = (sun.shadow.camera.right - sun.shadow.camera.left) / sun.shadow.mapSize.x;
  _lm.lookAt(_v0, _lv.set(-ld.x, -Math.max(ld.y, 0.15), -ld.z), _up);
  _lp.set(focus.x, 0, focus.z).applyMatrix4(_lmi.copy(_lm).invert());
  _lp.x = Math.round(_lp.x / texel) * texel; _lp.y = Math.round(_lp.y / texel) * texel;
  _lp.applyMatrix4(_lm);
  sun.position.set(_lp.x + ld.x * 200, _lp.y + Math.max(ld.y, 0.15) * 200, _lp.z + ld.z * 200);
  sun.target.position.copy(_lp); sun.target.updateMatrixWorld();
  hemi.intensity = lerp(0.45, 1.12, day);
  hemi.color.setRGB(lerp(0.32, 0.75, day), lerp(0.38, 0.85, day), lerp(0.62, 1.0, day));
  hemi.groundColor.setRGB(lerp(0.12, 0.45, day), lerp(0.12, 0.42, day), lerp(0.16, 0.38, day));
  renderer.toneMappingExposure = lerp(1.25, 0.94, day);
  lampHeadMat.emissiveIntensity = NIGHT * 3.2;
  poolMat.opacity = NIGHT * 0.3;
  neonMat.color.setScalar(lerp(0.55, 1.6, NIGHT));
  signMats.forEach(m => m.color.setScalar(lerp(0.85, 1.3, NIGHT)));
  sky.position.copy(camera.position);
  skyUniforms.uTime.value = game.elapsed;
  // clouds: white by day, rose and gold at dusk, dim blue-grey at night
  skyUniforms.uCloudC.value.setRGB(1, 1, 1).lerp(_c1.setRGB(1.0, 0.72, 0.55), dusk * 0.8).lerp(_c2.setRGB(0.12, 0.14, 0.2), NIGHT * 0.92);
  if (seaMesh) seaMesh.material.color.setRGB(lerp(0.03, 0.1, day), lerp(0.08, 0.42, day), lerp(0.14, 0.53, day));
  hooks.weatherSky();
}
const _v1g = new V3();
const _v1 = _v1g;

export { NIGHT, _v1, hemi, skyUniforms, sun, updateSky };

// core/post.js — the finishing passes on high quality: bloom (lamps, neon, lit windows and headlights glow at
// night; only the sun and its glints by day), then tone mapping, a light colour grade and a vignette in one pass.
// Low quality renders straight to the screen as before.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { HQ, camera, renderer, scene } from './renderer.js';

const GradeShader = {
  name: 'EonGrade',
  uniforms: { tDiffuse: { value: null }, toneMappingExposure: { value: 1 }, uSat: { value: 1.1 }, uCon: { value: 1.08 }, uVig: { value: 0.5 }, uTint: { value: new THREE.Color(1, 1, 1) }, uNight: { value: 0 }, uDbg: { value: 0 } },
  vertexShader: `precision highp float; uniform mat4 modelViewMatrix; uniform mat4 projectionMatrix; in vec3 position; in vec2 uv; out vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    precision highp float;
    #include <tonemapping_pars_fragment>
    #include <colorspace_pars_fragment>
    uniform sampler2D tDiffuse; uniform float uSat, uCon, uVig, uNight, uDbg; uniform vec3 uTint; in vec2 vUv; out vec4 fragColor;
    void main() {
      vec4 c = texture(tDiffuse, vUv);
      // a broken pixel (NaN / infinity from some shader) must not reach the screen
      bool bad = any(isnan(c.rgb)) || any(isinf(c.rgb)) || !(c.r + c.g + c.b < 1e6);
      if (uDbg > 0.5 && bad) { fragColor = vec4(1.0, 0.0, 1.0, 1.0); return; }
      c.rgb = bad ? vec3(0.0) : clamp(c.rgb, 0.0, 1e4);
      c.rgb = ACESFilmicToneMapping(c.rgb);
      c = sRGBTransferOETF(c);
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      c.rgb = mix(vec3(l), c.rgb, uSat);                            // a touch more colour
      c.rgb = (c.rgb - 0.5) * uCon + 0.5;                           // and contrast
      c.rgb *= uTint;                                               // warm days, cool nights
      c.rgb += vec3(0.0, 0.006, 0.02) * uNight * (1.0 - l);         // night shadows lean blue
      vec2 q = vUv - 0.5; c.rgb *= 1.0 - dot(q, q) * uVig;          // vignette
      fragColor = vec4(clamp(c.rgb, 0.0, 1.0), 1.0);
    }`,
};

let composer = null, bloom = null, grade = null, w0 = 0, h0 = 0, pr0 = 0;
function build() {
  const pr = renderer.getPixelRatio(), w = innerWidth, h = innerHeight;
  const rt = new THREE.WebGLRenderTarget(w * pr, h * pr, { type: THREE.HalfFloatType, samples: pr > 1.1 ? 2 : 4 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.2, 0.55, 1.0);
  // The bloom blurs a chain of ever smaller copies of the picture, so ONE broken pixel (NaN / infinity) would
  // spread into a big black square on screen. Clean the bloom's input and cap very bright pixels.
  const hp = bloom.materialHighPassFilter, src = 'vec4 texel = texture2D( tDiffuse, vUv );';
  if (hp.fragmentShader.includes(src)) {
    hp.fragmentShader = hp.fragmentShader.replace(src, src + `
      if (any(isnan(texel)) || any(isinf(texel)) || !(texel.r + texel.g + texel.b < 1e6)) texel = vec4(0.0);
      texel = clamp(texel, 0.0, 24.0);`);
    hp.needsUpdate = true;
  }
  composer.addPass(bloom);
  grade = new ShaderPass(new THREE.RawShaderMaterial({ name: GradeShader.name, glslVersion: THREE.GLSL3, uniforms: THREE.UniformsUtils.clone(GradeShader.uniforms), vertexShader: GradeShader.vertexShader, fragmentShader: GradeShader.fragmentShader }));
  composer.addPass(grade);
  w0 = w; h0 = h; pr0 = pr;
}
const _tint = new THREE.Color(), DAY_TINT = new THREE.Color(1.02, 1.0, 0.97), NIGHT_TINT = new THREE.Color(0.96, 0.99, 1.04);
// night: 0 day … 1 night
function renderFrame(night = 0) {
  if (!HQ()) { renderer.render(scene, camera); return; }
  if (!composer) build();
  const pr = renderer.getPixelRatio();
  if (pr !== pr0 || innerWidth !== w0 || innerHeight !== h0) {
    // a different sample count needs a new target; size changes are cheap
    if ((pr > 1.1) !== (pr0 > 1.1)) { composer.dispose(); bloom.dispose(); build(); }
    composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight); w0 = innerWidth; h0 = innerHeight; pr0 = pr;
  }
  const dbg = typeof window !== 'undefined' && window.__eonNaN === true;   // test aid: paint broken pixels magenta, no bloom
  bloom.enabled = !dbg; grade.uniforms.uDbg.value = dbg ? 1 : 0;
  bloom.strength = 0.16 + 0.7 * night; bloom.threshold = 1.05 - 0.45 * night; bloom.radius = 0.5 + 0.15 * night;
  const U = grade.uniforms; U.toneMappingExposure.value = renderer.toneMappingExposure; U.uNight.value = night;
  U.uTint.value.copy(_tint.copy(DAY_TINT).lerp(NIGHT_TINT, night));
  U.uSat.value = 1.1 - 0.08 * night;
  composer.render();
}

export { renderFrame };

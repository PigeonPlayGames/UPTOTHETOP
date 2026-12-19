// world/environment.js — PMREM reflection environment
// Code moved verbatim from the single-file EonCity.html (former section 15_cars)
import * as THREE from 'three';
import { hooks, defineHooks } from '../core/hooks.js';
import { lerp } from '../core/utils.js';
import { renderer, scene } from '../core/renderer.js';
import { NIGHT } from './sky.js';
// =====================================================================
//  CARS 2.0 — sculpted bodies (extruded side profiles with rounded
//  edges and wheel arches), glass cabins, chrome, proper wheels,
//  and an environment map so paint and glass reflect the sky
// =====================================================================

// ---------------------------------------------------------------- reflections
let envRT = null;
function buildEnvironment() {
  const pm = new THREE.PMREMGenerator(renderer), s = new THREE.Scene();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 vP; void main(){
      float y = vP.y; vec3 top = vec3(0.32,0.52,0.85), hor = vec3(0.86,0.9,0.95), gnd = vec3(0.22,0.22,0.24);
      vec3 c = y > 0.0 ? mix(hor, top, pow(y, 0.6)) : mix(hor * 0.6, gnd, pow(-y, 0.4));
      // a few bright "buildings" on the horizon for streaky reflections
      float band = step(-0.02, y) * step(y, 0.16) * step(0.55, fract(atan(vP.z, vP.x) * 3.0));
      c = mix(c, vec3(0.5,0.55,0.62), band * 0.6);
      c += vec3(1.0,0.95,0.85) * pow(max(dot(vP, normalize(vec3(0.4,0.6,0.3))), 0.0), 64.0) * 4.0;
      gl_FragColor = vec4(c, 1.0); }`,
  }));
  s.add(sky);
  envRT = pm.fromScene(s, 0.02); scene.environment = envRT.texture; pm.dispose();
}
function updateEnvironment() { if (scene.environment) scene.environmentIntensity = lerp(0.85, 0.12, NIGHT); }

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get updateEnvironment() { return updateEnvironment; } });

export { buildEnvironment };

// Sun shadows that hold still. Three layers of detail around the camera: a very sharp one for people, cars and feet
// close by, a middle one for the street, and a wide one for the skyline. Each layer's grid is pinned to the world, so
// moving or turning the camera never makes an edge crawl, and edges are smoothed evenly instead of with grain.
import * as THREE from 'three';
import { SunLightShadow } from '../../lib/SunLightShadow.js';

const LAYERS = 3, v = new THREE.Vector3(), c = new THREE.Vector3(), dir = new THREE.Vector3(), up = new THREE.Vector3(), rot = new THREE.Matrix4(), inv = new THREE.Matrix4(), fwd = new THREE.Vector3();

export class SteadyShadow extends SunLightShadow {
  constructor() {
    super(); this._cameras = []; this._matrices = []; this._frustums = []; this._cascadeData = []; this._viewportCount = LAYERS; this._frameExtents.set(LAYERS, 1); this._cascadeSplits = new Array(LAYERS + 1).fill(0); this.radii = new Array(LAYERS).fill(0); this.anchor = new THREE.Vector3(); this.bias = 0; this.normalBias = 0.9;
    // people and small street furniture are far too small to show up in the skyline layer, so they are left out of it
    class Skyline extends THREE.Frustum { intersectsObject(o) { return !o.userData.small && super.intersectsObject(o); } }
    for (let i = 0; i < LAYERS; i++) { this._cameras.push(new THREE.OrthographicCamera()); this._matrices.push(new THREE.Matrix4()); this._frustums.push(i === LAYERS - 1 ? new Skyline() : new THREE.Frustum()); this._cascadeData.push(new THREE.Vector4()); } while (this._viewports.length < LAYERS) this._viewports.push(new THREE.Vector4());
  }
  updateMatrices(light, view) {
    if (!view) return; const N = this.mapSize.x, inset = Math.min(0.25, 4 / N), res = N * (1 - 2 * inset), far = Math.min(this.camera.far, view.far), split = this._cascadeSplits; split[0] = 0.22; split[1] = Math.min(13, far * 0.13); split[2] = Math.min(52, far * 0.36); split[3] = far;
    for (let i = 0; i < LAYERS; i++) this._viewports[i].set(i + inset, inset, 1 - 2 * inset, 1 - 2 * inset);
    dir.setFromMatrixPosition(light.matrixWorld).negate().normalize(); up.set(0, 1, 0); if (Math.abs(dir.y) > 0.99) up.set(0, 0, 1); rot.lookAt(c.set(0, 0, 0), dir, up); inv.copy(rot).transpose();
    const e = view.matrixWorld.elements, eye = v.set(e[12], e[13], e[14]).clone(); fwd.set(-e[8], -e[9], -e[10]).normalize(); const ty = Math.tan((view.fov * Math.PI) / 360) / (view.zoom || 1), k2 = ty * ty * (1 + view.aspect * view.aspect);
    // the grid is measured from a spot near the camera, so a slowly turning sun cannot swing it about
    if (this.anchor.distanceToSquared(eye) > 144) this.anchor.copy(eye);
    for (let i = 0; i < LAYERS; i++) {
      const a = i ? this._cascadeData[i - 1].z : split[0], b = split[i + 1], fade = b - (i === LAYERS - 1 ? 0.22 : 0.28) * (b - split[i]); const z = Math.min(b, ((a + b) / 2) * (1 + k2)), need = Math.sqrt((b - z) * (b - z) + b * b * k2) * (1 + 3 / res);
      if (need > this.radii[i] || need < this.radii[i] * 0.72) this.radii[i] = need * 1.12; const r = this.radii[i], px = (2 * r) / res; this._cascadeData[i].set(i ? a : -1e10, b, fade, px);
      c.copy(eye).addScaledVector(fwd, z).sub(this.anchor).applyMatrix4(inv); c.x = Math.round(c.x / px) * px; c.y = Math.round(c.y / px) * px; const back = 60 + Math.min(far, 260); c.z += r + back; c.applyMatrix4(rot).add(this.anchor);
      const cam = this._cameras[i]; cam.position.copy(c); cam.quaternion.setFromRotationMatrix(rot); cam.left = cam.bottom = -r; cam.right = cam.top = r; cam.near = 0.5; cam.far = 2 * r + back + 40; cam.coordinateSystem = this.camera.coordinateSystem; cam._reversedDepth = this.camera.reversedDepth; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); this._updateMatrix(cam, this._matrices[i], this._frustums[i], this._viewports[i]);
      this._matrices[i].elements[14] -= (0.004 + px * 0.45) / (cam.far - cam.near); // a small, true-to-scale allowance, so shadows start right at the shoe
    }
  }
}

/** Teach the engine's shaders about the third layer and the smooth filter. Must run before anything is drawn. */
export function installShadowFilter() {
  // a headlamp's beam gathers strength over its first few metres, so there is no glaring half-circle on the road right in front of the car
  const L = THREE.ShaderChunk, near = 'spotLight.distance, spotLight.decay );'; if (!L.lights_pars_begin.includes('beamNear')) L.lights_pars_begin = L.lights_pars_begin.replace(near, near + ' float beamNear = smoothstep( .3, 11., lightDistance ); light.color *= .04 + .96 * beamNear;');
  const C = THREE.ShaderChunk; let s = C.shadowmap_pars_fragment; if (s.includes('sunPcf')) return; s = s.replace('#define SUN_LIGHT_CASCADES 2', `#define SUN_LIGHT_CASCADES ${LAYERS}`); const a = s.lastIndexOf('#if NUM_SUN_LIGHT_SHADOWS > 0', s.indexOf('float getSunShadow(')), b = s.indexOf('#endif', s.indexOf('return shadow;', s.indexOf('float getSunShadow('))) + 6;
  C.shadowmap_pars_fragment = s.slice(0, a) + /* glsl */`
	#if NUM_SUN_LIGHT_SHADOWS > 0
		// an even 5 x 5 texel tent built from 9 filtered reads (3 x 3 from 4 on low settings)
		float sunPcf( sampler2DShadow m, vec2 size, vec3 p, float wide ) {
			vec2 uv = p.xy * size, base = floor( uv + .5 ), f = uv + .5 - base; base -= .5; vec2 px = 1. / size; base *= px;
			if ( wide < 1.5 ) {
				vec2 w0 = 3. - 2. * f, w1 = 1. + 2. * f, o0 = ( 2. - f ) / w0 - 1., o1 = f / w1 + 1.;
				return ( w0.x * w0.y * texture( m, vec3( base + vec2( o0.x, o0.y ) * px, p.z ) ) + w1.x * w0.y * texture( m, vec3( base + vec2( o1.x, o0.y ) * px, p.z ) ) + w0.x * w1.y * texture( m, vec3( base + vec2( o0.x, o1.y ) * px, p.z ) ) + w1.x * w1.y * texture( m, vec3( base + vec2( o1.x, o1.y ) * px, p.z ) ) ) / 16.;
			}
			vec2 w0 = 4. - 3. * f, w1 = vec2( 7. ), w2 = 1. + 3. * f, o0 = ( 3. - 2. * f ) / w0 - 2., o1 = ( 3. + f ) / w1, o2 = f / w2 + 2.; vec3 wx = vec3( w0.x, w1.x, w2.x ), wy = vec3( w0.y, w1.y, w2.y ), ox = vec3( o0.x, o1.x, o2.x ) * px.x, oy = vec3( o0.y, o1.y, o2.y ) * px.y; float s = 0.;
			for ( int j = 0; j < 3; j ++ ) for ( int i = 0; i < 3; i ++ ) s += wx[ i ] * wy[ j ] * texture( m, vec3( base.x + ox[ i ], base.y + oy[ j ], p.z ) );
			return s / 144.;
		}
		float getSunShadow( sampler2DShadow shadowMap, SunLightShadow sl, int shadowIndex ) {
			float depth = vSunShadowWorldPosition.w, shadow = 1.; vec3 n = normalize( vSunShadowWorldNormal );
			for ( int i = SUN_LIGHT_CASCADES - 1; i >= 0; i -- ) {
				vec4 c = sunShadowCascade[ shadowIndex * SUN_LIGHT_CASCADES + i ];
				if ( depth >= c.x && depth < c.y ) {
					vec4 q = sunShadowMatrix[ shadowIndex * SUN_LIGHT_CASCADES + i ] * vec4( vSunShadowWorldPosition.xyz + n * c.w * sl.shadowNormalBias, 1. );
					float t = q.z <= 1. ? sunPcf( shadowMap, sl.shadowMapSize, q.xyz, sl.shadowRadius ) : 1.;
					shadow = mix( mix( 1., t, sl.shadowIntensity ), shadow, smoothstep( c.z, c.y, depth ) );
				}
			}
			return shadow;
		}
	#endif` + s.slice(b);
}

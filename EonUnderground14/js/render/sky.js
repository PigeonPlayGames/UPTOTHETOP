// Sky dome, clouds, sun, moon and stars, plus the day/night and weather controller that feeds
// every other shader (sun colour, fog, exposure, wetness).
import * as THREE from 'three';
import { SunLightShadow } from '../../lib/SunLightShadow.js';
import { SunLight } from '../../lib/SunLight.js';
import { U } from './materials.js';
import { clamp, lerp, smooth, damp, rand } from '../core/util.js';

// ==== shadows ============================================================
// Sun shadows that hold still. Three layers of detail around the camera: a very sharp one for people, cars and feet
// close by, a middle one for the street, and a wide one for the skyline. Each layer's grid is pinned to the world, so
// moving or turning the camera never makes an edge crawl, and edges are smoothed evenly instead of with grain.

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
      this._matrices[i].elements[14] -= ((cam._reversedDepth ? -1 : 1) * (0.004 + px * 0.45)) / (cam.far - cam.near); // a small, true-to-scale allowance, so shadows start right at the shoe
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
					#ifdef USE_REVERSED_DEPTH_BUFFER
						bool held = q.z >= 0.;
					#else
						bool held = q.z <= 1.;
					#endif
					float t = held ? sunPcf( shadowMap, sl.shadowMapSize, q.xyz, sl.shadowRadius ) : 1.;
					shadow = mix( mix( 1., t, sl.shadowIntensity ), shadow, smoothstep( c.z, c.y, depth ) );
				}
			}
			return shadow;
		}
	#endif` + s.slice(b);
}

// ==== sky ============================================================
// Colour script: hour, zenith, horizon, sun colour, sun strength, ambient strength, exposure
const KEYS = [
  [0, 0x070e1e, 0x1c2c48, 0x86a6dc, 0.8, 1.25, 1.5], [4.6, 0x0a1224, 0x22304c, 0x86a6dc, 0.75, 1.2, 1.45],
  [5.8, 0x2a4272, 0xe0966a, 0xff8f4a, 2.2, 0.7, 1.15], [6.9, 0x4576b4, 0xf6c596, 0xffb878, 6.5, 0.8, 0.92],
  [9, 0x2f77cc, 0xbfdcee, 0xffeacc, 9.6, 0.85, 0.8], [13, 0x2468c4, 0xb8daf0, 0xfff4e2, 10.6, 0.88, 0.76],
  [16.6, 0x2f6cba, 0xe2d6bd, 0xffdca6, 9.4, 0.85, 0.8], [18.6, 0x3b5da0, 0xffa85c, 0xff8a3c, 6.4, 0.75, 0.95],
  [19.7, 0x28386e, 0xe0688a, 0xff6238, 2.0, 0.65, 1.2], [20.9, 0x0e1836, 0x423d70, 0x86a6dc, 0.75, 1.1, 1.42], [24, 0x070e1e, 0x1c2c48, 0x86a6dc, 0.8, 1.25, 1.5],
].map(([t, z, h, s, i, a, e]) => ({ t, z: new THREE.Color(z), h: new THREE.Color(h), s: new THREE.Color(s), i, a, e }));

const SKY_FRAG = /* glsl */`
precision highp float; varying vec3 vDir; uniform vec3 uZen,uHor,uSun,uMoonDir,uSunC; uniform float uT,uNightK,uCloud,uDark,uEnv; uniform sampler2D uNoiseT;
float n2(vec2 p){ return texture2D(uNoiseT,p).r; }
float fbm(vec2 p){ return n2(p)*.5+n2(p*2.03+.17)*.26+n2(p*4.1+.4)*.14+n2(p*8.3+.7)*.10; }
void main(){
  vec3 d = normalize(vDir); float y = d.y;
  float t = pow(clamp(1.-max(y,0.),0.,1.),3.2);
  vec3 col = mix(uZen,uHor,t);
  float sd = max(dot(d,uSun),0.);
  col += uSunC*(pow(sd,5.)*.10*(.4+t)+pow(sd,48.)*.28)*(1.-uDark*.8);
  float below = smoothstep(0.,-.16,y);
  // stars
  if(uNightK>.05 && y>0. && uEnv<.5){ vec2 sp=d.xz/(1.+y)*46.; vec2 id=floor(sp); vec2 f=fract(sp)-.5; float h=fract(sin(dot(id,vec2(41.3,289.1)))*45758.5); float s=smoothstep(.05,.0,length(f-(vec2(fract(h*13.),fract(h*37.))-.5)*.7))*step(.72,h)*fract(h*91.); col+=vec3(.8,.87,1.)*s*uNightK*(.7+.3*sin(uT*2.+h*40.))*max(0.,1.-uCloud*1.3); }
  // moon
  float md=dot(d,uMoonDir); col += vec3(.75,.84,1.)*(smoothstep(.99955,.9997,md)*2.4+pow(max(md,0.),380.)*.22+pow(max(md,0.),20.)*.03)*uNightK;
  // sun disc
  if(uEnv<.5) col += uSunC*smoothstep(.99978,.99992,sd)*14.*(1.-uCloud*.6)*(1.-uNightK);
  // clouds on a flat layer
  if(y>.015){ vec2 cp=d.xz/(y+.12)*.045+vec2(uT*.0009,uT*.00035); float c=fbm(cp)*1.02; float c2=fbm(cp+uSun.xz*.018); float cov=mix(.60,.30,uCloud); float a=smoothstep(cov,cov+.24,c)*smoothstep(.015,.16,y);
    float lit=clamp(.55+(c-c2)*3.2,0.,1.); vec3 shade=mix(uHor*.62+uZen*.25,uZen*.35+vec3(.05),uDark); vec3 cc=mix(shade,uHor*.7+uSunC*.33,lit*(1.-uDark*.75)); cc+=uSunC*pow(sd,8.)*.35*(1.-a*.6)*(1.-uDark); col=mix(col,cc,a*.94); }
  col = mix(col, mix(uHor,uZen,.35)*vec3(.30,.31,.32), below);
  if(uEnv>.5) col=mix(vec3(dot(col,vec3(.3,.55,.15))),col,.55)*vec3(1.04,1.,.97);
  gl_FragColor=vec4(col,1.);
}`;

export function noiseTexture(size = 256) {
  // Three octaves of tileable value noise in RGB (used by clouds, puddles and surface variation).
  const d = new Uint8Array(size * size * 4), layers = [[8, 0.6], [16, 0.3], [32, 0.1]];
  for (let ch = 0; ch < 3; ch++) {
    const grids = layers.map(([n]) => Float32Array.from({ length: n * n }, () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }));
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let v = 0;
      layers.forEach(([n, w], k) => { const fx = (x / size) * n, fy = (y / size) * n, ix = Math.floor(fx), iy = Math.floor(fy); let tx = fx - ix, ty = fy - iy; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty); const g = grids[k], a = g[(iy % n) * n + (ix % n)], b = g[(iy % n) * n + ((ix + 1) % n)], c = g[((iy + 1) % n) * n + (ix % n)], e = g[((iy + 1) % n) * n + ((ix + 1) % n)]; v += w * lerp(lerp(a, b, tx), lerp(c, e, tx), ty); });
      d[(y * size + x) * 4 + ch] = v * 255;
    }
  }
  for (let i = 3; i < d.length; i += 4) d[i] = 255;
  const t = new THREE.DataTexture(d, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
let seed = 1234;

export class Sky {
  constructor(renderer, scene, quality) {
    this.renderer = renderer; this.scene = scene;
    this.hour = 7.6; this.dayLength = 48 * 60;      // one game day lasts 48 real minutes
    this.shown = new THREE.Vector3(0, 1, 0); this.shownKind = -1; this.seen = { p: new THREE.Vector3(), q: new THREE.Quaternion() }; this.env0 = new Float32Array(9);
    this.weather = 'clear'; this.cloud = 0.25; this.dark = 0; this.rain = 0; this.wet = 0; this.nextWeather = 200; this.exposure = 1;
    this.uniforms = { uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunC: { value: new THREE.Color() }, uMoonDir: { value: new THREE.Vector3(-0.35, 0.55, -0.6).normalize() }, uT: { value: 0 }, uNightK: { value: 0 }, uCloud: { value: 0 }, uDark: { value: 0 }, uEnv: { value: 0 }, uNoiseT: U.uNoise };
    const mk = () => new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), new THREE.ShaderMaterial({ uniforms: this.uniforms, side: THREE.BackSide, depthWrite: false, depthTest: false, vertexShader: 'varying vec3 vDir; void main(){ vDir=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position*100.,1.); gl_Position=p.xyww; }', fragmentShader: SKY_FRAG }));
    this.mesh = mk(); this.mesh.frustumCulled = false; this.mesh.renderOrder = -100; scene.add(this.mesh);
    this.envScene = new THREE.Scene(); const em = mk(); em.frustumCulled = false; this.envScene.add(em);
    this.pmrem = new THREE.PMREMGenerator(renderer); this.envRT = null; this.envTimer = 0; this.lastEnvHour = -99;
    installShadowFilter(); this.sun = new SunLight(0xffffff, 3); this.sun.shadow = new SteadyShadow(); this.sun.castShadow = quality.shadows > 0;
    if (this.sun.castShadow) { this.sun.shadow.mapSize.set(quality.shadows, quality.shadows); this.sun.shadow.camera.far = quality.shadowDist; this.sun.shadow.radius = quality.low ? 1 : 2; }
    scene.add(this.sun);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x554d44, 0.5); scene.add(this.hemi);
    this.flash = 0;
  }
  setWeather(w) { this.weather = w; this.nextWeather = rand(160, 320); }
  get night() { return U.uNight.value; }
  get clock() { const h = Math.floor(this.hour), m = Math.floor((this.hour - h) * 60); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; }

  update(dt, frozen = false) {
    if (!frozen) {
      this.hour = (this.hour + (dt * 24) / this.dayLength) % 24;
      this.nextWeather -= dt;
      if (this.nextWeather <= 0) { const r = Math.random(); this.setWeather(this.weather === 'rain' ? (r < 0.7 ? 'cloudy' : 'clear') : r < 0.5 ? 'clear' : r < 0.78 ? 'cloudy' : 'rain'); }
    }
    const goal = { clear: [0.3, 0, 0], cloudy: [0.62, 0.35, 0], rain: [1, 0.8, 1] }[this.weather];
    this.cloud = damp(this.cloud, goal[0], 0.12, dt); this.dark = damp(this.dark, goal[1], 0.12, dt); this.rain = damp(this.rain, goal[2], 0.2, dt);
    this.wet = this.rain > 0.3 ? damp(this.wet, 1, 0.08, dt) : damp(this.wet, 0, 0.012, dt);
    this.apply(dt);
  }
  /** Jump straight to a look (used by missions, saves and tests). */
  snap(hour, weather) { if (hour != null) this.hour = hour; if (weather) { this.weather = weather; const g = { clear: [0.3, 0, 0, 0], cloudy: [0.62, 0.35, 0, 0], rain: [1, 0.8, 1, 1] }[weather]; [this.cloud, this.dark, this.rain, this.wet] = g; } this.lastEnvHour = -99; this.apply(0); }

  apply(dt) {
    const h = this.hour; let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1].t < h) i++;
    const a = KEYS[i], b = KEYS[i + 1], t = clamp((h - a.t) / (b.t - a.t), 0, 1), u = this.uniforms;
    const zen = u.uZen.value.copy(a.z).lerp(b.z, t), hor = u.uHor.value.copy(a.h).lerp(b.h, t), sc = u.uSunC.value.copy(a.s).lerp(b.s, t);
    let sunI = lerp(a.i, b.i, t); const amb = lerp(a.a, b.a, t), d = this.dark;
    const grey = (c, k) => { const l = c.r * 0.3 + c.g * 0.55 + c.b * 0.15; c.lerp(new THREE.Color(l * 0.86, l * 0.93, l), k); };
    grey(zen, d * 0.85); grey(hor, d * 0.8); zen.multiplyScalar(1 - d * 0.1); hor.multiplyScalar(1 - d * 0.42); sunI *= 1 - d * 0.86;
    const night = 1 - smooth(5.4, 6.8, h) + smooth(18.9, 20.4, h); U.uNight.value = Math.max(clamp(night, 0, 1), d * 0.35);
    // The sun arcs over the sea to the south; at night the same light becomes the moon.
    const day = (h - 5.6) / (19.8 - 5.6), isDay = day > -0.012 && day < 1.012, el = Math.sin(clamp(day, 0, 1) * Math.PI);
    const az = lerp(-1.75, 1.75, clamp(day, 0, 1)), sd = u.uSun.value.set(-Math.sin(az) * -1, Math.max(0.035, el * 1.05), Math.cos(az) * 0.75 + 0.18).normalize(); sd.x *= -1;
    const dir = isDay ? sd : u.uMoonDir.value; const fade = isDay ? smooth(-0.012, 0.03, day) * smooth(1.012, 0.97, day) : 1;
    U.uSunDir.value.copy(sd); U.uSunCol.value.copy(sc).multiplyScalar(sunI * 0.11 * (isDay ? 1 : 0));
    this.sun.position.copy(this.steady(dir, isDay ? 1 : 0, dt)).multiplyScalar(100); this.sun.color.copy(isDay ? sc : new THREE.Color(0x8fb0e8)); this.sun.intensity = isDay ? sunI * fade : 1.35 * (1 - d * 0.55);
    if (this.flash > 0) { this.flash -= dt * 4; this.sun.intensity += Math.max(0, this.flash) * 3; }
    this.hemi.color.copy(zen).lerp(hor, 0.7); { const c = this.hemi.color, l = c.r * 0.3 + c.g * 0.55 + c.b * 0.15; c.lerp(new THREE.Color(l * 1.04, l, l * 0.97), 0.6); } this.hemi.groundColor.copy(hor).multiplyScalar(0.32); this.hemi.intensity = amb * 0.85 * (1 + 2.4 * U.uNight.value); // town light bounced off the sky, so moon shadows are dark but never black
    this.scene.environmentIntensity = amb * 1.15; U.uSkyL.value.copy(this.hemi.color).multiplyScalar(amb * 0.8 + sunI * 0.03 * (isDay ? 1 : 0));
    U.uFogCol.value.copy(hor).lerp(zen, 0.22).multiplyScalar(lerp(0.92, 0.75, U.uNight.value)); U.uFogSun.value.copy(hor).lerp(sc, 0.45).multiplyScalar(isDay ? 1 : 0.9);
    U.uFogDen.value = lerp(0.00062, 0.0024, clamp(this.rain * 0.8 + d * 0.25, 0, 1)); U.uWet.value = this.wet; U.uRain.value = this.rain;
    u.uNightK.value = clamp(night, 0, 1); u.uCloud.value = this.cloud; u.uDark.value = d; this.exposure = lerp(a.e, b.e, t) * lerp(1, 1.15, d) * 1.5;
    U.uLampK.value = 0.8 / this.exposure; u.uT.value += dt; this.mesh.visible = true;
    // light bounced off the sky: redone only once it would look different
    this.envTimer -= dt; if (this.lastEnvHour < -9 || this.envTimer <= 0) { const now = [zen.r, zen.g, zen.b, hor.r, hor.g, hor.b, sc.r * sunI * 0.06, sc.g * sunI * 0.06, this.cloud * 0.6 + d * 0.4]; let diff = 0; now.forEach((q, k) => (diff += Math.abs(q - this.env0[k]))); if (this.lastEnvHour < -9 || diff > 0.05) { this.env0.set(now); this.bakeEnvironment(); } else this.envTimer = 1; }
  }
  /** Shadows only creep while the picture is moving anyway. Stand still and they stand still, until they are clearly behind the clock. */
  steady(dir, kind, dt) {
    const s = this.shown, c = this.viewer, ang = s.angleTo(dir); if (kind !== this.shownKind || ang > 0.14 || dt === 0) { this.shownKind = kind; return s.copy(dir); } if (ang < 1e-5) return s;
    let stir = 0; if (c) { const o = this.seen; stir = Math.min(1, (o.p.distanceTo(c.position) / Math.max(dt, 1e-3)) * 0.35 + (o.q.angleTo(c.quaternion) / Math.max(dt, 1e-3)) * 1.2); o.p.copy(c.position); o.q.copy(c.quaternion); } const rate = 0.012 * stir + (ang > 0.05 ? 0.004 : 0); if (rate > 0) s.lerp(dir, Math.min(1, (rate * dt) / ang)).normalize(); return s;
  }
  bakeEnvironment() {
    this.uniforms.uEnv.value = 1; const old = this.envRT;
    this.envRT = this.pmrem.fromScene(this.envScene, 0, 0.1, 200, { size: 128 }); this.uniforms.uEnv.value = 0;
    this.scene.environment = this.envRT.texture; old?.dispose(); this.lastEnvHour = this.hour; this.envTimer = 6;
  }
}

// Every material in the game shares one set of world uniforms (sun, fog, wetness, street-light map)
// so the city, cars and people all sit in the same light.
import * as THREE from 'three';
import { TERRAIN_GLSL } from '../world/layout.js';
import { L } from './textures.js';

const blank = (r, g, b, a) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1); t.needsUpdate = true; return t; };
export const MAP_SIZE = 2048;            // metres covered by the world light map
export const MAP_ORIGIN = [-1024, -1024 - 60];

export const U = {
  uTime: { value: 0 }, uNight: { value: 0 }, uWet: { value: 0 }, uRain: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3) }, uSunCol: { value: new THREE.Color(1, 1, 1) },
  uFogCol: { value: new THREE.Color(0.6, 0.7, 0.8) }, uFogSun: { value: new THREE.Color(1, 0.8, 0.6) }, uFogDen: { value: 0.0011 },
  uLightMap: { value: blank(0, 0, 0, 255) }, uAoMap: { value: blank(255, 255, 255, 255) },
  uAlbedo: { value: null }, uSurface: { value: null }, uNoise: { value: null }, uLamp: { value: 1.7 }, uFill: { value: 0.1 },
};

const VARY = /* glsl */`varying vec3 vWPos;`;
const WORLD_VERT = /* glsl */`
{ vec4 wp4 = vec4(transformed,1.);
#ifdef USE_INSTANCING
wp4 = instanceMatrix*wp4;
#endif
vWPos = (modelMatrix*wp4).xyz; }`;

const COMMON = /* glsl */`
varying vec3 vWPos;
uniform float uTime,uNight,uWet,uRain,uFogDen,uLamp,uFill; uniform vec3 uSunDir,uSunCol,uFogCol,uFogSun;
uniform sampler2D uLightMap,uAoMap,uNoise;
${TERRAIN_GLSL}
vec2 mapUV(vec2 p){ return (p-vec2(${MAP_ORIGIN[0].toFixed(1)},${MAP_ORIGIN[1].toFixed(1)}))/${MAP_SIZE.toFixed(1)}; }
/* Street-light colour reaching a point: a baked top-down map faded with height above ground. */
vec3 lampLight(vec3 p){ float h = p.y - terrainH(p.xz); float f = h<4.5 ? 1. : exp(-(h-4.5)*.42); vec3 c = texture2D(uLightMap,mapUV(p.xz)).rgb; return c*c*f*uNight*uLamp; }
vec3 applyFog(vec3 col, vec3 wp){
  vec3 d = wp-cameraPosition; float dist=length(d); vec3 v=d/dist;
  float hf = exp(-max(0.,min(wp.y,cameraPosition.y)-4.)*.012);
  float f = 1.-exp(-pow(dist*uFogDen,1.35)*hf);
  float s = pow(max(dot(v,uSunDir),0.),6.);
  return mix(col, mix(uFogCol,uFogSun,s*.75), clamp(f,0.,1.));
}`;

/**
 * Adds world lighting to any built-in lit material.
 * opts.wet: how strongly rain darkens and polishes upward faces. opts.frag / opts.vert: extra patches.
 */
export function enhance(mat, opts = {}) {
  const wet = opts.wet ?? 0.5, key = 'eu' + (opts.key || '') + wet;
  mat.onBeforeCompile = (sh) => {
    for (const k in U) sh.uniforms[k] = U[k];
    if (opts.uniforms) Object.assign(sh.uniforms, opts.uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VARY + (opts.vertPars || ''))
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (opts.vert || ''))
      .replace('#include <project_vertex>', WORLD_VERT + '\n#include <project_vertex>');
    let f = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + COMMON + (opts.fragPars || ''));
    if (opts.map) f = f.replace('#include <map_fragment>', opts.map);
    if (opts.color) f = f.replace('#include <color_fragment>', opts.color);
    if (opts.rough) f = f.replace('#include <roughnessmap_fragment>', opts.rough);
    if (opts.metal) f = f.replace('#include <metalnessmap_fragment>', opts.metal);
    if (opts.normal) f = f.replace('#include <normal_fragment_maps>', opts.normal);
    f = f.replace('#include <emissivemap_fragment>', /* glsl */`
      vec3 wN = inverseTransformDirection(normal, viewMatrix);
      float wetUp = uWet*${wet.toFixed(2)}*smoothstep(.35,.95,wN.y);
      ${opts.wetFrag || ''}
      diffuseColor.rgb *= 1.-.42*wetUp; roughnessFactor = mix(roughnessFactor, min(roughnessFactor,.16), wetUp);
      vec3 lampC = lampLight(vWPos);
      totalEmissiveRadiance += diffuseColor.rgb*lampC*(.55+.45*max(wN.y,.25));
      ${opts.emissive || ''}`);
    f = f.replace('#include <fog_fragment>', 'gl_FragColor.rgb = applyFog(gl_FragColor.rgb, vWPos);');
    f = f.replace('#include <opaque_fragment>', (opts.end || '') + '\noutgoingLight = min(max(outgoingLight, vec3(0.)), vec3(48.));\n#include <opaque_fragment>');
    sh.fragmentShader = f; mat.userData.shader = sh;
  };
  mat.customProgramCacheKey = () => key; mat.fog = false;
  return mat;
}

/** The one material that draws the whole static city from the texture arrays. */
export function worldMaterial({ offset = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 1 });
  if (offset) { m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -4; }
  return enhance(m, {
    key: 'world', wet: 1,
    vertPars: /* glsl */`attribute vec4 aTint; attribute vec2 aMeta; attribute vec2 aUv; varying vec4 vTint; varying vec2 vUv2; flat varying vec2 vMeta;`,
    vert: 'vTint=aTint; vMeta=aMeta; vUv2=aUv;',
    fragPars: /* glsl */`
      precision highp sampler2DArray; uniform sampler2DArray uAlbedo,uSurface; varying vec4 vTint; varying vec2 vUv2; flat varying vec2 vMeta;
      float gSeed, gGlass, gAo; vec4 gSurf; vec2 gUv; mat3 gTbn; float gPuddle;
      mat3 cotangent(vec3 N, vec3 p, vec2 uv){ vec3 a=dFdx(p),b=dFdy(p); vec2 c=dFdx(uv),d=dFdy(uv); vec3 x=cross(b,N),y=cross(N,a); vec3 T=x*c.x+y*d.x, B=x*c.y+y*d.y; float i=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-12)); return mat3(T*i,B*i,N); }`,
    map: /* glsl */`
      float lay = floor(vMeta.x+.5); gSeed = vMeta.y; gUv = vUv2;
      vec3 vpos = -vViewPosition; gTbn = cotangent(normalize(vNormal), vpos, gUv);
      vec2 gdx=dFdx(vUv2), gdy=dFdy(vUv2); gSurf = texture(uSurface, vec3(gUv,lay));
      if(gSurf.a>.3 && length(vpos)<70. && (lay<${L.signs0}.-.5||lay>${L.clock}.+.5)){ // push window glass back into the wall
        vec3 vt = normalize(vpos)*gTbn; gUv += clamp(vt.xy/max(abs(vt.z),.25),-1.5,1.5)*.028*step(.5,gSurf.a);
        gSurf = textureGrad(uSurface, vec3(gUv,lay), gdx, gdy); }
      vec4 alb = textureGrad(uAlbedo, vec3(gUv,lay), gdx, gdy); gGlass = gSurf.a;
      vec2 wn = vWPos.xz*.013 + vWPos.y*.021; float mac = texture2D(uNoise,wn).r*.6+texture2D(uNoise,wn*4.7).g*.4;
      gAo = vTint.a; diffuseColor.rgb = alb.rgb*mix(vec3(1.), vTint.rgb*1.0, alb.a)*(.8+.42*mac);`,
    color: '',
    rough: 'float roughnessFactor = mix(gSurf.b, gSurf.b*.55+.02, 0.);',
    metal: `float metalnessFactor = gGlass>.95 && floor(vMeta.x+.5)==${L.curtain}. ? .55 : 0.;`,
    normal: /* glsl */`{ vec3 n = gSurf.rgb*2.-1.; n.z = sqrt(max(0.,1.-dot(n.xy,n.xy))); float fade = 1./(1.+length(vViewPosition)*.02); normal = normalize(gTbn*vec3(n.xy*fade,n.z)); }`,
    wetFrag: /* glsl */`
      float nrmUp = smoothstep(.93,.995,inverseTransformDirection(normalize(vNormal),viewMatrix).y);
      gPuddle = nrmUp*smoothstep(.5,.72,texture2D(uNoise,vWPos.xz*.021).b*.72+(1.-gSurf.b)*.1+uWet*.24-.1)*uWet;
      if(gPuddle>.001){ // rain rings, flat mirror surface
        vec2 rp = vWPos.xz*3.2, id=floor(rp), fr=fract(rp)-.5; float h=fract(sin(dot(id,vec2(12.98,78.23)))*43758.5), t=fract(uTime*1.3+h), d=length(fr+vec2(h-.5,fract(h*7.)-.5)*.5);
        float ring = sin((d-t*.5)*42.)*smoothstep(.12,0.,abs(d-t*.5))*(1.-t)*uRain; vec3 up = normalize((viewMatrix*vec4(ring*fr.x*.7,1.,ring*fr.y*.7,0.)).xyz);
        normal = normalize(mix(normal,up,gPuddle)); roughnessFactor = mix(roughnessFactor,.035,gPuddle); diffuseColor.rgb*=1.-.35*gPuddle; }`,
    emissive: /* glsl */`
      { float ao = texture2D(uAoMap,mapUV(vWPos.xz)).r; float up = step(.5,wN.y); float hh = vWPos.y-terrainH(vWPos.xz); gAo *= mix(1., ao, up*smoothstep(5.,0.,hh)); }
      float lay2 = floor(vMeta.x+.5);
      // Lit windows: each pane has a seed; more switch on as night falls.
      if(gGlass>.4){ float s=fract(gSeed*7.13); bool sign = lay2>=${L.signs0}.-.5&&lay2<${L.signs3}.+.5; bool shop=(lay2>=${L.shopA}.-.5&&lay2<${L.shopC}.+.5)||lay2==${L.pubfront}.;
        float on = sign ? 1. : shop ? step(.12,gSeed) : step(gSeed, uNight*.46);
        vec3 warm = mix(vec3(1.,.62,.3), mix(vec3(1.,.85,.62),vec3(.62,.82,1.),step(.82,s)), s);
        float k = sign ? 2.4*uNight+.12 : shop ? 1.5*uNight : (lay2==${L.curtain}.?.8:1.15)*uNight;
        vec2 cu=fract(vUv2); float room = sign ? 1. : mix(.30,1.15,smoothstep(.05,.85,cu.y))*mix(.65,1.1,smoothstep(.75,.0,abs(cu.x-.35-.3*s)));
        totalEmissiveRadiance += on*k*(sign ? alb.rgb*1.1+.10 : alb.rgb*1.9+.055)*warm*room*smoothstep(.4,.62,gGlass); }
      // Long wet-road reflections of the street lights.
      if(wetUp>.02){ vec3 V=normalize(vWPos-cameraPosition), R=reflect(V,normalize(mix(vec3(0.,1.,0.),wN,.35))); vec3 acc=vec3(0.); vec2 dir=normalize(R.xz+1e-4); float el=max(R.y,.04);
        for(int i=0;i<7;i++){ float hgt=1.2+float(i)*1.05, t=min(hgt/el,46.); vec3 c=texture2D(uLightMap,mapUV(vWPos.xz+R.xz*t)).rgb; acc+=c*c*c*c; }
        float fres=.05+.95*pow(1.-max(dot(-V,wN),0.),4.); totalEmissiveRadiance += acc*.30*fres*uNight*wetUp*(1.+gPuddle*1.2); }`,
    end: 'outgoingLight = (outgoingLight-totalEmissiveRadiance)*mix(.35,1.,gAo)*mix(1.,gAo,.55) + totalEmissiveRadiance;',
  });
}

/** Leaves: alpha tested, two sided, gently swaying. */
export function foliageMaterial(tex) {
  const m = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.85, vertexColors: true });
  return enhance(m, {
    key: 'leaf', wet: 0.3, vertPars: 'uniform float uTime,uRain;',
    vert: 'float sw = sin(uTime*1.7+position.x*.35+position.z*.31)*.05+sin(uTime*3.9+position.x*1.7)*.02; transformed.xz += sw*(1.+uRain*1.6)*smoothstep(1.,4.,uv.y+2.);',
    emissive: 'totalEmissiveRadiance *= .45; totalEmissiveRadiance += diffuseColor.rgb*uSunCol*pow(max(dot(normalize(vWPos-cameraPosition),uSunDir),0.),3.)*.22;',
  });
}

/** Plain lit material for props, tinted by vertex colour. aGlow vertices shine at night. */
export function propMaterial(params = {}, key = '') {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.2, vertexColors: true, ...params });
  return enhance(m, { key: 'prop' + key, wet: 0.6 });
}

/** Car body: one material per vehicle so paint and lights can differ while the shader is shared. */
export function carMaterial(paint) {
  const u = { uPaint: { value: new THREE.Color(paint) }, uLightsA: { value: new THREE.Vector4() }, uLightsB: { value: new THREE.Vector4() }, uDirt: { value: 0.15 }, uBurnt: { value: 0 } };
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.5, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.15 });
  enhance(m, {
    key: 'car', wet: 0.4, uniforms: u,
    vertPars: 'attribute vec4 aSurf; attribute vec4 aCol; varying vec4 vSurf; varying vec3 vCol; varying vec3 vLocal;',
    vert: 'vSurf=aSurf; vCol=aCol.rgb*aCol.rgb; vLocal=position;',
    fragPars: 'varying vec4 vSurf; varying vec3 vCol; varying vec3 vLocal; uniform vec3 uPaint; uniform vec4 uLightsA,uLightsB; uniform float uDirt,uBurnt; float gCoat;',
    // aSurf = roughness, metalness, paint amount, light id / 16
    map: `vec3 cc = mix(vCol, uPaint, vSurf.z); gCoat = vSurf.z; float dirt = uDirt*smoothstep(.75,.2,vLocal.y)*(.4+texture2D(uNoise,vLocal.zy*.6).r);
      cc = mix(cc, vec3(.22,.18,.13), clamp(dirt,0.,.6)*step(vSurf.w,.01)); cc = mix(cc, vec3(.015), uBurnt); diffuseColor.rgb = cc;`,
    color: '', rough: 'float roughnessFactor = mix(vSurf.x, .95, max(uBurnt,clamp(dirt,0.,.5)));', metal: 'float metalnessFactor = vSurf.y*(1.-uBurnt);',
    emissive: `int id = int(vSurf.w*16.+.5); if(id>0){ float k = id==1?uLightsA.x: id==2?uLightsA.y: id==3?uLightsA.z: id==4?uLightsA.w: id==5?uLightsB.x: id==6?uLightsB.y: id==7?uLightsB.z: id==8?uLightsB.w: uNight; vec3 lc = id==1?vec3(1.,.95,.82): id==2?vec3(1.,.04,.02): (id==3||id==4)?vec3(1.,.42,.02): id==5?vec3(1.): (id==6||id==7)?vec3(.05,.22,1.): vec3(1.,.72,.2); totalEmissiveRadiance += lc*k*3.2*(1.-uBurnt); }`,
    end: 'outgoingLight = outgoingLight;',
  });
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => { base(sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= gCoat*(1.-uBurnt)*(1.-clamp(dirt*1.5,0.,.8));'); };
  m.userData.u = u; return m;
}

let glassMat = null;
export function carGlassMaterial() {
  if (glassMat) return glassMat;
  const m = new THREE.MeshPhysicalMaterial({ color: 0x0a0f12, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.74, envMapIntensity: 1.9, specularIntensity: 1, depthWrite: false, side: THREE.DoubleSide });
  return (glassMat = enhance(m, { key: 'glass', wet: 0.1, end: 'diffuseColor.a = clamp(diffuseColor.a + pow(1.-abs(dot(normalize(vViewPosition),normal)),3.)*.5,0.,1.);' }));
}

/** Clothes, skin and hair for a person: a palette indexed by the aPart attribute. */
export function personMaterial(palette) {
  const cols = palette.map((c) => new THREE.Color(c)); while (cols.length < 10) cols.push(new THREE.Color(0x333333));
  const u = { uPal: { value: cols }, uFace: { value: palette.face || null }, uHit: { value: 0 }, uHiVis: { value: palette.hivis ? 1 : 0 } };
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0 });
  enhance(m, {
    key: 'person', wet: 0.35, uniforms: u,
    vertPars: 'attribute vec4 aPart; varying vec4 vPart; varying vec3 vBind; varying vec3 vBindN;',
    vert: 'vPart=aPart; vBind=position; vBindN=normal; if(dot(normal,normal)<.01) vNormal=vec3(0.,1.,0.);',
    fragPars: 'varying vec4 vPart; varying vec3 vBind; varying vec3 vBindN; uniform vec3 uPal[10]; uniform sampler2D uFace; uniform float uHit,uHiVis; float gCloth;',
    // aPart = palette index, ambient shade, roughness, face-projection weight
    map: `int pi = int(vPart.x*255.+.5); vec3 pc = uPal[clamp(pi,0,9)]; gCloth = (pi>=2&&pi<=6)?1.:0.;
      if(vPart.w>.5 && vBindN.z>-.1){ vec2 fu=vec2(vBind.x/.21+.5,(vBind.y-1.545)/.27); vec4 ft=texture2D(uFace,fu); float w=smoothstep(-.1,.35,vBindN.z); vec3 fc = ft.a>.5? ft.rgb : pc*ft.rgb*2.; pc = mix(pc,fc,w); }
      float weave = texture2D(uNoise,vBind.xy*9.+vBind.z*7.).r; pc *= mix(1., .82+.36*weave, gCloth);
      if(uHiVis>.5 && pi==2){ float b = step(.5,smoothstep(.028,.02,abs(vBind.y-1.12))+smoothstep(.028,.02,abs(vBind.y-1.27))); pc = mix(pc, vec3(.85,.87,.88), b); }
      diffuseColor.rgb = pc*vPart.y;`,
    color: '', rough: 'float roughnessFactor = vPart.z;', metal: 'float metalnessFactor = 0.;',
    emissive: 'totalEmissiveRadiance += vec3(.22,.01,.005)*uHit + diffuseColor.rgb*uFill*(.35+.65*max(dot(normal,normalize(vViewPosition)),0.)); if(gCloth<.5) totalEmissiveRadiance += diffuseColor.rgb*vec3(.10,.03,.02)*(1.-uNight*.8);',
  });
  m.userData.u = u; return m;
}

// Every material in the game shares one set of world uniforms (sun, fog, wetness, street-light map)
// so the city, cars and people all sit in the same light.
import * as THREE from 'three';
import { TERRAIN_GLSL } from '../world/layout.js';
import { L } from './textures.js';
import { FACADE_GLSL } from './facade.js';

const blank = (r, g, b, a) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1); t.needsUpdate = true; return t; };
export const MAP_SIZE = [4096, 2048];    // metres covered by the world light map, east-west and north-south
export const MAP_ORIGIN = [-1024, -1024 - 60];

export const U = {
  uTime: { value: 0 }, uNight: { value: 0 }, uWet: { value: 0 }, uRain: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3) }, uSunCol: { value: new THREE.Color(1, 1, 1) },
  uFogCol: { value: new THREE.Color(0.6, 0.7, 0.8) }, uFogSun: { value: new THREE.Color(1, 0.8, 0.6) }, uFogDen: { value: 0.0011 },
  uLightMap: { value: blank(0, 0, 0, 255) }, uAoMap: { value: blank(255, 255, 255, 255) },
  uAlbedo: { value: null }, uSurface: { value: null }, uNoise: { value: null }, uLamp: { value: 1.7 }, uFill: { value: 0.1 }, uSkyL: { value: new THREE.Color(0.3, 0.32, 0.36) }, uShopSigns: { value: null }, uRooms: { value: null }, uLampK: { value: 0.6 },
  uInA: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 1, 0)) }, uInB: { value: Array.from({ length: 6 }, () => new THREE.Vector4(-1, -1, 0, 0)) }, uInC: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) }, uCut: { value: 0.12 },
  uScarN: { value: 0 }, uScarA: { value: Array.from({ length: 14 }, () => new THREE.Vector4()) }, uScarB: { value: Array.from({ length: 14 }, () => new THREE.Vector4()) }, uScarC: { value: Array.from({ length: 14 }, () => new THREE.Vector4()) },
};

const VARY = /* glsl */`varying vec3 vWPos;`;
const WORLD_VERT = /* glsl */`
{ vec4 wp4 = vec4(transformed,1.);
#ifdef USE_INSTANCING
wp4 = instanceMatrix*wp4;
#endif
vWPos = (modelMatrix*wp4).xyz; }`;

/** For people and what they carry: how much of a room they stand in, and its light. Six rooms at a time. */
const INDOOR_VERT = /* glsl */`
{ vIn = vec4(0.); for(int i=0;i<6;i++){ vec4 a=uInA[i], b=uInB[i]; vec2 d=vWPos.xz-a.xy; vec2 l=abs(vec2(d.x*a.z-d.y*a.w, d.x*a.w+d.y*a.z)); if(l.x<b.x && l.y<b.y && vWPos.y>b.z && vWPos.y<b.w){ vIn=vec4(uInC[i].rgb*uLampK + uSkyL*uInC[i].w*.5, 1.); break; } } }`;
const INDOOR_PARS = 'varying vec4 vIn; uniform vec4 uInA[6],uInB[6],uInC[6]; uniform float uLampK; uniform vec3 uSkyL;';

const COMMON = /* glsl */`
varying vec3 vWPos;
uniform float uTime,uNight,uWet,uRain,uFogDen,uLamp,uFill; uniform vec3 uSunDir,uSunCol,uFogCol,uFogSun,uSkyL;
uniform sampler2D uLightMap,uAoMap,uNoise;
${TERRAIN_GLSL}
vec2 mapUV(vec2 p){ return (p-vec2(${MAP_ORIGIN[0].toFixed(1)},${MAP_ORIGIN[1].toFixed(1)}))/vec2(${MAP_SIZE[0].toFixed(1)},${MAP_SIZE[1].toFixed(1)}); }
/* Street-light colour reaching a point: a baked top-down map faded with height above ground. */
vec3 lampLight(vec3 p){ float h = p.y - terrainH(p.xz); if(p.x>748. && p.x<1330. && abs(p.z)<70.) h = max(0., p.y-20.); /* on the bridge the lamps stand on the deck, not the sea bed */ float f = h<4.5 ? 1. : exp(-(h-4.5)*.42); vec3 c = texture2D(uLightMap,mapUV(p.xz)).rgb; c = c*c+c*.09; bool hall = p.x>1934.5 && p.x<2085.5 && p.z>527.4 && p.z<562.6 && p.y<18.; float n = hall ? max(uNight,.42) : uNight; /* the airport terminal is lit all day */ vec3 o = c/(1.+c*.3)*f*n; if(hall) o += vec3(1.,.84,.62)*(.12+.32*uNight); return o*uLamp; }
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
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VARY + (opts.indoor ? INDOOR_PARS : '') + (opts.vertPars || ''))
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (opts.vert || ''))
      .replace('#include <project_vertex>', WORLD_VERT + (opts.indoor ? INDOOR_VERT : '') + '\n#include <project_vertex>');
    let f = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + COMMON + (opts.indoor ? 'varying vec4 vIn;' : '') + (opts.fragPars || ''));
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
      ${opts.room ? '' : `vec3 lampC = lampLight(vWPos)${opts.indoor ? '*(1.-vIn.w)' : ''};
      totalEmissiveRadiance += diffuseColor.rgb*lampC*(.55+.45*max(wN.y,.25));`}
      ${opts.indoor ? 'totalEmissiveRadiance += diffuseColor.rgb*vIn.rgb*(.62+.38*wN.y);' : ''}
      ${opts.emissive || ''}`);
    if (opts.indoor) f = f.replace('#include <aomap_fragment>', '#include <aomap_fragment>\n reflectedLight.indirectDiffuse *= 1.-.9*vIn.w; reflectedLight.indirectSpecular *= 1.-.8*vIn.w;');
    f = f.replace('#include <fog_fragment>', 'gl_FragColor.rgb = applyFog(gl_FragColor.rgb, vWPos);');
    f = f.replace('#include <opaque_fragment>', (opts.end || '') + '\noutgoingLight = min(max(outgoingLight, vec3(0.)), vec3(48.));\n#include <opaque_fragment>');
    sh.fragmentShader = f; mat.userData.shader = sh;
  };
  mat.customProgramCacheKey = () => key; mat.fog = false;
  return mat;
}

/** A star of cracks around a point: x = how much of this pixel is crack, yz = tilt of the shard, w = crushed white middle. */
const STAR = /* glsl */`
  float h1(float n){ return fract(sin(n*127.1)*43758.5453); }
  vec4 star(vec2 q, float R, float sd, float px){
    float r=length(q); if(r>R*1.25) return vec4(0.); float a=atan(q.y,q.x)+3.14159265, N=floor(9.+6.*h1(sd)), s=a/6.2831853*N, id=floor(s), f=s-id; float line=0.;
    // spokes that wander a little, each its own length
    for(int k=0;k<2;k++){ float j=mod(id+float(k),N), off=(h1(j+sd*3.1)-.5)*.7, wob=(sin(r*(26.+20.*h1(j+sd))+j*3.)*.012*smoothstep(0.,.12,r)+sin(r*7.+j)*.03)*min(1.,.16/r); float d=abs(f-float(k)-off*(k==0?1.:1.)-wob)*6.2831853/N*r, len=R*(.35+.9*h1(j*1.7+sd*5.)); float w=max(.0011,px*.55); line=max(line,smoothstep(w*2.,w*.4,d)*step(r,len)*min(1.,.0028/w+.25)); }
    // rings broken into straight pieces from spoke to spoke
    float ca=cos((f-.5)*6.2831853/N), rr=r*ca*(1.+.10*(h1(id+sd*7.)-.5)), g=log2(max(rr,.004)/.022)*1.25, gi=floor(g+.5), rad=.022*exp2(gi/1.25), keep=step(.38+.09*gi,h1(id*3.7+gi*11.+sd)); { float w=max(.0009,px*.5); line=max(line,smoothstep(w*2.,w*.4,abs(rr-rad))*keep*step(rad,R*.62)*min(1.,.0024/w+.2)); }
    float cell=id*7.+floor(g); vec2 t=vec2(h1(cell+sd),h1(cell*1.3+sd*2.))-.5; float crush=smoothstep(.055+.05*R,.012,r*(1.+.5*(h1(floor(a*9.)+sd)-.5)));
    return vec4(line, t*smoothstep(R,R*.2,r), crush); }`;
/** Marks left on walls by crashes: cracks, broken faces, tyre and paint scrapes, dents in tin. Worked out where the wall is, so they wrap round sills and frames. */
const SCARS = STAR + /* glsl */`
  uniform int uScarN; uniform vec4 uScarA[14],uScarB[14],uScarC[14]; vec3 gScN;
  float sH(float n){ return fract(sin(n*127.1)*43758.5453); }
  void scars(float lay, vec3 N, inout vec3 col){
    gScN=vec3(0.); if(uScarN<1) return; vec3 wx=dFdx(vWPos), wy=dFdy(vWPos); float px=length(vViewPosition)*.0012;
    bool tin = lay==${L.corrugated}.||lay==${L.metal}.||lay==${L.container}.||lay==${L.garage}.||lay==${L.shutter}.||lay==${L.rust}.||lay==${L.indwin}.||lay==68.;
    for(int i=0;i<uScarN;i++){ vec4 a=uScarA[i], b=uScarB[i], c=uScarC[i]; vec3 n=vec3(b.x,0.,b.y), d=vWPos-a.xyz; float reach=a.w*1.5+b.z*.5; if(dot(d,d)>reach*reach||dot(N,n)<.3||abs(dot(d,n))>.75) continue;
      vec3 X=vec3(n.z,0.,-n.x); vec2 q0=vec2(dot(d,X),d.y), q=vec2(sign(q0.x)*max(abs(q0.x)-b.z*.5,0.),q0.y); float R=a.w, k=b.w, r=length(q*vec2(1.,1.15))+1e-4; vec2 u=q0+c.w*vec2(1.7,.9), gx=vec2(dot(wx,X),wx.y), gy=vec2(dot(wy,X),wy.y), o=q/r;
      const mat2 M2=mat2(1.36,1.02,-1.02,1.36), M3=mat2(2.6,-5.2,5.2,2.6); vec4 n1=textureGrad(uNoise,u*.31,gx*.31,gy*.31), n2=textureGrad(uNoise,M2*u,M2*gx,M2*gy), n3=textureGrad(uNoise,M3*u,M3*gx,M3*gy);
      float nn=clamp((n1.r*.45+n2.g*.55-.5)*2.2+.5,0.,1.), st=textureGrad(uNoise,vec2(u.x*.21,u.y*4.7),vec2(gx.x*.21,gx.y*4.7),vec2(gy.x*.21,gy.y*4.7)).r*.55+textureGrad(uNoise,vec2(u.x*.5,u.y*17.),vec2(gx.x*.5,gx.y*17.),vec2(gy.x*.5,gy.y*17.)).g*.45;
      float band=smoothstep(R*1.05,R*.35,length(q*vec2(.8,3.2))), scr=smoothstep(.60-.05*k,.68-.05*k,st*.78+band*.10+n1.b*.12)*band; vec3 cc=col;
      if(gGlass>.25){ // plate glass: a jagged hole and long cracks running out of it
        float hr=R*(.14+.34*k), a0=(atan(q0.y,q0.x)+3.14159265)*2.2281692, ia=floor(a0), ib=mod(ia+1.,14.); vec2 da=vec2(ia,ia+1.)/2.2281692-3.14159265, ra=hr*vec2(mod(ia,2.)<.5?.55+.35*sH(ia+c.w):1.+.55*sH(ia+c.w), mod(ib,2.)<.5?.55+.35*sH(ib+c.w):1.+.55*sH(ib+c.w)), pa=vec2(cos(da.x),sin(da.x))*ra.x, pe=vec2(cos(da.y),sin(da.y))*ra.y-pa; float he=(pe.x*(q0.y-pa.y)-pe.y*(q0.x-pa.x))/length(pe), hole=smoothstep(0.,.006+px,he)*step(.3,k); vec4 st=star(q0,R*1.3,c.w,px); float ln=max(st.x,smoothstep(.022,.0,abs(he))*step(.3,k)); cc=mix(cc,vec3(.62,.68,.68),max(ln*.75,st.w*.5)*(1.-hole)); gScN+=(X*st.y+vec3(0.,1.,0.)*st.z)*.22*(1.-hole); cc*=1.-.5*hole; gGlass*=1.-max(hole,ln*.7); gEm*=1.-hole; gRgh=mix(gRgh,.5,ln); col=cc; continue; }
      cc*=1.-(.18+.3*k)*smoothstep(R*1.25,R*.2,r)*(.35+.65*nn);
      if(tin){ // pushed in like a drum skin, creased across the ribs
        float w=R*.62, g=exp(-r*r/(w*w))*k; gScN-=(X*o.x+vec3(0.,1.,0.)*o.y)*(r/w)*g*1.5; vec2 cz=(n2.rg-.5)*g*2.2; gScN+=X*cz.x+vec3(0.,1.,0.)*cz.y; float bare=smoothstep(.62,.70,st+.12*k)*band; cc=mix(cc,vec3(.42,.42,.41),bare*.8); gRgh=mix(gRgh,.4,bare); cc=mix(cc,vec3(.23,.10,.045),smoothstep(.6,.75,n2.b+.2*g)*g*.35);
      } else {
        float cr=0., ang=atan(q.y,q.x)+(n2.r-.5)*.8*smoothstep(0.,.5,r)+(n1.g-.5)*1.5*r; if(k>.12) for(int j=0;j<7;j++){ float h=sH(c.w+float(j)*3.1), da=abs(mod(ang-(float(j)+h*.8)*.8976+3.14159,6.28318)-3.14159), len=R*(.5+.95*sH(h*9.+c.w))*(.35+.65*k); if(da<1.) { float w=.0095*k*(1.-r/len)+.0012, e=w+px*.6; cr=max(cr,smoothstep(e*1.6,e*.3,da*r)*step(r,len)*min(1.,w*3./e)); } }
        // one ragged patch where the face has come away, and a few flakes round it
        float e=R*(.06+.27*k)+R*.42*(n1.r-.5)*1.7+(n2.g-.5)*.17+(n3.g-.5)*.03-r, fl=(n2.b-.69+.03*k)*.4-max(0.,r-R*.55)*.16; e=max(e,min(fl,.012)); float chip=smoothstep(0.,.008+px,e)*step(.2,k), lip=smoothstep(.035,.0,abs(e-.01))*step(.2,k), deep=smoothstep(.05,.22,e)*k;
        vec3 raw=mix(vec3(.42,.365,.31),cc*1.5+.03,.6)*(.86+.28*n3.r)*(.88+.24*n2.b); cc=mix(cc,raw,chip); cc*=1.-.45*deep*smoothstep(.62,.38,n1.g*.6+n2.r*.4); cc*=1.-.82*cr*(1.-chip*.5); cc=mix(cc,mix(cc,vec3(.55,.52,.47),.55),smoothstep(R*1.2,R*.4,r)*(1.-chip)*.35*k*n1.b*1.6);
        gRgh=mix(gRgh,.96,max(chip,.4*k*band)); gGlass*=1.-chip; gScN-=(X*o.x+vec3(0.,1.,0.)*o.y)*lip*.85; gScN+=(X*(n3.r-.5)+vec3(0.,1.,0.)*(n3.b-.5))*chip*.75+(X*(n2.r-.5)+vec3(0.,1.,0.)*(n2.b-.5))*deep*.8;
      }
      cc=mix(cc,mix(vec3(.035),c.rgb,smoothstep(.47,.6,n1.b+.1*n2.r)*.8),scr*(tin?.5:.42)*(.45+.55*n2.r)); gRgh=mix(gRgh,.55,scr*.4); col=cc; } }`;

/** The one material that draws the whole static city from the texture arrays. cut: leave out the ground under rooms that are open. */
export function worldMaterial({ offset = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 1, shadowSide: THREE.DoubleSide }); // both faces cast, so no sun creeps in behind a front wall
  if (offset) { m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -4; }
  enhance(m, {
    key: 'world4', wet: 1,
    vertPars: /* glsl */`attribute vec4 aTint; attribute vec4 aMeta; attribute vec2 aUv; varying vec4 vTint; varying vec2 vUv2; flat varying vec4 vMeta;`,
    vert: 'vTint=aTint; vMeta=aMeta; vUv2=aUv;',
    fragPars: /* glsl */`
      precision highp sampler2DArray; uniform sampler2DArray uAlbedo,uSurface; uniform sampler2D uShopSigns; varying vec4 vTint; varying vec2 vUv2; flat varying vec4 vMeta;
      float gSeed, gGlass, gAo, gRgh; vec4 gSurf; vec2 gUv; mat3 gTbn; float gPuddle;
      mat3 cotangent(vec3 N, vec3 p, vec2 uv){ vec3 a=dFdx(p),b=dFdy(p); vec2 c=dFdx(uv),d=dFdy(uv); vec3 x=cross(b,N),y=cross(N,a); vec3 T=x*c.x+y*d.x, B=x*c.y+y*d.y; float i=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-12)); return mat3(T*i,B*i,N); }
      ${STREET} ${FACADE_GLSL} ${SCARS}`,
    map: /* glsl */`
      float lay = floor(vMeta.x+.5); gSeed = vMeta.y/255.; gUv = vUv2; gFac=0.; gEm=vec3(0.); gMetal=0.; gFr=0.;
      if(lay>63.5){ facade(lay, inverseTransformDirection(normalize(vNormal),viewMatrix)); diffuseColor.rgb = gCol; }
      else {
        vec3 vpos = -vViewPosition; gTbn = cotangent(normalize(vNormal), vpos, gUv);
        gSurf = texture(uSurface, vec3(gUv,lay)); vec4 alb = texture(uAlbedo, vec3(gUv,lay)); gGlass = gSurf.a; gRgh = gSurf.b;
        vec2 wn = vWPos.xz*.013 + vWPos.y*.021; float mac = texture2D(uNoise,wn).r*.6+texture2D(uNoise,wn*4.7).g*.4;
        gAo = vTint.a; diffuseColor.rgb = alb.rgb*mix(vec3(1.), vTint.rgb, alb.a)*(.8+.42*mac); if(gGlass>.4) gEm = (alb.rgb*1.9+.055)*vec3(1.,.8,.52)*uNight*1.15*smoothstep(.4,.62,gGlass);
      }
      scars(lay, inverseTransformDirection(normalize(vNormal),viewMatrix), diffuseColor.rgb);`,
    color: '',
    rough: 'float roughnessFactor = gRgh;',
    metal: 'float metalnessFactor = gMetal;',
    normal: /* glsl */`if(gFac>.5) normal = normalize((viewMatrix*vec4(gNw,0.)).xyz); else { vec3 n = gSurf.rgb*2.-1.; n.z = sqrt(max(0.,1.-dot(n.xy,n.xy))); float fade = 1./(1.+length(vViewPosition)*.02); normal = normalize(gTbn*vec3(n.xy*fade,n.z)); }
      if(uScarN>0) normal = normalize(normal+(viewMatrix*vec4(gScN,0.)).xyz);
      { vec3 dn = max(abs(dFdx(normal)),abs(dFdy(normal))); roughnessFactor = min(1.,sqrt(roughnessFactor*roughnessFactor+min(dot(dn,dn)*.3,.2))); }`,
    wetFrag: /* glsl */`
      float nrmUp = smoothstep(.93,.995,inverseTransformDirection(normalize(vNormal),viewMatrix).y);
      gPuddle = nrmUp*smoothstep(.5,.72,texture2D(uNoise,vWPos.xz*.021).b*.72+(1.-gRgh)*.1+uWet*.24-.1)*uWet;
      if(gPuddle>.001){ // rain rings, flat mirror surface
        vec2 rp = vWPos.xz*3.2, id=floor(rp), fr=fract(rp)-.5; float h=fract(sin(dot(id,vec2(12.98,78.23)))*43758.5), t=fract(uTime*1.3+h), d=length(fr+vec2(h-.5,fract(h*7.)-.5)*.5);
        float ring = sin((d-t*.5)*42.)*smoothstep(.12,0.,abs(d-t*.5))*(1.-t)*uRain; vec3 up = normalize((viewMatrix*vec4(ring*fr.x*.7,1.,ring*fr.y*.7,0.)).xyz);
        normal = normalize(mix(normal,up,gPuddle)); roughnessFactor = mix(roughnessFactor,.035,gPuddle); diffuseColor.rgb*=1.-.35*gPuddle; }`,
    emissive: /* glsl */`
      { float ao = texture2D(uAoMap,mapUV(vWPos.xz)).r; float up = step(.5,wN.y); float hh = vWPos.y-terrainH(vWPos.xz); gAo *= mix(1., ao, up*smoothstep(5.,0.,hh)); }
      totalEmissiveRadiance += gEm;
      // Long wet-road reflections of the street lights.
      if(wetUp>.02){ vec3 V=normalize(vWPos-cameraPosition), R=reflect(V,normalize(mix(vec3(0.,1.,0.),wN,.35))); vec3 acc=vec3(0.); vec2 dir=normalize(R.xz+1e-4); float el=max(R.y,.04);
        for(int i=0;i<7;i++){ float hgt=1.2+float(i)*1.05, t=min(hgt/el,46.); vec3 c=texture2D(uLightMap,mapUV(vWPos.xz+R.xz*t)).rgb; acc+=c*c*c*c; }
        float fres=.05+.95*pow(1.-clamp(dot(-V,wN),0.,1.),4.); totalEmissiveRadiance += acc*.30*fres*uNight*wetUp*(1.+gPuddle*1.2); }`,
    end: 'outgoingLight = (outgoingLight-totalEmissiveRadiance)*mix(.35,1.,gAo)*mix(1.,gAo,.55) + totalEmissiveRadiance;',
  });
  const base = m.onBeforeCompile; m.onBeforeCompile = (sh, r) => { base(sh, r); sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n if(aMeta.x>80.5 && aMeta.x<81.5) gl_Position = projectionMatrix*vec4(mvPosition.xyz*.9988,1.);'); sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n if(gFac>.5 && gGlass>.25){ vec3 rw = inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix); radiance = mix(radiance, streetView(rw, radiance, material.roughness), gGlass)*(1.+1.4*gGlass); }'); };
  return m;
}

/** The inside of buildings: lit by its own lamps (worked out beforehand, corner by corner) and by daylight from the windows. */
export function roomMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 1 });
  enhance(m, {
    key: 'room', wet: 0, room: true, vertPars: 'attribute vec4 aTint,aMeta,aLight; attribute vec2 aUv; varying vec4 vTint,vLit; varying vec2 vUv2; flat varying vec2 vMeta;', vert: 'vTint=aTint; vMeta=aMeta.xy; vUv2=aUv; vLit=aLight;',
    fragPars: 'precision highp sampler2DArray; uniform sampler2DArray uRooms; uniform float uLampK; varying vec4 vTint,vLit; varying vec2 vUv2; flat varying vec2 vMeta; float gShine;',
    map: 'vec4 alb = texture(uRooms, vec3(vUv2, floor(vMeta.x+.5))); gShine = vTint.a; diffuseColor.rgb = alb.rgb*vTint.rgb;', color: '', rough: 'float roughnessFactor = mix(.95,.18,gShine);',
    emissive: /* glsl */`{ vec3 lamp = vLit.rgb*vLit.rgb*2.*uLampK, day = uSkyL*vLit.a*vLit.a*1.15; float em = vMeta.y/255.; vec3 V=normalize(cameraPosition-vWPos); float fr = pow(1.-clamp(dot(V,wN),0.,1.),4.); vec3 all = lamp+day;
      totalEmissiveRadiance += diffuseColor.rgb*all*(1.-em) + diffuseColor.rgb*em*uLampK*2.6 + all*gShine*(.035+.4*fr*gShine);
      diffuseColor.rgb *= .82; }`,
  });
  const base = m.onBeforeCompile; m.onBeforeCompile = (sh, r) => { base(sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <aomap_fragment>', '#include <aomap_fragment>\n reflectedLight.indirectDiffuse = vec3(0.); reflectedLight.indirectSpecular *= .06; { float sunIn = smoothstep(.09,.24,vLit.a*vLit.a); reflectedLight.directDiffuse *= sunIn; reflectedLight.directSpecular *= sunIn; }'); }; return m;
}

/** Leaves: alpha tested, two sided, gently swaying. */
const SWAY = 'float sw = sin(uTime*1.7+position.x*.35+position.z*.31)*.05+sin(uTime*3.9+position.x*1.7)*.02; transformed.xz += sw*(1.+uRain*1.6)*smoothstep(1.,4.,uv.y+2.);';
/** Shadow of the leaves: sways exactly as the leaves do, otherwise every tree flickers with false shade. */
export function foliageShadow(tex) {
  const m = new THREE.MeshDepthMaterial({ alphaTest: 0.42, map: tex, side: THREE.DoubleSide }); m.onBeforeCompile = (sh) => { sh.uniforms.uTime = U.uTime; sh.uniforms.uRain = U.uRain; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime,uRain;').replace('#include <begin_vertex>', '#include <begin_vertex>\n' + SWAY); }; m.customProgramCacheKey = () => 'leafshadow'; return m;
}
export function foliageMaterial(tex, soft = false) {
  const m = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.42, alphaToCoverage: soft, side: THREE.DoubleSide, roughness: 0.85, vertexColors: true });
  return enhance(m, {
    key: 'leaf', wet: 0.3, vertPars: 'uniform float uTime,uRain;',
    vert: SWAY,
    emissive: 'totalEmissiveRadiance *= .45; totalEmissiveRadiance += diffuseColor.rgb*uSunCol*pow(max(dot(normalize(vWPos-cameraPosition),uSunDir),0.),3.)*.22;',
  });
}

/** Plain lit material for props, tinted by vertex colour. aGlow vertices shine at night. */
export function propMaterial(params = {}, key = '', far = 0) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.2, vertexColors: true, ...params });
  // things in the distance grow into place instead of popping up
  return enhance(m, far ? { key: 'propfar', wet: 0.6, uniforms: { uFar: { value: far } }, vertPars: 'uniform float uFar;', vert: '\n#ifdef USE_INSTANCING\n transformed *= 1.-smoothstep(uFar*.84,uFar,distance(instanceMatrix[3].xyz,cameraPosition));\n#endif\n' } : { key: 'prop' + key, wet: key === 'cab' ? 0 : 0.6, wetFrag: key === 'cab' ? 'totalEmissiveRadiance *= diffuseColor.rgb*(.7+.3*wN.y);' : '', indoor: key === 'gun' || key === 'pk' || key === 'item' });
}

/** What polished surfaces reflect besides the sky: the street, and rows of buildings that slide past as you move. */
export const STREET = /* glsl */`
  vec3 streetView(vec3 R, vec3 rad, float rough){ // rad: the sky light already found for this direction
    vec2 h = R.xz/max(length(R.xz),1e-3); float el = R.y/max(length(R.xz),.05);
    vec2 q = (vWPos.xz + h*15.)*.021; vec4 n1 = texture2D(uNoise,q*.9); float n2 = texture2D(uNoise,q*3.7+.3).g;
    float top = .16 + .62*smoothstep(.36,.62,n1.r) + .08*step(.5,n2), w = .015 + rough*.9;
    float b = 1.-smoothstep(top-w, top+w, el), g = 1.-smoothstep(-.05-w,.02+w,el);
    vec3 amb = rad*.5 + uFill*.6 + vec3(.004); float face = .5+.5*dot(h,-normalize(uSunDir.xz+1e-4));
    vec3 wall = mix(vec3(.30,.25,.21),vec3(.20,.21,.23),n1.g)*(amb*.62 + uSunCol*.07*face*max(uSunDir.y,0.));
    float pane = smoothstep(.4,.55,fract(el*9.))*smoothstep(.38,.5,fract((h.x*vWPos.z-h.y*vWPos.x)*.12 + atan(h.y,h.x)*7.)); wall *= 1.-.45*pane*(1.-smoothstep(.0,.25,rough)); wall += vec3(1.,.62,.3)*pane*step(.55,n2)*uNight*.09;
    vec3 road = vec3(.105,.105,.11)*(amb*.8 + uSunCol*.16*max(uSunDir.y,0.)); if(uNight>.05){ vec3 at = vec3(h.x,0.,h.y); wall += vec3(.26,.23,.2)*lampLight(vWPos+at*10.)*(1.-smoothstep(.0,.55,el)); road += vec3(.12)*lampLight(vWPos+at*4.); }
    return mix(mix(rad,wall,b*.94), road, g); }`;
const REFLECT = /* glsl */`#include <lights_fragment_maps>
  { vec3 rw = inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix); radiance = streetView(rw, radiance, material.roughness);
  #ifdef USE_CLEARCOAT
    vec3 rc = inverseTransformDirection(reflect(-geometryViewDir, geometryClearcoatNormal), viewMatrix); clearcoatRadiance = streetView(rc, clearcoatRadiance, .0);
  #endif
  }`;
const LAMPS = 'float k = id==1?uLightsA.x: id==2?uLightsA.y: id==3?uLightsA.z: id==4?uLightsA.w: id==5?uLightsB.x: id==6?uLightsB.y: id==7?uLightsB.z: id==8?uLightsB.w: uNight; vec3 lc = id==1?vec3(1.,.95,.82): id==2?vec3(1.,.04,.02): (id==3||id==4)?vec3(1.,.42,.02): id==5?vec3(1.): (id==6||id==7)?vec3(.05,.22,1.): vec3(1.,.72,.2);';
/**
 * A door that stands open is cut out of the bodywork by its outline and drawn again on its hinge (see doors.js).
 * uDoor: x = 1 leaves the door out, -1 draws nothing else; y = which side, 0 for both.
 * uDoorX: height of the window line, how far in the door reaches below it, how that leans towards the roof, and where the mirror starts.
 */
export const DOORS = /* glsl */`uniform vec4 uDoor,uDoorX; uniform vec2 uDoorP[9];
  bool inDoor(vec3 p){ float x = uDoor.y==0. ? abs(p.x) : p.x*uDoor.y; if(x>uDoorX.w) return p.z>uDoorP[0].x-.03 && p.z<uDoorP[0].x+uDoor.z; if(x<uDoorX.y-max(0.,p.y-uDoorX.x)*uDoorX.z) return false;
    for(int i=0;i<9;i++){ vec2 a=uDoorP[i], b=uDoorP[i==8?0:i+1]-a; if(b.x*(p.y-a.y)-b.y*(p.z-a.x)<0.) return false; } return true; }`;
export const doorUniforms = () => ({ uDoor: { value: new THREE.Vector4(0, 0, 9, 0) }, uDoorX: { value: new THREE.Vector4(0, 9, 0, 99) }, uDoorP: { value: Array.from({ length: 9 }, () => new THREE.Vector2()) } });
/**
 * Car body: one material per vehicle so paint and lights can differ while the shader is shared.
 * aSurf = roughness, metalness, paint amount, part / 16. Parts 1-8 are lamps, 9 and 10 plates, 12 the lining,
 * 13-15 the skin, which takes its detail from the painted textures (art).
 */
export function carMaterial(paint, art = null, spec = {}, plateSheet = null, signSheet = null) {
  const c = new THREE.Color(paint), hsl = c.getHSL({}), solid = hsl.l > 0.8 || (hsl.s > 0.6 && Math.random() < 0.4);
  const u = { uPaint: { value: c }, uFlake: { value: solid ? 0 : 1 }, uLightsA: { value: new THREE.Vector4(0, 0, 0, 0) }, uLightsB: { value: new THREE.Vector4(0, 0, 0, 0) }, uDirt: { value: 0.15 }, uBurnt: { value: 0 }, uSigns: { value: signSheet }, uArt: { value: art?.colour || null }, uArtS: { value: art?.surface || null }, uArtL: { value: art?.lamps || null }, uPlates: { value: plateSheet }, uPlate: { value: new THREE.Vector2(Math.floor(Math.random() * 8), Math.floor(Math.random() * 8)) }, uArch: { value: new THREE.Vector4(spec.zf ?? 99, spec.zr ?? -99, spec.wheelR ?? 0.3, spec.Ra ?? 0) }, uXi: { value: spec.xi ?? 9 }, uBroke: { value: new THREE.Vector4(0, 0, 0, 0) }, ...doorUniforms() };
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.5, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.1 });
  enhance(m, {
    key: 'car4', wet: 0.4, uniforms: u,
    vertPars: 'attribute vec4 aSurf; attribute vec4 aCol; attribute vec2 aUv; attribute vec2 aHurt; varying vec4 vSurf; varying vec4 vCol; varying vec3 vLocal,vLn; varying vec2 vArt,vHurt;',
    vert: 'vSurf=aSurf; vCol=vec4(aCol.rgb*aCol.rgb,aCol.a); vLocal=position; vArt=aUv; vHurt=aHurt; vLn=normal;',
    fragPars: 'varying vec4 vSurf; varying vec4 vCol; varying vec3 vLocal,vLn; varying vec2 vArt,vHurt; uniform vec4 uBroke; float gFold; vec2 gHq; uniform vec3 uPaint; uniform float uFlake,uXi; uniform vec4 uLightsA,uLightsB,uArch; uniform vec2 uPlate; uniform float uDirt,uBurnt; uniform sampler2D uArt,uArtS,uArtL,uPlates,uSigns; float gCoat,gRgh,gMet,gFlk; int gId; vec4 gLamp; vec2 gBump; vec3 gCoatN;' + DOORS + STREET,
    map: /* glsl */`
      if(uDoor.x!=0. && vHurt.x>-.5 && inDoor(vLocal)==(uDoor.x>0.)) discard;
      gId = int(vSurf.w*16.+.5); vec3 cc = mix(vCol.rgb, uPaint, vSurf.z); gCoat = max(vSurf.z, step(vSurf.x,.2)*(1.-vSurf.y)); gRgh = vSurf.x; gMet = vSurf.y; gFlk = vSurf.z*uFlake; gLamp = vec4(0.); gBump = vec2(0.);
      if(gId>=12){ vec4 dS = texture2D(uArtS,vArt);
        if(gId!=13 && dS.a>.5){ if(gId==14){ cc=vec3(.012,.014,.016); gRgh=.06; gCoat=1.; gFlk=0.; dS=vec4(.5,.06,0.,0.); } else discard; }
        else if(gId>12){ if(abs(vLocal.x)>uXi && min(length(vLocal.zy-uArch.xz),length(vLocal.zy-uArch.yz))<uArch.w) discard;
          if(vSurf.z>.5){ vec4 dA = texture2D(uArt,vArt); cc = cc*(1.-dA.a) + pow(dA.rgb/max(dA.a,.004),vec3(2.2))*dA.a; gRgh = mix(vSurf.x,dS.g,dA.a); gMet = dS.b*dA.a; gCoat = mix(1.,1.-smoothstep(.2,.34,dS.g),dA.a); gFlk*=1.-dA.a; gLamp = texture2D(uArtL,vArt);
            vec2 dx=dFdx(vArt), dy=dFdy(vArt); float e=max(1.25/float(textureSize(uArtS,0).x), max(length(dx),length(dy))*.7);
            vec2 gr=vec2(texture2D(uArtS,vArt+vec2(e,0.)).r-texture2D(uArtS,vArt-vec2(e,0.)).r, texture2D(uArtS,vArt+vec2(0.,e)).r-texture2D(uArtS,vArt-vec2(0.,e)).r)/(2.*e); gBump=vec2(dot(gr,dx),dot(gr,dy)); } } }
      if(gId==9||gId==10){ cc = texture2D(uPlates,(uPlate+vec2(vArt.x,(vArt.y+(gId==10?1.:0.))*.5))/vec2(8.,8.)).rgb; cc*=cc; }
      if(gId==11){ vec4 dG = texture2D(uSigns,vArt); if(dG.a<.5) discard; cc = pow(dG.rgb/max(dG.a,.01),vec3(2.2)); gFlk=0.; }
      gFold = 0.; gHq = vec2(0.);
      if(vHurt.x+vHurt.y>.004){ // folded, scuffed and scraped: colour, then the bare layers underneath
        // one slanted projection for every panel, so there is no seam where the bonnet meets the wing
        vec2 sq=vec2(vLocal.x*.9+vLocal.z,vLocal.y+vLocal.z*.12); gHq = vec2(vLocal.x+vLocal.z,vLocal.y+.45*vLocal.x-.85*vLocal.z); float hc=vHurt.x, hs=vHurt.y; vec4 n1=texture2D(uNoise,gHq*.83+.17), n2=texture2D(uNoise,gHq*3.9); gFold=hc;
        float sA=texture2D(uNoise,vec2(sq.x*.34+sq.y*.05,sq.y*6.1)).r, sB=texture2D(uNoise,vec2(sq.x*.8,sq.y*29.)).g, line=sA*.5+sB*.5, th=.73-.19*hs, scr=smoothstep(th,th+.07,line*.86+n1.g*.14)*step(.02,hs), rub=smoothstep(.28,.9,hs+(n1.r-.5)*1.1);
        float rid=abs(texture2D(uNoise,gHq*vec2(.6,1.4)+.31).r-.5), chip=smoothstep(.014*hc,.003,rid)*smoothstep(.5,.66,n2.g)*smoothstep(.5,.95,hc)*vSurf.z*.6; float off=max(scr*.85,chip), bare=smoothstep(.5,.6,sB*.6+n2.g*.4)*scr;
        if(gId!=9&&gId!=10&&gId!=11){ vec3 under=mix(vec3(.30,.30,.29),vec3(.50,.50,.49),bare); if(vSurf.z<.5) under=cc*1.6+.05; cc=mix(cc,cc*.72+.035,rub*.6); cc=mix(cc,under,off*(vSurf.z>.5?.9:.6)); cc=mix(cc,cc*vec3(.55,.52,.48),hc*smoothstep(.5,.3,n1.r)*.5); gFlk*=1.-max(off,rub*.7); gCoat*=1.-max(off,rub*.75); gRgh=mix(gRgh,mix(.62,.34,bare),max(off,rub*.6)); gMet=mix(gMet,.8,bare*vSurf.z); } else { cc*=1.-.35*rub; } }
      { int cn=(vLocal.z>0.?0:2)+(vLocal.x>0.?0:1); float bk=uBroke[cn]; if(bk>.5 && (gLamp.r+gLamp.g+gLamp.b>.08||(gId>0&&gId<9))){ float cl=texture2D(uNoise,vLocal.xy*3.1+vLocal.z).r, l2=smoothstep(.035,.0,abs(cl-.5)); cc=mix(vLocal.z>0.?vec3(.02,.022,.024):vec3(.10,.008,.006),vec3(.30),l2*.45+smoothstep(.62,.7,cl)*.25); gRgh=.45; gCoat=0.; gLamp*=.0; gBump*=.2; } }
      float dirt = uDirt*smoothstep(.75,.2,vLocal.y)*(.4+texture2D(uNoise,vLocal.zy*.6).r);
      cc = mix(cc, vec3(.22,.18,.13), clamp(dirt,0.,.6)*(gId>0&&gId<9?0.:1.)); cc = mix(cc, vec3(.015), uBurnt); diffuseColor.rgb = cc;`,
    color: '', rough: 'float roughnessFactor = mix(mix(gRgh,.36,gFlk), .95, max(uBurnt,clamp(dirt,0.,.5)));', metal: 'float metalnessFactor = max(gMet, gFlk*.42)*(1.-uBurnt);',
    normal: /* glsl */`
      if(gId>=13 && vSurf.z>.5){ vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition), r1=cross(sy,normal), r2=cross(normal,sx); float det=dot(sx,r1); vec3 g = sign(det)*(gBump.x*r1+gBump.y*r2)*.028; normal = normalize(abs(det)*normal - g); }
      if(gFold>.02){ // creases: ridged folds in the sheet, drawn as a slope and not as geometry
        vec2 dx=dFdx(gHq), dy=dFdy(gHq); float far=length(dx)+length(dy); const vec2 e=vec2(.012,0.);
        const vec2 lie = vec2(.55,1.3); const mat2 ta=mat2(.91,.41,-.41,.91), tb=mat2(.85,-.53,.53,.85); // sheet folds across the blow, in long lines
        #define FOLD(P) (abs(texture2D(uNoise,ta*(P)*lie+.31).r-.5)*1.1+abs(texture2D(uNoise,tb*(P)*lie*.8+.7).g-.5)*.6)
        float h0=FOLD(gHq); vec2 gr=vec2(FOLD(gHq+e.xy)-h0,FOLD(gHq+e.yx)-h0)/e.x*(.043*gFold/(1.+far*40.)); vec2 bp=vec2(dot(gr,dx),dot(gr,dy));
        vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition), r1=cross(sy,normal), r2=cross(normal,sx); float det=dot(sx,r1); normal = normalize(abs(det)*normal - sign(det)*(bp.x*r1+bp.y*r2)); }
      gCoatN = normal;
      if(gFlk>.01){ vec2 fq = mat2(.82,.57,-.57,.82)*vLocal.zy+vLocal.x*vec2(.7,1.1); vec3 fl = texture2D(uNoise,fq*23.7).rgb+texture2D(uNoise,fq.yx*37.3).gbr-1.; normal = normalize(normal + fl*.045*gFlk/(1.+length(vViewPosition)*.15)); }`,
    emissive: /* glsl */`
      if(gId>0 && gId<9){ int id=gId; ${LAMPS} totalEmissiveRadiance += lc*k*3.2*(1.-uBurnt)*(1.-step(.5,uBroke[(vLocal.z>0.?0:2)+(vLocal.x>0.?0:1)])); }
      if(gId==9||gId==10) totalEmissiveRadiance += diffuseColor.rgb*uLightsA.x*uNight*.5;
      if(gId>12){ float fr = step(0.,vLocal.z), lf = vLocal.x>0.?uLightsA.z:uLightsA.w; vec3 e = fr*(vec3(.92,.96,1.)*(gLamp.g*gLamp.g*uLightsA.x*3.4 + gLamp.r*max(uLightsA.x*1.2,step(.05,uLightsA.x)*.55))) + (1.-fr)*(vec3(1.,.045,.03)*gLamp.r*uLightsA.y*2.1 + vec3(1.)*gLamp.g*uLightsB.x*2.6) + vec3(1.,.42,.03)*gLamp.b*lf*2.6; totalEmissiveRadiance += e*(1.-uBurnt); }`,
    end: 'outgoingLight = outgoingLight;',
  });
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    base(sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <clearcoat_normal_fragment_begin>', '#ifdef USE_CLEARCOAT\nvec3 clearcoatNormal = gCoatN;\n#endif')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= gCoat*(1.-uBurnt)*(1.-clamp(dirt*1.5,0.,.8));').replace('#include <lights_fragment_maps>', REFLECT)
      .replace('#include <aomap_fragment>', 'float occ = vCol.a; reflectedLight.indirectDiffuse *= occ; reflectedLight.indirectSpecular *= mix(occ*occ,1.,smoothstep(.55,1.,occ)); clearcoatSpecularIndirect *= smoothstep(.12,.8,occ); reflectedLight.directDiffuse *= mix(.45,1.,smoothstep(.1,.6,occ));');
  };
  m.userData.u = u; return m;
}

/** Window glass, one material per model: tinted, with the black border painted at its edges. A car whose glass is broken gets its own. */
const glassMats = new Map();
export function carGlassMaterial(id = '', art = null, own = false) {
  if (!own && glassMats.has(id)) return glassMats.get(id); const u = { uArt: { value: art?.colour || null }, uArtS: { value: art?.surface || null }, uCrk: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, 0)) }, uGone: { value: [0, 0, 0, 0, 0] }, uFrost: { value: 0 }, uPost: { value: 0 }, ...doorUniforms() };
  const m = new THREE.MeshPhysicalMaterial({ color: 0x0b1112, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.58, envMapIntensity: 1.25, specularIntensity: 1, ior: 1.6, depthWrite: false, side: THREE.DoubleSide });
  enhance(m, { key: 'glass4', wet: 0.1, uniforms: u, vertPars: 'attribute vec2 aUv; varying vec2 vArt; varying vec3 vLocal,vLn;', vert: 'vArt=aUv; vLocal=position; vLn=normal;', fragPars: 'varying vec2 vArt; varying vec3 vLocal,vLn; uniform sampler2D uArt,uArtS; uniform vec4 uCrk[4]; uniform float uGone[5],uFrost,uPost; float gInk,gWhite; vec2 gTilt;' + DOORS + STAR + STREET,
    map: /* glsl */`if(uDoor.x!=0. && inDoor(vLocal)==(uDoor.x>0.)) discard; if(texture2D(uArtS,vArt).a<=.5) discard; { vec4 dA = texture2D(uArt,vArt); gInk = dA.a; diffuseColor.rgb *= 1.-gInk; }
      gWhite=0.; gTilt=vec2(0.); { vec3 an=normalize(vLn); bool side=abs(an.x)>.6; float px=length(vViewPosition)*.0011; int pane = side ? (vLocal.x>0.?0:1)+(vLocal.z>uPost?0:2) : vLocal.z<0. ? 4 : 5;
        if(pane<5 && uGone[pane]>.5){ // toughened glass falls out in crumbs and leaves a ragged edge in the rubber
          vec2 q=side?vLocal.zy:vLocal.xy; float n=texture2D(uNoise,q*2.3).r*.6+texture2D(uNoise,q*7.1).g*.4; if(gInk<.06 || n<.47) { if(gInk<.8) discard; } gWhite=.35*(1.-gInk); }
        else if(pane==5 && uCrk[0].w>0.){ float w=0.; for(int i=0;i<4;i++){ vec4 c=uCrk[i]; if(c.w<=0.) continue; vec3 d=vLocal-c.xyz; vec4 s=star(vec2(d.x,sign(d.y)*length(d.yz)),c.w,c.x*13.+c.y*37.+float(i),px); w=max(w,max(s.x*.95,s.w*(.55+.45*texture2D(uNoise,vLocal.xy*9.).r))); gTilt+=s.yz; }
          float web=texture2D(uNoise,vLocal.xy*vec2(5.1,6.3)).r, fine=smoothstep(.03,.0,abs(web-.5))*.7+smoothstep(.02,.0,abs(texture2D(uNoise,vLocal.xy*11.).g-.5))*.4; gWhite=clamp(w+uFrost*(.10+fine*.55),0.,1.)*(1.-gInk); } }
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62,.66,.66), gWhite);`,
    rough: 'float roughnessFactor = mix(roughness,.62,gWhite);', normal: 'normal = normalize(normal + (viewMatrix*vec4(gTilt.x*.24,gTilt.y*.2,0.,0.)).xyz);', end: 'float fre = pow(max(1.-abs(dot(normalize(vViewPosition),normal)),0.),3.); diffuseColor.a = max(max(clamp(diffuseColor.a + fre*.45,0.,1.), gInk), gWhite*.92);' });
  const base = m.onBeforeCompile; m.onBeforeCompile = (sh, r) => { base(sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_maps>', REFLECT); };
  m.userData.u = u; if (!own) glassMats.set(id, m); return m;
}

/**
 * Skin, clothes and hair for one person. aInfo = slot, texture layer, baked shade, flags.
 * Slots 2-6, 10 and 11 take their colour from uPal; 0 is the face, 1 and 9 skin, 7 hair, 8 eyes, 12 lashes.
 */
export function personMaterial({ pal, head, det, skin, skinTone, tone = [1, 1, 1], eyes = 0, face = null, faceScale = [] }) {
  const u = { uFaceT: { value: face }, uFaceS: { value: faceScale }, uFaceW: { value: new Float32Array(14) }, uFaceOn: { value: 0 }, uFist: { value: new THREE.Vector2() }, uMouth: { value: 0 }, uPal: { value: pal }, uFace: { value: head }, uDet: { value: det }, uSkinT: { value: skin }, uTone: { value: skinTone || new THREE.Color(1, 1, 1) }, uBodyTone: { value: new THREE.Vector3(...tone) }, uEyes: { value: eyes }, uHit: { value: 0 }, uHiVis: { value: 0 } };
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, side: THREE.DoubleSide, shadowSide: THREE.BackSide, alphaToCoverage: true });
  enhance(m, {
    key: 'person4', indoor: true, wet: 0.35, uniforms: u,
    vertPars: 'attribute vec4 aInfo; attribute vec2 aFace; attribute vec4 aFist,aFistN; uniform vec2 uFist; uniform highp sampler2D uFaceT; uniform float uFaceS[14], uFaceW[14], uFaceOn; vec3 gFaceD; flat varying vec3 vSlot; varying vec2 vPUv; varying float vShade; varying vec3 vBind;',
    vert: 'transformed += gFaceD; vSlot=aInfo.xyw; vShade=aInfo.z/255.; vPUv=vec2(uv.x*8.-4., 5.-uv.y*8.); vBind=position;',
    fragPars: /* glsl */`
      precision highp sampler2DArray; uniform sampler2DArray uDet,uSkinT; uniform sampler2D uFace; uniform vec3 uPal[13]; uniform vec3 uTone,uBodyTone; uniform float uEyes,uHit,uHiVis,uCut,uMouth;
      flat varying vec3 vSlot; varying vec2 vPUv; varying float vShade; varying vec3 vBind; float gSkin, gHair, gRough; vec2 gNm; float bShade(){ return vSlot.x<.5&&vSlot.z>3.5?.86:vShade; } /* beard strands carry their thickness there instead */ vec3 gToLin(vec3 c){ return pow(c, vec3(2.2)); }`,
    map: /* glsl */`
      int sl = int(vSlot.x+.5); float lay = floor(vSlot.y+.5); gSkin=0.; gHair=0.; gRough=.86; gNm=vec2(0.); vec3 pc; float alpha=1.;
      if(sl==0){ pc = gToLin(texture2D(uFace,vPUv).rgb)*uTone; gSkin=1.; gRough=mix(.5,.84,smoothstep(.3,.72,dot(normalize(vNormal),(viewMatrix*vec4(0.,1.,0.,0.)).xyz))); /* the top of the head is hair or stubble, not a mirror */ float bs = floor(vSlot.z*.25+.01); if(bs>0.){ /* beard */ float n1=texture2D(uNoise,vPUv*vec2(9.1,4.3)).r, n2=texture2D(uNoise,vPUv*vec2(16.3,8.1)+.31).g, st=n1*.5+n2*.5; gSkin=0.; gHair=1.; gRough=.75; float dn=clamp((vShade-.3)/.7,0.,1.), cut=.33+.075*bs+.34*(1.-dn)*(1.-dn); alpha=smoothstep(cut,cut+.1,st)*smoothstep(.04+.07*bs,.16+.09*bs,dn); pc*=.62+.2*bs+.5*(st-.5); } }
      else if(sl==1||sl==9){ pc = gToLin(min(texture(uSkinT,vec3(vPUv,lay)).rgb*uBodyTone,vec3(1.)))*uTone; gSkin=1.; gRough=sl==9?.25:.56; if(sl==9) pc*=.06+.34*uMouth; }
      else if(sl==13){ pc = vec3(1.3,1.24,1.08)*(.35+.65*vShade)*(.03+.97*uMouth); gRough=.28; }
      else if(sl==14){ pc = vec3(.46,.13,.12)*vShade*(.1+.9*uMouth); gRough=.34; }
      else if(sl==8){ vec2 q = vec2(mod(uEyes,2.),floor(uEyes*.5)); pc = gToLin(texture(uSkinT,vec3((clamp(vPUv,.004,.996)+q)*.5,lay)).rgb)*mix(.62,.95,smoothstep(.72,.55,vPUv.y)); gRough=.07; }
      else { vec2 gx=dFdx(vPUv), gy=dFdy(vPUv); float gk=min(1.,(.003+.007*length(vViewPosition))/max(max(length(gx),length(gy)),1e-6)); vec4 d = textureGrad(uDet,vec3(vPUv,lay),gx*gk,gy*gk); gNm = d.gb*2.-1.; float lt = pow(max(d.r,0.)*2.,2.2);
        if(sl==7){ gHair=1.; alpha=smoothstep(.12,.82,d.a); float str = texture2D(uNoise,vPUv*vec2(23.,1.3)).r*.6+texture2D(uNoise,vPUv*vec2(61.,2.9)+.4).g*.4; pc = uPal[7]*min(lt,1.35)*mix(.3,1.,alpha)*(.62+.76*str); gRough=.58; gNm*=.8; float sh = floor(vSlot.z*.25+.01); if(sh>0.){ float n1=texture2D(uNoise,vPUv*vec2(5.3,4.1)).r, n2=texture2D(uNoise,vPUv*vec2(9.7,8.3)+.37).g, st=n1*.5+n2*.5; float cut=.30+.115*sh; alpha*=smoothstep(cut-.05,cut+.07,st); pc*=.72+.22*sh*st*1.6; gRough=.62; } }
        else if(sl==12){ alpha=d.a; pc = vec3(.012,.009,.008); }
        else { vec3 t = uPal[sl]; if(sl==4){ t = d.a>.78?uPal[5]:d.a>.3?uPal[11]:t; gRough=d.a>.3?.8:.5; } else { t = d.a>.78?uPal[6]:d.a>.25?uPal[5]:t; if(sl==10) gRough=.32; }
          pc = t*lt; if(uHiVis>1.5 ? (sl==2||sl==3) : (uHiVis>.5 && sl==2)){ // reflective bands: silver on a police jacket, silver edged with yellow on a firefighter
            float hb, yb = 0.; if(uHiVis>1.5){ float d=min(min(abs(vBind.y-1.02),abs(vBind.y-1.24)),abs(vBind.y-.33)); yb=smoothstep(.040,.036,d); hb=smoothstep(.022,.018,d); } else hb = smoothstep(.030,.025,abs(vBind.y-1.10))+smoothstep(.030,.025,abs(vBind.y-1.27));
            pc = mix(pc, vec3(.55,.62,.02)*lt, yb); pc = mix(pc, vec3(.62,.65,.67)*lt, min(hb,1.)); gRough = mix(gRough,.35,min(hb,1.)); } } }
      if(alpha<uCut) discard; diffuseColor.a = alpha; diffuseColor.rgb = pc;`,
    color: '', rough: 'float roughnessFactor = gRough;', metal: 'float metalnessFactor = 0.;',
    normal: /* glsl */`{ if(gHair>.5) normal = normalize(vNormal);
      vec3 vp=-vViewPosition, a=dFdx(vp), b=dFdy(vp); vec2 c=dFdx(vPUv), d=dFdy(vPUv); vec3 x=cross(b,normal), y=cross(normal,a); vec3 T=x*c.x+y*d.x, B=x*c.y+y*d.y; float i=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-14)); if(!gl_FrontFacing) i=-i;
      if(gSkin<.5 && sl!=8 && sl<13) normal = normalize(normal + (T*gNm.x - B*gNm.y)*i*(gHair>.5?.9:1.15)); }`,
    emissive: /* glsl */`
      float nv = max(dot(normal,normalize(vViewPosition)),0.), sh = bShade(); float ndl = dot(wN,uSunDir);
      if(gSkin>.5){ // light bleeding through skin at the edge of shadow
        totalEmissiveRadiance += diffuseColor.rgb*vec3(1.,.28,.16)*uSunCol*smoothstep(-.45,.15,ndl)*(1.-smoothstep(.05,.7,ndl))*.09*sh; roughnessFactor = mix(roughnessFactor,.8,.35*(1.-nv)); }
      totalEmissiveRadiance += vec3(.22,.01,.005)*uHit + diffuseColor.rgb*(uFill*2.5+.06)*(.45+.55*nv)*sh;`,
    end: 'if(vSlot.x<.5) outgoingLight -= (reflectedLight.directSpecular+reflectedLight.indirectSpecular)*.8*smoothstep(.045,.012,dot(diffuseColor.rgb,vec3(.33))); /* cropped hair does not shine like a cap */ outgoingLight = (outgoingLight-totalEmissiveRadiance)*mix(.42,1.,bShade())*mix(1.,bShade(),.35) + totalEmissiveRadiance;',
  });
  const base = m.onBeforeCompile; m.onBeforeCompile = (sh, r) => { base(sh, r);
    // the face moves before the bones do: every active shape adds its own small shift to the skin
    sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', /* glsl */`#include <beginnormal_vertex>
      gFaceD = vec3(0.); if(uFaceOn>.5 && aFace.x>.5){ int at = int(aFace.x+.5)*28; vec3 fn = vec3(0.); for(int i=0;i<14;i++){ float w=uFaceW[i]; if(abs(w)<.004) continue; int a=at+i*2; gFaceD += (texelFetch(uFaceT,ivec2(a&1023,a>>10),0).xyz*255.-128.)*(w*uFaceS[i]/127.); a+=1; fn += (texelFetch(uFaceT,ivec2(a&1023,a>>10),0).xyz*255.-128.)*(w*1.4/127.); } objectNormal = normalize(objectNormal+fn); }
      float grip = position.x>0.?uFist.x:uFist.y; if(grip>.001){ gFaceD += aFist.xyz*(.2*grip); objectNormal = normalize(objectNormal+aFistN.xyz*(2.*grip)); }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nif(gHair>.5){ /* light on hair takes the colour of the hair */ vec3 hc = diffuseColor.rgb/max(max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b)),.02); material.specularColor *= hc; material.specularColorBlended *= hc; } float spk = gHair>.5 ? .3 : gSkin>.5 ? .75 : sl==8 ? 1.6 : sl==4 ? .9 : .5; material.specularColor *= spk; material.specularColorBlended *= spk; material.specularF90 *= gHair>.5 ? .07 : gSkin>.5 ? .7 : sl==8 ? 1. : .45;'); };
  m.userData.u = u; return m;
}

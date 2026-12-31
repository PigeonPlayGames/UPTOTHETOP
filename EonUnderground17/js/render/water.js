// The Channel: animated swell with sky reflection, sun glitter, harbour lights and shoreline foam.
import * as THREE from 'three';
import { U } from './materials.js';
import { terrain, STACKS, COAST_X, COAST_Z } from '../world/layout.js';
import { MAP_ORIGIN, MAP_SIZE } from './materials.js';

/** How high the ground stands, over both islands and the water round them, for the shallows and the surf. */
const BED = { x: -1200, z: -1240, w: 4480, h: 2368 };
function bed(step) { const w = Math.round(BED.w / step), h = Math.round(BED.h / step), d = new Uint16Array(w * h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const x = BED.x + (i + 0.5) * step, z = BED.z + (j + 0.5) * step; let y = Math.min(4, terrain(x, z)); if (y < -1) for (const q of STACKS) { const l = Math.hypot(q[0] - x, q[1] - z) - q[2]; if (l < 14) y = Math.max(y, -0.35 - Math.max(0, l) * 0.35); } d[j * w + i] = THREE.DataUtils.toHalfFloat(y); } const t = new THREE.DataTexture(d, w, h, THREE.RedFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }
export function createWater(sky, low = false) {
  const g = new THREE.PlaneGeometry(11000, 9000, 1, 1); g.rotateX(-Math.PI / 2); g.translate(1000, 0, 0);
  const m = new THREE.ShaderMaterial({
    uniforms: { ...U, uBed: { value: bed(low ? 12 : 8) }, uZen: sky.uniforms.uZen, uHor: sky.uniforms.uHor }, transparent: false,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: /* glsl */`precision highp float; varying vec3 vW; uniform float uTime,uNight,uFogDen,uRain; uniform vec3 uSunDir,uSunCol,uFogCol,uFogSun,uZen,uHor; uniform sampler2D uNoise,uLightMap,uBed;
      vec3 nrm(vec2 p, float fade){ vec2 e=vec2(.35,0.); float t=uTime;
        #define H(q) (texture2D(uNoise,(q)*.012+vec2(t*.006,t*.004)).r*1.6+texture2D(uNoise,(q)*.031+vec2(-t*.011,t*.008)).g*.8+texture2D(uNoise,(q)*.09+vec2(t*.021,-t*.017)).b*.34)
        float a=H(p),b=H(p+e.xy),c=H(p+e.yx); return normalize(vec3((a-b)*fade,.62,(a-c)*fade)); }
      void main(){ vec3 d=vW-cameraPosition; float dist=length(d); vec3 v=d/dist; float fade=1.4/(1.+dist*.006); vec3 n=nrm(vW.xz,fade);
        vec3 r=reflect(v,n); r.y=abs(r.y); float t=pow(max(1.-r.y,0.),3.2); vec3 sky=mix(uZen,uHor,t); float s=max(dot(r,uSunDir),0.); sky+=uSunCol*(pow(s,420.)*9.+pow(s,40.)*.5);
        float fr=.02+.98*pow(1.-clamp(dot(-v,n),0.,1.),5.);
        vec3 deep=mix(vec3(.012,.05,.062),vec3(.02,.09,.095),.5+.5*n.x)*(.25+.9*(1.-uNight))+uSunCol*vec3(.004,.012,.012);
        vec2 bq=(vW.xz-vec2(${BED.x.toFixed(1)},${BED.z.toFixed(1)}))/vec2(${BED.w.toFixed(1)},${BED.h.toFixed(1)}); float depth = bq.x>0.&&bq.y>0.&&bq.x<1.&&bq.y<1. ? -texture2D(uBed,bq).r : 7.;
        deep=mix(vec3(.16,.22,.19)*(.12+.8*(1.-uNight)),deep,smoothstep(0.,2.4,depth));
        vec3 col=mix(deep,sky,fr);
        float f=texture2D(uNoise,vW.xz*.06+uTime*.01).r; float swash=depth-.35*sin(uTime*.55+vW.x*.03)-.25; float foam=smoothstep(.34,.0,abs(swash-.15))*smoothstep(.35,.62,f)+smoothstep(.72,.8,f*.7+n.x*.5)*.16*(1.-uNight*.6);
        float wall=min(abs(vW.z-${COAST_Z.toFixed(1)}),abs(vW.x-${COAST_X.toFixed(1)})); if(vW.x>-96. && vW.x<752. && vW.z<480. && vW.z>330.) foam+=smoothstep(2.2,.2,wall)*smoothstep(.4,.6,f)*.5;
        col=mix(col,vec3(.75,.8,.8)*(.14+.86*(1.-uNight)),clamp(foam,0.,.85));
        if(uNight>.05){ vec3 acc=vec3(0.); for(int i=0;i<8;i++){ float hh=2.+float(i)*1.6; float tt=min(hh/max(r.y,.03),130.); vec3 c=texture2D(uLightMap,(vW.xz+r.xz*tt-vec2(${MAP_ORIGIN[0].toFixed(1)},${MAP_ORIGIN[1].toFixed(1)}))/vec2(${MAP_SIZE[0].toFixed(1)},${MAP_SIZE[1].toFixed(1)})).rgb; acc+=c*c*c; } col+=acc*.26*uNight*(.25+fr); }
        float fog=1.-exp(-pow(dist*uFogDen,1.35)); float sg=pow(max(dot(v,uSunDir),0.),6.); col=mix(col,mix(uFogCol,uFogSun,sg*.75),fog); gl_FragColor=vec4(col,1.); }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 5; return mesh;
}

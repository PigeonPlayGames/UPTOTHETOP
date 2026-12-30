// HDR frame pipeline: scene -> ambient occlusion -> bloom -> tone map, grade, rain on lens, damage.
import * as THREE from 'three';

const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const DOWN = /* glsl */`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first,thr;
vec3 s(vec2 o){ vec3 c=texture2D(t,vUv+o*px).rgb; return c.r+c.g+c.b<1e6?clamp(c,vec3(0.),vec3(24.)):vec3(0.); }
void main(){ vec3 c=s(vec2(0))*.25+(s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.125+(s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,2))+s(vec2(0,-2)))*.0625;
 if(first>.5){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(thr,thr*2.4,l); } gl_FragColor=vec4(c,1.); }`;
const UP = /* glsl */`varying vec2 vUv; uniform sampler2D t,b; uniform vec2 px; uniform float mixK;
void main(){ vec3 c=vec3(0.); for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){ float w=(x==0?2.:1.)*(y==0?2.:1.); c+=texture2D(t,vUv+vec2(x,y)*px).rgb*w; } gl_FragColor=vec4(texture2D(b,vUv).rgb+c/16.*mixK,1.); }`;
const AO = /* glsl */`varying vec2 vUv; uniform sampler2D tD; uniform mat4 invP; uniform mat4 prj; uniform vec2 res; uniform float t,rev;
ivec2 tx(vec2 uv){ vec2 s=vec2(textureSize(tD,0)); return clamp(ivec2(floor(uv*s+.25)),ivec2(0),ivec2(s)-1); } // always the middle of a pixel: half-size pixels fall exactly between two, and rounding either way drew stripes
vec3 vp(vec2 uv){ ivec2 c=tx(uv); float d=texelFetch(tD,c,0).x; uv=(vec2(c)+.5)/vec2(textureSize(tD,0)); vec4 p=invP*vec4(uv*2.-1.,rev>.5?d:d*2.-1.,1.); return p.xyz/p.w; }
void main(){ float d0=texelFetch(tD,tx(vUv),0).x; if(rev>.5?d0<=1e-6:d0>=.99999){ gl_FragColor=vec4(1.); return; }
 vec3 p=vp(vUv); if(-p.z>90.){ gl_FragColor=vec4(1.); return; }
 vec2 e=1./res; vec3 dx1=vp(vUv+vec2(e.x,0.))-p,dx2=p-vp(vUv-vec2(e.x,0.)),dy1=vp(vUv+vec2(0.,e.y))-p,dy2=p-vp(vUv-vec2(0.,e.y));
 vec3 n=normalize(cross(abs(dx1.z)<abs(dx2.z)?dx1:dx2, abs(dy1.z)<abs(dy2.z)?dy1:dy2));
 vec2 gp=mod(floor(gl_FragCoord.xy),4.); float a=(mod((gp.x+gp.y*4.)*5.,16.)+.5)*.3927, jr=(mod((gp.x*4.+gp.y)*7.+3.,16.)+.5)/16., occ=0.; float R=.9; float rs=clamp(R*prj[1][1]*.5/-p.z,.004,.13);
 for(int i=0;i<10;i++){ float k=(float(i)+jr)/10.; k=max(k,.03); float an=a+float(i)*2.4; vec2 o=vec2(cos(an),sin(an))*k*rs; o.x*=res.y/res.x; vec2 su=vUv+o; if(su.x<0.||su.x>1.||su.y<0.||su.y>1.) continue; vec3 q=vp(su)-p; float l=length(q); occ+=max(dot(n,q)/(l+.0001)-.12,0.)*smoothstep(R*1.6,0.,l); }
 float z=clamp(-p.z/90.,0.,.9999)*255.; gl_FragColor=vec4(clamp(1.-occ*.24*smoothstep(90.,55.,-p.z),0.,1.),floor(z)/255.,fract(z),1.); }`;
// 4x4 blur that averages out the sample pattern but never crosses from one surface to another at a different depth
const AOB = /* glsl */`uniform sampler2D tA; uniform vec2 res;
float dz(vec4 v){ return (v.g*255.+v.b)*(90./255.); }
void main(){ ivec2 c=ivec2(gl_FragCoord.xy), mx=ivec2(res)-1; vec4 v0=texelFetch(tA,c,0); float z0=dz(v0); if(z0>89.){ gl_FragColor=vec4(1.); return; }
 float gx=dz(texelFetch(tA,min(c+ivec2(1,0),mx),0))-z0, gX=z0-dz(texelFetch(tA,max(c-ivec2(1,0),ivec2(0)),0)), gy=dz(texelFetch(tA,min(c+ivec2(0,1),mx),0))-z0, gY=z0-dz(texelFetch(tA,max(c-ivec2(0,1),ivec2(0)),0));
 vec2 g=vec2(abs(gx)<abs(gX)?gx:gX, abs(gy)<abs(gY)?gy:gY); float s=0., w=0., tol=.05+z0*.012;
 for(int x=-2;x<2;x++) for(int y=-2;y<2;y++){ vec4 v=texelFetch(tA,clamp(c+ivec2(x,y),ivec2(0),mx),0); float k=max(.001,1.-abs(dz(v)-z0-dot(g,vec2(x,y)))/tol); s+=v.r*k; w+=k; }
 gl_FragColor=vec4(vec3(s/w),1.); }`;
const FINAL = /* glsl */`varying vec2 vUv; uniform sampler2D tS,tB,tA,tN; uniform vec2 res; uniform float expo,bloom,time,aoK,speed,hurt,wet,night,fade,desat,scope;
vec3 agx(vec3 v){ const mat3 m=mat3(.842479,.0423282,.0423756,.0784336,.878468,.0784336,.0792237,.0791661,.879142); v=m*v; v=clamp(log2(max(v,1e-10)),-12.47393,4.026069); v=(v+12.47393)/16.5; vec3 x2=v*v,x4=x2*x2; return 15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+.4298*x2+.1191*v-.00232; }
vec3 agxEnd(vec3 v){ const mat3 m=mat3(1.19688,-.0528969,-.0529716,-.0980209,1.1519,-.0980435,-.0990297,-.0989612,1.15107); return pow(max(m*v,vec3(0.)),vec3(2.2)); }
float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233))+time)*43758.5453); }
void main(){ vec2 uv=vUv, c=uv-.5; float r2=dot(c,c);
 if(wet>.02){ vec2 g=vec2(res.x/res.y,1.)*9.; vec2 st=uv*g; vec2 id=floor(st); float h=fract(sin(dot(id,vec2(127.1,311.7)))*43758.5); float ph=fract(time*.06+h); vec2 f=fract(st)-.5-vec2((h-.5)*.6,.35-ph*.7*step(.6,h)); float d=length(f*vec2(1.,.8)); float m=smoothstep(.10*h+.02,.0,d)*step(.72,h)*wet*(1.-ph); uv-=f*m*.35; }
 vec3 col;
 if(speed>.01){ col=vec3(0.); float j=hash(uv*3.); for(int i=0;i<6;i++){ float k=(float(i)+j)/6.; col+=texture2D(tS,uv-c*k*speed*smoothstep(.02,.35,r2)*.16).rgb; } col/=6.; } else { float ca=r2*.0011; col=vec3(texture2D(tS,uv+c*ca).r,texture2D(tS,uv).g,texture2D(tS,uv-c*ca).b); }
 if(aoK>0.) col*=mix(1.,texture2D(tA,uv).r,aoK);
 col=col.r+col.g+col.b<1e6?clamp(col,vec3(0.),vec3(50.)):vec3(0.); col+=clamp(texture2D(tB,uv).rgb,vec3(0.),vec3(50.))*bloom; col*=expo;
 col=agx(col); // grade in log space: lift contrast, cool shadows, warm highlights
 float l=dot(col,vec3(.2126,.7152,.0722)); col=pow(max(col,0.),vec3(1.24)); col=mix(vec3(l*l*.3+l*.7),col,1.27*(1.-desat)); col*=mix(vec3(.98,1.,1.04),vec3(1.05,1.01,.95),smoothstep(.15,.75,l));
 col=agxEnd(col); col*=1.-r2*.42; col=mix(col,vec3(.42,.0,.0)*(.3+l),clamp(hurt*r2*3.4,0.,.85)); col*=1.-fade;
 col=mix(col*12.92,1.055*pow(max(col,1e-5),vec3(1./2.4))-.055,step(.0031308,col)); gl_FragColor=vec4(col,1.); }`;

// Looks for brightness steps, finds how long each one runs, and slides the pixel along by the right fraction, so that slanting
// lines come out smooth whether they were made by geometry or drawn inside a shader. Flat areas are lightly sharpened instead.
const SMOOTH = /* glsl */`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float time,crisp;
float lu(vec3 c){ return dot(c,vec3(.299,.587,.114)); } vec3 tx(vec2 p){ return texture2D(t,p).rgb; } float lt(vec2 p){ return lu(tx(p)); }
float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233))+time)*43758.5453); }
vec3 done(vec3 c){ return c+(hash(vUv)+hash(vUv+.37)-1.)*.0055; }
void main(){ vec3 m=tx(vUv), cn=tx(vUv+vec2(0.,px.y)), cs=tx(vUv-vec2(0.,px.y)), ce=tx(vUv+vec2(px.x,0.)), cw=tx(vUv-vec2(px.x,0.)); float M=lu(m), n=lu(cn), s=lu(cs), e=lu(ce), w=lu(cw);
 float hi=max(M,max(max(n,s),max(e,w))), lo=min(M,min(min(n,s),min(e,w))), rg=hi-lo;
 if(rg<max(.028,hi*.085)){ gl_FragColor=vec4(done(clamp(m+(m*4.-cn-cs-ce-cw)*crisp*smoothstep(.0,.012,rg),vec3(0.),vec3(1.))),1.); return; }
 float ne=lt(vUv+px), sw=lt(vUv-px), nw=lt(vUv+vec2(-px.x,px.y)), se=lt(vUv+vec2(px.x,-px.y));
 float low=(2.*(n+s+e+w)+ne+nw+se+sw)/12., sub=clamp(abs(low-M)/rg,0.,1.); sub=sub*sub*(3.-2.*sub); sub=sub*sub*.42;
 float eh=abs(nw+sw-2.*w)+2.*abs(n+s-2.*M)+abs(ne+se-2.*e), ev=abs(nw+ne-2.*n)+2.*abs(w+e-2.*M)+abs(sw+se-2.*s); bool hz=eh>=ev;
 float a=hz?s:w, b=hz?n:e, ga=abs(a-M), gb=abs(b-M), st=hz?px.y:px.x, g=max(ga,gb)*.25, mean; if(ga>=gb){ st=-st; mean=(a+M)*.5; } else mean=(b+M)*.5;
 vec2 o=vUv, d=hz?vec2(px.x,0.):vec2(0.,px.y); if(hz) o.y+=st*.5; else o.x+=st*.5;
 vec2 p1=o-d, p2=o+d; float l1=lt(p1)-mean, l2=lt(p2)-mean; bool r1=abs(l1)>=g, r2=abs(l2)>=g;
 for(int i=0;i<13;i++){ if(r1&&r2) break; float k=i<8?1.:2.; if(!r1){ p1-=d*k; l1=lt(p1)-mean; r1=abs(l1)>=g; } if(!r2){ p2+=d*k; l2=lt(p2)-mean; r2=abs(l2)>=g; } }
 float d1=hz?vUv.x-p1.x:vUv.y-p1.y, d2=hz?p2.x-vUv.x:p2.y-vUv.y, len=d1+d2; bool one=d1<d2; float off=.5-min(d1,d2)/len; float le=one?l1:l2; if((le<0.)==(M<mean)) off=0.; else { vec2 c=one?p1:p2; if(hz) c.y-=st*1.5; else c.x-=st*1.5; if(((lt(c)-mean)<0.)==(le<0.)) off=0.; } off=max(off,sub);
 vec2 q=vUv; if(hz) q.y+=off*st; else q.x+=off*st; gl_FragColor=vec4(done(tx(q)),1.); }`;

export class Post {
  constructor(renderer, quality) {
    this.renderer = renderer; this.q = quality; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.scene = new THREE.Scene();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad);
    const M = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: Object.fromEntries(Object.entries(u).map(([k, v]) => [k, { value: v }])), depthTest: false, depthWrite: false, toneMapped: false });
    this.down = M(DOWN, { t: null, px: new THREE.Vector2(), first: 0, thr: 1 }); this.up = M(UP, { t: null, b: null, px: new THREE.Vector2(), mixK: 1 });
    this.ao = M(AO, { tD: null, invP: new THREE.Matrix4(), prj: new THREE.Matrix4(), res: new THREE.Vector2(), t: 0, rev: renderer.capabilities.reversedDepthBuffer ? 1 : 0 });
    this.aoBlur = M(AOB, { tA: null, res: new THREE.Vector2() });
    this.final = M(FINAL, { tS: null, tB: null, tA: null, tN: null, res: new THREE.Vector2(), expo: 1, bloom: 0.16, time: 0, aoK: 0, speed: 0, hurt: 0, wet: 0, night: 0, fade: 0, desat: 0, scope: 0 });
    this.smooth = M(SMOOTH, { t: null, px: new THREE.Vector2(), time: 0, crisp: 0.07 });
    this.fx = this.final.uniforms; this.mips = [];
  }
  resize(w, h) {
    this.w = w; this.h = h; this.rt?.dispose(); this.out?.dispose(); this.out = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false }); this.aoRT?.dispose(); this.aoRaw?.dispose(); this.mips.forEach((m) => { m.a.dispose(); m.b.dispose(); }); this.mips = [];
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.q.msaa, depthBuffer: true });
    const fine = this.renderer.capabilities.reversedDepthBuffer; if (fine || this.q.ao) this.rt.depthTexture = new THREE.DepthTexture(w, h, fine ? THREE.FloatType : THREE.UnsignedIntType);
    if (this.q.ao) { this.aoRT = new THREE.WebGLRenderTarget(w >> 1, h >> 1, { depthBuffer: false }); this.aoRaw = new THREE.WebGLRenderTarget(w >> 1, h >> 1, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); }
    let mw = w >> 1, mh = h >> 1; const o = { type: THREE.HalfFloatType, depthBuffer: false };
    for (let i = 0; i < this.q.bloomMips && mw > 8 && mh > 8; i++) { this.mips.push({ a: new THREE.WebGLRenderTarget(mw, mh, o), b: new THREE.WebGLRenderTarget(mw, mh, o), w: mw, h: mh }); mw >>= 1; mh >>= 1; }
    this.fx.res.value.set(w, h);
  }
  pass(mat, target) { this.quad.material = mat; this.renderer.setRenderTarget(target); this.renderer.render(this.scene, this.cam); }
  render(scene, camera, dt) {
    const r = this.renderer; r.setRenderTarget(this.rt); r.clear(); r.render(scene, camera);
    if (this.q.ao) { const u = this.ao.uniforms; u.tD.value = this.rt.depthTexture; u.invP.value.copy(camera.projectionMatrixInverse); u.prj.value.copy(camera.projectionMatrix); u.res.value.set(this.w >> 1, this.h >> 1); this.pass(this.ao, this.aoRaw); this.aoBlur.uniforms.tA.value = this.aoRaw.texture; this.aoBlur.uniforms.res.value.copy(u.res.value); this.pass(this.aoBlur, this.aoRT); this.fx.tA.value = this.aoRT.texture; this.fx.aoK.value = 0.9; } else this.fx.aoK.value = 0;
    this.down.uniforms.thr.value = 4.2 - 3.4 * this.fx.night.value;
    let src = this.rt; this.mips.forEach((m, i) => { const u = this.down.uniforms; u.t.value = src.texture; u.px.value.set(1 / (i ? this.mips[i - 1].w : this.w), 1 / (i ? this.mips[i - 1].h : this.h)); u.first.value = i ? 0 : 1; this.pass(this.down, m.a); src = m.a; });
    let prev = this.mips[this.mips.length - 1]?.a;
    for (let i = this.mips.length - 2; i >= 0; i--) { const m = this.mips[i], u = this.up.uniforms; u.t.value = prev.texture; u.b.value = m.a.texture; u.px.value.set(1 / this.mips[i + 1].w, 1 / this.mips[i + 1].h); this.pass(this.up, m.b); prev = m.b; }
    this.fx.tS.value = this.rt.texture; this.fx.tB.value = prev?.texture || null; this.fx.time.value = (this.fx.time.value + dt) % 100;
    this.pass(this.final, this.out); const s = this.smooth.uniforms; s.t.value = this.out.texture; s.px.value.set(1 / this.w, 1 / this.h); s.time.value = this.fx.time.value; this.pass(this.smooth, null);
  }
}

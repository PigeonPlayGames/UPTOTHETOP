// Walls and windows. A wall is one flat rectangle per window, but the glass really is set back in it: for every pixel the
// line of sight is followed through the opening, past the frame and the curtains and into a small room behind.
// Styles are numbered from 64 so that they never clash with the painted layers in textures.js.
import { L } from './textures.js';

export const F = {
  brick: 64, stucco: 65, stone: 66, concrete: 67, corrugated: 68, oldBrick: 69,          // plain walls
  sash: 70, sashWhite: 71, sashStone: 72, office: 73, curtain: 74, flats: 75, balcony: 76, warehouse: 77, strip: 78, glazing: 79, lobby: 80, sign: 81, bay: 82, fan: 83, sashSide: 84,
};
const T = (n) => L[n].toFixed(1);

/** Shared by the city walls and by the big shop windows. */
export const ROOM_GLSL = /* glsl */`
  float cov(float x, float a, float b, float f){ return clamp((min(x+f*.5,b)-max(x-f*.5,a))/f,0.,1.); }
  float gAng=.0012, gDst=10.; // the angle one pixel covers, and how far away the window is
  float inside1(float d, float f){ return clamp(d/max(f,1e-4)+.5,0.,1.); }
  float bar(float u, float a, float f){ return mix(clamp((a-abs(fract(u)-.5))/max(f,1e-4)+.5,0.,1.),2.*a,smoothstep(.5,1.4,f)); }
  float h11(float n){ return fract(sin(n*91.3458)*47453.5453); }
  /* What you see looking into a room. o: where the line of sight enters, r: its direction (z runs inwards), lo..hi: the room. */
  vec3 lookIn(vec3 o, vec3 r, vec3 lo, vec3 hi, float s, float on, float kind, vec3 day){
    vec3 a = max(abs(r),vec3(1e-4)); vec3 t3 = vec3((r.x>0.?hi.x-o.x:o.x-lo.x)/a.x, (r.y>0.?hi.y-o.y:o.y-lo.y)/a.y, (hi.z-o.z)/a.z);
    float t = min(t3.x,min(t3.y,t3.z)); vec3 h = o+r*t, c; float fp=gAng*(gDst+t); float s2=h11(s+1.7), s3=h11(s+5.1), s4=h11(s+9.3);
    vec3 paint = kind>.5 ? vec3(.62,.63,.62) : mix(mix(vec3(.70,.64,.54),vec3(.50,.58,.56),step(.55,s2)),vec3(.62,.46,.40),step(.82,s2)); float occ = 1.;
    if(t==t3.z){ c=paint; float fx=fp*(1.+a.x/a.z), fy=fp*(1.+a.y/a.z), w=hi.x-lo.x, dx=h.x-mix(lo.x+.7,hi.x-.7,s3), y=h.y-lo.y; if(kind<.5){ c=mix(c,vec3(.30,.21,.14),inside1(.42-abs(dx),fx)*inside1(2.02-y,fy)); float px=h.x-mix(lo.x+.6,hi.x-.6,fract(s3+.5)); vec2 q=vec2(abs(px)-.34,abs(y-1.55)-.26); float qm=max(q.x,q.y); c=mix(c,vec3(.16,.12,.08),inside1(.04-qm,fx)); c=mix(c,vec3(.55*s2+.2,.45,.5*s4+.15),inside1(-qm,fx)); } else c=mix(c,vec3(.36,.38,.4),bar(h.x*.42+s-.25,.25,fx*.42)*inside1(1.9-y,fy)); occ=smoothstep(0.,.35,min(min(h.x-lo.x,hi.x-h.x),y))*.4+.6; }
    else if(t==t3.x){ c=paint*.86; float y=h.y-lo.y; if(kind<.5 && s4>.66 && h.z>1. && h.z<2.3 && y<1.9){ float sh=fract(y*2.6), bk=h11(floor(h.z*13.)+floor(y*2.6)*7.+s); vec3 cb=mix(vec3(.25,.17,.11),mix(vec3(.42,.30,.22),mix(vec3(.24,.30,.32),vec3(.46,.40,.30),step(.6,bk)),step(.3,bk))*(.75+.4*bk),step(.14,sh)*step(sh,.72+.2*bk)); c=mix(cb,vec3(.29,.24,.19),smoothstep(.25,.9,fp*(1.+a.z/a.x)*13.)); } occ=smoothstep(0.,.4,min(y,hi.z-h.z))*.4+.6; }
    else if(r.y>0.){ c=vec3(.80,.79,.75); if(kind>.5) c=mix(c,vec3(1.2+on*1.9),bar(h.x*.4+.2,.12,fp*(1.+a.x/a.y)*.4)*bar(h.z*.5,.36,fp*(1.+a.z/a.y)*.5)); }
    else { c = kind>.5 ? vec3(.24,.26,.29) : mix(vec3(.36,.24,.15),vec3(.42,.14,.12),step(.5,s4))*(.85+.15*bar(h.x*6.-.25,.25,fp*(1.+a.x/a.y)*6.)); }
    // a table, sofa or desk standing in the way
    float tf=(1.35+.8*s2-o.z)/a.z; vec3 f=o+r*tf; float fy=f.y-lo.y, top=kind>.5?.74:.62+.25*s3, fw=.75+.4*s4, fx=abs(f.x-mix(lo.x+.9,hi.x-.9,s2));
    if(tf>0.&&tf<t&&fy<top&&fx<fw){ h=f; t=tf; c = kind>.5 ? vec3(.44,.36,.27) : mix(vec3(.30,.20,.16),vec3(.20,.28,.32),step(.5,s3)); occ=.55+.45*smoothstep(0.,top,fy); }
    float dz=h.z; vec3 light = day*occ/(1.+dz*dz*.42)*(.45+.55*smoothstep(hi.y,lo.y,h.y));
    vec3 lamp = vec3(mix(lo.x+.8,hi.x-.8,.35+.3*s3), hi.y-.55, min(1.9,hi.z*.55)), k=h-lamp; vec3 glow = kind>.5?vec3(.86,.95,1.)*1.0:mix(vec3(1.,.58,.26),vec3(1.,.80,.55),s4); light += glow*on*occ*2.1/(.75+dot(k,k));
    vec3 e=c*light; float tb=clamp(dot(lamp-o,r),0.,t); vec3 b=o+r*tb-lamp; if(kind<.5) e += glow*on*(smoothstep(.19,.13,length(b*vec3(1.,1.25,1.)))*3.+.05/(.03+dot(b,b)));
    return e; }`;

export const FACADE_GLSL = /* glsl */`
  vec3 gNw, gEm, gCol; float gFac, gFr, gMetal;
  ${ROOM_GLSL}
  vec4 skin(float layer, vec2 q, vec2 dx, vec2 dy, out vec4 s){ s=textureGrad(uSurface,vec3(q,layer),dx,dy); return textureGrad(uAlbedo,vec3(q,layer),dx,dy); }
  void facade(float lay, vec3 N){
    gFac=1.; gEm=vec3(0.); gMetal=0.; gGlass=0.; gFr=0.;
    vec3 wx=dFdx(vWPos), wy=dFdy(vWPos), V=normalize(vWPos-cameraPosition);
    vec2 size = max(vMeta.zw*.1,vec2(.1)), p = vUv2*size; vec2 px = max(fwidth(vUv2)*size,vec2(.0015)); gNw=N; gDst=length(vWPos-cameraPosition); gAng=min(px.x,px.y)/max(gDst,.1);
    if(lay==${F.sign}.){ vec4 c=texture2D(uShopSigns,vUv2); c.rgb*=c.rgb; gCol=c.rgb; gRgh=.42; gEm=c.rgb*(uNight*1.5+.03); gAo=vTint.a; return; }
    if(abs(N.y)>.75){ gCol = lay==${F.curtain}.?vec3(.05,.09,.1)*vTint.rgb:vTint.rgb*.6; gRgh=lay==${F.curtain}.?.05:.8; gAo=vTint.a; return; }
    N=normalize(vec3(N.x,0.,N.z)); vec3 X=vec3(N.z,0.,-N.x); vec3 r=vec3(dot(V,X),V.y,max(-dot(V,N),.06)); float sd=vMeta.y/255., s1=h11(sd*7.+.31), s2=h11(sd*13.+.77), s3=h11(sd*29.+.13), s4=h11(sd*41.+.59);
    // the wall itself, laid out in metres along the street so that courses run on from house to house
    float base=${T('brick')}, tile=3.; if(lay==${F.stucco}.||lay==${F.sashWhite}.) { base=${T('stucco')}; tile=4.; } else if(lay==${F.stone}.||lay==${F.sashStone}.){ base=${T('stone')}; tile=3.2; } else if(lay==${F.concrete}.||lay==${F.office}.||lay==${F.flats}.||lay==${F.balcony}.){ base=${T('concrete')}; tile=4.; } else if(lay==${F.corrugated}.||lay==${F.strip}.){ base=${T('corrugated')}; tile=3.; }
    vec2 W=vec2(dot(vWPos.xz,X.xz),vWPos.y); vec4 ws; vec2 gx=vec2(dot(wx.xz,X.xz),wx.y)/tile, gy=vec2(dot(wy.xz,X.xz),wy.y)/tile; vec4 wc=skin(base,W/tile,gx,gy,ws);
    vec3 tint=vTint.rgb; float mac=texture2D(uNoise,W*.017+vWPos.xz*.006).r*.6+texture2D(uNoise,W*vec2(.09,.05)).g*.4, streak=texture2D(uNoise,vec2(W.x*.55,W.y*.035)).b; gAo=vTint.a;
    vec3 wall=wc.rgb*mix(vec3(1.),tint,wc.a)*(.78+.42*mac)*(.9+.16*smoothstep(.3,.7,streak)); vec2 wn=(ws.rg*2.-1.)/(1.+length(vViewPosition)*.02); gRgh=ws.b;
    gCol=wall; gNw=normalize(X*wn.x+vec3(0.,1.,0.)*wn.y+N*sqrt(max(.05,1.-dot(wn,wn)))); if(lay<70.) return;

    // the opening: x0,y0,x1,y1 in metres, how deep it is, and what fills it
    float cx=size.x*.5; vec4 w; float d=.13, kind=0., bars=1., rail=1., fw=.055, drape=1.; vec3 frame=vec3(.80,.78,.73), trim=vec3(.72,.68,.60)*mix(vec3(1.),tint,.25);
    if(lay==${F.sash}.||lay==${F.sashSide}.){ w=vec4(cx-.52,.86,cx+.52,min(size.y-.52,2.52)); if(lay==${F.sashSide}.) w.xz=vec2(cx-.40,cx+.40); }
    else if(lay==${F.sashWhite}.){ w=vec4(cx-.54,.74,cx+.54,min(size.y-.5,2.6)); bars=2.; trim=vec3(.86,.85,.80); }
    else if(lay==${F.sashStone}.){ w=vec4(cx-.58,.7,cx+.58,min(size.y-.45,2.7)); trim=vec3(.80,.75,.66); d=.2; if(s4<2.) frame=vec3(.10,.11,.12); }
    else if(lay==${F.bay}.){ w=vec4(.07,.72,size.x-.07,size.y-.24); d=.06; bars=size.x>.9?1.:0.; trim=frame; }
    else if(lay==${F.office}.){ w=vec4(.18,.95,size.x-.18,size.y-.55); d=.26; kind=1.; rail=0.; bars=3.; frame=vec3(.10,.11,.12); }
    else if(lay==${F.flats}.){ w=vec4(size.x*.14,.92,size.x*.72,size.y-.42); d=.14; rail=0.; bars=1.; if(s1>.5) w.xz=vec2(size.x*.28,size.x*.86); }
    else if(lay==${F.balcony}.){ w=vec4(size.x*.14,.08,size.x*.86,size.y-.34); d=.16; rail=0.; bars=2.; }
    else if(lay==${F.warehouse}.){ w=vec4(cx-.95,1.05,cx+.95,min(size.y-.55,3.3)); d=.3; kind=1.; rail=0.; bars=4.; frame=vec3(.14,.17,.16); drape=0.; fw=.035; }
    else if(lay==${F.strip}.){ w=vec4(.0,size.y*.5,size.x,size.y*.5+1.5); d=.05; kind=1.; rail=0.; bars=4.; frame=vec3(.2,.22,.23); drape=0.; }
    else if(lay==${F.fan}.){ w=vec4(.03,.03,size.x-.03,size.y-.03); d=.04; rail=0.; bars=3.; drape=0.; fw=.03; }
    else { w=vec4(0.,0.,size.x,size.y); d=.05; kind=1.; rail=0.; bars=lay==${F.curtain}.?1.:0.; frame=vec3(.42,.46,.49); fw=.035; drape=0.; }
    bool arch=lay==${F.warehouse}.; float R=(w.z-w.x)*.5; float ys=w.w-R; vec2 ac=vec2(cx,ys);
    float wide=cov(p.x,w.x,w.z,px.x), inA=wide*cov(p.y,w.y,w.w,px.y); if(arch && p.y>ys) inA=clamp((R-length(p-ac))/max(px.x,px.y)+.5,0.,1.);
    float near=smoothstep(.10,.03,max(px.x,px.y));
    // stone round the opening, with its own light and shade
    if(lay<=${F.sashStone}.||lay==${F.sashSide}.||arch){ float lh=lay==${F.sash}.||lay==${F.sashSide}.?.20:.16, sill=cov(p.y,w.y-.11,w.y,px.y)*cov(p.x,w.x-.10,w.z+.10,px.x), lin=arch?clamp((R+.24-length(p-ac))/max(px.x,.001)+.5,0.,1.)*step(ys,p.y):cov(p.y,w.w,w.w+lh,px.y)*cov(p.x,w.x-.13,w.z+.13,px.x); float side=lay==${F.sashStone}.||lay==${F.sashWhite}.?cov(p.y,w.y,w.w+lh,px.y)*cov(p.x,w.x-.13,w.z+.13,px.x):0.;
      float t=max(max(sill,lin),side)*(1.-inA); vec3 tc=trim*(.86+.2*mac); if(arch) tc=wall*vec3(1.18,1.02,.9); gCol=mix(wall,tc,t); gNw=normalize(mix(gNw,N,t));
      float e=max(sill*smoothstep(w.y-.03,w.y,p.y),lin*smoothstep(w.w+lh-.03,w.w+lh,p.y))*near; gNw=normalize(gNw+vec3(0.,.8,0.)*e);
      float under=max(smoothstep(w.y-.42,w.y-.11,p.y)*step(p.y,w.y-.11)*cov(p.x,w.x-.10,w.z+.10,px.x)*.5, smoothstep(w.w-.0,w.w+.02,p.y)*0.); gCol*=1.-under*(.45+.4*streak)*(1.-sill); }
    if(inA<=0.) return;

    // follow the line of sight in: either it meets the side of the opening or it reaches the frame
    vec2 hw=vec2(w.z-w.x,w.w-w.y); vec2 q0=p; if(arch) q0.y=min(q0.y,w.w); float tz=d/r.z, tx=(r.x>0.?w.z-p.x:p.x-w.x)/max(abs(r.x),1e-4), ty=(r.y>0.?(arch?ys+sqrt(max(0.,R*R-(p.x-cx)*(p.x-cx))):w.w)-p.y:p.y-w.y)/max(abs(r.y),1e-4); float t=min(tz,min(tx,ty)); vec2 q=p+r.xy*t; float dep=t*r.z;
    vec3 S=vec3(dot(uSunDir,X),uSunDir.y,dot(uSunDir,N)); vec2 ex=q+S.xy/max(S.z,.05)*dep; float sf=.03+.05*dep; float lit=S.z<=0.?1.:smoothstep(w.x-sf,w.x+sf,ex.x)*smoothstep(w.z+sf,w.z-sf,ex.x)*smoothstep(w.y-sf,w.y+sf,ex.y)*smoothstep(w.w+sf,w.w-sf,ex.y); float shade=mix(.42,1.,lit);
    vec3 col; vec3 nn=N; float rg=.6, gl=0.; vec3 em=vec3(0.); float edge=min(min(q.x-w.x,w.z-q.x),min(q.y-w.y,w.w-q.y)); if(arch&&q.y>ys) edge=min(edge,R-length(q-ac));
    if(t<tz-1e-4){ nn = t==tx ? -sign(r.x)*X : vec3(0.,-sign(r.y),0.); vec2 rq = t==tx?vec2(dep,W.y):vec2(W.x,dep); vec4 rs; col = lay==${F.sash}.||arch||lay==${F.sashSide}.||lay==${F.office}. ? skin(base,(rq+vec2(.37))/tile,gx,gy,rs).rgb*mix(vec3(1.),tint,wc.a) : trim; if(t==ty&&r.y<0.) col=trim*.92; col*=mix(1.,.62,dep/d)*shade; }
    else {
      vec2 fx=px*(1.+.0*q); vec2 m=(q-w.xy)/hw; float fr=1.-smoothstep(fw-px.x*.5,fw+px.x*.5,edge); float bw=lay==${F.office}.||lay==${F.curtain}.?.05:.024;
      if(bars>.5){ float g=abs(fract(m.x*(bars+1.)+.5)-.5)*hw.x/(bars+1.); fr=max(fr,(1.-smoothstep(bw*.5-px.x*.5,bw*.5+px.x*.5,g))*step(.02,m.x)*step(m.x,.98)); }
      if(arch||lay==${F.strip}.||lay==${F.fan}.){ float n=arch?5.:1.; float g=abs(fract(m.y*n+.5)-.5)*hw.y/n; if(lay!=${F.fan}.) fr=max(fr,1.-smoothstep(bw*.5-px.y*.5,bw*.5+px.y*.5,g)); }
      if(lay==${F.sashWhite}.||lay==${F.bay}.&&s3>.5){ float g=min(abs(m.y-.25),abs(m.y-.75))*hw.y; fr=max(fr,1.-smoothstep(bw*.5-px.y*.5,bw*.5+px.y*.5,g)); }
      if(rail>.5) fr=max(fr,1.-smoothstep(.022-px.y*.5,.022+px.y*.5,abs(m.y-.5)*hw.y)); if(lay==${F.flats}.||lay==${F.balcony}.) fr=max(fr,0.);
      if(lay==${F.curtain}.||lay==${F.lobby}.||lay==${F.glazing}.){ float slab=lay==${F.curtain}.?1.-smoothstep(.62-px.y,.62+px.y,p.y):0.; float hz=lay==${F.lobby}.?abs(p.y-3.):9.; fr=max(fr,1.-smoothstep(.03-px.y*.5,.03+px.y*.5,min(abs(p.y-.02),min(hz,lay==${F.curtain}.?abs(p.y-.62):9.)))); gMetal=lay==${F.curtain}.?.35:0.; em-=vec3(slab); }
      // glass: every pane sits very slightly differently, so each one catches its own piece of sky
      vec2 pane=vec2(floor(m.x*(bars+1.)),floor(m.y*2.)); float k1=h11(sd*17.+pane.x*3.1+pane.y*5.7), k2=h11(sd*23.+pane.x*7.3+pane.y*1.9); float old=kind>.5?.012:.03; nn=normalize(N+X*(k1-.5)*old+vec3(0.,(k2-.5)*old,0.)+(texture2D(uNoise,q*.9+sd*9.).rgb-.5).xyx*(kind>.5?.0:.02)*near);
      float on = lay==${F.lobby}. ? 1. : step(sd, uNight*.46); vec3 day=uSkyL*mix(.75,1.,lit)*.9; vec3 lo=vec3(0.,0.,0.), hi=vec3(size.x,size.y-.28,4.2); if(lay==${F.bay}.){ lo.x=-1.3; hi.x=size.x+1.3; lo.y=-.05; } if(lay==${F.curtain}.||lay==${F.lobby}.||lay==${F.glazing}.){ lo.x=-3.; hi.x=size.x+3.; hi.z=7.; } if(arch||lay==${F.strip}.){ lo.x=-4.; hi.x=size.x+4.; hi.z=9.; hi.y=size.y+1.; }
      vec3 o=vec3(q,0.); vec3 inside; float dq=.10/r.z; vec2 c1=q+r.xy*dq; float half_=hw.x*.5, off=abs(c1.x-(w.x+w.z)*.5)/half_, open=mix(.92,.42,s2); bool shut=on>.5?s1<.5:s1<.10;
      ${'' /* curtains, nets and blinds */}
      if(drape>.5 && kind<.5 && (off>open || shut)){ float fold=.5+.5*sin(c1.x*46.+sin(c1.x*13.+sd*40.)*1.7+sd*20.)*(1.-smoothstep(.2,.7,px.x*9.)); vec3 cc=mix(mix(vec3(.62,.55,.45),vec3(.50,.24,.20),step(.6,s3)),vec3(.24,.34,.40),step(.82,s3)); inside=cc*(day*(.55+.45*fold)*.62+vec3(1.,.62,.34)*on*(shut?.34+.22*fold:.16*fold)); }
      else { inside=lookIn(o,r,lo,hi,sd*97.,on,kind,day); if(drape>.5&&kind<.5&&s4>.62&&c1.y<w.y+hw.y*.5) inside=mix(inside,vec3(.78,.78,.75)*(day*.62+vec3(1.,.7,.45)*on*.2),.62+.2*sin(c1.x*70.)*(1.-smoothstep(.2,.7,px.x*13.))); if(kind>.5&&(lay==${F.office}.||lay==${F.curtain}.)&&s2>.45){ float drop=w.w-hw.y*fract(s2*3.7)*.9; if(q.y>drop){ float sl=mix(fract(q.y*22.),.5,smoothstep(.2,.65,px.y*22.)); vec3 bc=vec3(.62,.62,.58)*(day*.5+vec3(.8,.9,1.)*on*.35)*(.7+.3*sl); inside=mix(inside,bc,.82); } } }
      float sill2=smoothstep(.0,.05,edge); inside*=mix(.6,1.,sill2);
      if(em.x<-.5){ inside=vec3(.012,.018,.022); em=vec3(0.); }
      vec3 fc=frame*shade*(.8+.2*smoothstep(0.,fw,edge)); if(lay==${F.curtain}.) fc=frame;
      col=mix(vec3(.012),fc,fr); if(lay==${F.curtain}.) col=mix(vec3(.10,.15,.18)*tint,fc,fr); gl=1.-fr; em=inside*(1.-fr); rg=mix(kind>.5?.05:.07,.5,fr); nn=normalize(mix(nn,N,fr)); if(lay==${F.curtain}.) gMetal*=1.-fr; else gMetal=0.;
    }
    gCol=mix(gCol,col,inA); gNw=normalize(mix(gNw,nn,inA)); gRgh=mix(gRgh,rg,inA); gEm=em*inA*(1.-.6*pow(1.-clamp(r.z,0.,1.),4.)); gGlass=gl*inA; gFr=1.;
  }`;

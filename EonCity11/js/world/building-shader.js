// world/building-shader.js — the building facade shader material
// Code moved verbatim from the single-file EonCity.html (former section 02_world)
import * as THREE from 'three';
import { uNight } from './grid.js';

// ---------------------------------------------------------------- materials
const buildingMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0.05 });
const uSkyTopB = { value: new THREE.Color(0.32, 0.52, 0.85) }, uSkyHorB = { value: new THREE.Color(0.8, 0.86, 0.92) };
buildingMat.onBeforeCompile = sh => {
  sh.uniforms.uNight = uNight; sh.uniforms.uTop = uSkyTopB; sh.uniforms.uHor = uSkyHorB;
  sh.vertexShader = 'varying vec3 vWP;\nvarying vec3 vWN;\nvarying vec3 vLoc;\nvarying vec3 vScl;\nvarying vec3 vSeed;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    vec4 _wp = vec4(transformed, 1.0); vLoc = position; vScl = vec3(1.0); vSeed = vec3(0.0);
    #ifdef USE_INSTANCING
      _wp = instanceMatrix * _wp;
      vScl = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      vSeed = instanceMatrix[3].xyz;
    #endif
    _wp = modelMatrix * _wp; vWP = _wp.xyz; vWN = normal;`);
  sh.fragmentShader = `uniform float uNight; uniform vec3 uTop; uniform vec3 uHor;\nvarying vec3 vWP;\nvarying vec3 vWN;\nvarying vec3 vLoc;\nvarying vec3 vScl;\nvarying vec3 vSeed;
    float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }\n` +
    sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    float isWall = 1.0 - step(0.5, abs(vWN.y));
    bool xFace = abs(vWN.x) > 0.5;
    float u = xFace ? vWP.z : vWP.x;
    float side = xFace ? vWP.x : vWP.z;
    float bseed = h21(floor(vSeed.xz * 0.37) + 3.1);
    float tall = step(38.0, vScl.y);
    // style: 0 punched windows, 1 curtain-wall glass, 2 ribbon windows, 3 paired tall windows
    float style = tall > 0.5 ? (bseed < 0.55 ? 1.0 : 2.0) : (bseed < 0.6 ? 0.0 : (bseed < 0.82 ? 3.0 : 2.0));
    float bayW = style == 1.0 ? 1.9 : (style == 3.0 ? 3.2 : 2.6), flH = style == 1.0 ? 3.6 : 3.4;
    vec2 cell = vec2(u / bayW, (vWP.y - 0.2) / flH);
    vec2 fc = fract(cell);
    float upper = step(1.0, cell.y);
    // distances (m) to the building's vertical corners and to its top
    float edgeD = (0.5 - abs(xFace ? vLoc.z : vLoc.x)) * (xFace ? vScl.z : vScl.x);
    float topD = (1.0 - vLoc.y) * vScl.y;
    float corner = 1.0 - step(0.75, edgeD);
    float cornice = 1.0 - step(0.9, topD);
    float wx0 = 0.16, wx1 = 0.84, wy0 = 0.22, wy1 = 0.8;
    if (style == 1.0) { wx0 = 0.04; wx1 = 0.96; wy0 = 0.1; wy1 = 0.94; }
    else if (style == 2.0) { wx0 = 0.0; wx1 = 1.0; wy0 = 0.28; wy1 = 0.78; }
    else if (style == 3.0) { float f2 = fract(cell.x * 2.0); wx0 = 0.0; wx1 = 1.0; fc.x = f2; wx0 = 0.2; wx1 = 0.8; wy0 = 0.12; wy1 = 0.86; }
    float win = step(wx0, fc.x) * step(fc.x, wx1) * step(wy0, fc.y) * step(fc.y, wy1) * isWall * upper * (1.0 - corner) * (1.0 - cornice);
    // window frame + sill
    float fr = 0.035;
    float frame = isWall * upper * (1.0 - corner) * (1.0 - cornice) * (step(wx0 - fr, fc.x) * step(fc.x, wx1 + fr) * step(wy0 - fr * 1.6, fc.y) * step(fc.y, wy1 + fr)) * (1.0 - win);
    float sill = isWall * upper * (1.0 - corner) * step(wy0 - 0.07, fc.y) * step(fc.y, wy0 - fr) * step(wx0 - 0.05, fc.x) * step(fc.x, wx1 + 0.05);
    float ledge = isWall * upper * step(fc.y, 0.035) * (1.0 - cornice);
    float rnd = h21(floor(cell) + vec2(floor(side * 0.37) * 7.13, floor(side * 0.37) * 3.71));
    vec3 base = diffuseColor.rgb;
    // facade surface: subtle panel variation, darker grime near the ground
    base *= 0.94 + 0.06 * h21(floor(vec2(u * 0.7, vWP.y * 0.9)));
    base *= mix(0.82, 1.0, clamp((vWP.y - 0.2) / 6.0, 0.0, 1.0));
    base = mix(base, base * 1.12 + 0.03, corner * isWall);
    base = mix(base, base * 1.18 + 0.04, cornice * isWall);
    base = mix(base, base * 0.78, ledge);
    base = mix(base, vec3(0.86, 0.85, 0.82), frame * (style == 1.0 ? 0.25 : 0.65));
    base = mix(base, vec3(0.78, 0.76, 0.72), sill * 0.7);
    // glass: tint + sky reflection by day
    vec3 glass = mix(vec3(0.06, 0.08, 0.11), vec3(0.28, 0.36, 0.45), rnd * 0.6);
    if (style == 1.0) glass = mix(vec3(0.1, 0.17, 0.24), vec3(0.2, 0.3, 0.38), bseed);
    vec3 vd = normalize(vWP - cameraPosition), nW = normalize(vWN), rf = reflect(vd, nW);
    float fres = pow(1.0 - clamp(dot(-vd, nW), 0.0, 1.0), 3.0);
    vec3 skyR = mix(uHor, uTop, clamp(rf.y * 1.4, 0.0, 1.0));
    float refl = (style == 1.0 ? 0.3 : 0.14) + 0.3 * fres;
    glass = mix(glass, skyR * 0.85, refl * (1.0 - uNight) * (0.55 + 0.45 * rnd));
    // pane detail: the street reflected darker low in the glass, blinds drawn to different heights, mullions
    vec2 wq = vec2((fc.x - wx0) / max(wx1 - wx0, 0.01), (fc.y - wy0) / max(wy1 - wy0, 0.01));
    glass *= mix(0.72, 1.06, clamp(wq.y, 0.0, 1.0));
    float bh = step(0.58, h21(floor(cell) * 1.7 + vec2(4.2, floor(side * 0.37)))) * (0.12 + 0.75 * h21(floor(cell) * 2.3 + 1.1));
    float blind = step(1.0 - bh, wq.y) * (style == 1.0 ? 0.35 : 1.0);
    vec3 blindC = mix(vec3(0.74, 0.7, 0.62), vec3(0.86, 0.86, 0.83), h21(floor(cell) + 9.0)) * (0.9 + 0.1 * step(0.5, fract(wq.y * 22.0)));
    glass = mix(glass, blindC * mix(0.72, 1.25, uNight), blind * 0.9);
    float mull = 0.0;
    if (style == 0.0 || style == 3.0) mull = max(1.0 - step(0.022, abs(wq.x - 0.5)), 1.0 - step(0.02, abs(wq.y - 0.7)));
    else if (style == 2.0) mull = 1.0 - step(0.012, min(fc.x, 1.0 - fc.x));
    else mull = 1.0 - step(0.01, min(fract(wq.x * 2.0), 1.0 - fract(wq.x * 2.0)));
    glass = mix(glass, vec3(0.78, 0.78, 0.76) * (1.0 - uNight * 0.75), mull * 0.85);
    base = mix(base, glass, win * 0.95);
    // ground-floor shop fronts
    float fu = fract(u / 5.0);
    float shop = isWall * (1.0 - upper) * step(0.12, fc.y) * step(fc.y, 0.78) * step(0.1, fu) * step(fu, 0.9) * (1.0 - corner);
    vec3 shopGlass = mix(vec3(0.1, 0.12, 0.14), skyR * 0.7, 0.35 * (1.0 - uNight));
    base = mix(base, shopGlass, shop * 0.9);
    float shopFrame = isWall * (1.0 - upper) * (1.0 - shop) * step(0.08, fc.y) * step(fc.y, 0.82) * step(0.07, fu) * step(fu, 0.93) * (1.0 - corner);
    base = mix(base, vec3(0.15, 0.15, 0.16), shopFrame * 0.8);
    // roofs: gravel with a parapet ring
    float isRoof = step(0.5, vWN.y);
    float rimD = min((0.5 - abs(vLoc.x)) * vScl.x, (0.5 - abs(vLoc.z)) * vScl.z);
    vec3 roofC = mix(vec3(0.33, 0.33, 0.34), vec3(0.42, 0.41, 0.4), h21(floor(vWP.xz * 3.0)));
    roofC = mix(roofC, diffuseColor.rgb * 0.9, 1.0 - step(0.45, rimD));
    base = mix(base, roofC, isRoof);
    diffuseColor.rgb = base * mix(0.55, 1.0, max(isWall, isRoof));
    float lit = step(0.64, rnd) * uNight;
    vec3 wcol = mix(vec3(1.0, 0.58, 0.22), vec3(0.45, 0.66, 1.0), step(0.88, rnd));
    vec3 emAdd = win * lit * wcol * (0.32 + 0.3 * fract(rnd * 7.3)) + shop * uNight * step(0.4, fract(rnd * 3.1)) * vec3(1.0, 0.72, 0.42) * 0.42;`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += emAdd;');
};

export { buildingMat, uSkyHorB, uSkyTopB };

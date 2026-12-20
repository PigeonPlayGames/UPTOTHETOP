// world/surfaces.js — street-level surface detail, drawn in the shaders from world position (no extra textures):
// paving slabs and granite kerbs on the pavements, mown stripes and patches on the grass, and repaired patches,
// wheel-worn lanes and oil stains on the asphalt.

const NOISE = `
float sfH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float sfN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(sfH(i), sfH(i + vec2(1, 0)), f.x), mix(sfH(i + vec2(0, 1)), sfH(i + vec2(1, 1)), f.x), f.y); }
float sfF(vec2 p) { return sfN(p) * 0.55 + sfN(p * 2.1 + 3.7) * 0.28 + sfN(p * 4.3 + 9.1) * 0.17; }
`;
// world position, local position and instance scale into the fragment shader (instanced boxes)
function worldVaryings(sh) {
  sh.vertexShader = 'varying vec3 sfWP;\nvarying vec3 sfLoc;\nvarying vec3 sfScl;\nvarying vec3 sfN0;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    vec4 _sp = vec4(transformed, 1.0); sfLoc = position; sfScl = vec3(1.0); sfN0 = normal;
    #ifdef USE_INSTANCING
      _sp = instanceMatrix * _sp; sfScl = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
    #endif
    sfWP = (modelMatrix * _sp).xyz;`);
  sh.fragmentShader = 'varying vec3 sfWP;\nvarying vec3 sfLoc;\nvarying vec3 sfScl;\nvarying vec3 sfN0;\n' + NOISE + sh.fragmentShader;
}

// pavements: staggered slabs (0.9 × 0.6 m) with mortar joints and slab-to-slab tone, a granite kerb along the edge
function paveMat(mat) {
  mat.onBeforeCompile = sh => {
    worldVaryings(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec3 c = diffuseColor.rgb;
        float top = step(0.5, sfN0.y);
        float edge = min((0.5 - abs(sfLoc.x)) * sfScl.x, (0.5 - abs(sfLoc.z)) * sfScl.z);
        float kerb = 1.0 - step(0.32, edge);
        // slabs, laid square to the nearer block edge
        bool alongX = (0.5 - abs(sfLoc.x)) * sfScl.x > (0.5 - abs(sfLoc.z)) * sfScl.z;
        vec2 q = alongX ? sfWP.xz : sfWP.zx;
        float row = floor(q.y / 0.6); vec2 s = vec2(q.x / 0.9 + row * 0.5, q.y / 0.6);
        vec2 f = fract(s), id = floor(s);
        float joint = 1.0 - smoothstep(0.0, 0.035, min(min(f.x, 1.0 - f.x) * 0.9, min(f.y, 1.0 - f.y) * 0.6) );
        float tone = 0.74 + 0.14 * sfH(id) + 0.08 * (sfF(sfWP.xz * 0.35) - 0.5);
        vec3 slab = c * tone * (1.0 - joint * 0.28);
        // a few darker spots (gum, damp) and grime by the building line
        slab *= 1.0 - 0.18 * step(0.985, sfH(floor(sfWP.xz * 3.1))) ;
        // kerb: lighter granite, its own joints every metre
        float kj = 1.0 - smoothstep(0.0, 0.02, abs(fract((alongX ? sfWP.x : sfWP.z) / 1.0) - 0.5) - 0.48);
        vec3 granite = vec3(0.6, 0.59, 0.57) * (0.93 + 0.1 * sfN(sfWP.xz * 9.0)) * (1.0 - kj * 0.25);
        vec3 topC = mix(slab, granite, kerb);
        // the kerb face: granite, darker with road grime towards the gutter
        vec3 sideC = vec3(0.62, 0.61, 0.6) * mix(0.62, 1.0, clamp(sfWP.y / 0.22, 0.0, 1.0)) * (0.93 + 0.1 * sfN(sfWP.xz * 7.0 + sfWP.y * 20.0));
        diffuseColor.rgb = mix(sideC, topC, top);
      }`);
  };
  mat.customProgramCacheKey = () => 'eonPave1';
  return mat;
}
// grass: mown stripes, darker and lighter patches, a little colour drift
function grassMat(mat) {
  mat.onBeforeCompile = sh => {
    worldVaryings(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec3 c = diffuseColor.rgb;
        float stripe = step(0.5, fract(sfWP.x / 2.4));
        float p = sfF(sfWP.xz * 0.22), d = sfN(sfWP.xz * 1.7);
        c *= 0.86 + 0.1 * stripe + 0.22 * (p - 0.5) + 0.08 * (d - 0.5);
        c = mix(c, c * vec3(1.12, 1.05, 0.7), smoothstep(0.62, 0.8, p) * 0.5);   // drier, yellower patches
        diffuseColor.rgb = c;
      }`);
  };
  mat.customProgramCacheKey = () => 'eonGrass1';
  return mat;
}
// asphalt (the one big ground plane): patch repairs, wear and stains at a scale the tiling texture can't show
function asphaltMat(mat) {
  mat.onBeforeCompile = sh => {
    worldVaryings(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      {
        vec2 w = sfWP.xz;
        float big = sfF(w * 0.045), mid = sfF(w * 0.18 + 11.0);
        float patchM = smoothstep(0.62, 0.66, sfN(floor(w / 3.0) * 0.37 + 0.5) * 0.6 + mid * 0.5);   // squared-off repairs
        vec3 c = diffuseColor.rgb * (0.9 + 0.2 * (big - 0.5));
        c = mix(c, c * 0.78, patchM * 0.8);
        c *= 1.0 - 0.22 * smoothstep(0.7, 0.85, sfF(w * 0.6 + 4.0)) * step(0.55, mid);   // oil and tyre stains
        diffuseColor.rgb = c;
      }`);
  };
  mat.customProgramCacheKey = () => 'eonAsphalt1';
  return mat;
}

export { asphaltMat, grassMat, paveMat };

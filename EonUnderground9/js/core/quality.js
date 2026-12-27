// Graphics presets.
export const PRESETS = {
  low: { name: 'low', view: 520, haze: 1.9, low: true, tex: 128, scale: 0.75, msaa: 0, shadows: 1024, shadowDist: 90, ao: false, bloomMips: 4, propDist: 110, leaves: 12, traffic: 10, peds: 10, aniso: 2 },
  medium: { name: 'medium', view: 950, haze: 1.25, low: false, tex: 256, scale: 1.15, msaa: 2, shadows: 2048, shadowDist: 150, ao: false, bloomMips: 5, propDist: 150, leaves: 19, traffic: 16, peds: 18, aniso: 4 },
  high: { name: 'high', view: 9999, haze: 1, low: false, tex: 512, scale: 1.5, msaa: 4, shadows: 2560, shadowDist: 240, ao: true, bloomMips: 6, propDist: 190, leaves: 26, traffic: 22, peds: 26, aniso: 8 },
  ultra: { name: 'ultra', view: 9999, haze: 1, low: false, tex: 512, scale: 2, msaa: 4, shadows: 4096, shadowDist: 320, ao: true, bloomMips: 6, propDist: 240, leaves: 32, traffic: 28, peds: 34, aniso: 16 },
};
export function guessQuality() {
  const touch = matchMedia('(pointer: coarse)').matches; if (touch) return (navigator.hardwareConcurrency || 4) >= 8 ? 'medium' : 'low';
  try { const g = document.createElement('canvas').getContext('webgl2'), e = g.getExtension('WEBGL_debug_renderer_info'), n = e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''; if (/swiftshader|llvmpipe|basic render/i.test(n)) return 'low'; if (/rtx|radeon rx|apple m[1-9]|arc\(tm\) a/i.test(n)) return 'high'; if (/intel.*(uhd|hd graphics)/i.test(n)) return 'low'; } catch { /* keep default */ }
  return 'medium';
}

// data/looks.js — player and story-cast appearance data
// Code moved verbatim from the single-file EonCity.html (former section 07_story)
import { hooks, defineHooks } from '../core/hooks.js';
import { pick } from '../core/utils.js';
import { HAIRS, SKINS } from '../entities/human.js';
// =====================================================================
//  STORY — phone & texts, cutscenes with subtitles, 8-job campaign
// =====================================================================

// ---------------------------------------------------------------- cast
const PLAYER_LOOK = { hero: true, shirt: 0x303236, jacket: 0x1d1d20, pants: 0x2b2d32, shoes: 0x141414, skin: 0xd2a07c, hair: 0x211913, beardColor: 0x2e2520, hairStyle: 'messy', beard: true, belt: 0x4b3222, build: 1.04, armed: true };
const CAST = {
  you: { name: 'YOU', color: '#2fd4c4', pitch: 0.95, look: null },
  rosa: { name: 'ROSA VEGA', color: '#ff4d6d', pitch: 1.35, look: { shirt: 0xb3122e, sleeves: 0xb3122e, pants: 0x1a1a1a, skin: 0xd8a47f, hair: 0x1a1010, shades: true, female: true, hairStyle: 'long', jacket: 0x1a1a1a, shoes: 0x1a1a1a } },
  vinnie: { name: 'VINNIE RUSSO', color: '#ff9a3d', pitch: 0.8, look: { shirt: 0x34507a, sleeves: 0x34507a, pants: 0x34507a, skin: 0xf1c9a5, cap: true, capColor: 0x6a6a6a, beard: true, hair: 0x3a2516, shoes: 0x5a3a22, build: 1.07 } },
  hale: { name: 'CAPTAIN HALE', color: '#6cb6ff', pitch: 0.7, look: { shirt: 0x2b4c8c, sleeves: 0x2b4c8c, pants: 0x161d2e, skin: 0xe6b89a, cap: true, capColor: 0x101a33, badge: true, belt: 0x111111, hair: 0x888888, stubble: true, build: 1.05 } },
  dex: { name: 'DEX', color: '#5cff8a', pitch: 1.55, look: { shirt: 0x2f8a5a, sleeves: 0x2f8a5a, pants: 0x3d3d48, skin: 0x8a5a3c, beanie: 0x1c1c1c, sleeves: 0x8a5a3c, shorts: true, shoes: 0xf2f2f2, build: 0.95 } },
  lin: { name: 'MAMA LIN', color: '#c38bff', pitch: 1.2, look: { shirt: 0x6a2f8a, sleeves: 0x6a2f8a, pants: 0x111111, skin: 0xf1c9a5, hair: 0x9a9a9a, female: true, hairStyle: 'bun', skirt: true, build: 0.92 } },
  viktor: { name: 'VIKTOR KRANE', color: '#ff3b3b', pitch: 0.6, look: { shirt: 0x1a1a1a, sleeves: 0xeeeeee, pants: 0xeeeeee, skin: 0xe6b89a, hair: 0x0a0a0a, shades: true, hat: 0x222222, armed: true, jacket: 0xeeeeee, hairStyle: 'slick', beard: true, shoes: 0x111111, watch: 0xe0c04a, build: 1.06 } },
  tito: { name: 'TITO', color: '#ffd23d', pitch: 1.6, look: { shirt: 0xffc23d, pants: 0x3a5a8a, skin: 0xd8a47f, hair: 0x2a1a10, hairStyle: 'afro', sleeves: 0xd8a47f, shoes: 0xf2f2f2, build: 0.96 } },
  moss: { name: 'DET. MOSS', color: '#9fb3c8', pitch: 0.85, look: { shirt: 0x5a5148, sleeves: 0x5a5148, pants: 0x2b2b2b, skin: 0xe6b89a, hair: 0x6a4a2a, armed: true, jacket: 0x7a6a52, hairStyle: 'short', stubble: true, shoes: 0x3a2516 } },
  shop: { name: 'SHOPKEEPER', color: '#ffd23d', pitch: 1.1 },
  dealer: { name: 'DEALER', color: '#ff8a8a', pitch: 0.9 },
  serpent: { name: 'SERPENT', color: '#5cff8a', pitch: 0.8 },
  guard: { name: 'GUARD', color: '#9fb3c8', pitch: 0.8 },
  nitro: { name: 'NITRO', color: '#ff8a30', pitch: 1.3 },
  host: { name: 'MC', color: '#ff4fd8', pitch: 1.1 },
  dancer: { name: 'STARLA', color: '#ff8ad8', pitch: 1.4 },
  bartender: { name: 'BARTENDER', color: '#ffc23d', pitch: 1.2 },
  dj: { name: 'DJ NOVA', color: '#22e4ff', pitch: 0.9 },
  fixer: { name: 'THE FIXER', color: '#ff2e88', pitch: 0.75 },
  dispatch: { name: 'EON CABS', color: '#ffd23d', pitch: 1 },
};
const SERPENT_LOOK = () => ({ shirt: 0x1f6b3a, sleeves: 0x1f6b3a, pants: 0x111111, skin: pick(SKINS), beanie: Math.random() < 0.5 ? 0x111111 : undefined, hair: pick(HAIRS), armed: true });
const castOf = id => CAST[id] || { name: String(id).toUpperCase(), color: '#ffd23d', pitch: 1 };

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get PLAYER_LOOK() { return PLAYER_LOOK; } });

export { CAST, PLAYER_LOOK, SERPENT_LOOK, castOf };

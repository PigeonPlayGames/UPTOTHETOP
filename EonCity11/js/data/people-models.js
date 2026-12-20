// data/people-models.js — humanoid base models for civilians: Mixamo-rigged .glb files next to index.html.
// Every civilian is built from one of these, reshaped (slim / average / heavy / athletic, height, face), recoloured
// (skin tone, hair, beard, every garment — the colours are learned from each model's own texture) and dressed up
// with hats, glasses, bags, skirts and so on.
// To add a model: put the .glb beside index.html and add a line here.
//   sex: 'm' | 'f'            the model's own body (a person of the other sex can still be reshaped from it)
//   age: 'adult' | 'old'      which civilians it is used for ('adult' also covers young people)
//   height: metres            average height of the people made from it (each person varies ±5%)
//   skin: [native, lo, hi]    the model's own skin tone and the range it may be re-tinted to, as indices into the
//                             game's skin palette (entities/people SKINS2: 0 fairest … 11 deepest)
//   beard: 0..1               how much beard the model already has (0 = clean-shaven: beards are painted on)
//   glasses: true             the model already wears glasses (no extra ones are added)
//   bareArms: true            the model's own top has short sleeves (long sleeves are painted on when needed)
//   role: 'gang'              only used for that kind of person (gang members), never for civilians
//   hemY: metres              height of the jacket hem (for outfits too dark to tell jacket from trousers by colour)
//   masked: true              the face is covered (no talking mouth); gloves: true  hands are gloved (skin from the face)
//   gear: true                flatten pouches and holsters on the hips (for models wearing kit)
//   hairs: [colours]          hair colours that suit the model (default: any)
//   weight: how often it is picked among the models that fit
const PEOPLE_MODELS = [
  { url: 'Man1.glb', sex: 'm', age: 'adult', height: 1.8, skin: [2, 0, 6], beard: 0.8, weight: 1 },
  { url: 'Man2.glb', sex: 'm', age: 'adult', height: 1.8, skin: [9, 6, 11], beard: 1, hairs: [0x0e0b09, 0x15110e, 0x1c1410, 0x2a1d14, 0x3a2516], weight: 1 },
  { url: 'Woman1.glb', sex: 'f', age: 'adult', height: 1.66, skin: [2, 0, 7], beard: 0, bareArms: true, weight: 1 },
  { url: 'ManOld.glb', sex: 'm', age: 'old', height: 1.74, skin: [1, 0, 5], beard: 0, weight: 1 },
  { url: 'Womanold.glb', sex: 'f', age: 'old', height: 1.61, skin: [1, 0, 5], beard: 0, glasses: true, weight: 1 },
  // gang members only (role: 'gang'): London roadman look — puffer jacket over a hoodie, ski mask, joggers, gloves
  { url: 'Gangster1.glb', sex: 'm', age: 'adult', height: 1.8, role: 'gang', masked: true, gloves: true, hemY: 0.952, skin: [4, 0, 11], weight: 1 },
];

export { PEOPLE_MODELS };

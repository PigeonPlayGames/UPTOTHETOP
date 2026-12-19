// data/people-models.js — humanoid base models for civilians: Mixamo-rigged .glb files next to index.html.
// Every civilian is built from one of these, reshaped (man/woman, slim/average/heavy/athletic, height, face) and
// recoloured (skin, hair, beard, clothes), with hair styles, hats, glasses, bags and skirts added on top.
// To add a model: put the .glb beside index.html and add a line here. sex: 'm' | 'f' — the base's own body;
// either can still be reshaped into the other. weight: how often it is picked relative to the others.
const PEOPLE_MODELS = [
  { url: 'ChristianCroft.glb', sex: 'm', weight: 1 },
];

export { PEOPLE_MODELS };

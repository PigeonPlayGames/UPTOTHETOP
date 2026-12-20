// data/vehicles.js — car type table (CAR_TYPES, TRAFFIC_TYPES)
// Code moved verbatim from the single-file EonCity.html (former section 03_actors)


// ---------------------------------------------------------------- vehicles
const CAR_TYPES = {
  sedan: { name: 'Vesta Sedan', L: 4.5, W: 1.9, H: 0.6, cabL: 2.3, cabH: 0.55, cabZ: -0.15, max: 40, acc: 15, grip: 7, turn: 2.1, mass: 1.2, hp: 100, colors: [0x9b1b1b, 0x1f3f75, 0xd9d9d9, 0x2a2a2a, 0x6b7f4a, 0x7d6a52, 0x4a5568, 0xc4b28a, 0x2f6f73] },
  sports: { name: 'Nova GT', L: 4.4, W: 2.0, H: 0.46, cabL: 1.9, cabH: 0.42, cabZ: -0.35, max: 56, acc: 25, grip: 8.6, turn: 2.35, mass: 1.0, hp: 80, spoiler: true, colors: [0xff2e88, 0xffc23d, 0x22e4ff, 0xff4d1a, 0xf2f2f2, 0x8a2be2] },
  muscle: { name: 'Brawler', L: 4.8, W: 2.0, H: 0.62, cabL: 2.0, cabH: 0.46, cabZ: -0.45, max: 50, acc: 22, grip: 5.6, turn: 2.0, mass: 1.4, hp: 110, stripes: true, colors: [0x1a1a1a, 0xd42a2a, 0x2a6bd4, 0xe0a020, 0x2f6b3a] },
  taxi: { name: 'Cabbie', L: 4.6, W: 1.9, H: 0.6, cabL: 2.3, cabH: 0.55, cabZ: -0.15, max: 38, acc: 14, grip: 7, turn: 2.1, mass: 1.2, hp: 100, taxi: true, colors: [0xf2c200] },
  van: { name: 'Mule Van', L: 5.3, W: 2.15, H: 1.55, max: 31, acc: 10, grip: 6, turn: 1.7, mass: 2.2, hp: 150, van: true, colors: [0xe8e8e8, 0x3a5a8a, 0x8a3a3a, 0x5a6a4a] },
  police: { name: 'Interceptor', L: 4.7, W: 1.95, H: 0.6, cabL: 2.3, cabH: 0.52, cabZ: -0.15, max: 52, acc: 21, grip: 8, turn: 2.25, mass: 1.5, hp: 140, police: true, colors: [0x15171c] },
  suv: { name: 'Badlander', L: 4.35, W: 2.2, H: 1.0, cabL: 2.6, cabH: 0.75, cabZ: -0.2, max: 44, acc: 18, grip: 7.8, turn: 2.0, mass: 1.9, hp: 170, glb: true, colors: [0xffffff, 0xc8d6ff, 0xffd2c4, 0x9a9a9a, 0xf0e6c8] },
  swat: { name: 'Enforcer', L: 5.4, W: 2.2, H: 1.6, max: 42, acc: 15, grip: 6.5, turn: 1.8, mass: 2.6, hp: 220, van: true, police: true, colors: [0x1d2129] },
};
const TRAFFIC_TYPES = ['sedan', 'sedan', 'sedan', 'taxi', 'van', 'sports', 'muscle', 'sedan', 'taxi', 'sedan', 'van'];

export { CAR_TYPES, TRAFFIC_TYPES };

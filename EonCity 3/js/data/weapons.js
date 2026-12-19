// data/weapons.js — weapon table
// Code moved verbatim from the single-file EonCity.html (former section 04_play)

// =====================================================================
//  PLAY — player, weapons, pedestrians, traffic, police & wanted level
// =====================================================================
const WEAPONS = {
  fist: { name: 'FISTS', dmg: 16, rate: 2.6, melee: true },
  pistol: { name: 'PISTOL', dmg: 28, rate: 4.5, mag: 12, spread: 0.01, reload: 1.2, pellets: 1, auto: false, range: 150 },
  smg: { name: 'SMG', dmg: 16, rate: 11, mag: 30, spread: 0.03, reload: 1.6, pellets: 1, auto: true, range: 120 },
  shotgun: { name: 'SHOTGUN', dmg: 14, rate: 1.3, mag: 6, spread: 0.075, reload: 2.0, pellets: 8, auto: false, range: 45 },
};
const WEAPON_ORDER = ['fist', 'pistol', 'smg', 'shotgun'];

export { WEAPONS, WEAPON_ORDER };

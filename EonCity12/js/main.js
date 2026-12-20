// main.js — entry point: per-frame simulate(), the frame loop, boot() and the window.__eon debug hook
// Code moved verbatim from the single-file EonCity.html (former section 05_game)
// load every module in the original start-up order (see CLAUDE.md)
import './core/utils.js';
import './core/settings.js';
import './core/state.js';
import './core/renderer.js';
import './core/post.js';
import './core/input.js';
import './audio/audio-core.js';
import './audio/sfx.js';
import './audio/engine.js';
import './audio/radio.js';
import './audio/vocal.js';
import './world/grid.js';
import './world/textures.js';
import './world/building-shader.js';
import './world/surfaces.js';
import './world/batches.js';
import './world/city.js';
import './world/sky.js';
import './core/particles.js';
import './core/gltf.js';
import './entities/human.js';
import './entities/body-language.js';
import './data/vehicles.js';
import './entities/vehicle.js';
import './world/navigation.js';
import './data/weapons.js';
import './gameplay/player.js';
import './gameplay/combat.js';
import './gameplay/peds.js';
import './gameplay/traffic.js';
import './gameplay/police.js';
import './ui/hud.js';
import './gameplay/interactions.js';
import './gameplay/shop.js';
import './gameplay/pickups.js';
import './gameplay/missions.js';
import './gameplay/respawn.js';
import './ui/menus.js';
import './ui/map.js';
import './gameplay/camera.js';
import './audio/music.js';
import './gameplay/saves.js';
import './gameplay/chips.js';
import './ui/gps.js';
import './gameplay/side-jobs.js';
import './gameplay/garage.js';
import './ui/touch-ui.js';
import './data/looks.js';
import './data/people-models.js';
import './gameplay/dialogue.js';
import './gameplay/phone.js';
import './gameplay/cutscenes.js';
import './gameplay/story.js';
import './gameplay/club.js';
import './entities/glb-cars.js';
import './ui/gamepad-ui.js';
import './ui/settings-ui.js';
import './world/weather.js';
import './gameplay/helicopter.js';
import './core/performance.js';
import './world/roadworks.js';
import './gameplay/stunts.js';
import './gameplay/business.js';
import './gameplay/dealer.js';
import './gameplay/city-life.js';
import './world/metro.js';
import './world/interiors.js';
import './world/signals.js';
import './gameplay/streetlife.js';
import './gameplay/gangs.js';
import './world/environment.js';
import './entities/car-models.js';
import './audio/ambience.js';
import './world/island.js';
import './gameplay/island-life.js';
import './world/mainland.js';
import './world/trees.js';
import './world/airport.js';
import './entities/planes.js';
import './entities/hero.js';
import './entities/avatar.js';
import './gameplay/car-entry.js';
import './entities/hero-moves.js';
import './entities/hero-life.js';
import './world/water.js';
import './entities/car-lamps.js';
import './entities/people.js';
import './entities/glb-gear.js';
import './entities/glb-people.js';
import './entities/car-physics.js';
import './entities/dogs.js';
import './gameplay/voices.js';
import './gameplay/crowd.js';

import { updateCrowd } from './gameplay/crowd.js';
import { hooks, defineHooks } from './core/hooks.js';
import { $, V3, clamp, lerp } from './core/utils.js';
import { LOADS, loadProgress } from './core/gltf.js';
import { settings } from './core/settings.js';
import { game } from './core/state.js';
import { applyQuality, camera, renderer, scene } from './core/renderer.js';
import { I, frameNo, keys, mouse, pressed, readInput, setFrameNo, touch } from './core/input.js';
import { A2, AC } from './audio/audio-core.js';
import { SFX } from './audio/sfx.js';
import { engineUpdate, setEngine } from './audio/engine.js';
import { STATIONS, radio } from './audio/radio.js';
import { allBoxes, blocks } from './world/grid.js';
import { bDash, bWhite } from './world/batches.js';
import { cornerPos, generateCity, groundAt, lampMeshes, lineClear } from './world/city.js';
import { NIGHT, updateSky } from './world/sky.js';
import { renderFrame } from './core/post.js';
import { animMarker, flash, glow, smoke, updateTracers } from './core/particles.js';
import { Human, randomCivLook } from './entities/human.js';
import { Vehicle, headMat, tailMat, vehicles } from './entities/vehicle.js';
import { cam, damagePlayer, enterVehicle, exitVehicle, focusPos, player, updatePlayer } from './gameplay/player.js';
import { playerFire, switchWeapon } from './gameplay/combat.js';
import { Ped, managePeds, peds } from './gameplay/peds.js';
import { manageLots, manageTraffic, updateVehicles } from './gameplay/traffic.js';
import { ROADBLOCKS, copTarget, crime, setStars, spawnRoadblock, updateWanted, wanted } from './gameplay/police.js';
import { setPrompt, setVis, updateHUD } from './ui/hud.js';
import { POI, buildPOIs, checkInteractions, setSprayCD, sprayCD } from './gameplay/interactions.js';
import { closeShop, openShop, shopInput } from './gameplay/shop.js';
import { pickups, placeWorldPickups, updatePickups } from './gameplay/pickups.js';
import { endMission, mission, startMission } from './gameplay/missions.js';
import { updateDown } from './gameplay/respawn.js';
import { newGame, pauseGame, resumeGame, showMenu, wireMenus } from './ui/menus.js';
import { buildMapCanvas, closeMap, drawBigMap, mapInput, openMap } from './ui/map.js';
import { headlight, menuCamera, updateCamera } from './gameplay/camera.js';
import { menuMusic } from './audio/music.js';
import { buildSave, closeSlots, migrateLegacy, readSlot, saveTo } from './gameplay/saves.js';
import { chips, placeChips, updateChips } from './gameplay/chips.js';
import { clearWaypoint, gps, setWaypoint, updateGPS } from './ui/gps.js';
import { startSide } from './gameplay/side-jobs.js';
import { openGarage, storeCar } from './gameplay/garage.js';
import { CAST, PLAYER_LOOK } from './data/looks.js';
import { updateSubs } from './gameplay/dialogue.js';
import { closePhone, openPhone, phoneInput } from './gameplay/phone.js';
import { cineUpdate } from './gameplay/cutscenes.js';
import { SPOTS, STORY, buildStoryProps, meet, spotOf, updateStory } from './gameplay/story.js';
import { CLUB, applyDrunk, buildClub, buildClubEntrance, updateClub } from './gameplay/club.js';
import { glbParts, loadGlbCars } from './entities/glb-cars.js';
import { drawMapCursor, gamepadUI, mapCursor, mapPadInput, navEl, setNavEl } from './ui/gamepad-ui.js';
import { wireSettings } from './ui/settings-ui.js';
import { updateWeather, weather } from './world/weather.js';
import { heli, heliSees, updateHeli } from './gameplay/helicopter.js';
import { dynRes, updateDynRes } from './core/performance.js';
import { RAMPS } from './world/roadworks.js';
import { stunt, updateStunt } from './gameplay/stunts.js';
import { BIZ, owns } from './gameplay/business.js';
import { DEALER } from './gameplay/dealer.js';
import { buildCityLife, updateCityLife } from './gameplay/city-life.js';
import { METRO, buildMetro, drawMetroOnMap, metroAt, metroStep, startRide, updateMetro } from './world/metro.js';
import { STORE, TOWER, buildInteriors, liftStep, rideLift, scopeStep, surfaceAt, updateInteriors, useScope } from './world/interiors.js';
import { SIG, sigState } from './world/signals.js';
import { REACT, buildStreetLife, updateStreetLife, witness } from './gameplay/streetlife.js';
import { GANGS, GANGSTATE, TAGS, gangAlert, gangLook, spawnGangster } from './gameplay/gangs.js';
import { buildEnvironment } from './world/environment.js';
import { updateAudio2 } from './audio/ambience.js';
import { ISL, drawIslandOnMap, isLand, islandH } from './world/island.js';
import { buildIsland, startHillClimb, updateIslandLife } from './gameplay/island-life.js';
import { buildMainland, updateMainland } from './world/mainland.js';
import { TREEKIT, updateTrees } from './world/trees.js';
import { AP, buildAirport, updateAirport } from './world/airport.js';
import { enterPlane, exitPlane, planeHitsSolid, planeInput } from './entities/planes.js';
import { AV, loadHeroAvatar, updateHeroAvatar } from './entities/avatar.js';
import { updateDoors } from './gameplay/car-entry.js';
import { WATER_OK, WATER_Y, setWATER_OK } from './world/water.js';
import { GLB_LAMP } from './entities/car-lamps.js';
import { updatePeopleLod, updateFaces } from './entities/people.js';
import { GP, loadGlbPeople, updateGlbPeople } from './entities/glb-people.js';
import { blOf, setStance, playGesture, standLayer, lookAt, GESTURES, STANCES } from './entities/body-language.js';
const BL = { blOf, setStance, playGesture, standLayer, lookAt, GESTURES, STANCES };
import { SKID } from './entities/car-physics.js';

// ---------------------------------------------------------------- main loop
function simulate(dt) {
  setWATER_OK(false);
  game.dtLast = dt;
  game.elapsed += dt;
  game.time = (game.time + dt / 60) % 24;
  setSprayCD(sprayCD - (dt));
  manageTraffic(dt); managePeds(dt);
  if (Math.floor(game.elapsed * 2) !== Math.floor((game.elapsed - dt) * 2)) manageLots();
  updateVehicles(dt);
  for (let i = peds.length - 1; i >= 0; i--) peds[i].update(dt);
  updateCrowd(dt);
  updateWanted(dt);
  updatePickups(dt);
  for (const o of POI) animMarker(o.marker, game.elapsed);
  updateClub(dt);
  updateWeather(dt); updateHeli(dt); updateCityLife(dt); updateMetro(dt); updateInteriors(dt); updateStreetLife(dt); updateAudio2(dt); updateIslandLife(dt); updateMainland(dt); updateTrees(); updateAirport(dt); updatePeopleLod(dt); updateFaces(dt); updateGlbPeople();
  if (mission) { for (const mk of mission.markers) animMarker(mk, game.elapsed); }
  smoke.update(dt); glow.update(dt); updateTracers(dt);
  flash.intensity *= Math.exp(-dt * 9);
  headMat.emissiveIntensity = lerp(0.4, 3.2, NIGHT); tailMat.emissiveIntensity = lerp(0.5, 2.2, NIGHT); GLB_LAMP.head.value = lerp(0.25, 2.6, NIGHT); GLB_LAMP.tail.value = lerp(0.45, 2.2, NIGHT);
}
function playStep(dt) {
  if (I.map) { openMap(); return; }
  if (I.phone) { openPhone(); return; }
  checkInteractions();
  if (game.state !== 'play') return;
  game.autoT = (game.autoT || 0) + dt;
  if (game.autoT > 60 && !mission && wanted.stars === 0 && !player.dead) { game.autoT = 0; saveTo('auto', true); }
  updateGPS(dt); updateChips(dt); updateStory(dt); updateSubs(dt);
  applyDrunk();
  updatePlayer(dt);
  simulate(dt);
  if (mission && mission.update) mission.update(dt);
  updateCamera(dt);
  const v = player.car;
  if (v && AC) engineUpdate(v, dt); else setEngine(false);
  headlight.intensity = v ? NIGHT * 60 : 0;
  if (v) { const [fx, fz] = v.fwd(); headlight.position.set(v.pos.x + fx * 2.2, 1.0, v.pos.z + fz * 2.2); headlight.target.position.set(v.pos.x + fx * 20, 0, v.pos.z + fz * 20); headlight.target.updateMatrixWorld(); }
}
let last = performance.now(), fpsAcc = 0, fpsN = 0, menuLook = null;
const _menuFocus = new V3(0, 0, 0);
function frame(now) {
  requestAnimationFrame(frame); setFrameNo(frameNo + 1);
  let rdt = (now - last) / 1000; last = now;
  const dt = Math.min(0.05, Math.max(0.0001, rdt));
  fpsAcc += rdt; fpsN++; if (fpsAcc > 1) { game.fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
  const st = game.state;
  if (st === 'play') {
    readInput(dt, !!(player.car || player.plane));
    if (I.pause) { pauseGame(); }
    else { updateStunt(dt); playStep(dt * (game.slow || 1)); }
    updateHUD();
  } else if (st === 'lift') {
    liftStep(dt); updateHUD();
  } else if (st === 'scope') {
    scopeStep(dt);
  } else if (st === 'metro') {
    readInput(dt, false); metroStep(dt); updateHUD();
  } else if (st === 'down') {
    simulate(dt); updateDown(dt); updateCamera(dt); updateHUD(); setPrompt(null);
  } else if (st === 'menu') {
    simulate(dt); menuCamera(dt);
    if (pressed.Escape) { $('slots').classList.add('hidden'); $('controls').classList.add('hidden'); $('settings').classList.add('hidden'); }
    setVis('sub', false);
    for (const k in pressed) delete pressed[k];
  } else if (st === 'shop') { shopInput(); }
  else if (st === 'map') { mapInput(); mapPadInput(dt); drawBigMap(); drawMapCursor(); }
  else if (st === 'cutscene') { cineUpdate(dt); }
  else if (st === 'phone') { phoneInput(); }
  else if (st === 'slots') { if (pressed.Escape) closeSlots(); for (const k in pressed) delete pressed[k]; }
  else if (st === 'pause') {
    const overlay = !$('controls').classList.contains('hidden') || !$('slots').classList.contains('hidden') || !$('settings').classList.contains('hidden');
    if (overlay && pressed.Escape) { $('controls').classList.add('hidden'); $('slots').classList.add('hidden'); $('settings').classList.add('hidden'); }
    else if (pressed.KeyP && !overlay) resumeGame();
    for (const k in pressed) delete pressed[k]; for (const k in touch.btnPressed) delete touch.btnPressed[k];
  }
  if (st !== 'play' && st !== 'map' && st !== 'cutscene' && st !== 'down') gamepadUI(dt); else if (navEl) { navEl.classList.remove('gpf'); setNavEl(null); }
  if (st === 'play') updateDynRes(rdt);
  // menu: fixed shadow focus, no hairline road markings (they shimmer from the high orbit), deeper near plane
  const inMenu = st === 'menu';
  if (menuLook !== inMenu) { menuLook = inMenu; bDash.mesh.visible = bWhite.mesh.visible = lampMeshes.pool.visible = !inMenu; }
  const nearT = inMenu ? 2 : 0.3; if (camera.near !== nearT) { camera.near = nearT; camera.updateProjectionMatrix(); }
  updateSky(inMenu ? _menuFocus : focusPos());
  updateHeroAvatar(dt); updateDoors(dt);
  renderFrame(NIGHT);   // bloom, grade and vignette on high quality (core/post.js)
}
// ---------------------------------------------------------------- boot
function boot() {
  generateCity();
  buildEnvironment();
  buildPOIs();
  placeChips();
  buildStoryProps();
  buildClub();
  buildClubEntrance();
  buildCityLife();
  buildMetro();
  buildInteriors();
  buildStreetLife();
  buildIsland(); buildMainland(); buildAirport();
  loadHeroAvatar(); loadGlbPeople();
  loadGlbCars();
  migrateLegacy();
  placeWorldPickups();
  buildMapCanvas(); drawMetroOnMap(); drawIslandOnMap();
  wireMenus();
  wireSettings();
  applyQuality();
  // wait for the models (player, people, cars) behind the loading screen, then fill the streets and open the menu
  waitForAssets(() => {
    player.pos.set(0, 0, 0);
    for (let k = 0; k < 60; k++) { manageTraffic(0.016); managePeds(0.016); }
    try { updateGlbPeople(); renderer.compile(scene, camera); } catch (e) { }   // build the shaders now, not on the first frame
    $('loading').classList.add('hidden');
    showMenu();
  });
  requestAnimationFrame(frame);
}
// the loading screen: a real progress bar over every .glb being loaded; after 25 s a "start anyway" button
// (anything still loading then pops in when it arrives)
function waitForAssets(go) {
  const el = $('loading'), bar = $('loadBar'), txt = $('loadTxt'), t0 = performance.now(); let fin = false;
  el.classList.add('det');
  const finish = () => { if (fin) return; fin = true; clearInterval(iv); go(); };
  const iv = setInterval(() => {
    const P = loadProgress(), mb = [...LOADS.values()].reduce((a, L) => a + (L.done ? L.total : L.got), 0) / 1048576;
    bar.style.width = (8 + 92 * clamp(P.frac, 0, 1)).toFixed(1) + '%';
    txt.textContent = P.done < P.of ? 'Loading characters and cars  ' + P.done + ' / ' + P.of + (mb > 0.1 ? '  ·  ' + mb.toFixed(1) + ' MB' : '') : 'Getting the streets ready…';
    if (P.done >= P.of) { setTimeout(finish, 60); return; }
    if (performance.now() - t0 > 25000 && !$('loadSkip')) {
      const b = document.createElement('button'); b.id = 'loadSkip'; b.className = 'btn'; b.textContent = 'START ANYWAY'; b.onclick = finish; el.appendChild(b);
    }
  }, 100);
}
window.__eon = { GP, updateGlbPeople, cornerPos, get voices() { return { SPEAK: hooks.SPEAK }; }, get VOICE() { return hooks.VOICE; }, BL, updateFaces, get HL() { return hooks.HL; }, crowdDensity: () => hooks.crowdDensity(), get CROWD2() { return hooks.CROWD; }, get crowdDbg() { return hooks.crowdDbg; }, gangLook, Ped, SKIDN: () => SKID.mesh ? SKID.mesh.count : 0, get WATER_Y() { return WATER_Y; }, exitPlane2: () => exitPlane(), get glbParts2() { return glbParts; }, get AV() { return AV; }, damagePlayer, get AP() { return AP; }, planeHitsSolid, get allBoxes() { return allBoxes; }, enterPlane, exitPlane, planeInput, get TREEKIT() { return TREEKIT; }, game, player, vehicles, peds, wanted, POI, blocks, startMission, newGame, setStars, crime, I, get mission() { return mission; }, endMission, enterVehicle, exitVehicle, cam, settings, renderer, camera, mouse, get glbParts() { return glbParts; }, playerFire, switchWeapon, simulate, openShop, closeShop, pickups, updateVehicles, keys, get chips() { return chips; }, openMap, closeMap, startSide, saveTo, readSlot, get gps() { return gps; }, setWaypoint, get menuMusic() { return menuMusic; }, storeCar, openGarage, touch, buildSave, get STORY() { return STORY; }, get meet() { return meet; }, openPhone, closePhone, spotOf, get SPOTS() { return SPOTS; }, get CLUB() { return CLUB; }, get heli() { return heli; }, get weather() { return weather; }, get dynRes() { return dynRes; }, get navEl() { return navEl; }, get mapCursor() { return mapCursor; }, updateSky, heliSees, lineClear, get RAMPS() { return RAMPS; }, Vehicle, get BIZ() { return BIZ; }, get DEALER() { return DEALER; }, get stunt() { return stunt; }, get METRO() { return METRO; }, get ISL() { return ISL; }, scene, get V3() { return V3; }, islandH, isLand, startHillClimb, groundAt, setWaypoint, clearWaypoint, get gps() { return gps; }, get mission() { return mission; }, get AC() { return AC; }, get A2() { return A2; }, SFX, get radio() { return radio; }, STATIONS, Human, randomCivLook, get CAST() { return CAST; }, get PLAYER_LOOK() { return PLAYER_LOOK; }, get GANGS() { return GANGS; }, get TAGS() { return TAGS; }, get GANGSTATE() { return GANGSTATE; }, get ROADBLOCKS() { return ROADBLOCKS; }, get SIG() { return SIG; }, sigState, spawnGangster, gangAlert, spawnRoadblock, get witness() { return witness; }, copTarget, get REACT() { return REACT; }, get TOWER() { return TOWER; }, get STORE() { return STORE; }, rideLift, useScope, surfaceAt, get glbParts() { return glbParts; }, startRide, metroAt, owns: id => owns(id), buildSave, saveTo, readSlot, get POIs() { return POI; }, tick(n, dt = 1 / 60) { for (let i = 0; i < n; i++) { if (game.state === 'play') { readInput(dt, !!player.car); playStep(dt); } else if (game.state === 'down') { simulate(dt); updateDown(dt); } } } };
requestAnimationFrame(() => setTimeout(() => {
  try { boot(); }
  catch (e) { console.error(e); $('loading').innerHTML = '<div style="max-width:80vw;text-align:center;line-height:1.4">Eon City could not start on this device.<br><small style="font-family:var(--ui);letter-spacing:0">' + (e && e.message || e) + '</small></div>'; }
}, 30));

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get simulate() { return simulate; } });

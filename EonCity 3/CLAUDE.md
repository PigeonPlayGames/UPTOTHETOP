# Eon City — project guide

GTA-style 3D browser game for the Eon Games site. Plain HTML/CSS/JS with **native ES modules** and
Three.js r169 from the CDN (import map in `index.html`). **No build step and no Firebase.**

## Running
- ES modules only load over http(s). GitHub Pages works. Locally run `python -m http.server` in this
  folder and open `http://localhost:8000/`. Double-clicking `index.html` (`file://`) will not work.
- Assets sit beside `index.html` and are loaded by relative path: `SUV1.glb`, `VauxhallVivaro.glb`,
  `ChristianCroft.glb` (player avatar; the built-in hero is the fallback), `eoncity.mp3` (menu music).

## Folder structure
```
index.html      HTML shell: loading screen, HUD, phone, touch controls, menus. JS finds ~90 elements by id
styles.css      all styling
js/main.js      entry point: imports every module in load order, simulate(), frame loop, boot(), window.__eon
js/core/        hooks (late binding), utils (maths, seeded RNG, $), settings, state (game), renderer
                (renderer/scene/camera), input (keyboard/mouse/gamepad/touch → I), particles, performance
js/data/        plain tables: vehicles (CAR_TYPES), weapons (WEAPONS), looks (PLAYER_LOOK, CAST)
js/audio/       audio-core (AudioContext, buses, tone/noise), sfx (SFX.*), engine, radio (STATIONS),
                ambience, music
js/world/       grid (city constants, blocks, allBoxes, worldGroup), textures, building-shader, batches,
                city (generation, groundAt, collideCircle), sky (day/night, NIGHT), navigation (lanes),
                weather, roadworks, metro, interiors (surfaceAt), signals, environment, island, mainland,
                trees, airport, water
js/entities/    human (rig + animation), people (civilian models), hero / avatar / hero-moves (player),
                vehicle (Vehicle class), car-models, glb-cars, car-lamps, car-physics, dogs, planes
js/gameplay/    player, combat, peds (Ped class + AI), traffic, police, interactions, shop, pickups,
                missions, respawn, camera, saves, chips, side-jobs, garage, dialogue, phone, cutscenes,
                story, club, helicopter, stunts, business, dealer, city-life, streetlife, gangs,
                island-life, car-entry, crowd (civilian life: groups, scenes, reactions, voices)
js/ui/          hud, menus, map (minimap + big map), gps, touch-ui, gamepad-ui, settings-ui
```
Each module starts with a one-line description of what it holds.

## The load-order rule (the one thing that can break the game)
1. `main.js` imports every module in a fixed **load order** (its list of bare `import '…'` lines).
   That order matches the original single-file game, and start-up code depends on it.
2. A module may only `import` from modules **earlier** in that list.
3. To use something from a **later** module, call it through `hooks`, e.g. `hooks.openMap()`. The
   later module registers it at its end: `defineHooks({ get openMap() { return openMap; } })`.
   Getters keep values live.
4. Code that runs at load (top-level `const x = f()` or statements) may only use earlier modules.
   `hooks.*` is for code that runs later: functions called during play, event handlers, update loops.
5. New module: add its `import` line to `main.js` at a position that satisfies rules 2–4, usually just
   before its first user. Add its per-frame update call to `simulate()` in `main.js` if it has one,
   and its build call to `boot()` if it builds world content.

## Setters
An imported variable can't be assigned in another module. Variables written from other modules
have setters in their own module:
`setMission` (gameplay/missions), `setWATER_OK` (world/water), `setNavEl` (ui/gamepad-ui),
`setFrameNo` (core/input), `setSirenN` / `setHornN` (audio/audio-core), `setSprayCD`
(gameplay/interactions), `setSubCur` (gameplay/dialogue).
Reading the variable directly is fine; imports are live.

## Civilians (crowd system)
- Looks: `entities/people` builds each civilian. `randomCivLook2` chooses clothes, including
  `o.pat = [type, colour2, 'top'|'bottom'|'outer']` (1 stripes, 2 plaid, 3 pinstripe, 4 gingham,
  5 dots, 6 camo) and `o.knit`. All people share `peopleMat`. Its shader draws the patterns, fabric
  grain, skin and sheen from the `pat` vertex attribute; `PEOPLE_U.uDay` dims the sheen at night.
  `personalize()` gives each person a walking style (`p.gp`), which `peopleOverlay` applies.
- Behaviour: `gameplay/crowd` loads after car-physics. It does not change the Ped AI directly; it
  plugs in through hooks:
  - `civExtra` (streetlife) calls `hooks.crowdAI(p, dt)` and stops if it returns true. That covers
    groups, scenes, reactions and flee styles.
  - `pedAfterAnimate` calls `hooks.crowdOverlay(p)` for poses.
  - `managePeds` scales its target count by `hooks.crowdDensity()` (time of day and rain) and calls
    `hooks.crowdSpawned(p)` for each new ped.
  - `simulate()` calls `updateCrowd(dt)` (bumps, near misses, onlookers, dogs, contact shadows).
  - `newGame` calls `hooks.resetCrowd()`.
- Per-ped crowd state lives in `cr(p)`: scene, group, react, voice. `CROWD` holds the groups, dogs,
  park benches and shadows. `entities/dogs` builds the dogs and draws their leads.
- Tests reach it through `__eon.CROWD2`, `__eon.crowdDbg` (spawnHangout, makeGroup, startScene,
  react, setHandZ, …) and `__eon.crowdDensity()`.

## Core data structures
- `game` (core/state): `state` ('loading' | 'menu' | 'play' | 'map' | 'pause' | 'shop' | 'slots' |
  'phone' | 'cutscene' | 'metro' | 'lift' | 'scope' | 'down'), `time` (hours 0–24), `elapsed`,
  `timeScale`.
- `settings` (core/settings): quality, sensitivity, volumes, voice, invertY, vibration (localStorage).
- `I` (core/input): this frame's input (move `mx/my`, look, `fire`, `aim`, `enter`, `jump`, …).
- `player` (gameplay/player): `pos`, `vel`, `heading`, `health`, `armor`, `money`, `car`, `plane`,
  `weapon`, `inv`, `stats`, `jobs`, `human` (its Human rig). `cam` is the chase-camera state.
- `vehicles[]` holds `Vehicle` instances (entities/vehicle): `type`, `t` (its CAR_TYPES entry), `pos`,
  `vel` (Vector2 x/z), `heading`, `speed`, `health`, `driver` ('player' | 'ai' | null),
  `ai` ({ mode: 'traffic' | 'chase' | 'flee' | 'race' | 'scripted' | 'parked' | 'leave', … }).
- `peds[]` holds `Ped` instances (gameplay/peds): `kind` ('civ' | 'cop' | 'guard' | 'target' |
  'gang'), `state`, `pos`, `h` (Human).
- `Human` (entities/human): rig `g → body → hips/chest → head/arms/legs`. Poses via
  `animate/pose/relax/die`. Looks come from `entities/people` (civilians) or `entities/hero`.
- `wanted` (gameplay/police): `stars`, `heat`, `seen`. Crimes go through `crime(kind, pos)`.
- `mission` (gameplay/missions): `null` or `{ title, update(dt), markers, blips, giver, … }`.
- World: `worldGroup` (all static world meshes), `blocks[][]` (city blocks), `allBoxes`
  (`{minX,maxX,minZ,maxZ,top}` collision boxes), `groundAt(x,z)` / `surfaceAt(x,z,y)`
  (heights), `collideCircle(pos, r, y)` (collision), `NIGHT` (0 = day … 1 = night).
- Regions: `ISL` (Sunset Isle), `ML` (mainland), `AP` (airport), `METRO`, `TOWER`, `CLUB`.
- `POI` (gameplay/interactions): interaction points and their prompts.
- Audio: `SFX.<name>(…)`, `STATIONS[]` / `radio`, `setEngine/setSiren/setHorn`.

## Coding rules
- Units: metres and seconds, y is up. Heading 0 faces +z: `x += sin(h)`, `z += cos(h)`.
- Three.js: `import * as THREE from 'three'` in each module that uses it. `V3` = `THREE.Vector3`.
- World generation is **seeded** (`srand` / `sr` / `spick` and `mulberry32`). Never call
  `Math.random()` inside generation code, or the city layout changes for everyone.
- Avoid allocating objects inside per-frame code. Reuse scratch vectors (the `_name` constants).
- UI: wire DOM events with `addEventListener` in JS, never inline `onclick`. Keep element ids stable.
- Keep `window.__eon` (in `main.js`) up to date with getters for new systems. The automated tests
  drive the game through it.
- Saves live in localStorage (`gameplay/saves`). If you change the save shape, keep old saves loading.
- Mobile, gamepad and keyboard must all keep working: check touch-ui and gamepad-ui when adding controls.

## Verifying changes
- After any import change, run `node check_modules.js <EonCity folder>`. It parses every module and
  checks that each named import exists and comes from an earlier module. The script is kept outside
  the game folder.
Behaviour checks used for the refactor, worth repeating after big changes:
- With `Math.random`, the clock and timers seeded or faked, run a new game for 1,200 frames. Compare
  the scene graph, every pedestrian and vehicle, and the `window.__eon` data tables with the previous
  version. Compare screenshots pixel for pixel.
- Run the feature tests: driving, island, airport and planes, water, police, avatar, saves.

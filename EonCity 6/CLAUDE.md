# Eon City — project guide

GTA-style 3D browser game for the Eon Games site. Plain HTML/CSS/JS with **native ES modules** and
Three.js r169 from the CDN (import map in `index.html`). **No build step and no Firebase.**

## Running
- ES modules only load over http(s). GitHub Pages works. Locally run `python -m http.server` in this
  folder and open `http://localhost:8000/`. Double-clicking `index.html` (`file://`) will not work.
- Assets sit beside `index.html` and are loaded by relative path: `SUV1.glb`, `VauxhallVivaro.glb`,
  `ChristianCroft.glb` (player avatar AND the civilians' base model; built-in models are the fallback),
  `eoncity.mp3` (menu music). `core/gltf.js` `loadGLTF(url)` loads each .glb once and shares it.

## Folder structure
```
index.html      HTML shell: loading screen, HUD, phone, touch controls, menus. JS finds ~90 elements by id
styles.css      all styling
js/main.js      entry point: imports every module in load order, simulate(), frame loop, boot(), window.__eon
js/core/        hooks (late binding), utils (maths, seeded RNG, $), settings, state (game), renderer
                (renderer/scene/camera), input (keyboard/mouse/gamepad/touch → I), particles, performance
js/data/        plain tables: vehicles (CAR_TYPES), weapons (WEAPONS), looks (PLAYER_LOOK, CAST),
                people-models (PEOPLE_MODELS: humanoid .glb base models for civilians)
js/audio/       audio-core (AudioContext, buses, tone/noise), sfx (SFX.*), engine, radio (STATIONS),
                vocal (formant voice synth: laughs, coughs, babble…), ambience, music
js/world/       grid (city constants, blocks, allBoxes, worldGroup), textures, building-shader, batches,
                city (generation, groundAt, collideCircle), sky (day/night, NIGHT), navigation (lanes),
                weather, roadworks, metro, interiors (surfaceAt), signals, environment, island, mainland,
                trees, airport, water
js/entities/    human (rig + animation), body-language (stances, gestures, look-at), people (civilian
                models, skinning, faces), glb-people (civilians built from .glb base models), hero / avatar / hero-moves / hero-life (player), vehicle (Vehicle
                class), car-models, glb-cars, car-lamps, car-physics, dogs, planes
js/gameplay/    player, combat, peds (Ped class + AI), traffic, police, interactions, shop, pickups,
                missions, respawn, camera, saves, chips, side-jobs, garage, dialogue, phone, cutscenes,
                story, club, helicopter, stunts, business, dealer, city-life, streetlife, gangs,
                island-life, car-entry, voices (civilian/player speech, conversations), crowd (civilian
                life: groups, scenes, reactions, greet/insult, brawls)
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
  react, talkTo, setHandZ, …) and `__eon.crowdDensity()`.

## Civilians from .glb base models (entities/glb-people)
- `data/people-models.js` lists the base models: `{ url, sex: 'm' | 'f', weight }`. To add one, put the
  Mixamo-rigged .glb beside index.html and add a line. Needs the standard Mixamo bone names (Hips, Spine,
  Spine1/2, Neck, Head, Left/Right Shoulder, Arm, ForeArm, Hand, UpLeg, Leg, Foot, ToeBase), one
  skinned mesh, a base colour texture, T-pose bind facing +z.
- `randomCivLook2` marks civilians `o.glb = true`. The Human constructor then builds no procedural
  geometry (`glbEmptyGeos`: hidden empty meshes); the procedural rig stays as the invisible pose brain
  and `attachPeopleProps` → `makeGlbPerson(h, o)` adds the model (`h.glb`). If no base model is loaded
  yet, the person falls back to the built-in civilian (`o.glb` is set false).
- `prepareBase` (once per model): bind-space vertex copy, per-vertex body-part weights from the bone
  weights (`cA/cB/cC`: head, neck, top, upper arm, forearm, hand, hips, thigh, shin, foot), texture
  reference brightness per part, and `hideGear` (flattens anything sticking out sideways from the
  hips/thighs — the base model's holsters and pouches).
- `variantOf(base, key)` reshapes the bind pose per body type (`m_avg/slim/heavy/ath`, `f_avg/slim/heavy`):
  per-bone girth/length/uniform scales carry the vertices (linear-blend in bind space), chest/belly/seat
  shapes, feet kept on the ground, new inverse bind matrices. Cached per base + key.
- `makeMaterial` clones the model's material with a recolouring shader: skin is detected by colour
  (`skinMask`); clothes keep the texture's folds via brightness relative to the part's reference;
  uniforms per person: skin, hair, beard (0 shaved … 1 full), top/pants/shoe colours and patterns,
  short sleeves / tank, shorts / skirt (bare legs, tights), lips, makeup, and a face shape (jaw, cheeks,
  nose, chin, head length, in the vertex shader). Face zones (eyes, beard line, mouth, makeup) are placed
  from the measured nose tip of each variant (`V.nose` → `uFaceY`, `uFaceX`), so they fit any base model.
- Extras (`buildGlbExtras` in people.js): hair styles the model can't do, hats (head, anchored to the
  top of the head), glasses/earrings (anchored to the nose tip), ties/scarves/bags/backpacks (chest),
  skirts/dresses/coat hems (hips) — procedural parts mapped onto the model's bones (`mapMatrix`).
- Hands: `h.attR` / `h.attL` (under the ForeArm bones) mimic the procedural forearm frame; anything the
  game hangs on `h.foreR` / `h.foreL` (phones, props) is moved there automatically each frame.
- `updateGlbPeople()` (main loop, after the crowd) retargets the procedural pose onto each skeleton
  (same mapping as the player avatar, allocation-free): every frame on screen, every 6th frame off screen
  within 60 m. Cops, gangs and story characters still use the procedural people.

## People rendering, faces and body language
- **Skinning:** every civilian / cop / gang member is ONE `SkinnedMesh` (`skinHuman` in
  `entities/people`). The rig's Groups (body, hips, chest, headG, armL/R, foreL/R, legL/R, kneeL/R) are
  the bones; vertices near a joint are shared by two bones (`skinBlend`) so joints bend smoothly.
  Animation code still just rotates those Groups. Seven face bones hang off `headG`: jaw, eyeL/R,
  lidL/R, browL/R. Face geometry is tagged with `PBT` while it is built (1–7 = a face bone,
  8 = "jaw zone", weighted by position). The skinned geometry is cached on the look's geometry set
  (`G.skinGeo`; LOD gets its own). `Human.dispose()` disposes the skeleton (bone texture).
- **Faces:** `updateFaces(dt)` (main loop) blinks, moves the jaw, aims the eyes and sets brows/lids
  for people within ~22 m. Drive them with `faceSay(h, secs, k)` (talking), `faceExpr(h, 'angry' |
  'scared' | 'surprised' | 'happy' | 'sad' | 'pain' | 'laugh' | 'yawn' | 'disgust' | 'dead', secs)`
  and `h.fx.gaze` (a world point, usually set by `lookAt`).
- **Body language** (`entities/body-language`, loaded right after human.js): pose tables blended on
  top of `Human.animate()`. `STANCES` (relaxed, pockets, crossed, behind, front, hips, hipL/R,
  thumbs, tired, winded, hurt, ready, cold, sitGround), `GESTURES` (watch, scratch, neck, chin,
  cough, yawn, look, collar, rub, wave, fistshake, …), `TALK` (conversation hand shapes).
  `standLayer` (stance + weight shift + breathing + gesture), `talkLayer` / `listenLayer`,
  `lookAt` / `lookAway` (head, a little chest, and the eyes). Arm angles were solved offline with
  two-bone IK from hand targets in chest space (left arm abducts with −z, right with +z; −x swings
  forward). When adding a pose, solve it the same way rather than guessing Euler angles.
  Write each joint with one `rotation.set()`: every rotation write rebuilds the quaternion.
- **Civilians** pick a stance from their look (`stanceFor`), shift weight, fidget, and look at the
  player / cars / people (`civLook`) in `peopleOverlay`; skipped when far away (`h.lod`). The crowd
  overrides gaze in conversations (`p.crowdLook` for the next frame, or `lookAt` directly).
- **Player** (`entities/hero-life`, via `hooks.heroLife` at the end of `heroOverlay`): idle stances
  that change over time, fidgets, out of breath after sprinting (`HL.fat`), hurt stance below 35 HP,
  gun low-ready after a fight, cold-weather idles, sits down after 45 s idle, steps when turning on
  the spot, flinches when hit, looks at people/cars or where the camera looks, and leans/banks
  when running (`HL.roll/pitch`, applied to the avatar root). The avatar lets the head look and a
  hurt left arm through the walking clips (`AV.lookW`, `AV.armL`) and seats the hips on the ground
  when sitting (`HL.sitK`). `heroGesture(g, ped)` forces a gesture even while walking.

## Voices
- `gameplay/voices`: `voiceOf(p)` gives each person a stable voice (any English browser voice and
  accent, sorted by gender) with their own pitch, pace and loudness. `civSay(p, categoryOrText, opt)`
  speaks (`LINES` has the categories; `opt.force` queues behind current speech), moves the jaw and can
  set an expression. `playerSay(cat)` is the player (`PLAYER_LINES`). `updateVoices(dt, groups)` plays
  scripted `SCRIPTS` conversations for the nearest talking group and sets who is speaking so body
  language follows. `PHONE` lines for phone calls up close.
- `audio/vocal`: `vocal(kind, { x, y, z, female, pitch, vol })` synthesises non-speech sounds
  (laugh, cough, gasp, sigh, hmm, grunt, effort, pain, yawn, sneeze, sniff, pant, whistle, babble).
  `civVocal(p, kind)` uses the person's voice; `hooks.heroVocal(kind)` the player's.
- Greet / insult: `talkPrompt()` (crowd, called from `checkInteractions`) sets `game.ctxTalk` and the
  prompt. Keys: G / V, gamepad D-pad ▶ / ◀ (only while the prompt shows; otherwise radio/phone),
  touch HI / OI! buttons. Replies depend on `cr(p).temper`, the player's weapon and wanted level:
  friendly, shy, rude, insult back, flee, or a fistfight (`react` type 'brawl').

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
- After any import change, run the module check: parse every module and confirm each named import
  is exported by its source and comes from an earlier module in `main.js`'s load order (a small
  Node script with @babel/parser does it; namespace imports `* as X` confuse simple checkers, so
  the game uses named imports only).
Behaviour checks used for the refactor, worth repeating after big changes:
- With `Math.random`, the clock and timers seeded or faked, run a new game for 1,200 frames. Compare
  the scene graph, every pedestrian and vehicle, and the `window.__eon` data tables with the previous
  version. Compare screenshots pixel for pixel.
- Run the feature tests: driving, island, airport and planes, water, police, avatar, saves.

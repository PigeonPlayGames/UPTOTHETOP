# Eon City — project guide

GTA-style 3D browser game for the Eon Games site. Plain HTML/CSS/JS with **native ES modules** and
Three.js r169 from the CDN (import map in `index.html`). **No build step and no Firebase.**

## Running
- ES modules only load over http(s). GitHub Pages works. Locally run `python -m http.server` in this
  folder and open `http://localhost:8000/`. Double-clicking `index.html` (`file://`) will not work.
- Assets sit beside `index.html` and are loaded by relative path: `SUV1.glb`, `VauxhallVivaro.glb`,
  `ChristianCroft.glb` (player avatar), `Man1.glb`, `Man2.glb`, `Woman1.glb`, `ManOld.glb`, `Womanold.glb`,
  `Gangster1.glb` (gang members)
  (civilian base models; textures re-encoded to 1024 JPEG, ~1.3 MB each; built-in models are the fallback),
  `eoncity.mp3` (menu music). `core/gltf.js` `loadGLTF(url)` loads each .glb once and shares it.
  ChristianCroft.glb, SUV1.glb and VauxhallVivaro.glb also have JPEG-re-encoded textures (2048 / 1024).
- **Loading screen:** `core/gltf.js` tracks every load (`LOADS`: bytes got / total, done, failed;
  `loadProgress()`). `boot()` → `waitForAssets` shows the bar and "Loading characters and cars N / M ·
  X MB" in `#loading`, and only when every model is in (or failed) fills the streets, compiles the
  shaders (`renderer.compile`) and opens the menu. After 25 s a START ANYWAY button appears (the game
  falls back to built-in models for anything still loading).

## Folder structure
```
index.html      HTML shell: loading screen, HUD, phone, touch controls, menus. JS finds ~90 elements by id
styles.css      all styling
js/main.js      entry point: imports every module in load order, simulate(), frame loop, boot(), window.__eon
js/core/        hooks (late binding), utils (maths, seeded RNG, $), settings, state (game), renderer
                (renderer/scene/camera), post (bloom / grade / vignette), input (keyboard/mouse/gamepad/
                touch → I), particles, gltf (loader + load progress), performance
js/data/        plain tables: vehicles (CAR_TYPES), weapons (WEAPONS), looks (PLAYER_LOOK, CAST),
                people-models (PEOPLE_MODELS: humanoid .glb base models for civilians)
js/audio/       audio-core (AudioContext, buses, tone/noise), sfx (SFX.*), engine, radio (STATIONS),
                vocal (formant voice synth: laughs, coughs, babble…), ambience, music
js/world/       grid (city constants, blocks, allBoxes, worldGroup), textures, building-shader, surfaces
                (pavement slabs, kerbs, grass, asphalt wear — shader detail from world position), batches,
                city (generation, groundAt, collideCircle), sky (day/night, NIGHT), navigation (lanes),
                weather, roadworks, metro, interiors (surfaceAt), signals, environment, island, mainland,
                trees, airport, water
js/entities/    human (rig + animation), body-language (stances, gestures, look-at), people (civilian
                models, skinning, faces), glb-gear (bags, backpacks, ties, scarves fitted to the .glb
                bodies), glb-people (civilians built from .glb base models), hero / avatar / hero-moves / hero-life (player), vehicle (Vehicle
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
- Walking (gameplay/peds): civilians (and patrolling cops) walk to a destination. `setWalk(dest?)`
  picks one (`pickDest`: a corner 1–4 blocks away, parks and landmarks preferred) and plans a route
  with A* over the sidewalk corners (`planRoute`: node = block i, j, corner k; edges along the block
  sides and across the street at intersections). `walkRoute(dt)` follows it, keeping `path.lane`
  metres to the right of the sidewalk line, waits at the lights before each crossing ('waitCross',
  handled in streetlife), and on arrival calls `hooks.pedArrived(p)` (crowd: maybe a scene there),
  then picks a new destination. Nobody turns round at random any more. A scene that interrupts a
  walk resumes the same destination (`endScene` → `setWalk(path.dest)`).
- Steering round people (crowd `avoid`): each frame `updateCrowd` predicts the closest approach
  between every walker and the people (and the player, and standing groups as one obstacle) within
  4.5 m, and sets `p.avoLat` (sideways speed, + = right) and `p.avoSlow` (slow down behind someone).
  Head-on, both keep right; otherwise they pass on the side with more room; obstacles on both sides
  → pass the nearest. `walkRoute` blends this into the walking direction. Stuck (barely moving) or
  blocked for long → a sidestep; repeatedly stuck → a new route.
- Steering round walls and street furniture (peds `clearWay`): `moveToward(tx, tz, speed, dt, steer)`
  with `steer` on looks ahead (0.6 m, half way, and 1.3 + 0.42 × speed m) with `solidAt(x, z)` — a
  non-moving `collideCircle` probe, radius 0.44, so buildings, props, trees, lamp posts, roadworks and
  the island/airport solids all count — and turns by the smallest angle (0.3 … 2.0 rad) that is clear,
  keeping to the side it chose last time; re-checked every 0.1–0.18 s and eased in. On for route
  walking, fleeing, `runTo`, cops/guards/gangsters chasing, gawkers, island walkers and group members
  catching up; OFF for exact moves to a spot (bench seat, beside a friend). A group member whose place
  beside the leader is solid takes the other side, or walks just behind. Walking along a block, the
  sideways dodge may not take anyone over the kerb (`BLOCK / 2 − 0.45` from the block centre).
  Measured over 2 × 60 s of street life: frames spent pushing against something fell from ~1% of all
  walking to ~0.01%; fleeing crowds stopped running into buildings (t_walls.py in the test kit).
- Per-ped crowd state lives in `cr(p)`: scene, group, react, voice. `CROWD` holds the groups, dogs,
  park benches and shadows. `entities/dogs` builds the dogs and draws their leads.
- Tests reach it through `__eon.CROWD2`, `__eon.crowdDbg` (spawnHangout, makeGroup, startScene,
  react, talkTo, setHandZ, …) and `__eon.crowdDensity()`.

## Civilians from .glb base models (entities/glb-people)
- `data/people-models.js` lists the base models: `{ url, sex, age: 'adult'|'old', height, skin: [native,
  lo, hi] (indices into people.js SKINS2), beard (how much the model already has), glasses, bareArms,
  hairs, gear, weight }` (documented in the file). To add one, put the Mixamo-rigged .glb beside
  index.html and add a line. Needs the standard Mixamo bone names (Hips, Spine, Spine1/2, Neck, Head,
  Left/Right Shoulder, Arm, ForeArm, Hand, UpLeg, Leg, Foot, ToeBase), one skinned mesh, a base colour
  texture, T-pose bind facing +z. Current: Man1 (white man, 35), Man2 (African man, 35), Woman1 (white
  woman, 35), ManOld, Womanold (white, elderly).
- `pickBase(o)`: same sex and age group first (`o.age === 'old'` → the old models), then the model whose
  skin range covers the person's tone (darker men → Man2). `o.baseModel = 'Man1.glb'` forces one.
  `skinTint` re-tints the model's own skin (`o.skinK`, a per-channel factor = the SKINS2 step from the
  model's native tone; `o.skin` is clamped into its range). Height = `meta.height` ± 5% (models are
  scaled from their own bind height `base.h0`). The model's own hair is used (`o.ownHair`, no
  procedural hair), recoloured or kept (`o.hairNative`, 22% / 40% of old people).
- `randomCivLook2` marks civilians `o.glb = true`. The Human constructor then builds no procedural
  geometry (`glbEmptyGeos`: hidden empty meshes); the procedural rig stays as the invisible pose brain
  and `attachPeopleProps` → `makeGlbPerson(h, o)` adds the model (`h.glb`). If no base model is loaded
  yet, the person falls back to the built-in civilian (`o.glb` is set false).
- `prepareBase` (once per model): bind-space vertex copy, per-vertex body-part weights from the bone
  weights (`cA/cB/cC`: head, neck, top, upper arm, forearm, hand, hips, thigh, shin, foot),
  `learnPalette` and (only with `meta.gear`) `hideGear` (flattens pouches sticking out from the hips).
- `learnPalette`: samples the texture at every vertex; skin = the hands' colour; per body part (head,
  top, trousers, shoes) k-means clusters (feature: chromaticity ×30 and log2 brightness ×1.2).
  `paletteEntries` turns them into ≤16 colour classes `{ f, L, kind, mask }`: kind skin | hair (head
  colour furthest from skin) | top (main garment; same-hue shades merged) | top2 (layer under it) |
  pants (all large trouser clusters: fades) | shoe (dark shoe parts) | keep (belts, prints, soles);
  mask = which body parts (head, top, trousers, shoes) the class may appear on. `base.gTop` (vertex
  attribute `gTop`): on the hips, whether a vertex shows the top (jacket hem) or the trousers, decided
  from the texture and smoothed over the mesh. Debug: `__eon.GP.dbg.value = 1` paints the classes
  (skin pink, hair black, top red, top2/shoe orange, pants blue, keep white, unknown cyan), `= 2` the face
  zones (beard red, eyes green, lips blue).
- `variantOf(base, key)` reshapes the bind pose per body type (`m_avg/slim/heavy/ath` = the model's own
  sex; `f_avg/slim/heavy` = a man's model reshaped into a woman, only when no woman's model fits):
  per-bone girth/length/uniform scales carry the vertices (linear-blend in bind space), chest/belly/seat
  shapes, feet kept on the ground, new inverse bind matrices. Cached per base + key.
- `makeMaterial` clones the model's material with a recolouring shader: each texel is softly assigned
  to the colour classes (distance in feature space, lit/shaded tolerance, penalty where the class
  doesn't belong to the body part) and gets its class's colour with the texture's relative brightness
  (folds, seams): skin → texture × `uSkinK`; hair → hair colour; top / pants → look colour + pattern;
  top2 → shirt under an outer garment; shoe → dark shoes; keep → texture. Colours far from every class
  (prints) stay as printed or tone-on-tone (`uPrint`). Per person: short sleeves / tank, painted long
  sleeves over bare-armed models (`uCover`), shorts / skirt (bare legs, tights), crisp sleeve/hem edges,
  beard shaved (`uMisc.x`, beard = hair-class or much darker than skin in the beard zone) or painted on
  clean-shaven models (`uMisc.y`), lipstick, makeup, and a face shape (jaw, cheeks, nose, chin, head
  length, in the vertex shader; sex offsets only when reshaping a man into a woman). Face zones (eyes,
  beard line, mouth, makeup) are placed from the measured nose tip of each variant (`V.nose` → `uFaceY`,
  `uFaceX`), so they fit any base model.
- Extras (`buildGlbExtras` in people.js): hair styles the model can't do (not with `ownHair`), hats and
  headphones, glasses / earrings, skirts / dresses / coat hems — procedural parts mapped onto the model's
  bones (`mapMatrix`, `attachAt`). No necklaces (the necklines vary too much).
  - Hats / headphones: the game's head frame (half-width 0.0975, eye line 0.134, crown 0.239) is fitted
    to the model: width from `V.sideW` (the head and hair's half-width just above the eyes), height
    stretched to the top of the hair, crown pressed 1.6 cm into the hair.
  - Glasses: the bridge sits at the eye line (3.6 cm above the measured nose tip), 2.1 cm behind it,
    scaled so the arms reach the temples (`V.templeW`).
- **Fitted gear (`entities/glb-gear.js`)**: crossbody bags, backpacks, ties and scarves are shaped to each
  body variant. A strap is the convex hull of a slice through the trunk (the plane holds the z axis:
  shoulder → opposite hip for the bag strap, a vertical plane per shoulder for backpack straps, the
  centre line for a tie, the neck base for a scarf), so it bridges hollows like a real strap; it is
  offset a few mm off the body and every vertex is skinned like the nearest body vertex, so it moves
  with the chest and shoulders. Bags and packs are rounded boxes rigid on the hips / chest bone. Shapes
  are cached per variant (`V.gear`); `glbGear` colours them per person into ONE SkinnedMesh on the
  person's skeleton. Per-person geometry is freed with the person (`h.glb.own`, `Human.dispose`).
- Hands: `h.attR` / `h.attL` (under the ForeArm bones) mimic the procedural forearm frame; anything the
  game hangs on `h.foreR` / `h.foreL` (phones, props) is moved there automatically each frame.
- `updateGlbPeople()` (main loop, after the crowd) retargets the procedural pose onto each skeleton
  (same mapping as the player avatar, allocation-free): every frame on screen, every 6th frame off screen
  within 60 m. Cops, guards and story characters still use the procedural people.
- **Walking with motion capture:** each model's own Mixamo Walking / Running clips are sampled once
  into tables (`clipTables`: 48 frames a cycle, every bone's local rotation + hips offset; the models'
  rest rotations equal the bind, so clip rotations apply directly). `locoUpdate(p, G)` blends walk/run
  by speed, plays them at a speed-matched rate (natural pace 1.62 m/s walking, 5.35 m/s running, × leg
  length — calibrated so the planted foot doesn't slide) and sets per-group weights (`base.cat`: hips,
  legs, spine, neck/head, left arm, right arm). `retarget` blends each bone's procedural rotation
  towards the clip (`set`), so walking and running are mocap while everything else the game does still
  shows: arms go back to the game's poses when busy (`armsBusy`: phone, umbrella, coffee, dog lead,
  pockets, holding hands, a gun, scenes, fleeing hands-up), the head follows gaze, the spine keeps
  some lean. Couples copy the leader's phase. Off when standing, sitting, diving, stumbling, brawling.
- **Feet:** the procedural rig's foot points ~15° down, the models' bind feet ~47°; while the shin is
  upright the foot direction is blended to the model's own bind pitch (`base.footPitch`, and
  `AV.footPitch` for the player), so feet lie flat instead of toes up.
- **Everyone else:** `buildWalkTable` turns the first adult man's clips into angles for the procedural
  rig (thigh/knee/upper-arm/elbow pitch, hips bob/turn/roll; the game rig's L limbs are the model's
  Right) and `Human.animateMocap` (used by `animate` once `hooks.walkTable` exists) drives police,
  guards, fallback people and the pose brains from it; `h.phase` then runs at the clip's cadence
  (2π = one cycle = two steps). The player avatar plays its own clips at the same calibrated rates
  and sets `h.phase` from the clip time, so footstep sounds land on the steps.
- **Gang members (role 'gang')**: `Gangster1.glb` — London look: puffer jacket over a hoodie (hood up),
  ski mask, joggers, gloves, crossbody bag. Models with `role` are only used for that kind of person
  (`pickBase`, `glbPeopleReady(o)`). `gangs.js gangLookGlb` gives each member a puffer, hoodie,
  joggers and mask colour, one of them in the gang's colours. The outfit is all dark, so colours are
  sorted by brightness per body part (`gangEntries`: mask = darkest on the head, hood, puffer, joggers;
  skin learned from the face because of the gloves), with the hoodie front under the open jacket found
  by position (`base.gHood` vertex attribute), the jacket hem at `meta.hemY`, and a crisp hood/jacket
  edge (`uCrisp`). `meta.masked`: no talking mouth.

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
- **Player's mouth** (avatar `faceRig`): the avatar material gets the same jaw / mouth-opening shader as
  the glb civilians (landmarks measured on the mesh; `AV.mouthDy` sets ChristianCroft's lip line by
  eye). `heroFace` moves it while the player talks: `hooks.heroTalk(secs)` (called by `playerSay`) and
  subtitles spoken by 'you'.
- The game starts (and respawns) empty-handed (`player.weapon = 'fist'`); the pistol is in the inventory.

## Voices
- Browser voices (gameplay/dialogue): `voiceRank` scores each voice (neural / "Online (Natural)" /
  premium 3, Google 2.2, good standard voices 1.6, others 1; Apple's Eloquence voices 0.3; novelty and
  eSpeak voices −1 = never used). `goodVoices(female)` returns the best few for a sex. Pitch is kept
  near 1 (big pitch shifts are what make browser speech sound robotic): story characters' `VPARAM`
  go through `natural()`, civilians get ±8%.
- `gameplay/voices`: `voiceOf(p)` gives each person a stable voice from `goodVoices`, with their own
  gentle pitch, pace and loudness. `civSay(p, categoryOrText, opt)`
  speaks (`LINES` has the categories; `opt.force` queues behind current speech), moves the jaw and can
  set an expression. `playerSay(cat)` is the player (`PLAYER_LINES`). `updateVoices(dt, groups)` plays
  scripted `SCRIPTS` conversations for the nearest talking group and sets who is speaking so body
  language follows. `PHONE` lines for phone calls (real speech within 12 m most of the time).
- `audio/vocal`: `vocal(kind, { x, y, z, female, pitch, vol })` synthesises non-speech sounds
  (laugh, cough, gasp, sigh, hmm, grunt, effort, pain, yawn, sneeze, sniff, pant, whistle, scream,
  babble). The source is a glottal-pulse wave (soft spectrum) with vibrato and wandering pitch,
  through four formant filters with realistic bandwidths; `opt.glide` makes pitch and vowels flow
  between syllables (babble, scream); `opt.muffle` low-passes talk we only half hear (babble is
  quiet and muffled, within 13 m). `civVocal(p, kind)` uses the person's voice; `hooks.heroVocal(kind)`
  the player's.
- Mouths (glb people): `glbFace` (in `updateGlbPeople`, within 24 m) runs the same face signals as
  the built-in people (`h.fx.talk` from `faceSay`, expressions, blinks) and sets `uJaw` / `uBlink`.
  The vertex shader swings the lower jaw open round a hinge below the ears; inside the mouth the
  lips part along the measured lip line (`V.mouthY`, the dip between the lips on the face's centre
  line), so triangles across it stretch; `vGap` marks them and the fragment shader paints a dark,
  lens-shaped opening with a hint of teeth. Blinks paint skin over the eye zone.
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

## Graphics
- `core/post.js` `renderFrame(NIGHT)` replaces `renderer.render` in the frame loop. On high quality it
  renders through an EffectComposer: scene into a half-float MSAA target (4 samples, 2 above pixel
  ratio 1.1) → `UnrealBloomPass` (threshold above 1 by day so only the sun and glints bloom; lower and
  stronger at night for lamps, neon, lit windows and headlights) → one grade pass (ACES tone mapping,
  sRGB, +10% saturation, +8% contrast, warm day / cool night tint, vignette). Low quality (phones)
  renders straight to the screen. The composer follows the dynamic resolution (`renderer.getPixelRatio`).
- Sky (`world/sky.js`): drifting fbm clouds (`uTime`, `uCover` 0.45 → 1 with rain from `weatherSky`,
  `uCloudC` white / rose at dusk / grey at night). The sun never goes quite overhead (direction y × 0.78)
  so streets get shadows; day fill light 1.12, sun 2.9, day exposure 0.94.
- Buildings (`world/building-shader.js`): panes darker low (reflected street), blinds at random heights,
  mullions/transoms per window style.
- `world/surfaces.js`: pavement slabs (staggered 0.9 × 0.6 m, joints, slab tone) and granite kerbs,
  mown stripes and dry patches on grass, repaired patches and stains on the asphalt — all in the shaders
  from world position (`paveMat`, `grassMat`, `asphaltMat`).
- Broken pixels: a NaN or infinite colour from any shader would be spread by the bloom's blur chain into a
  big black square. The bloom's input pass and the grade pass both replace NaN / infinity with black and
  cap very bright values (`post.js`), and `loadGLTF` repairs zero-length / NaN vertex normals in every
  model it loads (`fixNormals`; SUV1.glb has four on its roof rack, which caused the squares). Test aid:
  `window.__eonNaN = true` paints broken pixels magenta and turns the bloom off.
- Mission / shop markers fade out as the camera comes inside them (`animMarker`), so standing in one no
  longer washes the screen with colour.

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

# Eon Underground

An original 3D open-world crime game for Eon Games, set in the fictional British port city of Harrowmouth.
Plain HTML, CSS and JavaScript modules. No build step, no server code, no Firebase.

## Put it on your site

1. Unzip, then upload the whole `EonUnderground` folder to your GitHub repository, next to `EonCity12`.
2. Put your `.mp3` files in the `music` folder (names below).
3. It will be live at `https://eongames.co.uk/EonUnderground/`. Link to it with `href="EonUnderground/"`.

It has to be opened from a website. Double-clicking `index.html` on your computer will not work, because browsers block modules from local files.

If the earlier `EonUndertow` folder is on your site you can delete it. Saved games made there still load in this version.

## Your music

| File | Where it plays |
| --- | --- |
| `music/EonUnderground2.mp3` | Title screen, on a loop, fading out as the game starts |
| `music/EonRadio1.mp3` to `EonRadio4.mp3` | Eon Radio, the first station in every vehicle, in a shuffled order |
| `music/EonRadioSpeech1.mp3` to `EonRadioSpeech3.mp3` | Between the songs, taking turns |

Capital letters matter on GitHub Pages. The files also work if you put them right beside `index.html`.
Any file that is missing is skipped. To use other names or add more songs, edit the lists at the top of `js/audio/tracks.js`.

## Where things are

| Folder | What is in it |
| --- | --- |
| `js/game.js` | The main loop, and what happens on explosions, arrests, saving |
| `js/world/` | City plan (`layout.js`), roads, buildings, landmarks, street furniture |
| `js/entities/` | Player, people, vehicles, traffic, police, weapons, ragdolls |
| `js/entities/looks.js` | Who wears what, in which colours, and how they walk |
| `js/entities/person.js`, `moves.js` | The character animator: blends the recordings, plants the feet and solves the legs |
| `js/missions/` | `story.js` (the six missions), `side.js` (races, courier, taxi), `world.js` (pickups, lanterns) |
| `js/render/` | Sky, weather, materials, water, particles, post effects, and the sun shadows (`shadows.js`) |
| `js/ui/`, `css/` | HUD, chart, menus, touch controls |
| `js/entities/fists.js` | The boxing stance, the four punches and how a blow lands |
| `js/entities/face.js` | Lip sync: which mouth goes with which sound, and the looks on people's faces |
| `js/audio/` | Sound effects, voices (`voice.js`), the radio dial (`radio.js`) and your music (`tracks.js`) |
| `assets/voice/` | Every spoken line: `story.pak` (the missions) and `street.pak` (crowd, gangs, police, taxi fares, Cal) |
| `assets/audio/` | `sfx.pak`: recorded footsteps, punches, doors, crashes, street and crowd |
| `assets/people/` | `people.bin` (31 characters and their wardrobe) and `moves.bin` (motion capture) |
| `js/entities/vehicle.js` | How everything on wheels drives: tyres, brakes, springs, handbrakes, and how bikes lean and fall |
| `js/entities/carart.js` | Paints the detail on every vehicle: window outlines, panel gaps, lamps, grilles, liveries, lettering and number plates |
| `assets/models/` | `vehicles.glb`: eleven vehicles and three motorbikes, each with a lighter version for the distance |
| `lib/` | three.js r188, Rapier physics, the meshoptimizer decoder |

## Easy things to change

- Clothes, hair colours and walks: `js/entities/looks.js`
- Handling, speed, brakes and weight of each car and bike: `HANDLING` at the top of `js/entities/vehicle.js`. For the grip of everything at once, change `GRIP0` just below it
- Paint colours: `PAINTS` in `js/entities/models.js`. Signs on the vans, lorry and bus: `signs()` in `js/entities/carart.js`
- Which vehicles are common in traffic: `MIX` in `js/entities/traffic.js`. Where a motorbike is always parked: `BIKES` in the same file
- Traffic and crowd numbers, shadows, resolution: `js/core/quality.js`
- Weapons and prices: `WEAPONS` in `js/entities/weapons.js`
- Dialogue: `js/missions/story.js`. The voices are recordings, so a line whose words you change will show as a subtitle without a voice until it is recorded again
- Who has which voice in the crowd: `voiceOf` in `js/audio/voice.js`. Faces for each mood: `MOODS` in the same file
- Speed, reach and swing of each punch: `PUNCH` in `js/entities/fists.js`
- Length of a day (48 real minutes): `dayLength` in `js/render/sky.js`
- Walking, jogging and sprinting speeds: `walk()` in `js/entities/player.js`

If you change any file, also raise `VERSION` at the top of `js/boot.js`. That makes returning players' browsers fetch the new files straight away instead of mixing old and new ones.

Add `?q=low`, `?q=medium`, `?q=high` or `?q=ultra` to the address to force a graphics level.

## Credits and licences

- Character bodies, clothes, hair and skin are built from the MakeHuman core assets, which are public domain (CC0).
- The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217. (BVH conversion by Bruce Hahne. Free to use, including commercially.)
- Voices were made for this game with Kokoro-82M, an open speech model (Apache 2.0), using blends of its stock voices. They are computer-made and are nobody's real voice.
- Recorded sound effects, all public domain (CC0): Kenney (kenney.nl), rubberduck (opengameart.org), Ben Burnes / Abstraction (abstractionmusic.com), and Team Forbidden (Warfork) for the grunts.
- three.js (MIT), Rapier (Apache 2.0), meshoptimizer (MIT), Big Shoulders Display and Barlow Semi Condensed (SIL Open Font Licence).

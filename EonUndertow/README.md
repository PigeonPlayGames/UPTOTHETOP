# Eon Undertow

An original 3D open-world crime game for Eon Games, set in the fictional British port city of Harrowmouth.
Plain HTML, CSS and JavaScript modules. No build step, no server code, no Firebase.

## Put it on your site

1. Unzip, then upload the whole `EonUndertow` folder to your GitHub repository, next to `EonCity12`.
2. It will be live at `https://eongames.co.uk/EonUndertow/`.
3. Link to it from your games grid with `href="EonUndertow/"`.

It has to be opened from a website. Double-clicking `index.html` on your computer will not work, because browsers block modules from local files.

## Where things are

| Folder | What is in it |
| --- | --- |
| `js/game.js` | The main loop, and what happens on explosions, arrests, saving |
| `js/world/` | City plan (`layout.js`), roads, buildings, landmarks, street furniture |
| `js/entities/` | Player, people, vehicles, traffic, police, weapons, ragdolls |
| `js/missions/` | `story.js` (the six missions), `side.js` (races, courier, taxi), `world.js` (pickups, lanterns) |
| `js/render/` | Sky, weather, materials, water, particles, post effects |
| `js/ui/`, `css/` | HUD, chart, menus, touch controls |
| `js/audio/` | Sound effects and the four radio stations |
| `assets/models/` | `vehicles.glb` and `people.glb` |
| `lib/` | three.js r188 and Rapier physics |

## Easy things to change

- Handling, speed and weight of each car: `HANDLING` at the top of `js/entities/vehicle.js`
- Traffic and crowd numbers, shadows, resolution: `js/core/quality.js`
- Weapons and prices: `WEAPONS` in `js/entities/weapons.js`
- Dialogue: `js/missions/story.js`
- Length of a day: `dayLength` in `js/render/sky.js`

Add `?q=low`, `?q=medium`, `?q=high` or `?q=ultra` to the address to force a graphics level.

## Licences

three.js (MIT), Rapier (Apache 2.0), Big Shoulders Display and Barlow Semi Condensed (SIL Open Font Licence).

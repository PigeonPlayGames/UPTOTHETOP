# Eon Underground

An original 3D open-world crime game for Eon Games, set in the fictional British port city of Harrowmouth and on Eastholm, the island across the water, with its own town, farms, hills, airport and railway.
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
Any file that is missing is skipped. To use other names or add more songs, edit the lists at the top of `js/audio/radio.js`.

## Aiming

- Click the right button once to aim and once more to stop, or hold it. On a Mac, Control and a click works as well. On a controller it is the left trigger; on a phone, tap **Aim**.
- The weapon comes up on whoever is nearly in the sight and stays on them while you both move. Look away and it lets go. The sight turns red over an enemy.
- Reloading no longer lowers the weapon. Starting to run does.
- **Settings > Aim help** has three levels: Off, Some and Full.

## Visiting homes, and the Harrow Wheel

- Ring a bell or knock. Plenty of people will ask you in for tea; some are out. Once you are asked in you can sit down, drink your tea and go upstairs for a look round.
- Nobody home? A few punches open the door. Drawers and wardrobes, upstairs and down, can be searched. If someone is in, they will follow you about, shout, run for help or ring the police, and officers will come up the stairs after you.
- Cal's own flat, Gull Roost on Marine Parade, is where to sleep, save and change clothes.
- The Harrow Wheel on the pier costs £6. Walk up to the gate under the sign and press the use key. It goes round twice and stops at the top for a look at the city. On the way you can change the view, ask to get off next time round, or skip to the end.

## Where things are

| Folder | What is in it |
| --- | --- |
| `js/game.js` | The main loop, and what happens on explosions, arrests, saving |
| `js/world/` | City plan (`layout.js`), roads, buildings, landmarks, street furniture |
| `js/core/camera.js` | The camera, and the sight that steadies your aim (`Sight`) |
| `js/world/landmarks.js` | The one-off places, among them the Harrow Wheel on the pier (`bigWheel`) and the ride on it (`WheelRide`) |
| `js/world/county.js` | Eastholm’s open country: the ground, fields, hedges, farms, woods, wind turbines, lighthouse and sheep, and the Channel Bridge |
| `js/world/airport.js`, `js/entities/plane.js` | The airfield and its terminal; the airliners and their timetable, and how the Skylark flies |
| `js/world/railway.js` | The line, its stations, level crossings, tunnel and viaduct; the trains, their timetable and riding them |
| `js/world/buildings.js`, `js/render/facade.js` | Every building, and the shader that gives its windows depth, curtains and rooms |
| `js/world/interiors.js`, `furniture.js`, `roomkit.js`, `roomart.js` | What is inside each kind of shop, home, lobby and warehouse |
| `js/world/homes.js` | The insides of houses: the two plans, stairs and upstairs, and everything in the rooms; and Cal's flat |
| `js/world/rooms.js`, `openings.js` | Opens rooms as you come near; doors that swing, glass that breaks, ways round the furniture and up the stairs |
| `js/world/signs.js` | The 31 trades, the shop names and how their boards are painted |
| `js/missions/indoors.js`, `trades.js` | Shopkeepers, hold-ups, doorbells and visits; what every shop sells and for how much |
| `js/missions/buying.js` | Ordering, paying, being served and handed things; giving flowers, sitting down, Cal’s phone, and what everybody else in town buys and carries |
| `js/entities/items.js` | Every cup, glass, bag, phone, bunch of flowers and bite to eat |
| `js/entities/hold.js` | How hands close round things, and the moves for drinking, eating, reaching and using a phone |
| `js/entities/locals.js` | Shopkeepers, customers and people at home |
| `js/entities/actor.js` | Everyone on foot except Cal: walking the pavements, crossing roads, and finding a way round vehicles, open doors, street furniture and each other (`wayRound`) |
| `js/entities/minds.js` | What people notice and decide: watching, filming, helping, ringing for help, putting their hands up, fighting for a stolen car, arguing after a bump, driving off or arriving home |
| `js/entities/rescue.js` | The ambulance service and the fire brigade: accidents, illness and fires, who is sent, and what each member of the crew does |
| `js/entities/doors.js` | Car doors that open, and getting in, getting out and being pulled out through them |
| `js/entities/` | Player, people, vehicles, traffic, police, weapons, ragdolls |
| `js/entities/person.js` | Who wears what, in which colours, and how they walk; then the character animator, which blends the recordings, plants the feet and solves the legs |
| `js/missions/` | `story.js` (the six missions), `side.js` (races, courier, taxi), `world.js` (pickups, lanterns) |
| `js/render/` | Sky, weather, materials, water, particles, post effects, and the sun shadows (in `sky.js`) |
| `js/ui/`, `css/` | HUD, chart, menus, touch controls |
| `js/ui/tutorial.js` | The tutorial: a list of lessons, each with its words for keyboard, controller and touch, and how it knows you have done it |
| `js/entities/fists.js` | The boxing stance, the four punches and how a blow lands |
| `js/entities/face.js` | Lip sync: which mouth goes with which sound, and the looks on people's faces |
| `js/audio/` | Sound effects, voices and sound packs (`voice.js`), the radio dial and your music (`radio.js`) |
| `assets/voice/` | Every spoken line: `story.pak` (the missions) and `street.pak` (crowd, gangs, police, taxi fares, Cal), `indoors.pak` (shops, doorsteps, car owners and emergency crews) |
| `assets/audio/` | `sfx.pak`: recorded footsteps, punches, doors, crashes, street and crowd |
| `assets/people/` | `people.bin` (35 characters and their wardrobe) and `moves.bin` (motion capture) |
| `js/entities/vehicle.js` | How everything on wheels drives: tyres, brakes, springs, handbrakes, and how bikes lean and fall |
| `js/entities/driving.js` | How everyone else drives: keeping to the lane, slowing for corners, leaving a gap, and stopping for people |
| `js/entities/traffic.js`, `police.js` | Ordinary drivers (junctions, giving way, patience) and the police: officers on the beat and patrol cars (`shift`), what counts as a crime (`CRIME`, `HEAT`), and the chase |
| `js/entities/damage.js` | Crash damage: how bodywork folds, which lamps and windows break, and the marks left on buildings |
| `js/entities/carart.js` | Paints the detail on every vehicle: window outlines, panel gaps, lamps, grilles, liveries, lettering and number plates |
| `assets/models/` | `vehicles.glb`: thirteen vehicles and three motorbikes, each with a lighter version for the distance |
| `lib/` | three.js r188, Rapier physics, the meshoptimizer decoder, and their licences |

## Easy things to change

- Clothes, hair colours and walks: `LOOKS` in `js/entities/person.js`
- Roads and towns on Eastholm: `MAP2` and `FREE` in `js/world/layout.js`. What the fields grow, and how often: `CROP` in `js/world/county.js`
- The shape of Harrowmouth's coast: `OUTLINE` in `js/world/layout.js`, a list of points round the island. The rocks standing in the sea: `STACKS` just below it
- Races and the ring course in the air: `RACES` and `AIR` in `js/missions/side.js`
- How the Skylark flies: `force()` in `js/entities/plane.js`. How long trains wait and how fast they go: the timetable in `js/world/railway.js`
- Handling, speed, brakes and weight of each car and bike: `HANDLING` at the top of `js/entities/vehicle.js`. For the grip of everything at once, change `GRIP0` just below it
- How fast ordinary traffic goes: `LIMIT` in `js/entities/traffic.js`. How fast the police go at each star, and how far off they stop: `Chaser` in `js/entities/police.js`
- How far a car can crumple: `room()` in `js/entities/damage.js`. How many marks the buildings keep: `MAX` in the same file
- Paint colours: `PAINTS` in `js/entities/models.js`. Signs on the vans, lorry and bus: `signs()` in `js/entities/carart.js`
- How often something goes wrong in the city: the last line of `update()` in `Rescue`, at the bottom of `js/entities/rescue.js`, in seconds (75 to 150). Set it to `1e9` for a quiet life
- How many car owners fight back: `robbed()` in `js/entities/minds.js`. Lower the 0.5 for more of them, raise it for fewer
- Which vehicles are common in traffic: `MIX` in `js/entities/traffic.js`. Where a motorbike is always parked: `BIKES` in the same file
- Traffic and crowd numbers, shadows, resolution: `js/core/settings.js`
- What shops sell and their prices: `TRADE` in `js/missions/trades.js`. Clothes: `WARDROBE` in the same file
- What passers-by carry, and at what time of day: `habit()` in `js/entities/items.js`. What strangers order at each counter: `USUAL` in `js/missions/buying.js`
- How many sips or bites are in something, and how strong a drink is: `ITEMS` in `js/entities/items.js` and `use()` in `js/missions/buying.js`
- Shop names: `TRADES` in `js/world/signs.js`. How each trade looks inside: `LOOKS_IN` in `js/world/openings.js` for colours, `js/world/interiors.js` for the layout
- What homes look like: wallpapers, paints and carpets are picked near the top of `terraced()` and `villa()` in `js/world/homes.js`, and furniture is placed below that, room by room
- The price of the wheel: `FARE` in `js/world/landmarks.js`
- Who sits in a patrol car: `c.people` in `js/entities/police.js` (`pairOf(COP)`). The same people get out
- How often people are at home, and who asks you in: `folk()` and `calling()` in `js/missions/indoors.js`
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
- three.js (MIT), Rapier (Apache 2.0), meshoptimizer (MIT), Big Shoulders Display, Barlow Semi Condensed, Abril Fatface, Pacifico, Cinzel and Righteous (SIL Open Font Licence).

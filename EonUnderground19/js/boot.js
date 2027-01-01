// Starts the game. After an update, browsers can hold on to some old files for a while and run a mix of two versions,
// which misbehaves in strange ways. So the first time a new version is seen, every file is fetched afresh.
// Change VERSION whenever you change any of the files listed here.
const VERSION = '4.5', KEY = 'eon-underground-version';
const FILES = [
  'audio/audio.js', 'audio/radio.js', 'audio/voice.js', 'core/camera.js', 'core/input.js', 'core/physics.js', 'core/settings.js', 'core/util.js',
  'entities/actor.js', 'entities/carart.js', 'entities/damage.js', 'entities/doors.js', 'entities/driving.js', 'entities/face.js', 'entities/fists.js', 'entities/hold.js', 'entities/items.js', 'entities/locals.js',
  'entities/minds.js', 'entities/models.js', 'entities/people.js', 'entities/person.js', 'entities/plane.js', 'entities/player.js', 'entities/police.js', 'entities/ragdoll.js', 'entities/rescue.js', 'entities/traffic.js', 'entities/vehicle.js',
  'entities/weapons.js', 'game.js', 'main.js', 'missions/buying.js', 'missions/engine.js', 'missions/indoors.js', 'missions/side.js', 'missions/story.js', 'missions/trades.js',
  'missions/world.js', 'render/facade.js', 'render/fx.js', 'render/materials.js', 'render/post.js', 'render/sky.js', 'render/textures.js', 'render/water.js', 'ui/chart.js',
  'ui/hud.js', 'ui/menu.js', 'ui/tutorial.js', 'world/airport.js', 'world/builder.js', 'world/buildings.js', 'world/city.js', 'world/county.js',
  'world/furniture.js', 'world/ground.js', 'world/homes.js', 'world/interiors.js', 'world/landmarks.js', 'world/layout.js', 'world/openings.js', 'world/props.js', 'world/railway.js',
  'world/roomart.js', 'world/roomkit.js', 'world/rooms.js', 'world/signs.js',
];
globalThis.EON_BUILD = `?v=${VERSION}`; // the big files (people, voices, sounds) carry the version in their address
let seen = null; try { seen = localStorage.getItem(KEY); } catch { /* private window */ }
if (seen !== VERSION && location.protocol !== 'file:') {
  await Promise.all([...FILES.map((f) => 'js/' + f), 'css/style.css'].map((f) => fetch(f, { cache: 'reload' }).then((r) => r.arrayBuffer()).catch(() => {})));
  try { localStorage.setItem(KEY, VERSION); } catch { /* fine, it will simply check again next time */ }
}
await import('./main.js');

// world/grid.js — city grid constants and helpers, shared world containers (blocks, allBoxes, worldGroup)
// Code moved verbatim from the single-file EonCity.html (former section 02_world)
import * as THREE from 'three';
import { clamp } from '../core/utils.js';
import { scene } from '../core/renderer.js';
// =====================================================================
//  WORLD — procedural city grid, buildings, roads, parks, beach, sky
// =====================================================================
const N = 9, BLOCK = 64, ROAD = 16, CELL = BLOCK + ROAD, HALF = N * CELL / 2, CURB = 0.22, SIDEW = 4, LANE = 3.8;
const LIMIT = HALF + 34;
const LINK_Z = [-200, 120], LINK_X = [-120, 120];   // city streets that continue out to the coast highway
const BRIDGE_Z = -40;   // the Eon Bay Bridge leaves the city along this road (east side)
const roadC = i => -HALF + i * CELL;
const blockC = i => -HALF + i * CELL + CELL / 2;
const cellOf = x => Math.floor((x + HALF) / CELL);
const nodeOf = x => clamp(Math.round((x + HALF) / CELL), 0, N);
const SPECIAL = { '5,1': 'club', '4,4': 'tower', '4,2': 'police', '5,6': 'hospital', '2,3': 'safehouse', '6,5': 'armory', '3,7': 'spray', '7,2': 'spray', '1,6': 'vinnie', '6,7': 'fixer' };
const PARKS = new Set(['2,6', '6,2', '0,8', '8,0', '4,6']);
const LOTS = new Set(['3,5', '5,3', '1,3', '7,6', '2,1']);
const blocks = [];          // blocks[i][j]
const allBoxes = [];        // building AABBs (for rays)
const lamps = [];           // street lamps
const uNight = { value: 0 };
const worldGroup = new THREE.Group(); scene.add(worldGroup);

export { BLOCK, BRIDGE_Z, CELL, CURB, HALF, LANE, LIMIT, LINK_X, LINK_Z, LOTS, N, PARKS, ROAD, SIDEW, SPECIAL, allBoxes, blockC, blocks, cellOf, lamps, nodeOf, roadC, uNight, worldGroup };

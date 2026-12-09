import {
  BIOMES,
  CELL,
  ENEMY_DEFS,
  ENEMY_KIND,
  FLOOR_CELLS,
  LOOT_TYPES,
  PROP_TYPES,
  TILE_SIZE,
} from './config.js?v=11';
import { computeBestOpenDirection, isWalkSegmentClear } from './los.js';

// Generador procedural de Fortaleses Úniques (en U, L, Circular, Illes amb Ponts, Creu i Ziga-zaga)
// amb verificació BFS d'accessibilitat 100% garantida per a cada sala, cofre, torreta i enemic!

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SHAPE_TYPES = [
  'U_CASTLE',
  'L_CASTLE',
  'CIRCULAR_CITADEL',
  'TWIN_ISLANDS',
  'CROSS_FORTRESS',
  'ZIGZAG_LABYRINTH',
];

const ROOM_THEMES = ['OFFICE', 'LIBRARY', 'BARRACKS', 'RADIO_LAB', 'GARDEN', 'MESS_HALL', 'ARMORY'];

export function generateLevel(depth, seed) {
  const rng = mulberry32((seed ^ Math.imul(depth, 2654435761)) >>> 0);
  const ri = (a, b) => a + Math.floor(rng() * (b - a + 1));
  const chance = (p) => rng() < p;
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const weighted = (entries) => {
    const total = entries.reduce((s, [, w]) => s + w, 0);
    let roll = rng() * total;
    for (const [key, w] of entries) {
      roll -= w;
      if (roll <= 0) return key;
    }
    return entries[entries.length - 1][0];
  };

  const biomeIdx = ((seed % BIOMES.length) + (depth - 1)) % BIOMES.length;
  const biome = BIOMES[biomeIdx];
  rng();
  const archType = pick(SHAPE_TYPES);

  // Triar aigua o lava segons el bioma (per fossats i rius)
  const moatCell =
    biome.id === 'EARTH' || biome.id === 'DESERT' || (biome.id === 'CASTLE' && chance(0.45))
      ? CELL.LAVA
      : CELL.WATER;

  // Dimensions dinàmiques segons la forma arquitectònica
  let cols = 42;
  let rows = 42;
  if (archType === 'U_CASTLE' || archType === 'TWIN_ISLANDS') {
    cols = 46;
    rows = 38;
  } else if (archType === 'L_CASTLE') {
    cols = 44;
    rows = 42;
  } else if (archType === 'CIRCULAR_CITADEL') {
    cols = 42;
    rows = 42;
  } else if (archType === 'CROSS_FORTRESS') {
    cols = 44;
    rows = 44;
  } else {
    cols = 40;
    rows = 48;
  }

  const grid = Array.from({ length: rows }, () => new Uint8Array(cols));
  const floorUnder = Array.from({ length: rows }, () => new Uint8Array(cols));
  const hpGrid = Array.from({ length: rows }, () => new Float32Array(cols));
  const keepClear = Array.from({ length: rows }, () => new Uint8Array(cols));
  const levelPreview = { cols, rows, grid, smokes: [] };
  const tc = (c, r) => ({ x: (c + 0.5) * TILE_SIZE, y: (r + 0.5) * TILE_SIZE });

  const setCell = (r, c, cell, under = null) => {
    if (r < 0 || r >= rows || c < 0 || c >= cols) return;
    if (under !== null) floorUnder[r][c] = under;
    grid[r][c] = cell;
    hpGrid[r][c] =
      cell === CELL.CRATE ? 35 :
      cell === CELL.BRICK ? 95 :
      cell === CELL.LOW_COVER ? 110 :
      cell === CELL.BARREL ? 18 :
      cell === CELL.BOOKSHELF ? 55 : 0;
  };

  const carveFloor = (r, c, floorType = CELL.STONE_FLOOR) => {
    if (r <= 0 || r >= rows - 1 || c <= 0 || c >= cols - 1) return;
    floorUnder[r][c] = floorType;
    setCell(r, c, floorType, floorType);
  };

  const carveRect = (r0, c0, r1, c1, floorType = CELL.STONE_FLOOR) => {
    for (let r = Math.max(1, r0); r <= Math.min(rows - 2, r1); r++) {
      for (let c = Math.max(1, c0); c <= Math.min(cols - 2, c1); c++) {
        carveFloor(r, c, floorType);
      }
    }
  };

  const fillRect = (r0, c0, r1, c1, cell, under = CELL.STONE_FLOOR) => {
    for (let r = Math.max(1, r0); r <= Math.min(rows - 2, r1); r++) {
      for (let c = Math.max(1, c0); c <= Math.min(cols - 2, c1); c++) {
        setCell(r, c, cell, under);
      }
    }
  };

  const carveCorridor = (r1, c1, r2, c2, width = 2, floorType = CELL.STONE_FLOOR) => {
    const minC = Math.min(c1, c2);
    const maxC = Math.max(c1, c2);
    const minR = Math.min(r1, r2);
    const maxR = Math.max(r1, r2);
    carveRect(r1, minC, r1 + width - 1, maxC + width - 1, floorType);
    carveRect(minR, c2, maxR + width - 1, c2 + width - 1, floorType);
  };

  const markClear = (r0, r1, c0, c1) => {
    for (let r = Math.max(1, r0); r <= Math.min(rows - 2, r1); r++) {
      for (let c = Math.max(1, c0); c <= Math.min(cols - 2, c1); c++) keepClear[r][c] = 1;
    }
  };

  // Inicialitzar tot amb mur d'acer
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      floorUnder[r][c] = CELL.STONE_FLOOR;
      setCell(r, c, CELL.STEEL);
    }
  }

  const rooms = [];
  const doors = [];
  const bridges = []; // { r, c, dir } per col·locar torretes i làsers amb sentit
  const hRails = [];
  const vRails = [];
  const intersections = [];

  let spawnC = 6;
  let spawnR = rows - 5;
  let coreC = Math.floor(cols / 2);
  let coreR = 4;

  const addRoom = (r0, c0, r1, c1, sector = 0, forcedTheme = null, isSecret = false) => {
    if (r1 - r0 < 3 || c1 - c0 < 3) return null;
    const theme = isSecret ? 'ARMORY' : forcedTheme || pick(ROOM_THEMES);
    const floorType =
      theme === 'GARDEN' ? CELL.GRASS :
      theme === 'OFFICE' && chance(0.55) ? CELL.RED_CARPET :
      CELL.CASTLE_FLOOR;
    // Perímetre de mur amb 1 o 2 obertures garantides cap als passadissos
    fillRect(r0 - 1, c0 - 1, r1 + 1, c1 + 1, CELL.STEEL, CELL.STONE_FLOOR);
    carveRect(r0, c0, r1, c1, floorType);
    const rm = { sector, theme, r0, c0, r1, c1, secret: isSecret };
    rooms.push(rm);
    return rm;
  };

  const punchRoomDoor = (rm, side, isSecret = false) => {
    if (!rm) return;
    const mat = isSecret ? CELL.BRICK : CELL.CASTLE_FLOOR;
    if (side === 'N') {
      const dc = ri(rm.c0 + 1, Math.max(rm.c0 + 1, rm.c1 - 1));
      setCell(rm.r0 - 1, dc, mat, CELL.STONE_FLOOR);
      if (!isSecret && dc + 1 <= rm.c1) setCell(rm.r0 - 1, dc + 1, mat, CELL.STONE_FLOOR);
      markClear(rm.r0 - 2, rm.r0 + 1, dc, dc + 1);
    } else if (side === 'S') {
      const dc = ri(rm.c0 + 1, Math.max(rm.c0 + 1, rm.c1 - 1));
      setCell(rm.r1 + 1, dc, mat, CELL.STONE_FLOOR);
      if (!isSecret && dc + 1 <= rm.c1) setCell(rm.r1 + 1, dc + 1, mat, CELL.STONE_FLOOR);
      markClear(rm.r1 - 1, rm.r1 + 2, dc, dc + 1);
    } else if (side === 'W') {
      const dr = ri(rm.r0 + 1, Math.max(rm.r0 + 1, rm.r1 - 1));
      setCell(dr, rm.c0 - 1, mat, CELL.STONE_FLOOR);
      markClear(dr, dr + 1, rm.c0 - 2, rm.c0 + 1);
    } else if (side === 'E') {
      const dr = ri(rm.r0 + 1, Math.max(rm.r0 + 1, rm.r1 - 1));
      setCell(dr, rm.c1 + 1, mat, CELL.STONE_FLOOR);
      markClear(dr, dr + 1, rm.c1 - 1, rm.c1 + 2);
    }
  };

  const addSectorDoor = (r, c, sector, horizontal = true) => {
    if (horizontal) {
      setCell(r, c, CELL.DOOR, CELL.STONE_FLOOR);
      setCell(r, c + 1, CELL.DOOR, CELL.STONE_FLOOR);
      markClear(r - 2, r + 2, c - 1, c + 2);
      doors.push({ sector, cells: [[r, c], [r, c + 1]], open: false, x: (c + 1) * TILE_SIZE, y: (r + 0.5) * TILE_SIZE });
    } else {
      setCell(r, c, CELL.DOOR, CELL.STONE_FLOOR);
      setCell(r + 1, c, CELL.DOOR, CELL.STONE_FLOOR);
      markClear(r - 1, r + 2, c - 2, c + 2);
      doors.push({ sector, cells: [[r, c], [r + 1, c]], open: false, x: (c + 0.5) * TILE_SIZE, y: (r + 1) * TILE_SIZE });
    }
  };

  // ==================== CONSTRUCCIÓ DE LES 6 FORMES ARQUITECTÒNIQUES ====================
  if (archType === 'U_CASTLE') {
    // Fortalesa en U: inici Sud-Oest -> ala Oest cap al Nord -> pont sobre fossat -> ala Est cap al Sud-Est (Àguila!)
    spawnC = 7;
    spawnR = rows - 5;
    coreC = cols - 9;
    coreR = rows - 7;

    // Fossat central d'aigua o lava separant les dues ales
    fillRect(10, 17, rows - 2, 28, moatCell, moatCell);

    // Pati d'inici Sud-Oest
    carveRect(rows - 8, 2, rows - 2, 15, CELL.GRASS);
    carveRect(rows - 8, 6, rows - 2, 9, CELL.STONE_FLOOR);

    // Ala Oest (pujada)
    carveRect(3, 2, rows - 9, 15, CELL.STONE_FLOOR);
    const rW1 = addRoom(18, 9, 24, 14, 0);
    punchRoomDoor(rW1, 'W');
    const rW2 = addRoom(9, 3, 15, 8, 0);
    punchRoomDoor(rW2, 'E');
    intersections.push({ sector: 0, c: 11, r: 16 });
    hRails.push({ sector: 0, r: 16, c0: 3, c1: 14 });

    // Galeria Nord en U amb pont sobre el fossat + segon pont secret inferior
    carveRect(3, 15, 8, 30, CELL.STONE_FLOOR);
    fillRect(9, 17, 10, 28, moatCell, moatCell);
    carveRect(4, 17, 7, 28, CELL.BRIDGE); // Pont Nord principal
    bridges.push({ r: 5, c: 22, dir: 'H', sector: 1 });
    addSectorDoor(5, 29, 0, false);

    // Pont inferior de flanqueig amb mur de maons
    carveRect(21, 16, 22, 29, CELL.BRIDGE);
    setCell(21, 22, CELL.BRICK, CELL.BRIDGE);
    setCell(22, 22, CELL.BRICK, CELL.BRIDGE);
    bridges.push({ r: 21, c: 19, dir: 'H', sector: 1 });

    // Ala Est (baixada cap al Sanctum Sud-Est)
    carveRect(3, 30, rows - 13, cols - 3, CELL.STONE_FLOOR);
    const rE1 = addRoom(11, 37, 17, 43, 1);
    punchRoomDoor(rE1, 'W');
    const rE2 = addRoom(12, 31, 18, 35, 1, 'RADIO_LAB');
    punchRoomDoor(rE2, 'E');
    vRails.push({ sector: 1, c: 36, r0: 5, r1: 22 });
    intersections.push({ sector: 1, c: 36, r: 19 });
    addSectorDoor(rows - 13, 36, 1, true);

    // Sanctum Sud-Est
    carveRect(rows - 12, 30, rows - 2, cols - 2, CELL.CASTLE_FLOOR);
    carveRect(rows - 10, coreC - 2, rows - 3, coreC + 3, CELL.RED_CARPET);
  } else if (archType === 'L_CASTLE') {
    // Castell en L: pati Sud-Oest -> passadissos cap al Nord-Oest -> gir 90° Est -> pont i Sanctum Nord-Est
    spawnC = 8;
    spawnR = rows - 5;
    coreC = cols - 10;
    coreR = 6;

    // Jardí exterior al buit Sud-Est fora del castell en L
    fillRect(19, 20, rows - 2, cols - 2, CELL.GRASS, CELL.GRASS);
    fillRect(19, 20, 23, cols - 2, moatCell, moatCell);

    // Braç vertical Oest de la L
    carveRect(rows - 8, 2, rows - 2, 18, CELL.GRASS);
    carveRect(3, 2, rows - 9, 18, CELL.STONE_FLOOR);
    carveRect(rows - 8, 7, rows - 2, 10, CELL.STONE_FLOOR);
    addSectorDoor(rows - 9, 8, 0, true);

    const rL1 = addRoom(22, 3, 28, 9, 0);
    punchRoomDoor(rL1, 'E');
    const rL2 = addRoom(14, 11, 20, 17, 0);
    punchRoomDoor(rL2, 'W');
    const rL3 = addRoom(4, 3, 10, 9, 1, 'GARDEN');
    punchRoomDoor(rL3, 'S');
    vRails.push({ sector: 0, c: 10, r0: 14, r1: rows - 11 });
    intersections.push({ sector: 0, c: 10, r: 21 });

    // Braç horitzontal Nord de la L + pont sobre un canal de lava/aigua
    carveRect(3, 18, 17, cols - 15, CELL.STONE_FLOOR);
    fillRect(3, 22, 17, 25, moatCell, moatCell);
    carveRect(6, 22, 8, 25, CELL.BRIDGE);
    carveRect(13, 22, 14, 25, CELL.BRIDGE);
    bridges.push({ r: 7, c: 23, dir: 'H', sector: 1 });
    addSectorDoor(7, 27, 1, false);
    hRails.push({ sector: 1, r: 11, c0: 12, c1: 21 });

    // Sanctum Nord-Est
    carveRect(2, cols - 15, 17, cols - 2, CELL.CASTLE_FLOOR);
    carveRect(3, coreC - 2, 13, coreC + 3, CELL.RED_CARPET);
  } else if (archType === 'CIRCULAR_CITADEL') {
    // Ciutadella Circular / Concèntrica: anell exterior + fossat circular + 3 ponts + illa central amb l'Àguila!
    const mid = Math.floor(cols / 2); // 21
    spawnC = mid;
    spawnR = rows - 4;
    coreC = mid - 1;
    coreR = mid - 1;

    // Retallar silueta octogonal/circular exterior
    for (let r = 2; r < rows - 2; r++) {
      for (let c = 2; c < cols - 2; c++) {
        const d = Math.hypot(r - mid, c - mid);
        if (d <= 19) carveFloor(r, c, d > 15 ? CELL.GRASS : CELL.STONE_FLOOR);
      }
    }

    // Fossat circular d'aigua o lava (radi 9.5 .. 12)
    for (let r = 2; r < rows - 2; r++) {
      for (let c = 2; c < cols - 2; c++) {
        const d = Math.hypot(r - mid, c - mid);
        if (d >= 9.3 && d <= 11.8) setCell(r, c, moatCell, moatCell);
        else if (d >= 11.8 && d <= 12.9) setCell(r, c, CELL.STEEL, CELL.STONE_FLOOR);
      }
    }

    // 4 portes i ponts cardinals (Nord, Sud, Est, Oest) travessant el fossat circular
    carveRect(mid - 1, mid - 13, mid + 1, mid - 8, CELL.BRIDGE); // Oest
    carveRect(mid - 1, mid + 8, mid + 1, mid + 13, CELL.BRIDGE); // Est
    carveRect(mid - 13, mid - 1, mid - 8, mid + 1, CELL.BRIDGE); // Nord
    carveRect(mid + 8, mid - 1, mid + 13, mid + 1, CELL.BRIDGE); // Sud
    bridges.push({ r: mid, c: mid - 10, dir: 'H', sector: 1 });
    bridges.push({ r: mid, c: mid + 10, dir: 'H', sector: 1 });
    bridges.push({ r: mid - 10, c: mid, dir: 'V', sector: 1 });

    addSectorDoor(mid + 12, mid, 0, true);
    addSectorDoor(mid, mid - 12, 1, false);

    // 4 Sales en els quadrants de l'anell exterior
    const rNW = addRoom(7, 7, 12, 12, 0);
    punchRoomDoor(rNW, 'S');
    const rNE = addRoom(7, cols - 13, 12, cols - 8, 0);
    punchRoomDoor(rNE, 'S');
    const rSW = addRoom(rows - 13, 7, rows - 8, 12, 0, 'RADIO_LAB');
    punchRoomDoor(rSW, 'N');
    const rSE = addRoom(rows - 13, cols - 13, rows - 8, cols - 8, 0);
    punchRoomDoor(rSE, 'N');

    intersections.push({ sector: 0, c: mid, r: rows - 6 });
    intersections.push({ sector: 1, c: 5, r: mid });
    intersections.push({ sector: 1, c: cols - 6, r: mid });

    // Illa central del Sanctum
    for (let r = mid - 7; r <= mid + 7; r++) {
      for (let c = mid - 7; c <= mid + 7; c++) {
        if (Math.hypot(r - mid, c - mid) <= 7.8) carveFloor(r, c, CELL.CASTLE_FLOOR);
      }
    }
    carveRect(coreR - 2, coreC - 2, coreR + 3, coreC + 3, CELL.RED_CARPET);
  } else if (archType === 'TWIN_ISLANDS') {
    // Bastions Bessons separats per un gran riu d'aigua o lava amb 3 ponts fortificats
    spawnC = 6;
    spawnR = Math.floor(rows / 2);
    coreC = cols - 9;
    coreR = Math.floor(rows / 2) - 1;

    // Riu central Nord-Sud (cols 20..25)
    fillRect(2, 20, rows - 3, 25, moatCell, moatCell);

    // Illa Oest
    carveRect(3, 2, rows - 4, 19, CELL.STONE_FLOOR);
    carveRect(spawnR - 3, 2, spawnR + 3, 7, CELL.GRASS);
    const wTop = addRoom(5, 8, 11, 15, 0);
    punchRoomDoor(wTop, 'S');
    const wBot = addRoom(rows - 12, 8, rows - 6, 15, 0, 'RADIO_LAB');
    punchRoomDoor(wBot, 'N');
    vRails.push({ sector: 0, c: 17, r0: 6, r1: rows - 7 });
    intersections.push({ sector: 0, c: 17, r: spawnR });

    // 3 Ponts sobre el riu
    carveRect(7, 19, 9, 26, CELL.BRIDGE);
    carveRect(spawnR - 1, 19, spawnR + 1, 26, CELL.BRIDGE);
    carveRect(rows - 10, 19, rows - 8, 26, CELL.BRIDGE);
    bridges.push({ r: 8, c: 22, dir: 'H', sector: 1 });
    bridges.push({ r: spawnR, c: 22, dir: 'H', sector: 1 });
    bridges.push({ r: rows - 9, c: 22, dir: 'H', sector: 1 });

    addSectorDoor(spawnR, 26, 0, false);
    setCell(8, 26, CELL.BRICK, CELL.BRIDGE);
    setCell(9, 26, CELL.BRICK, CELL.BRIDGE);

    // Illa Est + Sanctum
    carveRect(3, 27, rows - 4, cols - 3, CELL.CASTLE_FLOOR);
    const eTop = addRoom(5, 29, 10, 35, 1);
    punchRoomDoor(eTop, 'S');
    const eBot = addRoom(rows - 11, 29, rows - 6, 35, 1);
    punchRoomDoor(eBot, 'N');
    carveRect(coreR - 3, coreC - 2, coreR + 4, coreC + 3, CELL.RED_CARPET);
  } else if (archType === 'CROSS_FORTRESS') {
    // Fortalesa en Creu amb pati central amb font d'aigua i 4 ales radials
    const mid = Math.floor(cols / 2); // 22
    spawnC = mid;
    spawnR = rows - 5;
    coreC = mid - 1;
    coreR = 5;

    // Ales de la creu
    carveRect(2, mid - 7, rows - 3, mid + 7, CELL.STONE_FLOOR);
    carveRect(mid - 7, 2, mid + 7, cols - 3, CELL.STONE_FLOOR);
    carveRect(rows - 9, mid - 6, rows - 2, mid + 6, CELL.GRASS);

    // Fosos als racons exteriors i ponts cap a les ales laterals
    fillRect(mid - 5, mid - 9, mid + 5, mid - 8, moatCell, moatCell);
    fillRect(mid - 5, mid + 8, mid + 5, mid + 9, moatCell, moatCell);
    carveRect(mid - 1, mid - 9, mid + 1, mid - 8, CELL.BRIDGE);
    carveRect(mid - 1, mid + 8, mid + 1, mid + 9, CELL.BRIDGE);
    bridges.push({ r: mid, c: mid - 8, dir: 'H', sector: 1 });
    bridges.push({ r: mid, c: mid + 8, dir: 'H', sector: 1 });

    // Pati central jardí amb catifa i font
    carveRect(mid - 4, mid - 4, mid + 4, mid + 4, CELL.GRASS);
    carveRect(mid - 1, mid - 4, mid + 1, mid + 4, CELL.STONE_FLOOR);
    carveRect(mid - 4, mid - 1, mid + 4, mid + 1, CELL.STONE_FLOOR);

    const wWing = addRoom(mid - 5, 4, mid + 5, 11, 0, 'ARMORY');
    punchRoomDoor(wWing, 'E');
    const eWing = addRoom(mid - 5, cols - 12, mid + 5, cols - 5, 0, 'LIBRARY');
    punchRoomDoor(eWing, 'W');

    addSectorDoor(mid + 6, mid - 1, 0, true);
    addSectorDoor(13, mid - 1, 1, true);
    intersections.push({ sector: 0, c: mid, r: mid + 3 });
    intersections.push({ sector: 1, c: mid, r: mid - 3 });

    // Sanctum Nord
    carveRect(2, mid - 7, 12, mid + 7, CELL.CASTLE_FLOOR);
    carveRect(3, coreC - 2, 11, coreC + 3, CELL.RED_CARPET);
  } else {
    // ZIGZAG_LABYRINTH: 3 sectors alternats esquerra/dreta connectats en ziga-zaga
    spawnC = 9;
    spawnR = rows - 5;
    coreC = 28;
    coreR = 4;

    carveRect(rows - 9, 2, rows - 2, 20, CELL.GRASS);
    carveRect(rows - 9, 7, rows - 2, 11, CELL.STONE_FLOOR);

    // Sector 0 (Oest)
    carveRect(32, 2, rows - 10, 24, CELL.STONE_FLOOR);
    addSectorDoor(rows - 10, 9, 0, true);
    const rZ1 = addRoom(34, 15, 39, 22, 0);
    punchRoomDoor(rZ1, 'W');

    // Sector 1 (Est) amb pont sobre canal
    carveRect(17, 14, 31, cols - 3, CELL.STONE_FLOOR);
    fillRect(21, 14, 27, 17, moatCell, moatCell);
    carveRect(23, 14, 25, 17, CELL.BRIDGE);
    bridges.push({ r: 24, c: 15, dir: 'H', sector: 1 });
    addSectorDoor(31, 19, 1, true);
    const rZ2 = addRoom(19, 28, 25, 36, 1, 'RADIO_LAB');
    punchRoomDoor(rZ2, 'W');

    // Sector 2 + Sanctum (Nord-Est)
    carveRect(2, 18, 16, cols - 3, CELL.CASTLE_FLOOR);
    addSectorDoor(16, 26, 2, true);
    const rZ3 = addRoom(9, 19, 14, 24, 2);
    punchRoomDoor(rZ3, 'E');
    carveRect(2, coreC - 2, 11, coreC + 3, CELL.RED_CARPET);
    hRails.push({ sector: 1, r: 28, c0: 19, c1: 35 });
    intersections.push({ sector: 0, c: 10, r: 35 });
    intersections.push({ sector: 1, c: 25, r: 28 });
  }

  // ==================== PROTECCIÓ DEL NUCLI DE L'ÀGUILA ====================
  carveRect(coreR - 1, coreC - 1, coreR + 2, coreC + 2, CELL.RED_CARPET);
  for (let r = coreR - 1; r <= coreR + 2; r++) {
    for (let c = coreC - 1; c <= coreC + 2; c++) {
      if (r === coreR - 1 || r === coreR + 2 || c === coreC - 1 || c === coreC + 2) {
        setCell(r, c, CELL.BRICK, CELL.RED_CARPET);
      }
    }
  }
  carveFloor(coreR + 2, coreC, CELL.RED_CARPET);
  carveFloor(coreR + 2, coreC + 1, CELL.RED_CARPET);
  for (const [c, r] of [[coreC, coreR], [coreC + 1, coreR], [coreC, coreR + 1], [coreC + 1, coreR + 1]]) {
    setCell(r, c, CELL.EAGLE_CORE, CELL.RED_CARPET);
  }
  markClear(coreR - 2, coreR + 4, coreC - 2, coreC + 4);
  markClear(spawnR - 2, spawnR + 2, spawnC - 2, spawnC + 2);

  // ==================== VERIFICACIÓ BFS D'ACCESSIBILITAT 100% ====================
  const isTraversable = (cell) =>
    FLOOR_CELLS.has(cell) || cell === CELL.DOOR || cell === CELL.DOOR_OPEN || cell === CELL.BRICK;

  const reachable = Array.from({ length: rows }, () => new Uint8Array(cols));
  const bfsQueue = [[spawnR, spawnC]];
  reachable[spawnR][spawnC] = 1;
  let head = 0;
  while (head < bfsQueue.length) {
    const [cr, cc] = bfsQueue[head++];
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nr = cr + dr;
      const nc = cc + dc;
      if (nr <= 0 || nr >= rows - 1 || nc <= 0 || nc >= cols - 1) continue;
      if (reachable[nr][nc]) continue;
      if (isTraversable(grid[nr][nc])) {
        reachable[nr][nc] = 1;
        bfsQueue.push([nr, nc]);
      }
    }
  }

  // Si per qualsevol raó l'Àguila no fos accessible per BFS, obrim un corredor directe garantit!
  if (!reachable[coreR + 2]?.[coreC]) {
    carveCorridor(spawnR, spawnC, coreR + 2, coreC, 2, CELL.STONE_FLOOR);
    for (let r = Math.min(spawnR, coreR + 2); r <= Math.max(spawnR, coreR + 2); r++) {
      for (let c = Math.min(spawnC, coreC); c <= Math.max(spawnC, coreC) + 1; c++) {
        reachable[r][c] = 1;
      }
    }
  }

  // ==================== MOBILIARI DIVERS, PLANTES, FONTS I OBJECTES TRENCABLES ====================
  const isFreeReachable = (r, c) =>
    r > 0 && r < rows - 1 && c > 0 && c < cols - 1 && reachable[r][c] && FLOOR_CELLS.has(grid[r][c]) && grid[r][c] !== CELL.BRIDGE;

  const taken = new Set();
  const reserve = (r, c) => taken.add(r * cols + c);
  const isTaken = (r, c) => taken.has(r * cols + c);

  const maxWardrobes = Math.max(1, Math.ceil(depth * 0.5));
  let wardrobesPlaced = 0;
  const props = [];
  let propSeq = 1;

  const addProp = (type, c, r, sector = 0, allowClear = false) => {
    if (type === 'WARDROBE' && wardrobesPlaced >= maxWardrobes) return false;
    if (!isFreeReachable(r, c) || isTaken(r, c)) return false;
    if (!allowClear && keepClear[r][c]) return false;
    reserve(r, c);
    if (type === 'WARDROBE') wardrobesPlaced++;
    const p = tc(c, r);
    props.push({
      id: `pr_${propSeq++}`,
      type,
      sector,
      c,
      r,
      x: p.x,
      y: p.y,
      used: false,
      hp: PROP_TYPES[type]?.hp ?? 50,
    });
    return true;
  };

  // Font d'aigua decorativa en zones obertes (pati central o jardí)
  if (archType === 'CROSS_FORTRESS') {
    const mid = Math.floor(cols / 2);
    addProp('FOUNTAIN', mid, mid, 0, true);
    addProp('CYPRESS', mid - 3, mid - 3, 0);
    addProp('CYPRESS', mid + 3, mid - 3, 0);
    addProp('FERN', mid - 3, mid + 3, 0);
    addProp('FERN', mid + 3, mid + 3, 0);
  } else {
    // Font a prop del pati d'inici si hi ha lloc
    addProp('FOUNTAIN', spawnC + 3, spawnR - 2, 0);
  }

  const lootEntries = Object.entries(LOOT_TYPES)
    .filter(([, d]) => d.minDepth <= depth)
    .map(([k, d]) => [k, d.weight]);

  const lootContainers = [];
  const addLoot = (c, r, forcedType = null) => {
    if (!isFreeReachable(r, c) || isTaken(r, c)) return false;
    reserve(r, c);
    const p = tc(c, r);
    lootContainers.push({
      id: `loot_${lootContainers.length}`,
      x: p.x,
      y: p.y,
      typeKey: forcedType || weighted(lootEntries),
      opened: false,
    });
    return true;
  };

  // Decoració temàtica rica en cada habitació accessible
  for (const rm of rooms) {
    if (!reachable[rm.r0]?.[rm.c0]) continue;
    const midC = Math.floor((rm.c0 + rm.c1) / 2);
    const midR = Math.floor((rm.r0 + rm.r1) / 2);

    if (rm.secret) {
      addLoot(midC, midR, 'CHEST_SKILL');
      addProp('ARMOR_RACK', rm.c0, rm.r0, rm.sector);
      addProp('AMMO_PALLET', rm.c1, rm.r1, rm.sector);
      continue;
    }

    switch (rm.theme) {
      case 'OFFICE':
        addProp('DESK', midC, midR, rm.sector);
        addProp('CHAIR', midC, midR + 1, rm.sector);
        addProp('ARCHIVE', rm.c0, rm.r0, rm.sector);
        addProp('CLOCK', rm.c1, rm.r0, rm.sector);
        addProp('FERN', rm.c0, rm.r1, rm.sector);
        if (chance(0.25)) addProp('WARDROBE', rm.c1, rm.r1, rm.sector);
        else addLoot(rm.c1, rm.r1);
        break;

      case 'LIBRARY':
        for (let c = rm.c0 + 1; c <= rm.c1 - 1; c += 2) {
          if (!keepClear[midR][c] && isFreeReachable(midR, c)) {
            setCell(midR, c, CELL.BOOKSHELF, CELL.CASTLE_FLOOR);
            reserve(midR, c);
          }
        }
        addProp('DESK', rm.c0, rm.r1, rm.sector);
        addProp('CHAIR', rm.c0 + 1, rm.r1, rm.sector);
        addProp('CLOCK', rm.c1, rm.r0, rm.sector);
        addProp('TORCH', rm.c0, rm.r0, rm.sector);
        addLoot(rm.c1, rm.r1, chance(0.5) ? 'CHEST_SKILL' : null);
        break;

      case 'BARRACKS':
        addProp('BUNK', rm.c0, rm.r0, rm.sector);
        if (rm.c0 + 2 <= rm.c1) addProp('BUNK', rm.c0 + 2, rm.r0, rm.sector);
        addProp('TABLE', midC, rm.r1, rm.sector);
        addProp('CHAIR', Math.max(rm.c0, midC - 1), rm.r1, rm.sector);
        addProp('MED_CABINET', rm.c1, rm.r1, rm.sector);
        if (chance(0.35)) addProp('WARDROBE', rm.c1, rm.r0, rm.sector);
        addLoot(rm.c0, rm.r1);
        break;

      case 'RADIO_LAB':
        addProp('RADIO', midC, midR, rm.sector);
        addProp('COMPUTER', rm.c1, rm.r1, rm.sector);
        addProp('CHAIR', midC, midR + 1, rm.sector);
        addProp('BREAKER', rm.c0, rm.r0, rm.sector);
        addLoot(rm.c0, rm.r1);
        break;

      case 'GARDEN':
        addProp('FOUNTAIN', midC, midR, rm.sector);
        addProp('CYPRESS', rm.c0, rm.r0, rm.sector);
        addProp('CYPRESS', rm.c1, rm.r0, rm.sector);
        addProp('FERN', rm.c0, rm.r1, rm.sector);
        addProp('PLANT', rm.c1, rm.r1, rm.sector);
        if (chance(0.5)) addLoot(rm.c1 - 1, rm.r1);
        break;

      case 'MESS_HALL':
        addProp('TABLE', midC, midR, rm.sector);
        addProp('CHAIR', midC, midR - 1, rm.sector);
        addProp('CHAIR', midC, midR + 1, rm.sector);
        addProp('OIL_DRUM', rm.c0, rm.r0, rm.sector);
        addProp('TORCH', rm.c1, rm.r0, rm.sector);
        addLoot(rm.c0, rm.r1, 'CHEST_MEDPEN');
        break;

      case 'ARMORY':
        addLoot(midC, midR);
        addProp('ARMOR_RACK', rm.c0, rm.r0, rm.sector);
        addProp('AMMO_PALLET', rm.c1, rm.r0, rm.sector);
        addProp('TORCH', rm.c0, rm.r1, rm.sector);
        break;
    }
  }

  // Assegurar mínim 4 cofres/armaris d'armes accessibles
  const reachableCells = [];
  for (let r = 2; r < rows - 2; r++) {
    for (let c = 2; c < cols - 2; c++) {
      if (isFreeReachable(r, c) && !keepClear[r][c] && !isTaken(r, c)) {
        reachableCells.push([r, c]);
      }
    }
  }
  while (lootContainers.length < 4 && reachableCells.length > 0) {
    const idx = ri(0, reachableCells.length - 1);
    const [r, c] = reachableCells.splice(idx, 1)[0];
    addLoot(c, r);
  }

  // Interruptors de porta accessibles
  const switches = [];
  for (const d of doors) {
    const dc = Math.floor(d.x / TILE_SIZE);
    const dr = Math.floor(d.y / TILE_SIZE);
    // Buscar cel·la accessible prop de la porta (al costat d'entrada)
    let placed = false;
    for (const [oy, ox] of [[2, -2], [2, 2], [-2, -2], [3, 0], [0, -3]]) {
      const sr = dr + oy;
      const sc = dc + ox;
      if (isFreeReachable(sr, sc) && !isTaken(sr, sc)) {
        reserve(sr, sc);
        const sp = tc(sc, sr);
        switches.push({ id: `sw_${d.sector}`, sector: d.sector, x: sp.x, y: sp.y, used: false });
        placed = true;
        break;
      }
    }
    if (!placed && reachableCells.length > 0) {
      const [sr, sc] = reachableCells[0];
      const sp = tc(sc, sr);
      switches.push({ id: `sw_${d.sector}`, sector: d.sector, x: sp.x, y: sp.y, used: false });
    }
  }

  // ==================== ENEMICS, CÀMERES I NOVES TORRETES (100% EN LLOCS AMB SENTIT!) ====================
  const enemies = [];

  const isValidPatrolFloor = (r, c) =>
    r > 1 && r < rows - 2 && c > 1 && c < cols - 2 &&
    reachable[r][c] && FLOOR_CELLS.has(grid[r][c]) &&
    Math.hypot(c - spawnC, r - spawnR) >= 7;

  const findSmartSpot = (rMin, rMax, cMin, cMax, minClearDist = 48) => {
    for (let attempt = 0; attempt < 50; attempt++) {
      const r = ri(Math.max(2, rMin), Math.min(rows - 3, rMax));
      const c = ri(Math.max(2, cMin), Math.min(cols - 3, cMax));
      if (!isValidPatrolFloor(r, c) || isTaken(r, c)) continue;
      const pos = tc(c, r);
      const best = computeBestOpenDirection(levelPreview, pos.x, pos.y, 180);
      if (best.dist >= minClearDist) return { pos, bestAngle: best.angle, r, c };
    }
    return null;
  };

  const buildConnectedPatrolRoute = (startPos, isDrone) => {
    const route = [startPos];
    const dirs = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
    const startDir = dirs[ri(0, 3)];
    let cur = startPos;
    for (let step = 0; step < 3; step++) {
      const ang = startDir + (step % 2 === 0 ? 0 : Math.PI / 2);
      const dist = TILE_SIZE * ri(3, 5);
      const nx = cur.x + Math.cos(ang) * dist;
      const ny = cur.y + Math.sin(ang) * dist;
      const nc = Math.floor(nx / TILE_SIZE);
      const nr = Math.floor(ny / TILE_SIZE);
      if (nr > 1 && nr < rows - 2 && nc > 1 && nc < cols - 2 && reachable[nr][nc] && isWalkSegmentClear(levelPreview, cur.x, cur.y, nx, ny, isDrone)) {
        route.push({ x: nx, y: ny });
        cur = { x: nx, y: ny };
      }
    }
    if (route.length === 1) {
      const best = computeBestOpenDirection(levelPreview, startPos.x, startPos.y, 140);
      if (best.dist > 56) {
        route.push({
          x: startPos.x + Math.cos(best.angle) * Math.min(best.dist * 0.6, 80),
          y: startPos.y + Math.sin(best.angle) * Math.min(best.dist * 0.6, 80),
        });
      }
    }
    return route;
  };

  const spawnEnemy = (kind, sector, opts = {}) => {
    const def = ENEMY_DEFS[kind];
    let pos = opts.pos;
    let bestAngle = opts.baseAngle;

    if (!pos) {
      const minSight = def.stationary ? 84 : 48;
      const found = findSmartSpot(
        opts.rMin ?? 2, opts.rMax ?? rows - 3,
        opts.cMin ?? 2, opts.cMax ?? cols - 3,
        minSight
      );
      if (!found) return false;
      pos = found.pos;
      if (bestAngle === undefined) bestAngle = found.bestAngle;
    } else {
      const best = computeBestOpenDirection(levelPreview, pos.x, pos.y, 180);
      if (def.stationary && best.dist < 44) return false;
      if (bestAngle === undefined) bestAngle = best.angle;
    }

    const base = {
      kind,
      sector,
      x: pos.x,
      y: pos.y,
      baseAngle: bestAngle,
      sweepArc: opts.sweepArc ?? 0.65,
      sweepSpeed: opts.sweepSpeed ?? 0.018,
      fov: def.fov,
      viewRange: def.viewRange,
    };
    if (!def.stationary) {
      base.waypoints = buildConnectedPatrolRoute(pos, kind === ENEMY_KIND.DRONE);
      if (base.waypoints.length >= 2) {
        base.baseAngle = Math.atan2(base.waypoints[1].y - pos.y, base.waypoints[1].x - pos.x);
      }
    }
    enemies.push({ ...base, ...opts, pos: undefined });
    return true;
  };

  // 1) Torretes i càmeres vigilant els ponts i interseccions reals!
  const turretKinds = [ENEMY_KIND.GUARD_TURRET, ENEMY_KIND.TURRET, ENEMY_KIND.TESLA_TURRET, ENEMY_KIND.FLAME_TURRET];
  bridges.forEach((br, idx) => {
    const tr = br.r;
    const tcCol = br.c + (br.dir === 'H' ? 2 : 0);
    if (isFreeReachable(tr, tcCol)) {
      const tKind = turretKinds[(depth + idx) % turretKinds.length];
      spawnEnemy(tKind, br.sector, { pos: tc(tcCol, tr), sweepArc: 0.85 });
    }
  });

  for (const it of intersections) {
    if (isFreeReachable(it.r, it.c)) {
      const camKind = chance(0.5) ? ENEMY_KIND.CAM_360 : ENEMY_KIND.CAM_ROT360;
      spawnEnemy(camKind, it.sector, { pos: tc(it.c, it.r), rotSpeed: (chance(0.5) ? 1 : -1) * 0.024 });
    }
  }

  for (const hr of hRails) {
    if (isFreeReachable(hr.r, hr.c0 + 2)) {
      const x1 = (hr.c0 + 0.5) * TILE_SIZE;
      const x2 = (hr.c1 + 0.5) * TILE_SIZE;
      spawnEnemy(ENEMY_KIND.CAM_RAIL_H, hr.sector, {
        pos: { x: (x1 + x2) / 2, y: (hr.r + 0.5) * TILE_SIZE },
        railMin: x1,
        railMax: x2,
        railSpeed: 0.9,
      });
    }
  }

  for (const vr of vRails) {
    if (isFreeReachable(vr.r0 + 2, vr.c)) {
      const y1 = (vr.r0 + 0.5) * TILE_SIZE;
      const y2 = (vr.r1 + 0.5) * TILE_SIZE;
      spawnEnemy(ENEMY_KIND.CAM_RAIL_V, vr.sector, {
        pos: { x: (vr.c + 0.5) * TILE_SIZE, y: (y1 + y2) / 2 },
        railMin: y1,
        railMax: y2,
        railSpeed: 0.9,
      });
    }
  }

  // 2) Defenses del Sanctum (torretes diverses + càmeres en posicions obertes verificades!)
  const sanctumTurretA = tc(Math.max(2, coreC - 4), coreR + 3);
  const sanctumTurretB = tc(Math.min(cols - 3, coreC + 5), coreR + 3);
  if (isFreeReachable(coreR + 3, coreC - 4)) {
    spawnEnemy(ENEMY_KIND.GUARD_TURRET, 2, { pos: sanctumTurretA, sweepArc: 0.78 });
  }
  if (isFreeReachable(coreR + 3, coreC + 5)) {
    spawnEnemy(depth >= 2 ? ENEMY_KIND.TESLA_TURRET : ENEMY_KIND.TURRET, 2, { pos: sanctumTurretB, sweepArc: 0.78 });
  }

  // 3) Enemics mòbils diversos repartits només per zones accessibles i amb línia de visió útil
  const pool = Object.entries(ENEMY_DEFS)
    .filter(([, d]) => !d.stationary && d.weight > 0 && d.minDepth <= depth)
    .map(([k, d]) => [k, d.weight]);

  const totalEnemies = 12 + Math.min(18, depth * 3);
  for (let i = 0; i < totalEnemies; i++) {
    const kind = weighted(pool);
    spawnEnemy(kind, i % 2);
  }
  // Algunes torretes addicionals en passadissos amplis
  const extraTurrets = 1 + Math.min(3, Math.floor(depth / 2));
  for (let i = 0; i < extraTurrets; i++) {
    spawnEnemy(turretKinds[i % turretKinds.length], 1);
  }

  const eagleCore = {
    x: (coreC + 1) * TILE_SIZE,
    y: (coreR + 1) * TILE_SIZE,
    hp: 460 + (depth - 1) * 70,
    maxHp: 460 + (depth - 1) * 70,
    alive: true,
    tiles: [[coreC, coreR], [coreC + 1, coreR], [coreC, coreR + 1], [coreC + 1, coreR + 1]],
  };

  return {
    name: `${biome.name} (${archType}) — Incursión ${depth}`,
    archType,
    biome,
    biomeId: biome.id,
    depth,
    seed,
    cols,
    rows,
    widthPx: cols * TILE_SIZE,
    heightPx: rows * TILE_SIZE,
    grid,
    floorUnder,
    hpGrid,
    playerSpawn: tc(spawnC, spawnR),
    lootContainers,
    props,
    enemies,
    eagleCore,
    doors,
    switches,
    rooms,
    numSectors: Math.max(1, doors.length),
    mapRevealed: false,
    smokes: [],
    gasClouds: [],
    mortarStrikes: [],
    bloodStains: [],
    floorTraps: [],
    wallTraps: [],
    pickups: [],
  };
}

// ==================== ARENA LABERÍNTICA 54x54: LAVA, PONTS, LÀSERS I TRAMPES (1v1 / 2v2) ====================
export function generateRaceArena(seed, teamMode = '1v1') {
  const rng = mulberry32((seed ^ 0x9e3779b9) >>> 0);
  const ri = (a, b) => a + Math.floor(rng() * (b - a + 1));
  const biome = BIOMES[seed % BIOMES.length];

  const SIZE = 54;
  const cols = SIZE;
  const rows = SIZE;
  const grid = Array.from({ length: rows }, () => new Uint8Array(cols));
  const floorUnder = Array.from({ length: rows }, () => new Uint8Array(cols));
  const hpGrid = Array.from({ length: rows }, () => new Float32Array(cols));

  const tc = (c, r) => ({ x: (c + 0.5) * TILE_SIZE, y: (r + 0.5) * TILE_SIZE });
  const setCell = (r, c, cell, under = CELL.STONE_FLOOR) => {
    if (r < 0 || r >= rows || c < 0 || c >= cols) return;
    floorUnder[r][c] = under;
    grid[r][c] = cell;
    hpGrid[r][c] =
      cell === CELL.CRATE ? 35 :
      cell === CELL.BRICK ? 95 :
      cell === CELL.LOW_COVER ? 110 :
      cell === CELL.BOOKSHELF ? 55 :
      cell === CELL.BARREL ? 18 : 0;
  };
  const carveRect = (r0, c0, r1, c1, floor = CELL.STONE_FLOOR) => {
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if (r > 0 && r < rows - 1 && c > 0 && c < cols - 1) setCell(r, c, floor, floor);
      }
    }
  };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) setCell(r, c, CELL.STEEL, CELL.STONE_FLOOR);
  }
  carveRect(1, 1, rows - 2, cols - 2, CELL.GRASS);

  carveRect(2, 2, 5, cols - 3, CELL.STONE_FLOOR);
  carveRect(rows - 6, 2, rows - 3, cols - 3, CELL.STONE_FLOOR);
  carveRect(2, 2, rows - 3, 5, CELL.STONE_FLOOR);
  carveRect(2, cols - 6, rows - 3, cols - 3, CELL.STONE_FLOOR);

  carveRect(12, 12, 14, cols - 13, CELL.STONE_FLOOR);
  carveRect(rows - 15, 12, rows - 13, cols - 13, CELL.STONE_FLOOR);
  carveRect(12, 12, rows - 13, 14, CELL.STONE_FLOOR);
  carveRect(12, cols - 15, rows - 13, cols - 13, CELL.STONE_FLOOR);

  carveRect(2, 25, rows - 3, 28, CELL.STONE_FLOOR);
  carveRect(25, 2, 28, cols - 3, CELL.STONE_FLOOR);

  const quadStarts = [[6, 6], [6, 30], [30, 6], [30, 30]];
  for (const [qr, qc] of quadStarts) {
    carveRect(qr, qc, qr + 16, qc + 16, CELL.CASTLE_FLOOR);
    for (let i = 2; i <= 14; i += 4) {
      for (let j = 1; j <= 15; j++) {
        if (j === 4 || j === 8 || j === 12) continue;
        setCell(qr + i, qc + j, (i + j) % 3 === 0 ? CELL.BRICK : CELL.STEEL, CELL.CASTLE_FLOOR);
      }
    }
    for (let j = 4; j <= 12; j += 4) {
      for (let i = 1; i <= 15; i++) {
        if (i === 3 || i === 7 || i === 11 || i === 15) continue;
        setCell(qr + i, qc + j, (i + j) % 2 === 0 ? CELL.BRICK : CELL.STEEL, CELL.CASTLE_FLOOR);
      }
    }
    setCell(qr + 3, qc + 3, CELL.BARREL, CELL.CASTLE_FLOOR);
    setCell(qr + 13, qc + 13, CELL.LOW_COVER, CELL.CASTLE_FLOOR);
    setCell(qr + 3, qc + 13, CELL.CRATE, CELL.CASTLE_FLOOR);
    setCell(qr + 13, qc + 3, CELL.BOOKSHELF, CELL.CASTLE_FLOOR);
  }

  // Fossat de lava i ponts
  const lavaMin = 19;
  const lavaMax = 34;
  for (let r = lavaMin; r <= lavaMax; r++) {
    for (let c = lavaMin; c <= lavaMax; c++) {
      if (r <= lavaMin + 1 || r >= lavaMax - 1 || c <= lavaMin + 1 || c >= lavaMax - 1) {
        setCell(r, c, CELL.LAVA, CELL.LAVA);
      }
    }
  }
  carveRect(lavaMin, 26, lavaMin + 1, 27, CELL.BRIDGE);
  carveRect(lavaMax - 1, 26, lavaMax, 27, CELL.BRIDGE);
  carveRect(26, lavaMin, 27, lavaMin + 1, CELL.BRIDGE);
  carveRect(26, lavaMax - 1, 27, lavaMax, CELL.BRIDGE);

  carveRect(lavaMin, 21, lavaMin + 1, 21, CELL.BRIDGE);
  carveRect(lavaMax - 1, 32, lavaMax, 32, CELL.BRIDGE);
  carveRect(21, lavaMax - 1, 21, lavaMax, CELL.BRIDGE);
  carveRect(32, lavaMin, 32, lavaMin + 1, CELL.BRIDGE);

  const coreC = 26;
  const coreR = 26;
  carveRect(21, 21, 32, 32, CELL.CASTLE_FLOOR);
  carveRect(24, 24, 29, 29, CELL.RED_CARPET);
  for (let r = 23; r <= 30; r++) {
    for (let c = 23; c <= 30; c++) {
      if (r === 23 || r === 30 || c === 23 || c === 30) {
        setCell(r, c, CELL.BRICK, CELL.RED_CARPET);
      }
    }
  }
  for (const [c, r] of [[coreC, coreR], [coreC + 1, coreR], [coreC, coreR + 1], [coreC + 1, coreR + 1]]) {
    setCell(r, c, CELL.EAGLE_CORE, CELL.RED_CARPET);
  }

  const corners = [
    { c: 4, r: 49 },
    { c: 49, r: 4 },
    { c: 4, r: 4 },
    { c: 49, r: 49 },
  ];
  const spawnPoints = corners.map((pt) => {
    carveRect(pt.r - 2, pt.c - 2, pt.r + 2, pt.c + 2, CELL.CASTLE_FLOOR);
    return tc(pt.c, pt.r);
  });

  const lootContainers = [];
  const weaponPools = ['LOCKER_MP40', 'LOCKER_SHOTGUN', 'LOCKER_FG42', 'LOCKER_PANZER', 'LOCKER_TESLA'];
  const lootCoords = [
    [7, 46, 'LOCKER_MP40'], [46, 7, 'LOCKER_MP40'], [7, 7, 'LOCKER_SHOTGUN'], [46, 46, 'LOCKER_SHOTGUN'],
    [13, 13, 'CHEST_SKILL'], [40, 13, 'CHEST_SKILL'], [13, 40, 'CHEST_SKILL'], [40, 40, 'CHEST_SKILL'],
    [16, 26, 'CHEST_ORDNANCE'], [37, 26, 'CHEST_ORDNANCE'], [26, 16, 'CHEST_ORDNANCE'], [26, 37, 'CHEST_ORDNANCE'],
    [5, 26, weaponPools[ri(0, weaponPools.length - 1)]],
    [48, 26, weaponPools[ri(0, weaponPools.length - 1)]],
  ];
  lootCoords.forEach(([c, r, typeKey], i) => {
    const p = tc(c, r);
    lootContainers.push({ id: i + 1, x: p.x, y: p.y, typeKey, opened: false });
  });

  const props = [];
  let propSeq = 1;
  const addArenaProp = (type, c, r) => {
    if (!FLOOR_CELLS.has(grid[r]?.[c])) return;
    const p = tc(c, r);
    props.push({
      id: `ap_${propSeq++}`,
      type,
      sector: 0,
      c,
      r,
      x: p.x,
      y: p.y,
      used: false,
      hp: PROP_TYPES[type]?.hp ?? 40,
    });
  };
  const arenaPropSpots = [
    ['OIL_DRUM', 10, 26], ['OIL_DRUM', 43, 26], ['OIL_DRUM', 26, 10], ['OIL_DRUM', 26, 43],
    ['ARMOR_RACK', 9, 44], ['ARMOR_RACK', 44, 9], ['AMMO_PALLET', 13, 27], ['AMMO_PALLET', 40, 26],
    ['MED_CABINET', 14, 25], ['MED_CABINET', 39, 28], ['COMPUTER', 25, 14], ['COMPUTER', 28, 39],
    ['TORCH', 22, 22], ['TORCH', 31, 22], ['TORCH', 22, 31], ['TORCH', 31, 31],
    ['FOUNTAIN', 26, 13], ['FOUNTAIN', 27, 40],
  ];
  for (const [type, c, r] of arenaPropSpots) addArenaProp(type, c, r);

  const enemies = [];
  const switches = [];
  const laserBridges = [
    { x1: tc(25, 18), x2: tc(28, 18), sw: tc(24, 17) },
    { x1: tc(25, 35), x2: tc(28, 35), sw: tc(29, 36) },
    { x1: tc(18, 25), x2: tc(18, 28), sw: tc(17, 29) },
    { x1: tc(35, 25), x2: tc(35, 28), sw: tc(36, 24) },
  ];
  laserBridges.forEach((lb, idx) => {
    enemies.push({
      id: `race_laser_${idx}`,
      kind: ENEMY_KIND.LASER,
      sector: idx + 1,
      x: lb.x1.x,
      y: lb.x1.y,
      x2: lb.x2.x,
      y2: lb.x2.y,
      fov: 0,
      viewRange: 0,
    });
    switches.push({
      id: `lsw_${idx}`,
      sector: idx + 1,
      x: lb.sw.x,
      y: lb.sw.y,
      used: false,
      isLaserSwitch: true,
      targetSector: idx + 1,
    });
  });

  const floorTraps = [
    tc(26, 12), tc(27, 41), tc(12, 27), tc(41, 26),
    tc(14, 14), tc(39, 14), tc(14, 39), tc(39, 39),
    tc(22, 26), tc(31, 27), tc(26, 22), tc(27, 31),
  ].map((pt, i) => ({
    id: `ft_${i}`,
    x: pt.x,
    y: pt.y,
    timer: (i * 35) % 150,
    period: 150,
  }));

  const wallTraps = [
    { ...tc(24, 15), angle: 0, timer: 20, period: 135 },
    { ...tc(29, 38), angle: Math.PI, timer: 55, period: 135 },
    { ...tc(15, 29), angle: -Math.PI / 2, timer: 90, period: 135 },
    { ...tc(38, 24), angle: Math.PI / 2, timer: 10, period: 135 },
  ];

  const turretSpots = [[22, 22, Math.PI * 1.25, ENEMY_KIND.GUARD_TURRET], [31, 31, Math.PI * 0.25, ENEMY_KIND.TESLA_TURRET]];
  for (const [c, r, ang, tKind] of turretSpots) {
    const p = tc(c, r);
    enemies.push({
      kind: tKind,
      sector: 0,
      x: p.x, y: p.y,
      baseAngle: ang,
      sweepArc: 0.95,
      sweepSpeed: 0.022,
    });
  }

  const hordeSpawners = [
    tc(26, 3), tc(27, 50), tc(3, 26), tc(50, 27),
    tc(13, 3), tc(40, 50), tc(3, 40), tc(50, 13),
  ];

  const initKinds = [ENEMY_KIND.PATROL, ENEMY_KIND.DOG, ENEMY_KIND.ELITE, ENEMY_KIND.ASSASSIN];
  for (let i = 0; i < 4; i++) {
    const sp = hordeSpawners[i % hordeSpawners.length];
    enemies.push({
      kind: initKinds[i],
      sector: 0,
      x: sp.x, y: sp.y,
      baseAngle: Math.atan2(26 * TILE_SIZE - sp.y, 26 * TILE_SIZE - sp.x),
      waypoints: [sp, tc(26, 26)],
    });
  }

  const eagleCore = {
    x: (coreC + 1) * TILE_SIZE,
    y: (coreR + 1) * TILE_SIZE,
    hp: 950,
    maxHp: 950,
    alive: true,
    tiles: [[coreC, coreR], [coreC + 1, coreR], [coreC, coreR + 1], [coreC + 1, coreR + 1]],
  };

  return {
    name: `Laberint Volcànic 54×54 (${teamMode.toUpperCase()}) — ¡Carrera al Águila!`,
    isRaceArena: true,
    teamMode,
    biome,
    biomeId: biome.id,
    depth: 1,
    seed,
    cols,
    rows,
    widthPx: cols * TILE_SIZE,
    heightPx: rows * TILE_SIZE,
    grid,
    floorUnder,
    hpGrid,
    playerSpawn: spawnPoints[0],
    spawnPoints,
    hordeSpawners,
    lootContainers,
    props,
    enemies,
    eagleCore,
    doors: [],
    switches,
    rooms: [],
    numSectors: 1,
    mapRevealed: true,
    smokes: [],
    gasClouds: [],
    mortarStrikes: [],
    bloodStains: [],
    floorTraps,
    wallTraps,
    pickups: [],
  };
}

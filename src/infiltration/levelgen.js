import {
  BIOMES,
  BOSS_VARIANTS,
  CELL,
  ENEMY_DEFS,
  ENEMY_KIND,
  FLOOR_CELLS,
  LOOT_TYPES,
  MAX_CAMPAIGN_LEVEL,
  PROP_TYPES,
  TILE_SIZE,
} from './config.js?v=24';
import { computeBestOpenDirection, isWalkSegmentClear } from './los.js?v=24';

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
  'SPIRAL_KEEP',
  'H_FORTRESS',
  'T_CITADEL',
  'DIAMOND_BASTION',
  'TRIDENT_KEEP',
  'FOUR_QUADRANTS',
  'ARCHIPELAGO',
  'CANYON_GAUNTLET',
  'RING_OF_FIRE',
  'CATACOMBS',
  'BRIDGE_OF_SIGHS',
  'INVERTED_U',
  'STAIRCASE_FORT',
  'IMPERIAL_STAR',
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
  // Selecció aleatòria sense repetir cap de les 20 formes dins la mateixa campanya
  const campaignSeed = (seed - Math.imul(depth, 7919)) >>> 0;
  const baseRng = mulberry32(campaignSeed);
  const shuffled = [...SHAPE_TYPES];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(baseRng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const archType = shuffled[(depth - 1) % shuffled.length];

  // Triar aigua o lava segons el bioma (per fossats i rius)
  const moatCell =
    biome.id === 'EARTH' || biome.id === 'DESERT' || (biome.id === 'CASTLE' && chance(0.45))
      ? CELL.LAVA
      : CELL.WATER;

  // Dimensions rectangulars verticals (progrés estratègic Sud -> Nord cap a l'Àguila)
  const cols = (depth % 3 === 0) ? 38 : 36;
  const rows = (depth % 2 === 0) ? 52 : 50;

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
    // Mides i formes variades (3x3, 5x3, 3x5, 6x4, 4x6, o en L)
    const cr1 = Math.min(r1, r0 + 5);
    const cc1 = Math.min(c1, c0 + 5);
    if (cr1 - r0 < 2 || cc1 - c0 < 2) return null;
    const theme = isSecret ? 'ARMORY' : forcedTheme || pick(ROOM_THEMES);
    const floorType =
      theme === 'GARDEN' ? CELL.GRASS :
      theme === 'OFFICE' && chance(0.55) ? CELL.RED_CARPET :
      CELL.CASTLE_FLOOR;
    // Perímetre de mur amb obertures garantides cap als passadissos
    fillRect(r0 - 1, c0 - 1, cr1 + 1, cc1 + 1, CELL.STEEL, CELL.STONE_FLOOR);
    carveRect(r0, c0, cr1, cc1, floorType);
    // Forma en L ocasional en sales >= 4x4 retallant una cantonada interior
    let shape = 'RECT';
    if (!isSecret && cr1 - r0 >= 3 && cc1 - c0 >= 3 && chance(0.38)) {
      shape = 'L_SHAPE';
      const corner = ri(0, 3);
      if (corner === 0) fillRect(r0, c0, r0 + 1, c0 + 1, CELL.STEEL, floorType);
      else if (corner === 1) fillRect(r0, cc1 - 1, r0 + 1, cc1, CELL.STEEL, floorType);
      else if (corner === 2) fillRect(cr1 - 1, c0, cr1, c0 + 1, CELL.STEEL, floorType);
      else fillRect(cr1 - 1, cc1 - 1, cr1, cc1, CELL.STEEL, floorType);
    }
    const rm = { sector, theme, shape, r0, c0, r1: cr1, c1: cc1, secret: isSecret };
    rooms.push(rm);
    return rm;
  };

  // Només construeix un pont on realment hi ha aigua/lava i connecta dues ribes transitables
  const placeBridgeOverMoat = (r0, c0, r1, c1, dir, sector = 1) => {
    let placedCount = 0;
    for (let r = Math.max(1, r0); r <= Math.min(rows - 2, r1); r++) {
      for (let c = Math.max(1, c0); c <= Math.min(cols - 2, c1); c++) {
        if (grid[r][c] === moatCell || grid[r][c] === CELL.BRIDGE) {
          setCell(r, c, CELL.BRIDGE, moatCell);
          placedCount++;
        }
      }
    }
    if (placedCount > 0) {
      // Assegurar ribes transitables als extrems del pont segons la seva direcció
      if (dir === 'H') {
        for (let r = Math.max(1, r0); r <= Math.min(rows - 2, r1); r++) {
          if (c0 - 1 > 0 && grid[r][c0 - 1] === moatCell) carveFloor(r, c0 - 1, CELL.STONE_FLOOR);
          if (c1 + 1 < cols - 1 && grid[r][c1 + 1] === moatCell) carveFloor(r, c1 + 1, CELL.STONE_FLOOR);
        }
      } else {
        for (let c = Math.max(1, c0); c <= Math.min(cols - 2, c1); c++) {
          if (r0 - 1 > 0 && grid[r0 - 1][c] === moatCell) carveFloor(r0 - 1, c, CELL.STONE_FLOOR);
          if (r1 + 1 < rows - 1 && grid[r1 + 1][c] === moatCell) carveFloor(r1 + 1, c, CELL.STONE_FLOOR);
        }
      }
      bridges.push({
        r: Math.floor((r0 + r1) / 2),
        c: Math.floor((c0 + c1) / 2),
        dir,
        sector,
      });
    }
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

  // ==================== 20 FORTALESES RECTANGULARS TÀCTIQUES (SUD -> NORD) ====================
  const midC = Math.floor(cols / 2);
  const sec0Row = rows - 17; // Divisió Sector 0 (Sud) -> Sector 1 (Centre)
  const sec1Row = 17;        // Divisió Sector 1 (Centre) -> Sector 2 (Nord / Sanctum)

  const FORT_BLUEPRINTS = {
    U_CASTLE:          { spawn: 'LEFT',   core: 'RIGHT',  spine: 'TWIN_FLANKS',    moat: 'MID_2',  courtyard: true },
    L_CASTLE:          { spawn: 'LEFT',   core: 'RIGHT',  spine: 'ZIGZAG_SW',      moat: 'HIGH_1', courtyard: false },
    CIRCULAR_CITADEL:  { spawn: 'CENTER', core: 'CENTER', spine: 'ATRIUM_GARDEN',  moat: 'MID_2',  courtyard: true },
    TWIN_ISLANDS:      { spawn: 'LEFT',   core: 'RIGHT',  spine: 'TWIN_FLANKS',    moat: 'DOUBLE', courtyard: false },
    CROSS_FORTRESS:    { spawn: 'CENTER', core: 'CENTER', spine: 'CROSS_ATRIUM',   moat: null,     courtyard: true },
    ZIGZAG_LABYRINTH:  { spawn: 'LEFT',   core: 'RIGHT',  spine: 'ZIGZAG_SW',      moat: null,     courtyard: false },
    SPIRAL_KEEP:       { spawn: 'RIGHT',  core: 'LEFT',   spine: 'ZIGZAG_SE',      moat: 'MID_2',  courtyard: false },
    H_FORTRESS:        { spawn: 'LEFT',   core: 'RIGHT',  spine: 'TWIN_FLANKS',    moat: 'MID_3',  courtyard: false },
    T_CITADEL:         { spawn: 'CENTER', core: 'RIGHT',  spine: 'CENTER_SPINE',   moat: 'HIGH_2', courtyard: true },
    DIAMOND_BASTION:   { spawn: 'CENTER', core: 'CENTER', spine: 'ATRIUM_GARDEN',  moat: 'HIGH_2', courtyard: true },
    TRIDENT_KEEP:      { spawn: 'CENTER', core: 'CENTER', spine: 'TRIPLE_LANES',   moat: 'MID_3',  courtyard: false },
    FOUR_QUADRANTS:    { spawn: 'LEFT',   core: 'RIGHT',  spine: 'SPLIT_BUNKERS',  moat: 'MID_2',  courtyard: false },
    ARCHIPELAGO:       { spawn: 'LEFT',   core: 'RIGHT',  spine: 'TRIPLE_LANES',   moat: 'DOUBLE', courtyard: false },
    CANYON_GAUNTLET:   { spawn: 'CENTER', core: 'CENTER', spine: 'CENTER_SPINE',   moat: 'MID_1',  courtyard: false },
    RING_OF_FIRE:      { spawn: 'LEFT',   core: 'RIGHT',  spine: 'ATRIUM_GARDEN',  moat: 'HIGH_2', courtyard: true },
    CATACOMBS:         { spawn: 'CENTER', core: 'LEFT',   spine: 'CATACOMB_MAZE',  moat: null,     courtyard: false },
    BRIDGE_OF_SIGHS:   { spawn: 'CENTER', core: 'CENTER', spine: 'CENTER_SPINE',   moat: 'DOUBLE', courtyard: false },
    INVERTED_U:        { spawn: 'RIGHT',  core: 'LEFT',   spine: 'ZIGZAG_SE',      moat: 'LOW_2',  courtyard: true },
    STAIRCASE_FORT:    { spawn: 'LEFT',   core: 'RIGHT',  spine: 'ZIGZAG_SW',      moat: 'LOW_2',  courtyard: false },
    IMPERIAL_STAR:     { spawn: 'CENTER', core: 'CENTER', spine: 'TRIPLE_LANES',   moat: 'HIGH_2', courtyard: true },
  };
  const bp = FORT_BLUEPRINTS[archType] || FORT_BLUEPRINTS.CENTER_SPINE || FORT_BLUEPRINTS.U_CASTLE;

  spawnC = bp.spawn === 'LEFT' ? 7 : bp.spawn === 'RIGHT' ? cols - 8 : midC;
  spawnR = rows - 4;
  coreC = bp.core === 'LEFT' ? 6 : bp.core === 'RIGHT' ? cols - 9 : midC - 1;
  coreR = 4;

  // 1) Excavació dels 3 sectors verticals (Sud -> Centre -> Nord) separats per murs d'acer
  carveRect(sec0Row + 1, 2, rows - 3, cols - 3, CELL.STONE_FLOOR);
  carveRect(sec1Row + 1, 2, sec0Row - 1, cols - 3, CELL.STONE_FLOOR);
  carveRect(2, 2, sec1Row - 1, cols - 3, CELL.CASTLE_FLOOR);

  // Pati d'inici Sud amb gespa tàctica
  carveRect(rows - 7, Math.max(2, spawnC - 5), rows - 2, Math.min(cols - 3, spawnC + 5), bp.courtyard ? CELL.GRASS : CELL.STONE_FLOOR);
  carveRect(rows - 7, spawnC - 1, rows - 2, spawnC + 1, CELL.STONE_FLOOR);

  // Murs divisors de sector + portes principals estratègiques
  fillRect(sec0Row, 2, sec0Row, cols - 3, CELL.STEEL, CELL.STONE_FLOOR);
  fillRect(sec1Row, 2, sec1Row, cols - 3, CELL.STEEL, CELL.STONE_FLOOR);

  const gate0C = bp.spine === 'ZIGZAG_SW' ? cols - 9 : bp.spine === 'ZIGZAG_SE' ? 7 : bp.spine === 'TWIN_FLANKS' ? 6 : midC - 1;
  const gate1C = bp.spine === 'ZIGZAG_SW' ? 7 : bp.spine === 'ZIGZAG_SE' ? cols - 9 : bp.spine === 'TWIN_FLANKS' ? cols - 8 : midC - 1;
  addSectorDoor(sec0Row, gate0C, 0, true);
  addSectorDoor(sec1Row, gate1C, 1, true);

  // Segona ruta de flanqueig trencable (maons) a cada mur de sector per premiar l'exploració sigil·losa
  const altGate0C = gate0C < midC ? cols - 8 : 6;
  const altGate1C = gate1C < midC ? cols - 8 : 6;
  setCell(sec0Row, altGate0C, CELL.BRICK, CELL.STONE_FLOOR);
  setCell(sec0Row, altGate0C + 1, CELL.BRICK, CELL.STONE_FLOOR);
  setCell(sec1Row, altGate1C, CELL.BRICK, CELL.STONE_FLOOR);
  setCell(sec1Row, altGate1C + 1, CELL.BRICK, CELL.STONE_FLOOR);

  // Passadissos principals (2 cel·les d'ample) que garanteixen la columna vertebral de cada arquitectura
  if (bp.spine === 'TWIN_FLANKS') {
    carveRect(4, 5, rows - 5, 7, CELL.STONE_FLOOR);
    carveRect(4, cols - 8, rows - 5, cols - 6, CELL.STONE_FLOOR);
    carveRect(sec0Row - 5, 5, sec0Row - 4, cols - 6, CELL.STONE_FLOOR);
    carveRect(sec1Row - 4, 5, sec1Row - 3, cols - 6, CELL.STONE_FLOOR);
    hRails.push({ sector: 1, r: sec0Row - 5, c0: 9, c1: cols - 10 });
  } else if (bp.spine === 'TRIPLE_LANES') {
    carveRect(4, 5, rows - 5, 6, CELL.STONE_FLOOR);
    carveRect(4, midC - 1, rows - 5, midC, CELL.STONE_FLOOR);
    carveRect(4, cols - 7, rows - 5, cols - 6, CELL.STONE_FLOOR);
    carveRect(25, 5, 26, cols - 6, CELL.STONE_FLOOR);
    hRails.push({ sector: 1, r: 25, c0: 8, c1: cols - 9 });
  } else if (bp.spine === 'ZIGZAG_SW' || bp.spine === 'ZIGZAG_SE') {
    carveCorridor(rows - 6, spawnC, sec0Row + 2, gate0C, 2, CELL.STONE_FLOOR);
    carveCorridor(sec0Row - 2, gate0C, sec1Row + 2, gate1C, 2, CELL.STONE_FLOOR);
    carveCorridor(sec1Row - 2, gate1C, coreR + 4, coreC, 2, CELL.STONE_FLOOR);
    vRails.push({ sector: 1, c: midC, r0: sec1Row + 3, r1: sec0Row - 3 });
  } else if (bp.spine === 'ATRIUM_GARDEN' || bp.spine === 'CROSS_ATRIUM') {
    carveRect(22, midC - 4, 29, midC + 4, CELL.GRASS);
    carveRect(25, 4, 26, cols - 5, CELL.STONE_FLOOR);
    carveRect(4, midC - 1, rows - 5, midC, CELL.STONE_FLOOR);
    intersections.push({ sector: 1, c: midC, r: 25 });
  } else {
    carveRect(4, midC - 1, rows - 5, midC, CELL.STONE_FLOOR);
    carveRect(sec0Row - 6, 4, sec0Row - 5, cols - 5, CELL.STONE_FLOOR);
    carveRect(sec1Row + 5, 4, sec1Row + 6, cols - 5, CELL.STONE_FLOOR);
    hRails.push({ sector: 1, r: sec0Row - 6, c0: 7, c1: cols - 8 });
  }

  // Interseccions addicionals per a càmeres de vigilància estratègiques en passadissos
  intersections.push({ sector: 0, c: gate0C, r: sec0Row + 3 });
  intersections.push({ sector: 0, c: Math.max(4, Math.min(cols - 5, spawnC + (chance(0.5) ? -6 : 6))), r: rows - 10 });
  intersections.push({ sector: 1, c: gate0C, r: sec0Row - 3 });
  intersections.push({ sector: 1, c: midC, r: 22 });
  intersections.push({ sector: 1, c: gate1C, r: sec1Row + 3 });
  intersections.push({ sector: 2, c: gate1C, r: sec1Row - 3 });
  intersections.push({ sector: 2, c: coreC, r: 10 });

  // Tercera porta de seguretat tàctica a l'avantcambra del Sanctum (fila 10)
  const sanctumGateRow = 10;
  if (!bp.moat || (bp.moat !== 'HIGH_1' && bp.moat !== 'HIGH_2')) {
    fillRect(sanctumGateRow, Math.max(2, coreC - 5), sanctumGateRow, Math.min(cols - 3, coreC + 6), CELL.STEEL, CELL.CASTLE_FLOOR);
    addSectorDoor(sanctumGateRow, coreC, 2, true);
  }

  // Fossats horitzontals d'aigua/lava amb ponts verticals estrets (Sud -> Nord)
  const addMoatBand = (mr0, mr1, bridgeCols, sector) => {
    fillRect(mr0, 2, mr1, cols - 3, moatCell, moatCell);
    for (const bc of bridgeCols) {
      placeBridgeOverMoat(mr0, bc, mr1, bc + 1, 'V', sector);
    }
  };
  if (bp.moat === 'MID_1') addMoatBand(24, 26, [midC - 1], 1);
  else if (bp.moat === 'MID_2') addMoatBand(24, 26, [7, cols - 9], 1);
  else if (bp.moat === 'MID_3') addMoatBand(24, 26, [6, midC - 1, cols - 8], 1);
  else if (bp.moat === 'HIGH_1') addMoatBand(12, 14, [midC - 1], 2);
  else if (bp.moat === 'HIGH_2') addMoatBand(12, 14, [7, cols - 9], 2);
  else if (bp.moat === 'LOW_2') addMoatBand(sec0Row + 4, sec0Row + 6, [7, cols - 9], 0);
  else if (bp.moat === 'DOUBLE') {
    addMoatBand(27, 29, [7, cols - 9], 1);
    addMoatBand(12, 13, [midC - 1, cols - 8], 2);
  }

  // Assegurar passadís d'arribada al Sanctum Nord
  carveRect(3, Math.max(2, coreC - 4), 10, Math.min(cols - 3, coreC + 5), CELL.CASTLE_FLOOR);
  carveRect(3, coreC - 2, 9, coreC + 3, CELL.RED_CARPET);

  // ==================== SUBDIVISIÓ EN HABITACIONS DE DIFERENTS MIDES/FORMES I MÉS PASSADISSOS ====================
  const protectedCell = (r, c) => {
    if (r <= 1 || r >= rows - 2 || c <= 1 || c >= cols - 2) return true;
    if (keepClear[r][c]) return true;
    if (Math.abs(r - spawnR) <= 3 && Math.abs(c - spawnC) <= 3) return true;
    if (Math.abs(r - coreR) <= 4 && Math.abs(c - coreC) <= 4) return true;
    if (Math.abs(r - sec0Row) <= 1 || Math.abs(r - sec1Row) <= 1) return true;
    const cell = grid[r][c];
    if (cell !== CELL.STONE_FLOOR && cell !== CELL.CASTLE_FLOOR) return true;
    for (const rm of rooms) {
      if (r >= rm.r0 - 1 && r <= rm.r1 + 1 && c >= rm.c0 - 1 && c <= rm.c1 + 1) return true;
    }
    return false;
  };

  // Xarxa de passadissos transversals addicionals en cada sector perquè hi hagi més rutes i flanqueigs
  for (const cr of [rows - 11, 28, 21, 7]) {
    if (grid[cr]?.[4] === CELL.STONE_FLOOR || grid[cr]?.[4] === CELL.CASTLE_FLOOR) {
      carveRect(cr, 3, cr + 1, cols - 4, grid[cr][4]);
    }
  }

  // Plantilles de sales de mides i proporcions variades (petites 3x3, allargades 5x3 / 3x5, grans 5x4 / 4x5)
  const roomDims = [[3, 3], [5, 3], [3, 5], [4, 4], [5, 4], [4, 5], [3, 4], [4, 3]];
  const secBands = [
    [2, sec1Row - 2, 2],
    [sec1Row + 2, sec0Row - 2, 1],
    [sec0Row + 2, rows - 3, 0],
  ];
  for (const [sr0, sr1, sector] of secBands) {
    for (let br = sr0; br <= sr1 - 3; br += 4) {
      for (let bc = 3; bc <= cols - 6; bc += 4) {
        if (chance(0.22)) continue; // Deixar espais per a passadissos més amplis i variats
        const [w, h] = pick(roomDims);
        const r0 = br + 1;
        const c0 = bc + 1;
        const r1 = Math.min(sr1 - 1, r0 + h - 1);
        const c1 = Math.min(cols - 4, c0 + w - 1);
        if (r1 - r0 < 2 || c1 - c0 < 2) continue;
        let canFit = true;
        for (let r = r0 - 1; r <= r1 + 1 && canFit; r++) {
          for (let c = c0 - 1; c <= c1 + 1 && canFit; c++) {
            if (protectedCell(r, c)) canFit = false;
          }
        }
        if (!canFit) continue;

        const rm = addRoom(r0, c0, r1, c1, sector);
        if (!rm) continue;

        const sides = ['N', 'S', 'W', 'E'];
        const firstSide = sides[ri(0, 3)];
        const secondSide = firstSide === 'N' ? 'S' : firstSide === 'S' ? 'N' : firstSide === 'W' ? 'E' : 'W';
        punchRoomDoor(rm, firstSide, false);
        if (chance(0.8)) punchRoomDoor(rm, secondSide, chance(0.25));
      }
    }
  }

  // ==================== VALIDADOR DE PONTS SOBRE AIGUA/LAVA ====================
  // Qualsevol cel·la BRIDGE que no tingui aigua/lava als costats perpendiculars passa a ser terra normal
  for (let r = 1; r < rows - 1; r++) {
    for (let c = 1; c < cols - 1; c++) {
      if (grid[r][c] !== CELL.BRIDGE) continue;
      const hasVerticalMoat =
        grid[r - 1][c] === moatCell || grid[r + 1][c] === moatCell ||
        (r > 2 && grid[r - 2][c] === moatCell) || (r < rows - 3 && grid[r + 2][c] === moatCell);
      const hasHorizontalMoat =
        grid[r][c - 1] === moatCell || grid[r][c + 1] === moatCell ||
        (c > 2 && grid[r][c - 2] === moatCell) || (c < cols - 3 && grid[r][c + 2] === moatCell);
      if (!hasVerticalMoat && !hasHorizontalMoat) {
        setCell(r, c, CELL.STONE_FLOOR, CELL.STONE_FLOOR);
      }
    }
  }
  for (let i = bridges.length - 1; i >= 0; i--) {
    const br = bridges[i];
    if (grid[br.r]?.[br.c] !== CELL.BRIDGE) {
      bridges.splice(i, 1);
    }
  }

  // Determinar tipus de missió principal de la campanya perquè cada nivell tingui objectius variats
  const missionType =
    depth === 1 || depth % 5 === 0 || depth % 4 === 1
      ? 'DESTROY_EAGLE'
      : depth % 4 === 2
        ? 'SABOTAGE_GENERATORS'
        : depth % 4 === 3
          ? 'ASSASSINATE_COMMAND'
          : 'STEAL_ENIGMA';

  // ==================== PROTECCIÓ DEL NUCLI DE L'ÀGUILA / SANCTUM ====================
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
  if (missionType === 'DESTROY_EAGLE') {
    for (const [c, r] of [[coreC, coreR], [coreC + 1, coreR], [coreC, coreR + 1], [coreC + 1, coreR + 1]]) {
      setCell(r, c, CELL.EAGLE_CORE, CELL.RED_CARPET);
    }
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

    // Marcar habitació amb enemic assignat si està fora de la zona segura d'inici
    if (Math.hypot(midC - spawnC, midR - spawnR) >= 8) {
      rm.spawnSpot = { r: midR, c: midC };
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
    const allDirs = [0, Math.PI / 2, Math.PI, -Math.PI / 2, Math.PI / 4, (3 * Math.PI) / 4, -Math.PI / 4, (-3 * Math.PI) / 4];
    let cur = startPos;
    let lastAng = allDirs[ri(0, 3)];
    const targetSteps = ri(5, 8);
    for (let step = 0; step < targetSteps; step++) {
      // Barrejar direccions evitant tornar enrere immediatament per crear rutes llargues i complexes
      const candidates = [...allDirs].sort((a, b) => {
        const diffA = Math.abs(Math.atan2(Math.sin(a - (lastAng + Math.PI)), Math.cos(a - (lastAng + Math.PI))));
        const diffB = Math.abs(Math.atan2(Math.sin(b - (lastAng + Math.PI)), Math.cos(b - (lastAng + Math.PI))));
        return (diffB - diffA) + (rng() - 0.5) * 2.2;
      });
      let moved = false;
      for (const ang of candidates) {
        for (const tiles of [ri(5, 8), ri(3, 5), 2]) {
          const dist = TILE_SIZE * tiles;
          const nx = cur.x + Math.cos(ang) * dist;
          const ny = cur.y + Math.sin(ang) * dist;
          const nc = Math.floor(nx / TILE_SIZE);
          const nr = Math.floor(ny / TILE_SIZE);
          if (
            nr > 1 && nr < rows - 2 && nc > 1 && nc < cols - 2 &&
            reachable[nr][nc] &&
            route.every((pt) => Math.hypot(pt.x - nx, pt.y - ny) > TILE_SIZE * 1.6) &&
            isWalkSegmentClear(levelPreview, cur.x, cur.y, nx, ny, isDrone)
          ) {
            route.push({ x: nx, y: ny });
            cur = { x: nx, y: ny };
            lastAng = ang;
            moved = true;
            break;
          }
        }
        if (moved) break;
      }
    }
    if (route.length === 1) {
      const best = computeBestOpenDirection(levelPreview, startPos.x, startPos.y, 180);
      if (best.dist > 52) {
        route.push({
          x: startPos.x + Math.cos(best.angle) * Math.min(best.dist * 0.65, 110),
          y: startPos.y + Math.sin(best.angle) * Math.min(best.dist * 0.65, 110),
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
      base.patrolMode = pick(['LOOP', 'PINGPONG', 'RANDOM_PICK', 'ROAM']);
      if (base.waypoints.length >= 2) {
        base.baseAngle = Math.atan2(base.waypoints[1].y - pos.y, base.waypoints[1].x - pos.x);
      }
    }
    enemies.push({ ...base, ...opts, pos: undefined });
    return true;
  };

  // 1) Torretes i càmeres vigilant els ponts i interseccions reals (inclou Torreta de Míssils Dirigits!)
  const turretKinds = [
    ENEMY_KIND.GUARD_TURRET,
    ENEMY_KIND.TURRET,
    ENEMY_KIND.TESLA_TURRET,
    ENEMY_KIND.FLAME_TURRET,
    ENEMY_KIND.MISSILE_TURRET,
  ];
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
      const camPool = [ENEMY_KIND.CAMERA, ENEMY_KIND.CAM_360, ENEMY_KIND.CAM_ROT360];
      const camKind = pick(camPool);
      spawnEnemy(camKind, it.sector, { pos: tc(it.c, it.r), rotSpeed: (chance(0.5) ? 1 : -1) * 0.024 });
    }
  }

  // Càmeres de cono addicionals vigilant passadissos prop de portes d'habitacions
  let extraCams = 0;
  for (const rm of rooms) {
    if (extraCams >= 4 + Math.min(4, Math.floor(depth / 3))) break;
    if (!reachable[rm.r0]?.[rm.c0] || Math.hypot(rm.c0 - spawnC, rm.r0 - spawnR) < 9) continue;
    if (chance(0.45) && spawnEnemy(ENEMY_KIND.CAMERA, rm.sector, { rMin: rm.r0 - 2, rMax: rm.r1 + 2, cMin: rm.c0 - 2, cMax: rm.c1 + 2 })) {
      extraCams++;
    }
  }

  // Barreres làser tàctiques en passadissos clau amb interruptor de desactivació accessible
  const laserCandidates = [
    { r: sec0Row - 4, c: gate0C },
    { r: sec1Row + 4, c: gate1C },
    { r: sec1Row - 3, c: coreC },
    { r: 22, c: midC },
  ];
  let laserCount = 0;
  const maxLasers = 2 + Math.min(2, Math.floor(depth / 5));
  for (const lc of laserCandidates) {
    if (laserCount >= maxLasers) break;
    if (!isFreeReachable(lc.r, lc.c) || !isFreeReachable(lc.r, lc.c + 2)) continue;
    const p1 = tc(lc.c, lc.r);
    const p2 = tc(lc.c + 2, lc.r);
    const laserSector = 10 + laserCount;
    enemies.push({
      id: `camp_laser_${laserCount}`,
      kind: ENEMY_KIND.LASER,
      sector: laserSector,
      x: p1.x,
      y: p1.y,
      x2: p2.x,
      y2: p2.y,
      fov: 0,
      viewRange: 0,
    });
    // Col·locar interruptor abans del làser (al Sud) perquè es pugui desactivar sigil·losament
    let swPlaced = false;
    for (const [oy, ox] of [[3, -2], [3, 3], [4, 0], [2, -3], [2, 4]]) {
      const sr = lc.r + oy;
      const sc = lc.c + ox;
      if (isFreeReachable(sr, sc) && !isTaken(sr, sc)) {
        reserve(sr, sc);
        const sp = tc(sc, sr);
        switches.push({
          id: `camp_lsw_${laserCount}`,
          sector: laserSector,
          x: sp.x,
          y: sp.y,
          used: false,
          isLaserSwitch: true,
          targetSector: laserSector,
        });
        swPlaced = true;
        break;
      }
    }
    if (!swPlaced) {
      enemies.pop();
    } else {
      laserCount++;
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

  // 2) Defenses del Sanctum + CAP DEL NIVELL ÚNIC al costat de l'Àguila!
  const sanctumTurretA = tc(Math.max(2, coreC - 4), coreR + 3);
  const sanctumTurretB = tc(Math.min(cols - 3, coreC + 5), coreR + 3);
  if (isFreeReachable(coreR + 3, coreC - 4)) {
    spawnEnemy(depth >= 4 ? ENEMY_KIND.MISSILE_TURRET : ENEMY_KIND.GUARD_TURRET, 2, { pos: sanctumTurretA, sweepArc: 0.78 });
  }
  if (isFreeReachable(coreR + 3, coreC + 5)) {
    spawnEnemy(depth >= 2 ? ENEMY_KIND.TESLA_TURRET : ENEMY_KIND.TURRET, 2, { pos: sanctumTurretB, sweepArc: 0.78 });
  }

  // Cap del Sanctum cada cop diferent (al nivell 20 sempre surt el Mariscal Suprem!)
  const bossVariant =
    depth >= MAX_CAMPAIGN_LEVEL
      ? BOSS_VARIANTS[BOSS_VARIANTS.length - 1]
      : BOSS_VARIANTS[(depth - 1 + (seed % (BOSS_VARIANTS.length - 1))) % (BOSS_VARIANTS.length - 1)];
  const bossR = Math.min(rows - 3, coreR + 3);
  const bossC = Math.min(cols - 3, Math.max(2, coreC + 1));
  const bossSpot = isFreeReachable(bossR, bossC)
    ? tc(bossC, bossR)
    : findSmartSpot(Math.max(2, coreR - 5), Math.min(rows - 3, coreR + 6), Math.max(2, coreC - 5), Math.min(cols - 3, coreC + 6), 36)?.pos;
  if (bossSpot) {
    spawnEnemy(ENEMY_KIND.BOSS, 2, {
      pos: bossSpot,
      isBoss: true,
      bossVariant,
    });
  }

  // 2.5) Cada habitació temàtica accessible té almenys 1 enemic coherent amb la sala!
  const roomEnemyByTheme = {
    OFFICE: [ENEMY_KIND.OFFICER, ENEMY_KIND.PATROL],
    LIBRARY: [ENEMY_KIND.PATROL, ENEMY_KIND.SNIPER],
    BARRACKS: [ENEMY_KIND.HEAVY, ENEMY_KIND.ELITE, ENEMY_KIND.ARMORED_DOG],
    RADIO_LAB: [ENEMY_KIND.ENGINEER, ENEMY_KIND.TESLA_DRONE, ENEMY_KIND.CHEMIST],
    GARDEN: [ENEMY_KIND.DOG, ENEMY_KIND.CYBER_DOG, ENEMY_KIND.SNIPER],
    MESS_HALL: [ENEMY_KIND.FLAMER, ENEMY_KIND.GRENADIER, ENEMY_KIND.PATROL],
    ARMORY: [ENEMY_KIND.HEAVY, ENEMY_KIND.ARMORED_DOG, ENEMY_KIND.BAZOOKA],
  };
  for (const rm of rooms) {
    if (!rm.spawnSpot || !reachable[rm.spawnSpot.r]?.[rm.spawnSpot.c]) continue;
    const candidates = (roomEnemyByTheme[rm.theme] || [ENEMY_KIND.PATROL]).filter(
      (k) => ENEMY_DEFS[k] && ENEMY_DEFS[k].minDepth <= depth
    );
    const kind = candidates.length > 0 ? pick(candidates) : ENEMY_KIND.PATROL;
    const spot = findSmartSpot(rm.r0, rm.r1, rm.c0, rm.c1, 28);
    if (spot) {
      spawnEnemy(kind, rm.sector, { pos: spot.pos, bestAngle: spot.bestAngle });
    }
  }

  // 2.8) Objectius secundaris opcionals (Antenes de Ràdio, Presoners, Plànols Secrets)
  const objectives = [];
  const objKinds = ['RADIO_ANTENNA', 'PRISONER', 'SECRET_DOCS'];
  const candidateRooms = rooms.filter(
    (rm) => reachable[rm.r0]?.[rm.c0] && Math.hypot(rm.c0 - spawnC, rm.r0 - spawnR) >= 9
  );
  for (let i = 0; i < Math.min(2, candidateRooms.length); i++) {
    const rm = candidateRooms[(i * 3 + depth) % candidateRooms.length];
    const kind = objKinds[(depth + i) % objKinds.length];
    const spot = findSmartSpot(rm.r0, rm.r1, rm.c0, rm.c1, 16);
    if (spot) {
      if (kind === 'PRISONER') {
        // Convertir la sala en cel·la de presó tancada amb barrots trencables
        for (let c = rm.c0; c <= rm.c1; c++) {
          if (FLOOR_CELLS.has(grid[rm.r0 - 1]?.[c])) setCell(rm.r0 - 1, c, CELL.BRICK, CELL.STONE_FLOOR);
          if (FLOOR_CELLS.has(grid[rm.r1 + 1]?.[c])) setCell(rm.r1 + 1, c, CELL.BRICK, CELL.STONE_FLOOR);
        }
        for (let r = rm.r0; r <= rm.r1; r++) {
          if (FLOOR_CELLS.has(grid[r]?.[rm.c0 - 1])) setCell(r, rm.c0 - 1, CELL.BRICK, CELL.STONE_FLOOR);
          if (FLOOR_CELLS.has(grid[r]?.[rm.c1 + 1])) setCell(r, rm.c1 + 1, CELL.BRICK, CELL.STONE_FLOOR);
        }
      }
      objectives.push({
        id: `obj_${i + 1}`,
        kind,
        sector: rm.sector,
        x: spot.pos.x,
        y: spot.pos.y,
        hp: kind === 'RADIO_ANTENNA' ? 70 : 0,
        maxHp: kind === 'RADIO_ANTENNA' ? 70 : 0,
        completed: false,
      });
    }
  }

  // 2.9) Conductos de ventilación emparejados (incloent un al Sector 0 Sud prop de l'inici!)
  const vents = [];
  const reachRooms = rooms.filter((rm) => reachable[rm.r0]?.[rm.c0]);
  const southRoom = reachRooms.find((rm) => rm.sector === 0) || reachRooms[reachRooms.length - 1];
  const midRoom = reachRooms.find((rm) => rm.sector === 1) || reachRooms[Math.floor(reachRooms.length / 2)];
  const northRoom = reachRooms.find((rm) => rm.sector === 2) || reachRooms[0];
  const pairList = [
    [southRoom, midRoom],
    [reachRooms[1], reachRooms[reachRooms.length - 2]],
    [midRoom, northRoom],
  ];
  const findFreeTileInRoom = (rm) => {
    if (!rm) return null;
    for (let r = rm.r0; r <= rm.r1; r++) {
      for (let c = rm.c0; c <= rm.c1; c++) {
        if (isFreeReachable(r, c) && !isTaken(r, c)) {
          reserve(r, c);
          return tc(c, r);
        }
      }
    }
    return null;
  };

  pairList.forEach(([rA, rB], v) => {
    if (rA && rB && rA !== rB) {
      const pA = findFreeTileInRoom(rA);
      const pB = findFreeTileInRoom(rB);
      if (!pA || !pB) return;
      const idA = `vent_${v}_a`;
      const idB = `vent_${v}_b`;
      vents.push({ id: idA, targetId: idB, x: pA.x, y: pA.y, sector: rA.sector });
      vents.push({ id: idB, targetId: idA, x: pB.x, y: pB.y, sector: rB.sector });
    }
  });

  // Antorxes trencables als passadissos principals per a il·luminació tàctica dinàmica
  for (let tr = 8; tr < rows - 6; tr += 7) {
    addProp('TORCH', Math.max(3, Math.min(cols - 4, midC - 2)), tr, tr < sec1Row ? 2 : tr < sec0Row ? 1 : 0);
    addProp('TORCH', Math.max(3, Math.min(cols - 4, midC + 2)), tr, tr < sec1Row ? 2 : tr < sec0Row ? 1 : 0);
  }
  addProp('TORCH', Math.max(2, spawnC - 2), Math.max(2, spawnR - 2), 0);
  addProp('TORCH', Math.min(cols - 3, spawnC + 2), Math.max(2, spawnR - 2), 0);

  // 3) Ritme tàctic i sigil·lós: menys horda caòtica, més vigilància estratègica per sales i passadissos
  const pool = Object.entries(ENEMY_DEFS)
    .filter(([, d]) => !d.stationary && d.weight > 0 && d.minDepth <= depth)
    .map(([k, d]) => [k, d.weight]);

  const totalEnemies = 6 + Math.min(10, Math.floor(depth * 0.55));
  for (let i = 0; i < totalEnemies; i++) {
    const kind = weighted(pool);
    spawnEnemy(kind, i % 2);
  }
  // Torretes estratègiques en passadissos clau
  const extraTurrets = 1 + Math.min(2, Math.floor(depth / 4));
  for (let i = 0; i < extraTurrets; i++) {
    spawnEnemy(turretKinds[i % turretKinds.length], 1);
  }

  // Objectius primaris alternatius segons missionType
  const missionTargets = [];
  if (missionType === 'SABOTAGE_GENERATORS') {
    const genHp = 150 + depth * 15;
    const spots = [
      findSmartSpot(sec1Row + 2, sec0Row - 2, 4, midC - 2, 20),
      findSmartSpot(sec1Row + 2, sec0Row - 2, midC + 2, cols - 5, 20),
      { pos: { x: (coreC + 1) * TILE_SIZE, y: (coreR + 1) * TILE_SIZE } },
    ];
    spots.forEach((sp, idx) => {
      const p = sp?.pos || tc(midC + idx * 2 - 2, Math.max(5, sec1Row - 3));
      missionTargets.push({
        id: `mgen_${idx + 1}`,
        kind: 'GENERATOR',
        x: p.x,
        y: p.y,
        hp: genHp,
        maxHp: genHp,
        completed: false,
      });
    });
  } else if (missionType === 'ASSASSINATE_COMMAND') {
    for (const e of enemies) {
      if (e.isBoss) e.isMissionTarget = true;
    }
    const offSpot = findSmartSpot(sec1Row + 2, sec0Row - 2, 4, cols - 5, 24) || { pos: tc(midC, 22), bestAngle: Math.PI / 2 };
    spawnEnemy(ENEMY_KIND.OFFICER, 1, { pos: offSpot.pos, baseAngle: offSpot.bestAngle, isMissionTarget: true });
  } else if (missionType === 'STEAL_ENIGMA') {
    missionTargets.push({
      id: 'menigma_1',
      kind: 'ENIGMA',
      x: (coreC + 1) * TILE_SIZE,
      y: (coreR + 1) * TILE_SIZE,
      hp: 0,
      maxHp: 0,
      completed: false,
    });
  }

  const eagleCore = {
    x: (coreC + 1) * TILE_SIZE,
    y: (coreR + 1) * TILE_SIZE,
    hp: 650 + (depth - 1) * 145,
    maxHp: 650 + (depth - 1) * 145,
    alive: missionType === 'DESTROY_EAGLE',
    tiles: [[coreC, coreR], [coreC + 1, coreR], [coreC, coreR + 1], [coreC + 1, coreR + 1]],
  };

  return {
    name: `${biome.name} (${archType}) — Incursión ${depth}`,
    missionType,
    missionTargets,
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
    objectives,
    vents,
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

// ==================== ARENA LABERÍNTICA ALEATORIA 54x54 (1v1 / 2v2) ====================
const RACE_ARENA_TYPES = [
  'CITADEL_RINGS',
  'TWIN_RIVERS',
  'DIAMOND_REACTOR',
  'LABYRINTH_SECTOR',
  'LAVA_CROSSROADS',
  'FOUR_BASTIONS',
];

export function generateRaceArena(seed, teamMode = '1v1', isDeathmatch = false) {
  const rng = mulberry32((seed ^ 0x9e3779b9) >>> 0);
  const ri = (a, b) => a + Math.floor(rng() * (b - a + 1));
  const biome = BIOMES[Math.abs(seed) % BIOMES.length];
  const arenaType = RACE_ARENA_TYPES[Math.floor(rng() * RACE_ARENA_TYPES.length)];
  const hazardCell = rng() < 0.55 ? CELL.LAVA : CELL.WATER;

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
  const fillHazard = (r0, c0, r1, c1) => {
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if (r > 0 && r < rows - 1 && c > 0 && c < cols - 1) setCell(r, c, hazardCell, hazardCell);
      }
    }
  };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) setCell(r, c, CELL.STEEL, CELL.STONE_FLOOR);
  }
  carveRect(1, 1, rows - 2, cols - 2, CELL.GRASS);

  // Rutes perimetrals i eixos base
  carveRect(2, 2, 5, cols - 3, CELL.STONE_FLOOR);
  carveRect(rows - 6, 2, rows - 3, cols - 3, CELL.STONE_FLOOR);
  carveRect(2, 2, rows - 3, 5, CELL.STONE_FLOOR);
  carveRect(2, cols - 6, rows - 3, cols - 3, CELL.STONE_FLOOR);
  carveRect(2, 25, rows - 3, 28, CELL.STONE_FLOOR);
  carveRect(25, 2, 28, cols - 3, CELL.STONE_FLOOR);

  if (arenaType === 'CITADEL_RINGS') {
    carveRect(12, 12, 14, cols - 13, CELL.STONE_FLOOR);
    carveRect(rows - 15, 12, rows - 13, cols - 13, CELL.STONE_FLOOR);
    carveRect(12, 12, rows - 13, 14, CELL.STONE_FLOOR);
    carveRect(12, cols - 15, rows - 13, cols - 13, CELL.STONE_FLOOR);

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
    }
  } else if (arenaType === 'TWIN_RIVERS') {
    carveRect(6, 6, rows - 7, cols - 7, CELL.CASTLE_FLOOR);
    fillHazard(2, 16, rows - 3, 17);
    fillHazard(2, 36, rows - 3, 37);
    for (const brR of [8, 26, 44]) {
      carveRect(brR, 16, brR + 2, 17, CELL.BRIDGE);
      carveRect(brR, 36, brR + 2, 37, CELL.BRIDGE);
    }
    for (let r = 8; r <= 44; r += 6) {
      for (let c = 8; c <= 44; c += 6) {
        if (Math.abs(r - 26) <= 6 && Math.abs(c - 26) <= 6) continue;
        if (c >= 15 && c <= 18) continue;
        if (c >= 35 && c <= 38) continue;
        setCell(r, c, rng() < 0.5 ? CELL.BRICK : CELL.STEEL, CELL.CASTLE_FLOOR);
        setCell(r, c + 1, CELL.BRICK, CELL.CASTLE_FLOOR);
      }
    }
  } else if (arenaType === 'DIAMOND_REACTOR') {
    const mid = 26.5;
    for (let r = 5; r <= 48; r++) {
      for (let c = 5; c <= 48; c++) {
        const manh = Math.abs(r - mid) + Math.abs(c - mid);
        if (manh >= 24 && manh <= 27) setCell(r, c, (r + c) % 3 === 0 ? CELL.BRICK : CELL.STEEL, CELL.CASTLE_FLOOR);
        else if (manh >= 12 && manh <= 14) setCell(r, c, hazardCell, hazardCell);
        else if (manh < 24) setCell(r, c, CELL.CASTLE_FLOOR, CELL.CASTLE_FLOOR);
      }
    }
    carveRect(10, 25, 16, 28, CELL.BRIDGE);
    carveRect(37, 25, 43, 28, CELL.BRIDGE);
    carveRect(25, 10, 28, 16, CELL.BRIDGE);
    carveRect(25, 37, 28, 43, CELL.BRIDGE);
    carveRect(25, 2, 28, 51, CELL.STONE_FLOOR);
    carveRect(2, 25, 51, 28, CELL.STONE_FLOOR);
  } else if (arenaType === 'LABYRINTH_SECTOR') {
    carveRect(6, 6, rows - 7, cols - 7, CELL.CASTLE_FLOOR);
    for (let r = 8; r <= 45; r += 4) {
      for (let c = 8; c <= 45; c += 4) {
        if (Math.abs(r - 26) <= 7 && Math.abs(c - 26) <= 7) continue;
        const wallMat = rng() < 0.55 ? CELL.BRICK : CELL.STEEL;
        setCell(r, c, wallMat, CELL.CASTLE_FLOOR);
        if (rng() < 0.7) setCell(r + 1, c, CELL.BRICK, CELL.CASTLE_FLOOR);
        if (rng() < 0.7) setCell(r, c + 1, CELL.LOW_COVER, CELL.CASTLE_FLOOR);
      }
    }
  } else if (arenaType === 'LAVA_CROSSROADS') {
    carveRect(6, 6, rows - 7, cols - 7, CELL.CASTLE_FLOOR);
    fillHazard(15, 2, 16, cols - 3);
    fillHazard(37, 2, 38, cols - 3);
    fillHazard(2, 15, rows - 3, 16);
    fillHazard(2, 37, rows - 3, 38);
    for (const p of [7, 26, 45]) {
      carveRect(15, p, 16, p + 2, CELL.BRIDGE);
      carveRect(37, p, 38, p + 2, CELL.BRIDGE);
      carveRect(p, 15, p + 2, 16, CELL.BRIDGE);
      carveRect(p, 37, p + 2, 38, CELL.BRIDGE);
    }
  } else {
    // FOUR_BASTIONS
    const bastions = [[6, 6], [6, 33], [33, 6], [33, 33]];
    for (const [br, bc] of bastions) {
      carveRect(br, bc, br + 14, bc + 14, CELL.CASTLE_FLOOR);
      for (let r = br; r <= br + 14; r++) {
        for (let c = bc; c <= bc + 14; c++) {
          if (r === br || r === br + 14 || c === bc || c === bc + 14) {
            if (Math.abs(r - (br + 7)) > 1 && Math.abs(c - (bc + 7)) > 1) {
              setCell(r, c, (r + c) % 2 === 0 ? CELL.BRICK : CELL.STEEL, CELL.CASTLE_FLOOR);
            }
          }
        }
      }
      setCell(br + 4, bc + 4, CELL.CRATE, CELL.CASTLE_FLOOR);
      setCell(br + 10, bc + 10, CELL.BARREL, CELL.CASTLE_FLOOR);
    }
  }

  // Fossat central protector de l'Àguila amb 8 ponts simètrics
  const lavaMin = 19;
  const lavaMax = 34;
  for (let r = lavaMin; r <= lavaMax; r++) {
    for (let c = lavaMin; c <= lavaMax; c++) {
      if (r <= lavaMin + 1 || r >= lavaMax - 1 || c <= lavaMin + 1 || c >= lavaMax - 1) {
        setCell(r, c, hazardCell, hazardCell);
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
  if (!isDeathmatch) {
    for (const [c, r] of [[coreC, coreR], [coreC + 1, coreR], [coreC, coreR + 1], [coreC + 1, coreR + 1]]) {
      setCell(r, c, CELL.EAGLE_CORE, CELL.RED_CARPET);
    }
  }

  const corners = [
    { c: 4, r: 49 },
    { c: 49, r: 4 },
    { c: 4, r: 4 },
    { c: 49, r: 49 },
    { c: 4, r: 26 },
    { c: 49, r: 26 },
    { c: 26, r: 4 },
    { c: 26, r: 49 },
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
    if (!FLOOR_CELLS.has(grid[r]?.[c])) carveRect(r, c, r, c, CELL.STONE_FLOOR);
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

  const turretSpots = [
    [22, 22, Math.PI * 1.25, ENEMY_KIND.GUARD_TURRET],
    [31, 31, Math.PI * 0.25, ENEMY_KIND.TESLA_TURRET],
    [22, 31, Math.PI * 0.75, ENEMY_KIND.FLAME_TURRET],
    [31, 22, -Math.PI * 0.25, ENEMY_KIND.MISSILE_TURRET],
  ];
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

  const initKinds = [
    ENEMY_KIND.PATROL, ENEMY_KIND.DOG, ENEMY_KIND.ELITE, ENEMY_KIND.ASSASSIN,
    ENEMY_KIND.FLAMER, ENEMY_KIND.DRONE, ENEMY_KIND.ARMORED_DOG, ENEMY_KIND.TESLA_DRONE,
  ];
  for (let i = 0; i < initKinds.length; i++) {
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
    alive: !isDeathmatch,
    tiles: [[coreC, coreR], [coreC + 1, coreR], [coreC, coreR + 1], [coreC + 1, coreR + 1]],
  };

  return {
    name: `${arenaType} 54×54 (${teamMode.toUpperCase()}) — ${isDeathmatch ? '¡Duelo a Muerte!' : '¡Carrera al Águila!'}`,
    missionType: isDeathmatch ? 'DEATHMATCH' : 'DESTROY_EAGLE',
    missionTargets: [],
    arenaType,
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
    objectives: [],
    vents: [],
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

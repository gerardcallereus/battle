import {
  BIOMES,
  CELL,
  ENEMY_DEFS,
  ENEMY_KIND,
  FLOOR_CELLS,
  LOOT_TYPES,
  PROP_TYPES,
  TILE_SIZE,
} from './config.js?v=10';
import { computeBestOpenDirection, isWalkSegmentClear } from './los.js';

// Generador procedural de Castillos Laberínticos con IA de posicionamiento inteligente y pocos armarios

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COLS = 40;
const SECTOR_H = 14;
const START_H = 8;
const SANCTUM_H = 11;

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

  const ARCH_TYPES = ['ZIGZAG', 'HOURGLASS', 'TWIN_WINGS', 'DIAGONAL', 'CROSS', 'CRENELLATED', 'RING_KEEP'];
  const archType = ARCH_TYPES[(depth - 1 + (seed % ARCH_TYPES.length)) % ARCH_TYPES.length];

  const numSectors = Math.min(6, 2 + Math.floor((depth + 1) * 0.65));
  const sectorTop = new Array(numSectors);
  let curY = 1 + SANCTUM_H;
  for (let k = numSectors - 1; k >= 0; k--) {
    sectorTop[k] = curY;
    curY += SECTOR_H;
  }
  const startTop = curY;
  const rows = startTop + START_H + 1;
  const cols = COLS;

  // Silueta irregular por sector según el plano arquitectónico
  const sectorBounds = new Array(numSectors);
  const mirrorDiag = (seed & 1) === 1;
  for (let k = 0; k < numSectors; k++) {
    const t = numSectors <= 1 ? 0.5 : k / (numSectors - 1);
    if (archType === 'ZIGZAG') {
      sectorBounds[k] = k % 2 === 0 ? { c0: 2, c1: 28 } : { c0: 11, c1: 37 };
    } else if (archType === 'HOURGLASS') {
      const pinch = Math.round(Math.sin(t * Math.PI) * 8);
      sectorBounds[k] = { c0: 2 + pinch, c1: 37 - pinch };
    } else if (archType === 'DIAGONAL') {
      const shift = Math.round((mirrorDiag ? 1 - t : t) * 14);
      sectorBounds[k] = { c0: 2 + shift, c1: 23 + shift };
    } else if (archType === 'CROSS') {
      const bulge = t > 0.15 && t < 0.85 ? 0 : 8;
      sectorBounds[k] = { c0: 2 + bulge, c1: 37 - bulge };
    } else if (archType === 'CRENELLATED') {
      sectorBounds[k] = { c0: ri(2, 10), c1: ri(29, 37) };
    } else {
      sectorBounds[k] = { c0: 2, c1: 37 };
    }
  }
  const sanctumBounds =
    archType === 'DIAGONAL'
      ? (mirrorDiag ? { c0: 3, c1: 25, coreC: 13 } : { c0: 14, c1: 36, coreC: 25 })
      : archType === 'CROSS'
        ? { c0: 9, c1: 30, coreC: 19 }
        : archType === 'ZIGZAG'
          ? { c0: 9, c1: 36, coreC: 22 }
          : { c0: 2, c1: 37, coreC: 19 };
  const courtBounds =
    archType === 'DIAGONAL'
      ? (mirrorDiag ? { c0: 14, c1: 37 } : { c0: 2, c1: 25 })
      : archType === 'CROSS'
        ? { c0: 9, c1: 30 }
        : { c0: 2, c1: 37 };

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
    setCell(r, c, floorType);
  };

  const carveRect = (r0, c0, r1, c1, floorType = CELL.STONE_FLOOR) => {
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) carveFloor(r, c, floorType);
    }
  };

  const markClear = (r0, r1, c0, c1) => {
    for (let r = Math.max(1, r0); r <= Math.min(rows - 2, r1); r++) {
      for (let c = Math.max(1, c0); c <= Math.min(cols - 2, c1); c++) keepClear[r][c] = 1;
    }
  };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      floorUnder[r][c] = r > startTop ? CELL.GRASS : CELL.STONE_FLOOR;
      setCell(r, c, CELL.STEEL);
    }
  }

  // Pati exterior del bioma (ajustado a la silueta irregular)
  carveRect(startTop + 1, courtBounds.c0, rows - 2, courtBounds.c1, CELL.GRASS);
  const entryMin = Math.max(courtBounds.c0 + 3, sectorBounds[0].c0 + 3);
  const entryMax = Math.min(courtBounds.c1 - 4, sectorBounds[0].c1 - 4);
  const entryGateCol = ri(Math.min(entryMin, entryMax), Math.max(entryMin, entryMax));
  carveRect(startTop + 1, entryGateCol - 1, rows - 2, entryGateCol + 2, CELL.STONE_FLOOR);
  setCell(startTop, entryGateCol, CELL.DOOR_OPEN, CELL.STONE_FLOOR);
  setCell(startTop, entryGateCol + 1, CELL.DOOR_OPEN, CELL.STONE_FLOOR);
  markClear(startTop - 2, startTop + 2, entryGateCol - 1, entryGateCol + 2);

  for (let i = 0; i < 16; i++) {
    const r = ri(startTop + 1, rows - 2);
    const c = ri(courtBounds.c0 + 1, courtBounds.c1 - 1);
    if (Math.abs(c - entryGateCol) <= 3 && r >= rows - 5) continue;
    if (keepClear[r][c]) continue;
    if (chance(0.65)) {
      setCell(r, c, CELL.BUSH, CELL.GRASS);
      if (c + 1 < courtBounds.c1 && !keepClear[r][c + 1]) setCell(r, c + 1, CELL.BUSH, CELL.GRASS);
    } else if (chance(0.5)) {
      setCell(r, c, CELL.LOW_COVER, CELL.GRASS);
    } else {
      setCell(r, c, CELL.STEEL, CELL.GRASS);
    }
  }

  const doors = [];
  const sectorDoorCol = new Array(numSectors);
  for (let k = 0; k < numSectors; k++) {
    const curB = sectorBounds[k];
    const nextB = k === numSectors - 1 ? sanctumBounds : sectorBounds[k + 1];
    const minC = Math.max(curB.c0 + 2, nextB.c0 + 2);
    const maxC = Math.min(curB.c1 - 3, nextB.c1 - 3);
    const span = Math.max(2, maxC - minC);
    const band = (k + ri(0, 2)) % 3;
    const bandA = minC + Math.floor((span * band) / 3);
    const bandB = Math.min(maxC, minC + Math.floor((span * (band + 1)) / 3));
    sectorDoorCol[k] = ri(Math.min(bandA, bandB), Math.max(bandA, bandB));
  }

  const rooms = [];
  const hRails = [];
  const vRails = [];
  const intersections = [];

  for (let k = 0; k < numSectors; k++) {
    const sb = sectorBounds[k];
    const sc0 = sb.c0;
    const sc1 = sb.c1;
    const sw = sc1 - sc0 + 1;
    const wallR = sectorTop[k];
    const ra = wallR + 1;
    const rb = wallR + SECTOR_H - 1;
    const inCol = k === 0 ? entryGateCol : sectorDoorCol[k - 1];
    const outCol = sectorDoorCol[k];

    setCell(wallR, outCol, CELL.DOOR, CELL.STONE_FLOOR);
    setCell(wallR, outCol + 1, CELL.DOOR, CELL.STONE_FLOOR);
    markClear(wallR - 2, wallR + 2, outCol - 1, outCol + 2);
    doors.push({
      sector: k,
      cells: [[wallR, outCol], [wallR, outCol + 1]],
      open: false,
      x: (outCol + 1) * TILE_SIZE,
      y: (wallR + 0.5) * TILE_SIZE,
    });

    const nextB = k === numSectors - 1 ? sanctumBounds : sectorBounds[k + 1];
    const minBC = Math.max(sc0 + 2, nextB.c0 + 2);
    const maxBC = Math.min(sc1 - 3, nextB.c1 - 3);
    const breachCol = outCol > (minBC + maxBC) / 2 ? ri(minBC, Math.max(minBC, outCol - 4)) : ri(Math.min(maxBC, outCol + 4), maxBC);
    setCell(wallR, breachCol, CELL.BRICK, CELL.STONE_FLOOR);
    setCell(wallR, breachCol + 1, CELL.BRICK, CELL.STONE_FLOOR);
    hpGrid[wallR][breachCol] = 150;
    hpGrid[wallR][breachCol + 1] = 150;

    const southHallR = rb - 1;
    const midHallR = ra + 5;
    const northHallR = ra;

    carveRect(rb - 1, Math.max(sc0, inCol - 1), rb, Math.min(sc1, inCol + 2), CELL.STONE_FLOOR);
    carveRect(ra, Math.max(sc0, outCol - 1), ra + 1, Math.min(sc1, outCol + 2), CELL.STONE_FLOOR);
    carveRect(ra, breachCol, ra + 2, breachCol + 1, CELL.STONE_FLOOR);

    const vColW = Math.min(sc1 - 4, sc0 + ri(2, 5));
    const vColM = Math.max(vColW + 5, Math.min(sc1 - 5, sc0 + Math.floor(sw * 0.48) + ri(-2, 2)));
    const vColE = Math.max(vColM + 4, sc1 - ri(3, 6));
    const vCols = [vColW, vColM, vColE];

    carveRect(southHallR, Math.min(inCol, vColW), southHallR + 1, Math.max(inCol + 1, vColE + 1), CELL.STONE_FLOOR);
    carveRect(midHallR, vColW, midHallR + 1, vColE + 1, CELL.STONE_FLOOR);
    hRails.push({ sector: k, r: midHallR, c0: vColW + 1, c1: vColM - 1 });
    hRails.push({ sector: k, r: midHallR, c0: vColM + 2, c1: vColE - 1 });

    carveRect(
      northHallR,
      Math.min(outCol, vColW, breachCol),
      northHallR + 1,
      Math.max(outCol + 1, vColE + 1, breachCol + 1),
      CELL.STONE_FLOOR
    );

    const brickBlockedIdx = ri(0, 2);
    vCols.forEach((vc, idx) => {
      carveRect(ra, vc, rb, vc + 1, CELL.STONE_FLOOR);
      vRails.push({ sector: k, c: vc, r0: ra + 2, r1: rb - 2 });
      intersections.push({ sector: k, c: vc, r: midHallR });
      if (idx === brickBlockedIdx && Math.abs(vc - inCol) > 3 && Math.abs(vc - outCol) > 3) {
        const br = midHallR - 2;
        setCell(br, vc, CELL.BRICK, CELL.STONE_FLOOR);
        setCell(br, vc + 1, CELL.BRICK, CELL.STONE_FLOOR);
      }
    });

    for (let c = sc0; c <= sc1; c++) {
      if (rHasDoorOrBrick(grid, rb + 1, c)) {
        carveRect(southHallR, c, rb, c, CELL.STONE_FLOOR);
      }
    }

    const quadrants = [
      { r0: ra + 2, r1: midHallR - 1, c0: vColW + 3, c1: vColM - 2, doorDir: 'S' },
      { r0: ra + 2, r1: midHallR - 1, c0: vColM + 3, c1: vColE - 2, doorDir: 'S' },
      { r0: midHallR + 2, r1: southHallR - 1, c0: vColW + 3, c1: vColM - 2, doorDir: 'N' },
      { r0: midHallR + 2, r1: southHallR - 1, c0: vColM + 3, c1: vColE - 2, doorDir: 'N' },
      { r0: ra + 3, r1: southHallR - 2, c0: sc0, c1: vColW - 2, doorDir: 'E' },
      { r0: ra + 3, r1: southHallR - 2, c0: vColE + 3, c1: sc1, doorDir: 'W' },
    ];

    let secretAssigned = false;
    for (const q of quadrants) {
      const h = q.r1 - q.r0 + 1;
      const w = q.c1 - q.c0 + 1;
      if (h < 3 || w < 4) continue;

      const isSecret = !secretAssigned && w >= 4 && chance(0.42);
      if (isSecret) secretAssigned = true;

      const theme = isSecret ? 'ARMORY' : pick(ROOM_THEMES);
      const floorType =
        theme === 'GARDEN' ? CELL.GRASS :
        theme === 'OFFICE' && chance(0.5) ? CELL.RED_CARPET :
        CELL.CASTLE_FLOOR;

      carveRect(q.r0, q.c0, q.r1, q.c1, floorType);

      // Núcleo impenetrable / abismo central en TWIN_WINGS o RING_KEEP
      if ((archType === 'TWIN_WINGS' || archType === 'RING_KEEP') && w >= 7 && h >= 4 && q.c0 > vColW) {
        setCell(Math.floor((q.r0 + q.r1) / 2), Math.floor((q.c0 + q.c1) / 2), CELL.STEEL, floorType);
      }

      const doorMat = isSecret ? CELL.BRICK : CELL.CASTLE_FLOOR;
      if (q.doorDir === 'S') {
        const dc = ri(q.c0 + 1, Math.max(q.c0 + 1, q.c1 - 1));
        setCell(q.r1 + 1, dc, doorMat, CELL.STONE_FLOOR);
        if (!isSecret && dc + 1 <= q.c1) setCell(q.r1 + 1, dc + 1, doorMat, CELL.STONE_FLOOR);
        markClear(q.r1, q.r1 + 2, dc, dc + 1);
      } else if (q.doorDir === 'N') {
        const dc = ri(q.c0 + 1, Math.max(q.c0 + 1, q.c1 - 1));
        setCell(q.r0 - 1, dc, doorMat, CELL.STONE_FLOOR);
        if (!isSecret && dc + 1 <= q.c1) setCell(q.r0 - 1, dc + 1, doorMat, CELL.STONE_FLOOR);
        markClear(q.r0 - 2, q.r0, dc, dc + 1);
      } else if (q.doorDir === 'E') {
        const dr = ri(q.r0 + 1, Math.max(q.r0 + 1, q.r1 - 1));
        setCell(dr, q.c1 + 1, doorMat, CELL.STONE_FLOOR);
        markClear(dr, dr, q.c1, q.c1 + 2);
      } else if (q.doorDir === 'W') {
        const dr = ri(q.r0 + 1, Math.max(q.r0 + 1, q.r1 - 1));
        setCell(dr, q.c0 - 1, doorMat, CELL.STONE_FLOOR);
        markClear(dr, dr, q.c0 - 2, q.c0);
      }

      if (!isSecret && w >= 6 && chance(0.65)) {
        const dr = ri(q.r0 + 1, q.r1 - 1);
        if (q.c0 - 2 >= sc0 && FLOOR_CELLS.has(grid[dr][q.c0 - 2])) {
          carveFloor(dr, q.c0 - 1, CELL.STONE_FLOOR);
        } else if (q.c1 + 2 <= sc1 && FLOOR_CELLS.has(grid[dr][q.c1 + 2])) {
          carveFloor(dr, q.c1 + 1, CELL.STONE_FLOOR);
        }
      }

      rooms.push({ sector: k, theme, r0: q.r0, c0: q.c0, r1: q.r1, c1: q.c1, secret: isSecret });
    }
  }

  // Sanctum final (posición y anchura adaptadas al plano irregular)
  carveRect(1, sanctumBounds.c0, SANCTUM_H, sanctumBounds.c1, CELL.CASTLE_FLOOR);
  const topWallR = sectorTop[numSectors - 1];
  for (let c = sanctumBounds.c0; c <= sanctumBounds.c1; c++) {
    if (rHasDoorOrBrick(grid, topWallR, c)) {
      carveRect(SANCTUM_H - 1, c, SANCTUM_H, c, CELL.CASTLE_FLOOR);
    }
  }
  const coreC = sanctumBounds.coreC;
  const coreR = 3;
  carveRect(2, coreC - 2, SANCTUM_H, coreC + 3, CELL.RED_CARPET);

  for (let r = 2; r <= 8; r++) {
    if (coreC - 9 >= sanctumBounds.c0 + 2) setCell(r, coreC - 9, r === 5 || r === 6 ? CELL.CASTLE_FLOOR : CELL.STEEL);
    if (coreC + 10 <= sanctumBounds.c1 - 2) setCell(r, coreC + 10, r === 5 || r === 6 ? CELL.CASTLE_FLOOR : CELL.STEEL);
  }
  for (let r = 2; r <= 6; r++) {
    for (let c = coreC - 2; c <= coreC + 3; c++) {
      if (r === 2 || r === 6 || c === coreC - 2 || c === coreC + 3) {
        setCell(r, c, CELL.BRICK, CELL.RED_CARPET);
      }
    }
  }
  carveFloor(6, coreC, CELL.RED_CARPET);
  carveFloor(6, coreC + 1, CELL.RED_CARPET);
  for (const [c, r] of [[coreC, coreR], [coreC + 1, coreR], [coreC, coreR + 1], [coreC + 1, coreR + 1]]) {
    setCell(r, c, CELL.EAGLE_CORE, CELL.RED_CARPET);
  }
  for (const c of [coreC - 6, coreC - 5, coreC - 4, coreC + 5, coreC + 6, coreC + 7]) {
    if (c >= sanctumBounds.c0 + 1 && c <= sanctumBounds.c1 - 1) setCell(8, c, CELL.LOW_COVER, CELL.CASTLE_FLOOR);
  }

  // ==================== MOBILIARIO (CON MUY POCOS ARMARIOS!) ====================
  const isFreeFloor = (r, c) =>
    r > 0 && r < rows - 1 && c > 0 && c < cols - 1 && FLOOR_CELLS.has(grid[r][c]);

  const taken = new Set();
  const reserve = (r, c) => taken.add(r * cols + c);
  const isTaken = (r, c) => taken.has(r * cols + c);

  // LÍMITE ESTRICTO DE ARMARIOS PARA ESCONDERSE: máximo 1 o 2 en todo el castillo!
  const maxWardrobes = Math.max(1, Math.ceil(numSectors * 0.5));
  let wardrobesPlaced = 0;

  const props = [];
  let propSeq = 1;
  const addProp = (type, c, r, sector = 0, allowClear = false) => {
    if (type === 'WARDROBE') {
      if (wardrobesPlaced >= maxWardrobes) return false;
    }
    if (!isFreeFloor(r, c) || isTaken(r, c)) return false;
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
      hp: PROP_TYPES[type]?.hp ?? 55,
    });
    return true;
  };

  const lootEntries = Object.entries(LOOT_TYPES)
    .filter(([, d]) => d.minDepth <= depth)
    .map(([k, d]) => [k, d.weight]);

  const lootContainers = [];
  const addLoot = (c, r, forcedType = null) => {
    if (!isFreeFloor(r, c) || isTaken(r, c)) return false;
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

  for (const rm of rooms) {
    const midR = Math.floor((rm.r0 + rm.r1) / 2);
    const midC = Math.floor((rm.c0 + rm.c1) / 2);

    if (rm.secret) {
      addLoot(midC, midR, 'CHEST_SKILL');
      const weaponLockers = Object.keys(LOOT_TYPES).filter(
        (k) => LOOT_TYPES[k].kind === 'locker' && LOOT_TYPES[k].minDepth <= depth + 1
      );
      addLoot(Math.min(rm.c1, midC + 1), midR, pick(weaponLockers));
      addProp('STATUE', rm.c0, rm.r0, rm.sector);
      continue;
    }

    switch (rm.theme) {
      case 'OFFICE':
        addProp('DESK', midC, midR, rm.sector);
        addProp('ARCHIVE', rm.c0, rm.r1, rm.sector);
        addProp('CLOCK', rm.c1, rm.r0, rm.sector);
        if (chance(0.5)) addProp('PLANT', rm.c0, rm.r0, rm.sector);
        if (chance(0.22)) addProp('WARDROBE', rm.c0, rm.r0, rm.sector);
        if (chance(0.55)) addLoot(rm.c1, rm.r1);
        break;

      case 'LIBRARY':
        for (let c = rm.c0 + 1; c <= rm.c1 - 1; c += 2) {
          if (!keepClear[midR][c] && isFreeFloor(midR, c)) {
            setCell(midR, c, CELL.BOOKSHELF, CELL.CASTLE_FLOOR);
            reserve(midR, c);
          }
        }
        addProp('DESK', rm.c0, rm.r1, rm.sector);
        addProp('CLOCK', rm.c1, rm.r0, rm.sector);
        addProp('TORCH', rm.c0, rm.r0, rm.sector);
        if (chance(0.5)) addLoot(rm.c1, rm.r1, 'CHEST_SKILL');
        break;

      case 'BARRACKS':
        addProp('BUNK', rm.c0, rm.r0, rm.sector);
        if (rm.c0 + 2 <= rm.c1) addProp('BUNK', rm.c0 + 2, rm.r0, rm.sector);
        if (chance(0.35)) addProp('WARDROBE', rm.c1, rm.r0, rm.sector);
        addProp('MED_CABINET', rm.c1, rm.r1, rm.sector);
        addProp('TABLE', midC, rm.r1, rm.sector);
        if (chance(0.6)) addLoot(rm.c0, rm.r1);
        break;

      case 'RADIO_LAB':
        addProp('RADIO', midC, midR, rm.sector);
        addProp('COMPUTER', rm.c1, rm.r1, rm.sector);
        addProp('BREAKER', rm.c0, rm.r0, rm.sector);
        addProp('DESK', rm.c1, rm.r0, rm.sector);
        if (chance(0.65)) addLoot(rm.c0, rm.r1);
        break;

      case 'GARDEN':
        addProp('STATUE', midC, midR, rm.sector);
        addProp('PLANT', rm.c0, rm.r0, rm.sector);
        addProp('PLANT', rm.c1, rm.r0, rm.sector);
        addProp('TORCH', rm.c0, rm.r1, rm.sector);
        if (isFreeFloor(midR, Math.max(rm.c0, midC - 1)) && !keepClear[midR][Math.max(rm.c0, midC - 1)]) {
          setCell(midR, Math.max(rm.c0, midC - 1), CELL.BUSH, CELL.GRASS);
        }
        if (chance(0.5)) addLoot(rm.c1, rm.r1);
        break;

      case 'MESS_HALL':
        addProp('TABLE', midC, midR, rm.sector);
        if (midC + 1 <= rm.c1) addProp('TABLE', midC + 1, midR, rm.sector);
        addProp('OIL_DRUM', rm.c0, rm.r0, rm.sector);
        addProp('TORCH', rm.c1, rm.r0, rm.sector);
        if (isFreeFloor(rm.r0, rm.c1 - 1) && !keepClear[rm.r0][rm.c1 - 1]) {
          setCell(rm.r0, rm.c1 - 1, CELL.CRATE, CELL.CASTLE_FLOOR);
          reserve(rm.r0, rm.c1 - 1);
        }
        if (chance(0.5)) addLoot(rm.c0, rm.r1, 'CHEST_MEDPEN');
        break;

      case 'ARMORY':
        addLoot(midC, midR);
        addProp('ARMOR_RACK', rm.c0, rm.r0, rm.sector);
        addProp('AMMO_PALLET', rm.c1, rm.r0, rm.sector);
        if (isFreeFloor(rm.r1, rm.c1) && !keepClear[rm.r1][rm.c1]) {
          setCell(rm.r1, rm.c1, CELL.BARREL, CELL.CASTLE_FLOOR);
          reserve(rm.r1, rm.c1);
        }
        break;
    }
  }

  const switches = [];
  for (let k = 0; k < numSectors; k++) {
    const ra = sectorTop[k] + 1;
    const rb = sectorTop[k] + SECTOR_H - 1;

    const sectorRooms = rooms.filter((rm) => rm.sector === k && !rm.secret);
    let swPlaced = false;
    if (sectorRooms.length > 0) {
      const rm = pick(sectorRooms);
      for (let r = rm.r0; r <= rm.r1 && !swPlaced; r++) {
        for (let c = rm.c0; c <= rm.c1 && !swPlaced; c++) {
          if (isFreeFloor(r, c) && !isTaken(r, c)) {
            reserve(r, c);
            const p = tc(c, r);
            switches.push({ id: `sw_${k}`, x: p.x, y: p.y, sector: k, used: false });
            swPlaced = true;
          }
        }
      }
    }
    if (!swPlaced) {
      for (let tries = 0; tries < 60 && !swPlaced; tries++) {
        const r = ri(ra + 1, rb - 2);
        const c = ri(3, cols - 4);
        if (isFreeFloor(r, c) && !isTaken(r, c)) {
          reserve(r, c);
          const p = tc(c, r);
          switches.push({ id: `sw_${k}`, x: p.x, y: p.y, sector: k, used: false });
          swPlaced = true;
        }
      }
    }

    for (let tries = 0; tries < 40; tries++) {
      if (addProp('BREAKER', ri(2, cols - 3), ri(ra + 1, rb - 1), k)) break;
    }

    // Decoración de pasillos (SIN llenar de armarios: solo plantas, estatuas, escritorios y barriles)
    for (let i = 0; i < 5; i++) {
      const r = ri(ra + 1, rb - 1);
      const c = ri(2, cols - 3);
      if (!isFreeFloor(r, c) || isTaken(r, c) || keepClear[r][c]) continue;
      // Solo colocar objetos sólidos (STATUE/BARREL) si tiene espacio alrededor para no tapar pasillos de 2
      const openNeighbors =
        (isFreeFloor(r - 1, c) ? 1 : 0) +
        (isFreeFloor(r + 1, c) ? 1 : 0) +
        (isFreeFloor(r, c - 1) ? 1 : 0) +
        (isFreeFloor(r, c + 1) ? 1 : 0);
      const roll = rng();
      if (roll < 0.55) {
        addProp('PLANT', c, r, k);
      } else if (openNeighbors >= 4 && roll < 0.8) {
        addProp('STATUE', c, r, k);
      } else if (openNeighbors >= 4) {
        setCell(r, c, CELL.BARREL, floorUnder[r][c]);
        reserve(r, c);
      }
    }
  }

  const spawnRow = rows - 3;
  markClear(spawnRow - 1, rows - 2, entryGateCol - 3, entryGateCol + 4);
  addLoot(Math.max(3, entryGateCol - 4), spawnRow, depth === 1 ? 'CHEST_DUCK' : null);
  addLoot(Math.min(cols - 4, entryGateCol + 5), spawnRow, 'CHEST_SKILL');
  addLoot(5, 4, 'CHEST_MEDPEN');
  addLoot(cols - 6, 4, 'CHEST_SKILL');
  addProp('RADIO', 6, 7, numSectors);

  // ==================== POSICIONAMIENTO INTELIGENTE DE CÁMARAS Y ENEMIGOS ====================
  const enemies = [];
  const pool = Object.entries(ENEMY_DEFS)
    .filter(([, d]) => d.weight > 0 && d.minDepth <= depth)
    .map(([k, d]) => [k, d.weight]);

  const blocksPropAt = (c, r) =>
    props.some((p) => p.c === c && p.r === r && PROP_TYPES[p.type]?.blocksMove);

  const findSmartSpot = (ra, rb, minOpenViewPx = 72, cMin = 2, cMax = cols - 3) => {
    let fallback = null;
    for (let tries = 0; tries < 95; tries++) {
      const r = ri(ra, rb);
      const c = ri(cMin, cMax);
      if (!isFreeFloor(r, c) || isTaken(r, c) || keepClear[r][c] || blocksPropAt(c, r)) continue;
      const pos = tc(c, r);
      const openInfo = computeBestOpenDirection(levelPreview, pos.x, pos.y, 210);
      if (!fallback || openInfo.dist > fallback.openInfo.dist) {
        fallback = { r, c, pos, openInfo };
      }
      if (openInfo.dist >= minOpenViewPx) {
        reserve(r, c);
        return { r, c, pos, openInfo };
      }
    }
    if (fallback) {
      reserve(fallback.r, fallback.c);
      return fallback;
    }
    return null;
  };

  // Genera una ruta de patrulla conectada SIN paredes en medio para que nunca se encallen!
  const buildConnectedPatrolRoute = (ra, rb, startPos, isDrone = false) => {
    const wps = [startPos];
    let curr = startPos;
    for (let leg = 0; leg < 4; leg++) {
      let bestNext = null;
      let bestDist = 0;
      for (let tries = 0; tries < 30; tries++) {
        const r = ri(ra, rb);
        const c = ri(2, cols - 3);
        if (!isFreeFloor(r, c) || blocksPropAt(c, r)) continue;
        const cand = tc(c, r);
        const d = Math.hypot(cand.x - curr.x, cand.y - curr.y);
        if (d < 48 || d > 280) continue;
        if (isWalkSegmentClear(levelPreview, curr.x, curr.y, cand.x, cand.y, isDrone)) {
          if (d > bestDist) {
            bestDist = d;
            bestNext = cand;
          }
        }
      }
      if (bestNext) {
        wps.push(bestNext);
        curr = bestNext;
      }
    }
    // Si tiene 3+ puntos, hacer ida y vuelta (ping-pong) para que cada tramo esté 100% libre de muros!
    if (wps.length >= 3) {
      for (let i = wps.length - 2; i >= 1; i--) {
        wps.push(wps[i]);
      }
    }
    return wps;
  };

  const spawnEnemy = (kind, sector, ra, rb, extra = {}) => {
    const def = ENEMY_DEFS[kind];
    let pos = extra.pos;
    let openInfo = null;

    if (!pos) {
      const minOpen = def.stationary || kind === ENEMY_KIND.SNIPER ? 115 : 70;
      const spot = findSmartSpot(ra, rb, minOpen, extra.cMin, extra.cMax);
      if (!spot) return;
      pos = spot.pos;
      openInfo = spot.openInfo;
    } else {
      openInfo = computeBestOpenDirection(levelPreview, pos.x, pos.y, 210);
    }

    const base = {
      kind,
      sector,
      x: pos.x,
      y: pos.y,
      baseAngle: extra.baseAngle ?? openInfo.angle,
      sweepArc: extra.sweepArc ?? openInfo.sweepArc,
      sweepSpeed: extra.sweepSpeed ?? 0.014 + rng() * 0.009,
      fov: def.fov,
      viewRange: def.viewRange,
    };
    if (!def.stationary) {
      base.waypoints = buildConnectedPatrolRoute(ra, rb, pos, kind === ENEMY_KIND.DRONE);
      if (base.waypoints.length >= 2) {
        base.baseAngle = Math.atan2(base.waypoints[1].y - pos.y, base.waypoints[1].x - pos.x);
      }
    }
    enemies.push({ ...base, ...extra, pos: undefined });
  };

  for (let k = 0; k < numSectors; k++) {
    const ra = sectorTop[k] + 1;
    const rbAll = sectorTop[k] + SECTOR_H - 1;
    const rb = rbAll - 2;

    // 1) Cámara Domo 360° o Faro 360° en intersección abierta
    const secInter = intersections.filter((it) => it.sector === k);
    if (secInter.length > 0) {
      const it = pick(secInter);
      const camKind = chance(0.5) ? ENEMY_KIND.CAM_360 : ENEMY_KIND.CAM_ROT360;
      spawnEnemy(camKind, k, ra, rbAll, {
        pos: { x: (it.c + 1) * TILE_SIZE, y: (it.r + 1) * TILE_SIZE },
        rotSpeed: (chance(0.5) ? 1 : -1) * (0.022 + rng() * 0.01),
      });
    }

    // 2) Cámara Raíl Horizontal: elige mirar Norte o Sur según dónde haya más espacio libre!
    const secHRails = hRails.filter((hr) => hr.sector === k && hr.c1 - hr.c0 >= 4);
    if (secHRails.length > 0) {
      const hr = pick(secHRails);
      const x1 = (hr.c0 + 0.5) * TILE_SIZE;
      const x2 = (hr.c1 + 0.5) * TILE_SIZE;
      const mx = (x1 + x2) / 2;
      const y = (hr.r + 1.0) * TILE_SIZE;
      const dSouth = computeBestOpenDirection(levelPreview, mx, y + 6, 180);
      const bestRailAngle =
        Math.abs(Math.sin(dSouth.angle)) > 0.4 ? (Math.sin(dSouth.angle) > 0 ? Math.PI / 2 : -Math.PI / 2) : Math.PI / 2;
      spawnEnemy(ENEMY_KIND.CAM_RAIL_H, k, ra, rbAll, {
        pos: { x: mx, y },
        railMin: x1,
        railMax: x2,
        railSpeed: 0.85 + rng() * 0.4,
        baseAngle: bestRailAngle,
      });
    }

    // 3) Cámara Raíl Vertical: mira hacia el lado más despejado del corredor!
    const secVRails = vRails.filter((vr) => vr.sector === k && vr.r1 - vr.r0 >= 5);
    if (secVRails.length > 0 && (depth >= 2 || chance(0.75))) {
      const vr = pick(secVRails);
      const y1 = (vr.r0 + 0.5) * TILE_SIZE;
      const y2 = (vr.r1 + 0.5) * TILE_SIZE;
      const my = (y1 + y2) / 2;
      const x = (vr.c + 1.0) * TILE_SIZE;
      const openDir = computeBestOpenDirection(levelPreview, x, my, 180);
      spawnEnemy(ENEMY_KIND.CAM_RAIL_V, k, ra, rbAll, {
        pos: { x, y: my },
        railMin: y1,
        railMax: y2,
        railSpeed: 0.85 + rng() * 0.4,
        baseAngle: openDir.angle,
      });
    }

    // 4) Cámara de Cono Oscilante orientada automáticamente al espacio más largo!
    const camSpot = findSmartSpot(ra, rb, 125);
    if (camSpot) {
      spawnEnemy(ENEMY_KIND.CAMERA, k, ra, rbAll, {
        pos: camSpot.pos,
        baseAngle: camSpot.openInfo.angle,
        sweepArc: camSpot.openInfo.sweepArc,
      });
    }

    // 5) Barrera láser en corredor vertical
    if (chance(0.6) && secVRails.length > 0) {
      const vr = pick(secVRails);
      const lr = ri(ra + 2, rb - 2);
      if (isFreeFloor(lr, vr.c) && isFreeFloor(lr, vr.c + 1) && !keepClear[lr][vr.c]) {
        spawnEnemy(ENEMY_KIND.LASER, k, ra, rbAll, {
          pos: { x: vr.c * TILE_SIZE + 3, y: (lr + 0.5) * TILE_SIZE },
          x2: (vr.c + 2) * TILE_SIZE - 3,
          y2: (lr + 0.5) * TILE_SIZE,
        });
      }
    }

    // Oficial + Guarnición diversa (con Médicos, Químicos, Tesla, Morteros, Cazadores, Ingenieros...)
    spawnEnemy(ENEMY_KIND.OFFICER, k, ra, rb);

    const budget = Math.min(19, 5 + depth + k);
    for (let i = 0; i < budget; i++) {
      const kind = weighted(pool);
      if (kind === ENEMY_KIND.DOG) {
        spawnEnemy(ENEMY_KIND.DOG, k, ra, rb);
        if (chance(0.4)) spawnEnemy(ENEMY_KIND.DOG, k, ra, rb);
      } else {
        spawnEnemy(kind, k, ra, rb);
      }
    }
  }

  // Torre de vigilancia exterior mirando hacia el patio abierto
  if (entryGateCol > 10) {
    carveRect(startTop + 1, 3, startTop + 3, 5, CELL.STONE_FLOOR);
    const twPos = tc(4, startTop + 2);
    const twOpen = computeBestOpenDirection(levelPreview, twPos.x, twPos.y, 240);
    spawnEnemy(ENEMY_KIND.WATCHTOWER, -1, startTop + 1, startTop + 2, {
      pos: twPos,
      baseAngle: twOpen.angle,
      sweepArc: 0.65,
    });
  }

  // Sanctum Final
  const sS = numSectors;
  const t1Pos = tc(Math.max(sanctumBounds.c0 + 2, coreC - 5), 7);
  const t2Pos = tc(Math.min(sanctumBounds.c1 - 2, coreC + 6), 7);
  spawnEnemy(ENEMY_KIND.TURRET, sS, 1, 9, {
    pos: t1Pos,
    baseAngle: computeBestOpenDirection(levelPreview, t1Pos.x, t1Pos.y, 200).angle,
    sweepArc: 0.68,
  });
  spawnEnemy(ENEMY_KIND.TURRET, sS, 1, 9, {
    pos: t2Pos,
    baseAngle: computeBestOpenDirection(levelPreview, t2Pos.x, t2Pos.y, 200).angle,
    sweepArc: 0.68,
  });
  spawnEnemy(ENEMY_KIND.CAM_ROT360, sS, 1, 9, { pos: tc(Math.max(sanctumBounds.c0 + 2, coreC - 7), 3), rotSpeed: 0.025 });
  spawnEnemy(ENEMY_KIND.CAM_360, sS, 1, 9, { pos: tc(Math.min(sanctumBounds.c1 - 2, coreC + 8), 3) });

  const heavies = 2 + Math.floor(depth / 2);
  for (let i = 0; i < heavies; i++) {
    spawnEnemy(ENEMY_KIND.HEAVY, sS, 1, 8, { cMin: sanctumBounds.c0 + 2, cMax: sanctumBounds.c1 - 2 });
  }
  const sanctumExtra = 3 + Math.min(8, depth);
  for (let i = 0; i < sanctumExtra; i++) {
    spawnEnemy(weighted(pool), sS, 1, 8, { cMin: sanctumBounds.c0 + 1, cMax: sanctumBounds.c1 - 1 });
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
    playerSpawn: { x: (entryGateCol + 1) * TILE_SIZE, y: (spawnRow + 0.5) * TILE_SIZE },
    lootContainers,
    props,
    enemies,
    eagleCore,
    doors,
    switches,
    rooms,
    numSectors,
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

// ==================== ARENA LABERÍNTICA 54x54: LAVA, PUENTES, LÁSERES Y TRAMPAS (1v1 / 2v2) ====================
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

  // Pasillos exteriores e intermedios laberínticos
  carveRect(2, 2, 5, cols - 3, CELL.STONE_FLOOR);
  carveRect(rows - 6, 2, rows - 3, cols - 3, CELL.STONE_FLOOR);
  carveRect(2, 2, rows - 3, 5, CELL.STONE_FLOOR);
  carveRect(2, cols - 6, rows - 3, cols - 3, CELL.STONE_FLOOR);

  // Anillo intermedio
  carveRect(12, 12, 14, cols - 13, CELL.STONE_FLOOR);
  carveRect(rows - 15, 12, rows - 13, cols - 13, CELL.STONE_FLOOR);
  carveRect(12, 12, rows - 13, 14, CELL.STONE_FLOOR);
  carveRect(12, cols - 15, rows - 13, cols - 13, CELL.STONE_FLOOR);

  // Avenidas cardinales hacia el centro (26..27)
  carveRect(2, 25, rows - 3, 28, CELL.STONE_FLOOR);
  carveRect(25, 2, 28, cols - 3, CELL.STONE_FLOOR);

  // 4 cuadrantes laberínticos con muros, salas y atajos destructibles
  const quadStarts = [
    [6, 6], [6, 30], [30, 6], [30, 30],
  ];
  for (const [qr, qc] of quadStarts) {
    carveRect(qr, qc, qr + 16, qc + 16, CELL.CASTLE_FLOOR);
    // Muros internos laberínticos simétricos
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
    // Coberturas destructibles y barriles explosivos
    setCell(qr + 3, qc + 3, CELL.BARREL, CELL.CASTLE_FLOOR);
    setCell(qr + 13, qc + 13, CELL.LOW_COVER, CELL.CASTLE_FLOOR);
    setCell(qr + 3, qc + 13, CELL.CRATE, CELL.CASTLE_FLOOR);
    setCell(qr + 13, qc + 3, CELL.BOOKSHELF, CELL.CASTLE_FLOOR);
  }

  // ==================== FOSO DE LAVA Y PUENTES HACIA EL SANCTUM CENTRAL ====================
  const lavaMin = 19;
  const lavaMax = 34;
  for (let r = lavaMin; r <= lavaMax; r++) {
    for (let c = lavaMin; c <= lavaMax; c++) {
      if (r <= lavaMin + 1 || r >= lavaMax - 1 || c <= lavaMin + 1 || c >= lavaMax - 1) {
        setCell(r, c, CELL.LAVA, CELL.LAVA);
      }
    }
  }
  // 4 puentes cardinales sobre la lava (N, S, O, E)
  carveRect(lavaMin, 26, lavaMin + 1, 27, CELL.BRIDGE);
  carveRect(lavaMax - 1, 26, lavaMax, 27, CELL.BRIDGE);
  carveRect(26, lavaMin, 27, lavaMin + 1, CELL.BRIDGE);
  carveRect(26, lavaMax - 1, 27, lavaMax, CELL.BRIDGE);

  // 4 puentes diagonales estrechos (bloqueados parcialmente por ladrillo)
  carveRect(lavaMin, 21, lavaMin + 1, 21, CELL.BRIDGE);
  carveRect(lavaMax - 1, 32, lavaMax, 32, CELL.BRIDGE);
  carveRect(21, lavaMax - 1, 21, lavaMax, CELL.BRIDGE);
  carveRect(32, lavaMin, 32, lavaMin + 1, CELL.BRIDGE);

  // Sanctum central con el Águila compartida (26..27, 26..27)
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

  // 4 esquinas de aparición distintas en el mapa 54x54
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

  // Cofres de armas y habilidades repartidos simétricamente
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

  // Objetos rompibles variados por toda la arena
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
    ['ARMOR_RACK', 9, 44], ['ARMOR_RACK', 44, 9], ['AMMO_PALLET', 9, 9], ['AMMO_PALLET', 44, 44],
    ['MED_CABINET', 14, 25], ['MED_CABINET', 39, 28], ['COMPUTER', 25, 14], ['COMPUTER', 28, 39],
    ['TORCH', 22, 22], ['TORCH', 31, 22], ['TORCH', 22, 31], ['TORCH', 31, 31],
    ['ARCHIVE', 16, 16], ['CLOCK', 37, 37], ['ARCHIVE', 37, 16], ['CLOCK', 16, 37],
  ];
  for (const [type, c, r] of arenaPropSpots) addArenaProp(type, c, r);

  // Láseres desactivables en los 4 puentes cardinales + interruptores cercanos para apagarlos con [E]
  const enemies = [];
  const switches = [];
  const laserBridges = [
    { x1: tc(25, 18), x2: tc(28, 18), sw: tc(24, 17), label: 'N' },
    { x1: tc(25, 35), x2: tc(28, 35), sw: tc(29, 36), label: 'S' },
    { x1: tc(18, 25), x2: tc(18, 28), sw: tc(17, 29), label: 'O' },
    { x1: tc(35, 25), x2: tc(35, 28), sw: tc(36, 24), label: 'E' },
  ];
  laserBridges.forEach((lb, idx) => {
    const lid = `race_laser_${idx}`;
    enemies.push({
      id: lid,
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

  // Trampas en el suelo (pinchos cíclicos con aviso) y trampas de dardos en paredes
  const floorTraps = [
    tc(26, 12), tc(27, 41), tc(12, 27), tc(41, 26),
    tc(14, 14), tc(39, 14), tc(14, 39), tc(39, 39),
    tc(22, 26), tc(31, 27), tc(26, 22), tc(27, 31),
  ].map((pt, i) => ({
    id: `ft_${i}`,
    x: pt.x,
    y: pt.y,
    timer: (i * 35) % 150,
    period: 150, // 0..95 inactiva, 95..120 aviso amarillo, 120..150 pinchos activos!
  }));

  const wallTraps = [
    { ...tc(24, 15), angle: 0, timer: 20, period: 135 },
    { ...tc(29, 38), angle: Math.PI, timer: 55, period: 135 },
    { ...tc(15, 29), angle: -Math.PI / 2, timer: 90, period: 135 },
    { ...tc(38, 24), angle: Math.PI / 2, timer: 10, period: 135 },
  ];

  // Pocas defensas enemigas (2 torretas + 4 guardias iniciales) para priorizar el 1v1 / 2v2!
  const turretSpots = [[22, 22, Math.PI * 1.25], [31, 31, Math.PI * 0.25]];
  for (const [c, r, ang] of turretSpots) {
    const p = tc(c, r);
    enemies.push({
      kind: ENEMY_KIND.TURRET,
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
    name: `Laberinto Volcánico 54×54 (${teamMode.toUpperCase()}) — ¡Carrera al Águila!`,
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

function rHasDoorOrBrick(grid, r, c) {
  if (r < 0 || r >= grid.length) return false;
  const v = grid[r][c];
  return v === CELL.DOOR || v === CELL.DOOR_OPEN || v === CELL.BRICK;
}

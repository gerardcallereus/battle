import {
  BIOMES,
  CELL,
  ENEMY_DEFS,
  ENEMY_KIND,
  FLOOR_CELLS,
  LOOT_TYPES,
  TILE_SIZE,
} from './config.js';

// Generador procedural de Castells Laberíntics amb 7 Biomes, Habitacions, Passadissos, Mobiliari i 5 Càmeres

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
const SECTOR_H = 14; // 1 fila mur divisor + 13 files de laberint d'habitacions i passadissos
const START_H = 8;   // Pati exterior d'incursió del bioma
const SANCTUM_H = 11;// Gran fortalesa final del Nucli de l'Àguila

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

  // Bioma diferent a cada incursió (rotació determinista barrejada per llavor)
  const biomeIdx = ((seed % BIOMES.length) + (depth - 1)) % BIOMES.length;
  const biome = BIOMES[biomeIdx];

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

  const grid = Array.from({ length: rows }, () => new Uint8Array(cols));
  const floorUnder = Array.from({ length: rows }, () => new Uint8Array(cols));
  const hpGrid = Array.from({ length: rows }, () => new Float32Array(cols));
  const keepClear = Array.from({ length: rows }, () => new Uint8Array(cols));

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

  // 1. Inicialitzar tot el castell com a massa de mur sòlid (per esculpir el laberint!)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      floorUnder[r][c] = r > startTop ? CELL.GRASS : CELL.STONE_FLOOR;
      setCell(r, c, CELL.STEEL);
    }
  }

  // 2. Esculpir Pati Exterior del Bioma (Zona d'Infiltració Sud)
  carveRect(startTop + 1, 1, rows - 2, cols - 2, CELL.GRASS);
  // Camí d'accés cap a la porta del castell
  const entryGateCol = ri(15, 23);
  carveRect(startTop + 1, entryGateCol - 1, rows - 2, entryGateCol + 2, CELL.STONE_FLOOR);
  setCell(startTop, entryGateCol, CELL.DOOR_OPEN, CELL.STONE_FLOOR);
  setCell(startTop, entryGateCol + 1, CELL.DOOR_OPEN, CELL.STONE_FLOOR);
  markClear(startTop - 2, startTop + 2, entryGateCol - 1, entryGateCol + 2);

  // Vegetació i roques exteriors del bioma
  for (let i = 0; i < 18; i++) {
    const r = ri(startTop + 1, rows - 2);
    const c = ri(2, cols - 3);
    if (Math.abs(c - entryGateCol) <= 3 && r >= rows - 5) continue;
    if (keepClear[r][c]) continue;
    if (chance(0.65)) {
      setCell(r, c, CELL.BUSH, CELL.GRASS);
      if (c + 1 < cols - 2 && !keepClear[r][c + 1]) setCell(r, c + 1, CELL.BUSH, CELL.GRASS);
    } else if (chance(0.5)) {
      setCell(r, c, CELL.LOW_COVER, CELL.GRASS);
    } else {
      setCell(r, c, CELL.STEEL, CELL.GRASS);
    }
  }

  // 3. Planificar portes entre sectors (de Sud k=0 cap a Nord k=numSectors-1)
  const doors = [];
  const sectorDoorCol = new Array(numSectors);
  for (let k = 0; k < numSectors; k++) {
    // Alternar posicions de portes a esquerra/centre/dreta per forçar recorregut laberíntic
    const band = (k + ri(0, 1)) % 3;
    const dc = band === 0 ? ri(5, 12) : band === 1 ? ri(16, 22) : ri(26, 33);
    sectorDoorCol[k] = dc;
  }

  const rooms = []; // { sector, theme, r0, c0, r1, c1, secret }
  const hRails = []; // candidats per a CAM_RAIL_H
  const vRails = []; // candidats per a CAM_RAIL_V
  const intersections = []; // candidats per a CAM_360 / CAM_ROT360

  // 4. Esculpir LABERINT de Passadissos i Habitacions a cada Sector
  for (let k = 0; k < numSectors; k++) {
    const wallR = sectorTop[k];
    const ra = wallR + 1;
    const rb = wallR + SECTOR_H - 1; // 13 files útils (ra..rb)
    const inCol = k === 0 ? entryGateCol : sectorDoorCol[k - 1];
    const outCol = sectorDoorCol[k];

    // Col·locar la porta blindada de sortida al mur nord d'aquest sector (wallR)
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

    // Drecera secreta de maó al mur divisor entre sectors
    let breachCol = outCol > 20 ? ri(4, 11) : ri(27, 34);
    setCell(wallR, breachCol, CELL.BRICK, CELL.STONE_FLOOR);
    setCell(wallR, breachCol + 1, CELL.BRICK, CELL.STONE_FLOOR);
    hpGrid[wallR][breachCol] = 150;
    hpGrid[wallR][breachCol + 1] = 150;

    // --- XARXA DE PASSADISSOS ( Amplada 2 tiles ) ---
    const southHallR = rb - 1;     // Galeria sud (2 files: rb-1, rb)
    const midHallR = ra + 5;       // Passadís transversal central (ra+5, ra+6)
    const northHallR = ra;         // Galeria nord (ra, ra+1)

    // Vestíbul d'entrada sud i sortida nord
    carveRect(rb - 1, Math.max(2, inCol - 1), rb, Math.min(cols - 3, inCol + 2), CELL.STONE_FLOOR);
    carveRect(ra, Math.max(2, outCol - 1), ra + 1, Math.min(cols - 3, outCol + 2), CELL.STONE_FLOOR);
    // Connectar també sota i sobre la bretxa de maó perquè porti a un passadís real!
    carveRect(ra, breachCol, ra + 2, breachCol + 1, CELL.STONE_FLOOR);

    // Tres corredors verticals serpentejants ( Oest, Centre, Est ) per crear múltiples rutes i flanquejos
    const vColW = ri(4, 9);
    const vColM = ri(17, 21);
    const vColE = ri(29, 34);
    const vCols = [vColW, vColM, vColE];

    // Connectar inCol amb la galeria sud fins a almenys 2 corredors verticals
    const minSouthC = Math.min(inCol, vColW);
    const maxSouthC = Math.max(inCol + 1, vColE + 1);
    carveRect(southHallR, minSouthC, southHallR + 1, maxSouthC, CELL.STONE_FLOOR);

    // Passadís central transversal (amb un tram de maó destructible opcional en un dels braços)
    carveRect(midHallR, vColW, midHallR + 1, vColE + 1, CELL.STONE_FLOOR);
    hRails.push({ sector: k, r: midHallR, c0: vColW + 1, c1: vColM - 1 });
    hRails.push({ sector: k, r: midHallR, c0: vColM + 2, c1: vColE - 1 });

    // Galeria nord connectant els corredors verticals amb outCol
    const minNorthC = Math.min(outCol, vColW, breachCol);
    const maxNorthC = Math.max(outCol + 1, vColE + 1, breachCol + 1);
    carveRect(northHallR, minNorthC, northHallR + 1, maxNorthC, CELL.STONE_FLOOR);

    // Esculpir els 3 corredors verticals (un d'ells pot tenir una paret de maó de drecera)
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

    // Si hi havia bretxa al mur sud d'aquest sector (del sector k-1), assegurar que desemboca en passadís
    for (let c = 2; c < cols - 2; c++) {
      if (rHasDoorOrBrick(grid, rb + 1, c)) {
        carveRect(southHallR, c, rb, c, CELL.STONE_FLOOR);
      }
    }

    // --- ESCULPIR HABITACIONS TEMÀTIQUES ALS QUADRANTS DEL LABERINT ---
    // 4 quadrants naturals entre [vColW+2 .. vColM-1] i [vColM+2 .. vColE-1], banda Nord [ra+2..midHallR-1] i Sud [midHallR+2..southHallR-1]
    const quadrants = [
      { r0: ra + 2, r1: midHallR - 1, c0: vColW + 3, c1: vColM - 2, doorDir: 'S' },
      { r0: ra + 2, r1: midHallR - 1, c0: vColM + 3, c1: vColE - 2, doorDir: 'S' },
      { r0: midHallR + 2, r1: southHallR - 1, c0: vColW + 3, c1: vColM - 2, doorDir: 'N' },
      { r0: midHallR + 2, r1: southHallR - 1, c0: vColM + 3, c1: vColE - 2, doorDir: 'N' },
      // Cambres laterals exteriors (Oest i Est dels corredors)
      { r0: ra + 3, r1: southHallR - 2, c0: 2, c1: vColW - 2, doorDir: 'E' },
      { r0: ra + 3, r1: southHallR - 2, c0: vColE + 3, c1: cols - 3, doorDir: 'W' },
    ];

    let secretAssigned = false;
    for (const q of quadrants) {
      const h = q.r1 - q.r0 + 1;
      const w = q.c1 - q.c0 + 1;
      if (h < 3 || w < 4) continue;

      const isSecret = !secretAssigned && w >= 4 && chance(0.45);
      if (isSecret) secretAssigned = true;

      const theme = isSecret ? 'ARMORY' : pick(ROOM_THEMES);
      const floorType =
        theme === 'GARDEN' ? CELL.GRASS :
        theme === 'OFFICE' && chance(0.5) ? CELL.RED_CARPET :
        CELL.CASTLE_FLOOR;

      carveRect(q.r0, q.c0, q.r1, q.c1, floorType);

      // Connectar l'habitació al passadís adjacent amb una porta (oberta o tapada amb maó si és cambra secreta!)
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

      // Segona porta lateral en habitacions grans per fer-les més connectades i tàctiques
      if (!isSecret && w >= 6 && chance(0.65)) {
        const dr = ri(q.r0 + 1, q.r1 - 1);
        if (q.c0 - 2 >= 1 && FLOOR_CELLS.has(grid[dr][q.c0 - 2])) {
          carveFloor(dr, q.c0 - 1, CELL.STONE_FLOOR);
        } else if (q.c1 + 2 < cols - 1 && FLOOR_CELLS.has(grid[dr][q.c1 + 2])) {
          carveFloor(dr, q.c1 + 1, CELL.STONE_FLOOR);
        }
      }

      rooms.push({ sector: k, theme, r0: q.r0, c0: q.c0, r1: q.r1, c1: q.c1, secret: isSecret });
    }
  }

  // 5. Esculpir el SANCTUM FINAL DE L'ÀGUILA (files 1..SANCTUM_H)
  carveRect(1, 2, SANCTUM_H, cols - 3, CELL.CASTLE_FLOOR);
  // Connectar porta i bretxa de l'últim sector (sectorTop[numSectors-1]) amb el Sanctum
  const topWallR = sectorTop[numSectors - 1];
  for (let c = 2; c < cols - 2; c++) {
    if (rHasDoorOrBrick(grid, topWallR, c)) {
      carveRect(SANCTUM_H - 1, c, SANCTUM_H, c, CELL.CASTLE_FLOOR);
    }
  }
  // Catifa d'honor fins al Nucli de l'Àguila
  const coreC = 19;
  const coreR = 3;
  carveRect(2, coreC - 2, SANCTUM_H, coreC + 3, CELL.RED_CARPET);

  // Sales laterals de guàrdia dins del Sanctum amb passadissos i columnes
  for (let r = 2; r <= 8; r++) {
    setCell(r, 10, r === 5 || r === 6 ? CELL.CASTLE_FLOOR : CELL.STEEL);
    setCell(r, 29, r === 5 || r === 6 ? CELL.CASTLE_FLOOR : CELL.STEEL);
  }
  // Mur protector interior del Nucli amb entrades i flancs de maó
  for (let r = 2; r <= 6; r++) {
    for (let c = coreC - 2; c <= coreC + 3; c++) {
      const edge = r === 2 || r === 6 || c === coreC - 2 || c === coreC + 3;
      if (edge) setCell(r, c, CELL.BRICK, CELL.RED_CARPET);
    }
  }
  carveFloor(6, coreC, CELL.RED_CARPET);
  carveFloor(6, coreC + 1, CELL.RED_CARPET);
  for (const [c, r] of [[coreC, coreR], [coreC + 1, coreR], [coreC, coreR + 1], [coreC + 1, coreR + 1]]) {
    setCell(r, c, CELL.EAGLE_CORE, CELL.RED_CARPET);
  }
  for (const c of [13, 14, 15, 24, 25, 26]) setCell(8, c, CELL.LOW_COVER, CELL.CASTLE_FLOOR);

  // ==================== 6. MOBILIARI, DECORACIÓ, COFRES I INTERRUPTORS ====================
  const isFreeFloor = (r, c) =>
    r > 0 && r < rows - 1 && c > 0 && c < cols - 1 && FLOOR_CELLS.has(grid[r][c]);

  const taken = new Set();
  const reserve = (r, c) => taken.add(r * cols + c);
  const isTaken = (r, c) => taken.has(r * cols + c);

  const props = [];
  let propSeq = 1;
  const addProp = (type, c, r, sector = 0, allowClear = false) => {
    if (!isFreeFloor(r, c) || isTaken(r, c)) return false;
    if (!allowClear && keepClear[r][c]) return false;
    reserve(r, c);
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
      hp: type === 'STATUE' ? 120 : type === 'PLANT' ? 25 : 60,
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

  // Amoblar cada habitació segons la seva temàtica!
  for (const rm of rooms) {
    const midR = Math.floor((rm.r0 + rm.r1) / 2);
    const midC = Math.floor((rm.c0 + rm.c1) / 2);

    if (rm.secret) {
      // Cambra secreta: Relíquia d'Habilitat + Armari d'Arma!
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
        addProp('WARDROBE', rm.c0, rm.r0, rm.sector);
        addProp('PLANT', rm.c1, rm.r0, rm.sector);
        if (chance(0.55)) addLoot(rm.c1, rm.r1);
        break;

      case 'LIBRARY':
        // Files de prestatgeries de llibres formant passadissos interns
        for (let c = rm.c0 + 1; c <= rm.c1 - 1; c += 2) {
          if (!keepClear[midR][c] && isFreeFloor(midR, c)) {
            setCell(midR, c, CELL.BOOKSHELF, CELL.CASTLE_FLOOR);
            reserve(midR, c);
          }
        }
        addProp('DESK', rm.c0, rm.r1, rm.sector);
        addProp('PLANT', rm.c1, rm.r0, rm.sector);
        if (chance(0.5)) addLoot(rm.c1, rm.r1, 'CHEST_SKILL');
        break;

      case 'BARRACKS':
        addProp('BUNK', rm.c0, rm.r0, rm.sector);
        if (rm.c0 + 2 <= rm.c1) addProp('BUNK', rm.c0 + 2, rm.r0, rm.sector);
        addProp('WARDROBE', rm.c1, rm.r0, rm.sector);
        addProp('TABLE', midC, rm.r1, rm.sector);
        if (chance(0.6)) addLoot(rm.c0, rm.r1);
        break;

      case 'RADIO_LAB':
        addProp('RADIO', midC, midR, rm.sector);
        addProp('BREAKER', rm.c0, rm.r0, rm.sector);
        addProp('DESK', rm.c1, rm.r0, rm.sector);
        if (chance(0.65)) addLoot(rm.c1, rm.r1);
        break;

      case 'GARDEN':
        addProp('STATUE', midC, midR, rm.sector);
        addProp('PLANT', rm.c0, rm.r0, rm.sector);
        addProp('PLANT', rm.c1, rm.r0, rm.sector);
        addProp('PLANT', rm.c0, rm.r1, rm.sector);
        if (isFreeFloor(midR, Math.max(rm.c0, midC - 1)) && !keepClear[midR][Math.max(rm.c0, midC - 1)]) {
          setCell(midR, Math.max(rm.c0, midC - 1), CELL.BUSH, CELL.GRASS);
        }
        if (chance(0.5)) addLoot(rm.c1, rm.r1);
        break;

      case 'MESS_HALL':
        addProp('TABLE', midC, midR, rm.sector);
        if (midC + 1 <= rm.c1) addProp('TABLE', midC + 1, midR, rm.sector);
        if (isFreeFloor(rm.r0, rm.c0) && !keepClear[rm.r0][rm.c0]) {
          setCell(rm.r0, rm.c0, CELL.BARREL, CELL.CASTLE_FLOOR);
          reserve(rm.r0, rm.c0);
        }
        if (isFreeFloor(rm.r0, rm.c1) && !keepClear[rm.r0][rm.c1]) {
          setCell(rm.r0, rm.c1, CELL.CRATE, CELL.CASTLE_FLOOR);
          reserve(rm.r0, rm.c1);
        }
        if (chance(0.5)) addLoot(rm.c0, rm.r1, 'CHEST_MEDKIT');
        break;

      case 'ARMORY':
        addLoot(midC, midR);
        addProp('WARDROBE', rm.c0, rm.r0, rm.sector);
        if (isFreeFloor(rm.r1, rm.c1) && !keepClear[rm.r1][rm.c1]) {
          setCell(rm.r1, rm.c1, CELL.BARREL, CELL.CASTLE_FLOOR);
          reserve(rm.r1, rm.c1);
        }
        break;
    }
  }

  // Decoració i mobiliari tàctic addicional als passadissos de cada sector (plantes, taquilles per amagar-se, quadres elèctrics, barrils)
  const switches = [];
  for (let k = 0; k < numSectors; k++) {
    const ra = sectorTop[k] + 1;
    const rb = sectorTop[k] + SECTOR_H - 1;

    // 1 Interruptor de porta per sector (dins d'una habitació o racó del laberint)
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

    // Quadre elèctric garantit al sector per poder apagar les càmeres
    for (let tries = 0; tries < 40; tries++) {
      const r = ri(ra + 1, rb - 1);
      const c = ri(2, cols - 3);
      if (addProp('BREAKER', c, r, k)) break;
    }

    // Armari de passadís per amagar-se + plantes decoratives + cobertures
    for (let i = 0; i < 6; i++) {
      const r = ri(ra + 1, rb - 1);
      const c = ri(2, cols - 3);
      if (!isFreeFloor(r, c) || isTaken(r, c) || keepClear[r][c]) continue;
      // No tapar un corredor estret de 2 si deixaria només 0 de pas; les plantes i armaris no bloquegen el pas!
      const roll = rng();
      if (roll < 0.38) addProp('PLANT', c, r, k);
      else if (roll < 0.65) addProp('WARDROBE', c, r, k);
      else if (roll < 0.82) addProp('STATUE', c, r, k);
      else {
        setCell(r, c, CELL.BARREL, floorUnder[r][c]);
        reserve(r, c);
      }
    }
  }

  // Subministraments garantits al pati d'inici (incloent una Càpsula d'Habilitat per provar-les de seguida!) i al Sanctum
  const spawnRow = rows - 3;
  markClear(spawnRow - 1, rows - 2, entryGateCol - 3, entryGateCol + 4);
  addLoot(Math.max(3, entryGateCol - 4), spawnRow, depth === 1 ? 'CHEST_ORDNANCE' : null);
  addLoot(Math.min(cols - 4, entryGateCol + 5), spawnRow, 'CHEST_SKILL');
  addLoot(5, 4, 'CHEST_MEDKIT');
  addLoot(cols - 6, 4, 'CHEST_SKILL');
  addProp('RADIO', 6, 7, numSectors);
  addProp('WARDROBE', cols - 7, 7, numSectors);

  // ==================== 7. CÀMERES DE 5 TIPUS I ENEMICS ====================
  const enemies = [];
  const pool = Object.entries(ENEMY_DEFS)
    .filter(([, d]) => d.weight > 0 && d.minDepth <= depth)
    .map(([k, d]) => [k, d.weight]);

  const findFreeSpot = (ra, rb, cMin = 2, cMax = cols - 3) => {
    for (let tries = 0; tries < 90; tries++) {
      const r = ri(ra, rb);
      const c = ri(cMin, cMax);
      if (!isFreeFloor(r, c) || isTaken(r, c) || keepClear[r][c]) continue;
      // Evitar cel·les amb prop que bloqueja
      if (props.some((p) => p.c === c && p.r === r && p.type !== 'PLANT')) continue;
      reserve(r, c);
      return { r, c };
    }
    return null;
  };

  const buildPatrolRoute = (ra, rb, startPos) => {
    const wps = [startPos];
    for (let i = 0; i < 4; i++) {
      const r = ri(ra, rb);
      const c = ri(2, cols - 3);
      if (isFreeFloor(r, c)) wps.push(tc(c, r));
    }
    return wps;
  };

  const spawnEnemy = (kind, sector, ra, rb, extra = {}) => {
    const def = ENEMY_DEFS[kind];
    let pos = extra.pos;
    if (!pos) {
      const cell = findFreeSpot(ra, rb, extra.cMin, extra.cMax);
      if (!cell) return;
      pos = tc(cell.c, cell.r);
    }
    const base = {
      kind,
      sector,
      x: pos.x,
      y: pos.y,
      baseAngle: extra.baseAngle ?? Math.PI / 2 + (rng() - 0.5) * 1.2,
      sweepArc: extra.sweepArc ?? 0.58 + rng() * 0.35,
      sweepSpeed: extra.sweepSpeed ?? 0.015 + rng() * 0.01,
      fov: def.fov,
      viewRange: def.viewRange,
    };
    if (!def.stationary) {
      base.waypoints = buildPatrolRoute(ra, rb, pos);
    }
    enemies.push({ ...base, ...extra, pos: undefined });
  };

  // Col·locar varietat dels 5 tipus de càmeres a cada sector!
  for (let k = 0; k < numSectors; k++) {
    const ra = sectorTop[k] + 1;
    const rbAll = sectorTop[k] + SECTOR_H - 1;
    const rb = rbAll - 2; // Deixar respirar l'entrada immediata

    // 1) Càmera Dom 360° o Rotatòria 360° en una intersecció del sector
    const secInter = intersections.filter((it) => it.sector === k);
    if (secInter.length > 0) {
      const it = pick(secInter);
      const camKind = chance(0.5) ? ENEMY_KIND.CAM_360 : ENEMY_KIND.CAM_ROT360;
      spawnEnemy(camKind, k, ra, rbAll, {
        pos: { x: (it.c + 1) * TILE_SIZE, y: (it.r + 1) * TILE_SIZE },
        rotSpeed: (chance(0.5) ? 1 : -1) * (0.022 + rng() * 0.01),
      });
    }

    // 2) Càmera sobre Rail Horitzontal (↔️) al passadís transversal
    const secHRails = hRails.filter((hr) => hr.sector === k && hr.c1 - hr.c0 >= 4);
    if (secHRails.length > 0) {
      const hr = pick(secHRails);
      const x1 = (hr.c0 + 0.5) * TILE_SIZE;
      const x2 = (hr.c1 + 0.5) * TILE_SIZE;
      const y = (hr.r + 0.5) * TILE_SIZE;
      spawnEnemy(ENEMY_KIND.CAM_RAIL_H, k, ra, rbAll, {
        pos: { x: (x1 + x2) / 2, y },
        railMin: x1,
        railMax: x2,
        railSpeed: 0.85 + rng() * 0.45,
        baseAngle: chance(0.65) ? Math.PI / 2 : -Math.PI / 2,
      });
    }

    // 3) Càmera sobre Rail Vertical (↕️) en un dels corredors verticals
    const secVRails = vRails.filter((vr) => vr.sector === k && vr.r1 - vr.r0 >= 5);
    if (secVRails.length > 0 && (depth >= 2 || chance(0.75))) {
      const vr = pick(secVRails);
      const y1 = (vr.r0 + 0.5) * TILE_SIZE;
      const y2 = (vr.r1 + 0.5) * TILE_SIZE;
      const x = (vr.c + 0.5) * TILE_SIZE;
      spawnEnemy(ENEMY_KIND.CAM_RAIL_V, k, ra, rbAll, {
        pos: { x, y: (y1 + y2) / 2 },
        railMin: y1,
        railMax: y2,
        railSpeed: 0.85 + rng() * 0.4,
        baseAngle: vr.c < cols / 2 ? 0 : Math.PI,
      });
    }

    // 4) Càmera clàssica de Con Oscil·lant en una habitació o cantonada
    const spotCam = findFreeSpot(ra, rb);
    if (spotCam) {
      spawnEnemy(ENEMY_KIND.CAMERA, k, ra, rbAll, {
        pos: tc(spotCam.c, spotCam.r),
        baseAngle: Math.PI / 2 + (rng() - 0.5) * 1.4,
      });
    }

    // 5) Barrera làser en un corredor estret
    if (chance(0.6)) {
      const vr = pick(secVRails);
      if (vr) {
        const lr = ri(ra + 2, rb - 2);
        if (isFreeFloor(lr, vr.c) && isFreeFloor(lr, vr.c + 1) && !keepClear[lr][vr.c]) {
          spawnEnemy(ENEMY_KIND.LASER, k, ra, rbAll, {
            pos: { x: vr.c * TILE_SIZE + 3, y: (lr + 0.5) * TILE_SIZE },
            x2: (vr.c + 2) * TILE_SIZE - 3,
            y2: (lr + 0.5) * TILE_SIZE,
          });
        }
      }
    }

    // Oficial amb targeta garantit o molt freqüent al sector
    spawnEnemy(ENEMY_KIND.OFFICER, k, ra, rb);

    // Guarnició variada de soldats, gossos, llançaflames, bazookas, franctiradors, torres...
    const budget = Math.min(18, 4 + depth + k);
    for (let i = 0; i < budget; i++) {
      const kind = weighted(pool);
      if (kind === ENEMY_KIND.DOG) {
        spawnEnemy(ENEMY_KIND.DOG, k, ra, rb);
        if (chance(0.45)) spawnEnemy(ENEMY_KIND.DOG, k, ra, rb);
      } else {
        spawnEnemy(kind, k, ra, rb);
      }
    }
  }

  // Torre de guaita exterior vigilant la muralla d'entrada (sense tapar l'inici)
  if (entryGateCol > 10) {
    carveRect(startTop + 1, 3, startTop + 3, 5, CELL.STONE_FLOOR);
    spawnEnemy(ENEMY_KIND.WATCHTOWER, -1, startTop + 1, startTop + 2, {
      pos: tc(4, startTop + 2),
      baseAngle: Math.PI * 0.25,
      sweepArc: 0.65,
    });
  }

  // Guarnició del Sanctum Final
  const sS = numSectors;
  spawnEnemy(ENEMY_KIND.TURRET, sS, 1, 9, { pos: tc(coreC - 5, 7), baseAngle: Math.PI / 2, sweepArc: 0.7 });
  spawnEnemy(ENEMY_KIND.TURRET, sS, 1, 9, { pos: tc(coreC + 6, 7), baseAngle: Math.PI / 2, sweepArc: 0.7 });
  spawnEnemy(ENEMY_KIND.CAM_ROT360, sS, 1, 9, { pos: tc(12, 3), rotSpeed: 0.025 });
  spawnEnemy(ENEMY_KIND.CAM_360, sS, 1, 9, { pos: tc(27, 3) });

  const heavies = 2 + Math.floor(depth / 2);
  for (let i = 0; i < heavies; i++) spawnEnemy(ENEMY_KIND.HEAVY, sS, 1, 8, { cMin: 4, cMax: cols - 5 });
  const sanctumExtra = 3 + Math.min(8, depth);
  for (let i = 0; i < sanctumExtra; i++) spawnEnemy(weighted(pool), sS, 1, 8, { cMin: 3, cMax: cols - 4 });

  const eagleCore = {
    x: (coreC + 1) * TILE_SIZE,
    y: (coreR + 1) * TILE_SIZE,
    hp: 460 + (depth - 1) * 70,
    maxHp: 460 + (depth - 1) * 70,
    alive: true,
    tiles: [[coreC, coreR], [coreC + 1, coreR], [coreC, coreR + 1], [coreC + 1, coreR + 1]],
  };

  return {
    name: `${biome.name} — Incursió ${depth}`,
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
    pickups: [],
  };
}

function rHasDoorOrBrick(grid, r, c) {
  if (r < 0 || r >= grid.length) return false;
  const v = grid[r][c];
  return v === CELL.DOOR || v === CELL.DOOR_OPEN || v === CELL.BRICK;
}

import { CELL, ENEMY_DEFS, FLOOR_CELLS, LOOT_TYPES, TILE_SIZE } from './config.js';

// Generador procedural de nivells infinits (determinista per llavor => idèntic a tots els clients)

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COLS = 34;
const SECTOR_H = 10; // Fila de mur amb porta + 9 files interiors
const START_H = 7; // Mur exterior + pati d'inserció
const SANCTUM_H = 9;

const SECTOR_NAMES = [
  'Casernes', 'Armeria', 'Polvorí', 'Galeria de Retrats', 'Laboratori Secret',
  'Garatge Blindat', 'Presó', 'Sala de Comunicacions', 'Biblioteca', 'Cuines',
  'Hangar de Drons', 'Cripta', 'Pati dels Gossos', 'Arsenal Pesant', 'Torre de Ràdio',
];

const TAU = Math.PI * 2;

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

  const numSectors = Math.min(7, 2 + Math.ceil(depth * 0.7));
  const sectorTop = new Array(numSectors);
  let y = 1 + SANCTUM_H;
  for (let k = numSectors - 1; k >= 0; k--) {
    sectorTop[k] = y;
    y += SECTOR_H;
  }
  const startTop = y;
  const rows = startTop + START_H + 1;
  const cols = COLS;

  const grid = Array.from({ length: rows }, () => new Uint8Array(cols));
  const floorUnder = Array.from({ length: rows }, () => new Uint8Array(cols));
  const hpGrid = Array.from({ length: rows }, () => new Float32Array(cols));
  const keepClear = Array.from({ length: rows }, () => new Uint8Array(cols));
  const occupied = Array.from({ length: rows }, () => new Uint8Array(cols));

  const tc = (c, r) => ({ x: (c + 0.5) * TILE_SIZE, y: (r + 0.5) * TILE_SIZE });

  const sectorOfRow = (r) => {
    if (r >= 1 && r <= SANCTUM_H) return numSectors;
    for (let k = 0; k < numSectors; k++) {
      if (r >= sectorTop[k] && r < sectorTop[k] + SECTOR_H) return k;
    }
    return -1;
  };

  const setCell = (r, c, cell) => {
    grid[r][c] = cell;
    hpGrid[r][c] =
      cell === CELL.CRATE ? 35 :
      cell === CELL.BRICK ? 95 :
      cell === CELL.LOW_COVER ? 110 :
      cell === CELL.BARREL ? 18 : 0;
  };

  // 1. Terra base
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const s = sectorOfRow(r);
      let floor;
      if (s === numSectors) floor = c >= 15 && c <= 18 ? CELL.RED_CARPET : CELL.CASTLE_FLOOR;
      else if (s === -1) floor = CELL.GRASS;
      else floor = s % 2 === 0 ? CELL.STONE_FLOOR : CELL.CASTLE_FLOOR;
      floorUnder[r][c] = floor;
      const border = r === 0 || r === rows - 1 || c === 0 || c === cols - 1;
      setCell(r, c, border ? CELL.STEEL : floor);
    }
  }

  const isFloor = (r, c) => r > 0 && r < rows - 1 && c > 0 && c < cols - 1 && FLOOR_CELLS.has(grid[r][c]);
  const markClear = (r0, r1, c0, c1) => {
    for (let r = Math.max(1, r0); r <= Math.min(rows - 2, r1); r++) {
      for (let c = Math.max(1, c0); c <= Math.min(cols - 2, c1); c++) keepClear[r][c] = 1;
    }
  };

  // 2. Murs entre sectors amb portes blindades
  const doors = [];
  for (let k = 0; k < numSectors; k++) {
    const wr = sectorTop[k];
    for (let c = 1; c < cols - 1; c++) setCell(wr, c, CELL.STEEL);
    const dc = ri(3, 29);
    setCell(wr, dc, CELL.DOOR);
    setCell(wr, dc + 1, CELL.DOOR);
    markClear(wr - 2, wr + 2, dc - 1, dc + 2);
    doors.push({
      sector: k,
      cells: [[wr, dc], [wr, dc + 1]],
      open: false,
      x: (dc + 1) * TILE_SIZE,
      y: (wr + 0.5) * TILE_SIZE,
    });
    // Tram de maó que es pot volar com a ruta alternativa
    if (chance(0.55)) {
      let bc = ri(2, 30);
      if (Math.abs(bc - dc) < 4) bc = dc > 16 ? ri(2, 8) : ri(24, 30);
      setCell(wr, bc, CELL.BRICK);
      setCell(wr, bc + 1, CELL.BRICK);
      hpGrid[wr][bc] = 170;
      hpGrid[wr][bc + 1] = 170;
    }
  }

  // Muralla exterior amb portalada oberta cap al primer sector
  for (let c = 1; c < cols - 1; c++) setCell(startTop, c, CELL.STEEL);
  const gate = ri(12, 20);
  setCell(startTop, gate, CELL.DOOR_OPEN);
  setCell(startTop, gate + 1, CELL.DOOR_OPEN);
  markClear(startTop - 2, startTop + 2, gate - 1, gate + 2);

  // 3. Decoració d'una regió (edificis, caixes, sacs, arbustos, barrils...)
  const lootSpots = [];
  const decorateRegion = (ra, rb, isStart) => {
    const nb = isStart ? 0 : ri(1, 2);
    for (let b = 0; b < nb; b++) {
      const w = ri(5, 8);
      const h = Math.min(ri(4, 5), rb - ra - 1);
      const c0 = ri(2, cols - 3 - w);
      const r0 = ri(ra + 1, Math.max(ra + 1, rb - h));
      let blocked = false;
      for (let r = r0; r < r0 + h && !blocked; r++) {
        for (let c = c0; c < c0 + w; c++) {
          if (keepClear[r][c] || occupied[r][c] || !isFloor(r, c)) {
            blocked = true;
            break;
          }
        }
      }
      if (blocked) continue;
      const mat = chance(0.3) ? CELL.STEEL : CELL.BRICK;
      for (let r = r0; r < r0 + h; r++) {
        for (let c = c0; c < c0 + w; c++) {
          occupied[r][c] = 1;
          const edge = r === r0 || r === r0 + h - 1 || c === c0 || c === c0 + w - 1;
          if (edge) setCell(r, c, mat);
        }
      }
      // Obertura de 2 cel·les
      const side = ri(0, 3);
      if (side === 0) {
        const oc = ri(c0 + 1, c0 + w - 3);
        setCell(r0 + h - 1, oc, floorUnder[r0 + h - 1][oc]);
        setCell(r0 + h - 1, oc + 1, floorUnder[r0 + h - 1][oc + 1]);
      } else if (side === 1) {
        const oc = ri(c0 + 1, c0 + w - 3);
        setCell(r0, oc, floorUnder[r0][oc]);
        setCell(r0, oc + 1, floorUnder[r0][oc + 1]);
      } else {
        const ocol = side === 2 ? c0 : c0 + w - 1;
        const orow = ri(r0 + 1, r0 + h - 2);
        setCell(orow, ocol, floorUnder[orow][ocol]);
      }
      // Si és d'acer, afegir un panell de maó volable
      if (mat === CELL.STEEL) {
        const pc = ri(c0 + 1, c0 + w - 2);
        setCell(r0, pc, CELL.BRICK);
      }
      lootSpots.push({ c: c0 + Math.floor(w / 2), r: r0 + Math.floor(h / 2) });
    }

    const n = ri(9, 14) + (isStart ? -3 : 0);
    for (let i = 0; i < n; i++) {
      const kind = isStart
        ? weighted([['bush', 5], ['crate', 2], ['sand', 1]])
        : weighted([['crate', 3], ['sand', 3], ['bush', 2], ['pillar', 2], ['barrel', 2], ['brick', 2]]);
      const r = ri(ra, rb);
      const c = ri(2, cols - 3);
      const place = (rr, cc, cell) => {
        if (rr < ra || rr > rb) return;
        if (!isFloor(rr, cc) || keepClear[rr][cc] || occupied[rr][cc]) return;
        setCell(rr, cc, cell);
      };
      if (kind === 'crate') {
        place(r, c, CELL.CRATE);
        if (chance(0.6)) place(r, c + 1, CELL.CRATE);
        if (chance(0.4)) place(r + 1, c, CELL.CRATE);
      } else if (kind === 'sand') {
        const len = ri(2, 4);
        const vertical = chance(0.3);
        for (let j = 0; j < len; j++) place(vertical ? r + j : r, vertical ? c : c + j, CELL.LOW_COVER);
      } else if (kind === 'bush') {
        place(r, c, CELL.BUSH);
        place(r, c + 1, CELL.BUSH);
        if (chance(0.7)) place(r + 1, c, CELL.BUSH);
        if (chance(0.7)) place(r + 1, c + 1, CELL.BUSH);
      } else if (kind === 'pillar') {
        place(r, c, CELL.STEEL);
      } else if (kind === 'barrel') {
        place(r, c, CELL.BARREL);
        if (chance(0.4)) place(r, c + 1, CELL.BARREL);
      } else if (kind === 'brick') {
        const len = ri(2, 4);
        for (let j = 0; j < len; j++) place(r, c + j, CELL.BRICK);
      }
    }
  };

  // 4. Santuari de l'Àguila (part superior)
  const coreC = 16;
  const coreR = 3;
  for (let r = 2; r <= 6; r++) {
    for (let c = 14; c <= 19; c++) {
      const edge = r === 2 || r === 6 || c === 14 || c === 19;
      if (edge) setCell(r, c, CELL.BRICK);
      occupied[r][c] = 1;
    }
  }
  setCell(6, 16, floorUnder[6][16]);
  setCell(6, 17, floorUnder[6][17]);
  setCell(ri(3, 5), chance(0.5) ? 14 : 19, CELL.CASTLE_FLOOR);
  for (const [c, r] of [[coreC, coreR], [coreC + 1, coreR], [coreC, coreR + 1], [coreC + 1, coreR + 1]]) {
    setCell(r, c, CELL.EAGLE_CORE);
  }
  for (const c of [11, 12, 13, 20, 21, 22]) setCell(8, c, CELL.LOW_COVER);
  for (const [c, r] of [[5, 4], [28, 4], [8, 7], [25, 7]]) setCell(r, c, CELL.STEEL);
  markClear(7, 9, 15, 18);
  decorateRegion(1, SANCTUM_H, false);

  // 5. Sectors i pati d'inserció
  for (let k = 0; k < numSectors; k++) decorateRegion(sectorTop[k] + 1, sectorTop[k] + SECTOR_H - 1, false);
  const spawnRow = rows - 3;
  markClear(spawnRow - 1, rows - 2, 13, 20);
  decorateRegion(startTop + 1, rows - 2, true);

  // 6. Helpers de col·locació
  const taken = new Set();
  const freeCell = (ra, rb, opts = {}) => {
    for (let tries = 0; tries < 80; tries++) {
      const r = ri(ra, rb);
      const c = ri(opts.c0 ?? 1, opts.c1 ?? cols - 2);
      const key = r * cols + c;
      if (!isFloor(r, c) || taken.has(key)) continue;
      if (!opts.allowClear && keepClear[r][c]) continue;
      if (!opts.allowOccupied && occupied[r][c]) continue;
      taken.add(key);
      return { r, c };
    }
    return null;
  };

  // 7. Botí: cofres i armaris
  const lootEntries = Object.entries(LOOT_TYPES)
    .filter(([, d]) => d.minDepth <= depth)
    .map(([k, d]) => [k, d.weight]);
  const lootContainers = [];
  const addLoot = (c, r, forcedType) => {
    const key = r * cols + c;
    if (!isFloor(r, c) || taken.has(key)) return;
    taken.add(key);
    const p = tc(c, r);
    lootContainers.push({
      id: `loot_${lootContainers.length}`,
      x: p.x,
      y: p.y,
      typeKey: forcedType || weighted(lootEntries),
      opened: false,
    });
  };
  for (const spot of lootSpots) addLoot(spot.c, spot.r);
  for (let k = 0; k < numSectors; k++) {
    if (chance(0.7)) {
      const cell = freeCell(sectorTop[k] + 1, sectorTop[k] + SECTOR_H - 1);
      if (cell) addLoot(cell.c, cell.r);
    }
  }
  {
    const cell = freeCell(startTop + 2, rows - 3, { allowClear: false });
    if (cell) addLoot(cell.c, cell.r, depth === 1 ? 'CHEST_ORDNANCE' : undefined);
  }
  {
    const cell = freeCell(1, SANCTUM_H - 1);
    if (cell) addLoot(cell.c, cell.r, 'CHEST_MEDKIT');
  }

  // 8. Interruptors de porta (ruta sigil·losa per obrir el sector sense netejar-lo)
  const switches = [];
  for (let k = 0; k < numSectors; k++) {
    const ra = sectorTop[k] + 1;
    const rb = sectorTop[k] + SECTOR_H - 3;
    const cell = freeCell(ra, rb, { allowOccupied: true });
    if (cell) {
      const p = tc(cell.c, cell.r);
      switches.push({ id: `sw_${k}`, x: p.x, y: p.y, sector: k, used: false });
    }
  }

  // 9. Enemics
  const enemies = [];
  const pool = Object.entries(ENEMY_DEFS)
    .filter(([, d]) => d.weight > 0 && d.minDepth <= depth)
    .map(([k, d]) => [k, d.weight]);

  const randomWaypoints = (ra, rb, start) => {
    const wps = [start];
    const n = ri(1, 3);
    for (let i = 0; i < n; i++) {
      const r = ri(ra, rb);
      const c = ri(2, cols - 3);
      if (isFloor(r, c)) wps.push(tc(c, r));
    }
    return wps;
  };

  const spawnEnemy = (kind, sector, ra, rb, extra = {}) => {
    const def = ENEMY_DEFS[kind];
    let pos = extra.pos;
    if (!pos) {
      const cell = freeCell(ra, rb);
      if (!cell) return;
      pos = tc(cell.c, cell.r);
    }
    const base = {
      kind,
      sector,
      x: pos.x,
      y: pos.y,
      baseAngle: extra.baseAngle ?? Math.PI / 2 + (rng() - 0.5) * 1.2,
      sweepArc: extra.sweepArc ?? 0.55 + rng() * 0.35,
      sweepSpeed: extra.sweepSpeed ?? 0.014 + rng() * 0.01,
      fov: def.fov,
      viewRange: def.viewRange,
    };
    if (!def.stationary) {
      base.waypoints = randomWaypoints(ra, rb, pos);
    }
    enemies.push({ ...base, ...extra, pos: undefined });
  };

  const placeCamera = (sector, ra, rb) => {
    // Enganxada a un mur lateral o superior
    const side = ri(0, 2);
    let pos;
    let baseAngle;
    if (side === 0) {
      const c = ri(3, cols - 4);
      if (!isFloor(ra, c)) return;
      pos = { x: (c + 0.5) * TILE_SIZE, y: ra * TILE_SIZE + 6 };
      baseAngle = Math.PI / 2;
    } else {
      const r = ri(ra + 1, rb - 1);
      const c = side === 1 ? 1 : cols - 2;
      if (!isFloor(r, c)) return;
      pos = { x: side === 1 ? TILE_SIZE + 6 : (cols - 1) * TILE_SIZE - 6, y: (r + 0.5) * TILE_SIZE };
      baseAngle = side === 1 ? 0.15 : Math.PI - 0.15;
    }
    spawnEnemy('CAMERA', sector, ra, rb, { pos, baseAngle, sweepArc: 0.6 + rng() * 0.3 });
  };

  const placeLaser = (sector, ra, rb) => {
    const r = ri(ra + 2, rb - 2);
    const fromLeft = chance(0.5);
    let c = fromLeft ? 1 : cols - 2;
    if (!isFloor(r, c)) return;
    let len = 0;
    while (len < 11 && isFloor(r, c + (fromLeft ? 1 : -1)) && !keepClear[r][c]) {
      c += fromLeft ? 1 : -1;
      len++;
    }
    if (len < 4) return;
    const ex = fromLeft ? TILE_SIZE + 5 : (cols - 1) * TILE_SIZE - 5;
    const ey = (r + 0.5) * TILE_SIZE;
    const x2 = fromLeft ? (c + 1) * TILE_SIZE : c * TILE_SIZE;
    spawnEnemy('LASER', sector, ra, rb, { pos: { x: ex, y: ey }, x2, y2: ey });
  };

  const placeWatchtower = (sector, ra) => {
    const left = chance(0.5);
    const c = left ? ri(2, 4) : ri(cols - 5, cols - 3);
    const r = ra + 1;
    if (!isFloor(r, c)) return;
    const pos = tc(c, r);
    spawnEnemy('WATCHTOWER', sector, ra, ra, {
      pos,
      baseAngle: left ? Math.PI * 0.3 : Math.PI * 0.7,
      sweepArc: 0.75,
      sweepSpeed: 0.011,
    });
  };

  const placeMgNest = (sector, ra, rb) => {
    const cell = freeCell(ra, Math.min(rb, ra + 3));
    if (!cell) return;
    for (const dc of [-1, 0, 1]) {
      const rr = cell.r + 1;
      const cc = cell.c + dc;
      if (isFloor(rr, cc) && !keepClear[rr][cc]) setCell(rr, cc, CELL.LOW_COVER);
    }
    spawnEnemy('MG_NEST', sector, ra, rb, { pos: tc(cell.c, cell.r), baseAngle: Math.PI / 2, sweepArc: 0.8 });
  };

  for (let k = 0; k < numSectors; k++) {
    const ra = sectorTop[k] + 1;
    const rbAll = sectorTop[k] + SECTOR_H - 1;
    const rb = rbAll - 2; // Deixar l'entrada lliure
    const budget = Math.min(16, 3 + depth + Math.floor(k * 0.8));

    placeCamera(k, ra, rbAll);
    if (depth >= 3 || chance(0.4)) placeCamera(k, ra, rbAll);
    if (depth >= 2 && chance(0.55)) placeLaser(k, ra, rbAll);
    if (depth >= 2 || chance(0.5)) spawnEnemy('OFFICER', k, ra, rb);

    for (let i = 0; i < budget; i++) {
      const kind = weighted(pool);
      if (kind === 'WATCHTOWER') placeWatchtower(k, ra);
      else if (kind === 'MG_NEST') placeMgNest(k, ra, rb);
      else if (kind === 'TURRET') spawnEnemy('TURRET', k, ra, rb, { baseAngle: Math.PI / 2 });
      else if (kind === 'DOG') {
        spawnEnemy('DOG', k, ra, rb);
        if (chance(0.5)) spawnEnemy('DOG', k, ra, rb);
      } else spawnEnemy(kind, k, ra, rb);
    }
  }

  // Santuari: guardians pesants, torretes i elit
  const sS = numSectors;
  spawnEnemy('TURRET', sS, 1, 8, { pos: tc(12, 7), baseAngle: Math.PI / 2, sweepArc: 0.7 });
  spawnEnemy('TURRET', sS, 1, 8, { pos: tc(21, 7), baseAngle: Math.PI / 2, sweepArc: 0.7 });
  const heavies = 2 + Math.floor(depth / 3);
  for (let i = 0; i < heavies; i++) spawnEnemy('HEAVY', sS, 1, 7);
  placeCamera(sS, 1, 8);
  placeCamera(sS, 1, 8);
  const sanctumExtra = 2 + Math.min(8, depth);
  for (let i = 0; i < sanctumExtra; i++) {
    const kind = weighted(pool);
    if (kind === 'WATCHTOWER' || kind === 'MG_NEST') placeMgNest(sS, 1, 7);
    else spawnEnemy(kind, sS, 1, 7);
  }

  const eagleCore = {
    x: (coreC + 1) * TILE_SIZE,
    y: (coreR + 1) * TILE_SIZE,
    hp: 450 + (depth - 1) * 60,
    maxHp: 450 + (depth - 1) * 60,
    alive: true,
    tiles: [[coreC, coreR], [coreC + 1, coreR], [coreC, coreR + 1], [coreC + 1, coreR + 1]],
  };

  const sectorNames = [];
  for (let k = 0; k < numSectors; k++) sectorNames.push(pick(SECTOR_NAMES));

  return {
    name: `Castell Wolfen-Adler — Nivell ${depth}`,
    depth,
    seed,
    cols,
    rows,
    widthPx: cols * TILE_SIZE,
    heightPx: rows * TILE_SIZE,
    grid,
    floorUnder,
    hpGrid,
    playerSpawn: { x: 17 * TILE_SIZE, y: (spawnRow + 0.5) * TILE_SIZE },
    lootContainers,
    enemies,
    eagleCore,
    doors,
    switches,
    sectorNames,
    numSectors,
    smokes: [],
    pickups: [],
  };
}

import { CELL, TILE_SIZE } from './config.js?v=17';

export function isCellOpaque(cell) {
  return (
    cell === CELL.STEEL ||
    cell === CELL.BRICK ||
    cell === CELL.CRATE ||
    cell === CELL.EAGLE_CORE ||
    cell === CELL.DOOR ||
    cell === CELL.BOOKSHELF
  );
}

export function isCellSolidGround(cell) {
  return (
    cell === CELL.STEEL ||
    cell === CELL.BRICK ||
    cell === CELL.CRATE ||
    cell === CELL.LOW_COVER ||
    cell === CELL.EAGLE_CORE ||
    cell === CELL.DOOR ||
    cell === CELL.BARREL ||
    cell === CELL.BOOKSHELF ||
    cell === CELL.LAVA ||
    cell === CELL.WATER
  );
}

export function isCellSolidDrone(cell) {
  return (
    cell === CELL.STEEL ||
    cell === CELL.BRICK ||
    cell === CELL.CRATE ||
    cell === CELL.EAGLE_CORE ||
    cell === CELL.DOOR ||
    cell === CELL.BOOKSHELF
  );
}

export function angleDiff(a, b) {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function castVisionRay(level, ox, oy, angle, maxDist) {
  if (
    !level?.grid ||
    !Number.isFinite(ox) ||
    !Number.isFinite(oy) ||
    !Number.isFinite(angle) ||
    !Number.isFinite(maxDist)
  ) {
    return { x: Number.isFinite(ox) ? ox : 0, y: Number.isFinite(oy) ? oy : 0, hit: true, dist: 0 };
  }
  const step = 4;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const smokes = level.smokes && level.smokes.length > 0 ? level.smokes : null;

  let dist = 6;
  while (dist < maxDist) {
    const px = ox + dx * dist;
    const py = oy + dy * dist;
    const c = Math.floor(px / TILE_SIZE);
    const r = Math.floor(py / TILE_SIZE);
    if (!(r >= 0 && r < level.rows && c >= 0 && c < level.cols)) {
      return { x: px, y: py, hit: true, dist };
    }
    if (isCellOpaque(level.grid[r][c])) {
      return { x: px, y: py, hit: true, dist };
    }
    if (smokes) {
      for (const s of smokes) {
        const sx = px - s.x;
        const sy = py - s.y;
        if (sx * sx + sy * sy < s.r * s.r) {
          return { x: px, y: py, hit: true, dist };
        }
      }
    }
    dist += step;
  }

  return { x: ox + dx * maxDist, y: oy + dy * maxDist, hit: false, dist: maxDist };
}

export function computeVisionPolygon(level, ox, oy, facingAngle, fov, maxDist, rays = 22) {
  const pts = [{ x: ox, y: oy }];
  const start = facingAngle - fov * 0.5;
  const stepAngle = fov / rays;
  for (let i = 0; i <= rays; i++) {
    const hit = castVisionRay(level, ox, oy, start + i * stepAngle, maxDist);
    pts.push({ x: hit.x, y: hit.y });
  }
  return pts;
}

export function hasLineOfSightInCone(level, ox, oy, facingAngle, fov, effectiveRange, tx, ty) {
  const dx = tx - ox;
  const dy = ty - oy;
  const distSq = dx * dx + dy * dy;
  if (distSq > effectiveRange * effectiveRange) return false;
  const targetAngle = Math.atan2(dy, dx);
  if (fov < Math.PI * 2 - 0.01 && Math.abs(angleDiff(facingAngle, targetAngle)) > fov * 0.5) return false;
  const dist = Math.sqrt(distSq);
  const ray = castVisionRay(level, ox, oy, targetAngle, dist);
  return !ray.hit || ray.dist >= dist - 5;
}

export function hasDirectLineOfSight(level, ox, oy, tx, ty) {
  const dx = tx - ox;
  const dy = ty - oy;
  const dist = Math.hypot(dx, dy);
  if (dist < 4) return true;
  const ray = castVisionRay(level, ox, oy, Math.atan2(dy, dx), dist);
  return !ray.hit || ray.dist >= dist - 5;
}

export function distToSegment(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const len2 = vx * vx + vy * vy;
  let t = len2 > 0 ? ((px - x1) * vx + (py - y1) * vy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + vx * t), py - (y1 + vy * t));
}

// Calcula el mejor ángulo abierto (sin mirar nunca a un muro) y el arco seguro de barrido
export function computeBestOpenDirection(level, ox, oy, maxDist = 210) {
  const N = 16;
  const dists = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    dists[i] = castVisionRay(level, ox, oy, a, maxDist).dist;
  }

  let bestIdx = 0;
  let bestScore = -1;
  for (let i = 0; i < N; i++) {
    const prev = dists[(i - 1 + N) % N];
    const next = dists[(i + 1) % N];
    const score = dists[i] * 0.55 + (prev + next) * 0.225;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  const bestAngle = (bestIdx / N) * Math.PI * 2;
  const bestDist = dists[bestIdx];

  // Calcular cuánto puede girar a izquierda/derecha sin chocar con una pared cercana (<64px)
  let freeSteps = 0;
  for (let s = 1; s <= 3; s++) {
    const dL = dists[(bestIdx - s + N) % N];
    const dR = dists[(bestIdx + s) % N];
    if (dL >= 68 && dR >= 68) freeSteps = s;
    else break;
  }
  const sweepArc = Math.max(0.22, Math.min(0.82, (freeSteps * (Math.PI * 2)) / N + 0.16));

  return { angle: bestAngle, dist: bestDist, sweepArc };
}

// Comprueba si se puede caminar en línea recta entre dos puntos sin chocar con celdas sólidas
export function isWalkSegmentClear(level, x1, y1, x2, y2, isDrone = false) {
  if (!level?.grid || !Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(x2) || !Number.isFinite(y2)) {
    return false;
  }
  const dist = Math.hypot(x2 - x1, y2 - y1);
  if (dist < 4) return true;
  const steps = Math.ceil(dist / 10);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const px = x1 + (x2 - x1) * t;
    const py = y1 + (y2 - y1) * t;
    for (const [ox, oy] of [[0, 0], [-8, -8], [8, -8], [-8, 8], [8, 8]]) {
      const c = Math.floor((px + ox) / TILE_SIZE);
      const r = Math.floor((py + oy) / TILE_SIZE);
      if (!(r >= 0 && r < level.rows && c >= 0 && c < level.cols)) return false;
      const cell = level.grid[r][c];
      if (isDrone ? isCellSolidDrone(cell) : isCellSolidGround(cell)) return false;
    }
  }
  return true;
}

// Pathfinding BFS ligero en cuadrícula para que los enemigos rodeen muros y crucen puertas sin encallarse
export function findNextGridStep(level, sx, sy, tx, ty, isDrone = false, maxNodes = 260) {
  if (!level?.grid || !Number.isFinite(sx) || !Number.isFinite(sy) || !Number.isFinite(tx) || !Number.isFinite(ty)) {
    return null;
  }
  const sc = Math.floor(sx / TILE_SIZE);
  const sr = Math.floor(sy / TILE_SIZE);
  const tc = Math.floor(tx / TILE_SIZE);
  const tr = Math.floor(ty / TILE_SIZE);

  if (sc === tc && sr === tr) return { x: tx, y: ty };
  const cols = level.cols;
  const rows = level.rows;
  if (!(sr >= 0 && sr < rows && sc >= 0 && sc < cols)) return null;

  const startKey = sr * cols + sc;
  const targetKey = tr * cols + tc;
  const firstStep = new Int32Array(rows * cols).fill(-1);
  const visited = new Uint8Array(rows * cols);
  visited[startKey] = 1;

  const queue = [startKey];
  let head = 0;
  let bestKey = startKey;
  let bestDist = Infinity;

  const dirs = [
    [-1, 0], [1, 0], [0, -1], [0, 1],
    [-1, -1], [-1, 1], [1, -1], [1, 1],
  ];

  while (head < queue.length && head < maxNodes) {
    const curr = queue[head++];
    if (curr === targetKey) {
      bestKey = curr;
      break;
    }
    const cr = Math.floor(curr / cols);
    const cc = curr % cols;
    const dToTarget = Math.abs(cc - tc) + Math.abs(cr - tr);
    if (curr !== startKey && dToTarget < bestDist) {
      bestDist = dToTarget;
      bestKey = curr;
    }

    for (const [dr, dc] of dirs) {
      const nr = cr + dr;
      const nc = cc + dc;
      if (nr <= 0 || nr >= rows - 1 || nc <= 0 || nc >= cols - 1) continue;
      const nKey = nr * cols + nc;
      if (visited[nKey]) continue;

      const cell = level.grid[nr][nc];
      if (isDrone ? isCellSolidDrone(cell) : isCellSolidGround(cell)) continue;
      // En diagonales, evitar cortar esquinas de muros sólidos
      if (dr !== 0 && dc !== 0) {
        const cA = level.grid[cr + dr][cc];
        const cB = level.grid[cr][cc + dc];
        if (
          (isDrone ? isCellSolidDrone(cA) : isCellSolidGround(cA)) ||
          (isDrone ? isCellSolidDrone(cB) : isCellSolidGround(cB))
        ) {
          continue;
        }
      }

      visited[nKey] = 1;
      firstStep[nKey] = curr === startKey ? nKey : firstStep[curr];
      queue.push(nKey);
    }
  }

  const stepKey = firstStep[bestKey];
  if (stepKey === -1 || stepKey === undefined) return null;
  const stepR = Math.floor(stepKey / cols);
  const stepC = stepKey % cols;
  return {
    x: (stepC + 0.5) * TILE_SIZE,
    y: (stepR + 0.5) * TILE_SIZE,
  };
}

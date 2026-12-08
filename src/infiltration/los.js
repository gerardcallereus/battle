import { CELL, TILE_SIZE } from './config.js';

// Cel·les opaques que bloquegen la línia de visió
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

// Cel·les sòlides per a moviment a peu
export function isCellSolidGround(cell) {
  return (
    cell === CELL.STEEL ||
    cell === CELL.BRICK ||
    cell === CELL.CRATE ||
    cell === CELL.LOW_COVER ||
    cell === CELL.EAGLE_CORE ||
    cell === CELL.DOOR ||
    cell === CELL.BARREL ||
    cell === CELL.BOOKSHELF
  );
}

// Cel·les sòlides per a drons (volen per sobre de sacs i barrils)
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
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// Raig 2D: s'atura en murs opacs o dins de núvols de fum
export function castVisionRay(level, ox, oy, angle, maxDist) {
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
    if (r < 0 || r >= level.rows || c < 0 || c >= level.cols) {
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

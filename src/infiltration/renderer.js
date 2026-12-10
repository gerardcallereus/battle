import {
  ALERT_STATE,
  BIOMES,
  CAMERA_KINDS,
  CELL,
  ENEMY_KIND,
  GADGETS,
  LOOT_TYPES,
  OPERATIVE_SKINS,
  PICKUP_TYPES,
  PROP_TYPES,
  TILE_SIZE,
  VIEW_H,
  VIEW_W,
  WEAPONS,
} from './config.js?v=24';
import { GAME_STATE } from './engine.js?v=24';

export class InfiltrationRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this.atlasCache = new Map();
  }

  _getBiomeAtlas(biome) {
    const b = biome || BIOMES[0];
    if (this.atlasCache.has(b.id)) return this.atlasCache.get(b.id);

    const pal = b.palette;
    const atlas = {};
    const make = (drawFn) => {
      const c = document.createElement('canvas');
      c.width = TILE_SIZE;
      c.height = TILE_SIZE;
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = false;
      drawFn(g);
      return c;
    };

    // Suelo exterior del bioma (nieve, arena, jungla, bosque, roca, tierra)
    atlas[CELL.GRASS] = make((g) => {
      g.fillStyle = pal.extA;
      g.fillRect(0, 0, 32, 32);
      g.fillStyle = pal.extB;
      for (let i = 0; i < 11; i++) {
        g.fillRect((i * 7 + 3) % 29, (i * 13 + 5) % 29, 3, 2);
      }
      g.fillStyle = pal.extDot;
      g.fillRect(6, 10, 3, 2);
      g.fillRect(21, 24, 3, 2);
    });

    // Pasillos del laberinto
    atlas[CELL.STONE_FLOOR] = make((g) => {
      g.fillStyle = pal.corridorA;
      g.fillRect(0, 0, 32, 32);
      g.fillStyle = pal.corridorB;
      g.fillRect(1, 1, 14, 14);
      g.fillRect(17, 1, 14, 14);
      g.fillRect(1, 17, 9, 14);
      g.fillRect(12, 17, 19, 14);
      g.fillStyle = pal.mortar;
      g.fillRect(0, 15, 32, 2);
      g.fillRect(15, 0, 2, 16);
      g.fillRect(10, 16, 2, 16);
    });

    // Suelo de salas interiores
    atlas[CELL.CASTLE_FLOOR] = make((g) => {
      g.fillStyle = pal.roomA;
      g.fillRect(0, 0, 32, 32);
      g.fillStyle = pal.roomB;
      g.fillRect(1, 1, 30, 30);
      g.fillStyle = pal.roomAccent;
      g.fillRect(2, 2, 12, 12);
      g.fillRect(18, 18, 12, 12);
    });

    // Alfombra ceremonial
    atlas[CELL.RED_CARPET] = make((g) => {
      g.fillStyle = pal.carpetMain;
      g.fillRect(0, 0, 32, 32);
      g.fillStyle = pal.carpetTrim;
      g.fillRect(2, 0, 2, 32);
      g.fillRect(28, 0, 2, 32);
    });

    // Muro indestructible adaptado al bioma
    atlas[CELL.STEEL] = make((g) => {
      g.fillStyle = pal.wallTop;
      g.fillRect(0, 0, 32, 24);
      g.fillStyle = pal.wallMid;
      g.fillRect(2, 2, 28, 19);
      g.fillStyle = pal.wallFace;
      g.fillRect(0, 24, 32, 8);
      g.fillStyle = 'rgba(255,255,255,0.28)';
      g.fillRect(4, 4, 2, 2);
      g.fillRect(26, 4, 2, 2);
      g.fillRect(4, 17, 2, 2);
      g.fillRect(26, 17, 2, 2);
    });

    // Muro destructible agrietado
    atlas[CELL.BRICK] = make((g) => {
      g.fillStyle = pal.brickBase;
      g.fillRect(0, 0, 32, 25);
      g.fillStyle = pal.brickLight;
      for (let r = 0; r < 4; r++) {
        const y = r * 6;
        const off = (r % 2) * 8;
        for (let c = -1; c < 3; c++) g.fillRect(c * 16 + off + 1, y + 1, 14, 4);
      }
      g.fillStyle = pal.brickFace;
      g.fillRect(0, 25, 32, 7);
      g.fillStyle = '#1c0a05';
      g.fillRect(14, 6, 2, 6);
      g.fillRect(16, 11, 3, 5);
      g.fillRect(13, 15, 3, 4);
    });

    // Estantería de biblioteca
    atlas[CELL.BOOKSHELF] = make((g) => {
      g.fillStyle = '#451a03';
      g.fillRect(1, 1, 30, 29);
      g.fillStyle = '#78350f';
      g.fillRect(3, 3, 26, 23);
      const bookCols = ['#ef4444', '#3b82f6', '#eab308', '#22c55e', '#a855f7'];
      for (let row = 0; row < 2; row++) {
        const sy = 5 + row * 10;
        g.fillStyle = '#291002';
        g.fillRect(4, sy + 7, 24, 2);
        for (let bx = 5; bx < 26; bx += 4) {
          g.fillStyle = bookCols[(bx + row) % bookCols.length];
          g.fillRect(bx, sy, 3, 7);
        }
      }
    });

    // Caja de madera
    atlas[CELL.CRATE] = make((g) => {
      g.fillStyle = '#78471e';
      g.fillRect(3, 2, 26, 26);
      g.fillStyle = '#9a5b25';
      g.fillRect(5, 4, 22, 20);
      g.fillStyle = '#5c3515';
      g.fillRect(5, 4, 22, 3);
      g.fillRect(5, 21, 22, 3);
      for (let i = 0; i < 16; i += 2) g.fillRect(7 + i, 6 + i, 3, 2);
    });

    // Sacos terreros
    atlas[CELL.LOW_COVER] = make((g) => {
      g.fillStyle = '#57533b';
      g.fillRect(2, 7, 13, 8);
      g.fillRect(16, 7, 14, 8);
      g.fillRect(7, 15, 18, 9);
      g.fillStyle = '#757050';
      g.fillRect(3, 8, 11, 5);
      g.fillRect(17, 8, 12, 5);
      g.fillRect(8, 16, 16, 6);
    });

    // Escombros
    atlas[CELL.RUBBLE] = make((g) => {
      g.fillStyle = pal.corridorA;
      g.fillRect(0, 0, 32, 32);
      g.fillStyle = pal.brickBase;
      g.fillRect(5, 7, 6, 5);
      g.fillRect(18, 12, 7, 6);
      g.fillRect(9, 20, 8, 5);
      g.fillStyle = pal.wallMid;
      g.fillRect(14, 6, 4, 4);
      g.fillRect(21, 22, 5, 4);
    });

    atlas[CELL.DOOR] = make((g) => {
      g.fillStyle = '#1e293b';
      g.fillRect(0, 0, 32, 32);
      g.fillStyle = '#334155';
      g.fillRect(0, 3, 32, 22);
      g.fillStyle = '#eab308';
      for (let x = 2; x < 30; x += 8) g.fillRect(x, 4, 4, 4);
      g.fillStyle = '#0f172a';
      g.fillRect(0, 25, 32, 7);
      g.fillStyle = '#ef4444';
      g.fillRect(12, 12, 8, 6);
    });

    atlas[CELL.DOOR_OPEN] = make((g) => {
      g.fillStyle = pal.corridorA;
      g.fillRect(0, 0, 32, 32);
      g.fillStyle = pal.wallTop;
      g.fillRect(0, 0, 4, 32);
      g.fillRect(28, 0, 4, 32);
      g.fillStyle = '#22c55e';
      g.fillRect(13, 14, 6, 3);
    });

    atlas[CELL.BARREL] = make((g) => {
      g.fillStyle = 'rgba(0,0,0,0.4)';
      g.beginPath();
      g.arc(16, 20, 10, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#991b1b';
      g.fillRect(7, 5, 18, 22);
      g.fillStyle = '#dc2626';
      g.fillRect(9, 6, 14, 20);
      g.fillStyle = '#facc15';
      g.fillRect(7, 13, 18, 4);
      g.fillStyle = '#fca5a5';
      g.fillRect(11, 8, 4, 3);
    });

    atlas[CELL.LAVA] = make((g) => {
      g.fillStyle = '#9a3412';
      g.fillRect(0, 0, 32, 32);
      g.fillStyle = '#ea580c';
      g.fillRect(2, 2, 14, 10);
      g.fillRect(14, 16, 15, 12);
      g.fillStyle = '#facc15';
      g.fillRect(6, 5, 6, 4);
      g.fillRect(18, 20, 7, 4);
      g.fillRect(4, 22, 4, 3);
    });

    atlas[CELL.BRIDGE] = make((g) => {
      g.fillStyle = '#9a3412';
      g.fillRect(0, 0, 32, 32);
      g.fillStyle = '#451a03';
      g.fillRect(1, 0, 30, 32);
      g.fillStyle = '#92400e';
      for (let y = 1; y < 31; y += 6) g.fillRect(2, y, 28, 4);
      g.fillStyle = '#78350f';
      g.fillRect(2, 0, 3, 32);
      g.fillRect(27, 0, 3, 32);
    });

    atlas[CELL.WATER] = make((g) => {
      g.fillStyle = '#0369a1';
      g.fillRect(0, 0, 32, 32);
      g.fillStyle = '#0284c7';
      g.fillRect(2, 4, 12, 5);
      g.fillRect(16, 18, 13, 5);
      g.fillStyle = '#38bdf8';
      g.fillRect(5, 6, 6, 2);
      g.fillRect(19, 20, 7, 2);
    });

    this.atlasCache.set(b.id, atlas);
    return atlas;
  }

  render(engine) {
    const ctx = this.ctx;
    const { level, camera } = engine;
    const biome = level.biome || BIOMES[0];
    const tileAtlas = this._getBiomeAtlas(biome);
    const localPlayer = engine.player;

    ctx.fillStyle = biome.palette.bg;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    const shakeX = camera.shake > 0 ? (Math.random() - 0.5) * camera.shake * 2 : 0;
    const shakeY = camera.shake > 0 ? (Math.random() - 0.5) * camera.shake * 2 : 0;
    const camX = Math.round(camera.x + shakeX);
    const camY = Math.round(camera.y + shakeY);

    ctx.save();
    ctx.translate(-camX, -camY);

    const c0 = Math.max(0, Math.floor(camX / TILE_SIZE));
    const c1 = Math.min(level.cols - 1, Math.ceil((camX + VIEW_W) / TILE_SIZE));
    const r0 = Math.max(0, Math.floor(camY / TILE_SIZE));
    const r1 = Math.min(level.rows - 1, Math.ceil((camY + VIEW_H) / TILE_SIZE));

    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const cell = level.grid[r][c];
        const x = c * TILE_SIZE;
        const y = r * TILE_SIZE;

        if (
          cell === CELL.BUSH || cell === CELL.EAGLE_CORE || cell === CELL.BARREL ||
          cell === CELL.CRATE || cell === CELL.LOW_COVER || cell === CELL.BOOKSHELF
        ) {
          const base = tileAtlas[level.floorUnder[r][c]] || tileAtlas[CELL.STONE_FLOOR];
          ctx.drawImage(base, x, y);
        }
        if (cell !== CELL.BUSH && cell !== CELL.EAGLE_CORE) {
          const tileImg = tileAtlas[cell] || tileAtlas[CELL.STONE_FLOOR];
          ctx.drawImage(tileImg, x, y);
        }

        if (cell === CELL.LAVA && !engine.settings?.performanceMode && (engine.frame + r * 3 + c * 5) % 40 < 14) {
          ctx.fillStyle = 'rgba(253, 224, 71, 0.35)';
          ctx.fillRect(x + 8 + ((c * 7) % 12), y + 8 + ((r * 5) % 12), 5, 5);
        } else if (cell === CELL.WATER && !engine.settings?.performanceMode && (engine.frame + r * 4 + c * 3) % 46 < 14) {
          ctx.fillStyle = 'rgba(186, 230, 253, 0.32)';
          ctx.fillRect(x + 6 + ((c * 5) % 14), y + 10 + ((r * 7) % 10), 7, 2);
        }

        if (cell === CELL.BRICK && level.hpGrid[r][c] > 0 && level.hpGrid[r][c] < 95) {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
          ctx.fillRect(x + 6, y + 6, 20, 14);
        }
      }
    }

    // Trampas de suelo (pinchos cíclicos) y trampas de pared
    if (Array.isArray(level.floorTraps)) {
      for (const ft of level.floorTraps) {
        if (ft.x < camX - 24 || ft.x > camX + VIEW_W + 24 || ft.y < camY - 24 || ft.y > camY + VIEW_H + 24) continue;
        const x = Math.round(ft.x);
        const y = Math.round(ft.y);
        const active = ft.timer >= 120;
        const warn = ft.timer >= 95 && ft.timer < 120;
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(x - 11, y - 11, 22, 22);
        ctx.strokeStyle = active ? '#ef4444' : warn ? '#facc15' : '#475569';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(x - 11, y - 11, 22, 22);
        ctx.fillStyle = active ? '#e2e8f0' : warn ? '#facc15' : '#334155';
        for (const [dx, dy] of [[-5, -5], [5, -5], [-5, 5], [5, 5], [0, 0]]) {
          ctx.fillRect(x + dx - 1.5, y + dy - 1.5, active ? 4 : 2.5, active ? 4 : 2.5);
        }
      }
    }
    if (Array.isArray(level.wallTraps)) {
      for (const wt of level.wallTraps) {
        const x = Math.round(wt.x);
        const y = Math.round(wt.y);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(wt.angle);
        ctx.fillStyle = '#475569';
        ctx.fillRect(-7, -7, 14, 14);
        ctx.fillStyle = wt.timer > wt.period - 20 ? '#ef4444' : '#f97316';
        ctx.fillRect(3, -3, 5, 6);
        ctx.restore();
      }
    }

    // Manchas de sangre realistas (núcleo coagulado + charco + salpicadura direccional)
    if (Array.isArray(level.bloodStains) && level.bloodStains.length > 0) {
      for (const bs of level.bloodStains) {
        if (bs.x < camX - 24 || bs.x > camX + VIEW_W + 24 || bs.y < camY - 24 || bs.y > camY + VIEW_H + 24) continue;
        ctx.fillStyle = 'rgba(69, 10, 10, 0.78)';
        ctx.beginPath();
        ctx.ellipse(bs.x, bs.y, bs.r * 1.15, bs.r * 0.85, bs.angle || 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(127, 29, 29, 0.72)';
        ctx.beginPath();
        ctx.arc(bs.x - 1, bs.y - 1, Math.max(2, bs.r * 0.7), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(185, 28, 28, 0.65)';
        for (const dr of bs.drops || []) {
          ctx.beginPath();
          ctx.arc(bs.x + dr.dx, bs.y + dr.dy, dr.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Raíles metálicos de las cámaras móviles horizontales y verticales
    for (const e of engine.enemies) {
      if (e.kind === ENEMY_KIND.CAM_RAIL_H && typeof e.railMin === 'number') {
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(e.railMin, e.y);
        ctx.lineTo(e.railMax, e.y);
        ctx.stroke();
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(e.railMin - 3, e.y - 3, 6, 6);
        ctx.fillRect(e.railMax - 3, e.y - 3, 6, 6);
      } else if (e.kind === ENEMY_KIND.CAM_RAIL_V && typeof e.railMin === 'number') {
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(e.x, e.railMin);
        ctx.lineTo(e.x, e.railMax);
        ctx.stroke();
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(e.x - 3, e.railMin - 3, 6, 6);
        ctx.fillRect(e.x - 3, e.railMax - 3, 6, 6);
      }
    }

    if (!level.missionType || level.missionType === 'DESTROY_EAGLE') {
      this._drawEagleCore(ctx, level.eagleCore, engine.frame);
    }

    // Objetivos principales alternativos de campaña (Reactores y Máquina Enigma)
    for (const mt of level.missionTargets || []) {
      const mx = Math.round(mt.x);
      const my = Math.round(mt.y);
      if (mt.kind === 'GENERATOR') {
        if (mt.completed) {
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(mx - 14, my - 14, 28, 28);
          ctx.fillStyle = '#475569';
          ctx.fillRect(mx - 9, my - 6, 7, 6);
          ctx.fillRect(mx + 2, my + 1, 8, 5);
          continue;
        }
        const pulse = 0.65 + Math.sin(engine.frame * 0.16) * 0.35;
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(mx - 14, my - 14, 28, 28);
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(mx - 14, my - 14, 28, 28);
        ctx.fillStyle = `rgba(56, 189, 248, ${pulse})`;
        ctx.beginPath();
        ctx.arc(mx, my, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#090d16';
        ctx.fillRect(mx - 13, my - 21, 26, 4);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(mx - 13, my - 21, Math.round(26 * Math.max(0, mt.hp / (mt.maxHp || 260))), 4);
        ctx.font = 'bold 8px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#fde047';
        ctx.fillText('⚡ REACTOR', mx, my - 24);
      } else if (mt.kind === 'ENIGMA' && !mt.completed) {
        ctx.fillStyle = '#451a03';
        ctx.fillRect(mx - 15, my - 11, 30, 22);
        ctx.strokeStyle = '#eab308';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(mx - 15, my - 11, 30, 22);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(mx - 8, my - 6, 16, 12);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(mx - 6, my - 4, 12, 4);
        const nearEnigma = localPlayer && Math.hypot(localPlayer.x - mt.x, localPlayer.y - mt.y) < 48;
        ctx.font = 'bold 8px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
        ctx.fillRect(mx - 54, my - 26, 108, 12);
        ctx.fillStyle = nearEnigma ? '#4ade80' : '#fde047';
        ctx.fillText(nearEnigma ? '[E] ROBAR ENIGMA' : '📟 MÁQUINA ENIGMA', mx, my - 17);
      }
    }

    // Huellas de sangre dinámicas al caminar
    for (const fp of engine.footprints || []) {
      const a = Math.min(0.7, fp.life / 300);
      ctx.save();
      ctx.translate(Math.round(fp.x), Math.round(fp.y));
      ctx.rotate(fp.angle || 0);
      ctx.fillStyle = `rgba(153, 27, 27, ${a})`;
      ctx.fillRect(-2, -3, 3, 2);
      ctx.fillRect(1, 1, 3, 2);
      ctx.restore();
    }

    // Cráteres de explosión y casquillos de bala
    for (const cr of engine.craters || []) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
      ctx.beginPath();
      ctx.arc(cr.x, cr.y, cr.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#eab308';
    for (const cs of engine.casings || []) {
      ctx.fillRect(Math.round(cs.x), Math.round(cs.y), 2, 1);
    }

    // Rejillas de ventilación (claramente visibles + prompt [E])
    for (const v of level.vents || []) {
      const nearV = v === engine.nearbyVent;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(Math.round(v.x - 9), Math.round(v.y - 9), 18, 18);
      ctx.strokeStyle = nearV ? '#22d3ee' : '#94a3b8';
      ctx.lineWidth = nearV ? 2 : 1.2;
      ctx.strokeRect(Math.round(v.x - 9), Math.round(v.y - 9), 18, 18);
      ctx.fillStyle = '#334155';
      for (let ly = -5; ly <= 5; ly += 3) {
        ctx.fillRect(Math.round(v.x - 6), Math.round(v.y + ly), 12, 1.5);
      }
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(Math.round(v.x + 4), Math.round(v.y - 7), 3, 3);
      if (nearV) {
        ctx.font = 'bold 8px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.fillRect(v.x - 42, v.y - 23, 84, 12);
        ctx.fillStyle = '#22d3ee';
        ctx.fillText('[E] CONDUCTO', v.x, v.y - 14);
      }
    }

    // Cuerpos visibles de enemigos abatidos
    for (const bd of engine.bodies || []) {
      if (bd.hidden) continue;
      ctx.save();
      ctx.translate(Math.round(bd.x), Math.round(bd.y));
      ctx.rotate(bd.angle || 0);
      ctx.fillStyle = bd.isOfficer && !bd.disguiseTaken ? '#b91c1c' : '#475569';
      ctx.fillRect(-8, -5, 16, 10);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(4, -3, 5, 6);
      ctx.restore();
    }

    // Iluminación dinámica visible de antorchas encendidas (romperlas oscurece la zona)
    if (!engine.settings?.performanceMode) {
      for (const pr of level.props) {
        if (pr.type !== 'TORCH' || pr.hp <= 0) continue;
        if (pr.x < camX - 150 || pr.x > camX + VIEW_W + 150 || pr.y < camY - 150 || pr.y > camY + VIEW_H + 150) continue;
        const flick = 115 + Math.sin(engine.frame * 0.22 + pr.c) * 8;
        const grad = ctx.createRadialGradient(pr.x, pr.y, 6, pr.x, pr.y, flick);
        grad.addColorStop(0, 'rgba(251, 146, 60, 0.24)');
        grad.addColorStop(0.6, 'rgba(245, 158, 11, 0.08)');
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(pr.x, pr.y, flick, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Mobiliario, decoración y objetos interactivos
    for (const pr of level.props) {
      if (pr.hp <= 0) continue;
      if (pr.x < camX - 40 || pr.x > camX + VIEW_W + 40 || pr.y < camY - 40 || pr.y > camY + VIEW_H + 40) continue;
      const someoneHiding = engine.players.some((op) => op.hiddenInPropId === pr.id);
      const localHidingHere = Boolean(localPlayer && localPlayer.hiddenInPropId === pr.id);
      this._drawProp(ctx, pr, pr === engine.nearbyProp || localHidingHere, someoneHiding, engine.frame);
    }

    // Interruptores de puerta
    for (const sw of level.switches) {
      this._drawSwitch(ctx, sw, sw === engine.nearbySwitch, engine.frame);
    }

    if (engine.nearbyDoor && !engine.nearbyDoor.open) {
      const d = engine.nearbyDoor;
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.fillRect(d.x - 74, d.y - 24, 148, 13);
      ctx.fillStyle = engine.keycards > 0 ? '#22d3ee' : '#f87171';
      ctx.fillText(
        engine.keycards > 0 ? '[E] ABRIR CON TARJETA' : '🔒 LIMPIA SECTOR O INTERRUPTOR',
        d.x,
        d.y - 15
      );
    }

    for (const box of level.lootContainers) {
      this._drawLootContainer(ctx, box, box === engine.nearbyLoot, engine.frame);
    }

    // Objectius secundaris opcionals
    for (const obj of level.objectives || []) {
      if (obj.completed) continue;
      const ox = Math.round(obj.x);
      const oy = Math.round(obj.y);
      ctx.save();
      ctx.fillStyle = obj.kind === 'RADIO_ANTENNA' ? '#38bdf8' : obj.kind === 'PRISONER' ? '#4ade80' : '#facc15';
      ctx.beginPath();
      ctx.arc(ox, oy, 8 + Math.sin(engine.frame * 0.12) * 1.5, 0, Math.PI * 2);
      ctx.globalAlpha = 0.25;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.font = '12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(obj.kind === 'RADIO_ANTENNA' ? '📡' : obj.kind === 'PRISONER' ? '🧑‍✈️' : '🗂️', ox, oy + 4);
      ctx.restore();
    }

    for (const pk of level.pickups) {
      this._drawPickup(ctx, pk, engine.frame);
    }

    // Dianas de impacto inminente de Mortero
    if (Array.isArray(level.mortarStrikes)) {
      for (const ms of level.mortarStrikes) {
        this._drawMortarStrike(ctx, ms, engine.frame);
      }
    }

    // Conos de visión y láseres
    for (const e of engine.enemies) {
      if (e.kind === ENEMY_KIND.LASER) {
        this._drawLaserBarrier(ctx, e, engine.frame);
      } else if (e.empTimer <= 0 && e.visionPoly && e.visionPoly.length >= 3) {
        this._drawVisionCone(ctx, e, Boolean(engine.settings?.performanceMode));
      }
    }

    const perf = Boolean(engine.settings?.performanceMode);
    if (!perf) {
      for (const ai of engine.afterimages) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
        ctx.beginPath();
        ctx.arc(ai.x, ai.y, 9, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Patitos de goma señuelo parlantes
    if (Array.isArray(engine.decoys)) {
      for (const d of engine.decoys) {
        this._drawDecoyDuck(ctx, d, engine.frame);
      }
    }

    for (const g of engine.thrownGadgets) {
      this._drawThrownGadget(ctx, g, engine.frame);
    }

    for (const a of engine.allies || []) {
      const ax = Math.round(a.x);
      const ay = Math.round(a.y);
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(a.facing || 0);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(-7, -7, 14, 14);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(3, -2, 6, 4);
      ctx.restore();
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#86efac';
      ctx.fillText('🧑‍✈️ ALIADO', ax, ay - 13);
    }

    const multiSquad = engine.players.length > 1;
    const isRace = Boolean(level.isRaceArena);
    const isFfa = isRace && engine.raceTeamMode === 'ffa';
    for (const op of engine.players) {
      if (op.hiddenInPropId) continue;
      // Niebla de guerra en Versus: ocultar rivales fuera de rango visual salvo si acaban de disparar
      const isRival = isFfa ? (localPlayer && op !== localPlayer) : (localPlayer && op !== localPlayer && op.team !== localPlayer.team);
      if (isRace && isRival) {
        const distToLocal = Math.hypot(op.x - localPlayer.x, op.y - localPlayer.y);
        if (distToLocal > 235 && !(op.lastShotRevealTimer > 0)) continue;
      }
      this._drawOperative(
        ctx,
        op,
        op === localPlayer,
        multiSquad || isRace,
        op === engine.nearbyDownedAlly,
        engine.frame,
        isRace,
        isFfa
      );
    }

    for (const e of engine.enemies) {
      if (e.kind === ENEMY_KIND.LASER) continue;
      this._drawEnemy(ctx, e, engine.frame);
    }

    // Vegetación del bioma que camufla
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if (level.grid[r][c] === CELL.BUSH) {
          this._drawBushCanopy(ctx, c * TILE_SIZE, r * TILE_SIZE, biome);
        }
      }
    }

    // Nubes tóxicas del Soldado Químico
    if (Array.isArray(level.gasClouds)) {
      for (const gc of level.gasClouds) {
        const fade = Math.min(1, (gc.life || 120) / 90);
        const grad = ctx.createRadialGradient(gc.x, gc.y, 6, gc.x, gc.y, gc.r);
        grad.addColorStop(0, `rgba(132, 204, 22, ${0.52 * fade})`);
        grad.addColorStop(0.65, `rgba(77, 124, 15, ${0.38 * fade})`);
        grad.addColorStop(1, 'rgba(54, 83, 20, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(gc.x, gc.y, gc.r, 0, Math.PI * 2);
        ctx.fill();

        // Burbujas tóxicas animadas
        ctx.fillStyle = `rgba(190, 242, 100, ${0.55 * fade})`;
        for (let b = 0; b < 4; b++) {
          const ang = engine.frame * 0.04 + b * 1.57;
          const dist = ((engine.frame * 0.4 + b * 13) % (gc.r * 0.72));
          ctx.beginPath();
          ctx.arc(gc.x + Math.cos(ang) * dist, gc.y + Math.sin(ang) * dist, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    for (const sm of level.smokes) {
      const fade = Math.min(1, sm.life / 90);
      const grad = ctx.createRadialGradient(sm.x, sm.y, 8, sm.x, sm.y, sm.r);
      grad.addColorStop(0, `rgba(203, 213, 225, ${0.72 * fade})`);
      grad.addColorStop(0.7, `rgba(148, 163, 184, ${0.52 * fade})`);
      grad.addColorStop(1, 'rgba(100, 116, 139, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sm.x, sm.y, sm.r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const tr of engine.tracers) {
      ctx.strokeStyle = tr.color;
      ctx.globalAlpha = Math.min(1, tr.life / 5);
      ctx.lineWidth = tr.color === '#38bdf8' || tr.color === '#67e8f9' ? 2.4 : 2;
      ctx.beginPath();
      ctx.moveTo(tr.x1, tr.y1);
      ctx.lineTo(tr.x2, tr.y2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    for (const b of engine.bullets) {
      if (b.type === 'flame') {
        const age = b.age ?? (b.maxLife ? 1 - b.life / b.maxLife : 0.4);
        const rad = 3.5 + age * 9;
        ctx.fillStyle = age < 0.35 ? '#fef08a' : age < 0.7 ? '#f97316' : 'rgba(220, 38, 38, 0.7)';
        ctx.beginPath();
        ctx.arc(b.x, b.y, rad, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.type === 'rocket') {
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(Math.atan2(b.vy, b.vx));
        ctx.fillStyle = '#a3e635';
        ctx.fillRect(-5, -2.5, 10, 5);
        ctx.fillStyle = '#f97316';
        ctx.fillRect(-9, -2, 4, 4);
        ctx.restore();
      } else if (b.type === 'tesla') {
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(b.x, b.y, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#e0f2fe';
        ctx.fillRect(Math.round(b.x) - 1.5, Math.round(b.y) - 1.5, 3, 3);
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(Math.round(b.x) - 2, Math.round(b.y) - 2, 4, 4);
      }
    }

    for (const sw of engine.shockwaves) {
      const t = sw.life / sw.maxLife;
      ctx.strokeStyle = sw.color;
      ctx.globalAlpha = Math.max(0, 1 - t);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.maxR * t, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    for (const pt of engine.particles) {
      ctx.fillStyle = pt.color;
      ctx.fillRect(Math.round(pt.x), Math.round(pt.y), pt.size, pt.size);
    }

    // Arco visual del tajo de cuchillo (V)
    for (const sa of engine.slashArcs || []) {
      const a = sa.life / sa.maxLife;
      ctx.save();
      ctx.strokeStyle = `rgba(226, 232, 240, ${a})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(sa.x, sa.y, 24, sa.angle - 0.85, sa.angle + 0.85);
      ctx.stroke();
      ctx.restore();
    }

    // Pings tácticos de equipo (Z)
    for (const pg of engine.pings || []) {
      const pulse = 8 + Math.sin(engine.frame * 0.25) * 4;
      ctx.save();
      ctx.strokeStyle = pg.color || '#facc15';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pg.x, pg.y, pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = pg.color || '#facc15';
      ctx.fillText(`📍 ${pg.by}`, Math.round(pg.x), Math.round(pg.y) - 14);
      ctx.restore();
    }

    // Mira circular 360° o puntero libre de ratón
    if (localPlayer && !localPlayer.downed && !localPlayer.hiddenInPropId && engine.state === GAME_STATE.PLAYING) {
      const activeItem = engine.getActiveSlotItem
        ? engine.getActiveSlotItem(localPlayer)
        : (localPlayer.hotbar && localPlayer.hotbar[localPlayer.activeSlot]);
      const def = activeItem?.kind === 'gadget'
        ? GADGETS[activeItem.id]
        : WEAPONS[activeItem?.id || 'PISTOL_S'];
      const isMouseMode = engine.settings?.controlScheme === 'wasd_mouse';
      this._drawAimReticle(ctx, localPlayer, activeItem, { adjustable: Boolean(def?.adjustableAim), isMouseMode }, engine.frame);
    }

    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'center';
    for (const ft of engine.floatingTexts) {
      ctx.fillStyle = '#000000';
      ctx.fillText(ft.text, Math.round(ft.x) + 1, Math.round(ft.y) + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, Math.round(ft.x), Math.round(ft.y));
    }

    ctx.restore();

    // Bocadillos de diálogo cómico en espacio de pantalla para lectura nítida
    this._drawSpeechBubbles(ctx, engine, camX, camY);

    // Efecto climático sutil del bioma
    if (engine.settings?.weatherEnabled !== false && !engine.settings?.performanceMode) {
      this._drawWeather(ctx, biome, engine.frame);
    }
    this._drawScreenOverlays(ctx, engine);
    this._drawMinimap(ctx, engine);
  }

  _drawAimReticle(ctx, p, activeItem, aimProfile, frame) {
    const offX = typeof p.aimOffX === 'number' ? p.aimOffX : Math.cos(p.aimAngle) * 90;
    const offY = typeof p.aimOffY === 'number' ? p.aimOffY : Math.sin(p.aimAngle) * 90;
    const orbitR = Math.hypot(offX, offY);
    const rx = p.x + offX;
    const ry = p.y + offY;
    const isGadget = activeItem && activeItem.kind === 'gadget';
    const isAdjustable = Boolean(aimProfile && aimProfile.adjustable);
    const mainCol = isGadget ? '#38bdf8' : '#facc15';

    // Órbita circular visible alrededor del jugador (en modo circular A/D + W/S)
    ctx.save();
    if (!aimProfile?.isMouseMode) {
      ctx.strokeStyle = isGadget ? 'rgba(56, 189, 248, 0.14)' : 'rgba(250, 204, 21, 0.14)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, orbitR, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Línea punteada suave desde el cañón hasta la mira 360°
    ctx.strokeStyle = isGadget ? 'rgba(56, 189, 248, 0.36)' : 'rgba(250, 204, 21, 0.36)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(p.x + Math.cos(p.aimAngle) * 14, p.y + Math.sin(p.aimAngle) * 14);
    ctx.lineTo(rx, ry);
    ctx.stroke();
    ctx.setLineDash([]);

    // Retícula circular + cruceta táctica
    const pulse = 7 + Math.sin(frame * 0.14) * 0.8;
    ctx.strokeStyle = mainCol;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(rx, ry, pulse, 0, Math.PI * 2);
    ctx.stroke();

    if (isAdjustable) {
      // Anillo exterior sutil indicando que W/S ajusta el radio de mira
      ctx.strokeStyle = isGadget ? 'rgba(56, 189, 248, 0.45)' : 'rgba(250, 204, 21, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(rx, ry, pulse + 3.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.moveTo(rx - pulse - 3, ry);
    ctx.lineTo(rx - 3, ry);
    ctx.moveTo(rx + 3, ry);
    ctx.lineTo(rx + pulse + 3, ry);
    ctx.moveTo(rx, ry - pulse - 3);
    ctx.lineTo(rx, ry - 3);
    ctx.moveTo(rx, ry + 3);
    ctx.lineTo(rx, ry + pulse + 3);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(Math.round(rx) - 1, Math.round(ry) - 1, 2, 2);
    ctx.restore();
  }

  _drawMortarStrike(ctx, ms, frame) {
    const maxF = ms.maxFuse || 75;
    const ratio = Math.max(0, Math.min(1, ms.fuse / maxF));
    const blink = (frame >> 2) % 2 === 0;

    ctx.save();
    ctx.fillStyle = blink ? 'rgba(239, 68, 68, 0.22)' : 'rgba(239, 68, 68, 0.10)';
    ctx.beginPath();
    ctx.arc(ms.x, ms.y, ms.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = blink ? '#ef4444' : '#fca5a5';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(ms.x, ms.y, ms.r, 0, Math.PI * 2);
    ctx.stroke();

    // Anillo interior contrayéndose hacia el impacto
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(ms.x, ms.y, Math.max(4, ms.r * (1 - ratio)), 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(ms.x - 8, ms.y);
    ctx.lineTo(ms.x + 8, ms.y);
    ctx.moveTo(ms.x, ms.y - 8);
    ctx.lineTo(ms.x, ms.y + 8);
    ctx.stroke();
    ctx.restore();
  }

  _drawDecoyDuck(ctx, d, frame) {
    const x = Math.round(d.x);
    const y = Math.round(d.y + Math.sin(frame * 0.25) * 1.5);
    const ringR = 10 + ((frame * 0.9) % 26);

    ctx.save();
    ctx.strokeStyle = `rgba(250, 204, 21, ${Math.max(0, 1 - ringR / 36) * 0.7})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, ringR, 0, Math.PI * 2);
    ctx.stroke();

    // Cuerpo del patito de goma
    ctx.fillStyle = '#facc15';
    ctx.fillRect(x - 6, y - 2, 11, 7);
    ctx.fillRect(x - 2, y - 7, 7, 6);
    ctx.fillStyle = '#f97316';
    ctx.fillRect(x + 5, y - 5, 4, 3);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(x + 2, y - 6, 2, 2);
    ctx.restore();
  }

  _wrapBubbleLines(text, maxChars = 34) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    const lines = [];
    let current = '';
    for (const w of words) {
      if (!current) {
        current = w;
      } else if (current.length + 1 + w.length <= maxChars) {
        current += ' ' + w;
      } else {
        lines.push(current);
        current = w;
      }
    }
    if (current) lines.push(current);
    return lines.slice(0, 3);
  }

  _drawSpeechBubbles(ctx, engine, camX, camY) {
    if (!Array.isArray(engine.speechBubbles) || engine.speechBubbles.length === 0) return;

    ctx.save();
    ctx.font = 'bold 8.5px monospace';
    ctx.textAlign = 'center';

    for (const b of engine.speechBubbles) {
      const anchorX = b.x - camX;
      const anchorY = b.y - camY - 22;
      if (anchorX < -80 || anchorX > VIEW_W + 80 || anchorY < -40 || anchorY > VIEW_H + 40) continue;

      const lines = this._wrapBubbleLines(b.text, 35);
      if (lines.length === 0) continue;

      let maxW = 60;
      for (const ln of lines) {
        const m = ctx.measureText(ln).width;
        if (m > maxW) maxW = m;
      }

      const padX = 8;
      const lineH = 11;
      const boxW = Math.round(maxW + padX * 2);
      const boxH = lines.length * lineH + 8;

      const bx = Math.max(6, Math.min(VIEW_W - boxW - 6, Math.round(anchorX - boxW / 2)));
      const by = Math.max(6, Math.min(VIEW_H - boxH - 12, Math.round(anchorY - boxH - 6)));
      const tailX = Math.max(bx + 8, Math.min(bx + boxW - 8, Math.round(anchorX)));

      const isPlayer = b.style === 'player';
      const fade = b.life < 20 ? Math.max(0.2, b.life / 20) : 1;
      ctx.globalAlpha = fade;

      ctx.fillStyle = isPlayer ? 'rgba(6, 44, 29, 0.94)' : 'rgba(15, 23, 42, 0.94)';
      ctx.strokeStyle = isPlayer ? '#4ade80' : '#facc15';
      ctx.lineWidth = 1.4;

      ctx.fillRect(bx, by, boxW, boxH);
      ctx.strokeRect(bx, by, boxW, boxH);

      // Colita de cómic apuntando al personaje
      ctx.beginPath();
      ctx.moveTo(tailX - 4, by + boxH);
      ctx.lineTo(tailX, by + boxH + 5);
      ctx.lineTo(tailX + 4, by + boxH);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isPlayer ? '#dcfce7' : '#fef9c3';
      for (let i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], bx + boxW / 2, by + 11 + i * lineH);
      }
    }

    ctx.globalAlpha = 1;
    ctx.restore();
  }

  _drawProp(ctx, pr, isNearby, someoneHiding, frame) {
    const x = Math.round(pr.x);
    const y = Math.round(pr.y);

    switch (pr.type) {
      case 'WARDROBE':
        // Armario de roble donde esconderse y salir con [E]
        ctx.fillStyle = '#451a03';
        ctx.fillRect(x - 11, y - 10, 22, 20);
        ctx.fillStyle = '#78350f';
        ctx.fillRect(x - 9, y - 8, 8, 16);
        ctx.fillRect(x + 1, y - 8, 8, 16);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(x - 2, y - 1, 1, 3);
        ctx.fillRect(x + 1, y - 1, 1, 3);
        if (someoneHiding) {
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1.8;
          ctx.strokeRect(x - 12, y - 11, 24, 22);
        }
        break;

      case 'DESK':
        ctx.fillStyle = '#5c3515';
        ctx.fillRect(x - 12, y - 8, 24, 16);
        ctx.fillStyle = '#78471e';
        ctx.fillRect(x - 10, y - 6, 20, 12);
        if (!pr.used) {
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(x - 6, y - 3, 7, 6);
          ctx.fillStyle = '#facc15';
          ctx.fillRect(x + 4, y - 4, 4, 4);
        }
        break;

      case 'RADIO':
        ctx.fillStyle = '#334155';
        ctx.fillRect(x - 11, y - 9, 22, 18);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(x - 8, y - 6, 10, 8);
        ctx.fillStyle = pr.used ? '#64748b' : (frame >> 3) % 2 === 0 ? '#4ade80' : '#facc15';
        ctx.fillRect(x + 4, y - 5, 4, 4);
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + 7, y - 9);
        ctx.lineTo(x + 10, y - 16);
        ctx.stroke();
        break;

      case 'BREAKER':
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(x - 8, y - 9, 16, 18);
        ctx.strokeStyle = pr.used ? '#475569' : '#38bdf8';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x - 8, y - 9, 16, 18);
        ctx.fillStyle = pr.used ? '#475569' : '#facc15';
        ctx.fillRect(x - 2, y - 4, 4, 8);
        break;

      case 'PLANT':
        ctx.fillStyle = '#9a3412';
        ctx.beginPath();
        ctx.arc(x, y + 2, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#15803d';
        ctx.beginPath();
        ctx.arc(x - 4, y - 2, 5, 0, Math.PI * 2);
        ctx.arc(x + 4, y - 2, 5, 0, Math.PI * 2);
        ctx.arc(x, y - 5, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#4ade80';
        ctx.fillRect(x - 2, y - 5, 3, 3);
        break;

      case 'TABLE':
        ctx.fillStyle = '#5c3515';
        ctx.fillRect(x - 13, y - 9, 26, 18);
        ctx.fillStyle = '#854d27';
        ctx.fillRect(x - 11, y - 7, 22, 14);
        break;

      case 'BUNK':
        ctx.fillStyle = '#475569';
        ctx.fillRect(x - 12, y - 8, 24, 16);
        ctx.fillStyle = '#365314';
        ctx.fillRect(x - 10, y - 6, 15, 12);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(x + 5, y - 5, 5, 10);
        break;

      case 'STATUE':
        ctx.fillStyle = '#475569';
        ctx.fillRect(x - 10, y - 10, 20, 20);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(x - 7, y - 7, 14, 14);
        ctx.fillStyle = pr.used ? '#64748b' : '#cbd5e1';
        ctx.beginPath();
        ctx.arc(x, y - 1, 5, 0, Math.PI * 2);
        ctx.fill();
        break;

      case 'ARCHIVE':
        ctx.fillStyle = '#475569';
        ctx.fillRect(x - 9, y - 10, 18, 20);
        ctx.fillStyle = '#64748b';
        ctx.fillRect(x - 7, y - 8, 14, 7);
        ctx.fillRect(x - 7, y + 1, 14, 7);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(x - 2, y - 5, 4, 2);
        ctx.fillRect(x - 2, y + 4, 4, 2);
        break;

      case 'CLOCK':
        ctx.fillStyle = '#451a03';
        ctx.fillRect(x - 7, y - 12, 14, 24);
        ctx.fillStyle = '#fef3c7';
        ctx.beginPath();
        ctx.arc(x, y - 5, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#facc15';
        ctx.fillRect(x - 1, y + 2, 2, 7);
        break;

      case 'ARMOR_RACK':
        ctx.fillStyle = '#334155';
        ctx.fillRect(x - 10, y - 9, 20, 18);
        ctx.fillStyle = '#60a5fa';
        ctx.fillRect(x - 6, y - 7, 12, 13);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(x - 3, y - 4, 6, 4);
        break;

      case 'COMPUTER':
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(x - 11, y - 8, 22, 16);
        ctx.fillStyle = pr.used ? '#334155' : (frame >> 3) % 2 === 0 ? '#22d3ee' : '#38bdf8';
        ctx.fillRect(x - 8, y - 6, 16, 9);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(x - 6, y + 4, 12, 3);
        break;

      case 'AMMO_PALLET':
        ctx.fillStyle = '#78350f';
        ctx.fillRect(x - 11, y - 9, 22, 18);
        ctx.fillStyle = '#3f6212';
        ctx.fillRect(x - 9, y - 7, 8, 14);
        ctx.fillRect(x + 1, y - 7, 8, 14);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(x - 7, y - 2, 4, 4);
        ctx.fillRect(x + 3, y - 2, 4, 4);
        break;

      case 'MED_CABINET':
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(x - 9, y - 9, 18, 18);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(x - 5, y - 1.5, 10, 3);
        ctx.fillRect(x - 1.5, y - 5, 3, 10);
        break;

      case 'TORCH':
        ctx.fillStyle = '#475569';
        ctx.beginPath();
        ctx.arc(x, y, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = (frame >> 2) % 2 === 0 ? '#f97316' : '#facc15';
        ctx.beginPath();
        ctx.arc(x, y - 1, 4, 0, Math.PI * 2);
        ctx.fill();
        break;

      case 'OIL_DRUM':
        ctx.fillStyle = '#18181b';
        ctx.beginPath();
        ctx.arc(x, y, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f97316';
        ctx.fillRect(x - 6, y - 2, 12, 4);
        break;

      case 'FERN':
        ctx.fillStyle = '#78350f';
        ctx.fillRect(x - 4, y + 1, 8, 6);
        ctx.fillStyle = '#166534';
        ctx.beginPath();
        ctx.arc(x - 5, y - 2, 5, 0, Math.PI * 2);
        ctx.arc(x + 5, y - 2, 5, 0, Math.PI * 2);
        ctx.arc(x, y - 6, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#4ade80';
        ctx.fillRect(x - 5, y - 4, 3, 2);
        ctx.fillRect(x + 2, y - 4, 3, 2);
        break;

      case 'CYPRESS':
        ctx.fillStyle = '#78350f';
        ctx.beginPath();
        ctx.arc(x, y + 3, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#064e3b';
        ctx.beginPath();
        ctx.arc(x, y - 2, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#10b981';
        ctx.beginPath();
        ctx.arc(x - 2, y - 4, 4, 0, Math.PI * 2);
        ctx.fill();
        break;

      case 'FOUNTAIN':
        ctx.fillStyle = '#475569';
        ctx.beginPath();
        ctx.arc(x, y, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0284c7';
        ctx.beginPath();
        ctx.arc(x, y, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = (frame >> 2) % 2 === 0 ? '#bae6fd' : '#38bdf8';
        ctx.beginPath();
        ctx.arc(x, y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        break;

      case 'CHAIR':
        ctx.fillStyle = '#78350f';
        ctx.fillRect(x - 5, y - 5, 10, 10);
        ctx.fillStyle = '#92400e';
        ctx.fillRect(x - 5, y - 7, 10, 3);
        break;
    }

    if (isNearby) {
      const label = someoneHiding
        ? '[E] SALIR DEL ARMARIO'
        : PROP_TYPES[pr.type]?.prompt || '[E] INTERACTUAR';
      if (label) {
        ctx.font = 'bold 8px monospace';
        ctx.textAlign = 'center';
        const w = Math.max(102, label.length * 5.5);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
        ctx.fillRect(x - w / 2, y - 24, w, 12);
        ctx.fillStyle = someoneHiding ? '#facc15' : '#38bdf8';
        ctx.fillText(label, x, y - 15);
      }
    }
  }

  _drawWeather(ctx, biome, frame) {
    ctx.fillStyle = biome.weatherColor || 'rgba(255,255,255,0.3)';
    const count = biome.weather === 'snow' ? 38 : biome.weather === 'sand' ? 34 : 20;
    for (let i = 0; i < count; i++) {
      let wx;
      let wy;
      if (biome.weather === 'sand') {
        wx = ((i * 73 + frame * 3.8) % (VIEW_W + 20)) - 10;
        wy = (i * 47 + Math.sin(frame * 0.04 + i) * 14 + VIEW_H) % VIEW_H;
        ctx.fillRect(wx, wy, 5, 1.5);
      } else if (biome.weather === 'snow') {
        wx = (i * 61 + Math.sin(frame * 0.02 + i) * 18 + VIEW_W) % VIEW_W;
        wy = (i * 53 + frame * 1.1) % VIEW_H;
        ctx.fillRect(wx, wy, 2.2, 2.2);
      } else {
        wx = (i * 83 + Math.sin(frame * 0.03 + i) * 24 + VIEW_W) % VIEW_W;
        wy = (i * 59 + frame * 0.55) % VIEW_H;
        ctx.fillRect(wx, wy, 2, 2);
      }
    }
  }

  _drawSwitch(ctx, sw, isNearby, frame) {
    const x = Math.round(sw.x);
    const y = Math.round(sw.y);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(x - 8, y - 8, 16, 16);
    ctx.strokeStyle = sw.used ? '#22c55e' : '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x - 8, y - 8, 16, 16);
    ctx.fillStyle = sw.used ? '#22c55e' : (frame >> 3) % 2 === 0 ? '#facc15' : '#ef4444';
    ctx.fillRect(x - 3, y - 3, 6, 6);

    if (isNearby && !sw.used) {
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.fillRect(x - 58, y - 22, 116, 12);
      ctx.fillStyle = '#38bdf8';
      ctx.fillText(sw.isLaserSwitch ? '[E] DESACTIVAR LÁSER' : '[E] ABRIR PUERTA SECTOR', x, y - 13);
    }
  }

  _drawPickup(ctx, pk, frame) {
    const def = PICKUP_TYPES[pk.type] || PICKUP_TYPES.AMMO;
    const x = Math.round(pk.x);
    const y = Math.round(pk.y + Math.sin(frame * 0.12 + pk.id) * 2);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.fillRect(x - 8, y - 8, 16, 16);
    ctx.strokeStyle = def.color;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x - 8, y - 8, 16, 16);

    ctx.fillStyle = def.color;
    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(def.glyph, x, y + 3);
  }

  _drawLaserBarrier(ctx, e, frame) {
    ctx.fillStyle = '#334155';
    ctx.fillRect(Math.round(e.x) - 5, Math.round(e.y) - 5, 10, 10);
    ctx.fillStyle = e.empTimer > 0 ? '#38bdf8' : '#ef4444';
    ctx.fillRect(Math.round(e.x) - 2, Math.round(e.y) - 2, 4, 4);

    if (e.empTimer <= 0 && typeof e.x2 === 'number') {
      ctx.strokeStyle = (frame >> 2) % 2 === 0 ? 'rgba(239, 68, 68, 0.88)' : 'rgba(248, 113, 113, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(e.x, e.y);
      ctx.lineTo(e.x2, e.y2);
      ctx.stroke();
    }
  }

  _drawVisionCone(ctx, e, perfMode = false) {
    const poly = e.visionPoly;
    const isAlert = e.aiState === 'ALERT' || e.suspicion >= 0.85;
    const isSusp = !isAlert && (e.aiState === 'SUSPICIOUS' || e.suspicion > 0.2);

    if (perfMode) {
      ctx.fillStyle = isAlert
        ? 'rgba(239, 68, 68, 0.24)'
        : isSusp
          ? 'rgba(250, 204, 21, 0.22)'
          : e.kind === ENEMY_KIND.CAM_360
            ? 'rgba(168, 85, 247, 0.16)'
            : CAMERA_KINDS.has(e.kind) || e.kind === ENEMY_KIND.TURRET
              ? 'rgba(56, 189, 248, 0.16)'
              : 'rgba(254, 249, 195, 0.13)';
    } else {
      const grad = ctx.createRadialGradient(e.x, e.y, 6, e.x, e.y, e.viewRange);
      if (isAlert) {
        grad.addColorStop(0, 'rgba(239, 68, 68, 0.42)');
        grad.addColorStop(1, 'rgba(239, 68, 68, 0.03)');
      } else if (isSusp) {
        grad.addColorStop(0, 'rgba(250, 204, 21, 0.36)');
        grad.addColorStop(1, 'rgba(250, 204, 21, 0.03)');
      } else if (e.kind === ENEMY_KIND.CAM_360) {
        grad.addColorStop(0, 'rgba(168, 85, 247, 0.28)');
        grad.addColorStop(1, 'rgba(168, 85, 247, 0.03)');
      } else if (CAMERA_KINDS.has(e.kind) || e.kind === ENEMY_KIND.TURRET) {
        grad.addColorStop(0, 'rgba(56, 189, 248, 0.26)');
        grad.addColorStop(1, 'rgba(56, 189, 248, 0.02)');
      } else if (e.kind === ENEMY_KIND.WATCHTOWER) {
        grad.addColorStop(0, 'rgba(253, 224, 71, 0.30)');
        grad.addColorStop(1, 'rgba(253, 224, 71, 0.02)');
      } else {
        grad.addColorStop(0, 'rgba(254, 249, 195, 0.20)');
        grad.addColorStop(1, 'rgba(254, 249, 195, 0.02)');
      }
      ctx.fillStyle = grad;
    }
    ctx.beginPath();
    ctx.moveTo(poly[0].x, poly[0].y);
    for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
    ctx.closePath();
    ctx.fill();

    if ((e.kind === ENEMY_KIND.TURRET || e.kind === ENEMY_KIND.SNIPER) && poly.length > 2) {
      const mid = poly[Math.floor(poly.length / 2)];
      ctx.strokeStyle =
        e.aimTimer > 0
          ? 'rgba(239, 68, 68, 0.95)'
          : isAlert
            ? 'rgba(239, 68, 68, 0.7)'
            : 'rgba(248, 113, 113, 0.35)';
      ctx.lineWidth = e.aimTimer > 0 ? 1.8 : 1;
      ctx.beginPath();
      ctx.moveTo(e.x, e.y);
      ctx.lineTo(mid.x, mid.y);
      ctx.stroke();
    }
  }

  _drawEagleCore(ctx, core, frame) {
    const x = core.x - TILE_SIZE;
    const y = core.y - TILE_SIZE;

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(x + 2, y + 2, 60, 60);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 4, y + 4, 56, 56);

    if (!core.alive) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(x + 10, y + 10, 44, 44);
      return;
    }

    const pulse = 0.55 + Math.sin(frame * 0.12) * 0.25;
    ctx.fillStyle = `rgba(239, 68, 68, ${pulse})`;
    ctx.beginPath();
    ctx.arc(core.x, core.y, 20, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#facc15';
    ctx.fillRect(core.x - 22, core.y - 8, 44, 7);
    ctx.fillRect(core.x - 16, core.y - 1, 32, 5);
    ctx.fillRect(core.x - 7, core.y - 14, 14, 24);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(core.x - 4, core.y - 18, 8, 6);

    const pct = core.hp / core.maxHp;
    ctx.fillStyle = '#090d16';
    ctx.fillRect(x + 6, y - 9, 52, 6);
    ctx.fillStyle = pct > 0.5 ? '#facc15' : pct > 0.25 ? '#f97316' : '#ef4444';
    ctx.fillRect(x + 7, y - 8, Math.round(50 * pct), 4);
  }

  _drawLootContainer(ctx, box, isNearby, frame) {
    const def = LOOT_TYPES[box.typeKey] || LOOT_TYPES.CHEST_ORDNANCE;
    const x = Math.round(box.x) - 12;
    const y = Math.round(box.y) - 10;

    if (def.kind === 'locker') {
      ctx.fillStyle = box.opened ? '#334155' : '#1e3a5f';
      ctx.fillRect(x, y, 24, 20);
      ctx.strokeStyle = box.opened ? '#475569' : def.color;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y, 24, 20);
      ctx.fillStyle = box.opened ? '#64748b' : '#f8fafc';
      ctx.fillRect(x + 10, y + 4, 4, 12);
    } else if (def.kind === 'relic') {
      ctx.fillStyle = box.opened ? '#334155' : '#3b0764';
      ctx.fillRect(x + 1, y + 1, 22, 18);
      ctx.strokeStyle = box.opened ? '#475569' : '#e879f9';
      ctx.lineWidth = 1.8;
      ctx.strokeRect(x + 1, y + 1, 22, 18);
      ctx.fillStyle = box.opened ? '#64748b' : '#fdf4ff';
      ctx.fillRect(x + 9, y + 7, 6, 6);
    } else {
      ctx.fillStyle = box.opened ? '#3f3f46' : '#422006';
      ctx.fillRect(x, y + 2, 24, 16);
      ctx.fillStyle = box.opened ? '#52525b' : def.color;
      ctx.fillRect(x + 2, y + 8, 20, 3);
      ctx.fillRect(x + 10, y + 6, 4, 7);
    }

    if (!box.opened && (frame >> 4) % 2 === 0) {
      ctx.fillStyle = def.color;
      ctx.fillRect(box.x - 2, y - 4, 4, 2);
    }

    if (isNearby && !box.opened) {
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.fillRect(box.x - 60, y - 18, 120, 12);
      ctx.fillStyle = def.color;
      ctx.fillText(def.kind === 'relic' ? '[E] ADQUIRIR HABILIDAD' : '[E] ABRIR SUMINISTRO', box.x, y - 9);
    }
  }

  _drawOperative(ctx, p, isLocal, showTags, showRevivePrompt, frame, isRace = false, isFfa = false) {
    const x = Math.round(p.x);
    const y = Math.round(p.y);

    ctx.save();
    ctx.translate(x, y);

    if (p.cloaked) ctx.globalAlpha = 0.48;

    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.arc(0, 3, 10, 0, Math.PI * 2);
    ctx.fill();

    if (p.downed) {
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 12 + Math.sin(frame * 0.15) * 2, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(-7, -6, 14, 12);
      ctx.fillStyle = p.color;
      ctx.fillRect(-4, -4, 8, 8);
      ctx.restore();

      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = p.respawnTimer > 0 ? '#38bdf8' : '#fca5a5';
      ctx.fillText(
        p.respawnTimer > 0
          ? `⏳ ${p.name} (${(p.respawnTimer / 60).toFixed(1)}s)`
          : showRevivePrompt ? `[E] REANIMAR A ${p.name}` : `➕ ${p.name} HERIDO`,
        x,
        y - 16
      );
      return;
    }

    if (p.invulnTimer > 0 && (frame >> 2) % 2 === 0) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (p.inBush || p.cloaked) {
      ctx.strokeStyle = p.cloaked ? '#2dd4bf' : '#4ade80';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (p.slowTimer > 0) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, 13, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.rotate(p.aimAngle);

    const skin = OPERATIVE_SKINS[p.skin] || OPERATIVE_SKINS.COMMANDO;
    ctx.fillStyle = skin.trim || '#2b3a22';
    ctx.fillRect(-7, -8, 14, 16);
    ctx.fillStyle = skin.coat || p.color || '#4ade80';
    ctx.fillRect(-5, -7, 10, 14);

    const rec = Math.round(p.recoilOffset || 0);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(4 - rec, 1, 13, 4);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(14 - rec, 2, 4, 2);

    ctx.fillStyle = skin.visor || '#fcd34d';
    ctx.fillRect(-4, -4, 8, 8);
    ctx.fillStyle = skin.helmet || (isLocal ? '#14532d' : '#1e293b');
    ctx.fillRect(-5, -5, 7, 9);

    if (p.skin === 'MEDIC_SPEC') {
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(-3, -1, 4, 2);
      ctx.fillRect(-2, -2, 2, 4);
    } else if (p.skin === 'NIGHT_OPS' || p.skin === 'CYBER') {
      ctx.fillStyle = skin.visor;
      ctx.fillRect(1, -3, 2, 2);
      ctx.fillRect(1, 1, 2, 2);
    }

    ctx.restore();

    if (showTags) {
      const teamLabel = isFfa ? '[FFA] ' : isRace ? `[${p.team || 'A'}] ` : '';
      const label = `${teamLabel}${p.name}`;
      const tagColor = isFfa ? (p.color || '#facc15') : isRace ? (p.team === 'B' ? '#f87171' : '#60a5fa') : p.color;
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      const tw = Math.max(48, label.length * 5.2 + 10);
      ctx.fillStyle = 'rgba(0,0,0,0.72)';
      ctx.fillRect(x - tw * 0.5, y - 24, tw, 10);
      ctx.fillStyle = tagColor;
      ctx.fillText(label, x, y - 16);
    }

    if (p.reloadTimer > 0) {
      const maxR = p.reloadMax || 60;
      const prog = Math.max(0, Math.min(1, 1 - p.reloadTimer / maxR));
      ctx.fillStyle = 'rgba(0,0,0,0.82)';
      ctx.fillRect(x - 14, y + 13, 28, 5);
      // Zona dorada de Recarga Activa (38%-68%)
      ctx.fillStyle = 'rgba(250, 204, 21, 0.55)';
      ctx.fillRect(x - 13 + Math.round(26 * 0.38), y + 14, Math.round(26 * 0.3), 3);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(x - 13 + Math.round(26 * prog) - 1, y + 13, 2, 5);
    }
  }

  _drawEnemy(ctx, e, frame) {
    const x = Math.round(e.x);
    const y = Math.round(e.y);

    ctx.save();
    ctx.translate(x, y);

    if (e.kind === ENEMY_KIND.CAM_360) {
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = e.empTimer > 0 ? '#38bdf8' : e.domeActive === false ? '#f59e0b' : '#a855f7';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = e.empTimer > 0 ? '#38bdf8' : e.domeActive === false ? '#fbbf24' : '#e879f9';
      ctx.beginPath();
      ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (e.kind === ENEMY_KIND.CAM_ROT360) {
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.rotate(e.facing);
      ctx.fillStyle = '#475569';
      ctx.fillRect(-4, -4, 12, 8);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(6, -2, 3, 4);
      ctx.restore();
    } else if (e.kind === ENEMY_KIND.CAM_RAIL_H || e.kind === ENEMY_KIND.CAM_RAIL_V) {
      ctx.fillStyle = '#475569';
      ctx.fillRect(-7, -7, 14, 14);
      ctx.rotate(e.facing);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-5, -4, 12, 8);
      ctx.fillStyle = e.empTimer > 0 ? '#38bdf8' : e.suspicion > 0.3 ? '#ef4444' : '#38bdf8';
      ctx.fillRect(5, -2, 4, 4);
      ctx.restore();
    } else if (e.kind === ENEMY_KIND.CAMERA) {
      ctx.rotate(e.facing);
      ctx.fillStyle = '#334155';
      ctx.fillRect(-6, -5, 13, 10);
      ctx.fillStyle = e.empTimer > 0 ? '#38bdf8' : e.suspicion > 0.3 ? '#ef4444' : '#22c55e';
      ctx.fillRect(5, -2, 4, 4);
      ctx.restore();
    } else if (e.kind === ENEMY_KIND.TURRET) {
      ctx.fillStyle = '#334155';
      ctx.fillRect(-13, -13, 26, 26);
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 2;
      ctx.strokeRect(-12, -12, 24, 24);
      ctx.rotate(e.facing);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-7, -7, 14, 14);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(5, -5, 13, 3);
      ctx.fillRect(5, 2, 13, 3);
      ctx.restore();
    } else if (e.kind === ENEMY_KIND.GUARD_TURRET) {
      // Torreta tripulada con sacos terreros + soldado artillero
      ctx.fillStyle = '#57533b';
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.rotate(e.facing);
      ctx.fillStyle = '#3f6212';
      ctx.fillRect(-9, -7, 11, 14);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-7, -4, 7, 8);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(2, -2.5, 16, 5);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(14, -1.5, 4, 3);
      ctx.restore();
    } else if (e.kind === ENEMY_KIND.TESLA_TURRET) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-12, -12, 24, 24);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.strokeRect(-11, -11, 22, 22);
      ctx.rotate(e.facing);
      ctx.fillStyle = '#0284c7';
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(4, -2, 12, 4);
      ctx.restore();
    } else if (e.kind === ENEMY_KIND.FLAME_TURRET) {
      ctx.fillStyle = '#450a0a';
      ctx.fillRect(-12, -12, 24, 24);
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 2;
      ctx.strokeRect(-11, -11, 22, 22);
      ctx.rotate(e.facing);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(-7, -6, 12, 12);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(4, -3, 13, 6);
      ctx.restore();
    } else if (e.kind === ENEMY_KIND.MISSILE_TURRET) {
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(-14, -14, 28, 28);
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.strokeRect(-13, -13, 26, 26);
      ctx.rotate(e.facing);
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(-8, -8, 16, 16);
      ctx.fillStyle = '#a3e635';
      ctx.fillRect(4, -7, 13, 4);
      ctx.fillRect(4, 3, 13, 4);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(-2, -2, 4, 4);
      ctx.restore();
    } else if (e.kind === ENEMY_KIND.WATCHTOWER) {
      ctx.fillStyle = '#422006';
      ctx.fillRect(-16, -16, 32, 32);
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2;
      ctx.strokeRect(-15, -15, 30, 30);
      ctx.fillStyle = '#27272a';
      ctx.fillRect(-11, -11, 22, 22);
      ctx.rotate(e.facing);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(6, -4, 7, 8);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(6, 1, 14, 3);
      ctx.restore();
    } else if (e.kind === ENEMY_KIND.MG_NEST) {
      ctx.rotate(e.facing);
      ctx.fillStyle = '#57533b';
      ctx.beginPath();
      ctx.arc(2, 0, 14, -Math.PI * 0.65, Math.PI * 0.65);
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#757050';
      ctx.stroke();
      ctx.fillStyle = '#374151';
      ctx.fillRect(-7, -6, 11, 12);
      ctx.fillStyle = '#111827';
      ctx.fillRect(3, -2, 16, 4);
      ctx.restore();
    } else if (
      e.kind === ENEMY_KIND.DRONE || e.kind === ENEMY_KIND.FLAME_DRONE ||
      e.kind === ENEMY_KIND.TESLA_DRONE || e.kind === ENEMY_KIND.KAMIKAZE_DRONE
    ) {
      const hover = Math.sin(frame * 0.2 + x) * 2;
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.arc(0, 6, 8, 0, Math.PI * 2);
      ctx.fill();

      ctx.translate(0, hover);
      ctx.fillStyle =
        e.kind === ENEMY_KIND.FLAME_DRONE ? '#9a3412' :
        e.kind === ENEMY_KIND.TESLA_DRONE ? '#0369a1' :
        e.kind === ENEMY_KIND.KAMIKAZE_DRONE ? ((frame >> 2) % 2 === 0 ? '#dc2626' : '#7f1d1d') :
        '#475569';
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = e.kind === ENEMY_KIND.TESLA_DRONE ? '#38bdf8' : '#cbd5e1';
      ctx.lineWidth = 1.5;
      const a = frame * 0.45;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * -11, Math.sin(a) * -11);
      ctx.lineTo(Math.cos(a) * 11, Math.sin(a) * 11);
      ctx.stroke();
      ctx.fillStyle = e.empTimer > 0 ? '#38bdf8' : e.aiState === 'ALERT' ? '#ef4444' : '#facc15';
      ctx.fillRect(-2, -2, 4, 4);
      ctx.restore();
    } else if (e.kind === ENEMY_KIND.DOG || e.kind === ENEMY_KIND.ARMORED_DOG || e.kind === ENEMY_KIND.CYBER_DOG) {
      ctx.rotate(e.facing);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(-8, -4, 16, 8);
      ctx.fillStyle =
        e.kind === ENEMY_KIND.ARMORED_DOG ? '#64748b' :
        e.kind === ENEMY_KIND.CYBER_DOG ? '#1e293b' : '#78350f';
      ctx.fillRect(-9, -4, 15, 8);
      ctx.fillStyle = e.kind === ENEMY_KIND.CYBER_DOG ? '#38bdf8' : e.kind === ENEMY_KIND.ARMORED_DOG ? '#cbd5e1' : '#1c1917';
      ctx.fillRect(-5, -3, 8, 6);
      ctx.fillStyle = e.kind === ENEMY_KIND.CYBER_DOG ? '#334155' : '#92400e';
      ctx.fillRect(5, -3, 6, 6);
      ctx.fillStyle = e.kind === ENEMY_KIND.CYBER_DOG ? '#67e8f9' : '#1c1917';
      ctx.fillRect(4, -5, 3, 2);
      ctx.fillRect(4, 3, 3, 2);
      ctx.restore();
    } else if (e.kind === ENEMY_KIND.BOSS) {
      const bv = e.bossVariant || { color: '#ef4444', title: 'COMANDANTE' };
      ctx.strokeStyle = bv.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 17 + Math.sin(frame * 0.14) * 1.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.rotate(e.facing);
      ctx.fillStyle = '#090d16';
      ctx.fillRect(-11, -11, 22, 22);
      ctx.fillStyle = bv.color;
      ctx.fillRect(-9, -9, 18, 18);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(6, 1, 16, 5);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(-6, -6, 11, 12);
      ctx.restore();
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#facc15';
      ctx.fillText(`👑 ${bv.title}`, x, y - 24);
    } else {
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath();
      ctx.arc(0, 3, e.radius || 10, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(e.facing);

      // Mochilas especiales según clase
      if (e.kind === ENEMY_KIND.FLAMER) {
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(-11, -6, 5, 12);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(-10, -2, 3, 4);
      } else if (e.kind === ENEMY_KIND.CHEMIST) {
        ctx.fillStyle = '#84cc16';
        ctx.fillRect(-11, -6, 5, 12);
        ctx.fillStyle = '#ecfccb';
        ctx.fillRect(-10, -3, 3, 6);
      } else if (e.kind === ENEMY_KIND.ENGINEER) {
        ctx.fillStyle = '#475569';
        ctx.fillRect(-11, -5, 5, 10);
        ctx.fillStyle = (frame >> 3) % 2 === 0 ? '#38bdf8' : '#facc15';
        ctx.fillRect(-12, -7, 2, 2);
      } else if (e.kind === ENEMY_KIND.TESLA_TROOPER) {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(-6, -11, 5, 3);
        ctx.fillRect(-6, 8, 5, 3);
      }

      const coatColors = {
        PATROL: '#4b5563',
        OFFICER: '#18181b',
        FLAMER: '#7c2d12',
        BAZOOKA: '#3f6212',
        SNIPER: '#14532d',
        GRENADIER: '#57534e',
        ELITE: '#450a0a',
        HEAVY: '#1e293b',
        MEDIC: '#e2e8f0',
        CHEMIST: '#ca8a04',
        TESLA_TROOPER: '#1e3a8a',
        MORTAR: '#365314',
        ASSASSIN: '#09090b',
        ENGINEER: '#b45309',
      };
      ctx.fillStyle = coatColors[e.kind] || '#4b5563';
      ctx.fillRect(-7, -8, 14, 16);

      // Armas específicas por clase
      if (e.kind === ENEMY_KIND.BAZOOKA) {
        ctx.fillStyle = '#65a30d';
        ctx.fillRect(-11, 3, 27, 4);
        ctx.fillStyle = '#d9f99d';
        ctx.fillRect(14, 2, 3, 6);
      } else if (e.kind === ENEMY_KIND.MORTAR) {
        ctx.fillStyle = '#334155';
        ctx.fillRect(-6, 3, 20, 6);
        ctx.fillStyle = '#f97316';
        ctx.fillRect(11, 3, 3, 6);
      } else if (e.kind === ENEMY_KIND.FLAMER) {
        ctx.fillStyle = '#334155';
        ctx.fillRect(4, 1, 13, 4);
        ctx.fillStyle = '#f97316';
        ctx.fillRect(16, 1, 3, 4);
      } else if (e.kind === ENEMY_KIND.TESLA_TROOPER) {
        ctx.fillStyle = '#475569';
        ctx.fillRect(4, 1, 13, 4);
        ctx.fillStyle = '#67e8f9';
        ctx.fillRect(15, 0, 4, 6);
      } else if (e.kind === ENEMY_KIND.SNIPER || e.kind === ENEMY_KIND.ASSASSIN) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(4, 2, 18, 2);
      } else {
        ctx.fillStyle = '#111827';
        ctx.fillRect(4, 2, 12, 3);
      }

      // Cascos y distintivos
      if (e.kind === ENEMY_KIND.OFFICER) {
        ctx.fillStyle = '#09090b';
        ctx.fillRect(-5, -5, 9, 10);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(2, -4, 3, 8);
      } else if (e.kind === ENEMY_KIND.ELITE) {
        ctx.fillStyle = '#1f2937';
        ctx.fillRect(-5, -5, 9, 10);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(1, -3, 3, 6);
      } else if (e.kind === ENEMY_KIND.MEDIC) {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(-5, -5, 9, 10);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(-2, -1, 5, 2);
        ctx.fillRect(0, -3, 2, 6);
      } else if (e.kind === ENEMY_KIND.CHEMIST) {
        ctx.fillStyle = '#facc15';
        ctx.fillRect(-5, -5, 9, 10);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(1, -4, 3, 8);
      } else if (e.kind === ENEMY_KIND.ASSASSIN) {
        ctx.fillStyle = '#18181b';
        ctx.fillRect(-5, -5, 9, 10);
        ctx.fillStyle = '#4ade80';
        ctx.fillRect(2, -4, 3, 2);
        ctx.fillRect(2, 2, 3, 2);
      } else if (e.kind === ENEMY_KIND.TESLA_TROOPER) {
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(-5, -5, 9, 10);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(1, -3, 3, 6);
      } else if (e.kind === ENEMY_KIND.ENGINEER) {
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(-5, -5, 9, 10);
      } else {
        ctx.fillStyle = e.kind === ENEMY_KIND.HEAVY ? '#0f172a' : '#374151';
        ctx.fillRect(-5, -5, 9, 10);
      }

      if (e.kind === ENEMY_KIND.HEAVY) {
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(8, -10, 4, 20);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(9, -3, 2, 6);
      }

      ctx.restore();

      if (e.kind === ENEMY_KIND.BAZOOKA && e.aimTimer > 0) {
        ctx.strokeStyle = 'rgba(163, 230, 53, 0.75)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(e.facing) * 190, y + Math.sin(e.facing) * 190);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    if (e.empTimer > 0) {
      ctx.fillStyle = '#38bdf8';
      ctx.fillText('⚡PEM', x, y - 16);
    } else if (e.burnTimer > 0 && (frame >> 2) % 2 === 0) {
      ctx.fillStyle = '#fb923c';
      ctx.fillText('🔥', x, y - 16);
    } else if (e.aiState === 'ALERT' || e.suspicion >= 0.85) {
      ctx.fillStyle = '#ef4444';
      ctx.fillText('!', x, y - 16);
    } else if (e.aiState === 'SUSPICIOUS' || e.suspicion > 0.25) {
      ctx.fillStyle = '#facc15';
      ctx.fillText('?', x, y - 16);
    }

    if (e.isMissionTarget) {
      ctx.save();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(x, y, 16 + Math.sin(frame * 0.15) * 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fde047';
      ctx.fillText('🎯 MANDO', x, y - 24);
    }

    if (e.hp < e.maxHp) {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(x - 10, y + 14, 20, 3);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(x - 10, y + 14, Math.round(20 * (e.hp / e.maxHp)), 3);
    }
  }

  _drawThrownGadget(ctx, g, frame) {
    const cfg = GADGETS[g.kind] || GADGETS.FRAG;
    if (g.travelProgress >= 1) {
      ctx.strokeStyle = g.fromEnemy
        ? g.kind === 'GAS'
          ? 'rgba(132, 204, 22, 0.55)'
          : 'rgba(239, 68, 68, 0.55)'
        : g.kind === 'EMP'
          ? 'rgba(56, 189, 248, 0.35)'
          : g.kind === 'SMOKE'
            ? 'rgba(203, 213, 225, 0.35)'
            : 'rgba(249, 115, 22, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(g.x, g.y, g.fromEnemy ? (g.kind === 'GAS' ? 54 : 72) : cfg.radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = g.fromEnemy
      ? g.kind === 'GAS'
        ? '#84cc16'
        : '#ef4444'
      : g.kind === 'EMP'
        ? '#0284c7'
        : g.kind === 'SMOKE'
          ? '#94a3b8'
          : g.kind === 'C4'
            ? '#dc2626'
            : '#4d7c0f';
    ctx.fillRect(Math.round(g.x) - 4, Math.round(g.y) - 4, 8, 8);
    if ((frame >> 2) % 2 === 0) {
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(Math.round(g.x) - 1, Math.round(g.y) - 1, 2, 2);
    }
  }

  _drawBushCanopy(ctx, x, y, biome) {
    const pal = biome.palette;
    ctx.fillStyle = pal.bushMain;
    ctx.beginPath();
    ctx.arc(x + 10, y + 11, 9, 0, Math.PI * 2);
    ctx.arc(x + 22, y + 12, 8, 0, Math.PI * 2);
    ctx.arc(x + 16, y + 21, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pal.bushHi;
    ctx.fillRect(x + 8, y + 8, 4, 3);
    ctx.fillRect(x + 19, y + 10, 4, 3);
    ctx.fillRect(x + 13, y + 18, 4, 3);
  }

  _drawScreenOverlays(ctx, engine) {
    // Mutador de Oscuridad Total (solo linterna direccional)
    if (engine.settings?.darknessMutator && engine.player) {
      const lp = engine.player;
      const sx = lp.x - engine.camera.x;
      const sy = lp.y - engine.camera.y;
      ctx.save();
      const grad = ctx.createRadialGradient(sx, sy, 32, sx, sy, 165);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(2,6,23,0.93)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.restore();
    }

    // Indicador direccional de daño recibido
    for (const di of engine.damageIndicators || []) {
      const alpha = di.life / di.maxLife;
      ctx.save();
      ctx.translate(VIEW_W / 2, VIEW_H / 2);
      ctx.rotate(di.angle);
      ctx.fillStyle = `rgba(239, 68, 68, ${alpha * 0.65})`;
      ctx.fillRect(110, -24, 14, 48);
      ctx.restore();
    }

    if (engine.player?.inCover) {
      ctx.fillStyle = 'rgba(30, 58, 138, 0.85)';
      ctx.fillRect(10, VIEW_H - 48, 96, 15);
      ctx.fillStyle = '#93c5fd';
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('🛡️ EN COBERTURA', 58, VIEW_H - 38);
    }

    if (engine.player?.disguised) {
      ctx.fillStyle = 'rgba(180, 83, 9, 0.88)';
      ctx.fillRect(10, VIEW_H - 28, 128, 16);
      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('🧥 DISFRAZ OFICIAL ACTIVO', 74, VIEW_H - 17);
    }

    if (engine.globalAlert === ALERT_STATE.ALARM || engine.missileLockWarning) {
      const alpha = 0.08 + Math.abs(Math.sin(engine.frame * 0.14)) * 0.16;
      ctx.strokeStyle = engine.missileLockWarning ? `rgba(249, 115, 22, ${alpha * 3})` : `rgba(239, 68, 68, ${alpha * 2.4})`;
      ctx.lineWidth = engine.missileLockWarning ? 14 : 12;
      ctx.strokeRect(0, 0, VIEW_W, VIEW_H);
    }

    if (engine.missileLockWarning) {
      ctx.fillStyle = 'rgba(154, 52, 18, 0.9)';
      ctx.fillRect(VIEW_W / 2 - 115, VIEW_H - 32, 230, 18);
      ctx.fillStyle = '#fed7aa';
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('🚀 ¡MISIL DIRIGIDO FIJADO!', VIEW_W / 2, VIEW_H - 20);
    }

    if (engine.extractionActive) {
      const sec = (engine.extractionTimer / 60).toFixed(1);
      ctx.fillStyle = 'rgba(180, 83, 9, 0.92)';
      ctx.fillRect(VIEW_W / 2 - 140, 8, 280, 20);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(VIEW_W / 2 - 140, 8, 280, 20);
      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`🚨 EXTRACCIÓN AL SUR: ${sec}s`, VIEW_W / 2, 21);
    } else if (engine.activeBoss) {
      const b = engine.activeBoss;
      const pct = Math.max(0, Math.min(1, b.hp / b.maxHp));
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.fillRect(VIEW_W / 2 - 130, 8, 260, 22);
      ctx.strokeStyle = b.bossVariant?.color || '#ef4444';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(VIEW_W / 2 - 130, 8, 260, 22);
      ctx.fillStyle = '#334155';
      ctx.fillRect(VIEW_W / 2 - 122, 21, 244, 5);
      ctx.fillStyle = b.bossVariant?.color || '#ef4444';
      ctx.fillRect(VIEW_W / 2 - 122, 21, Math.round(244 * pct), 5);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`👑 ${b.bossVariant?.title || 'COMANDANTE'} (${Math.ceil(b.hp)}/${Math.ceil(b.maxHp)})`, VIEW_W / 2, 18);
    }

    if (engine.eagleAlertBanner && engine.eagleAlertBanner.timer > 0) {
      const blink = (engine.frame >> 3) % 2 === 0;
      ctx.fillStyle = blink ? 'rgba(185, 28, 28, 0.92)' : 'rgba(127, 29, 29, 0.92)';
      ctx.fillRect(VIEW_W / 2 - 175, 10, 350, 22);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(VIEW_W / 2 - 175, 10, 350, 22);
      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(engine.eagleAlertBanner.text, VIEW_W / 2, 24);
    }

    const obj = engine.getObjective?.();
    const p = engine.player;
    if (obj && p) {
      const sx = obj.x - engine.camera.x;
      const sy = obj.y - engine.camera.y;
      if (sx < 16 || sx > VIEW_W - 16 || sy < 16 || sy > VIEW_H - 16) {
        const cy = Math.max(24, Math.min(VIEW_H - 24, sy));
        const maxRight = cy < 138 ? VIEW_W - 140 : VIEW_W - 38;
        const cx = Math.max(38, Math.min(maxRight, sx));
        const distMeters = Math.round(Math.hypot(obj.x - p.x, obj.y - p.y) / 16);
        const icon =
          obj.type === 'door' ? '🚪' :
          obj.type === 'extract' ? '🚁' :
          obj.type === 'generator' ? '⚡' :
          obj.type === 'enigma' ? '📟' :
          obj.type === 'command' ? '🎯' : '🦅';
        ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
        ctx.fillRect(cx - 34, cy - 9, 68, 16);
        ctx.strokeStyle = obj.type === 'door' ? '#38bdf8' : obj.type === 'extract' ? '#4ade80' : '#facc15';
        ctx.lineWidth = 1;
        ctx.strokeRect(cx - 34, cy - 9, 68, 16);
        ctx.fillStyle = obj.type === 'door' ? '#7dd3fc' : obj.type === 'extract' ? '#86efac' : '#facc15';
        ctx.font = 'bold 8px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${icon} ${distMeters}m`, cx, cy + 2);
      }
    }
  }

  _drawMinimap(ctx, engine) {
    const scale = Math.min(2.1, 114 / engine.level.rows);
    const mw = Math.round(engine.level.cols * scale);
    const mh = Math.round(engine.level.rows * scale);
    const ox = VIEW_W - mw - 10;
    const oy = 10;

    ctx.fillStyle = 'rgba(9, 13, 22, 0.86)';
    ctx.fillRect(ox - 3, oy - 3, mw + 6, mh + 6);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(ox - 3, oy - 3, mw + 6, mh + 6);

    for (let r = 0; r < engine.level.rows; r++) {
      for (let c = 0; c < engine.level.cols; c++) {
        const cell = engine.level.grid[r][c];
        if (cell === CELL.STEEL) ctx.fillStyle = '#334155';
        else if (cell === CELL.BRICK) ctx.fillStyle = '#b9412c';
        else if (cell === CELL.LAVA) ctx.fillStyle = '#ea580c';
        else if (cell === CELL.WATER) ctx.fillStyle = '#0284c7';
        else if (cell === CELL.BRIDGE) ctx.fillStyle = '#a16207';
        else if (cell === CELL.DOOR) ctx.fillStyle = '#eab308';
        else if (cell === CELL.BUSH) ctx.fillStyle = '#15803d';
        else if (cell === CELL.STONE_FLOOR || cell === CELL.CASTLE_FLOOR || cell === CELL.RED_CARPET) {
          ctx.fillStyle = '#0f172a';
        } else continue;
        ctx.fillRect(ox + c * scale, oy + r * scale, Math.max(1, scale), Math.max(1, scale));
      }
    }

    ctx.fillStyle = '#facc15';
    for (const box of engine.level.lootContainers) {
      if (box.opened) continue;
      ctx.fillRect(
        ox + (box.x / TILE_SIZE) * scale - 1,
        oy + (box.y / TILE_SIZE) * scale - 1,
        2.2,
        2.2
      );
    }

    for (const sw of engine.level.switches) {
      if (sw.used) continue;
      ctx.fillStyle = sw.isLaserSwitch ? '#e879f9' : '#38bdf8';
      ctx.fillRect(
        ox + (sw.x / TILE_SIZE) * scale - 1,
        oy + (sw.y / TILE_SIZE) * scale - 1,
        2.6,
        2.6
      );
    }

    ctx.fillStyle = '#4ade80';
    for (const obj of engine.level.objectives || []) {
      if (obj.completed) continue;
      ctx.fillRect(ox + (obj.x / TILE_SIZE) * scale - 1.5, oy + (obj.y / TILE_SIZE) * scale - 1.5, 3, 3);
    }

    ctx.fillStyle = '#22d3ee';
    for (const v of engine.level.vents || []) {
      ctx.fillRect(ox + (v.x / TILE_SIZE) * scale - 1.2, oy + (v.y / TILE_SIZE) * scale - 1.2, 2.4, 2.4);
    }

    const pRef = engine.player;
    for (const e of engine.enemies) {
      if (
        engine.level.mapRevealed ||
        (pRef && Math.hypot(e.x - pRef.x, e.y - pRef.y) < 280) ||
        e.aiState === 'ALERT' ||
        e.isBoss ||
        e.isMissionTarget
      ) {
        const isCam = e.kind?.startsWith('CAM') || e.kind === 'LASER';
        const isTur = e.kind?.includes('TURRET') || e.kind === 'WATCHTOWER' || e.kind === 'MG_NEST';
        ctx.fillStyle = (e.isBoss || e.isMissionTarget) ? '#facc15' : isCam ? '#22d3ee' : isTur ? '#fb923c' : '#ef4444';
        const sz = (e.isBoss || e.isMissionTarget) ? 3.8 : 2.2;
        ctx.fillRect(
          ox + (e.x / TILE_SIZE) * scale - sz * 0.5,
          oy + (e.y / TILE_SIZE) * scale - sz * 0.5,
          sz,
          sz
        );
      }
    }

    if (engine.level.eagleCore.alive) {
      ctx.fillStyle = '#fde047';
      ctx.fillRect(
        ox + (engine.level.eagleCore.x / TILE_SIZE) * scale - 2,
        oy + (engine.level.eagleCore.y / TILE_SIZE) * scale - 2,
        4,
        4
      );
    }
    for (const mt of engine.level.missionTargets || []) {
      if (mt.completed) continue;
      ctx.fillStyle = mt.kind === 'GENERATOR' ? '#38bdf8' : '#fde047';
      ctx.fillRect(
        ox + (mt.x / TILE_SIZE) * scale - 2,
        oy + (mt.y / TILE_SIZE) * scale - 2,
        4,
        4
      );
    }

    if (engine.extractionActive) {
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(
        ox + (engine.level.playerSpawn.x / TILE_SIZE) * scale - 3,
        oy + (engine.level.playerSpawn.y / TILE_SIZE) * scale - 3,
        6,
        6
      );
    }

    const isRace = Boolean(engine.level.isRaceArena);
    const isFfa = isRace && engine.raceTeamMode === 'ffa';
    for (const op of engine.players) {
      const isRival = isFfa ? (pRef && op !== pRef) : (pRef && op !== pRef && op.team !== pRef.team);
      if (isRace && isRival) {
        if (Math.hypot(op.x - pRef.x, op.y - pRef.y) > 235 && !(op.lastShotRevealTimer > 0)) continue;
      }
      ctx.fillStyle = op.downed ? '#ef4444' : op.color || '#4ade80';
      ctx.fillRect(
        ox + (op.x / TILE_SIZE) * scale - 1.5,
        oy + (op.y / TILE_SIZE) * scale - 1.5,
        3,
        3
      );
    }
  }
}

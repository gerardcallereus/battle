import {
  ALERT_STATE,
  BIOMES,
  CAMERA_KINDS,
  CELL,
  ENEMY_KIND,
  GADGETS,
  LOOT_TYPES,
  PICKUP_TYPES,
  PROP_TYPES,
  TILE_SIZE,
  VIEW_H,
  VIEW_W,
} from './config.js';
import { GAME_STATE } from './engine.js';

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

    // Sòl exterior del bioma (neu, sorra, jungla, bosc, roca, terra)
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

    // Passadissos del laberint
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

    // Sòl d'habitacions interiors
    atlas[CELL.CASTLE_FLOOR] = make((g) => {
      g.fillStyle = pal.roomA;
      g.fillRect(0, 0, 32, 32);
      g.fillStyle = pal.roomB;
      g.fillRect(1, 1, 30, 30);
      g.fillStyle = pal.roomAccent;
      g.fillRect(2, 2, 12, 12);
      g.fillRect(18, 18, 12, 12);
    });

    // Catifa cerimonial
    atlas[CELL.RED_CARPET] = make((g) => {
      g.fillStyle = pal.carpetMain;
      g.fillRect(0, 0, 32, 32);
      g.fillStyle = pal.carpetTrim;
      g.fillRect(2, 0, 2, 32);
      g.fillRect(28, 0, 2, 32);
    });

    // Mur indestructible adaptat al bioma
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

    // Mur destructible esquerdat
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

    // Prestatgeria de biblioteca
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

    // Caixa de fusta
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

    // Sacs terrers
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

    // Runa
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

        if (cell === CELL.BRICK && level.hpGrid[r][c] > 0 && level.hpGrid[r][c] < 95) {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
          ctx.fillRect(x + 6, y + 6, 20, 14);
        }
      }
    }

    // Rails metàl·lics de les càmeres mòbils horitzontals i verticals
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

    this._drawEagleCore(ctx, level.eagleCore, engine.frame);

    // Mobiliari, decoració i objectes interactius (armaris, escriptoris, ràdios, plantes, estàtues...)
    for (const pr of level.props) {
      if (pr.hp <= 0) continue;
      if (pr.x < camX - 40 || pr.x > camX + VIEW_W + 40 || pr.y < camY - 40 || pr.y > camY + VIEW_H + 40) continue;
      const someoneHiding = engine.players.some((op) => op.hiddenInPropId === pr.id);
      this._drawProp(ctx, pr, pr === engine.nearbyProp, someoneHiding, engine.frame);
    }

    // Interruptors de porta
    for (const sw of level.switches) {
      this._drawSwitch(ctx, sw, sw === engine.nearbySwitch, engine.frame);
    }

    if (engine.nearbyDoor && !engine.nearbyDoor.open) {
      const d = engine.nearbyDoor;
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.fillRect(d.x - 68, d.y - 24, 136, 13);
      ctx.fillStyle = engine.keycards > 0 ? '#22d3ee' : '#f87171';
      ctx.fillText(
        engine.keycards > 0 ? '[E] OBRIR AMB TARGETA' : '🔒 NETEJA SECTOR O INTERRUPTOR',
        d.x,
        d.y - 15
      );
    }

    for (const box of level.lootContainers) {
      this._drawLootContainer(ctx, box, box === engine.nearbyLoot, engine.frame);
    }

    for (const pk of level.pickups) {
      this._drawPickup(ctx, pk, engine.frame);
    }

    // Cons de visió i làsers
    for (const e of engine.enemies) {
      if (e.kind === ENEMY_KIND.LASER) {
        this._drawLaserBarrier(ctx, e, engine.frame);
      } else if (e.empTimer <= 0 && e.visionPoly && e.visionPoly.length >= 3) {
        this._drawVisionCone(ctx, e);
      }
    }

    for (const ai of engine.afterimages) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.beginPath();
      ctx.arc(ai.x, ai.y, 9, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const g of engine.thrownGadgets) {
      this._drawThrownGadget(ctx, g, engine.frame);
    }

    const multiSquad = engine.players.length > 1;
    for (const op of engine.players) {
      if (op.hiddenInPropId) continue;
      this._drawOperative(
        ctx,
        op,
        op === localPlayer,
        multiSquad,
        op === engine.nearbyDownedAlly,
        engine.frame
      );
    }

    for (const e of engine.enemies) {
      if (e.kind === ENEMY_KIND.LASER) continue;
      this._drawEnemy(ctx, e, engine.frame);
    }

    // Vegetació del bioma que camufla
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if (level.grid[r][c] === CELL.BUSH) {
          this._drawBushCanopy(ctx, c * TILE_SIZE, r * TILE_SIZE, biome);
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
      ctx.lineWidth = 2;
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

    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'center';
    for (const ft of engine.floatingTexts) {
      ctx.fillStyle = '#000000';
      ctx.fillText(ft.text, Math.round(ft.x) + 1, Math.round(ft.y) + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, Math.round(ft.x), Math.round(ft.y));
    }

    ctx.restore();

    // Efecte climàtic subtil del bioma (neu, tempesta de sorra, espores de jungla, fulles, cendra)
    this._drawWeather(ctx, biome, engine.frame);
    this._drawScreenOverlays(ctx, engine);
    this._drawMinimap(ctx, engine);
  }

  _drawProp(ctx, pr, isNearby, someoneHiding, frame) {
    const x = Math.round(pr.x);
    const y = Math.round(pr.y);

    switch (pr.type) {
      case 'WARDROBE':
        // Armari roure / taquilla on amagar-se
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
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x - 12, y - 11, 24, 22);
        }
        break;

      case 'DESK':
        // Escriptori d'oficial amb documents i llum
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
        // Consola de ràdio militar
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
        // Quadre elèctric del sector
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(x - 8, y - 9, 16, 18);
        ctx.strokeStyle = pr.used ? '#475569' : '#38bdf8';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x - 8, y - 9, 16, 18);
        ctx.fillStyle = pr.used ? '#475569' : '#facc15';
        ctx.fillRect(x - 2, y - 4, 4, 8);
        break;

      case 'PLANT':
        // Test de terracota amb planta frondosa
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
        // Llitera de caserna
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
    }

    if (isNearby) {
      const label = someoneHiding
        ? '[E] SORTIR DE L\'ARMARI'
        : PROP_TYPES[pr.type]?.prompt || '[E] INTERACTUAR';
      if (label) {
        ctx.font = 'bold 8px monospace';
        ctx.textAlign = 'center';
        const w = Math.max(96, label.length * 5.4);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
        ctx.fillRect(x - w / 2, y - 24, w, 12);
        ctx.fillStyle = '#38bdf8';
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
      ctx.fillRect(x - 56, y - 22, 112, 12);
      ctx.fillStyle = '#38bdf8';
      ctx.fillText('[E] OBRIR PORTA SECTOR', x, y - 13);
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

  _drawVisionCone(ctx, e) {
    const poly = e.visionPoly;
    const isAlert = e.aiState === 'ALERT' || e.suspicion >= 0.85;
    const isSusp = !isAlert && (e.aiState === 'SUSPICIOUS' || e.suspicion > 0.2);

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
      // Càpsula d'Habilitat Especial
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
      ctx.fillRect(box.x - 58, y - 18, 116, 12);
      ctx.fillStyle = def.color;
      ctx.fillText(def.kind === 'relic' ? '[E] ADQUIRIR HABILITAT' : '[E] OBRIR SUBMINISTRAMENT', box.x, y - 9);
    }
  }

  _drawOperative(ctx, p, isLocal, showTags, showRevivePrompt, frame) {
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
      ctx.fillStyle = '#fca5a5';
      ctx.fillText(
        showRevivePrompt ? `[E] REANIMAR A ${p.name}` : `➕ ${p.name} FERIT`,
        x,
        y - 16
      );
      return;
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

    ctx.rotate(p.aimAngle);

    // Línia guia de punteria per jugar còmodament amb teclat sense ratolí!
    if (isLocal) {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.42)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(18, 2);
      ctx.lineTo(74, 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(250, 204, 21, 0.78)';
      ctx.fillRect(74, 0.5, 3, 3);
    }

    ctx.fillStyle = '#2b3a22';
    ctx.fillRect(-7, -8, 14, 16);
    ctx.fillStyle = p.color || '#4ade80';
    ctx.fillRect(-5, -7, 10, 14);

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(4, 1, 13, 4);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(14, 2, 4, 2);

    ctx.fillStyle = '#fcd34d';
    ctx.fillRect(-4, -4, 8, 8);
    ctx.fillStyle = isLocal ? '#14532d' : '#1e293b';
    ctx.fillRect(-5, -5, 7, 9);

    ctx.restore();

    if (showTags) {
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(x - 24, y - 24, 48, 10);
      ctx.fillStyle = p.color;
      ctx.fillText(p.name, x, y - 16);
    }

    if (p.reloadTimer > 0) {
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillRect(x - 12, y + 13, 24, 4);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(x - 11, y + 14, Math.round(22 * (1 - p.reloadTimer / 90)), 2);
    }
  }

  _drawEnemy(ctx, e, frame) {
    const x = Math.round(e.x);
    const y = Math.round(e.y);

    ctx.save();
    ctx.translate(x, y);

    if (e.kind === ENEMY_KIND.CAM_360) {
      // Càmera Dom 360° omnidireccional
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
      // Càmera Far Rotatòria 360°
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.rotate(e.facing);
      ctx.fillStyle = '#475569';
      ctx.fillRect(-4, -4, 12, 8);
      ctx.fillStyle = e.empTimer > 0 ? '#38bdf8' : '#38bdf8';
      ctx.fillRect(6, -2, 3, 4);
      ctx.restore();
    } else if (e.kind === ENEMY_KIND.CAM_RAIL_H || e.kind === ENEMY_KIND.CAM_RAIL_V) {
      // Carro motoritzat sobre rail + càmera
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
    } else if (e.kind === ENEMY_KIND.DRONE) {
      const hover = Math.sin(frame * 0.2 + x) * 2;
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.arc(0, 6, 8, 0, Math.PI * 2);
      ctx.fill();

      ctx.translate(0, hover);
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.5;
      const a = frame * 0.45;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * -11, Math.sin(a) * -11);
      ctx.lineTo(Math.cos(a) * 11, Math.sin(a) * 11);
      ctx.stroke();
      ctx.fillStyle = e.empTimer > 0 ? '#38bdf8' : e.aiState === 'ALERT' ? '#ef4444' : '#facc15';
      ctx.fillRect(-2, -2, 4, 4);
      ctx.restore();
    } else if (e.kind === ENEMY_KIND.DOG) {
      ctx.rotate(e.facing);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(-8, -4, 16, 8);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(-9, -4, 15, 8);
      ctx.fillStyle = '#1c1917';
      ctx.fillRect(-5, -3, 8, 6);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(5, -3, 6, 6);
      ctx.fillStyle = '#1c1917';
      ctx.fillRect(4, -5, 3, 2);
      ctx.fillRect(4, 3, 3, 2);
      ctx.restore();
    } else {
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath();
      ctx.arc(0, 3, e.radius || 10, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(e.facing);

      if (e.kind === ENEMY_KIND.FLAMER) {
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(-11, -6, 5, 12);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(-10, -2, 3, 4);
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
      };
      ctx.fillStyle = coatColors[e.kind] || '#4b5563';
      ctx.fillRect(-7, -8, 14, 16);

      if (e.kind === ENEMY_KIND.BAZOOKA) {
        ctx.fillStyle = '#65a30d';
        ctx.fillRect(-11, 3, 27, 4);
        ctx.fillStyle = '#d9f99d';
        ctx.fillRect(14, 2, 3, 6);
      } else if (e.kind === ENEMY_KIND.FLAMER) {
        ctx.fillStyle = '#334155';
        ctx.fillRect(4, 1, 13, 4);
        ctx.fillStyle = '#f97316';
        ctx.fillRect(16, 1, 3, 4);
      } else if (e.kind === ENEMY_KIND.SNIPER) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(4, 2, 18, 2);
      } else {
        ctx.fillStyle = '#111827';
        ctx.fillRect(4, 2, 12, 3);
      }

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
        ? 'rgba(239, 68, 68, 0.55)'
        : g.kind === 'EMP'
          ? 'rgba(56, 189, 248, 0.35)'
          : g.kind === 'SMOKE'
            ? 'rgba(203, 213, 225, 0.35)'
            : 'rgba(249, 115, 22, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(g.x, g.y, g.fromEnemy ? 72 : cfg.radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = g.fromEnemy
      ? '#ef4444'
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
    if (engine.globalAlert === ALERT_STATE.ALARM) {
      const alpha = 0.08 + Math.abs(Math.sin(engine.frame * 0.1)) * 0.12;
      ctx.strokeStyle = `rgba(239, 68, 68, ${alpha * 2.4})`;
      ctx.lineWidth = 12;
      ctx.strokeRect(0, 0, VIEW_W, VIEW_H);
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
        const icon = obj.type === 'door' ? '🚪' : '🦅';
        ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
        ctx.fillRect(cx - 34, cy - 9, 68, 16);
        ctx.strokeStyle = obj.type === 'door' ? '#38bdf8' : '#facc15';
        ctx.lineWidth = 1;
        ctx.strokeRect(cx - 34, cy - 9, 68, 16);
        ctx.fillStyle = obj.type === 'door' ? '#7dd3fc' : '#facc15';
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

    ctx.fillStyle = '#38bdf8';
    for (const sw of engine.level.switches) {
      if (sw.used) continue;
      ctx.fillRect(
        ox + (sw.x / TILE_SIZE) * scale - 1,
        oy + (sw.y / TILE_SIZE) * scale - 1,
        2.4,
        2.4
      );
    }

    const pRef = engine.player;
    ctx.fillStyle = '#ef4444';
    for (const e of engine.enemies) {
      if (
        engine.level.mapRevealed ||
        (pRef && Math.hypot(e.x - pRef.x, e.y - pRef.y) < 280) ||
        e.aiState === 'ALERT'
      ) {
        ctx.fillRect(
          ox + (e.x / TILE_SIZE) * scale - 1,
          oy + (e.y / TILE_SIZE) * scale - 1,
          2.1,
          2.1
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

    for (const op of engine.players) {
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

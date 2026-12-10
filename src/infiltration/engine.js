import { sfx } from './audio.js?v=24';
import {
  ABILITIES,
  ABILITY_KEYS,
  ALERT_STATE,
  CAMERA_KINDS,
  CELL,
  COMBATANT_KINDS,
  DEFAULT_SETTINGS,
  DIFFICULTY_PROFILES,
  ENEMY_DEFS,
  ENEMY_KIND,
  GADGET_ORDER,
  GADGETS,
  GAME_MODE,
  LOOT_TYPES,
  MAX_CAMPAIGN_LEVEL,
  META_MILESTONES,
  OBJECTIVE_TYPES,
  PICKUP_TYPES,
  PROP_TYPES,
  RACE_SHOP_ITEMS,
  TILE_SIZE,
  VIEW_H,
  VIEW_W,
  WEAPON_ORDER,
  WEAPON_UPGRADES,
  WEAPONS,
} from './config.js?v=24';
import {
  pickConversationPair,
  pickEnemyIdleLine,
  pickEnemyReaction,
  pickPlayerLine,
} from './dialogue.js?v=24';
import { generateLevel, generateRaceArena } from './levelgen.js?v=24';
import {
  angleDiff,
  castVisionRay,
  computeBestOpenDirection,
  computeVisionPolygon,
  distToSegment,
  findNextGridStep,
  hasDirectLineOfSight,
  hasLineOfSightInCone,
  isCellOpaque,
  isCellSolidDrone,
  isCellSolidGround,
  isWalkSegmentClear,
} from './los.js?v=24';
import { CALLSIGNS, SQUAD_COLORS } from './network.js?v=24';

export const GAME_STATE = {
  BRIEFING: 'BRIEFING',
  PLAYING: 'PLAYING',
  PAUSED: 'PAUSED',
  RACE_SHOP: 'RACE_SHOP',
  LEVEL_CLEAR: 'LEVEL_CLEAR',
  DEFEAT: 'DEFEAT',
};

const SPAWN_OFFSETS = [
  { dx: -18, dy: 0 },
  { dx: 18, dy: 0 },
  { dx: -48, dy: -10 },
  { dx: 48, dy: -10 },
  { dx: -32, dy: 16 },
  { dx: 32, dy: 16 },
  { dx: -64, dy: 8 },
  { dx: 64, dy: 8 },
];

const PREF_DIST = {
  PATROL: 115, OFFICER: 125, HEAVY: 88, ELITE: 98, FLAMER: 54,
  BAZOOKA: 180, SNIPER: 9999, GRENADIER: 155, DOG: 0,
  MEDIC: 140, CHEMIST: 145, TESLA_TROOPER: 95, MORTAR: 205, ASSASSIN: 85, ENGINEER: 150,
};

const STATIONARY_GUN = {
  TURRET: { rate: 0.06, turn: 0.06, speed: 8.8, dmg: 12, cd: 14, spread: 0.06, color: '#f87171' },
  GUARD_TURRET: { rate: 0.065, turn: 0.065, speed: 9.2, dmg: 11, cd: 10, spread: 0.09, color: '#fbbf24' },
  TESLA_TURRET: { rate: 0.06, turn: 0.055, speed: 9.5, dmg: 13, cd: 20, spread: 0.03, color: '#38bdf8', type: 'tesla' },
  FLAME_TURRET: { rate: 0.07, turn: 0.06, speed: 4.8, dmg: 5, cd: 4, spread: 0.18, color: '#f97316', type: 'flame', life: 24 },
  MISSILE_TURRET: { rate: 0.055, turn: 0.055, speed: 3.4, dmg: 38, cd: 125, spread: 0.02, color: '#ef4444', type: 'rocket', life: 135, homing: true, blastRadius: 56 },
  WATCHTOWER: { rate: 0.05, turn: 0.05, speed: 9.2, dmg: 10, cd: 9, spread: 0.1, color: '#fde047' },
  MG_NEST: { rate: 0.07, turn: 0.07, speed: 9.5, dmg: 9, cd: 6, spread: 0.16, color: '#fca5a5' },
};

const LEVEL_CLEAR_FRAMES = 300;
const MAX_HOTBAR_SLOTS = 10;

function emptyAmmo() {
  const out = {};
  for (const id of WEAPON_ORDER) out[id] = WEAPONS[id].magSize;
  return out;
}

export class InfiltrationEngine {
  constructor(uiCallbacks) {
    this.ui = uiCallbacks;
    this.state = GAME_STATE.BRIEFING;
    this.frame = 0;
    this.localSlot = 0;
    this.isClientMode = false;

    this.keys = new Set();
    this.justPressed = new Set();
    this.mouse = {
      viewX: VIEW_W / 2, viewY: VIEW_H / 2 - 40, worldX: 0, worldY: 0,
      leftDown: false, leftJust: false, rightJust: false, active: false,
    };
    this.pendingClientActions = {
      dash: false, useJust: false, altGadgetJust: false, reload: false, interact: false,
    };

    this.netSfxQueue = [];
    this.brokenTileHistory = [];
    this._btSentIdx = 0;
    this.pendingExplosions = [];
    this.speechBubbles = [];
    this.scheduledReply = null;
    this.idleBanterTimer = 140;
    this.playerIdleLineTimer = 420;

    this.camera = { x: 0, y: 0, shake: 0 };
    this.settings = { ...DEFAULT_SETTINGS };
    this.gameMode = GAME_MODE.CAMPAIGN;
    this.raceTeamMode = '1v1';
    this.raceDamage = { A: 0, B: 0 };
    this.raceWinner = null;
    this.hordeWave = 1;
    this.hordeTimer = 260;
    this.eagleAttackNotifyCooldown = 0;
    this.eagleAlertBanner = null;
    this.startRun([{ slot: 0, name: 'ALFA', color: SQUAD_COLORS[0], skin: 'COMMANDO' }], 12345, false);
  }

  applySettings(newSettings) {
    this.settings = { ...DEFAULT_SETTINGS, ...(newSettings || {}) };
    sfx.setVolume?.(this.settings.sfxVolume ?? 1.0);
  }

  get player() {
    return this.players.find((p) => p.slot === this.localSlot) || this.players[0];
  }

  getActiveSlotItem(p = this.player) {
    if (!p || !p.hotbar || p.hotbar.length === 0) return { kind: 'weapon', id: 'PISTOL_S' };
    return p.hotbar[p.activeSlot] || p.hotbar[0];
  }

  getAimProfile(slotItem) {
    if (slotItem && slotItem.kind === 'gadget') {
      const g = GADGETS[slotItem.id] || GADGETS.C4;
      const dist = g.aimDist ?? 110;
      return {
        dist,
        minDist: g.aimMinDist ?? dist,
        maxDist: g.aimMaxDist ?? dist,
        adjustable: Boolean(g.adjustableAim),
      };
    }
    const w = WEAPONS[slotItem?.id || 'PISTOL_S'] || WEAPONS.PISTOL_S;
    const dist = w.aimDist ?? 92;
    return {
      dist,
      minDist: w.aimMinDist ?? dist,
      maxDist: w.aimMaxDist ?? dist,
      adjustable: Boolean(w.adjustableAim),
    };
  }

  _syncAimForActiveSlot(p, resetToDefault = true) {
    if (!p) return;
    const prof = this.getAimProfile(this.getActiveSlotItem(p));
    if (!prof.adjustable || resetToDefault || typeof p.aimDist !== 'number') {
      p.aimDist = prof.dist;
    } else {
      p.aimDist = Math.max(prof.minDist, Math.min(prof.maxDist, p.aimDist));
    }
    p.aimOffX = Math.cos(p.aimAngle) * p.aimDist;
    p.aimOffY = Math.sin(p.aimAngle) * p.aimDist;
  }

  _createOperative(slot, name, color, x, y, skin = 'COMMANDO') {
    return {
      slot,
      name: name || CALLSIGNS[slot] || `OP-${slot + 1}`,
      color: color || SQUAD_COLORS[slot % SQUAD_COLORS.length],
      skin: skin || 'COMMANDO',
      x, y,
      vx: 0, vy: 0, // Velocidad interpolada fluida
      radius: 10,
      // Mira circular 360°: A/D giran en círculo, W/S ajustan diámetro según el arma
      aimDist: 92,
      aimOffX: 0,
      aimOffY: -92,
      aimAngle: -Math.PI / 2,
      hp: 100, maxHp: 100,
      armor: 25, maxArmor: 100,
      stamina: 100, maxStamina: 100,
      respawnTimer: 0,
      invulnTimer: 0,
      team: slot % 2 === 0 ? 'A' : 'B',
      stats: { pvpKills: 0, deaths: 0, coreDamage: 0, aiKills: 0 },
      speedMult: 1.0, damageMult: 1.0,
      slowTimer: 0,
      sprinting: false, inBush: false, downed: false,
      cloaked: false, stillFrames: 0,
      hiddenInPropId: null,
      abilities: [],
      dashTimer: 0, dashCooldown: 0, dashVx: 0, dashVy: 0,
      // Inventario unificado de hasta 10 ranuras (teclas 1..9, 0) para armas y objetos!
      hotbar: [
        { kind: 'weapon', id: 'PISTOL_S' },
        { kind: 'gadget', id: 'C4' },
        { kind: 'gadget', id: 'EMP' },
        { kind: 'gadget', id: 'FRAG' },
        { kind: 'gadget', id: 'SMOKE' },
      ],
      activeSlot: 0,
      lastWeaponId: 'PISTOL_S',
      unlockedWeapons: ['PISTOL_S'],
      ammoInMag: emptyAmmo(),
      reserveAmmo: {
        PISTOL_S: Infinity, MP40: 128, SHOTGUN: 24, FG42: 80, KAR98: 20,
        MG42: 150, FLAMER: 180, PANZER: 4, TESLA_GUN: 54,
      },
      fireCooldown: 0, reloadTimer: 0,
      mgHeat: 0, lastDamagedFrame: 0,
      gadgetCharges: { C4: 3, EMP: 2, FRAG: 2, SMOKE: 2, DECOY: 0, MED_PEN: 1, ARMOR_PLATE: 1 },
      gadgetCooldown: 0,
      recentKillsWindow: 0,
      recentKillsCount: 0,
      walkAnim: 0,
    };
  }

  ensureHotbarEntry(op, kind, id, autoSelect = false) {
    let idx = op.hotbar.findIndex((s) => s.kind === kind && s.id === id);
    if (idx === -1) {
      if (op.hotbar.length < MAX_HOTBAR_SLOTS) {
        op.hotbar.push({ kind, id });
        idx = op.hotbar.length - 1;
      } else {
        // Reemplazar un gadget con 0 cargas si los 10 huecos están llenos, o el slot activo (si no es la pistola), o el último slot
        const emptyGadIdx = op.hotbar.findIndex(
          (s) => s.kind === 'gadget' && (op.gadgetCharges[s.id] ?? 0) <= 0
        );
        if (emptyGadIdx !== -1) {
          idx = emptyGadIdx;
        } else if (op.activeSlot > 0 && op.activeSlot < MAX_HOTBAR_SLOTS) {
          idx = op.activeSlot;
        } else {
          idx = MAX_HOTBAR_SLOTS - 1;
        }
        op.hotbar[idx] = { kind, id };
        this._addFloatingText(op.x, op.y - 24, `🔄 SLOT ${idx + 1} REEMPLAZADO`, '#fbbf24');
      }
    }
    if (autoSelect && idx !== -1) {
      op.activeSlot = idx;
      if (kind === 'weapon') op.lastWeaponId = id;
      this._syncAimForActiveSlot(op, true);
    }
  }

  hasAbility(op, abilityId) {
    return Boolean(op && op.abilities && op.abilities.includes(abilityId));
  }

  grantRandomAbility(op, notifyPos = null) {
    const missing = ABILITY_KEYS.filter((k) => !op.abilities.includes(k));
    const chosen = missing.length > 0
      ? missing[Math.floor(Math.random() * missing.length)]
      : ABILITY_KEYS[Math.floor(Math.random() * ABILITY_KEYS.length)];

    if (!op.abilities.includes(chosen)) {
      op.abilities.push(chosen);
    } else {
      op.damageMult += 0.15;
      op.maxHp += 15;
      op.hp = Math.min(op.maxHp, op.hp + 25);
    }
    const def = ABILITIES[chosen];
    const px = notifyPos ? notifyPos.x : op.x;
    const py = notifyPos ? notifyPos.y : op.y;
    this._spawnParticles(px, py, def.color, 18, 2.8);
    this._addFloatingText(px, py - 22, `${def.icon} ¡${def.name.toUpperCase()}!`, def.color);
    this.sayPlayer(op, pickPlayerLine('LOOT_SKILL'), 155);
    return def;
  }

  // ==================== BOCADILLOS DE DIÁLOGO CÓMICO ====================
  addSpeechBubble(entityRef, speakerId, text, duration = 175, style = 'enemy') {
    if (!text) return;
    // Si este mismo hablante ya tenía un bocadillo, reemplazarlo
    const existingIdx = this.speechBubbles.findIndex((b) => b.speakerId === speakerId);
    if (existingIdx !== -1) {
      this.speechBubbles.splice(existingIdx, 1);
    }
    // Limitar a máximo 3 bocadillos simultáneos para que sea legible y divertido
    if (this.speechBubbles.length >= 3) {
      const nonPlayerIdx = this.speechBubbles.findIndex((b) => b.style !== 'player');
      this.speechBubbles.splice(nonPlayerIdx !== -1 ? nonPlayerIdx : 0, 1);
    }
    this.speechBubbles.push({
      speakerId,
      entityRef,
      x: entityRef ? entityRef.x : 0,
      y: entityRef ? entityRef.y : 0,
      text,
      life: duration,
      maxLife: duration,
      style,
    });
  }

  sayPlayer(op, text, duration = 170) {
    if (!op || !text) return;
    this.addSpeechBubble(op, `p_${op.slot}`, text, duration, 'player');
  }

  sayEnemy(e, text, duration = 175) {
    if (!e || !text) return;
    // Solo mostrar bocadillos de enemigos cercanos a algún jugador para que se lean en pantalla
    const nearAny = this.players.some(
      (p) => Math.abs(p.x - e.x) < VIEW_W * 0.62 && Math.abs(p.y - e.y) < VIEW_H * 0.62
    );
    if (!nearAny) return;
    this.addSpeechBubble(e, e.id, text, duration, 'enemy');
  }

  _updateAmbientBanter() {
    // Actualizar posición de los bocadillos pegados a su personaje
    for (let i = this.speechBubbles.length - 1; i >= 0; i--) {
      const b = this.speechBubbles[i];
      if (b.entityRef && (b.entityRef.hp === undefined || b.entityRef.hp > 0)) {
        b.x = b.entityRef.x;
        b.y = b.entityRef.y;
      }
      b.life--;
      if (b.life <= 0) this.speechBubbles.splice(i, 1);
    }

    if (this.settings.banterFrequency === 'off') return;
    const isChatty = this.settings.banterFrequency === 'chatty';

    // Respuesta programada de conversación entre dos guardias
    if (this.scheduledReply) {
      this.scheduledReply.delay--;
      if (this.scheduledReply.delay <= 0) {
        const partner = this.enemies.find((e) => e.id === this.scheduledReply.enemyId);
        if (partner && partner.hp > 0 && partner.aiState === 'PATROL' && partner.empTimer <= 0) {
          this.sayEnemy(partner, this.scheduledReply.text, 190);
        }
        this.scheduledReply = null;
      }
    }

    // Frases aleatorias del jugador cuando explora tranquilo
    this.playerIdleLineTimer--;
    if (this.playerIdleLineTimer <= 0) {
      this.playerIdleLineTimer = (isChatty ? 240 : 460) + Math.floor(Math.random() * (isChatty ? 180 : 340));
      const p = this.player;
      if (p && !p.downed && this.globalAlert === ALERT_STATE.HIDDEN && Math.random() < (isChatty ? 0.9 : 0.7)) {
        this.sayPlayer(p, pickPlayerLine('IDLE_RANDOM'), 175);
      }
    }

    // Charlas entre enemigos cercanos cuando no pasa nada (o monólogos graciosos)
    this.idleBanterTimer--;
    if (this.idleBanterTimer <= 0) {
      this.idleBanterTimer = (isChatty ? 95 : 175) + Math.floor(Math.random() * (isChatty ? 80 : 140));
      const visibleCalm = this.enemies.filter(
        (e) =>
          e.aiState === 'PATROL' &&
          e.empTimer <= 0 &&
          e.kind !== ENEMY_KIND.LASER &&
          this.players.some(
            (p) => Math.abs(p.x - e.x) < VIEW_W * 0.56 && Math.abs(p.y - e.y) < VIEW_H * 0.56
          )
      );
      if (visibleCalm.length === 0) return;

      // Buscar pareja de soldados humanos cercanos para diálogo de ida y vuelta!
      const humans = visibleCalm.filter(
        (e) => !ENEMY_DEFS[e.kind].mech && e.kind !== ENEMY_KIND.DOG && !ENEMY_DEFS[e.kind].stationary
      );
      for (let i = 0; i < humans.length; i++) {
        for (let j = i + 1; j < humans.length; j++) {
          const a = humans[i];
          const b = humans[j];
          const dist = Math.hypot(a.x - b.x, a.y - b.y);
          if (dist < 190 && Math.random() < 0.68) {
            const pair = pickConversationPair();
            if (pair && pair.length === 2) {
              this.sayEnemy(a, pair[0], 175);
              this.scheduledReply = { enemyId: b.id, text: pair[1], delay: 105 };
              return;
            }
          }
        }
      }

      // Si no hay pareja, un enemigo visible suelta un comentario cómico de su clase o del clima!
      const speaker = visibleCalm[Math.floor(Math.random() * visibleCalm.length)];
      this.sayEnemy(speaker, pickEnemyIdleLine(speaker.kind, this.level.biomeId), 180);
    }
  }

  _captureLoadouts() {
    const map = {};
    for (const p of this.players || []) {
      map[p.slot] = {
        hotbar: (p.hotbar || []).map((it) => ({ ...it })),
        activeSlot: p.activeSlot || 0,
        lastWeaponId: p.lastWeaponId || 'PISTOL_S',
        unlockedWeapons: [...(p.unlockedWeapons || ['PISTOL_S'])],
        ammoInMag: { ...(p.ammoInMag || emptyAmmo()) },
        gadgetCharges: { ...(p.gadgetCharges || {}) },
        abilities: [...(p.abilities || [])],
      };
    }
    return map;
  }

  // ==================== CICLO DE PARTIDA ====================
  startRun(roster, runSeed, startPlaying = true, mode = GAME_MODE.CAMPAIGN, teamMode = '1v1', options = {}) {
    const preserveLoadout = Boolean(options?.preserveLoadout);
    const startDepth = Math.max(1, options?.depth || 1);
    const savedLoadouts = preserveLoadout ? this._captureLoadouts() : null;

    this.runSeed = (runSeed ?? Math.floor(Math.random() * 1e9)) >>> 0;
    this.gameMode = mode || GAME_MODE.CAMPAIGN;
    this.raceTeamMode = teamMode || '1v1';
    this.raceDamage = { A: 0, B: 0 };
    this.raceRounds = { A: 0, B: 0 };
    this.racePoints = {};
    this.raceShopTimer = 0;
    this.raceWinner = null;
    this.hordeWave = 1;
    this.hordeTimer = 260;
    this.eagleAttackNotifyCooldown = 0;
    this.eagleAlertBanner = null;
    if (!preserveLoadout) {
      this.totalKills = 0;
      this.totalFrames = 0;
      this.totalAlarms = 0;
      this.totalSecrets = 0;
      this.upgradePoints = 0;
      this.weaponUpgrades = new Set();
    }

    const activeRoster = roster && roster.length > 0 ? roster : [{ slot: 0, name: 'ALFA', color: SQUAD_COLORS[0], skin: 'COMMANDO' }];
    const metaMaxDepth = options?.metaMaxDepth || 0;
    this.players = activeRoster.map((m) => {
      const op = this._createOperative(m.slot, m.name, m.color, 0, 0, m.skin);
      if (m.team === 'A' || m.team === 'B') op.team = m.team;
      if (!preserveLoadout && metaMaxDepth > 0) {
        if (metaMaxDepth >= 5) op.armor = Math.min(op.maxArmor, op.armor + 15);
        if (metaMaxDepth >= 10) {
          op.gadgetCharges.C4 = (op.gadgetCharges.C4 || 0) + 1;
          op.gadgetCharges.EMP = (op.gadgetCharges.EMP || 0) + 1;
        }
        if (metaMaxDepth >= 20) op.damageMult = +(op.damageMult + 0.15).toFixed(2);
      }
      const saved = savedLoadouts?.[m.slot];
      if (saved) {
        op.hotbar = saved.hotbar.length > 0 ? saved.hotbar : op.hotbar;
        op.activeSlot = Math.min(saved.activeSlot, op.hotbar.length - 1);
        op.lastWeaponId = saved.lastWeaponId;
        op.unlockedWeapons = saved.unlockedWeapons;
        op.ammoInMag = saved.ammoInMag;
        op.gadgetCharges = { ...op.gadgetCharges, ...saved.gadgetCharges };
        op.abilities = saved.abilities;
      }
      return op;
    });
    this.loadLevel(startDepth);
    this.state = startPlaying ? GAME_STATE.PLAYING : GAME_STATE.BRIEFING;
    if (startPlaying && this.player) {
      if (this.gameMode === GAME_MODE.EAGLE_RACE) {
        this.sayPlayer(this.player, '¡A por el Águila central! ¡Que no nos adelanten!', 210);
      } else {
        this.sayPlayer(this.player, pickPlayerLine('LEVEL_START', this.level.biomeId), 210);
      }
    }
    this.ui?.onStateChange(this);
  }

  levelSeedFor(depth) {
    return (this.runSeed + Math.imul(depth, 7919)) >>> 0;
  }

  loadLevel(depth) {
    this.depth = depth;
    const isArena = this.gameMode === GAME_MODE.EAGLE_RACE || this.gameMode === GAME_MODE.DEATHMATCH;
    if (isArena) {
      this.level = generateRaceArena(this.levelSeedFor(1), this.raceTeamMode, this.gameMode === GAME_MODE.DEATHMATCH);
    } else {
      this.level = generateLevel(depth, this.levelSeedFor(depth));
    }
    this._resetLevelRuntime();

    const sp = this.level.playerSpawn;
    for (const op of this.players) {
      if (isArena && Array.isArray(this.level.spawnPoints)) {
        const corner = this.level.spawnPoints[op.slot % this.level.spawnPoints.length];
        op.x = corner.x;
        op.y = corner.y;
        if (op.team !== 'A' && op.team !== 'B') op.team = op.slot % 2 === 0 ? 'A' : 'B';
        op.invulnTimer = 90;
      } else {
        const off = SPAWN_OFFSETS[op.slot % SPAWN_OFFSETS.length];
        op.x = sp.x + off.dx;
        op.y = sp.y + off.dy;
        op.invulnTimer = 0;
      }
      op.respawnTimer = 0;
      op.vx = 0;
      op.vy = 0;
      op.aimAngle = -Math.PI / 2;
      this._syncAimForActiveSlot(op, true);
      op.dashTimer = 0;
      op.reloadTimer = 0;
      op.hiddenInPropId = null;
      op.cloaked = false;
      // Asegurar que MED_PEN y ARMOR_PLATE estén disponibles en la barra si tienen cargas
      if ((op.gadgetCharges.MED_PEN ?? 0) > 0) {
        this.ensureHotbarEntry(op, 'gadget', 'MED_PEN', false);
      }
      if ((op.gadgetCharges.ARMOR_PLATE ?? 0) > 0) {
        this.ensureHotbarEntry(op, 'gadget', 'ARMOR_PLATE', false);
      }
      if (op.downed || op.hp <= 0) {
        op.downed = false;
        op.hp = Math.round(op.maxHp * 0.55);
      }
      for (const id of op.unlockedWeapons) op.ammoInMag[id] = WEAPONS[id].magSize;
    }
    this._centerCameraImmediate();
    if (this.player && this.state === GAME_STATE.PLAYING) {
      this.sayPlayer(this.player, pickPlayerLine('LEVEL_START', this.level.biomeId), 210);
    }
  }

  _resetLevelRuntime() {
    const lvl = this.level;
    this.levelFrames = 0;
    this.levelKills = 0;
    this.levelAlarms = 0;
    this.levelSecrets = 0;
    this.alarmTimer = 0;
    this.sectorAlarms = {};
    this.globalAlert = ALERT_STATE.HIDDEN;
    this.extractionActive = false;
    this.extractionTimer = 0;
    this.missileLockWarning = 0;
    this.activeBoss = null;
    this.noiseRings = [];
    this.allies = [];
    this.bodies = [];
    this.anomalies = [];
    this.casings = [];
    this.craters = [];
    this.slashArcs = [];
    this.damageIndicators = [];
    this.pings = [];
    this.backstabCount = 0;
    this.allyOrder = 'FOLLOW';
    this.hitstopFrames = 0;
    this.footprints = [];
    this.keycards = 0;
    this.levelClearTimer = 0;
    this.brokenTileHistory = [];
    this._btSentIdx = 0;
    this.netSfxQueue = [];
    this.pendingExplosions = [];
    this.bullets = [];
    this.tracers = [];
    this.thrownGadgets = [];
    this.decoys = [];
    this.particles = [];
    this.shockwaves = [];
    this.floatingTexts = [];
    this.afterimages = [];
    this.speechBubbles = [];
    this.scheduledReply = null;
    this.nearbyLoot = null;
    this.nearbyDownedAlly = null;
    this.nearbySwitch = null;
    this.nearbyDoor = null;
    this.nearbyProp = null;
    this._pickupId = 1;
    this._spawnedDroneSeq = 1;

    this.level.bloodStains = [];
    const diff = DIFFICULTY_PROFILES[this.settings.difficulty] || DIFFICULTY_PROFILES.soldier;
    const hpScale = (1 + (this.depth - 1) * 0.08) * diff.hpMult;
    this.enemies = lvl.enemies.map((def, idx) => {
      const base = ENEMY_DEFS[def.kind];
      return {
        id: `e${this.depth}_${idx}`,
        kind: def.kind,
        sector: def.sector,
        x: def.x,
        y: def.y,
        lastX: def.x,
        lastY: def.y,
        stuckFrames: 0,
        x2: def.x2,
        y2: def.y2,
        railMin: def.railMin,
        railMax: def.railMax,
        railSpeed: def.railSpeed || 0.9,
        railDir: idx % 2 === 0 ? 1 : -1,
        rotSpeed: def.rotSpeed || 0.025,
        domeActive: true,
        radius: base.radius,
        isBoss: Boolean(def.isBoss),
        isMissionTarget: Boolean(def.isMissionTarget),
        bossVariant: def.bossVariant || null,
        hp: Math.round(base.hp * (def.isBoss ? 1 + (this.depth - 1) * 0.16 : hpScale) * (def.isBoss ? diff.hpMult : 1)),
        maxHp: Math.round(base.hp * (def.isBoss ? 1 + (this.depth - 1) * 0.16 : hpScale) * (def.isBoss ? diff.hpMult : 1)),
        fov: def.fov ?? base.fov,
        viewRange: def.viewRange ?? base.viewRange,
        baseAngle: def.baseAngle ?? Math.PI / 2,
        facing: def.baseAngle ?? Math.PI / 2,
        sweepArc: def.sweepArc ?? 0.6,
        sweepSpeed: def.sweepSpeed ?? 0.018,
        waypoints: def.waypoints || [],
        patrolMode: def.patrolMode || 'LOOP',
        wpIndex: 0,
        suspicion: 0,
        aiState: 'PATROL',
        alertMemory: 0,
        investigateX: def.x,
        investigateY: def.y,
        fireCooldown: 30 + (idx % 7) * 9,
        altCooldown: 95 + (idx % 5) * 22,
        dodgeCooldown: 0,
        empTimer: 0,
        burnTimer: 0,
        strafeDir: idx % 2 === 0 ? 1 : -1,
        strafeTimer: 45,
        aimTimer: 0,
        burstLeft: 3,
        tripCooldown: 0,
        visionPoly: [],
        dmgMult: (1 + (this.depth - 1) * 0.06) * diff.dmgMult,
        phase: idx * 0.85,
      };
    });
  }

  isPrimaryMissionComplete() {
    if (this.gameMode === GAME_MODE.DEATHMATCH) {
      const dmKills = (p) => this.players.length <= 1
        ? ((p.stats?.pvpKills || 0) + (p.stats?.aiKills || 0))
        : (p.stats?.pvpKills || 0);
      if (this.raceTeamMode === 'ffa' || this.raceTeamMode === '1v1') {
        const winOp = this.players.find((p) => dmKills(p) >= 10);
        if (winOp) {
          this.raceWinner = { slot: winOp.slot, name: winOp.name, team: winOp.team || 'A', teamMode: this.raceTeamMode };
          return true;
        }
        return false;
      }
      const killsA = this.players.filter((p) => (p.team || 'A') === 'A').reduce((s, p) => s + dmKills(p), 0);
      const killsB = this.players.filter((p) => (p.team || 'A') === 'B').reduce((s, p) => s + dmKills(p), 0);
      if (killsA >= 15 || killsB >= 15) {
        const winTeam = killsA >= 15 ? 'A' : 'B';
        const topOp = this.players.filter((p) => (p.team || 'A') === winTeam).sort((a, b) => dmKills(b) - dmKills(a))[0];
        this.raceWinner = { slot: topOp?.slot || 0, name: topOp?.name || 'OPERATIVO', team: winTeam, teamMode: this.raceTeamMode };
        return true;
      }
      return false;
    }
    const mt = this.level?.missionType || 'DESTROY_EAGLE';
    if (mt === 'SABOTAGE_GENERATORS' || mt === 'STEAL_ENIGMA') {
      const list = this.level?.missionTargets || [];
      return list.length > 0 && list.every((t) => t.completed);
    }
    if (mt === 'ASSASSINATE_COMMAND') {
      return !this.enemies.some((e) => e.isMissionTarget && e.hp > 0);
    }
    return !this.level.eagleCore.alive;
  }

  getMissionProgress() {
    if (this.gameMode === GAME_MODE.DEATHMATCH) {
      const dmKills = (p) => this.players.length <= 1
        ? ((p.stats?.pvpKills || 0) + (p.stats?.aiKills || 0))
        : (p.stats?.pvpKills || 0);
      const goal = (this.raceTeamMode === 'ffa' || this.raceTeamMode === '1v1') ? 10 : 15;
      const maxK = (this.raceTeamMode === 'ffa' || this.raceTeamMode === '1v1')
        ? Math.max(0, ...this.players.map((p) => dmKills(p)))
        : Math.max(
            this.players.filter((p) => (p.team || 'A') === 'A').reduce((s, p) => s + dmKills(p), 0),
            this.players.filter((p) => (p.team || 'A') === 'B').reduce((s, p) => s + dmKills(p), 0)
          );
      return { label: `⚔️ ${maxK}/${goal}`, pct: Math.min(1, maxK / goal) };
    }
    const mt = this.level?.missionType || 'DESTROY_EAGLE';
    if (mt === 'SABOTAGE_GENERATORS') {
      const list = this.level.missionTargets || [];
      const rem = list.filter((t) => !t.completed).length;
      return { label: `⚡ REACTOR (${rem})`, pct: list.length ? rem / list.length : 0 };
    }
    if (mt === 'ASSASSINATE_COMMAND') {
      const rem = this.enemies.filter((e) => e.isMissionTarget && e.hp > 0).length;
      return { label: `🎯 MANDOS (${rem})`, pct: Math.min(1, rem / 2) };
    }
    if (mt === 'STEAL_ENIGMA') {
      const rem = (this.level.missionTargets || []).some((t) => !t.completed) ? 1 : 0;
      return { label: '📟 ENIGMA', pct: rem };
    }
    const core = this.level.eagleCore;
    return { label: '🦅 NÚCLEO', pct: Math.max(0, core.hp / Math.max(1, core.maxHp)) };
  }

  buyWeaponUpgrade(id) {
    const upg = WEAPON_UPGRADES.find((u) => u.id === id);
    if (!upg || this.weaponUpgrades?.has(id)) return false;
    if ((this.upgradePoints || 0) < upg.cost) return false;
    this.upgradePoints -= upg.cost;
    if (!this.weaponUpgrades) this.weaponUpgrades = new Set();
    this.weaponUpgrades.add(id);
    if (id === 'EXTENDED_MAG') {
      for (const op of this.players) {
        for (const wid of op.unlockedWeapons) {
          op.ammoInMag[wid] = Math.round(WEAPONS[wid].magSize * 1.35);
        }
      }
    }
    this._sfx('loot');
    this.ui?.onStateChange(this);
    return true;
  }

  computeLevelRank() {
    const secs = this.levelFrames / 60;
    const medals = [];
    if (this.levelAlarms === 0) medals.push('👻 Fantasma');
    if ((this.backstabCount || 0) >= 2) medals.push('🗡️ Asesino Silencioso');
    const remaining = this.enemies.filter((e) => !CAMERA_KINDS.has(e.kind) && e.kind !== ENEMY_KIND.LASER).length;
    if (remaining === 0) medals.push('💀 Limpieza Total');
    if (secs < 90) medals.push('⚡ Récord');

    let score = 100 - this.levelAlarms * 25 + (this.backstabCount || 0) * 8 + medals.length * 10;
    if (secs > 180) score -= 12;
    const rank = score >= 105 ? 'S' : score >= 82 ? 'A' : score >= 60 ? 'B' : 'C';
    return { rank, medals };
  }

  _logAnomaly(x, y) {
    if (this.anomalies) this.anomalies.push({ x, y, timer: 480 });
  }

  _isPointInDarkness(x, y) {
    if (this.settings?.darknessMutator) return true;
    const torches = (this.level?.props || []).filter((pr) => pr.type === 'TORCH' && pr.hp > 0);
    if (torches.length === 0) return false;
    return !torches.some((t) => Math.hypot(t.x - x, t.y - y) <= 145);
  }

  nextLevel() {
    this.totalFrames += this.levelFrames;
    this.loadLevel(this.depth + 1);
    this.state = GAME_STATE.PLAYING;
    this.sayPlayer(this.player, pickPlayerLine('LEVEL_START', this.level.biomeId), 210);
    this.ui?.onStateChange(this);
  }

  startNextRaceRound() {
    this.runSeed = (this.runSeed + 9973) >>> 0;
    this.raceDamage = { A: 0, B: 0 };
    this.raceWinner = null;
    this.loadLevel(1);
    this.state = GAME_STATE.PLAYING;
    this.ui?.onStateChange(this);
  }

  buyRaceShopItem(slot, itemId) {
    const p = this.players.find((pl) => pl.slot === slot);
    const item = RACE_SHOP_ITEMS.find((it) => it.id === itemId);
    if (!p || !item) return false;
    const pts = this.racePoints[slot] || 0;
    if (pts < item.cost) return false;
    this.racePoints[slot] = pts - item.cost;
    if (item.kind === 'weapon') {
      if (!p.unlockedWeapons.includes(item.id)) p.unlockedWeapons.push(item.id);
      p.ammoInMag[item.id] = WEAPONS[item.id].magSize;
      this.ensureHotbarEntry(p, 'weapon', item.id, true);
    } else if (item.id === 'ARMOR_50') {
      p.armor = Math.min(p.maxArmor, p.armor + 25);
      p.gadgetCharges.ARMOR_PLATE = (p.gadgetCharges.ARMOR_PLATE || 0) + 2;
      this.ensureHotbarEntry(p, 'gadget', 'ARMOR_PLATE', false);
    } else if (item.id === 'FRAG_2') {
      p.gadgetCharges.FRAG = (p.gadgetCharges.FRAG || 0) + 2;
      this.ensureHotbarEntry(p, 'gadget', 'FRAG', false);
    } else if (item.id === 'MED_1') {
      p.gadgetCharges.MED_PEN = (p.gadgetCharges.MED_PEN || 0) + 1;
      this.ensureHotbarEntry(p, 'gadget', 'MED_PEN', false);
    }
    this._sfx('loot');
    this.ui?.onStateChange(this);
    return true;
  }

  _completeObjective(p, obj) {
    if (!obj || obj.completed) return;
    obj.completed = true;
    this.levelSecrets++;
    this.totalSecrets++;
    this.upgradePoints = (this.upgradePoints || 0) + 1;
    this._sfx('loot');
    this._spawnParticles(obj.x, obj.y, '#4ade80', 18, 2.6);
    if (obj.kind === 'RADIO_ANTENNA') {
      p.armor = Math.min(p.maxArmor, p.armor + 25);
      this.grantRandomAbility(p, obj);
      this._addFloatingText(obj.x, obj.y - 20, '📡 ¡ANTENA SABOTEADA! +25 ESCUDO', '#4ade80');
    } else if (obj.kind === 'PRISONER') {
      p.hp = Math.min(p.maxHp, p.hp + 35);
      for (const id of p.unlockedWeapons) {
        p.ammoInMag[id] = WEAPONS[id].magSize;
        if (p.reserveAmmo && p.reserveAmmo[id] !== Infinity) {
          p.reserveAmmo[id] = (p.reserveAmmo[id] || 0) + WEAPONS[id].magSize * 2;
        }
      }
      this.allies.push({
        id: `ally_${this.allies.length + 1}`,
        name: 'ALIADO',
        x: obj.x,
        y: obj.y,
        hp: 150,
        maxHp: 150,
        radius: 9,
        facing: p.aimAngle || -Math.PI / 2,
        fireCooldown: 15,
      });
      this._addFloatingText(obj.x, obj.y - 20, '🧑‍✈️ ¡PRISIONERO RESCATADO! TE ACOMPAÑA AL ÁGUILA', '#38bdf8');
    } else {
      this.keycards++;
      p.gadgetCharges.FRAG = (p.gadgetCharges.FRAG || 0) + 1;
      p.gadgetCharges.EMP = (p.gadgetCharges.EMP || 0) + 1;
      this._addFloatingText(obj.x, obj.y - 20, '🗂️ ¡PLANOS ROBADOS! +TARJETA & GADGETS', '#facc15');
    }
  }

  _performMeleeBackstab(p) {
    p.meleeCooldown = 26;
    p.disguised = false;
    const hitX = p.x + Math.cos(p.aimAngle) * 20;
    const hitY = p.y + Math.sin(p.aimAngle) * 20;
    if (this.slashArcs) {
      this.slashArcs.push({ x: p.x, y: p.y, angle: p.aimAngle, life: 10, maxLife: 10 });
    }
    let bestIdx = -1;
    let bestD = 34;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (CAMERA_KINDS.has(e.kind) || e.kind === ENEMY_KIND.LASER) continue;
      const d = Math.hypot(e.x - hitX, e.y - hitY);
      if (d < bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
    if (bestIdx !== -1) {
      const e = this.enemies[bestIdx];
      const def = ENEMY_DEFS[e.kind];
      const toPlayer = Math.atan2(p.y - e.y, p.x - e.x);
      const isBehind = Math.abs(angleDiff(e.facing, toPlayer)) > 1.45 || e.aiState === 'PATROL';
      if (!def.mech && !e.isBoss && isBehind) {
        sfx.playBackstab();
        this.hitstopFrames = 3;
        this.backstabCount = (this.backstabCount || 0) + 1;
        this._spawnBloodSplatter(e.x, e.y, 1.4);
        this._addFloatingText(e.x, e.y - 20, '🗡️ ¡BAJA SILENCIOSA!', '#4ade80');
        this._killEnemy(bestIdx, p.slot);
        return;
      }
      e.hp -= 44;
      this._sfx('ping');
      this._spawnParticles(e.x, e.y, '#f87171', 8, 2.2);
      if (e.hp <= 0) this._killEnemy(bestIdx, p.slot);
    } else {
      this._sfx('dash');
      this._spawnParticles(hitX, hitY, '#cbd5e1', 4, 1.4);
    }
  }

  syncRosterOperatives(roster) {
    if (this.isClientMode) return;
    const sharedWeapons = this.players[0]?.unlockedWeapons || ['PISTOL_S'];
    for (const member of roster) {
      const existing = this.players.find((p) => p.slot === member.slot);
      if (existing) {
        existing.name = member.name;
        existing.color = member.color;
        if (member.skin) existing.skin = member.skin;
      } else {
        const anchor = this.players.find((p) => !p.downed) || this.level.playerSpawn;
        const op = this._createOperative(member.slot, member.name, member.color, anchor.x, anchor.y, member.skin);
        for (const wid of sharedWeapons) {
          if (!op.unlockedWeapons.includes(wid)) op.unlockedWeapons.push(wid);
          this.ensureHotbarEntry(op, 'weapon', wid, false);
        }
        this.players.push(op);
      }
    }
    const valid = new Set(roster.map((r) => r.slot));
    this.players = this.players.filter((p) => valid.has(p.slot)).sort((a, b) => a.slot - b.slot);
  }

  _centerCameraImmediate() {
    const p = this.player;
    if (!p) return;
    this.camera.x = Math.max(0, Math.min(this.level.widthPx - VIEW_W, p.x - VIEW_W / 2));
    this.camera.y = Math.max(0, Math.min(this.level.heightPx - VIEW_H, p.y - VIEW_H / 2));
  }

  // ==================== SONIDO ESPACIAL Y ECO ====================
  _sfx(name, arg = false, wx = null, wy = null) {
    if (wx !== null && wy !== null && this.player && this.level) {
      const d = Math.hypot(wx - this.player.x, wy - this.player.y);
      const gain = Math.max(0.15, 1 - d / 560);
      const los = d < 90 || hasDirectLineOfSight(this.level, this.player.x, this.player.y, wx, wy);
      sfx.setSpatialContext(gain, !los);
    } else {
      sfx.resetSpatialContext();
    }
    this._invokeSfx(name, arg);
    sfx.resetSpatialContext();
    if (!this.isClientMode) this.netSfxQueue.push([name, arg]);
  }

  _invokeSfx(name, arg) {
    const map = {
      silenced: () => sfx.playSilencedShot(),
      smg: () => sfx.playSMGShot(),
      shotgun: () => sfx.playShotgun(),
      heavy: () => sfx.playHeavyRifle(),
      sniper: () => sfx.playSniper(),
      mg: () => sfx.playSMGShot(),
      flame: () => sfx.playFlame(),
      rocket: () => sfx.playRocket(),
      enemyShot: () => sfx.playEnemyShot(),
      dash: () => sfx.playDash(),
      reload: () => sfx.playReload(),
      c4plant: () => sfx.playC4Plant(),
      c4beep: () => sfx.playC4Beep(),
      explosion: () => sfx.playExplosion(Boolean(arg)),
      emp: () => sfx.playEMP(),
      smoke: () => sfx.playSmoke(),
      suspicion: () => sfx.playSuspicion(),
      alarm: () => sfx.playAlarmSiren(),
      loot: () => sfx.playLootOpen(),
      wall: () => sfx.playWallBreak(),
      ping: () => sfx.playMetalPing(),
      bark: () => sfx.playBark(),
      door: () => sfx.playDoor(),
      pickup: () => sfx.playPickup(),
      victory: () => sfx.playVictory(),
      defeat: () => sfx.playDefeat(),
    };
    map[name]?.();
  }

  // ==================== CONTROLES: FLECHAS MUEVEN, WASD APUNTA 360°, Q DISPARA, E ABRE, R RECARGA, 1-0 SLOTS ====================
  onKeyDown(code) {
    if (code === 'KeyW' || code === 'KeyA' || code === 'KeyS' || code === 'KeyD') {
      this.mouse.active = false;
    }
    if (!this.keys.has(code)) {
      this.justPressed.add(code);
      if (code === 'Space' || code === 'KeyC') this.pendingClientActions.dash = true;
      if (code === 'KeyQ') this.pendingClientActions.useJust = true;
      if (code === 'KeyG' || code === 'KeyX') this.pendingClientActions.altGadgetJust = true;
      if (code === 'KeyR') this.pendingClientActions.reload = true;
      if (code === 'KeyE' || code === 'KeyF') this.pendingClientActions.interact = true;
    }
    this.keys.add(code);
    sfx.ensure();
  }

  onKeyUp(code) {
    this.keys.delete(code);
  }

  onMouseMove(viewX, viewY) {
    this.mouse.viewX = viewX;
    this.mouse.viewY = viewY;
  }

  onMouseDown(button) {
    sfx.ensure();
    this.mouse.active = true;
    const p = this.player;
    if (p) {
      const prof = this.getAimProfile(this.getActiveSlotItem(p));
      const wx = this.mouse.viewX + this.camera.x;
      const wy = this.mouse.viewY + this.camera.y;
      const dx = wx - p.x;
      const dy = wy - p.y;
      const a = Math.atan2(dy, dx);
      p.aimDist = prof.adjustable
        ? Math.max(prof.minDist, Math.min(prof.maxDist, Math.hypot(dx, dy)))
        : prof.dist;
      p.aimOffX = Math.cos(a) * p.aimDist;
      p.aimOffY = Math.sin(a) * p.aimDist;
      p.aimAngle = a;
    }
    if (button === 0) {
      this.mouse.leftDown = true;
      this.mouse.leftJust = true;
      this.pendingClientActions.useJust = true;
    } else if (button === 2) {
      this.mouse.rightJust = true;
      this.pendingClientActions.altGadgetJust = true;
    }
  }

  onMouseUp(button) {
    if (button === 0) this.mouse.leftDown = false;
  }

  _consume(code) {
    if (this.justPressed.has(code)) {
      this.justPressed.delete(code);
      return true;
    }
    return false;
  }

  selectHotbarSlot(slotIndex) {
    const p = this.player;
    if (!p) return;
    if (slotIndex >= 0 && slotIndex < p.hotbar.length) {
      p.activeSlot = slotIndex;
      const item = p.hotbar[slotIndex];
      if (item.kind === 'weapon') {
        p.lastWeaponId = item.id;
        p.reloadTimer = 0;
      }
      this._syncAimForActiveSlot(p, true);
      sfx.playC4Beep();
    }
  }

  cycleHotbar(delta = 1) {
    const p = this.player;
    if (!p || p.hotbar.length <= 1) return;
    const next = (p.activeSlot + delta + p.hotbar.length) % p.hotbar.length;
    this.selectHotbarSlot(next);
  }

  buildLocalInputState(consumePending = false) {
    const p = this.player;
    const isMouseMode = this.settings.controlScheme === 'wasd_mouse';

    // 1. MOVIMIENTO: WASD en modo Ratón, o Flechas en modo Mira Circular (+ Gamepad / Touch)
    let mx = 0;
    let my = 0;
    if (isMouseMode) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) my -= 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) my += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mx -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;
    } else {
      if (this.keys.has('ArrowUp')) my -= 1;
      if (this.keys.has('ArrowDown')) my += 1;
      if (this.keys.has('ArrowLeft')) mx -= 1;
      if (this.keys.has('ArrowRight')) mx += 1;
    }
    if (this.touchInput && (Math.abs(this.touchInput.mx) > 0.1 || Math.abs(this.touchInput.my) > 0.1)) {
      mx = this.touchInput.mx;
      my = this.touchInput.my;
    }
    let gpSprint = false, gpDash = false, gpUse = false, gpInteract = false, gpMelee = false, gpReload = false;
    const gps = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : null;
    const gp = gps ? Array.from(gps).find((g) => g && g.connected) : null;
    if (gp) {
      if (Math.abs(gp.axes[0]) > 0.2) mx = gp.axes[0];
      if (Math.abs(gp.axes[1]) > 0.2) my = gp.axes[1];
      if (p && (Math.abs(gp.axes[2]) > 0.25 || Math.abs(gp.axes[3]) > 0.25)) {
        p.aimAngle = Math.atan2(gp.axes[3], gp.axes[2]);
      }
      gpSprint = Boolean(gp.buttons[10]?.pressed || gp.buttons[4]?.pressed);
      gpUse = Boolean(gp.buttons[7]?.pressed || gp.buttons[0]?.pressed);
      gpDash = Boolean(gp.buttons[1]?.pressed);
      gpInteract = Boolean(gp.buttons[2]?.pressed);
      gpReload = Boolean(gp.buttons[3]?.pressed);
      gpMelee = Boolean(gp.buttons[5]?.pressed);
    }
    const mag = Math.hypot(mx, my);
    if (mag > 1) {
      mx /= mag;
      my /= mag;
    }

    // 2. MIRA 360°: Ratón libre en modo wasd_mouse, o A/D círculo + W/S radio en modo teclado
    if (p) {
      const prof = this.getAimProfile(this.getActiveSlotItem(p));
      if (isMouseMode) {
        const wx = this.mouse.viewX + this.camera.x;
        const wy = this.mouse.viewY + this.camera.y;
        const dx = wx - p.x;
        const dy = wy - p.y;
        p.aimAngle = Math.atan2(dy, dx);
        const rawD = Math.hypot(dx, dy);
        p.aimDist = prof.adjustable
          ? Math.max(prof.minDist, Math.min(prof.maxDist, rawD))
          : Math.max(32, Math.min(Math.max(prof.dist, 175), rawD));
      } else {
        const rotSpeed = 0.058 * (this.settings.aimSpeed || 1.0);
        if (this.keys.has('KeyA')) p.aimAngle -= rotSpeed; // Sentido antihorario
        if (this.keys.has('KeyD')) p.aimAngle += rotSpeed; // Sentido horario

        if (prof.adjustable) {
          if (typeof p.aimDist !== 'number') p.aimDist = prof.dist;
          const distStep = 3.2 * (this.settings.aimSpeed || 1.0);
          if (this.keys.has('KeyW')) p.aimDist += distStep;
          if (this.keys.has('KeyS')) p.aimDist -= distStep;
          p.aimDist = Math.max(prof.minDist, Math.min(prof.maxDist, p.aimDist));
        } else {
          p.aimDist = prof.dist;
        }

        if (this.mouse.active && this.mouse.leftDown) {
          const wx = this.mouse.viewX + this.camera.x;
          const wy = this.mouse.viewY + this.camera.y;
          const dx = wx - p.x;
          const dy = wy - p.y;
          p.aimAngle = Math.atan2(dy, dx);
          if (prof.adjustable) {
            p.aimDist = Math.max(prof.minDist, Math.min(prof.maxDist, Math.hypot(dx, dy)));
          }
        }
      }

      p.aimOffX = Math.cos(p.aimAngle) * p.aimDist;
      p.aimOffY = Math.sin(p.aimAngle) * p.aimDist;
    }

    const pa = this.pendingClientActions;
    const useHeld = this.keys.has('KeyQ') || this.mouse.leftDown || gpUse || Boolean(this.touchInput?.useHeld);

    const pkt = {
      mx, my,
      aimAngle: p ? p.aimAngle : -Math.PI / 2,
      aimOffX: p ? p.aimOffX : 0,
      aimOffY: p ? p.aimOffY : -92,
      sprint: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || gpSprint,
      useHeld,
      dash: consumePending ? pa.dash : this._consume('Space') || this._consume('KeyC') || gpDash,
      useJust: consumePending ? pa.useJust : this._consume('KeyQ') || this.mouse.leftJust || gpUse || Boolean(this.touchInput?.useJust),
      altGadgetJust: consumePending
        ? pa.altGadgetJust
        : this._consume('KeyG') || this._consume('KeyX') || this.mouse.rightJust,
      reload: consumePending ? pa.reload : this._consume('KeyR') || gpReload,
      interact: consumePending ? pa.interact : this._consume('KeyE') || this._consume('KeyF') || gpInteract,
      meleeJust: consumePending ? pa.meleeJust : this._consume('KeyV') || gpMelee,
      orderJust: consumePending ? pa.orderJust : this._consume('KeyT'),
      pingJust: consumePending ? pa.pingJust : this._consume('KeyZ'),
      interactHeld: this.keys.has('KeyE') || gpInteract,
      activeSlot: p ? p.activeSlot : 0,
    };
    if (this.touchInput) this.touchInput.useJust = false;
    if (consumePending) {
      pa.dash = pa.useJust = pa.altGadgetJust = pa.reload = pa.interact = pa.meleeJust = pa.orderJust = pa.pingJust = false;
    }
    return pkt;
  }

  // ==================== UPDATE ====================
  update(remoteInputsMap = null) {
    this.frame++;

    // Selección de los 10 slots con teclas 1..9 y 0 (slot 10), más Tab
    if (this.state === GAME_STATE.PLAYING) {
      if (this._consume('Tab')) this.cycleHotbar(1);
      for (let i = 1; i <= 9; i++) {
        if (this._consume(`Digit${i}`)) this.selectHotbarSlot(i - 1);
      }
      if (this._consume('Digit0')) this.selectHotbarSlot(9);
    }

    if (this.isClientMode) {
      if (this.state === GAME_STATE.PLAYING) {
        this._updateLocalProximityPrompts();
        this._recomputeVisibleConesClient();
        this._updateAmbientBanter();
        this._updateEffects();
        this._updateCamera();
        this.ui?.onHudUpdate(this);
      } else {
        this._updateEffects();
      }
      this._clearFrameInputs();
      return;
    }

    if (this.state === GAME_STATE.BRIEFING) {
      this._clearFrameInputs();
      return;
    }

    if (this.state === GAME_STATE.PAUSED) {
      if (this._consume('KeyP') || this._consume('Escape')) {
        this.state = GAME_STATE.PLAYING;
        this.ui?.onStateChange(this);
      }
      this._clearFrameInputs();
      return;
    }

    if (this.state === GAME_STATE.RACE_SHOP) {
      this._updateEffects();
      this.raceShopTimer--;
      if (this.raceShopTimer <= 0 && !remoteInputsMap?.isClient) {
        this.startNextRaceRound();
      }
      this.ui?.onHudUpdate(this);
      this._clearFrameInputs();
      return;
    }

    if (this.state === GAME_STATE.LEVEL_CLEAR) {
      this._updateEffects();
      if (this.gameMode !== GAME_MODE.EAGLE_RACE && this.depth < MAX_CAMPAIGN_LEVEL) {
        this.levelClearTimer--;
        if (this.levelClearTimer <= 0 || (!remoteInputsMap && this._consume('Enter'))) {
          this.nextLevel();
        }
      }
      this.ui?.onHudUpdate(this);
      this._clearFrameInputs();
      return;
    }

    if (this.state === GAME_STATE.DEFEAT) {
      this._updateEffects();
      if (!remoteInputsMap && this._consume('Enter')) {
        this.startRun(this.players.map((p) => ({ slot: p.slot, name: p.name, color: p.color })));
      }
      this._clearFrameInputs();
      return;
    }

    if (!remoteInputsMap && (this._consume('KeyP') || this._consume('Escape'))) {
      this.state = GAME_STATE.PAUSED;
      this.ui?.onStateChange(this);
      this._clearFrameInputs();
      return;
    }

    if (this.hitstopFrames > 0) {
      this.hitstopFrames--;
      this._updateEffects();
      this._clearFrameInputs();
      return;
    }

    this.levelFrames++;

    const localInput = this.buildLocalInputState(false);
    for (const op of this.players) {
      if (op.slot === this.localSlot) {
        this._stepOperative(op, localInput);
      } else if (remoteInputsMap && remoteInputsMap.has(op.slot)) {
        const rIn = remoteInputsMap.get(op.slot);
        this._stepOperative(op, rIn);
        rIn.dash = rIn.useJust = rIn.altGadgetJust = rIn.reload = rIn.interact = false;
      }
    }

    this._updateLocalProximityPrompts();
    this._updateGadgets();
    this._updateDecoys();
    this._updateBullets();
    this._processPendingExplosions();
    this._updateEnemies();
    this._processPendingExplosions();
    this._updateHazards();
    this._updateTraps();
    this._updatePickups();
    this._updateSmokes();
    if (this.frame % 12 === 0) this._updateDoors();
    this._updateAlertStatus();
    if (this.gameMode === GAME_MODE.EAGLE_RACE) {
      this._updateRaceHordes();
    }
    if (this.eagleAttackNotifyCooldown > 0) this.eagleAttackNotifyCooldown--;
    if (this.eagleAlertBanner) {
      this.eagleAlertBanner.timer--;
      if (this.eagleAlertBanner.timer <= 0) this.eagleAlertBanner = null;
    }
    this._updateAmbientBanter();
    this._updateAllies();
    this._updateEffects();
    this._updateCamera();

    // Avís de míssil teledirigit i barra de Boss + música adaptativa
    const lp = this.player;
    this.missileLockWarning = lp && this.bullets.some(
      (b) => b.homing && !b.fromPlayer && Math.hypot(b.x - lp.x, b.y - lp.y) < 260
    ) ? 1 : 0;
    if (this.missileLockWarning && this.frame % 36 === 0) sfx.playMissileLock();
    this.activeBoss = lp
      ? this.enemies.find((e) => e.isBoss && e.hp > 0 && (Math.hypot(e.x - lp.x, e.y - lp.y) < 340 || e.aiState === 'ALERT')) || null
      : null;
    const musicMode = this.extractionActive ? 'EXTRACT' : this.activeBoss ? 'BOSS' : this.globalAlert;
    sfx.updateMusic(musicMode, this.frame, this.settings.musicEnabled !== false);

    // Extracció activa (25s per tornar al punt d'inici Sud)
    if (this.extractionActive) {
      this.extractionTimer--;
      const extracted = this.players.some(
        (op) => !op.downed && Math.hypot(op.x - this.level.playerSpawn.x, op.y - this.level.playerSpawn.y) <= 56
      );
      if (extracted) {
        this.extractionActive = false;
        this.state = GAME_STATE.LEVEL_CLEAR;
        this.levelClearTimer = this.depth >= MAX_CAMPAIGN_LEVEL ? 0 : LEVEL_CLEAR_FRAMES;
        this._sfx('victory');
        this.ui?.onStateChange(this);
      } else if (this.extractionTimer <= 0) {
        this.extractionActive = false;
        this.state = GAME_STATE.DEFEAT;
        this.totalFrames += this.levelFrames;
        this._sfx('defeat');
        this.ui?.onStateChange(this);
      }
      this.ui?.onHudUpdate(this);
      this._clearFrameInputs();
      return;
    }

    const isVersus = this.gameMode === GAME_MODE.EAGLE_RACE || this.gameMode === GAME_MODE.DEATHMATCH;
    const allDown = !isVersus && this.players.every((op) => op.downed || op.hp <= 0);
    if (allDown) {
      this.state = GAME_STATE.DEFEAT;
      this.totalFrames += this.levelFrames;
      this._sfx('defeat');
      this.ui?.onStateChange(this);
    } else if (this.isPrimaryMissionComplete()) {
      if (this.gameMode === GAME_MODE.DEATHMATCH) {
        this.state = GAME_STATE.LEVEL_CLEAR;
        this.levelClearTimer = 0;
        this._sfx('victory');
        this.ui?.onStateChange(this);
      } else if (this.gameMode === GAME_MODE.EAGLE_RACE) {
        const winKey = this.raceTeamMode === 'ffa' ? `P${this.raceWinner?.slot ?? 0}` : (this.raceWinner?.team || 'A');
        this.raceRounds[winKey] = (this.raceRounds[winKey] || 0) + 1;
        if (this.raceRounds[winKey] >= 2) {
          this.state = GAME_STATE.LEVEL_CLEAR;
          this.levelClearTimer = 0;
        } else {
          this.state = GAME_STATE.RACE_SHOP;
          this.raceShopTimer = 600;
        }
        this._sfx('victory');
        this.ui?.onStateChange(this);
      } else if (this.depth >= 4 && this.settings.extractionMode !== false) {
        this.extractionActive = true;
        this.extractionTimer = 25 * 60;
        this.alarmTimer = Math.max(this.alarmTimer, 25 * 60);
        this._sfx('alarm');
        this._spawnExtractionHorde();
        this._addFloatingText(this.level.eagleCore.x, this.level.eagleCore.y - 24, '🚨 ¡EXTRACCIÓN! ¡HORDA EN CAMINO — VUELVE AL SUR EN 25s!', '#facc15');
      } else {
        this.state = GAME_STATE.LEVEL_CLEAR;
        this.levelClearTimer = this.depth >= MAX_CAMPAIGN_LEVEL ? 0 : LEVEL_CLEAR_FRAMES;
        this._sfx('victory');
        this.ui?.onStateChange(this);
      }
    }

    this.ui?.onHudUpdate(this);
    this._clearFrameInputs();
  }

  _clearFrameInputs() {
    this.justPressed.clear();
    this.mouse.leftJust = false;
    this.mouse.rightJust = false;
  }

  // ==================== INTERACCIONES (CON SALIDA DE ARMARIO ARREGLADA!) ====================
  _findInteraction(p) {
    if (p.hiddenInPropId) {
      const prop = this.level.props.find((pr) => pr.id === p.hiddenInPropId);
      return { type: 'exit_hide', target: prop };
    }
    if (p.carryingBodyId) {
      const hideProp = this.level.props.find(
        (pr) => pr.hp > 0 && (pr.type === 'WARDROBE' || pr.type === 'PLANT' || pr.type === 'FERN') && Math.hypot(pr.x - p.x, pr.y - p.y) <= 44
      );
      if (hideProp) return { type: 'hide_body', target: hideProp };
      return { type: 'drop_body', target: null };
    }
    const ally = this.players.find(
      (a) => a.slot !== p.slot && a.downed && Math.hypot(a.x - p.x, a.y - p.y) <= 46
    );
    if (ally) return { type: 'revive', target: ally };
    const vent = (this.level.vents || []).find((v) => Math.hypot(v.x - p.x, v.y - p.y) <= 34);
    if (vent) return { type: 'vent', target: vent };
    const sw = this.level.switches.find((s) => !s.used && Math.hypot(s.x - p.x, s.y - p.y) <= 40);
    if (sw) return { type: 'switch', target: sw };
    const enigma = (this.level.missionTargets || []).find(
      (t) => !t.completed && t.kind === 'ENIGMA' && Math.hypot(t.x - p.x, t.y - p.y) <= 44
    );
    if (enigma) return { type: 'enigma', target: enigma };
    const obj = (this.level.objectives || []).find(
      (o) => !o.completed && o.kind !== 'RADIO_ANTENNA' && Math.hypot(o.x - p.x, o.y - p.y) <= 44
    );
    if (obj) return { type: 'objective', target: obj };
    const door = this.level.doors.find((d) => !d.open && Math.hypot(d.x - p.x, d.y - p.y) <= 48);
    if (door) return { type: 'door', target: door };
    const box = this.level.lootContainers.find((b) => !b.opened && Math.hypot(b.x - p.x, b.y - p.y) <= 44);
    if (box) return { type: 'loot', target: box };
    const body = (this.bodies || []).find((b) => !b.hidden && Math.hypot(b.x - p.x, b.y - p.y) <= 34);
    if (body) return { type: 'body', target: body };
    const prop = this.level.props.find((pr) => {
      if (pr.hp <= 0 || pr.type === 'TABLE') return false;
      if (pr.type !== 'WARDROBE' && pr.used) return false;
      return Math.hypot(pr.x - p.x, pr.y - p.y) <= 42;
    });
    if (prop) return { type: 'prop', target: prop };
    return null;
  }

  _updateLocalProximityPrompts() {
    const p = this.player;
    this.nearbyLoot = this.nearbyDownedAlly = this.nearbySwitch = this.nearbyDoor = this.nearbyProp = this.nearbyVent = null;
    if (!p || p.downed) return;
    const it = this._findInteraction(p);
    if (!it) return;
    if (it.type === 'revive') this.nearbyDownedAlly = it.target;
    else if (it.type === 'switch') this.nearbySwitch = it.target;
    else if (it.type === 'door') this.nearbyDoor = it.target;
    else if (it.type === 'loot') this.nearbyLoot = it.target;
    else if (it.type === 'vent') this.nearbyVent = it.target;
    else if (it.type === 'prop' || it.type === 'exit_hide') this.nearbyProp = it.target;
  }

  _exitWardrobe(p) {
    p.hiddenInPropId = null;
    // Desplazar suavemente 14px fuera del armario si está libre para que se vea salir claramente
    const nx = p.x + Math.cos(p.aimAngle) * 14;
    const ny = p.y + Math.sin(p.aimAngle) * 14;
    if (!this._circleCollidesMap(nx, ny, p.radius, false)) {
      p.x = nx;
      p.y = ny;
    }
    this._sfx('dash');
    this._addFloatingText(p.x, p.y - 18, 'SALIENDO DEL ARMARIO', '#cbd5e1');
    this.sayPlayer(p, pickPlayerLine('EXIT_WARDROBE'), 160);
  }

  _interact(p) {
    const it = this._findInteraction(p);
    if (!it) return;

    if (it.type === 'exit_hide') {
      this._exitWardrobe(p);
      return;
    }

    if (it.type === 'hide_body') {
      const b = (this.bodies || []).find((bd) => bd.id === p.carryingBodyId);
      if (b) {
        b.hidden = true;
        b.x = it.target.x;
        b.y = it.target.y;
      }
      p.carryingBodyId = null;
      this._sfx('dash');
      this._addFloatingText(p.x, p.y - 20, '🕵️ ¡CUERPO OCULTADO!', '#4ade80');
      return;
    }

    if (it.type === 'drop_body') {
      p.carryingBodyId = null;
      this._addFloatingText(p.x, p.y - 18, 'CUERPO SOLTADO', '#cbd5e1');
      return;
    }

    if (it.type === 'vent') {
      const dest = (this.level.vents || []).find((v) => v.id === it.target.targetId);
      if (dest) {
        let tx = dest.x;
        let ty = dest.y;
        if (this._circleCollidesMap(tx, ty, p.radius, false)) {
          const offsets = [[0, 18], [0, -18], [18, 0], [-18, 0], [22, 22], [-22, 22], [22, -22], [-22, -22]];
          for (const [ox, oy] of offsets) {
            if (!this._circleCollidesMap(dest.x + ox, dest.y + oy, p.radius, false)) {
              tx = dest.x + ox;
              ty = dest.y + oy;
              break;
            }
          }
        }
        p.x = tx;
        p.y = ty;
        p.vx = 0;
        p.vy = 0;
        this._sfx('dash');
        this._spawnParticles(p.x, p.y, '#22d3ee', 10, 1.8);
        this._addFloatingText(p.x, p.y - 20, '🕳️ CONDUCTO DE VENTILACIÓN', '#22d3ee');
      }
      return;
    }

    if (it.type === 'body') {
      if (it.target.isOfficer && !it.target.disguiseTaken && !p.disguised) {
        it.target.disguiseTaken = true;
        p.disguised = true;
        this._sfx('loot');
        this._addFloatingText(p.x, p.y - 22, '🧥 ¡DISFRAZ DE OFICIAL EQUIPADO!', '#facc15');
      } else {
        p.carryingBodyId = it.target.id;
        this._addFloatingText(p.x, p.y - 20, '🏋️ ARRASTRANDO CUERPO ([E] ESCONDER EN ARMARIO/PLANTA)', '#cbd5e1');
      }
      return;
    }

    if (it.type === 'revive') {
      const a = it.target;
      a.downed = false;
      a.hp = Math.round(a.maxHp * 0.55);
      this._sfx('loot');
      this._spawnParticles(a.x, a.y, '#4ade80', 18, 2.6);
      this._addFloatingText(a.x, a.y - 20, `¡${a.name} REANIMADO!`, '#4ade80');
      return;
    }

    if (it.type === 'switch') {
      it.target.used = true;
      this._applySaboteurBonus(p);
      if (it.target.isLaserSwitch) {
        let disabled = 0;
        for (let ei = this.enemies.length - 1; ei >= 0; ei--) {
          const e = this.enemies[ei];
          if (e.kind === ENEMY_KIND.LASER && e.sector === it.target.targetSector) {
            e.empTimer = 999999;
            disabled++;
          }
        }
        this._sfx('emp');
        this._addFloatingText(it.target.x, it.target.y - 18, `⚡ ¡LÁSER DESACTIVADO! (${disabled})`, '#38bdf8');
        return;
      }
      const door = this.level.doors.find((d) => d.sector === it.target.sector);
      if (door && !door.open) this._openDoor(door, 'INTERRUPTOR ACTIVADO — PUERTA ABIERTA');
      else this._sfx('pickup');
      return;
    }

    if (it.type === 'enigma') {
      it.target.completed = true;
      this.upgradePoints = (this.upgradePoints || 0) + 1;
      this._sfx('loot');
      this._spawnParticles(it.target.x, it.target.y, '#facc15', 22, 3.0);
      this._addFloatingText(it.target.x, it.target.y - 22, '📟 ¡MÁQUINA ENIGMA ROBADA!', '#facc15');
      return;
    }

    if (it.type === 'objective') {
      this._completeObjective(p, it.target);
      return;
    }

    if (it.type === 'door') {
      if (this.keycards > 0) {
        this.keycards--;
        this._openDoor(it.target, 'TARJETA DE ACCESO ACEPTADA');
      } else {
        it.target.pickProgress = (it.target.pickProgress || 0) + 0.34;
        sfx.playLockpickTick();
        if (it.target.pickProgress >= 1) {
          this._openDoor(it.target, '🔓 CERRADURA FORZADA EN SILENCIO');
          this._logAnomaly(it.target.x, it.target.y);
        } else {
          const pct = Math.round(it.target.pickProgress * 100);
          this._addFloatingText(it.target.x, it.target.y - 18, `🔓 FORZANDO ${pct}% (PULSA [E])`, '#facc15');
        }
      }
      return;
    }

    if (it.type === 'loot') {
      this._openLootContainer(p, it.target);
      return;
    }

    if (it.type === 'prop') {
      this._interactWithProp(p, it.target);
    }
  }

  _applySaboteurBonus(p) {
    if (this.hasAbility(p, 'SABOTEUR_KIT')) {
      p.hp = Math.min(p.maxHp, p.hp + 25);
      const g = GADGET_ORDER[Math.floor(Math.random() * GADGET_ORDER.length)];
      p.gadgetCharges[g] = (p.gadgetCharges[g] ?? 0) + 1;
      this.ensureHotbarEntry(p, 'gadget', g, false);
      this._addFloatingText(p.x, p.y - 28, '🔧 SABOTEADOR: +25 HP & +1 OBJETO', '#fbbf24');
    }
  }

  _interactWithProp(p, prop) {
    if (prop.type === 'WARDROBE') {
      p.hiddenInPropId = prop.id;
      p.x = prop.x;
      p.y = prop.y;
      p.vx = 0;
      p.vy = 0;
      p.sprinting = false;
      this._sfx('dash');
      this._addFloatingText(prop.x, prop.y - 20, '🗄️ ESCONDIDO ([E] SALIR)', '#38bdf8');
      this.sayPlayer(p, pickPlayerLine('ENTER_WARDROBE'), 175);
      return;
    }

    prop.used = true;
    this.levelSecrets++;
    this.totalSecrets++;

    if (prop.type === 'RADIO') {
      this.alarmTimer = 0;
      for (const e of this.enemies) {
        if (e.aiState === 'ALERT' || e.aiState === 'SUSPICIOUS') {
          e.aiState = 'PATROL';
          e.suspicion = 0;
          e.alertMemory = 0;
        }
      }
      this._sfx('emp');
      this._applySaboteurBonus(p);
      this._addFloatingText(prop.x, prop.y - 20, '📻 ¡ALARMA CANCELADA POR RADIO!', '#4ade80');
      this.sayPlayer(p, pickPlayerLine('RADIO_HACK'), 180);
    } else if (prop.type === 'BREAKER') {
      let count = 0;
      for (const e of this.enemies) {
        if (e.sector === prop.sector && (CAMERA_KINDS.has(e.kind) || e.kind === ENEMY_KIND.LASER)) {
          e.empTimer = 1200;
          e.suspicion = 0;
          count++;
        }
      }
      this._sfx('emp');
      this._applySaboteurBonus(p);
      this._addFloatingText(prop.x, prop.y - 20, `⚡ LUZ CORTADA: ${count} CÁMARAS APAGADAS`, '#38bdf8');
      this.sayPlayer(p, pickPlayerLine('POWER_CUT'), 175);
    } else if (prop.type === 'DESK') {
      const roll = Math.random();
      this._sfx('loot');
      this._applySaboteurBonus(p);
      if (!this.level.mapRevealed && roll < 0.45) {
        this.level.mapRevealed = true;
        this._addFloatingText(prop.x, prop.y - 20, '🗺️ ¡PLANOS DEL CASTILLO EN EL RADAR!', '#facc15');
      } else if (roll < 0.78) {
        this.keycards++;
        this._addFloatingText(prop.x, prop.y - 20, '🔑 ¡TARJETA DE OFICIAL ENCONTRADA!', '#22d3ee');
      } else {
        this.grantRandomAbility(p, prop);
      }
    } else if (prop.type === 'COMPUTER') {
      let count = 0;
      for (const e of this.enemies) {
        if (e.sector === prop.sector && CAMERA_KINDS.has(e.kind)) {
          e.empTimer = 1200;
          e.suspicion = 0;
          count++;
        } else if (e.sector === prop.sector && (e.kind === ENEMY_KIND.TURRET || e.kind === ENEMY_KIND.TESLA_TURRET || e.kind === ENEMY_KIND.FLAME_TURRET || e.kind === ENEMY_KIND.MISSILE_TURRET)) {
          e.hackedTimer = 900;
          count++;
        }
      }
      const secDoor = this.level.doors.find((d) => d.sector === prop.sector && !d.open);
      if (secDoor) this._openDoor(secDoor, '💻 PUERTA HACKEADA');
      sfx.playHackSuccess();
      this._applySaboteurBonus(p);
      this._addFloatingText(prop.x, prop.y - 20, `💻 ¡SISTEMA HACKEADO! (${count} UNIDADES)`, '#38bdf8');
    } else if (prop.type === 'ARCHIVE' || prop.type === 'CLOCK') {
      this._sfx('loot');
      this._applySaboteurBonus(p);
      if (!this.level.mapRevealed && Math.random() < 0.4) {
        this.level.mapRevealed = true;
        this._addFloatingText(prop.x, prop.y - 20, '🗺️ ¡MAPA REVELADO!', '#facc15');
      } else {
        this._spawnPickup(prop.x, prop.y + 8, Math.random() < 0.5 ? 'AMMO' : 'GADGET');
        this._addFloatingText(prop.x, prop.y - 18, '📦 ¡DATOS Y SUMINISTROS!', '#38bdf8');
      }
    } else if (prop.type === 'ARMOR_RACK') {
      this._sfx('pickup');
      p.armor = Math.min(p.maxArmor, p.armor + 35);
      this._addFloatingText(prop.x, prop.y - 18, '🛡️ +35 BLINDAJE', '#60a5fa');
    } else if (prop.type === 'AMMO_PALLET') {
      this._sfx('pickup');
      for (const id of p.unlockedWeapons) {
        p.ammoInMag[id] = WEAPONS[id].magSize;
        if (p.reserveAmmo && p.reserveAmmo[id] !== Infinity) {
          p.reserveAmmo[id] = (p.reserveAmmo[id] || 0) + WEAPONS[id].magSize * 2;
        }
      }
      p.reloadTimer = 0;
      this._addFloatingText(prop.x, prop.y - 18, '🔫 MUNICIÓN RECARGADA', '#facc15');
    } else if (prop.type === 'MED_CABINET') {
      this._sfx('pickup');
      p.hp = Math.min(p.maxHp, p.hp + 35);
      this._addFloatingText(prop.x, prop.y - 18, '🏥 +35 SALUD', '#34d399');
    } else if (prop.type === 'FOUNTAIN') {
      this._sfx('pickup');
      p.stamina = Math.min(p.maxStamina, p.stamina + 35);
      p.hp = Math.min(p.maxHp, p.hp + 10);
      this._addFloatingText(prop.x, prop.y - 18, '⛲ AGUA FRESCA (+35 STAMINA)', '#38bdf8');
    } else if (prop.type === 'PLANT' || prop.type === 'FERN' || prop.type === 'BUNK' || prop.type === 'STATUE') {
      this._sfx('pickup');
      const roll = Math.random();
      if (prop.type === 'STATUE' && roll < 0.5) {
        this.grantRandomAbility(p, prop);
      } else if (roll < 0.45) {
        this._spawnPickup(prop.x, prop.y + 8, 'HEALTH');
        this._addFloatingText(prop.x, prop.y - 18, '¡OBJETO OCULTO!', '#34d399');
      } else if (roll < 0.82) {
        this._spawnPickup(prop.x, prop.y + 8, 'GADGET');
        this._addFloatingText(prop.x, prop.y - 18, '¡SUMINISTRO ENCONTRADO!', '#f97316');
      } else {
        this._addFloatingText(prop.x, prop.y - 18, 'SOLO POLVO Y TELARAÑAS', '#94a3b8');
      }
    }
  }

  _openDoor(door, msg) {
    if (door.open) return;
    door.open = true;
    for (const [r, c] of door.cells) {
      this.level.grid[r][c] = CELL.DOOR_OPEN;
      this.brokenTileHistory.push([r, c, CELL.DOOR_OPEN]);
    }
    this._sfx('door');
    this._spawnParticles(door.x, door.y, '#4ade80', 16, 2.4);
    this._addFloatingText(door.x, door.y - 20, msg, '#4ade80');
  }

  _updateDoors() {
    for (const door of this.level.doors) {
      if (door.open) continue;
      const alive = this.enemies.some((e) => e.sector === door.sector && COMBATANT_KINDS.has(e.kind));
      if (!alive) this._openDoor(door, 'SECTOR DESPEJADO — PUERTA ABIERTA');
    }
  }

  // ==================== OPERATIVO ====================
  _stepOperative(p, inp) {
    if (p && p.invulnTimer > 0) p.invulnTimer--;
    if (!inp || p.downed) {
      if (p) {
        p.sprinting = false;
        p.hiddenInPropId = null;
        const isRespawnMode = this.gameMode === GAME_MODE.EAGLE_RACE || this.gameMode === GAME_MODE.DEATHMATCH;
        if (p.downed && isRespawnMode && Array.isArray(this.level.spawnPoints)) {
          p.respawnTimer = (p.respawnTimer ?? 180) - 1;
          if (p.respawnTimer <= 0) {
            const corner = this.level.spawnPoints[p.slot % this.level.spawnPoints.length];
            p.x = corner.x;
            p.y = corner.y;
            p.downed = false;
            p.hp = p.maxHp;
            p.armor = Math.max(p.armor, 40);
            p.stamina = p.maxStamina;
            p.slowTimer = 0;
            p.invulnTimer = 95;
            p.respawnTimer = 0;
            for (const id of p.unlockedWeapons) p.ammoInMag[id] = WEAPONS[id].magSize;
            this._sfx('pickup');
            this._spawnParticles(p.x, p.y, '#38bdf8', 18, 2.8);
            this._addFloatingText(p.x, p.y - 22, '↻ ¡DE VUELTA!', '#38bdf8');
          }
        }
      }
      return;
    }

    if (p.slowTimer > 0) p.slowTimer--;
    if (p.recentKillsWindow > 0) {
      p.recentKillsWindow--;
      if (p.recentKillsWindow === 0) p.recentKillsCount = 0;
    }

    if (this.hasAbility(p, 'KINETIC_SHIELD') && this.frame % 36 === 0 && p.armor < p.maxArmor) {
      p.armor = Math.min(p.maxArmor, p.armor + 1);
    } else if (this.frame - (p.lastDamagedFrame || 0) > 420 && p.armor < 25 && this.frame % 20 === 0) {
      // Regeneración suave de escudo de reserva base (hasta 25) tras 7s fuera de combate
      p.armor = Math.min(25, p.armor + 1);
    }

    // Sincronizar mira y slot
    if (typeof inp.aimAngle === 'number') p.aimAngle = inp.aimAngle;
    if (typeof inp.aimOffX === 'number') p.aimOffX = inp.aimOffX;
    if (typeof inp.aimOffY === 'number') p.aimOffY = inp.aimOffY;
    if (typeof inp.activeSlot === 'number' && inp.activeSlot >= 0 && inp.activeSlot < p.hotbar.length) {
      p.activeSlot = inp.activeSlot;
      if (p.hotbar[p.activeSlot].kind === 'weapon') {
        p.lastWeaponId = p.hotbar[p.activeSlot].id;
      }
    }

    // ¡FIX ARMARIO!: Si está escondido dentro del armario y pulsa E (o Dash / Q), sale limpiamente y TERMINA el frame!
    if (p.hiddenInPropId) {
      p.stamina = Math.min(p.maxStamina, p.stamina + 0.6);
      if (inp.interact || inp.dash || inp.useJust) {
        this._exitWardrobe(p);
      }
      return;
    }

    if (p.dashCooldown > 0) p.dashCooldown--;
    if (p.fireCooldown > 0) p.fireCooldown--;
    if (p.gadgetCooldown > 0) p.gadgetCooldown--;

    const activeItem = this.getActiveSlotItem(p);
    const activeWpnId = activeItem.kind === 'weapon' ? activeItem.id : (p.lastWeaponId || 'PISTOL_S');
    const wpn = WEAPONS[activeWpnId] || WEAPONS.PISTOL_S;
    const reloadMult = this.hasAbility(p, 'CHRONO_REFLEX') ? 0.65 : 1.0;

    if (p.reloadTimer > 0) {
      p.reloadTimer--;
      // Recarga Activa (Active Reload): pulsar R en la zona dorada (38%-68%) recarga al instante con +15% daño!
      if (inp.reload && !p.activeReloadAttempted && p.reloadMax > 10) {
        const prog = 1 - p.reloadTimer / p.reloadMax;
        if (prog >= 0.38 && prog <= 0.68) {
          p.reloadTimer = 0;
          p.activeReloadBonus = true;
          this._sfx('pickup');
          this._addFloatingText(p.x, p.y - 22, '⚡ ¡RECARGA ACTIVA! +15% DAÑO', '#facc15');
        } else {
          p.activeReloadAttempted = true;
          this._addFloatingText(p.x, p.y - 18, 'RECARGA FALLIDA', '#94a3b8');
        }
      }
      if (p.reloadTimer === 0) {
        const res = p.reserveAmmo ? (p.reserveAmmo[wpn.id] ?? Infinity) : Infinity;
        if (res === Infinity) {
          p.ammoInMag[wpn.id] = wpn.magSize;
        } else {
          const needed = wpn.magSize - (p.ammoInMag[wpn.id] || 0);
          const take = Math.min(needed, res);
          p.ammoInMag[wpn.id] = (p.ammoInMag[wpn.id] || 0) + take;
          p.reserveAmmo[wpn.id] = res - take;
        }
        p.activeReloadAttempted = false;
        if (!p.activeReloadBonus) this._addFloatingText(p.x, p.y - 18, 'RECARGADO', '#e2e8f0');
      }
    } else if (inp.reload && p.ammoInMag[wpn.id] < wpn.magSize) {
      const res = p.reserveAmmo ? (p.reserveAmmo[wpn.id] ?? Infinity) : Infinity;
      if (res <= 0) {
        this._addFloatingText(p.x, p.y - 18, '⚠️ SIN MUNICIÓN DE RESERVA', '#f87171');
      } else {
        const dur = Math.max(12, Math.round(wpn.reloadFrames * reloadMult));
        p.reloadTimer = dur;
        p.reloadMax = dur;
        p.activeReloadAttempted = false;
        p.activeReloadBonus = false;
        this._sfx('reload');
      }
    }
    if (p.recoilOffset > 0) p.recoilOffset = Math.max(0, p.recoilOffset * 0.72 - 0.15);

    const mx = inp.mx || 0;
    const my = inp.my || 0;

    const dashCost = this.hasAbility(p, 'CHRONO_REFLEX') ? 11 : 18;
    if (inp.dash && p.dashCooldown <= 0 && p.dashTimer <= 0 && p.stamina >= dashCost) {
      const dirX = mx !== 0 || my !== 0 ? mx : Math.cos(p.aimAngle);
      const dirY = mx !== 0 || my !== 0 ? my : Math.sin(p.aimAngle);
      p.dashVx = dirX * 5.9;
      p.dashVy = dirY * 5.9;
      p.dashTimer = 11;
      p.dashCooldown = this.hasAbility(p, 'CHRONO_REFLEX') ? 25 : 46;
      p.stamina = Math.max(0, p.stamina - dashCost);
      p.cloaked = false;
      p.stillFrames = 0;
      this._sfx('dash');

      if (this.hasAbility(p, 'TESLA_DASH')) {
        this.shockwaves.push({ x: p.x, y: p.y, maxR: 78, color: '#38bdf8', life: 0, maxLife: 16 });
        for (const e of this.enemies) {
          if (Math.hypot(e.x - p.x, e.y - p.y) <= 78) {
            if (ENEMY_DEFS[e.kind].empable) {
              e.empTimer = Math.max(e.empTimer, 220);
              e.suspicion = 0;
            } else {
              e.fireCooldown = Math.max(e.fireCooldown, 75);
            }
          }
        }
      }
    }

    if (p.dashTimer > 0) {
      p.dashTimer--;
      if (p.dashTimer % 2 === 0) this.afterimages.push({ x: p.x, y: p.y, life: 12, maxLife: 12 });
      this._moveCircleEntity(p, p.dashVx, p.dashVy, false);
    } else {
      const wantsSprint = Boolean(inp.sprint) && (mx !== 0 || my !== 0) && p.stamina > 2;
      p.sprinting = wantsSprint;
      if (wantsSprint) {
        p.stamina = Math.max(0, p.stamina - 0.5);
        if (!this.hasAbility(p, 'GHOST_BOOTS') && this.frame % 18 === 0) {
          this._emitSoundPulse(p.x, p.y, 92);
        }
      } else {
        p.stamina = Math.min(p.maxStamina, p.stamina + 0.38 * p.speedMult);
      }

      const wpnWeight = activeItem.kind === 'weapon' ? (wpn.movePenalty || 1.0) : 1.0;
      const slowMult = (p.slowTimer > 0 ? 0.62 : 1.0) * (p.carryingBodyId ? 0.78 : 1.0) * wpnWeight;
      const targetSpeed = (wantsSprint ? 3.25 : 2.18) * p.speedMult * slowMult;
      // Inercia / interpolación suave para movimiento sedoso en cualquier dirección!
      const targetVx = mx * targetSpeed;
      const targetVy = my * targetSpeed;
      p.vx += (targetVx - p.vx) * 0.42;
      p.vy += (targetVy - p.vy) * 0.42;

      if (Math.hypot(p.vx, p.vy) > 0.08) {
        this._moveCircleEntity(p, p.vx, p.vy, false);
        p.walkAnim += wantsSprint ? 0.32 : 0.2;
        p.stillFrames = 0;
        p.cloaked = false;
      } else {
        p.vx = 0;
        p.vy = 0;
        p.stillFrames++;
        if (this.hasAbility(p, 'CHAMELEON_CLOAK') && p.stillFrames >= 55) {
          p.cloaked = true;
        }
      }
    }

    const col = Math.floor(p.x / TILE_SIZE);
    const row = Math.floor(p.y / TILE_SIZE);
    const nearPlant = this.level.props.some(
      (pr) => pr.type === 'PLANT' && pr.hp > 0 && Math.hypot(pr.x - p.x, pr.y - p.y) < 26
    );
    p.inBush = this.level.grid[row]?.[col] === CELL.BUSH || nearPlant;

    // Cobertura interactiva al pegarse a cajas bajas o estanterías sin correr
    let nearCover = false;
    if (!p.sprinting) {
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const cc = this.level.grid[row + dr]?.[col + dc];
        if (cc === CELL.LOW_COVER || cc === CELL.CRATE || cc === CELL.BOOKSHELF) {
          nearCover = true;
          break;
        }
      }
    }
    p.inCover = nearCover;

    // Huellas de sangre al pisar charcos frescos
    if (this.frame % 12 === 0 && Array.isArray(this.level.bloodStains)) {
      if (this.level.bloodStains.some((bs) => Math.hypot(bs.x - p.x, bs.y - p.y) <= 13)) {
        p.bloodySteps = 6;
      }
    }
    if (p.bloodySteps > 0 && Math.hypot(p.vx, p.vy) > 0.5 && this.frame % 10 === 0) {
      p.bloodySteps--;
      if (this.footprints) {
        this.footprints.push({ x: p.x, y: p.y, angle: Math.atan2(p.vy, p.vx), life: 420 });
        if (this.footprints.length > 80) this.footprints.shift();
      }
    }

    if (p.carryingBodyId) {
      const cb = (this.bodies || []).find((bd) => bd.id === p.carryingBodyId);
      if (cb) {
        cb.x = p.x - Math.cos(p.aimAngle) * 10;
        cb.y = p.y - Math.sin(p.aimAngle) * 10;
      } else {
        p.carryingBodyId = null;
      }
    }
    if (p.disguised && p.sprinting) {
      p.disguised = false;
      this._addFloatingText(p.x, p.y - 20, '🧥 ¡DISFRAZ DESCUBIERTO POR CORRER!', '#f87171');
    }
    if (inp.orderJust && this.allies && this.allies.length > 0) {
      const orderCycle = ['FOLLOW', 'HOLD', 'ATTACK'];
      this.allyOrder = orderCycle[(orderCycle.indexOf(this.allyOrder || 'FOLLOW') + 1) % orderCycle.length];
      const lbl = this.allyOrder === 'FOLLOW' ? 'SEGUIR' : this.allyOrder === 'HOLD' ? 'CUBRIR ZONA' : 'ATACAR';
      this._addFloatingText(p.x, p.y - 24, `🧑‍✈️ ORDEN ALIADO: ${lbl}`, '#4ade80');
    }
    if (inp.pingJust && this.pings) {
      this.pings.push({
        x: p.x + p.aimOffX,
        y: p.y + p.aimOffY,
        by: p.name,
        color: p.color || '#facc15',
        life: 240,
      });
      this._sfx('c4beep');
    }

    if (inp.interact) this._interact(p);
    if (p.meleeCooldown > 0) p.meleeCooldown--;
    if (p.lastShotRevealTimer > 0) p.lastShotRevealTimer--;
    if (inp.meleeJust && (p.meleeCooldown || 0) <= 0) {
      this._performMeleeBackstab(p);
    }
    if (p.sprinting && this.frame % 18 === 0) {
      this._emitNoise(p.x, p.y, 78, p.slot);
    }

    if (p.mgHeat > 0 && (!inp.useHeld || activeWpnId !== 'MG42')) {
      p.mgHeat = Math.max(0, p.mgHeat - 0.0025);
    }
    // TECLA Q: Dispara el arma activa O usa el objeto/gadget seleccionado en los slots 1..0!
    if (activeItem.kind === 'weapon') {
      if ((wpn.auto ? inp.useHeld : inp.useJust) && p.fireCooldown <= 0 && p.reloadTimer <= 0) {
        if (p.ammoInMag[wpn.id] > 0) {
          p.cloaked = false;
          p.stillFrames = 0;
          this._fireOperativeWeapon(p, wpn);
        } else {
          const res = p.reserveAmmo ? (p.reserveAmmo[wpn.id] ?? Infinity) : Infinity;
          if (res > 0) {
            p.reloadTimer = Math.max(12, Math.round(wpn.reloadFrames * reloadMult));
            this._sfx('reload');
          } else {
            this._addFloatingText(p.x, p.y - 18, '⚠️ SIN MUNICIÓN', '#f87171');
            p.fireCooldown = 18;
          }
        }
      }
      // Tecla G/X opcional para lanzar rápido el primer gadget con cargas aunque tengas un arma en mano
      if (inp.altGadgetJust && p.gadgetCooldown <= 0) {
        const firstGad = p.hotbar.find((s) => s.kind === 'gadget' && (p.gadgetCharges[s.id] ?? 0) > 0);
        if (firstGad) this._useSpecificGadget(p, firstGad.id);
      }
    } else if (activeItem.kind === 'gadget') {
      if ((inp.useJust || inp.altGadgetJust) && p.gadgetCooldown <= 0) {
        p.cloaked = false;
        p.stillFrames = 0;
        this._useSpecificGadget(p, activeItem.id);
      }
    }
  }

  _fireOperativeWeapon(p, wpn) {
    p.ammoInMag[wpn.id]--;
    p.fireCooldown = wpn.fireDelay;
    p.recoilOffset = Math.min(8, (p.recoilOffset || 0) + (wpn.id === 'SHOTGUN' || wpn.id === 'KAR98' ? 5.5 : 3.2));
    p.lastShotRevealTimer = 110;
    if (p.disguised) {
      p.disguised = false;
      this._addFloatingText(p.x, p.y - 20, '🧥 ¡DISFRAZ PERDIDO AL DISPARAR!', '#f87171');
    }
    const hasSuppress = wpn.id === 'MP40' && this.weaponUpgrades?.has('SUPPRESS_MP40');
    const noiseR = hasSuppress ? 48 : (wpn.noiseRadius || 120);
    this._emitNoise(p.x, p.y, noiseR, p.slot);
    if (wpn.type === 'bullet' && this.casings && !this.settings?.performanceMode) {
      const side = p.aimAngle + Math.PI / 2;
      this.casings.push({
        x: p.x + Math.cos(side) * 6,
        y: p.y + Math.sin(side) * 6,
        vx: Math.cos(side) * (0.8 + Math.random() * 0.9),
        vy: Math.sin(side) * (0.8 + Math.random() * 0.9),
        life: 260,
      });
      if (this.casings.length > 90) this.casings.shift();
    }
    if (p.ammoInMag[wpn.id] === 0) {
      const res = p.reserveAmmo ? (p.reserveAmmo[wpn.id] ?? Infinity) : Infinity;
      if (res > 0) {
        const fastRel = this.weaponUpgrades?.has('FAST_RELOAD') ? 0.7 : 1.0;
        const reloadMult = (this.hasAbility(p, 'CHRONO_REFLEX') ? 0.65 : 1.0) * fastRel;
        p.reloadTimer = Math.max(12, Math.round(wpn.reloadFrames * reloadMult));
      }
    }

    const hasOptics = this.hasAbility(p, 'PIERCING_OPTICS');
    const hasIncendiary = this.hasAbility(p, 'INCENDIARY_ROUNDS');
    const apBonus = (this.weaponUpgrades?.has('AP_ROUNDS') ? 1.2 : 1.0) * (p.activeReloadBonus ? 1.15 : 1.0);
    if (p.ammoInMag[wpn.id] === 0) p.activeReloadBonus = false;
    if (wpn.id === 'MG42') p.mgHeat = Math.min(0.12, (p.mgHeat || 0) + 0.006);
    const extraSpread = wpn.id === 'MG42' ? (p.mgHeat || 0) : 0;

    for (let i = 0; i < wpn.pellets; i++) {
      const angle = p.aimAngle + (Math.random() - 0.5) * (wpn.spread + extraSpread) * 2;
      const spd = wpn.speed * (hasOptics ? 1.15 : 1.0);
      this.bullets.push({
        type: wpn.type,
        x: p.x + Math.cos(angle) * 14,
        y: p.y + Math.sin(angle) * 14,
        prevX: p.x,
        prevY: p.y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        damage: Math.round(wpn.damage * p.damageMult * apBonus),
        wallDamage: wpn.wallDamage,
        pierceShield: wpn.pierceShield || hasOptics,
        pierce: (wpn.pierce || 0) + (hasOptics && wpn.type === 'bullet' ? 1 : 0),
        incendiary: hasIncendiary,
        empStun: wpn.type === 'tesla' ? 150 : 0,
        ownerSlot: p.slot,
        hitIds: null,
        blastRadius: wpn.blastRadius || 0,
        fromPlayer: true,
        color: wpn.type === 'tesla' ? '#38bdf8' : hasIncendiary && wpn.type === 'bullet' ? '#fb923c' : wpn.tracerColor,
        life: wpn.life || 52,
        maxLife: wpn.life || 52,
        traveled: 0,
      });
    }

    const sfxName = {
      PISTOL_S: 'silenced', MP40: 'smg', SHOTGUN: 'shotgun', FG42: 'heavy',
      KAR98: 'sniper', MG42: 'mg', FLAMER: 'flame', PANZER: 'rocket', TESLA_GUN: 'emp',
    }[wpn.id];
    if (wpn.id !== 'FLAMER' || this.frame % 8 === 0) this._sfx(sfxName);

    if (p.slot === this.localSlot) {
      const kick = { SHOTGUN: 3.2, FG42: 2.2, KAR98: 3.5, MG42: 1.6, PANZER: 4.5, TESLA_GUN: 2.0 }[wpn.id] || 0;
      this.camera.shake = Math.max(this.camera.shake, kick);
    }
    if (this.frame % 4 === 0 || wpn.type !== 'flame') this._emitSoundPulse(p.x, p.y, wpn.noiseRadius);
    if (wpn.type !== 'flame') {
      this._spawnParticles(p.x + Math.cos(p.aimAngle) * 15, p.y + Math.sin(p.aimAngle) * 15, wpn.tracerColor, 3, 1.6);
    }
  }

  _useSpecificGadget(p, gKey) {
    const cfg = GADGETS[gKey];
    if (!cfg) return;
    if ((p.gadgetCharges[gKey] ?? 0) <= 0) {
      this._addFloatingText(p.x, p.y - 20, `SIN ${cfg.shortName}`, '#f87171');
      return;
    }

    // Objeto instantáneo: Inyector Médico (+65 HP)
    if (gKey === 'MED_PEN') {
      p.gadgetCharges[gKey]--;
      p.gadgetCooldown = 25;
      p.hp = Math.min(p.maxHp, p.hp + 65);
      p.slowTimer = 0;
      this._sfx('loot');
      this._spawnParticles(p.x, p.y, '#34d399', 16, 2.4);
      this._addFloatingText(p.x, p.y - 20, '💉 +65 SALUD', '#34d399');
      return;
    }

    // Objeto instantáneo: Placa de Blindaje (+50 Escudo)
    if (gKey === 'ARMOR_PLATE') {
      if (p.armor >= p.maxArmor) {
        this._addFloatingText(p.x, p.y - 20, '🛡️ ESCUDO AL MÁXIMO', '#60a5fa');
        return;
      }
      p.gadgetCharges[gKey]--;
      p.gadgetCooldown = 24;
      p.armor = Math.min(p.maxArmor, p.armor + 50);
      this._sfx('pickup');
      this._spawnParticles(p.x, p.y, '#60a5fa', 14, 2.2);
      this._addFloatingText(p.x, p.y - 20, '🛡️ +50 ESCUDO', '#60a5fa');
      return;
    }

    p.gadgetCharges[gKey]--;
    p.gadgetCooldown = 26;

    // Lanza hacia la mira comprobando colisión con muros altos para no atravesar paredes!
    const maxThrow = cfg.aimMaxDist ?? cfg.aimDist ?? (gKey === 'C4' ? 54 : 175);
    const aimDist = Math.min(maxThrow, Math.max(36, Math.hypot(p.aimOffX, p.aimOffY)));
    const ray = castVisionRay(this.level, p.x, p.y, p.aimAngle, aimDist);
    const safeDist = ray.hit ? Math.max(12, ray.dist - 10) : aimDist;
    const tx = p.x + Math.cos(p.aimAngle) * aimDist;
    const ty = p.y + Math.sin(p.aimAngle) * aimDist;

    if (gKey === 'DECOY') {
      this.decoys.push({
        x: p.x + Math.cos(p.aimAngle) * safeDist,
        y: p.y + Math.sin(p.aimAngle) * safeDist,
        fuse: cfg.fuseFrames,
        radius: cfg.radius,
        damage: cfg.damage,
      });
      this._sfx('pickup');
      this.sayPlayer(p, pickPlayerLine('DUCK_THROWN'), 165);
      return;
    }

    const flightFrames = gKey === 'C4' ? 7 : 13;
    this.thrownGadgets.push({
      kind: gKey, fromEnemy: false, ownerSlot: p.slot,
      x: p.x, y: p.y, startX: p.x, startY: p.y, targetX: tx, targetY: ty,
      vx: (tx - p.x) / flightFrames,
      vy: (ty - p.y) / flightFrames,
      flightLeft: flightFrames,
      travelProgress: 0, fuse: cfg.fuseFrames, maxFuse: cfg.fuseFrames,
    });
    this._sfx(gKey === 'C4' ? 'c4plant' : 'dash');
  }

  _updateDecoys() {
    for (let i = this.decoys.length - 1; i >= 0; i--) {
      const d = this.decoys[i];
      d.fuse--;
      if (d.fuse % 28 === 0) {
        this._sfx('c4beep');
        this._addFloatingText(d.x, d.y - 12, '🦆 ¡CUAC!', '#fde047');
        // Atraer a todos los guardias cercanos hacia el patito!
        for (const e of this.enemies) {
          if (e.empTimer > 0 || ENEMY_DEFS[e.kind].stationary) continue;
          if (Math.hypot(e.x - d.x, e.y - d.y) <= 240) {
            e.aiState = 'SUSPICIOUS';
            e.investigateX = d.x;
            e.investigateY = d.y;
            e.alertMemory = 200;
            if (Math.random() < 0.35) {
              this.sayEnemy(e, pickEnemyReaction('DECOY_LURED'), 155);
            }
          }
        }
      }
      if (d.fuse <= 0) {
        this._explode(d.x, d.y, d.radius, d.damage, { big: true, coreDamage: 150, color: '#fde047' });
        this.decoys.splice(i, 1);
      }
    }
  }

  _updateHazards() {
    // Nubes de gas tóxico (del Químico)
    const gas = this.level.gasClouds;
    for (let i = gas.length - 1; i >= 0; i--) {
      const g = gas[i];
      g.life--;
      if (g.life <= 0) {
        gas.splice(i, 1);
        continue;
      }
      if (this.frame % 18 === 0) {
        for (const op of this.players) {
          if (op.downed || op.hiddenInPropId || op.dashTimer > 0) continue;
          if (Math.hypot(op.x - g.x, op.y - g.y) <= g.r) {
            this._damageOperative(op, 6);
            op.slowTimer = Math.max(op.slowTimer, 30);
          }
        }
      }
    }

    // Impactos aéreos de Mortero (con diana de aviso)
    const strikes = this.level.mortarStrikes;
    for (let i = strikes.length - 1; i >= 0; i--) {
      const ms = strikes[i];
      ms.fuse--;
      if (ms.fuse <= 0) {
        this._explode(ms.x, ms.y, ms.r, ms.damage, { fromEnemy: true, color: '#ef4444' });
        strikes.splice(i, 1);
      }
    }
  }

  // ==================== GADGETS Y EXPLOSIONES ====================
  _updateGadgets() {
    for (let i = this.thrownGadgets.length - 1; i >= 0; i--) {
      const g = this.thrownGadgets[i];
      if (g.travelProgress < 1) {
        if (typeof g.flightLeft === 'number' && typeof g.vx === 'number') {
          g.flightLeft--;
          const totalF = g.kind === 'C4' ? 7 : 13;
          g.travelProgress = Math.min(1, 1 - g.flightLeft / totalF);
          const nx = g.x + g.vx;
          const nc = Math.floor(nx / TILE_SIZE);
          const curR = Math.floor(g.y / TILE_SIZE);
          if (nc <= 0 || nc >= this.level.cols - 1 || isCellOpaque(this.level.grid[curR]?.[nc])) {
            g.vx *= -0.42;
            this._sfx('ping', false, g.x, g.y);
          } else {
            g.x = nx;
          }
          const ny = g.y + g.vy;
          const nr = Math.floor(ny / TILE_SIZE);
          const curC = Math.floor(g.x / TILE_SIZE);
          if (nr <= 0 || nr >= this.level.rows - 1 || isCellOpaque(this.level.grid[nr]?.[curC])) {
            g.vy *= -0.42;
            this._sfx('ping', false, g.x, g.y);
          } else {
            g.y = ny;
          }
          if (g.flightLeft <= 0) g.travelProgress = 1;
        } else {
          // Proyectiles enemigos (ej. GAS) con rebote simple en muros opacos
          const nextProg = Math.min(1, g.travelProgress + 0.08);
          const nx = g.startX + (g.targetX - g.startX) * nextProg;
          const ny = g.startY + (g.targetY - g.startY) * nextProg;
          const nr = Math.floor(ny / TILE_SIZE);
          const nc = Math.floor(nx / TILE_SIZE);
          if (isCellOpaque(this.level.grid[nr]?.[nc])) {
            g.travelProgress = 1;
          } else {
            g.travelProgress = nextProg;
            g.x = nx;
            g.y = ny;
          }
        }
      } else {
        g.fuse--;
        if (g.kind === 'C4' && g.fuse > 0 && g.fuse % 18 === 0) this._sfx('c4beep');
        if (g.fuse <= 0) {
          this._detonateGadget(g);
          this.thrownGadgets.splice(i, 1);
        }
      }
    }
  }

  _detonateGadget(g) {
    if (g.fromEnemy) {
      if (g.kind === 'GAS') {
        this._sfx('smoke');
        this.level.gasClouds.push({ x: g.x, y: g.y, r: 54, life: 360, maxLife: 360 });
        this._spawnParticles(g.x, g.y, '#84cc16', 18, 2.2);
      } else {
        this._explode(g.x, g.y, 72, g.damage || 45, { fromEnemy: true });
      }
      return;
    }
    const cfg = GADGETS[g.kind];
    if (g.kind === 'EMP') {
      this._sfx('emp');
      this.shockwaves.push({ x: g.x, y: g.y, maxR: cfg.radius, color: '#38bdf8', life: 0, maxLife: 22 });
      this._spawnParticles(g.x, g.y, '#67e8f9', 22, 3.4);
      let affected = 0;
      for (const e of this.enemies) {
        if (Math.hypot(e.x - g.x, e.y - g.y) > cfg.radius) continue;
        // La onda PEM no atraviesa muros opacos a otra habitación
        if (!hasDirectLineOfSight(this.level, g.x, g.y, e.x, e.y)) continue;
        if (ENEMY_DEFS[e.kind].empable) {
          e.empTimer = cfg.empFrames;
          e.suspicion = 0;
          e.aimTimer = 0;
          affected++;
          if (Math.random() < 0.5) this.sayEnemy(e, pickEnemyReaction('EMP_HIT'), 150);
          if (e.kind === ENEMY_KIND.DRONE) e.hp -= 26;
        } else {
          e.fireCooldown = Math.max(e.fireCooldown, 90);
          e.aimTimer = 0;
        }
      }
      if (affected > 0) this._addFloatingText(g.x, g.y - 14, `PEM: ${affected} DESACTIVADOS`, '#38bdf8');
      return;
    }
    if (g.kind === 'SMOKE') {
      this._sfx('smoke');
      this.level.smokes.push({ x: g.x, y: g.y, r: cfg.radius, life: cfg.durationFrames, maxLife: cfg.durationFrames });
      this._spawnParticles(g.x, g.y, '#cbd5e1', 20, 2.2);
      return;
    }
    const isC4 = g.kind === 'C4';
    this._explode(g.x, g.y, cfg.radius, cfg.damage, { big: isC4, coreDamage: isC4 ? 190 : 115, playerDemolition: isC4, ownerSlot: g.ownerSlot });
  }

  _explode(x, y, radius, damage, opts = {}) {
    const { fromEnemy = false, neutral = false, big = false, coreDamage = 0, color = '#f97316', playerDemolition = false, ownerSlot = null } = opts;
    this._sfx('explosion', big || radius > 70);
    const localP = this.player;
    if (localP && Math.hypot(localP.x - x, localP.y - y) < 420) {
      this.camera.shake = Math.max(this.camera.shake, big ? 11 : 7);
    }
    this._emitSoundPulse(x, y, 300);
    this._logAnomaly(x, y);
    if (this.craters && !this.settings?.performanceMode) {
      this.craters.push({ x, y, r: Math.min(34, radius * 0.45) });
      if (this.craters.length > 60) this.craters.shift();
    }
    this.shockwaves.push({ x, y, maxR: radius, color, life: 0, maxLife: 20 });
    this._spawnParticles(x, y, '#fb923c', big ? 32 : 20, 4.2);
    this._spawnParticles(x, y, '#64748b', 10, 2.0);

    let brokeBrick = false;
    const r0 = Math.max(1, Math.floor((y - radius) / TILE_SIZE));
    const r1 = Math.min(this.level.rows - 2, Math.floor((y + radius) / TILE_SIZE));
    const c0 = Math.max(1, Math.floor((x - radius) / TILE_SIZE));
    const c1 = Math.min(this.level.cols - 2, Math.floor((x + radius) / TILE_SIZE));
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if (Math.hypot((c + 0.5) * TILE_SIZE - x, (r + 0.5) * TILE_SIZE - y) > radius) continue;
        const cell = this.level.grid[r][c];
        if (
          cell === CELL.BRICK || cell === CELL.CRATE ||
          cell === CELL.LOW_COVER || cell === CELL.BARREL || cell === CELL.BOOKSHELF
        ) {
          this.level.hpGrid[r][c] -= damage * 1.6;
          if (this.level.hpGrid[r][c] <= 0 || cell !== CELL.BRICK) {
            if (cell === CELL.BRICK) brokeBrick = true;
            this._destroyMapTile(r, c);
          }
        }
      }
    }

    if (brokeBrick && playerDemolition && localP && Math.random() < 0.75) {
      this.sayPlayer(localP, pickPlayerLine('WALL_BREACH'), 165);
    }

    for (const pr of this.level.props) {
      if (pr.hp > 0 && PROP_TYPES[pr.type]?.destructible && Math.hypot(pr.x - x, pr.y - y) <= radius) {
        pr.hp = 0;
        this._spawnParticles(pr.x, pr.y, '#92400e', 8, 2.2);
      }
    }

    const core = this.level.eagleCore;
    if (!fromEnemy && core.alive && Math.hypot(core.x - x, core.y - y) <= radius + 26) {
      this._damageEagleCore(coreDamage || damage, ownerSlot);
    }

    // Dañar Generadores de Sabotaje si están en rango y línea de visión
    for (const mt of this.level.missionTargets || []) {
      if (mt.completed || mt.kind !== 'GENERATOR') continue;
      if (Math.hypot(mt.x - x, mt.y - y) <= radius + 18 && hasDirectLineOfSight(this.level, x, y, mt.x, mt.y)) {
        mt.hp -= damage;
        if (mt.hp <= 0) {
          mt.hp = 0;
          mt.completed = true;
          this._addFloatingText(mt.x, mt.y - 20, '⚡ ¡REACTOR DESTRUIDO!', '#facc15');
        }
      }
    }

    const enemyFactor = fromEnemy ? 0.5 : 1;
    for (let ei = this.enemies.length - 1; ei >= 0; ei--) {
      const e = this.enemies[ei];
      const d = Math.hypot(e.x - x, e.y - y);
      if (d > radius + e.radius) continue;
      if (!hasDirectLineOfSight(this.level, x, y, e.x, e.y)) continue;
      const fall = 1 - Math.min(1, d / (radius + e.radius)) * 0.45;
      e.hp -= Math.round(damage * fall * enemyFactor);
      if (e.hp <= 0) this._killEnemy(ei, ownerSlot);
      else if (!CAMERA_KINDS.has(e.kind) && e.kind !== ENEMY_KIND.LASER) {
        e.aiState = 'ALERT';
        e.alertMemory = 360;
        e.investigateX = x;
        e.investigateY = y;
      }
    }

    if ((this.gameMode === GAME_MODE.EAGLE_RACE || this.gameMode === GAME_MODE.DEATHMATCH) && ownerSlot !== null) {
      for (const op of this.players) {
        if (!this._canHarmOperative(ownerSlot, op) || op.downed || op.dashTimer > 2 || op.hiddenInPropId) continue;
        const d = Math.hypot(op.x - x, op.y - y);
        if (d > radius + op.radius) continue;
        if (!hasDirectLineOfSight(this.level, x, y, op.x, op.y)) continue;
        const fall = 1 - Math.min(1, d / (radius + op.radius)) * 0.5;
        this._damageOperative(op, Math.round(damage * fall), ownerSlot);
      }
    }

    if (fromEnemy || neutral) {
      const pf = neutral ? 0.55 : 1;
      for (const op of this.players) {
        if (op.downed || op.dashTimer > 2 || op.hiddenInPropId) continue;
        const d = Math.hypot(op.x - x, op.y - y);
        if (d > radius + op.radius) continue;
        if (!hasDirectLineOfSight(this.level, x, y, op.x, op.y)) continue;
        const fall = 1 - Math.min(1, d / (radius + op.radius)) * 0.5;
        this._damageOperative(op, Math.round(damage * fall * pf));
      }
    }
  }

  _processPendingExplosions() {
    let guard = 0;
    while (this.pendingExplosions.length > 0 && guard < 20) {
      const ex = this.pendingExplosions.shift();
      this._explode(ex.x, ex.y, ex.radius, ex.damage, ex);
      guard++;
    }
  }

  // ==================== BOTÍN Y 10 SLOTS ====================
  _openLootContainer(opener, box) {
    box.opened = true;
    this.levelSecrets++;
    this.totalSecrets++;
    this.upgradePoints = (this.upgradePoints || 0) + 1;
    this._sfx('loot');
    const def = LOOT_TYPES[box.typeKey] || LOOT_TYPES.CHEST_ORDNANCE;
    const bonusG = this.hasAbility(opener, 'SCAVENGER_MAGNET') ? 1 : 0;

    if (def.effect === 'ability') {
      for (const op of this.players) this.grantRandomAbility(op, box);
      return;
    }

    if (def.kind === 'locker' && def.weapon) {
      for (const op of this.players) {
        if (!op.unlockedWeapons.includes(def.weapon)) {
          op.unlockedWeapons.push(def.weapon);
        }
        op.ammoInMag[def.weapon] = WEAPONS[def.weapon].magSize;
        this.ensureHotbarEntry(op, 'weapon', def.weapon, op === opener);
      }
      opener.reloadTimer = 0;
      this.sayPlayer(opener, pickPlayerLine('LOOT_WEAPON'), 165);
    } else if (def.effect === 'duck') {
      opener.gadgetCharges.DECOY = (opener.gadgetCharges.DECOY ?? 0) + 2 + bonusG;
      this.ensureHotbarEntry(opener, 'gadget', 'DECOY', false);
    } else if (def.effect === 'medpen') {
      opener.gadgetCharges.MED_PEN = (opener.gadgetCharges.MED_PEN ?? 0) + 2 + bonusG;
      this.ensureHotbarEntry(opener, 'gadget', 'MED_PEN', false);
    } else if (def.effect === 'armor') {
      opener.armor = Math.min(opener.maxArmor, opener.armor + 60);
    } else if (def.effect === 'adrenaline') {
      opener.speedMult = Math.min(1.5, opener.speedMult + 0.12);
      opener.maxStamina += 20;
      opener.stamina = opener.maxStamina;
    } else if (def.effect === 'damage') {
      for (const op of this.players) op.damageMult += 0.25;
    } else if (def.effect === 'ordnance') {
      for (const g of ['C4', 'EMP', 'FRAG', 'SMOKE']) {
        opener.gadgetCharges[g] = (opener.gadgetCharges[g] ?? 0) + 2 + bonusG;
        this.ensureHotbarEntry(opener, 'gadget', g, false);
      }
    } else if (def.effect === 'vitality') {
      opener.maxHp += 25;
      opener.hp = opener.maxHp;
    }
    this._spawnParticles(box.x, box.y, def.color, 16, 2.5);
    this._addFloatingText(box.x, box.y - 18, def.label, def.color);
  }

  _spawnPickup(x, y, type) {
    this.level.pickups.push({ id: this._pickupId++, x, y, type, life: 1800 });
  }

  _updatePickups() {
    const list = this.level.pickups;
    for (let i = list.length - 1; i >= 0; i--) {
      const pk = list[i];
      pk.life--;
      if (pk.life <= 0) {
        list.splice(i, 1);
        continue;
      }
      for (const op of this.players) {
        if (op.downed || op.hiddenInPropId) continue;
        const d = Math.hypot(op.x - pk.x, op.y - pk.y);
        if (this.hasAbility(op, 'SCAVENGER_MAGNET') && d < 115 && d > 16) {
          pk.x += ((op.x - pk.x) / d) * 3.4;
          pk.y += ((op.y - pk.y) / d) * 3.4;
        }
        if (d <= 20) {
          this._applyPickup(op, pk);
          list.splice(i, 1);
          break;
        }
      }
    }
  }

  _applyPickup(op, pk) {
    const def = PICKUP_TYPES[pk.type] || PICKUP_TYPES.AMMO;
    if (pk.type === 'HEALTH') op.hp = Math.min(op.maxHp, op.hp + 40);
    else if (pk.type === 'ARMOR') op.armor = Math.min(op.maxArmor, op.armor + 40);
    else if (pk.type === 'AMMO') {
      for (const id of op.unlockedWeapons) {
        op.ammoInMag[id] = WEAPONS[id].magSize;
        if (op.reserveAmmo && op.reserveAmmo[id] !== Infinity) {
          op.reserveAmmo[id] = (op.reserveAmmo[id] || 0) + WEAPONS[id].magSize * 2;
        }
      }
      op.reloadTimer = 0;
    } else if (pk.type === 'GADGET') {
      const g = GADGET_ORDER[Math.floor(Math.random() * GADGET_ORDER.length)];
      op.gadgetCharges[g] = (op.gadgetCharges[g] ?? 0) + 1;
      this.ensureHotbarEntry(op, 'gadget', g, false);
    } else if (pk.type === 'KEYCARD') {
      this.keycards++;
    } else if (pk.type === 'SKILL') {
      this.grantRandomAbility(op, pk);
      this._sfx('loot');
      return;
    }
    this._sfx('pickup');
    this._addFloatingText(pk.x, pk.y - 14, def.label, def.color);
  }

  _updateSmokes() {
    const s = this.level.smokes;
    for (let i = s.length - 1; i >= 0; i--) {
      s[i].life--;
      if (s[i].life <= 0) s.splice(i, 1);
    }
  }

  // ==================== PROYECTILES ====================
  _updateBullets() {
    const lvl = this.level;
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.prevX = b.x;
      b.prevY = b.y;
      b.x += b.vx;
      b.y += b.vy;
      b.life--;
      b.traveled += Math.hypot(b.vx, b.vy);

      // Míxils guiats per torre / cap: giren suaument cap al jugador més proper
      if (b.homing && !b.fromPlayer) {
        const target = this._nearestStandingOperative(b.x, b.y);
        if (target) {
          const curA = Math.atan2(b.vy, b.vx);
          const spd = Math.hypot(b.vx, b.vy);
          const desA = Math.atan2(target.y - b.y, target.x - b.x);
          const nextA = curA + Math.max(-0.048, Math.min(0.048, angleDiff(curA, desA)));
          b.vx = Math.cos(nextA) * spd;
          b.vy = Math.sin(nextA) * spd;
        }
      }

      if (b.type === 'rocket' && this.frame % 2 === 0) {
        this.particles.push({ x: b.x, y: b.y, vx: (Math.random() - 0.5) * 0.4, vy: (Math.random() - 0.5) * 0.4, size: 3, color: '#94a3b8', life: 18 });
      }
      if (b.type === 'bullet' || b.type === 'tesla') {
        this.tracers.push({ x1: b.prevX, y1: b.prevY, x2: b.x, y2: b.y, color: b.color, life: b.type === 'tesla' ? 7 : 5 });
      }

      const kill = () => this.bullets.splice(i, 1);
      const boom = () => {
        this._explode(b.x - b.vx, b.y - b.vy, b.blastRadius || 58, b.damage, {
          fromEnemy: !b.fromPlayer, coreDamage: b.damage, big: true, ownerSlot: b.ownerSlot,
        });
        kill();
      };

      if (b.life <= 0) {
        if (b.type === 'rocket') boom();
        else kill();
        continue;
      }

      const c = Math.floor(b.x / TILE_SIZE);
      const r = Math.floor(b.y / TILE_SIZE);
      if (r < 0 || r >= lvl.rows || c < 0 || c >= lvl.cols) {
        kill();
        continue;
      }

      const cell = lvl.grid[r][c];
      if (cell === CELL.STEEL || cell === CELL.DOOR) {
        if (b.type === 'rocket') {
          boom();
          continue;
        }
        if (b.type === 'bullet') {
          this._spawnParticles(b.x, b.y, '#fde047', 5, 2.4);
          this._spawnParticles(b.x, b.y, '#e2e8f0', 3, 1.8);
          if (b.fromPlayer) this._sfx('ping', false, b.x, b.y);
        }
        kill();
        continue;
      }
      if (cell === CELL.EAGLE_CORE) {
        if (b.type === 'rocket') {
          boom();
          continue;
        }
        if (b.fromPlayer) {
          const mult = b.type === 'flame' ? 0.4 : b.pierceShield ? 1 : 0.55;
          this._damageEagleCore(Math.max(2, Math.round(b.damage * mult)), b.ownerSlot);
        }
        this._spawnParticles(b.x, b.y, '#facc15', 3, 2.0);
        kill();
        continue;
      }
      if (
        cell === CELL.BRICK || cell === CELL.CRATE ||
        cell === CELL.LOW_COVER || cell === CELL.BARREL || cell === CELL.BOOKSHELF
      ) {
        if (cell === CELL.LOW_COVER && (b.type === 'flame' || b.traveled < 30)) {
          // Pasa sobre el saco inmediato
        } else {
          if (b.type === 'rocket') {
            boom();
            continue;
          }
          let dmg = b.wallDamage || 10;
          if (b.type === 'flame' && (cell === CELL.CRATE || cell === CELL.BARREL || cell === CELL.BOOKSHELF)) dmg *= 3;
          lvl.hpGrid[r][c] -= dmg;
          if (b.type === 'bullet') {
            this._spawnParticles(b.x, b.y, cell === CELL.BOOKSHELF ? '#fde68a' : cell === CELL.BRICK ? '#b9412c' : '#b45309', 4, 1.8);
          }
          if (lvl.hpGrid[r][c] <= 0) this._destroyMapTile(r, c);
          kill();
          continue;
        }
      }

      // Colisión de proyectiles con mobiliario destructible (cajas, armarios, bidones de aceite, ordenadores...)
      let hitProp = false;
      for (const pr of lvl.props) {
        if (pr.hp <= 0) continue;
        const pDef = PROP_TYPES[pr.type];
        if (!pDef?.destructible) continue;
        if (Math.hypot(b.x - pr.x, b.y - pr.y) > 13) continue;
        if (b.type === 'rocket') {
          boom();
          hitProp = true;
          break;
        }
        pr.hp -= b.wallDamage || b.damage || 12;
        this._spawnParticles(b.x, b.y, '#cbd5e1', 3, 1.5);
        if (pr.hp <= 0) this._destroyProp(pr);
        kill();
        hitProp = true;
        break;
      }
      if (hitProp) continue;

      if (b.fromPlayer) {
        let consumed = false;
        // En modo Versus (Carrera o Deathmatch), las balas de un jugador también pueden dañar a rivales!
        if (this.gameMode === GAME_MODE.EAGLE_RACE || this.gameMode === GAME_MODE.DEATHMATCH) {
          for (const op of this.players) {
            if (!this._canHarmOperative(b.ownerSlot, op)) continue;
            if (op.downed || op.dashTimer > 2 || op.hiddenInPropId || op.invulnTimer > 0) continue;
            if (Math.hypot(b.x - op.x, b.y - op.y) > op.radius + 3) continue;
            if (b.type === 'rocket') {
              boom();
              consumed = true;
              break;
            }
            if (b.type === 'tesla') {
              op.stamina = Math.max(0, op.stamina - 22);
              op.slowTimer = Math.max(op.slowTimer, 55);
            }
            this._damageOperative(op, b.damage, b.ownerSlot);
            kill();
            consumed = true;
            break;
          }
          if (consumed) continue;
        }
        // Impacto en Generadores de Sabotaje (misión principal)
        for (const mt of this.level.missionTargets || []) {
          if (mt.completed || mt.kind !== 'GENERATOR') continue;
          if (Math.hypot(b.x - mt.x, b.y - mt.y) <= 20) {
            if (b.type === 'rocket') {
              boom();
            } else {
              mt.hp -= b.damage;
              this._spawnParticles(mt.x, mt.y, '#facc15', 5, 2.2);
              if (mt.hp <= 0) {
                mt.hp = 0;
                mt.completed = true;
                this._sfx('explosion', false, mt.x, mt.y);
                this._addFloatingText(mt.x, mt.y - 22, '⚡ ¡REACTOR DESTRUIDO!', '#facc15');
              }
              kill();
            }
            consumed = true;
            break;
          }
        }
        if (consumed) continue;
        // Impacto en Antenas de Radio secundarias
        for (const obj of this.level.objectives || []) {
          if (obj.completed || obj.kind !== 'RADIO_ANTENNA') continue;
          if (Math.hypot(b.x - obj.x, b.y - obj.y) <= 18) {
            obj.hp -= b.damage;
            this._spawnParticles(obj.x, obj.y, '#38bdf8', 5, 2.0);
            if (obj.hp <= 0) {
              const atkOp = this.players.find((pl) => pl.slot === b.ownerSlot) || this.player;
              if (atkOp) this._completeObjective(atkOp, obj);
            }
            kill();
            consumed = true;
            break;
          }
        }
        if (consumed) continue;
        for (let ei = this.enemies.length - 1; ei >= 0; ei--) {
          const e = this.enemies[ei];
          if (b.hitIds && b.hitIds.has(e.id)) continue;
          if (Math.hypot(b.x - e.x, b.y - e.y) > e.radius + 3) continue;
          if (b.type === 'rocket') {
            boom();
            consumed = true;
            break;
          }
          const id = e.id;
          this._hitEnemyWithBullet(ei, b);
          if (b.pierce > 0) {
            b.pierce--;
            if (!b.hitIds) b.hitIds = new Set();
            b.hitIds.add(id);
          } else {
            kill();
            consumed = true;
          }
          break;
        }
        if (consumed) continue;
      } else {
        let hit = false;
        for (const op of this.players) {
          if (op.downed || op.dashTimer > 2 || op.hiddenInPropId) continue;
          if (Math.hypot(b.x - op.x, b.y - op.y) > op.radius + 2) continue;
          if (b.type === 'rocket') {
            boom();
            hit = true;
            break;
          }
          if (b.type === 'tesla') {
            op.stamina = Math.max(0, op.stamina - 26);
            op.slowTimer = Math.max(op.slowTimer, 65);
            this._spawnParticles(op.x, op.y, '#38bdf8', 8, 2.2);
          }
          this._damageOperative(op, b.damage);
          if (b.type === 'bullet') this._spawnParticles(b.x, b.y, '#ef4444', 5, 2.0);
          kill();
          hit = true;
          break;
        }
        if (hit) continue;
      }
    }
  }

  _hitEnemyWithBullet(ei, b) {
    const e = this.enemies[ei];
    const def = ENEMY_DEFS[e.kind];
    let dmg = b.damage;

    if (b.empStun && def.empable) {
      e.empTimer = Math.max(e.empTimer, b.empStun);
    }

    if (b.incendiary && !def.mech) {
      if (e.burnTimer <= 0 && Math.random() < 0.45) {
        this.sayEnemy(e, pickEnemyReaction('ON_FIRE'), 140);
      }
      e.burnTimer = 150;
    }

    if (b.type === 'flame') {
      dmg = Math.round(dmg * (def.mech ? 0.4 : 1.5));
      if (!def.mech) {
        if (e.burnTimer <= 0 && Math.random() < 0.35) this.sayEnemy(e, pickEnemyReaction('ON_FIRE'), 140);
        e.burnTimer = 90;
      }
    } else if ((def.shield || (e.isBoss && (e.bossVariant?.phase === 'SHIELD_FRONT' || e.bossVariant?.phase === 'SUPREME_PHASE'))) && !b.pierceShield) {
      const incoming = Math.atan2(-b.vy, -b.vx);
      if (Math.abs(angleDiff(e.facing, incoming)) < 0.95) {
        dmg = Math.max(3, Math.round(dmg * 0.22));
        this._sfx('ping');
        this._spawnParticles(b.x, b.y, '#93c5fd', 4, 2.2);
      }
    } else if (def.armored && !b.pierceShield && e.empTimer <= 0) {
      dmg = Math.max(3, Math.round(dmg * (1 - def.armored)));
      if (def.mech) this._sfx('ping');
    }

    e.hp -= dmg;
    if (e.isBoss && !e.phase2Triggered && e.hp > 0 && e.hp <= e.maxHp * 0.5) {
      e.phase2Triggered = true;
      this.shockwaves.push({ x: e.x, y: e.y, maxR: 110, color: e.bossVariant?.color || '#ef4444', life: 0, maxLife: 24 });
      this._addFloatingText(e.x, e.y - 26, `⚠️ ¡${e.bossVariant?.title || 'BOSS'} EN FASE 2!`, '#facc15');
      const ph = e.bossVariant?.phase;
      if (ph === 'SUMMON_DRONES' || ph === 'SUPREME_PHASE') {
        for (let k = 0; k < 2; k++) {
          this.enemies.push({
            id: `bdrn_${this.depth}_${this._spawnedDroneSeq++}`,
            kind: ENEMY_KIND.DRONE,
            sector: e.sector,
            x: e.x + (k === 0 ? -24 : 24),
            y: e.y + 18,
            radius: 9, hp: 36, maxHp: 36,
            fov: Math.PI * 2, viewRange: 160,
            baseAngle: e.facing, facing: e.facing,
            waypoints: [{ x: e.x, y: e.y }], wpIndex: 0,
            suspicion: 1, aiState: 'ALERT', alertMemory: 420,
            empTimer: 0, burnTimer: 0, dodgeCooldown: 0, fireCooldown: 20, altCooldown: 0, burstLeft: 1,
            strafeDir: k === 0 ? 1 : -1, dmgMult: e.dmgMult || 1,
          });
        }
      } else if (ph === 'FIRE_RING') {
        for (let a = 0; a < 8; a++) {
          const ang = (a / 8) * Math.PI * 2;
          this.bullets.push({
            type: 'flame', fromPlayer: false,
            x: e.x + Math.cos(ang) * 14, y: e.y + Math.sin(ang) * 14,
            prevX: e.x, prevY: e.y,
            vx: Math.cos(ang) * 4.5, vy: Math.sin(ang) * 4.5,
            damage: 12, wallDamage: 4, color: '#f97316', life: 28, traveled: 0,
          });
        }
      }
    }
    if (b.type !== 'flame') {
      if (!def.mech && b.type !== 'tesla') {
        this._spawnBloodSplatter(b.x, b.y, 0.7, Math.atan2(b.vy, b.vx));
      } else {
        this._spawnParticles(b.x, b.y, b.type === 'tesla' ? '#38bdf8' : '#fbbf24', 4, 1.8);
      }
    }

    if (e.hp <= 0) {
      this._killEnemy(ei, b.ownerSlot);
    } else if (!CAMERA_KINDS.has(e.kind) && e.kind !== ENEMY_KIND.LASER && e.empTimer <= 0) {
      const nearest = this._nearestStandingOperative(e.x, e.y);
      e.aiState = 'ALERT';
      e.suspicion = 1;
      e.alertMemory = 360;
      if (nearest) {
        e.investigateX = nearest.x;
        e.investigateY = nearest.y;
      }
    }
  }

  _killEnemy(ei, killerSlot = null) {
    const e = this.enemies[ei];
    if (!e) return;
    const def = ENEMY_DEFS[e.kind];
    this.levelKills++;
    this.totalKills++;
    if (killerSlot !== null && killerSlot !== undefined) {
      const killerOp = this.players.find((pl) => pl.slot === killerSlot);
      if (killerOp) {
        if (!killerOp.stats) killerOp.stats = { pvpKills: 0, deaths: 0, coreDamage: 0, aiKills: 0 };
        killerOp.stats.aiKills++;
      }
    }

    for (const op of this.players) {
      if (!op.downed && (op.slot === killerSlot || killerSlot === null)) {
        if (this.hasAbility(op, 'VAMPIRIC_SERUM')) {
          op.hp = Math.min(op.maxHp, op.hp + 9);
        }
        op.recentKillsWindow = 130;
        op.recentKillsCount++;
        if (op.recentKillsCount === 3 && Math.random() < 0.75) {
          this.sayPlayer(op, pickPlayerLine('MULTI_KILL'), 160);
        }
      }
    }

    if (def.mech || e.kind === ENEMY_KIND.WATCHTOWER) {
      this._sfx('explosion', false);
      this._spawnParticles(e.x, e.y, '#f97316', 16, 3.0);
      if (CAMERA_KINDS.has(e.kind)) this._logAnomaly(e.x, e.y);
    } else {
      this._spawnBloodSplatter(e.x, e.y, 1.8);
      if (this.bodies) {
        this.bodies.push({
          id: `bd_${e.id}`,
          x: e.x,
          y: e.y,
          kind: e.kind,
          angle: e.facing || 0,
          hidden: false,
          isOfficer: e.kind === ENEMY_KIND.OFFICER,
          disguiseTaken: false,
        });
      }
    }

    if (e.kind === ENEMY_KIND.FLAMER) {
      this.pendingExplosions.push({ x: e.x, y: e.y, radius: 56, damage: 50, neutral: true, color: '#f97316' });
    } else if (e.kind === ENEMY_KIND.CHEMIST) {
      this.level.gasClouds.push({ x: e.x, y: e.y, r: 48, life: 260, maxLife: 260 });
    }

    if (e.kind === ENEMY_KIND.OFFICER) {
      this._spawnPickup(e.x, e.y, 'KEYCARD');
    } else {
      const roll = Math.random();
      const dropChance = def.mech ? 0.14 : 0.27;
      if (roll < dropChance) {
        const r2 = Math.random();
        const type =
          r2 < 0.08 ? 'SKILL' :
          r2 < 0.38 ? 'HEALTH' :
          r2 < 0.66 ? 'AMMO' :
          r2 < 0.85 ? 'ARMOR' : 'GADGET';
        this._spawnPickup(e.x, e.y, type);
      }
    }
    this.enemies.splice(ei, 1);
  }

  _spawnBloodSplatter(x, y, intensity = 1, angle = null) {
    const gore = this.settings?.goreLevel || 'normal';
    if (gore === 'off') {
      this._spawnParticles(x, y, '#cbd5e1', Math.round(3 * intensity), 1.6);
      return;
    }
    const isCarnage = gore === 'carnage';
    const count = Math.round((isCarnage ? 15 : 5) * intensity);
    for (let i = 0; i < count; i++) {
      const a = angle !== null && Math.random() < 0.65
        ? angle + (Math.random() - 0.5) * 0.9
        : Math.random() * Math.PI * 2;
      const spd = (0.7 + Math.random() * (isCarnage ? 3.8 : 2.1)) * Math.min(1.5, intensity);
      this.particles.push({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: isCarnage && Math.random() < 0.45 ? 3 : 2,
        color: Math.random() < 0.45 ? '#7f1d1d' : '#dc2626',
        life: (isCarnage ? 22 : 12) + Math.floor(Math.random() * 14),
      });
    }
    if (this.level && Array.isArray(this.level.bloodStains)) {
      const stains = isCarnage ? (intensity > 1.2 ? 4 : 2) : (intensity > 1.2 ? 2 : 1);
      for (let s = 0; s < stains; s++) {
        const a = angle !== null ? angle + (Math.random() - 0.5) * 1.1 : Math.random() * Math.PI * 2;
        const d = s === 0 ? 0 : 4 + Math.random() * 12;
        const drops = [];
        for (let k = 0; k < (isCarnage ? 4 : 2); k++) {
          const da = a + (Math.random() - 0.5) * 0.9;
          const dd = 4 + Math.random() * 11;
          drops.push({ dx: Math.round(Math.cos(da) * dd), dy: Math.round(Math.sin(da) * dd), r: 1 + Math.random() * 1.6 });
        }
        this.level.bloodStains.push({
          x: Math.round(x + Math.cos(a) * d),
          y: Math.round(y + Math.sin(a) * d),
          r: Math.round((s === 0 ? 5 : 3) + Math.random() * (isCarnage ? 5 : 3) * intensity),
          angle: a,
          drops,
        });
      }
      if (this.level.bloodStains.length > 260) {
        this.level.bloodStains.splice(0, this.level.bloodStains.length - 260);
      }
    }
  }

  _canHarmOperative(attackerSlot, targetOp) {
    const isPvp = this.gameMode === GAME_MODE.EAGLE_RACE || this.gameMode === GAME_MODE.DEATHMATCH;
    if (!isPvp || attackerSlot === null || attackerSlot === undefined) return false;
    if (targetOp.slot === attackerSlot) return false;
    if (this.raceTeamMode === 'ffa' || this.raceTeamMode === '1v1') return true;
    const atkOp = this.players.find((pl) => pl.slot === attackerSlot);
    const atkTeam = atkOp ? (atkOp.team || 'A') : (attackerSlot % 2 === 0 ? 'A' : 'B');
    return targetOp.team !== atkTeam;
  }

  _destroyProp(pr) {
    pr.hp = 0;
    const pDef = PROP_TYPES[pr.type];
    this._sfx('wall');
    this._spawnParticles(pr.x, pr.y, pDef?.explosive ? '#f97316' : '#a16207', 12, 2.5);
    if (pDef?.explosive) {
      this.pendingExplosions.push({ x: pr.x, y: pr.y, radius: 66, damage: 85, neutral: true, color: '#f97316' });
    } else if (pDef?.dropOnBreak && Math.random() < 0.7) {
      this._spawnPickup(pr.x, pr.y, pDef.dropOnBreak);
    }
  }

  _updateTraps() {
    const lvl = this.level;
    if (Array.isArray(lvl.floorTraps)) {
      for (const ft of lvl.floorTraps) {
        ft.timer = (ft.timer + 1) % ft.period;
        if (ft.timer >= 120 && ft.timer % 20 === 1) {
          for (const op of this.players) {
            if (op.downed || op.dashTimer > 2 || op.hiddenInPropId || op.invulnTimer > 0) continue;
            if (Math.hypot(op.x - ft.x, op.y - ft.y) <= 15) {
              op.slowTimer = Math.max(op.slowTimer, 40);
              this._damageOperative(op, 14);
              this._addFloatingText(op.x, op.y - 16, '🩸 ¡TRAMPA!', '#ef4444');
            }
          }
        }
      }
    }
    if (Array.isArray(lvl.wallTraps)) {
      for (const wt of lvl.wallTraps) {
        wt.timer = (wt.timer + 1) % wt.period;
        if (wt.timer === 0) {
          this.bullets.push({
            type: 'bullet',
            fromPlayer: false,
            x: wt.x + Math.cos(wt.angle) * 14,
            y: wt.y + Math.sin(wt.angle) * 14,
            prevX: wt.x,
            prevY: wt.y,
            vx: Math.cos(wt.angle) * 5.8,
            vy: Math.sin(wt.angle) * 5.8,
            damage: 18,
            wallDamage: 4,
            color: '#fb923c',
            life: 44,
            traveled: 0,
          });
        }
      }
    }
  }

  _damageOperative(op, amount, attackerSlot = null) {
    if (op.downed || op.hiddenInPropId || op.invulnTimer > 0) return;
    op.lastDamagedFrame = this.frame;
    if (op.slot === this.localSlot) {
      this.camera.shake = Math.max(this.camera.shake, 4);
      if (this.damageIndicators) {
        this.damageIndicators.push({ angle: Math.random() * Math.PI * 2, life: 28, maxLife: 28 });
      }
    }
    this._spawnBloodSplatter(op.x, op.y, 0.8);
    const prevHp = op.hp;
    if (op.armor > 0) {
      const absorbed = Math.min(op.armor, Math.round(amount * 0.7));
      op.armor -= absorbed;
      op.hp -= amount - absorbed;
    } else {
      op.hp -= amount;
    }
    if (prevHp >= 38 && op.hp > 0 && op.hp < 38) {
      this.sayPlayer(op, pickPlayerLine('LOW_HP'), 165);
    }
    if (op.hp <= 0) {
      op.hp = 0;
      op.downed = true;
      if (this.gameMode === GAME_MODE.EAGLE_RACE || this.gameMode === GAME_MODE.DEATHMATCH) {
        op.respawnTimer = this.gameMode === GAME_MODE.DEATHMATCH ? 180 : 240;
        if (!op.stats) op.stats = { pvpKills: 0, deaths: 0, coreDamage: 0, aiKills: 0 };
        op.stats.deaths++;
        const killer = attackerSlot !== null ? this.players.find((pl) => pl.slot === attackerSlot) : null;
        if (killer) {
          if (killer.slot !== op.slot) {
            if (!killer.stats) killer.stats = { pvpKills: 0, deaths: 0, coreDamage: 0, aiKills: 0 };
            killer.stats.pvpKills++;
            this.racePoints[killer.slot] = (this.racePoints[killer.slot] || 0) + 100;
          }
          this._addFloatingText(op.x, op.y - 20, `💀 ${killer.name} ABATIÓ A ${op.name} (4s)`, '#f87171');
        } else {
          this._addFloatingText(op.x, op.y - 20, `💀 ${op.name} · REAPARECE EN 4s`, '#f87171');
        }
      } else if (this.players.length > 1) {
        this._addFloatingText(op.x, op.y - 20, `¡${op.name} CAÍDO!`, '#ef4444');
      }
    }
  }

  _damageEagleCore(amount, attackerSlot = null) {
    const core = this.level.eagleCore;
    if (!core.alive) return;
    const wasAboveHalf = core.hp > core.maxHp * 0.5;
    const actualDmg = Math.min(core.hp, amount);
    core.hp = Math.max(0, core.hp - amount);
    if (this.gameMode === GAME_MODE.EAGLE_RACE && attackerSlot !== null) {
      const atkOp = this.players.find((pl) => pl.slot === attackerSlot);
      const team = atkOp ? (atkOp.team || 'A') : (attackerSlot % 2 === 0 ? 'A' : 'B');
      this.raceDamage[team] = (this.raceDamage[team] || 0) + actualDmg;
      this.racePoints[attackerSlot] = (this.racePoints[attackerSlot] || 0) + Math.ceil(actualDmg / 4);
      if (atkOp) {
        if (!atkOp.stats) atkOp.stats = { pvpKills: 0, deaths: 0, coreDamage: 0, aiKills: 0 };
        atkOp.stats.coreDamage += Math.round(actualDmg);
      }
    }
    if (this.gameMode === GAME_MODE.EAGLE_RACE && core.hp > 0 && this.eagleAttackNotifyCooldown <= 0) {
      this.eagleAttackNotifyCooldown = 240;
      const atkOp = attackerSlot !== null ? this.players.find((pl) => pl.slot === attackerSlot) : null;
      const who = atkOp ? atkOp.name : 'UN OPERATIVO';
      this.eagleAlertBanner = { text: `⚠️ ¡${who} ESTÁ DESTRUYENDO EL ÁGUILA!`, timer: 170 };
      this._sfx('alarm');
    }
    this._spawnParticles(core.x, core.y, '#facc15', 6, 2.8);
    if (wasAboveHalf && core.hp <= core.maxHp * 0.5 && core.hp > 0 && this.player) {
      this.sayPlayer(this.player, pickPlayerLine('EAGLE_DAMAGED'), 175);
    }
    if (core.hp <= 0) {
      core.alive = false;
      if (this.gameMode === GAME_MODE.EAGLE_RACE) {
        const winOp = this.players.find((p) => p.slot === attackerSlot) || this.player;
        const winTeam = attackerSlot !== null ? (attackerSlot % 2 === 0 ? 'A' : 'B') : 'A';
        this.raceWinner = {
          slot: winOp ? winOp.slot : 0,
          name: winOp ? winOp.name : 'OPERATIVO',
          team: winTeam,
          teamMode: this.raceTeamMode,
        };
      }
      for (const [c, r] of core.tiles) {
        this.level.grid[r][c] = CELL.RUBBLE;
        this.brokenTileHistory.push([r, c, CELL.RUBBLE]);
      }
      this.camera.shake = 16;
      this._sfx('explosion', true);
      this.shockwaves.push({ x: core.x, y: core.y, maxR: 160, color: '#facc15', life: 0, maxLife: 32 });
      this._spawnParticles(core.x, core.y, '#f97316', 50, 5.2);
      this._addFloatingText(core.x, core.y - 30, '¡NÚCLEO DEL ÁGUILA DESTRUIDO!', '#facc15');
    }
  }

  _updateRaceHordes() {
    const spawners = this.level.hordeSpawners;
    if (!Array.isArray(spawners) || spawners.length === 0) return;
    this.hordeTimer--;
    if (this.hordeTimer > 0) return;

    this.hordeWave++;
    this.hordeTimer = Math.max(200, 320 - this.hordeWave * 8);
    if (this.enemies.length >= 16) return;

    const diff = DIFFICULTY_PROFILES[this.settings.difficulty] || DIFFICULTY_PROFILES.soldier;
    const hordePool =
      this.hordeWave <= 2
        ? [ENEMY_KIND.PATROL, ENEMY_KIND.DOG, ENEMY_KIND.DRONE]
        : this.hordeWave <= 5
          ? [ENEMY_KIND.PATROL, ENEMY_KIND.DOG, ENEMY_KIND.FLAMER, ENEMY_KIND.ELITE, ENEMY_KIND.TESLA_TROOPER]
          : [ENEMY_KIND.ELITE, ENEMY_KIND.HEAVY, ENEMY_KIND.ASSASSIN, ENEMY_KIND.CHEMIST, ENEMY_KIND.TESLA_TROOPER];

    const count = Math.min(3, 16 - this.enemies.length);
    const core = this.level.eagleCore;
    for (let i = 0; i < count; i++) {
      const sp = spawners[(this.hordeWave + i * 3) % spawners.length];
      const kind = hordePool[Math.floor(Math.random() * hordePool.length)];
      const base = ENEMY_DEFS[kind];
      const targetOp = this._nearestStandingOperative(sp.x, sp.y) || core;
      this.enemies.push({
        id: `hw_${this.hordeWave}_${i}_${this.frame}`,
        kind,
        sector: 0,
        x: sp.x, y: sp.y, lastX: sp.x, lastY: sp.y, stuckFrames: 0,
        radius: base.radius,
        hp: Math.round(base.hp * diff.hpMult),
        maxHp: Math.round(base.hp * diff.hpMult),
        fov: base.fov,
        viewRange: base.viewRange,
        baseAngle: Math.atan2(targetOp.y - sp.y, targetOp.x - sp.x),
        facing: Math.atan2(targetOp.y - sp.y, targetOp.x - sp.x),
        sweepArc: 0.6,
        sweepSpeed: 0.02,
        waypoints: [sp, { x: core.x, y: core.y }],
        wpIndex: 1,
        suspicion: 1,
        aiState: 'ALERT',
        alertMemory: 600,
        investigateX: targetOp.x,
        investigateY: targetOp.y,
        fireCooldown: 25 + i * 8,
        altCooldown: 90,
        dodgeCooldown: 0,
        empTimer: 0,
        burnTimer: 0,
        strafeDir: i % 2 === 0 ? 1 : -1,
        strafeTimer: 45,
        aimTimer: 0,
        burstLeft: 3,
        tripCooldown: 0,
        visionPoly: [],
        dmgMult: diff.dmgMult,
        phase: i * 0.7,
      });
    }
    this._addFloatingText(core.x, core.y - 38, `⚠️ HORDA #${this.hordeWave}`, '#ef4444');
  }

  _destroyMapTile(r, c) {
    const prev = this.level.grid[r][c];
    if (
      prev !== CELL.BRICK && prev !== CELL.CRATE &&
      prev !== CELL.LOW_COVER && prev !== CELL.BARREL && prev !== CELL.BOOKSHELF
    ) {
      return;
    }
    const next = prev === CELL.BRICK ? CELL.RUBBLE : this.level.floorUnder[r][c];
    this.level.grid[r][c] = next;
    this.level.hpGrid[r][c] = 0;
    this.brokenTileHistory.push([r, c, next]);
    const wx = (c + 0.5) * TILE_SIZE;
    const wy = (r + 0.5) * TILE_SIZE;
    this._spawnParticles(wx, wy, prev === CELL.BOOKSHELF ? '#fef3c7' : prev === CELL.BRICK ? '#b9412c' : '#d97706', 12, 2.8);
    if (prev === CELL.BARREL) {
      this.pendingExplosions.push({ x: wx, y: wy, radius: 66, damage: 85, neutral: true, color: '#ef4444' });
    } else {
      this._sfx('wall');
    }
  }

  // ==================== ALERTAS ====================
  _emitNoise(x, y, radius, sourceSlot = null) {
    this._emitSoundPulse(x, y, radius);
  }

  _emitSoundPulse(x, y, radius) {
    for (const e of this.enemies) {
      if (e.empTimer > 0 || ENEMY_DEFS[e.kind].stationary) continue;
      if (Math.hypot(e.x - x, e.y - y) > radius) continue;
      if (e.aiState === 'PATROL') {
        e.aiState = 'SUSPICIOUS';
        e.suspicion = Math.max(e.suspicion, 0.55);
        if (Math.random() < 0.35) this.sayEnemy(e, pickEnemyReaction('SUSPICIOUS'), 155);
      }
      e.investigateX = x;
      e.investigateY = y;
      e.alertMemory = Math.max(e.alertMemory, 260);
    }
  }

  _triggerSectorAlarm(ox, oy, spotted) {
    if (this.gameMode === GAME_MODE.CAMPAIGN && this.settings?.ghostMutator) {
      this.levelAlarms++;
      this.totalAlarms++;
      this.state = GAME_STATE.DEFEAT;
      this._sfx('defeat');
      this._addFloatingText(ox, oy - 22, '👻 ¡MODO FANTASMA FALLIDO!', '#ef4444');
      this.ui?.onStateChange(this);
      return;
    }
    const srcEnemy = this.enemies.find((en) => Math.hypot(en.x - ox, en.y - oy) < 40);
    const srcSector = srcEnemy ? srcEnemy.sector : 0;
    if (this.alarmTimer <= 0) {
      this.levelAlarms++;
      this.totalAlarms++;
      this._sfx('alarm');
      this._addFloatingText(ox, oy - 22, `¡ALARMA EN SECTOR ${srcSector + 1}!`, '#ef4444');
    }
    this.alarmTimer = Math.max(this.alarmTimer, 420);
    this.sectorAlarms[srcSector] = 520;
    const target = spotted || this._nearestStandingOperative(ox, oy);
    let shouted = 0;
    for (const e of this.enemies) {
      if (e.empTimer > 0 || ENEMY_DEFS[e.kind].stationary) continue;
      if (e.sector !== srcSector && Math.hypot(e.x - ox, e.y - oy) > 260) continue;
      if (e.aiState !== 'ALERT' && shouted < 2 && Math.random() < 0.5) {
        this.sayEnemy(e, pickEnemyReaction('ALERT'), 165);
        shouted++;
      }
      e.aiState = 'ALERT';
      e.suspicion = 1;
      e.alertMemory = 420;
      if (target) {
        e.investigateX = target.x;
        e.investigateY = target.y;
      }
    }
  }

  _nearestStandingOperative(x, y) {
    let best = null;
    let bestD = Infinity;
    for (const op of this.players) {
      if (op.downed || op.hp <= 0 || op.hiddenInPropId) continue;
      const d = Math.hypot(op.x - x, op.y - y);
      if (d < bestD) {
        bestD = d;
        best = op;
      }
    }
    return best;
  }

  _stealthVisibilityMult(op) {
    let m = 1.0;
    if (op.inBush) m *= 0.42;
    if (op.cloaked) m *= 0.35;
    if (op.inCover) m *= 0.7;
    if (this._isPointInDarkness(op.x, op.y)) m *= 0.65;
    if (op.disguised) m *= 0.22;
    return m;
  }

  _findVisibleOperativeInCone(e) {
    let best = null;
    let bestD = Infinity;
    for (const op of this.players) {
      if (op.downed || op.hp <= 0 || op.hiddenInPropId) continue;
      const range = e.viewRange * this._stealthVisibilityMult(op);
      if (hasLineOfSightInCone(this.level, e.x, e.y, e.facing, e.fov, range, op.x, op.y)) {
        const d = Math.hypot(op.x - e.x, op.y - e.y);
        if (d < bestD) {
          bestD = d;
          best = op;
        }
      }
    }
    return best;
  }

  // ==================== IA INTELIGENTE (BFS + ANTI-ATASCO + 21 CLASES) ====================
  _navigateSmartTowards(e, tx, ty, speed, isDrone = false) {
    if (!e || !Number.isFinite(e.x) || !Number.isFinite(e.y) || !Number.isFinite(tx) || !Number.isFinite(ty)) return;
    if (!Number.isFinite(e.facing)) e.facing = 0;
    let stepX = tx;
    let stepY = ty;
    // Si hay un muro entre el enemigo y su destino, usar BFS para rodearlo por pasillos/puertas!
    if (!isWalkSegmentClear(this.level, e.x, e.y, tx, ty, isDrone)) {
      const nextTile = findNextGridStep(this.level, e.x, e.y, tx, ty, isDrone);
      if (nextTile && Number.isFinite(nextTile.x) && Number.isFinite(nextTile.y)) {
        stepX = nextTile.x;
        stepY = nextTile.y;
      }
    }
    const ta = Math.atan2(stepY - e.y, stepX - e.x);
    if (!Number.isFinite(ta)) return;
    e.facing += Math.max(-0.14, Math.min(0.14, angleDiff(e.facing, ta)));

    const prevX = e.x;
    const prevY = e.y;
    this._moveCircleEntity(e, Math.cos(ta) * speed, Math.sin(ta) * speed, isDrone);

    // Detector anti-atasco: si apenas avanza en varios frames, deslizar hacia dirección despejada!
    if (Math.hypot(e.x - prevX, e.y - prevY) < speed * 0.25) {
      e.stuckFrames = (e.stuckFrames || 0) + 1;
      if (e.stuckFrames > 10) {
        const open = computeBestOpenDirection(this.level, e.x, e.y, 140);
        this._moveCircleEntity(e, Math.cos(open.angle) * speed, Math.sin(open.angle) * speed, isDrone);
        e.facing = open.angle;
        if (e.aiState === 'PATROL' && e.waypoints?.length > 1) {
          e.wpIndex = (e.wpIndex + 1) % e.waypoints.length;
        }
        e.stuckFrames = 0;
      }
    } else {
      e.stuckFrames = 0;
    }

    // Evitar que ningún guardia quede mirando contra un muro a <24px!
    if (this.frame % 15 === 0) {
      const frontRay = castVisionRay(this.level, e.x, e.y, e.facing, 36);
      if (frontRay.hit && frontRay.dist < 24) {
        const open = computeBestOpenDirection(this.level, e.x, e.y, 160);
        e.facing = open.angle;
      }
    }
  }

  _updateEnemies() {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e) continue;

      if (e.dodgeCooldown > 0) e.dodgeCooldown--;
      if (e.burnTimer > 0) {
        e.burnTimer--;
        if (this.frame % 12 === 0) {
          e.hp -= 5;
          this._spawnParticles(e.x, e.y - 4, '#f97316', 2, 1.2);
        }
      }

      if (e.hp <= 0) {
        this._killEnemy(i);
        continue;
      }

      let nearD = Infinity;
      for (const op of this.players) nearD = Math.min(nearD, Math.hypot(op.x - e.x, op.y - e.y));
      if (nearD > 780 && !(this.alarmTimer > 0 && nearD < 1100)) {
        e.visionPoly = [];
        continue;
      }

      if (e.empTimer > 0) {
        e.empTimer--;
        e.visionPoly = [];
        if (this.frame % 10 === 0) this._spawnParticles(e.x, e.y, '#38bdf8', 2, 1.4);
        continue;
      }

      if (CAMERA_KINDS.has(e.kind)) {
        this._aiCameraVariant(e);
        continue;
      }

      switch (e.kind) {
        case ENEMY_KIND.LASER:
          this._aiLaser(e);
          break;
        case ENEMY_KIND.TURRET:
        case ENEMY_KIND.GUARD_TURRET:
        case ENEMY_KIND.TESLA_TURRET:
        case ENEMY_KIND.FLAME_TURRET:
        case ENEMY_KIND.MISSILE_TURRET:
        case ENEMY_KIND.WATCHTOWER:
        case ENEMY_KIND.MG_NEST:
          this._aiStationaryGunner(e);
          break;
        case ENEMY_KIND.DRONE:
        case ENEMY_KIND.FLAME_DRONE:
        case ENEMY_KIND.TESLA_DRONE:
        case ENEMY_KIND.KAMIKAZE_DRONE:
          this._aiDrone(e, i);
          break;
        default:
          this._aiSoldier(e);
      }
    }
  }

  _aiCameraVariant(e) {
    if (e.kind === ENEMY_KIND.CAM_RAIL_H && typeof e.railMin === 'number') {
      e.x += e.railDir * e.railSpeed;
      if (e.x >= e.railMax) {
        e.x = e.railMax;
        e.railDir = -1;
      } else if (e.x <= e.railMin) {
        e.x = e.railMin;
        e.railDir = 1;
      }
      // Si en algún punto del raíl tiene un muro cerca delante, mira al lado opuesto abierto!
      if (this.frame % 16 === 0) {
        const rayFwd = castVisionRay(this.level, e.x, e.y, e.baseAngle, 65);
        if (rayFwd.hit && rayFwd.dist < 32) {
          e.baseAngle = -e.baseAngle;
        }
      }
      e.facing = e.baseAngle + Math.sin(this.frame * 0.025 + e.phase) * 0.18;
    } else if (e.kind === ENEMY_KIND.CAM_RAIL_V && typeof e.railMin === 'number') {
      e.y += e.railDir * e.railSpeed;
      if (e.y >= e.railMax) {
        e.y = e.railMax;
        e.railDir = -1;
      } else if (e.y <= e.railMin) {
        e.y = e.railMin;
        e.railDir = 1;
      }
      if (this.frame % 16 === 0) {
        const rayFwd = castVisionRay(this.level, e.x, e.y, e.baseAngle, 65);
        if (rayFwd.hit && rayFwd.dist < 32) {
          e.baseAngle = e.baseAngle === 0 ? Math.PI : 0;
        }
      }
      e.facing = e.baseAngle + Math.sin(this.frame * 0.025 + e.phase) * 0.18;
    } else if (e.kind === ENEMY_KIND.CAM_ROT360) {
      e.facing = (e.facing + e.rotSpeed) % (Math.PI * 2);
    } else if (e.kind === ENEMY_KIND.CAM_360) {
      const cycle = (this.frame + Math.floor(e.phase * 40)) % 300;
      e.domeActive = cycle < 190;
      if (!e.domeActive) {
        e.suspicion = Math.max(0, e.suspicion - 0.02);
        e.aiState = 'PATROL';
        e.visionPoly = [];
        return;
      }
    }

    const seen = this._findVisibleOperativeInCone(e);
    if (seen) {
      const detMult = this.hasAbility(seen, 'GHOST_BOOTS') ? 0.75 : 1.0;
      const prev = e.suspicion;
      const diff = DIFFICULTY_PROFILES[this.settings.difficulty] || DIFFICULTY_PROFILES.soldier;
      e.suspicion = Math.min(1, e.suspicion + 0.044 * detMult * diff.suspMult);
      if (prev < 0.25 && e.suspicion >= 0.25) this._sfx('suspicion');

      if (e.kind === ENEMY_KIND.CAMERA) {
        const ta = Math.atan2(seen.y - e.y, seen.x - e.x);
        e.facing = e.baseAngle + Math.max(-e.sweepArc, Math.min(e.sweepArc, angleDiff(e.baseAngle, ta)));
      }
      if (e.suspicion >= 1) this._triggerSectorAlarm(e.x, e.y, seen);
    } else {
      e.suspicion = Math.max(0, e.suspicion - 0.016);
      if (e.kind === ENEMY_KIND.CAMERA) {
        e.facing = e.baseAngle + Math.sin(this.frame * e.sweepSpeed + e.phase) * e.sweepArc;
      }
    }

    e.aiState = e.suspicion >= 0.85 ? 'ALERT' : e.suspicion > 0.2 ? 'SUSPICIOUS' : 'PATROL';
    this._computeCone(e, e.kind === ENEMY_KIND.CAM_360 ? 28 : 18);
  }

  _aiLaser(e) {
    if (e.tripCooldown > 0) e.tripCooldown--;
    for (const op of this.players) {
      if (op.downed || op.hiddenInPropId) continue;
      if (distToSegment(op.x, op.y, e.x, e.y, e.x2, e.y2) < op.radius + 1) {
        if (e.tripCooldown <= 0) {
          this._triggerSectorAlarm(op.x, op.y, op);
          this._addFloatingText(op.x, op.y - 24, '¡LÁSER CORTADO!', '#ef4444');
        }
        e.tripCooldown = 120;
      }
    }
    e.suspicion = e.tripCooldown > 0 ? 1 : 0;
    e.aiState = e.tripCooldown > 0 ? 'ALERT' : 'PATROL';
  }

  _aiStationaryGunner(e) {
    const cfg = STATIONARY_GUN[e.kind];
    let seen = this._findVisibleOperativeInCone(e);
    if (!seen && this.alarmTimer > 0) {
      const n = this._nearestStandingOperative(e.x, e.y);
      if (n && Math.hypot(n.x - e.x, n.y - e.y) < e.viewRange && hasDirectLineOfSight(this.level, e.x, e.y, n.x, n.y)) {
        const ta = Math.atan2(n.y - e.y, n.x - e.x);
        e.facing += Math.max(-cfg.turn, Math.min(cfg.turn, angleDiff(e.facing, ta)));
        seen = this._findVisibleOperativeInCone(e);
      }
    }
    if (seen) {
      const detMult = this.hasAbility(seen, 'GHOST_BOOTS') ? 0.75 : 1.0;
      const prev = e.suspicion;
      e.suspicion = Math.min(1, e.suspicion + cfg.rate * detMult);
      if (prev < 0.25 && e.suspicion >= 0.25) this._sfx('suspicion');
      const ta = Math.atan2(seen.y - e.y, seen.x - e.x);
      e.facing += Math.max(-cfg.turn, Math.min(cfg.turn, angleDiff(e.facing, ta)));
      if (e.suspicion >= 0.85) {
        e.aiState = 'ALERT';
        if (e.kind !== ENEMY_KIND.TURRET && e.suspicion >= 1) this._triggerSectorAlarm(e.x, e.y, seen);
        e.fireCooldown--;
        if (e.fireCooldown <= 0) {
          this._fireEnemyProjectile(e, {
            speed: cfg.speed,
            damage: cfg.dmg,
            color: cfg.color,
            spread: cfg.spread,
            type: cfg.type || 'bullet',
            life: cfg.life || 75,
            homing: Boolean(cfg.homing),
            blastRadius: cfg.blastRadius || 0,
          });
          e.fireCooldown = cfg.cd;
        }
      }
    } else {
      e.suspicion = Math.max(0, e.suspicion - 0.02);
      e.aiState = e.suspicion > 0.2 ? 'SUSPICIOUS' : 'PATROL';
      if (this.alarmTimer <= 0) {
        const target = e.baseAngle + Math.sin(this.frame * e.sweepSpeed + e.phase) * e.sweepArc;
        e.facing += Math.max(-0.05, Math.min(0.05, angleDiff(e.facing, target)));
      }
    }
    this._computeCone(e, 18);
  }

  _aiDrone(e, i) {
    const def = ENEMY_DEFS[e.kind] || ENEMY_DEFS.DRONE;
    const n = this._nearestStandingOperative(e.x, e.y);
    const range = n ? e.viewRange * this._stealthVisibilityMult(n) : 0;
    const close = n && Math.hypot(n.x - e.x, n.y - e.y) <= range && hasDirectLineOfSight(this.level, e.x, e.y, n.x, n.y);
    if (n && (close || this.alarmTimer > 0)) {
      e.aiState = 'ALERT';
      const dist = Math.hypot(n.x - e.x, n.y - e.y);
      if (close) {
        const ta = Math.atan2(n.y - e.y, n.x - e.x);
        const moveA = e.kind === ENEMY_KIND.KAMIKAZE_DRONE ? ta : ta + Math.sin(this.frame * 0.14 + i) * 0.45;
        e.facing = ta;
        const spd = e.kind === ENEMY_KIND.KAMIKAZE_DRONE ? 2.65 : dist > 72 ? 2.45 : 1.1;
        this._moveCircleEntity(e, Math.cos(moveA) * spd, Math.sin(moveA) * spd, true);

        if (e.kind === ENEMY_KIND.KAMIKAZE_DRONE && dist <= 26) {
          this.pendingExplosions.push({ x: e.x, y: e.y, radius: 56, damage: 42 * e.dmgMult, fromEnemy: true, color: '#ef4444' });
          e.hp = 0;
          this._killEnemy(i);
          return;
        }

        e.fireCooldown--;
        if (e.fireCooldown <= 0) {
          if (e.kind === ENEMY_KIND.FLAME_DRONE && dist < 115) {
            this._fireEnemyProjectile(e, { type: 'flame', speed: 4.5, damage: 4 * e.dmgMult, spread: 0.2, life: 24, color: '#f97316', silent: true });
            e.fireCooldown = 4;
          } else if (e.kind === ENEMY_KIND.TESLA_DRONE) {
            this._fireEnemyProjectile(e, { type: 'tesla', speed: 9.8, damage: 9 * e.dmgMult, color: '#38bdf8', life: 24 });
            e.fireCooldown = 36;
          } else if (e.kind !== ENEMY_KIND.KAMIKAZE_DRONE) {
            this._fireEnemyProjectile(e, { speed: 7.6, damage: 8 * e.dmgMult, color: '#38bdf8' });
            e.fireCooldown = 32;
          }
        }
      } else {
        this._navigateSmartTowards(e, n.x, n.y, 2.2, true);
      }
    } else {
      e.aiState = 'PATROL';
      this._followWaypointsSmart(e, def.speed || 1.85, true);
    }
    e.visionPoly = [];
  }

  _aiSoldier(e) {
    const def = ENEMY_DEFS[e.kind];

    // Habilidad pasiva del MÉDICO: buscar aliados humanos heridos cerca y curarlos!
    if (e.kind === ENEMY_KIND.MEDIC) {
      e.altCooldown--;
      const wounded = this.enemies.find(
        (ally) =>
          ally !== e &&
          !ENEMY_DEFS[ally.kind].mech &&
          !ENEMY_DEFS[ally.kind].stationary &&
          ally.hp < ally.maxHp * 0.8 &&
          Math.hypot(ally.x - e.x, ally.y - e.y) < 220
      );
      if (wounded && e.altCooldown <= 0) {
        const dW = Math.hypot(wounded.x - e.x, wounded.y - e.y);
        if (dW > 42) {
          this._navigateSmartTowards(e, wounded.x, wounded.y, def.alertSpeed, false);
        } else {
          wounded.hp = Math.min(wounded.maxHp, wounded.hp + 40);
          e.altCooldown = 140;
          this._spawnParticles(wounded.x, wounded.y, '#4ade80', 12, 2.0);
          this.tracers.push({ x1: e.x, y1: e.y, x2: wounded.x, y2: wounded.y, color: '#4ade80', life: 12 });
          this.sayEnemy(e, pickEnemyReaction('MEDIC_CAST'), 145);
          if (Math.random() < 0.6) this.sayEnemy(wounded, pickEnemyReaction('HEALED'), 145);
        }
      }
    }

    // Habilidad pasiva del INGENIERO: reparar cámaras/torretas con PEM cercanas
    if (e.kind === ENEMY_KIND.ENGINEER && this.frame % 20 === 0) {
      const empAlly = this.enemies.find(
        (ally) => ally.empTimer > 0 && Math.hypot(ally.x - e.x, ally.y - e.y) < 110
      );
      if (empAlly) {
        empAlly.empTimer = 0;
        this._spawnParticles(empAlly.x, empAlly.y, '#facc15', 8, 1.8);
      }
    }

    const isDogKind = e.kind === ENEMY_KIND.DOG || e.kind === ENEMY_KIND.ARMORED_DOG || e.kind === ENEMY_KIND.CYBER_DOG;
    let seen;
    if (isDogKind) {
      seen = null;
      let bestD = Infinity;
      for (const op of this.players) {
        if (op.downed || op.hiddenInPropId) continue;
        const d = Math.hypot(op.x - e.x, op.y - e.y);
        if (d < e.viewRange && d < bestD && hasDirectLineOfSight(this.level, e.x, e.y, op.x, op.y)) {
          bestD = d;
          seen = op;
        }
      }
    } else {
      seen = this._findVisibleOperativeInCone(e);
    }

    const baseRate = { OFFICER: 0.07, SNIPER: 0.065, DOG: 0.1, ASSASSIN: 0.08 }[e.kind] || 0.055;
    if (seen) {
      const detMult = this.hasAbility(seen, 'GHOST_BOOTS') ? 0.75 : 1.0;
      const prev = e.suspicion;
      e.suspicion = Math.min(1, e.suspicion + baseRate * detMult);
      if (prev < 0.25 && e.suspicion >= 0.25) {
        this._sfx(e.kind === ENEMY_KIND.DOG ? 'bark' : 'suspicion');
        if (Math.random() < 0.5) this.sayEnemy(e, pickEnemyReaction('SUSPICIOUS'), 150);
      }
      e.investigateX = seen.x;
      e.investigateY = seen.y;
      e.alertMemory = 340;
      const threshold = e.kind === ENEMY_KIND.OFFICER || e.kind === ENEMY_KIND.ASSASSIN ? 0.6 : 1;
      if (e.suspicion >= threshold) {
        if (e.aiState !== 'ALERT') {
          e.aiState = 'ALERT';
          if (e.kind === ENEMY_KIND.DOG) {
            this._sfx('bark');
            this._emitSoundPulse(e.x, e.y, 260);
          } else if (Math.random() < 0.65) {
            this.sayEnemy(e, pickEnemyReaction('ALERT'), 165);
          }
          this._triggerSectorAlarm(e.x, e.y, seen);
        }
      } else if (e.aiState === 'PATROL') {
        e.aiState = 'SUSPICIOUS';
      }
    } else if (e.alertMemory > 0) {
      e.alertMemory--;
      e.aimTimer = 0;
      if (e.alertMemory === 0) {
        if (e.aiState === 'ALERT' && Math.random() < 0.45) {
          this.sayEnemy(e, pickEnemyReaction('LOST_TARGET'), 165);
        }
        e.aiState = 'PATROL';
        e.suspicion = 0;
      }
    } else {
      e.suspicion = Math.max(0, e.suspicion - 0.015);
    }

    if (e.aiState === 'ALERT') {
      const dist = Math.hypot(e.investigateX - e.x, e.investigateY - e.y);
      if (seen) {
        const ta = Math.atan2(seen.y - e.y, seen.x - e.x);
        const turn = { SNIPER: 0.07, DOG: 0.3, ASSASSIN: 0.2 }[e.kind] || 0.13;
        e.facing += Math.max(-turn, Math.min(turn, angleDiff(e.facing, ta)));
        this._soldierEngage(e, def, seen, dist, ta);
      } else if (dist > 20 && e.kind !== ENEMY_KIND.SNIPER) {
        // ¡Navega con BFS por los pasillos y puertas sin quedarse atascado contra muros!
        this._navigateSmartTowards(e, e.investigateX, e.investigateY, def.alertSpeed, false);
      } else if (e.kind === ENEMY_KIND.MORTAR && this.alarmTimer > 0) {
        // El Artillero de Mortero puede bombardear por encima del muro si la alarma está activa!
        const n = this._nearestStandingOperative(e.x, e.y);
        if (n && Math.hypot(n.x - e.x, n.y - e.y) < 270) {
          this._tryMortarBarrage(e, n);
        }
      }
    } else if (e.aiState === 'SUSPICIOUS') {
      const dist = Math.hypot(e.investigateX - e.x, e.investigateY - e.y);
      if (dist > 20 && e.kind !== ENEMY_KIND.SNIPER) {
        this._navigateSmartTowards(e, e.investigateX, e.investigateY, def.speed, false);
      } else {
        // Al llegar al punto sospechoso, mirar alrededor hacia zonas abiertas
        e.facing += 0.035;
      }
    } else {
      // Comprovar si veu cossos abatuts o anomalies (portes forçades, càmeres trencades)
      if (this.frame % 20 === 0 && e.aiState === 'PATROL') {
        const body = (this.bodies || []).find(
          (b) => !b.hidden && Math.hypot(b.x - e.x, b.y - e.y) < 155 && hasDirectLineOfSight(this.level, e.x, e.y, b.x, b.y)
        );
        if (body) {
          e.aiState = 'SUSPICIOUS';
          e.suspicion = 0.85;
          e.investigateX = body.x;
          e.investigateY = body.y;
          e.alertMemory = 320;
          this._addFloatingText(e.x, e.y - 20, '❗ ¡CUERPO ENCONTRADO!', '#facc15');
        } else {
          const anom = (this.anomalies || []).find(
            (a) => Math.hypot(a.x - e.x, a.y - e.y) < 150 && hasDirectLineOfSight(this.level, e.x, e.y, a.x, a.y)
          );
          if (anom) {
            e.aiState = 'SUSPICIOUS';
            e.suspicion = 0.65;
            e.investigateX = anom.x;
            e.investigateY = anom.y;
            e.alertMemory = 260;
          }
        }
      }
      this._followWaypointsSmart(e, def.speed, false);
    }

    if (isDogKind) e.visionPoly = [];
    else this._computeCone(e, 16);
  }

  _tryMortarBarrage(e, op) {
    e.fireCooldown--;
    if (e.fireCooldown <= 0) {
      const tx = op.x + (Math.random() - 0.5) * 34;
      const ty = op.y + (Math.random() - 0.5) * 34;
      this.level.mortarStrikes.push({
        x: tx,
        y: ty,
        r: 54,
        fuse: 82,
        maxFuse: 82,
        damage: Math.round(38 * e.dmgMult),
      });
      this._sfx('rocket');
      if (Math.random() < 0.6) this.sayEnemy(e, pickEnemyReaction('MORTAR_FIRE'), 145);
      e.fireCooldown = 165;
    }
  }

  _soldierEngage(e, def, op, dist, toTarget) {
    // Esquiva lateral rápida del Cazador Sombra (ASSASSIN) si le apuntan de frente!
    if (e.kind === ENEMY_KIND.ASSASSIN && e.dodgeCooldown <= 0) {
      const playerAimAtMe = Math.abs(angleDiff(op.aimAngle, Math.atan2(e.y - op.y, e.x - op.x))) < 0.25;
      if (playerAimAtMe && dist < 170) {
        const sideA = toTarget + (Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2);
        this._moveCircleEntity(e, Math.cos(sideA) * 18, Math.sin(sideA) * 18, false);
        this.afterimages.push({ x: e.x, y: e.y, life: 10, maxLife: 10 });
        e.dodgeCooldown = 95;
      }
    }

    if (e.kind === ENEMY_KIND.DOG || e.kind === ENEMY_KIND.ARMORED_DOG || e.kind === ENEMY_KIND.CYBER_DOG) {
      const wob = Math.sin(this.frame * 0.3 + e.phase) * 0.3;
      if (dist > e.radius + op.radius + 2) {
        this._moveCircleEntity(e, Math.cos(toTarget + wob) * def.alertSpeed, Math.sin(toTarget + wob) * def.alertSpeed, false);
      }
    } else if (e.kind !== ENEMY_KIND.SNIPER) {
      e.strafeTimer--;
      if (e.strafeTimer <= 0) {
        e.strafeDir *= -1;
        e.strafeTimer = 40 + Math.floor(Math.random() * 35);
      }
      const pref = PREF_DIST[e.kind] ?? 120;
      const perp = e.facing + (Math.PI / 2) * e.strafeDir;
      let approach = dist > pref + 30 ? 0.9 : dist < pref - 35 ? -0.6 : 0;
      let strafe = e.kind === ENEMY_KIND.FLAMER ? 0.3 : 0.75;
      // Si està ferit, buscar cobertura propera (LOW_COVER / CRATE / BRICK)
      if (e.hp < e.maxHp * 0.72 && e.kind !== ENEMY_KIND.FLAMER) {
        const cr = Math.floor(e.y / TILE_SIZE);
        const cc = Math.floor(e.x / TILE_SIZE);
        for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const cell = this.level.grid[cr + dr]?.[cc + dc];
          if (cell === CELL.LOW_COVER || cell === CELL.CRATE) {
            approach = 0;
            strafe *= 0.35;
            break;
          }
        }
      }
      const spd = def.alertSpeed;
      this._moveCircleEntity(
        e,
        (Math.cos(perp) * strafe + Math.cos(e.facing) * approach) * spd,
        (Math.sin(perp) * strafe + Math.sin(e.facing) * approach) * spd,
        false
      );
    }

    e.fireCooldown--;
    const m = e.dmgMult;
    switch (e.kind) {
      case ENEMY_KIND.PATROL:
      case ENEMY_KIND.MEDIC:
        if (e.fireCooldown <= 0) {
          this._fireEnemyProjectile(e, { speed: 7.6, damage: 10 * m, color: '#fca5a5' });
          e.fireCooldown = 34;
        }
        break;
      case ENEMY_KIND.OFFICER:
        if (e.fireCooldown <= 0) {
          this._fireEnemyProjectile(e, { speed: 8, damage: 9 * m, color: '#fca5a5' });
          e.fireCooldown = 28;
        }
        break;
      case ENEMY_KIND.HEAVY:
        if (e.fireCooldown <= 0) {
          this._fireEnemyProjectile(e, { speed: 8.4, damage: 13 * m, color: '#fca5a5' });
          e.fireCooldown = 18;
        }
        break;
      case ENEMY_KIND.ELITE:
        if (e.fireCooldown <= 0) {
          this._fireEnemyProjectile(e, { speed: 8.8, damage: 11 * m, color: '#fda4af', spread: 0.08 });
          e.burstLeft--;
          e.fireCooldown = e.burstLeft > 0 ? 5 : 38;
          if (e.burstLeft <= 0) e.burstLeft = 3;
        }
        break;
      case ENEMY_KIND.ASSASSIN:
        if (e.fireCooldown <= 0) {
          this._fireEnemyProjectile(e, { speed: 10.5, damage: 9 * m, color: '#a7f3d0', spread: 0.05, silent: true });
          this._sfx('silenced');
          e.burstLeft--;
          e.fireCooldown = e.burstLeft > 0 ? 4 : 32;
          if (e.burstLeft <= 0) e.burstLeft = 3;
        }
        break;
      case ENEMY_KIND.TESLA_TROOPER:
        if (dist <= 165 && e.fireCooldown <= 0) {
          this._fireEnemyProjectile(e, { type: 'tesla', speed: 10.5, damage: 11 * m, color: '#38bdf8', spread: 0.06, life: 22, silent: true });
          this._sfx('emp');
          e.fireCooldown = 28;
        }
        break;
      case ENEMY_KIND.CHEMIST:
        e.altCooldown--;
        if (e.altCooldown <= 0 && dist < 210) {
          this.thrownGadgets.push({
            kind: 'GAS', fromEnemy: true,
            x: e.x, y: e.y, startX: e.x, startY: e.y,
            targetX: op.x + (Math.random() - 0.5) * 24,
            targetY: op.y + (Math.random() - 0.5) * 24,
            travelProgress: 0, fuse: 24, maxFuse: 24,
          });
          e.altCooldown = 165;
        } else if (e.fireCooldown <= 0) {
          this._fireEnemyProjectile(e, { speed: 7.5, damage: 8 * m, color: '#bef264' });
          e.fireCooldown = 38;
        }
        break;
      case ENEMY_KIND.MORTAR:
        this._tryMortarBarrage(e, op);
        break;
      case ENEMY_KIND.ENGINEER:
        e.altCooldown--;
        if (e.altCooldown <= 0) {
          const activeDrones = this.enemies.filter((d) => d.kind === ENEMY_KIND.DRONE && d.sector === e.sector).length;
          if (activeDrones < 3) {
            this.enemies.push({
              id: `edrn_${this.depth}_${this._spawnedDroneSeq++}`,
              kind: ENEMY_KIND.DRONE,
              sector: e.sector,
              x: e.x, y: e.y,
              radius: 9,
              hp: 32, maxHp: 32,
              fov: Math.PI * 2, viewRange: 145,
              baseAngle: e.facing, facing: e.facing,
              waypoints: [{ x: e.x, y: e.y }, { x: op.x, y: op.y }],
              wpIndex: 0,
              suspicion: 1, aiState: 'ALERT', alertMemory: 360,
              investigateX: op.x, investigateY: op.y,
              fireCooldown: 20, empTimer: 0, burnTimer: 0,
              visionPoly: [], dmgMult: m, phase: 0,
            });
            this._sfx('c4plant');
            this.sayEnemy(e, pickEnemyReaction('ENGINEER_DRONE'), 150);
          }
          e.altCooldown = 260;
        } else if (e.fireCooldown <= 0) {
          this._fireEnemyProjectile(e, { speed: 7.8, damage: 9 * m, color: '#fca5a5' });
          e.fireCooldown = 36;
        }
        break;
      case ENEMY_KIND.FLAMER:
        if (dist <= 118 && e.fireCooldown <= 0) {
          this._fireEnemyProjectile(e, { type: 'flame', speed: 4.3, damage: 3 * m, spread: 0.25, life: 28, color: '#f97316', silent: true });
          if (this.frame % 10 === 0) this._sfx('flame');
          e.fireCooldown = 2;
        }
        break;
      case ENEMY_KIND.BAZOOKA:
        if (e.fireCooldown <= 0) {
          e.aimTimer++;
          if (e.aimTimer >= 28) {
            this._fireEnemyProjectile(e, { type: 'rocket', speed: 4.4, damage: 40 * m, blastRadius: 58, color: '#a3e635', life: 90, silent: true });
            this._sfx('rocket');
            e.aimTimer = 0;
            e.fireCooldown = 170;
          }
        }
        break;
      case ENEMY_KIND.SNIPER:
        if (e.fireCooldown <= 0) {
          e.aimTimer++;
          if (e.aimTimer >= 55) {
            this._fireEnemyProjectile(e, { speed: 15, damage: 42 * m, color: '#fecaca', spread: 0.01, life: 40, silent: true });
            this._sfx('sniper');
            e.aimTimer = 0;
            e.fireCooldown = 130;
          }
        }
        break;
      case ENEMY_KIND.GRENADIER:
        e.altCooldown--;
        if (e.altCooldown <= 0 && dist < 240) {
          const err = 18;
          this.thrownGadgets.push({
            kind: 'FRAG', fromEnemy: true, damage: 45 * m,
            x: e.x, y: e.y, startX: e.x, startY: e.y,
            targetX: op.x + (Math.random() - 0.5) * err * 2,
            targetY: op.y + (Math.random() - 0.5) * err * 2,
            travelProgress: 0, fuse: 55, maxFuse: 55,
          });
          e.altCooldown = 170;
        } else if (e.fireCooldown <= 0) {
          this._fireEnemyProjectile(e, { speed: 7.8, damage: 8 * m, color: '#fca5a5' });
          e.fireCooldown = 42;
        }
        break;
      case ENEMY_KIND.DOG:
      case ENEMY_KIND.ARMORED_DOG:
      case ENEMY_KIND.CYBER_DOG:
        if (dist <= e.radius + op.radius + 6 && e.fireCooldown <= 0) {
          this._damageOperative(op, Math.round((e.kind === ENEMY_KIND.ARMORED_DOG ? 17 : 12) * m));
          if (e.kind === ENEMY_KIND.CYBER_DOG) {
            op.stamina = Math.max(0, op.stamina - 22);
            op.slowTimer = Math.max(op.slowTimer, 50);
          }
          this._spawnParticles(op.x, op.y, e.kind === ENEMY_KIND.CYBER_DOG ? '#38bdf8' : '#ef4444', 6, 2.0);
          this._sfx('bark');
          e.fireCooldown = 35;
        }
        break;
      case ENEMY_KIND.BOSS: {
        const bv = e.bossVariant || { weapon: 'smg', move: 'dash' };
        if (bv.move === 'dash' && e.dodgeCooldown <= 0 && dist < 190) {
          const sideA = toTarget + (Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2);
          this._moveCircleEntity(e, Math.cos(sideA) * 20, Math.sin(sideA) * 20, false);
          e.dodgeCooldown = 85;
        }
        if (e.fireCooldown <= 0) {
          if (bv.weapon === 'flame' && dist < 135) {
            this._fireEnemyProjectile(e, { type: 'flame', speed: 4.8, damage: 4 * m, spread: 0.25, life: 28, color: '#f97316', silent: true });
            e.fireCooldown = 3;
          } else if (bv.weapon === 'homing' || (bv.weapon === 'supreme' && Math.random() < 0.35)) {
            this._fireEnemyProjectile(e, { type: 'rocket', speed: 3.6, damage: 34 * m, blastRadius: 54, color: '#a3e635', life: 120, homing: true, silent: true });
            this._sfx('rocket');
            e.fireCooldown = 75;
          } else if (bv.weapon === 'tesla' || bv.weapon === 'supreme') {
            this._fireEnemyProjectile(e, { type: 'tesla', speed: 11, damage: 13 * m, color: '#38bdf8', spread: 0.08, life: 26, silent: true });
            this._sfx('emp');
            e.fireCooldown = 18;
          } else if (bv.weapon === 'sniper') {
            this._fireEnemyProjectile(e, { speed: 15, damage: 36 * m, color: '#e2e8f0', spread: 0.01, life: 45, silent: true });
            this._sfx('sniper');
            e.fireCooldown = 55;
          } else if (bv.weapon === 'gas') {
            this.thrownGadgets.push({
              kind: 'GAS', fromEnemy: true,
              x: e.x, y: e.y, startX: e.x, startY: e.y, targetX: op.x, targetY: op.y,
              travelProgress: 0, fuse: 22, maxFuse: 22,
            });
            e.fireCooldown = 85;
          } else if (bv.weapon === 'drone' && this.enemies.length < 28) {
            this.enemies.push({
              id: `bd_${this.frame}`, kind: ENEMY_KIND.TESLA_DRONE, sector: e.sector,
              x: e.x + 14, y: e.y, lastX: e.x, lastY: e.y, stuckFrames: 0,
              radius: 9, hp: 38, maxHp: 38, fov: Math.PI * 2, viewRange: 155,
              baseAngle: e.facing, facing: e.facing, sweepArc: 0.6, sweepSpeed: 0.02,
              waypoints: [{ x: e.x, y: e.y }], wpIndex: 0, suspicion: 1, aiState: 'ALERT',
              alertMemory: 400, investigateX: op.x, investigateY: op.y,
              fireCooldown: 20, altCooldown: 60, dodgeCooldown: 0, empTimer: 0, burnTimer: 0,
              strafeDir: 1, strafeTimer: 30, aimTimer: 0, burstLeft: 3, tripCooldown: 0,
              visionPoly: [], dmgMult: m, phase: 0,
            });
            e.fireCooldown = 110;
          } else {
            this._fireEnemyProjectile(e, { speed: 9.2, damage: 11 * m, color: '#facc15', spread: 0.1 });
            e.fireCooldown = 11;
          }
        }
        break;
      }
    }
  }

  _fireEnemyProjectile(e, o) {
    const a = e.facing + (Math.random() - 0.5) * (o.spread ?? 0.1);
    this.bullets.push({
      type: o.type || 'bullet',
      x: e.x + Math.cos(a) * (e.radius + 4),
      y: e.y + Math.sin(a) * (e.radius + 4),
      prevX: e.x,
      prevY: e.y,
      vx: Math.cos(a) * o.speed,
      vy: Math.sin(a) * o.speed,
      damage: Math.round(o.damage),
      wallDamage: o.type === 'rocket' ? 200 : 6,
      pierceShield: false,
      pierce: 0,
      hitIds: null,
      blastRadius: o.blastRadius || 0,
      homing: Boolean(o.homing),
      fromPlayer: false,
      color: o.color,
      life: o.life || 55,
      maxLife: o.life || 55,
      traveled: 0,
    });
    if (!o.silent) this._sfx('enemyShot', false, e.x, e.y);
  }

  _computeCone(e, rays) {
    const rCount = this.settings?.performanceMode ? Math.max(8, Math.floor(rays * 0.55)) : rays;
    if (
      Math.abs(e.x - (this.camera.x + VIEW_W / 2)) < VIEW_W * 0.85 &&
      Math.abs(e.y - (this.camera.y + VIEW_H / 2)) < VIEW_H * 0.85
    ) {
      e.visionPoly = computeVisionPolygon(this.level, e.x, e.y, e.facing, e.fov, e.viewRange, rCount);
    } else {
      e.visionPoly = [];
    }
  }

  _recomputeVisibleConesClient() {
    for (const e of this.enemies) {
      if (e.empTimer > 0 || !e.fov || e.kind === ENEMY_KIND.DRONE || e.kind === ENEMY_KIND.DOG) {
        e.visionPoly = [];
      } else if (e.kind === ENEMY_KIND.CAM_360 && e.domeActive === false) {
        e.visionPoly = [];
      } else {
        this._computeCone(e, e.kind === ENEMY_KIND.CAM_360 ? 28 : 16);
      }
    }
  }

  _followWaypointsSmart(e, speed, isDrone) {
    // Pausa tàctica amb girs aleatoris per vigilar cantonades i passadissos
    if (e.patrolPause > 0) {
      e.patrolPause--;
      if (e.patrolPause % 26 === 0 || e.scanAngle === undefined) {
        const open = computeBestOpenDirection(this.level, e.x, e.y, 180);
        e.scanAngle = open.angle + (Math.random() - 0.5) * 1.9;
      }
      e.facing += Math.max(-0.075, Math.min(0.075, angleDiff(e.facing, e.scanAngle)));
      return;
    }

    // Factor aleatori en ruta: mirar breument cap a una banda o canviar de patró
    if (this.frame % 60 === (Math.floor(e.phase * 10) % 60)) {
      const roll = Math.random();
      if (roll < 0.16) {
        e.patrolPause = 24 + Math.floor(Math.random() * 38);
        e.scanAngle = e.facing + (Math.random() < 0.5 ? 1 : -1) * (1.1 + Math.random() * 1.2);
        return;
      } else if (roll < 0.28) {
        // Canviar de patró dinàmicament
        const modes = ['LOOP', 'PINGPONG', 'RANDOM_PICK', 'ROAM'];
        e.patrolMode = modes[Math.floor(Math.random() * modes.length)];
      }
    }

    if (!e.waypoints || e.waypoints.length <= 1) {
      if (this.frame % 75 === 0) {
        const open = computeBestOpenDirection(this.level, e.x, e.y, 180);
        e.baseAngle = open.angle + (Math.random() - 0.5) * 1.2;
      }
      const target = e.baseAngle + Math.sin(this.frame * 0.02 + e.phase) * 0.65;
      e.facing += Math.max(-0.055, Math.min(0.055, angleDiff(e.facing, target)));
      return;
    }

    const wp = e.waypoints[e.wpIndex % e.waypoints.length];
    if (Math.hypot(wp.x - e.x, wp.y - e.y) < 12) {
      // En arribar a un punt de ruta, aturar-se breument i escollir el següent segons el patró
      if (Math.random() < 0.55) {
        e.patrolPause = 22 + Math.floor(Math.random() * 48);
        e.scanAngle = undefined;
      }
      const n = e.waypoints.length;
      const mode = e.patrolMode || 'LOOP';
      if (mode === 'RANDOM_PICK') {
        let next = Math.floor(Math.random() * n);
        if (n > 1 && next === e.wpIndex) next = (next + 1) % n;
        e.wpIndex = next;
      } else if (mode === 'PINGPONG') {
        if (!e.wpDir) e.wpDir = 1;
        let next = e.wpIndex + e.wpDir;
        if (next >= n || next < 0) {
          e.wpDir *= -1;
          next = Math.max(0, Math.min(n - 1, e.wpIndex + e.wpDir));
        }
        e.wpIndex = next;
      } else if (mode === 'ROAM') {
        e.wpIndex = (e.wpIndex + 1) % n;
        // Ocasionalment generar un nou punt de patrulla aleatori en una sala o passadís proper
        if (Math.random() < 0.35) {
          const ang = Math.random() * Math.PI * 2;
          const dist = TILE_SIZE * (3 + Math.random() * 4);
          const nx = e.x + Math.cos(ang) * dist;
          const ny = e.y + Math.sin(ang) * dist;
          if (isWalkSegmentClear(this.level, e.x, e.y, nx, ny, isDrone)) {
            e.waypoints[e.wpIndex] = { x: nx, y: ny };
          }
        }
      } else {
        e.wpIndex = (e.wpIndex + 1) % n;
      }
      return;
    }

    // Lleugera oscil·lació natural de la mirada mentre caminen perquè no semblin robots
    this._navigateSmartTowards(e, wp.x, wp.y, speed, isDrone);
    if (Math.sin(this.frame * 0.05 + e.phase) > 0.85) {
      e.facing += Math.sin(this.frame * 0.13 + e.phase) * 0.035;
    }
  }

  _moveCircleEntity(ent, vx, vy, isDrone) {
    const r = ent.radius || 10;
    let moved = false;
    const nx = ent.x + vx;
    if (!this._circleCollidesMap(nx, ent.y, r, isDrone)) {
      ent.x = nx;
      moved = true;
    }
    const ny = ent.y + vy;
    if (!this._circleCollidesMap(ent.x, ny, r, isDrone)) {
      ent.y = ny;
      moved = true;
    }
    return moved;
  }

  _circleCollidesMap(cx, cy, radius, isDrone) {
    const c0 = Math.floor((cx - radius) / TILE_SIZE);
    const c1 = Math.floor((cx + radius) / TILE_SIZE);
    const r0 = Math.floor((cy - radius) / TILE_SIZE);
    const r1 = Math.floor((cy + radius) / TILE_SIZE);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if (r < 0 || r >= this.level.rows || c < 0 || c >= this.level.cols) return true;
        const cell = this.level.grid[r][c];
        if (!(isDrone ? isCellSolidDrone(cell) : isCellSolidGround(cell))) continue;
        const nx = Math.max(c * TILE_SIZE, Math.min(cx, (c + 1) * TILE_SIZE));
        const ny = Math.max(r * TILE_SIZE, Math.min(cy, (r + 1) * TILE_SIZE));
        const dx = cx - nx;
        const dy = cy - ny;
        if (dx * dx + dy * dy < radius * radius) return true;
      }
    }
    if (!isDrone) {
      for (const pr of this.level.props) {
        if (pr.hp <= 0 || !PROP_TYPES[pr.type]?.blocksMove) continue;
        if (Math.abs(cx - pr.x) < radius + 9 && Math.abs(cy - pr.y) < radius + 9) return true;
      }
    }
    return false;
  }

  _updateAlertStatus() {
    if (this.alarmTimer > 0) {
      this.alarmTimer--;
      this.globalAlert = ALERT_STATE.ALARM;
      return;
    }
    let anyAlert = false;
    let anySusp = false;
    for (const e of this.enemies) {
      if (e.empTimer > 0) continue;
      if (e.aiState === 'ALERT') anyAlert = true;
      else if (e.aiState === 'SUSPICIOUS' || e.suspicion > 0.2) anySusp = true;
    }
    this.globalAlert = anyAlert ? ALERT_STATE.ALARM : anySusp ? ALERT_STATE.SUSPICIOUS : ALERT_STATE.HIDDEN;
  }

  // ==================== EFECTOS ====================
  _spawnParticles(x, y, color, count, maxSpeed) {
    const perf = Boolean(this.settings?.performanceMode);
    if (this.particles.length > (perf ? 220 : 900)) return;
    const actualCount = perf ? Math.max(1, Math.ceil(count * 0.25)) : count;
    for (let i = 0; i < actualCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 0.4 + Math.random() * maxSpeed;
      this.particles.push({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 2 + Math.floor(Math.random() * 3),
        color,
        life: 16 + Math.floor(Math.random() * 16),
      });
    }
  }

  _addFloatingText(x, y, text, color) {
    this.floatingTexts.push({ x, y, text, color, life: 72 });
  }

  _spawnExtractionHorde() {
    const count = 4 + Math.min(8, Math.floor(this.depth / 2));
    const hordeKinds = [ENEMY_KIND.ELITE, ENEMY_KIND.ASSASSIN, ENEMY_KIND.CYBER_DOG, ENEMY_KIND.DRONE, ENEMY_KIND.FLAME_DRONE];
    const diff = DIFFICULTY_PROFILES[this.settings.difficulty] || DIFFICULTY_PROFILES.soldier;
    const core = this.level.eagleCore;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const sx = Math.max(48, Math.min(this.level.widthPx - 48, core.x + Math.cos(ang) * 140));
      const sy = Math.max(48, Math.min(this.level.heightPx - 48, core.y + Math.sin(ang) * 110));
      if (this._circleCollidesMap(sx, sy, 10, true)) continue;
      const kind = hordeKinds[i % hordeKinds.length];
      const def = ENEMY_DEFS[kind];
      this.enemies.push({
        id: `ehorde_${this.depth}_${i}`,
        kind,
        sector: 2,
        x: sx, y: sy,
        lastX: sx, lastY: sy, stuckFrames: 0,
        radius: def.radius,
        hp: Math.round(def.hp * diff.hpMult),
        maxHp: Math.round(def.hp * diff.hpMult),
        fov: def.fov, viewRange: def.viewRange + 60,
        baseAngle: Math.PI / 2, facing: Math.PI / 2,
        sweepArc: 0.6, sweepSpeed: 0.02,
        waypoints: [{ x: sx, y: sy }, { x: this.level.playerSpawn.x, y: this.level.playerSpawn.y }],
        patrolMode: 'LOOP',
        wpIndex: 1,
        suspicion: 1, aiState: 'ALERT', alertMemory: 900,
        investigateX: this.level.playerSpawn.x, investigateY: this.level.playerSpawn.y,
        fireCooldown: 20 + i * 5, altCooldown: 60, dodgeCooldown: 0,
        empTimer: 0, burnTimer: 0, strafeDir: i % 2 === 0 ? 1 : -1, strafeTimer: 45,
        aimTimer: 0, burstLeft: 2, tripCooldown: 0, visionPoly: [],
        dmgMult: diff.dmgMult, phase: i * 0.5,
      });
    }
  }

  _updateAllies() {
    if (!this.allies || this.allies.length === 0) return;
    for (let i = this.allies.length - 1; i >= 0; i--) {
      const a = this.allies[i];
      if (a.hp <= 0) {
        this.allies.splice(i, 1);
        continue;
      }
      if (a.fireCooldown > 0) a.fireCooldown--;
      const lead = this.players.find((p) => !p.downed) || this.player;
      if (lead && this.allyOrder !== 'HOLD') {
        const dLead = Math.hypot(lead.x - a.x, lead.y - a.y);
        const stopDist = this.allyOrder === 'ATTACK' ? 110 : 52;
        if (dLead > stopDist) {
          this._navigateSmartTowards(a, lead.x, lead.y, 1.95, false);
        }
      }
      let bestE = null;
      let bestD = 210;
      for (const e of this.enemies) {
        if (e.kind === ENEMY_KIND.LASER || CAMERA_KINDS.has(e.kind) || e.hp <= 0) continue;
        const d = Math.hypot(e.x - a.x, e.y - a.y);
        if (d < bestD && hasDirectLineOfSight(this.level, a.x, a.y, e.x, e.y)) {
          bestD = d;
          bestE = e;
        }
      }
      if (bestE && a.fireCooldown <= 0) {
        const ang = Math.atan2(bestE.y - a.y, bestE.x - a.x);
        a.facing = ang;
        a.fireCooldown = 26;
        this.bullets.push({
          type: 'bullet',
          fromPlayer: true,
          ownerSlot: 0,
          x: a.x + Math.cos(ang) * 12,
          y: a.y + Math.sin(ang) * 12,
          prevX: a.x, prevY: a.y,
          vx: Math.cos(ang) * 9.5,
          vy: Math.sin(ang) * 9.5,
          damage: 18,
          wallDamage: 6,
          color: '#4ade80',
          life: 40,
          traveled: 0,
        });
        this._sfx('silenced');
      }
    }
  }

  _updateEffects() {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx;
      pt.y += pt.vy;
      pt.vx *= 0.9;
      pt.vy *= 0.9;
      pt.life--;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      this.tracers[i].life--;
      if (this.tracers[i].life <= 0) this.tracers.splice(i, 1);
    }
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      this.shockwaves[i].life++;
      if (this.shockwaves[i].life >= this.shockwaves[i].maxLife) this.shockwaves.splice(i, 1);
    }
    for (let i = (this.noiseRings?.length || 0) - 1; i >= 0; i--) {
      const nr = this.noiseRings[i];
      nr.life--;
      nr.r = nr.maxR * (1 - nr.life / nr.maxLife);
      if (nr.life <= 0) this.noiseRings.splice(i, 1);
    }
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.y -= 0.4;
      ft.life--;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].life--;
      if (this.afterimages[i].life <= 0) this.afterimages.splice(i, 1);
    }
    for (let i = (this.footprints?.length || 0) - 1; i >= 0; i--) {
      this.footprints[i].life--;
      if (this.footprints[i].life <= 0) this.footprints.splice(i, 1);
    }
    for (let i = (this.casings?.length || 0) - 1; i >= 0; i--) {
      const cs = this.casings[i];
      cs.x += cs.vx;
      cs.y += cs.vy;
      cs.vx *= 0.85;
      cs.vy *= 0.85;
      cs.life--;
      if (cs.life <= 0) this.casings.splice(i, 1);
    }
    for (let i = (this.slashArcs?.length || 0) - 1; i >= 0; i--) {
      this.slashArcs[i].life--;
      if (this.slashArcs[i].life <= 0) this.slashArcs.splice(i, 1);
    }
    for (let i = (this.damageIndicators?.length || 0) - 1; i >= 0; i--) {
      this.damageIndicators[i].life--;
      if (this.damageIndicators[i].life <= 0) this.damageIndicators.splice(i, 1);
    }
    for (let i = (this.pings?.length || 0) - 1; i >= 0; i--) {
      this.pings[i].life--;
      if (this.pings[i].life <= 0) this.pings.splice(i, 1);
    }
    for (let i = (this.anomalies?.length || 0) - 1; i >= 0; i--) {
      this.anomalies[i].timer--;
      if (this.anomalies[i].timer <= 0) this.anomalies.splice(i, 1);
    }
    if (!this.settings.screenShake) {
      this.camera.shake = 0;
    } else if (this.camera.shake > 0) {
      this.camera.shake = Math.max(0, this.camera.shake * 0.85 - 0.15);
    }
  }

  _updateCamera() {
    let targetOp = this.player;
    // Cámara espectador en Co-op si estás abatido: sigue al compañero vivo más cercano
    if (targetOp && targetOp.downed && this.players.length > 1) {
      const aliveMate = this.players.find((pl) => !pl.downed && pl.hp > 0);
      if (aliveMate) targetOp = aliveMate;
    }
    const p = targetOp;
    if (!p) return;
    const tx = Math.max(0, Math.min(this.level.widthPx - VIEW_W, p.x + p.aimOffX * 0.28 - VIEW_W / 2));
    const ty = Math.max(0, Math.min(this.level.heightPx - VIEW_H, p.y + p.aimOffY * 0.28 - VIEW_H / 2));
    this.camera.x += (tx - this.camera.x) * 0.14;
    this.camera.y += (ty - this.camera.y) * 0.14;
  }

  getObjective() {
    if (this.extractionActive) {
      return { type: 'extract', x: this.level.playerSpawn.x, y: this.level.playerSpawn.y };
    }
    if (this.gameMode === GAME_MODE.DEATHMATCH) return null;
    const locked = this.level.doors.filter((d) => !d.open);
    if (locked.length > 0) {
      const next = locked.reduce((a, b) => (b.y > a.y ? b : a));
      return { type: 'door', x: next.x, y: next.y };
    }
    const mt = this.level.missionType || 'DESTROY_EAGLE';
    if (mt === 'SABOTAGE_GENERATORS' || mt === 'STEAL_ENIGMA') {
      const nextT = (this.level.missionTargets || []).find((t) => !t.completed);
      if (nextT) return { type: mt === 'STEAL_ENIGMA' ? 'enigma' : 'generator', x: nextT.x, y: nextT.y };
    } else if (mt === 'ASSASSINATE_COMMAND') {
      const nextE = this.enemies.find((e) => e.isMissionTarget && e.hp > 0);
      if (nextE) return { type: 'command', x: nextE.x, y: nextE.y };
    }
    const core = this.level.eagleCore;
    return core.alive ? { type: 'eagle', x: core.x, y: core.y } : null;
  }

  // ==================== RED P2P ====================
  buildNetworkSnapshot(fullHistory = false) {
    const sfxOut = this.netSfxQueue.splice(0, this.netSfxQueue.length);
    const bt = fullHistory ? this.brokenTileHistory : this.brokenTileHistory.slice(this._btSentIdx);
    this._btSentIdx = this.brokenTileHistory.length;

    const near = (x, y, r) => this.players.some((p) => Math.abs(p.x - x) < r && Math.abs(p.y - y) < r);
    const r1 = (v) => Math.round(v * 10) / 10;

    return {
      st: this.state,
      gm: this.gameMode,
      tm: this.raceTeamMode,
      hw: this.hordeWave,
      rd: this.raceDamage,
      rw: this.raceWinner,
      eab: this.eagleAlertBanner,
      ftp: (this.level.floorTraps || []).map((t) => t.timer),
      lv: { d: this.depth, s: this.level.seed },
      mr: this.level.mapRevealed ? 1 : 0,
      lf: this.levelFrames,
      lk: this.levelKills,
      la: this.levelAlarms,
      ls: this.levelSecrets,
      tk: this.totalKills,
      tf: this.totalFrames,
      lct: this.levelClearTimer,
      kc: this.keycards,
      al: this.globalAlert,
      at: this.alarmTimer,
      ec: { hp: this.level.eagleCore.hp, alive: this.level.eagleCore.alive },
      bt,
      dr: this.level.doors.map((d) => (d.open ? 1 : 0)),
      lo: this.level.lootContainers.map((b) => (b.opened ? 1 : 0)),
      sw: this.level.switches.map((s) => (s.used ? 1 : 0)),
      pr: this.level.props.map((p) => (p.hp <= 0 ? 2 : p.used ? 1 : 0)),
      pk: this.level.pickups.map((p) => ({ id: p.id, x: Math.round(p.x), y: Math.round(p.y), type: p.type })),
      sm: this.level.smokes.map((s) => ({ x: Math.round(s.x), y: Math.round(s.y), r: s.r, life: s.life, maxLife: s.maxLife })),
      gc: this.level.gasClouds.map((g) => ({ x: Math.round(g.x), y: Math.round(g.y), r: g.r, life: g.life })),
      ms: this.level.mortarStrikes.map((m) => ({ x: Math.round(m.x), y: Math.round(m.y), r: m.r, fuse: m.fuse, maxFuse: m.maxFuse })),
      dc: this.decoys.map((d) => ({ x: Math.round(d.x), y: Math.round(d.y) })),
      mts: (this.level.missionTargets || []).map((t) => ({ hp: t.hp, c: t.completed ? 1 : 0 })),
      bds: (this.bodies || []).filter((b) => !b.hidden).slice(-40),
      als: (this.allies || []).map((a) => ({ x: Math.round(a.x), y: Math.round(a.y), f: Math.round((a.facing || 0) * 100) / 100 })),
      pgs: (this.pings || []).map((p) => ({ x: Math.round(p.x), y: Math.round(p.y), by: p.by, color: p.color, life: p.life })),
      sb: this.speechBubbles.map((b) => ({ sid: b.speakerId, x: Math.round(b.x), y: Math.round(b.y), text: b.text, st: b.style })),
      bs: (this.level.bloodStains || []).slice(-120),
      pl: this.players.map((p) => ({
        slot: p.slot, name: p.name, color: p.color, skin: p.skin,
        x: r1(p.x), y: r1(p.y),
        aimAngle: Math.round(p.aimAngle * 100) / 100,
        aimOffX: Math.round(p.aimOffX),
        aimOffY: Math.round(p.aimOffY),
        hp: p.hp, maxHp: p.maxHp, armor: p.armor, maxArmor: p.maxArmor,
        stamina: Math.round(p.stamina), maxStamina: p.maxStamina,
        inBush: p.inBush, downed: p.downed, cloaked: p.cloaked,
        rt: p.respawnTimer || 0, iv: p.invulnTimer || 0, team: p.team || 'A',
        st: p.stats || { pvpKills: 0, deaths: 0, coreDamage: 0, aiKills: 0 },
        hiddenInPropId: p.hiddenInPropId,
        abilities: p.abilities,
        reloadTimer: p.reloadTimer,
        hotbar: p.hotbar,
        activeSlot: p.activeSlot,
        lastWeaponId: p.lastWeaponId,
        unlockedWeapons: p.unlockedWeapons,
        ammoInMag: p.ammoInMag,
        gadgetCharges: p.gadgetCharges,
      })),
      en: this.enemies
        .filter((e) => near(e.x, e.y, 640))
        .map((e) => ({
          id: e.id, kind: e.kind, x: r1(e.x), y: r1(e.y), x2: e.x2, y2: e.y2,
          ib: e.isBoss ? 1 : 0, bv: e.bossVariant || null,
          rmn: e.railMin, rmx: e.railMax, da: e.domeActive === false ? 0 : 1,
          bn: e.burnTimer > 0 ? 1 : 0,
          radius: e.radius, facing: Math.round(e.facing * 100) / 100,
          hp: e.hp, maxHp: e.maxHp, suspicion: Math.round(e.suspicion * 100) / 100,
          aiState: e.aiState, empTimer: e.empTimer, fov: e.fov, viewRange: e.viewRange,
          aimTimer: e.aimTimer,
        })),
      bu: this.bullets
        .filter((b) => near(b.x, b.y, 520))
        .map((b) => ({
          t: b.type === 'flame' ? 'f' : b.type === 'rocket' ? 'r' : b.type === 'tesla' ? 'e' : 'b',
          x: Math.round(b.x), y: Math.round(b.y), px: Math.round(b.prevX), py: Math.round(b.prevY),
          c: b.color, a: b.type === 'flame' ? Math.round((1 - b.life / b.maxLife) * 100) / 100 : 0,
        })),
      tg: this.thrownGadgets.map((g) => ({ kind: g.kind, fe: g.fromEnemy ? 1 : 0, x: Math.round(g.x), y: Math.round(g.y), tp: g.travelProgress })),
      shw: this.shockwaves.map((s) => ({ x: Math.round(s.x), y: Math.round(s.y), maxR: s.maxR, color: s.color, life: s.life, maxLife: s.maxLife })),
      ft: this.floatingTexts.map((f) => ({ x: Math.round(f.x), y: Math.round(f.y), text: f.text, color: f.color })),
      sfx: sfxOut,
    };
  }

  applyNetworkSnapshot(snap) {
    if (!snap) return;
    const prevState = this.state;

    this.gameMode = snap.gm || GAME_MODE.CAMPAIGN;
    this.raceTeamMode = snap.tm || '1v1';
    this.hordeWave = snap.hw || 1;
    if (snap.rd) this.raceDamage = snap.rd;
    this.raceWinner = snap.rw || null;
    this.eagleAlertBanner = snap.eab || null;

    const wantRace = this.gameMode === GAME_MODE.EAGLE_RACE || this.gameMode === GAME_MODE.DEATHMATCH;
    if (
      !this.level ||
      Boolean(this.level.isRaceArena) !== wantRace ||
      this.level.depth !== snap.lv.d ||
      this.level.seed !== snap.lv.s
    ) {
      this.depth = snap.lv.d;
      this.level = wantRace
        ? generateRaceArena(snap.lv.s, this.raceTeamMode, this.gameMode === GAME_MODE.DEATHMATCH)
        : generateLevel(snap.lv.d, snap.lv.s);
      this.particles = [];
      this.afterimages = [];
    }

    this.state = snap.st;
    this.level.mapRevealed = snap.mr === 1;
    this.levelFrames = snap.lf;
    this.levelKills = snap.lk;
    this.levelAlarms = snap.la;
    this.levelSecrets = snap.ls;
    this.totalKills = snap.tk;
    this.totalFrames = snap.tf;
    this.levelClearTimer = snap.lct;
    this.keycards = snap.kc;
    this.globalAlert = snap.al;
    this.alarmTimer = snap.at;

    const lvl = this.level;
    lvl.eagleCore.hp = snap.ec.hp;
    lvl.eagleCore.alive = snap.ec.alive;

    if (Array.isArray(snap.bt)) {
      for (const [r, c, cell] of snap.bt) {
        if (lvl.grid[r] && lvl.grid[r][c] !== cell) {
          lvl.grid[r][c] = cell;
          this._spawnParticles((c + 0.5) * TILE_SIZE, (r + 0.5) * TILE_SIZE, '#b9412c', 6, 2.2);
        }
      }
    }
    snap.dr?.forEach((v, i) => {
      const d = lvl.doors[i];
      if (!d) return;
      d.open = v === 1;
      if (d.open) for (const [r, c] of d.cells) lvl.grid[r][c] = CELL.DOOR_OPEN;
    });
    snap.lo?.forEach((v, i) => {
      if (lvl.lootContainers[i]) lvl.lootContainers[i].opened = v === 1;
    });
    snap.sw?.forEach((v, i) => {
      if (lvl.switches[i]) lvl.switches[i].used = v === 1;
    });
    snap.pr?.forEach((v, i) => {
      if (lvl.props[i]) {
        lvl.props[i].used = v >= 1;
        if (v === 2) lvl.props[i].hp = 0;
      }
    });
    lvl.pickups = snap.pk || [];
    lvl.smokes = snap.sm || [];
    lvl.gasClouds = snap.gc || [];
    lvl.mortarStrikes = snap.ms || [];
    if (Array.isArray(snap.ftp) && Array.isArray(lvl.floorTraps)) {
      snap.ftp.forEach((t, i) => {
        if (lvl.floorTraps[i]) lvl.floorTraps[i].timer = t;
      });
    }
    if (Array.isArray(snap.bs)) lvl.bloodStains = snap.bs;
    if (Array.isArray(snap.mts) && Array.isArray(lvl.missionTargets)) {
      snap.mts.forEach((m, idx) => {
        if (lvl.missionTargets[idx]) {
          lvl.missionTargets[idx].hp = m.hp;
          lvl.missionTargets[idx].completed = m.c === 1;
        }
      });
    }
    if (Array.isArray(snap.bds)) this.bodies = snap.bds;
    if (Array.isArray(snap.als)) this.allies = snap.als.map((a) => ({ x: a.x, y: a.y, facing: a.f }));
    if (Array.isArray(snap.pgs)) this.pings = snap.pgs;
    this.decoys = snap.dc || [];
    if (Array.isArray(snap.sb)) {
      this.speechBubbles = snap.sb.map((b) => ({
        speakerId: b.sid,
        x: b.x,
        y: b.y,
        text: b.text,
        style: b.st,
        life: 12,
        maxLife: 12,
      }));
    }

    const local = this.player;
    const localSlotSel = local ? local.activeSlot : 0;
    const localOffX = local ? local.aimOffX : 0;
    const localOffY = local ? local.aimOffY : -92;
    const localAim = local ? local.aimAngle : -Math.PI / 2;

    this.players = snap.pl.map((sp) => {
      const isLocal = sp.slot === this.localSlot;
      return {
        ...sp,
        vx: 0,
        vy: 0,
        radius: 10,
        aimOffX: isLocal ? localOffX : sp.aimOffX,
        aimOffY: isLocal ? localOffY : sp.aimOffY,
        aimAngle: isLocal ? localAim : sp.aimAngle,
        respawnTimer: sp.rt || 0,
        invulnTimer: sp.iv || 0,
        team: sp.team || 'A',
        stats: sp.st || { pvpKills: 0, deaths: 0, coreDamage: 0, aiKills: 0 },
        activeSlot: isLocal && localSlotSel < sp.hotbar.length ? localSlotSel : sp.activeSlot,
      };
    });

    this.enemies = snap.en.map((se) => ({
      ...se,
      isBoss: se.ib === 1,
      bossVariant: se.bv || null,
      railMin: se.rmn,
      railMax: se.rmx,
      domeActive: se.da !== 0,
      burnTimer: se.bn ? 10 : 0,
      visionPoly: [],
    }));
    this.bullets = snap.bu.map((b) => ({
      type: b.t === 'f' ? 'flame' : b.t === 'r' ? 'rocket' : b.t === 'e' ? 'tesla' : 'bullet',
      x: b.x, y: b.y, vx: b.x - b.px, vy: b.y - b.py, age: b.a, color: b.c,
    }));
    this.tracers = snap.bu.filter((b) => b.t === 'b' || b.t === 'e').map((b) => ({ x1: b.px, y1: b.py, x2: b.x, y2: b.y, color: b.c, life: 3 }));
    this.thrownGadgets = snap.tg.map((g) => ({ kind: g.kind, fromEnemy: g.fe === 1, x: g.x, y: g.y, travelProgress: g.tp }));
    this.shockwaves = snap.shw;
    this.floatingTexts = snap.ft.map((f) => ({ ...f, life: 10 }));

    if (Array.isArray(snap.sfx)) for (const [name, arg] of snap.sfx) this._invokeSfx(name, arg);
    if (prevState !== this.state) this.ui?.onStateChange(this);
  }
}

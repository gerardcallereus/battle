import { sfx } from './audio.js';
import {
  ABILITIES,
  ABILITY_KEYS,
  ALERT_STATE,
  CAMERA_KINDS,
  CELL,
  COMBATANT_KINDS,
  ENEMY_DEFS,
  ENEMY_KIND,
  GADGET_ORDER,
  GADGETS,
  LOOT_TYPES,
  PICKUP_TYPES,
  PROP_TYPES,
  TILE_SIZE,
  VIEW_H,
  VIEW_W,
  WEAPON_ORDER,
  WEAPONS,
} from './config.js';
import { generateLevel } from './levelgen.js';
import {
  angleDiff,
  computeVisionPolygon,
  distToSegment,
  hasDirectLineOfSight,
  hasLineOfSightInCone,
  isCellSolidDrone,
  isCellSolidGround,
} from './los.js';
import { CALLSIGNS, SQUAD_COLORS } from './network.js';

export const GAME_STATE = {
  BRIEFING: 'BRIEFING',
  PLAYING: 'PLAYING',
  PAUSED: 'PAUSED',
  LEVEL_CLEAR: 'LEVEL_CLEAR',
  DEFEAT: 'DEFEAT',
};

const SPAWN_OFFSETS = [
  { dx: -18, dy: 0 },
  { dx: 18, dy: 0 },
  { dx: -48, dy: -10 },
  { dx: 48, dy: -10 },
];

const PREF_DIST = {
  PATROL: 115, OFFICER: 125, HEAVY: 88, ELITE: 98, FLAMER: 54,
  BAZOOKA: 180, SNIPER: 9999, GRENADIER: 155, DOG: 0,
};

const STATIONARY_GUN = {
  TURRET: { rate: 0.06, turn: 0.06, speed: 8.8, dmg: 12, cd: 14, spread: 0.06, color: '#f87171' },
  WATCHTOWER: { rate: 0.05, turn: 0.05, speed: 9.2, dmg: 10, cd: 9, spread: 0.1, color: '#fde047' },
  MG_NEST: { rate: 0.07, turn: 0.07, speed: 9.5, dmg: 9, cd: 6, spread: 0.16, color: '#fca5a5' },
};

const LEVEL_CLEAR_FRAMES = 300;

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
    // Per defecte 100% teclat sense dependre del ratolí! (el ratolí només s'usa si es clica al canvas)
    this.mouse = {
      viewX: VIEW_W / 2, viewY: VIEW_H / 2 - 40, worldX: 0, worldY: 0,
      leftDown: false, leftJust: false, rightJust: false, active: false,
    };
    this.pendingClientActions = { dash: false, fireJust: false, gadgetJust: false, reload: false, interact: false };

    this.netSfxQueue = [];
    this.brokenTileHistory = [];
    this._btSentIdx = 0;
    this.pendingExplosions = [];
    this.camera = { x: 0, y: 0, shake: 0 };

    this.startRun([{ slot: 0, name: 'ALFA', color: SQUAD_COLORS[0] }], 12345, false);
  }

  get player() {
    return this.players.find((p) => p.slot === this.localSlot) || this.players[0];
  }

  get currentWeapon() {
    const p = this.player;
    const id = p?.unlockedWeapons[p.currentWeaponIdx] || 'PISTOL_S';
    return WEAPONS[id] || WEAPONS.PISTOL_S;
  }

  get currentGadget() {
    const p = this.player;
    return GADGETS[GADGET_ORDER[p?.gadgetIdx ?? 0] || 'C4'];
  }

  _createOperative(slot, name, color, x, y, weapons = ['PISTOL_S']) {
    return {
      slot,
      name: name || CALLSIGNS[slot] || `OP-${slot + 1}`,
      color: color || SQUAD_COLORS[slot % SQUAD_COLORS.length],
      x, y,
      radius: 10,
      aimAngle: -Math.PI / 2,
      hp: 100, maxHp: 100,
      armor: 25, maxArmor: 100,
      stamina: 100, maxStamina: 100,
      speedMult: 1.0, damageMult: 1.0,
      sprinting: false, inBush: false, downed: false,
      cloaked: false, stillFrames: 0,
      hiddenInPropId: null,
      abilities: [],
      dashTimer: 0, dashCooldown: 0, dashVx: 0, dashVy: 0,
      unlockedWeapons: [...weapons],
      currentWeaponIdx: weapons.length - 1,
      ammoInMag: emptyAmmo(),
      fireCooldown: 0, reloadTimer: 0,
      gadgetIdx: 0,
      gadgetCharges: { C4: 3, EMP: 2, FRAG: 2, SMOKE: 2 },
      gadgetCooldown: 0,
      walkAnim: 0,
    };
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
      // Si ja té les 10 habilitats, potenciador extra d'estat!
      op.damageMult += 0.15;
      op.maxHp += 15;
      op.hp = Math.min(op.maxHp, op.hp + 25);
    }
    const def = ABILITIES[chosen];
    const px = notifyPos ? notifyPos.x : op.x;
    const py = notifyPos ? notifyPos.y : op.y;
    this._spawnParticles(px, py, def.color, 18, 2.8);
    this._addFloatingText(px, py - 22, `${def.icon} ${def.name.toUpperCase()}!`, def.color);
    return def;
  }

  // ==================== CICLE DE PARTIDA ====================
  startRun(roster, runSeed, startPlaying = true) {
    this.runSeed = (runSeed ?? Math.floor(Math.random() * 1e9)) >>> 0;
    this.totalKills = 0;
    this.totalFrames = 0;
    this.totalAlarms = 0;
    this.totalSecrets = 0;

    const activeRoster = roster && roster.length > 0 ? roster : [{ slot: 0, name: 'ALFA', color: SQUAD_COLORS[0] }];
    this.players = activeRoster.map((m) => this._createOperative(m.slot, m.name, m.color, 0, 0));
    this.loadLevel(1);
    this.state = startPlaying ? GAME_STATE.PLAYING : GAME_STATE.BRIEFING;
    this.ui?.onStateChange(this);
  }

  levelSeedFor(depth) {
    return (this.runSeed + Math.imul(depth, 7919)) >>> 0;
  }

  loadLevel(depth) {
    this.depth = depth;
    this.level = generateLevel(depth, this.levelSeedFor(depth));
    this._resetLevelRuntime();

    const sp = this.level.playerSpawn;
    for (const op of this.players) {
      const off = SPAWN_OFFSETS[op.slot % SPAWN_OFFSETS.length];
      op.x = sp.x + off.dx;
      op.y = sp.y + off.dy;
      op.aimAngle = -Math.PI / 2;
      op.dashTimer = 0;
      op.reloadTimer = 0;
      op.hiddenInPropId = null;
      op.cloaked = false;
      if (op.downed || op.hp <= 0) {
        op.downed = false;
        op.hp = Math.round(op.maxHp * 0.55);
      }
      for (const id of op.unlockedWeapons) op.ammoInMag[id] = WEAPONS[id].magSize;
    }
    this._centerCameraImmediate();
  }

  _resetLevelRuntime() {
    const lvl = this.level;
    this.levelFrames = 0;
    this.levelKills = 0;
    this.levelAlarms = 0;
    this.levelSecrets = 0;
    this.alarmTimer = 0;
    this.globalAlert = ALERT_STATE.HIDDEN;
    this.keycards = 0;
    this.levelClearTimer = 0;
    this.brokenTileHistory = [];
    this._btSentIdx = 0;
    this.netSfxQueue = [];
    this.pendingExplosions = [];
    this.bullets = [];
    this.tracers = [];
    this.thrownGadgets = [];
    this.particles = [];
    this.shockwaves = [];
    this.floatingTexts = [];
    this.afterimages = [];
    this.nearbyLoot = null;
    this.nearbyDownedAlly = null;
    this.nearbySwitch = null;
    this.nearbyDoor = null;
    this.nearbyProp = null;
    this._pickupId = 1;

    const hpScale = 1 + (this.depth - 1) * 0.08;
    this.enemies = lvl.enemies.map((def, idx) => {
      const base = ENEMY_DEFS[def.kind];
      return {
        id: `e${this.depth}_${idx}`,
        kind: def.kind,
        sector: def.sector,
        x: def.x,
        y: def.y,
        x2: def.x2,
        y2: def.y2,
        railMin: def.railMin,
        railMax: def.railMax,
        railSpeed: def.railSpeed || 0.9,
        railDir: idx % 2 === 0 ? 1 : -1,
        rotSpeed: def.rotSpeed || 0.025,
        domeActive: true,
        radius: base.radius,
        hp: Math.round(base.hp * hpScale),
        maxHp: Math.round(base.hp * hpScale),
        fov: def.fov ?? base.fov,
        viewRange: def.viewRange ?? base.viewRange,
        baseAngle: def.baseAngle ?? Math.PI / 2,
        facing: def.baseAngle ?? Math.PI / 2,
        sweepArc: def.sweepArc ?? 0.6,
        sweepSpeed: def.sweepSpeed ?? 0.018,
        waypoints: def.waypoints || [],
        wpIndex: 0,
        suspicion: 0,
        aiState: 'PATROL',
        alertMemory: 0,
        investigateX: def.x,
        investigateY: def.y,
        fireCooldown: 30 + (idx % 7) * 9,
        altCooldown: 90 + (idx % 5) * 20,
        empTimer: 0,
        burnTimer: 0,
        strafeDir: idx % 2 === 0 ? 1 : -1,
        strafeTimer: 45,
        aimTimer: 0,
        burstLeft: 3,
        tripCooldown: 0,
        visionPoly: [],
        dmgMult: 1 + (this.depth - 1) * 0.06,
        phase: idx * 0.85,
      };
    });
  }

  nextLevel() {
    this.totalFrames += this.levelFrames;
    this.loadLevel(this.depth + 1);
    this.state = GAME_STATE.PLAYING;
    this.ui?.onStateChange(this);
  }

  syncRosterOperatives(roster) {
    if (this.isClientMode) return;
    const sharedWeapons = this.players[0]?.unlockedWeapons || ['PISTOL_S'];
    for (const member of roster) {
      const existing = this.players.find((p) => p.slot === member.slot);
      if (existing) {
        existing.name = member.name;
        existing.color = member.color;
      } else {
        const anchor = this.players.find((p) => !p.downed) || this.level.playerSpawn;
        const op = this._createOperative(member.slot, member.name, member.color, anchor.x, anchor.y, sharedWeapons);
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

  // ==================== SO ====================
  _sfx(name, arg = false) {
    this._invokeSfx(name, arg);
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

  // ==================== ENTRADA (100% TECLAT SENSE NECESSITAR RATOLÍ!) ====================
  onKeyDown(code) {
    // Si l'usuari fa servir les Fletxes o tecles d'acció, desactivar qualsevol apuntat de ratolí residual!
    if (
      code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight' ||
      code === 'Comma' || code === 'Period'
    ) {
      this.mouse.active = false;
    }
    if (!this.keys.has(code)) {
      this.justPressed.add(code);
      if (code === 'Space' || code === 'KeyC') this.pendingClientActions.dash = true;
      if (code === 'KeyZ' || code === 'KeyJ' || code === 'Enter' || code === 'ControlRight') {
        this.pendingClientActions.fireJust = true;
      }
      if (code === 'KeyG' || code === 'KeyX' || code === 'KeyK') {
        this.pendingClientActions.gadgetJust = true;
      }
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
    // Guardem coordenades però NO activem mouse.active per moure el cursor accidentalment!
    this.mouse.viewX = viewX;
    this.mouse.viewY = viewY;
  }

  onMouseDown(button) {
    sfx.ensure();
    // Només si l'usuari fa clic explícit al canvas s'apunta cap al clic
    this.mouse.active = true;
    if (button === 0) {
      this.mouse.leftDown = true;
      this.mouse.leftJust = true;
      this.pendingClientActions.fireJust = true;
    } else if (button === 2) {
      this.mouse.rightJust = true;
      this.pendingClientActions.gadgetJust = true;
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

  cycleWeapon(delta = 1) {
    const p = this.player;
    const n = p.unlockedWeapons.length;
    if (n <= 1) return;
    p.currentWeaponIdx = (p.currentWeaponIdx + delta + n) % n;
    p.reloadTimer = 0;
    sfx.playReload();
  }

  selectWeaponBySlot(i) {
    const p = this.player;
    if (i >= 0 && i < p.unlockedWeapons.length) {
      p.currentWeaponIdx = i;
      p.reloadTimer = 0;
      sfx.playReload();
    }
  }

  cycleGadget() {
    const p = this.player;
    p.gadgetIdx = (p.gadgetIdx + 1) % GADGET_ORDER.length;
    sfx.playC4Beep();
  }

  selectGadgetByKey(key) {
    const idx = GADGET_ORDER.indexOf(key);
    if (idx !== -1) {
      this.player.gadgetIdx = idx;
      sfx.playC4Beep();
    }
  }

  // Assistent subtil de punteria per a teclat (si hi ha un enemic dins de ±18° amb visió directa)
  _applyKeyboardAimAssist(p, rawAngle) {
    if (!p || !this.enemies) return rawAngle;
    let bestAngle = rawAngle;
    let bestScore = Infinity;
    for (const e of this.enemies) {
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d > 260 || d < 8) continue;
      const ta = Math.atan2(dy, dx);
      const diff = Math.abs(angleDiff(rawAngle, ta));
      if (diff <= 0.30 && hasDirectLineOfSight(this.level, p.x, p.y, e.x, e.y)) {
        const score = d + diff * 180;
        if (score < bestScore) {
          bestScore = score;
          bestAngle = ta;
        }
      }
    }
    return bestAngle;
  }

  buildLocalInputState(consumePending = false) {
    const p = this.player;

    // 1. Moviment amb WASD
    let mx = 0;
    let my = 0;
    if (this.keys.has('KeyW')) my -= 1;
    if (this.keys.has('KeyS')) my += 1;
    if (this.keys.has('KeyA')) mx -= 1;
    if (this.keys.has('KeyD')) mx += 1;
    if (mx !== 0 && my !== 0) {
      mx *= Math.SQRT1_2;
      my *= Math.SQRT1_2;
    }

    // 2. Gir i Apuntat amb Teclat (Fletxes ↑↓←→ en 8 direccions, o , / . per rotació suau, o auto-gir amb WASD!)
    let ax = 0;
    let ay = 0;
    if (this.keys.has('ArrowUp')) ay -= 1;
    if (this.keys.has('ArrowDown')) ay += 1;
    if (this.keys.has('ArrowLeft')) ax -= 1;
    if (this.keys.has('ArrowRight')) ax += 1;

    const wmx = this.mouse.viewX + this.camera.x;
    const wmy = this.mouse.viewY + this.camera.y;
    let aimAngle = p ? p.aimAngle : -Math.PI / 2;

    if (ax !== 0 || ay !== 0) {
      this.mouse.active = false;
      aimAngle = this._applyKeyboardAimAssist(p, Math.atan2(ay, ax));
    } else if (this.keys.has('Comma') || this.keys.has('Period')) {
      this.mouse.active = false;
      const turnDir = (this.keys.has('Period') ? 1 : 0) - (this.keys.has('Comma') ? 1 : 0);
      aimAngle += turnDir * 0.085;
    } else if (this.mouse.active && this.mouse.leftDown && p) {
      aimAngle = Math.atan2(wmy - p.y, wmx - p.x);
    } else if (mx !== 0 || my !== 0) {
      this.mouse.active = false;
      // En caminar amb WASD gira automàticament en la direcció de marxa (llevat que mantinguis foc per fer strafe!)
      const holdingFire = this.keys.has('KeyZ') || this.keys.has('KeyJ') || this.keys.has('Enter') || this.keys.has('ControlRight');
      if (!holdingFire) {
        aimAngle = this._applyKeyboardAimAssist(p, Math.atan2(my, mx));
      }
    }

    const pa = this.pendingClientActions;
    const fireHeld =
      this.mouse.leftDown ||
      this.keys.has('KeyZ') ||
      this.keys.has('KeyJ') ||
      this.keys.has('Enter') ||
      this.keys.has('ControlRight');

    const pkt = {
      mx, my, aimAngle,
      mouseActive: this.mouse.active && this.mouse.leftDown,
      worldMouseX: wmx,
      worldMouseY: wmy,
      sprint: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      fireHeld,
      dash: consumePending ? pa.dash : this._consume('Space') || this._consume('KeyC'),
      fireJust: consumePending
        ? pa.fireJust
        : this.mouse.leftJust || this._consume('KeyZ') || this._consume('KeyJ') || this._consume('Enter') || this._consume('ControlRight'),
      gadgetJust: consumePending
        ? pa.gadgetJust
        : this.mouse.rightJust || this._consume('KeyG') || this._consume('KeyX') || this._consume('KeyK'),
      reload: consumePending ? pa.reload : this._consume('KeyR'),
      interact: consumePending ? pa.interact : this._consume('KeyE') || this._consume('KeyF'),
      weaponIdx: p ? p.currentWeaponIdx : 0,
      gadgetIdx: p ? p.gadgetIdx : 0,
    };
    if (consumePending) {
      pa.dash = pa.fireJust = pa.gadgetJust = pa.reload = pa.interact = false;
    }
    return pkt;
  }

  // ==================== UPDATE ====================
  update(remoteInputsMap = null) {
    this.frame++;

    if (this.state === GAME_STATE.PLAYING) {
      if (this._consume('Tab')) this.cycleWeapon(1);
      for (let i = 1; i <= 8; i++) {
        if (this._consume(`Digit${i}`)) this.selectWeaponBySlot(i - 1);
      }
      if (this._consume('KeyQ')) this.cycleGadget();
    }

    if (this.isClientMode) {
      if (this.state === GAME_STATE.PLAYING) {
        this._updateLocalProximityPrompts();
        this._recomputeVisibleConesClient();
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

    if (this.state === GAME_STATE.LEVEL_CLEAR) {
      this._updateEffects();
      this.levelClearTimer--;
      if (this.levelClearTimer <= 0 || (!remoteInputsMap && this._consume('Enter'))) {
        this.nextLevel();
      }
      this.ui?.onHudUpdate(this);
      this._clearFrameInputs();
      return;
    }

    if (this.state === GAME_STATE.DEFEAT) {
      this._updateEffects();
      if (!remoteInputsMap && (this._consume('Enter') || this._consume('KeyR'))) {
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

    this.levelFrames++;

    const localInput = this.buildLocalInputState(false);
    for (const op of this.players) {
      if (op.slot === this.localSlot) {
        this._stepOperative(op, localInput);
      } else if (remoteInputsMap && remoteInputsMap.has(op.slot)) {
        const rIn = remoteInputsMap.get(op.slot);
        this._stepOperative(op, rIn);
        rIn.dash = rIn.fireJust = rIn.gadgetJust = rIn.reload = rIn.interact = false;
      }
    }

    this._updateLocalProximityPrompts();
    this._updateGadgets();
    this._updateBullets();
    this._processPendingExplosions();
    this._updateEnemies();
    this._processPendingExplosions();
    this._updatePickups();
    this._updateSmokes();
    if (this.frame % 12 === 0) this._updateDoors();
    this._updateAlertStatus();
    this._updateEffects();
    this._updateCamera();

    const allDown = this.players.every((op) => op.downed || op.hp <= 0);
    if (allDown) {
      this.state = GAME_STATE.DEFEAT;
      this.totalFrames += this.levelFrames;
      this._sfx('defeat');
      this.ui?.onStateChange(this);
    } else if (!this.level.eagleCore.alive) {
      this.state = GAME_STATE.LEVEL_CLEAR;
      this.levelClearTimer = LEVEL_CLEAR_FRAMES;
      this._sfx('victory');
      this.ui?.onStateChange(this);
    }

    this.ui?.onHudUpdate(this);
    this._clearFrameInputs();
  }

  _clearFrameInputs() {
    this.justPressed.clear();
    this.mouse.leftJust = false;
    this.mouse.rightJust = false;
  }

  // ==================== INTERACCIONS AMB MOBILIARI, PORTES I COFRES ====================
  _findInteraction(p) {
    if (p.hiddenInPropId) {
      const prop = this.level.props.find((pr) => pr.id === p.hiddenInPropId);
      return { type: 'exit_hide', target: prop };
    }
    const ally = this.players.find(
      (a) => a.slot !== p.slot && a.downed && Math.hypot(a.x - p.x, a.y - p.y) <= 46
    );
    if (ally) return { type: 'revive', target: ally };
    const sw = this.level.switches.find((s) => !s.used && Math.hypot(s.x - p.x, s.y - p.y) <= 40);
    if (sw) return { type: 'switch', target: sw };
    const door = this.level.doors.find((d) => !d.open && Math.hypot(d.x - p.x, d.y - p.y) <= 48);
    if (door) return { type: 'door', target: door };
    const box = this.level.lootContainers.find((b) => !b.opened && Math.hypot(b.x - p.x, b.y - p.y) <= 44);
    if (box) return { type: 'loot', target: box };
    const prop = this.level.props.find((pr) => {
      if (pr.hp <= 0) return false;
      if (pr.type === 'TABLE') return false;
      if (pr.type !== 'WARDROBE' && pr.used) return false;
      return Math.hypot(pr.x - p.x, pr.y - p.y) <= 42;
    });
    if (prop) return { type: 'prop', target: prop };
    return null;
  }

  _updateLocalProximityPrompts() {
    const p = this.player;
    this.nearbyLoot = this.nearbyDownedAlly = this.nearbySwitch = this.nearbyDoor = this.nearbyProp = null;
    if (!p || p.downed) return;
    const it = this._findInteraction(p);
    if (!it) return;
    if (it.type === 'revive') this.nearbyDownedAlly = it.target;
    else if (it.type === 'switch') this.nearbySwitch = it.target;
    else if (it.type === 'door') this.nearbyDoor = it.target;
    else if (it.type === 'loot') this.nearbyLoot = it.target;
    else if (it.type === 'prop' || it.type === 'exit_hide') this.nearbyProp = it.target;
  }

  _interact(p) {
    const it = this._findInteraction(p);
    if (!it) return;

    if (it.type === 'exit_hide') {
      p.hiddenInPropId = null;
      this._sfx('dash');
      this._addFloatingText(p.x, p.y - 18, 'SORTINT DE L\'ARMARI', '#cbd5e1');
      return;
    }

    if (it.type === 'revive') {
      const a = it.target;
      a.downed = false;
      a.hp = Math.round(a.maxHp * 0.55);
      this._sfx('loot');
      this._spawnParticles(a.x, a.y, '#4ade80', 18, 2.6);
      this._addFloatingText(a.x, a.y - 20, `${a.name} REANIMAT!`, '#4ade80');
      return;
    }

    if (it.type === 'switch') {
      it.target.used = true;
      this._applySaboteurBonus(p);
      const door = this.level.doors.find((d) => d.sector === it.target.sector);
      if (door && !door.open) this._openDoor(door, 'INTERRUPTOR ACTIVAT — PORTA OBERTA');
      else this._sfx('pickup');
      return;
    }

    if (it.type === 'door') {
      if (this.keycards > 0) {
        this.keycards--;
        this._openDoor(it.target, "TARGETA D'ACCÉS ACCEPTADA");
      } else {
        this._addFloatingText(it.target.x, it.target.y - 18, 'TANCADA: neteja sector, interruptor o targeta', '#f87171');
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
      p.gadgetCharges[g]++;
      this._addFloatingText(p.x, p.y - 28, '🔧 SABOTEJADOR: +25 HP & +1 GADGET', '#fbbf24');
    }
  }

  _interactWithProp(p, prop) {
    if (prop.type === 'WARDROBE') {
      p.hiddenInPropId = prop.id;
      p.x = prop.x;
      p.y = prop.y;
      p.sprinting = false;
      this._sfx('dash');
      this._addFloatingText(prop.x, prop.y - 20, '🗄️ AMAGAT A L\'ARMARI ([E] SORTIR)', '#38bdf8');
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
      this._addFloatingText(prop.x, prop.y - 20, '📻 RÀDIO SABOTEJADA: ALARMA CANCEL·LADA!', '#4ade80');
    } else if (prop.type === 'BREAKER') {
      let count = 0;
      for (const e of this.enemies) {
        if (e.sector === prop.sector && (CAMERA_KINDS.has(e.kind) || e.kind === ENEMY_KIND.LASER)) {
          e.empTimer = 1200; // 20 segons apagades!
          e.suspicion = 0;
          count++;
        }
      }
      this._sfx('emp');
      this._applySaboteurBonus(p);
      this._addFloatingText(prop.x, prop.y - 20, `⚡ CORRENT TALLAT: ${count} CÀMERES/LÀSERS APAGATS!`, '#38bdf8');
    } else if (prop.type === 'DESK') {
      const roll = Math.random();
      this._sfx('loot');
      this._applySaboteurBonus(p);
      if (!this.level.mapRevealed && roll < 0.45) {
        this.level.mapRevealed = true;
        this._addFloatingText(prop.x, prop.y - 20, '🗺️ PLÀNOLS DEL CASTELL REVELATS AL RADAR!', '#facc15');
      } else if (roll < 0.78) {
        this.keycards++;
        this._addFloatingText(prop.x, prop.y - 20, "🔑 TARGETA D'OFICIAL TROBADA!", '#22d3ee');
      } else {
        this.grantRandomAbility(p, prop);
      }
    } else if (prop.type === 'PLANT' || prop.type === 'BUNK' || prop.type === 'STATUE') {
      this._sfx('pickup');
      const roll = Math.random();
      if (prop.type === 'STATUE' && roll < 0.5) {
        this.grantRandomAbility(p, prop);
      } else if (roll < 0.45) {
        this._spawnPickup(prop.x, prop.y + 8, 'HEALTH');
        this._addFloatingText(prop.x, prop.y - 18, 'OBJECTE OCULT TROBAT!', '#34d399');
      } else if (roll < 0.8) {
        this._spawnPickup(prop.x, prop.y + 8, 'GADGET');
        this._addFloatingText(prop.x, prop.y - 18, 'SUBMINISTRAMENT TROBAT!', '#f97316');
      } else {
        this._addFloatingText(prop.x, prop.y - 18, 'RES D\'INTERÈS', '#94a3b8');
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
      if (!alive) this._openDoor(door, 'SECTOR NETEJAT — PORTA OBERTA');
    }
  }

  // ==================== OPERATIU ====================
  _stepOperative(p, inp) {
    if (!inp || p.downed) {
      if (p) {
        p.sprinting = false;
        p.hiddenInPropId = null;
      }
      return;
    }

    // Regeneració d'Escut Cinètic (Habilitat KINETIC_SHIELD)
    if (this.hasAbility(p, 'KINETIC_SHIELD') && this.frame % 36 === 0 && p.armor < p.maxArmor) {
      p.armor = Math.min(p.maxArmor, p.armor + 1);
    }

    // Si està amagat dins d'un armari
    if (p.hiddenInPropId) {
      p.stamina = Math.min(p.maxStamina, p.stamina + 0.6);
      if (inp.interact || inp.dash || inp.fireJust) {
        p.hiddenInPropId = null;
        this._sfx('dash');
      } else {
        return;
      }
    }

    if (typeof inp.weaponIdx === 'number' && inp.weaponIdx >= 0 && inp.weaponIdx < p.unlockedWeapons.length) {
      p.currentWeaponIdx = inp.weaponIdx;
    }
    if (typeof inp.gadgetIdx === 'number' && inp.gadgetIdx >= 0 && inp.gadgetIdx < GADGET_ORDER.length) {
      p.gadgetIdx = inp.gadgetIdx;
    }

    if (p.dashCooldown > 0) p.dashCooldown--;
    if (p.fireCooldown > 0) p.fireCooldown--;
    if (p.gadgetCooldown > 0) p.gadgetCooldown--;

    const wpn = WEAPONS[p.unlockedWeapons[p.currentWeaponIdx]] || WEAPONS.PISTOL_S;
    const reloadMult = this.hasAbility(p, 'CHRONO_REFLEX') ? 0.65 : 1.0;

    if (p.reloadTimer > 0) {
      p.reloadTimer--;
      if (p.reloadTimer === 0) {
        p.ammoInMag[wpn.id] = wpn.magSize;
        this._addFloatingText(p.x, p.y - 18, 'RECARREGAT', '#e2e8f0');
      }
    } else if (inp.reload && p.ammoInMag[wpn.id] < wpn.magSize) {
      p.reloadTimer = Math.max(12, Math.round(wpn.reloadFrames * reloadMult));
      this._sfx('reload');
    }

    const mx = inp.mx || 0;
    const my = inp.my || 0;
    if (typeof inp.aimAngle === 'number') p.aimAngle = inp.aimAngle;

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

      // Habilitat TESLA_DASH: pols PEM al voltant del dash!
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
        // Botes de Vellut eliminen el soroll de córrer!
        if (!this.hasAbility(p, 'GHOST_BOOTS') && this.frame % 18 === 0) {
          this._emitSoundPulse(p.x, p.y, 92);
        }
      } else {
        p.stamina = Math.min(p.maxStamina, p.stamina + 0.38 * p.speedMult);
      }

      const speed = (wantsSprint ? 3.25 : 2.12) * p.speedMult;
      if (mx !== 0 || my !== 0) {
        this._moveCircleEntity(p, mx * speed, my * speed, false);
        p.walkAnim += wantsSprint ? 0.32 : 0.2;
        p.stillFrames = 0;
        p.cloaked = false;
      } else {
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

    if (inp.interact) this._interact(p);

    if ((wpn.auto ? inp.fireHeld : inp.fireJust) && p.fireCooldown <= 0 && p.reloadTimer <= 0) {
      if (p.ammoInMag[wpn.id] > 0) {
        p.cloaked = false;
        p.stillFrames = 0;
        this._fireOperativeWeapon(p, wpn);
      } else {
        p.reloadTimer = Math.max(12, Math.round(wpn.reloadFrames * reloadMult));
        this._sfx('reload');
      }
    }

    if (inp.gadgetJust && p.gadgetCooldown <= 0) this._useOperativeGadget(p, inp);
  }

  _fireOperativeWeapon(p, wpn) {
    p.ammoInMag[wpn.id]--;
    p.fireCooldown = wpn.fireDelay;
    if (p.ammoInMag[wpn.id] === 0) {
      const reloadMult = this.hasAbility(p, 'CHRONO_REFLEX') ? 0.65 : 1.0;
      p.reloadTimer = Math.max(12, Math.round(wpn.reloadFrames * reloadMult));
    }

    const hasOptics = this.hasAbility(p, 'PIERCING_OPTICS');
    const hasIncendiary = this.hasAbility(p, 'INCENDIARY_ROUNDS');

    for (let i = 0; i < wpn.pellets; i++) {
      const angle = p.aimAngle + (Math.random() - 0.5) * wpn.spread * 2;
      const spd = wpn.speed * (hasOptics ? 1.15 : 1.0);
      this.bullets.push({
        type: wpn.type,
        x: p.x + Math.cos(angle) * 14,
        y: p.y + Math.sin(angle) * 14,
        prevX: p.x,
        prevY: p.y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        damage: Math.round(wpn.damage * p.damageMult),
        wallDamage: wpn.wallDamage,
        pierceShield: wpn.pierceShield || hasOptics,
        pierce: (wpn.pierce || 0) + (hasOptics && wpn.type === 'bullet' ? 1 : 0),
        incendiary: hasIncendiary,
        ownerSlot: p.slot,
        hitIds: null,
        blastRadius: wpn.blastRadius || 0,
        fromPlayer: true,
        color: hasIncendiary && wpn.type === 'bullet' ? '#fb923c' : wpn.tracerColor,
        life: wpn.life || 52,
        maxLife: wpn.life || 52,
        traveled: 0,
      });
    }

    const sfxName = {
      PISTOL_S: 'silenced', MP40: 'smg', SHOTGUN: 'shotgun', FG42: 'heavy',
      KAR98: 'sniper', MG42: 'mg', FLAMER: 'flame', PANZER: 'rocket',
    }[wpn.id];
    if (wpn.id !== 'FLAMER' || this.frame % 8 === 0) this._sfx(sfxName);

    if (p.slot === this.localSlot) {
      const kick = { SHOTGUN: 3.2, FG42: 2.2, KAR98: 3.5, MG42: 1.6, PANZER: 4.5 }[wpn.id] || 0;
      this.camera.shake = Math.max(this.camera.shake, kick);
    }
    if (this.frame % 4 === 0 || wpn.type !== 'flame') this._emitSoundPulse(p.x, p.y, wpn.noiseRadius);
    if (wpn.type !== 'flame') {
      this._spawnParticles(p.x + Math.cos(p.aimAngle) * 15, p.y + Math.sin(p.aimAngle) * 15, '#fef08a', 3, 1.6);
    }
  }

  _useOperativeGadget(p, inp) {
    const gKey = GADGET_ORDER[p.gadgetIdx] || 'C4';
    const cfg = GADGETS[gKey];
    if ((p.gadgetCharges[gKey] ?? 0) <= 0) {
      this._addFloatingText(p.x, p.y - 20, `SENSE ${gKey}`, '#f87171');
      return;
    }
    p.gadgetCharges[gKey]--;
    p.gadgetCooldown = 28;

    const defaultThrow = gKey === 'C4' ? 52 : gKey === 'SMOKE' ? 95 : 130;
    let tx = p.x + Math.cos(p.aimAngle) * defaultThrow;
    let ty = p.y + Math.sin(p.aimAngle) * defaultThrow;
    if (inp.mouseActive && typeof inp.worldMouseX === 'number') {
      const maxThrow = gKey === 'C4' ? 76 : 180;
      const dx = inp.worldMouseX - p.x;
      const dy = inp.worldMouseY - p.y;
      const d = Math.min(maxThrow, Math.hypot(dx, dy));
      const a = Math.atan2(dy, dx);
      tx = p.x + Math.cos(a) * d;
      ty = p.y + Math.sin(a) * d;
    }
    this.thrownGadgets.push({
      kind: gKey, fromEnemy: false,
      x: p.x, y: p.y, startX: p.x, startY: p.y, targetX: tx, targetY: ty,
      travelProgress: 0, fuse: cfg.fuseFrames, maxFuse: cfg.fuseFrames,
    });
    this._sfx(gKey === 'C4' ? 'c4plant' : 'dash');
  }

  // ==================== GADGETS I EXPLOSIONS ====================
  _updateGadgets() {
    for (let i = this.thrownGadgets.length - 1; i >= 0; i--) {
      const g = this.thrownGadgets[i];
      if (g.travelProgress < 1) {
        g.travelProgress = Math.min(1, g.travelProgress + (g.kind === 'C4' ? 0.14 : 0.08));
        g.x = g.startX + (g.targetX - g.startX) * g.travelProgress;
        g.y = g.startY + (g.targetY - g.startY) * g.travelProgress;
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
      this._explode(g.x, g.y, 72, g.damage || 45, { fromEnemy: true });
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
        if (ENEMY_DEFS[e.kind].empable) {
          e.empTimer = cfg.empFrames;
          e.suspicion = 0;
          e.aimTimer = 0;
          affected++;
          if (e.kind === ENEMY_KIND.DRONE) e.hp -= 26;
        } else {
          e.fireCooldown = Math.max(e.fireCooldown, 90);
          e.aimTimer = 0;
        }
      }
      if (affected > 0) this._addFloatingText(g.x, g.y - 14, `PEM: ${affected} DESACTIVATS`, '#38bdf8');
      return;
    }
    if (g.kind === 'SMOKE') {
      this._sfx('smoke');
      this.level.smokes.push({ x: g.x, y: g.y, r: cfg.radius, life: cfg.durationFrames, maxLife: cfg.durationFrames });
      this._spawnParticles(g.x, g.y, '#cbd5e1', 20, 2.2);
      return;
    }
    const isC4 = g.kind === 'C4';
    this._explode(g.x, g.y, cfg.radius, cfg.damage, { big: isC4, coreDamage: isC4 ? 190 : 115 });
  }

  _explode(x, y, radius, damage, opts = {}) {
    const { fromEnemy = false, neutral = false, big = false, coreDamage = 0, color = '#f97316' } = opts;
    this._sfx('explosion', big || radius > 70);
    const localP = this.player;
    if (localP && Math.hypot(localP.x - x, localP.y - y) < 420) {
      this.camera.shake = Math.max(this.camera.shake, big ? 11 : 7);
    }
    this._emitSoundPulse(x, y, 300);
    this.shockwaves.push({ x: x, y: y, maxR: radius, color, life: 0, maxLife: 20 });
    this._spawnParticles(x, y, '#fb923c', big ? 32 : 20, 4.2);
    this._spawnParticles(x, y, '#64748b', 10, 2.0);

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
          if (this.level.hpGrid[r][c] <= 0 || cell !== CELL.BRICK) this._destroyMapTile(r, c);
        }
      }
    }

    // Danyar mobiliari destructible en l'explosió
    for (const pr of this.level.props) {
      if (pr.hp > 0 && PROP_TYPES[pr.type]?.destructible && Math.hypot(pr.x - x, pr.y - y) <= radius) {
        pr.hp = 0;
        this._spawnParticles(pr.x, pr.y, '#92400e', 8, 2.2);
      }
    }

    const core = this.level.eagleCore;
    if (!fromEnemy && core.alive && Math.hypot(core.x - x, core.y - y) <= radius + 26) {
      this._damageEagleCore(coreDamage || damage);
    }

    const enemyFactor = fromEnemy ? 0.5 : 1;
    for (let ei = this.enemies.length - 1; ei >= 0; ei--) {
      const e = this.enemies[ei];
      const d = Math.hypot(e.x - x, e.y - y);
      if (d > radius + e.radius) continue;
      const fall = 1 - Math.min(1, d / (radius + e.radius)) * 0.45;
      e.hp -= Math.round(damage * fall * enemyFactor);
      if (e.hp <= 0) this._killEnemy(ei);
      else if (!CAMERA_KINDS.has(e.kind) && e.kind !== ENEMY_KIND.LASER) {
        e.aiState = 'ALERT';
        e.alertMemory = 360;
        e.investigateX = x;
        e.investigateY = y;
      }
    }

    if (fromEnemy || neutral) {
      const pf = neutral ? 0.55 : 1;
      for (const op of this.players) {
        if (op.downed || op.dashTimer > 2 || op.hiddenInPropId) continue;
        const d = Math.hypot(op.x - x, op.y - y);
        if (d > radius + op.radius) continue;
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

  // ==================== BOTÍ I HABILITATS ====================
  _openLootContainer(opener, box) {
    box.opened = true;
    this.levelSecrets++;
    this.totalSecrets++;
    this._sfx('loot');
    const def = LOOT_TYPES[box.typeKey] || LOOT_TYPES.CHEST_ORDNANCE;
    const bonusG = this.hasAbility(opener, 'SCAVENGER_MAGNET') ? 1 : 0;

    if (def.effect === 'ability') {
      for (const op of this.players) {
        this.grantRandomAbility(op, box);
      }
      return;
    }

    if (def.kind === 'locker' && def.weapon) {
      for (const op of this.players) {
        if (!op.unlockedWeapons.includes(def.weapon)) {
          op.unlockedWeapons.push(def.weapon);
          op.unlockedWeapons.sort((a, b) => WEAPON_ORDER.indexOf(a) - WEAPON_ORDER.indexOf(b));
        }
        op.ammoInMag[def.weapon] = WEAPONS[def.weapon].magSize;
      }
      opener.currentWeaponIdx = opener.unlockedWeapons.indexOf(def.weapon);
      opener.reloadTimer = 0;
    } else if (def.effect === 'armor') {
      opener.armor = Math.min(opener.maxArmor, opener.armor + 60);
    } else if (def.effect === 'adrenaline') {
      opener.speedMult = Math.min(1.5, opener.speedMult + 0.12);
      opener.maxStamina += 20;
      opener.stamina = opener.maxStamina;
    } else if (def.effect === 'damage') {
      for (const op of this.players) op.damageMult += 0.25;
    } else if (def.effect === 'ordnance') {
      for (const g of GADGET_ORDER) opener.gadgetCharges[g] += 2 + bonusG;
    } else if (def.effect === 'medkit') {
      for (const op of this.players) {
        if (!op.downed && Math.hypot(op.x - opener.x, op.y - opener.y) < 180) op.hp = op.maxHp;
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
        // Atracció magnètica si té l'habilitat SCAVENGER_MAGNET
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
      for (const id of op.unlockedWeapons) op.ammoInMag[id] = WEAPONS[id].magSize;
      op.reloadTimer = 0;
    } else if (pk.type === 'GADGET') {
      const g = GADGET_ORDER[Math.floor(Math.random() * GADGET_ORDER.length)];
      op.gadgetCharges[g]++;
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

  // ==================== PROJECTILS ====================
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

      if (b.type === 'rocket' && this.frame % 2 === 0) {
        this.particles.push({ x: b.x, y: b.y, vx: (Math.random() - 0.5) * 0.4, vy: (Math.random() - 0.5) * 0.4, size: 3, color: '#94a3b8', life: 18 });
      }
      if (b.type === 'bullet') {
        this.tracers.push({ x1: b.prevX, y1: b.prevY, x2: b.x, y2: b.y, color: b.color, life: 5 });
      }

      const kill = () => this.bullets.splice(i, 1);
      const boom = () => {
        this._explode(b.x - b.vx, b.y - b.vy, b.blastRadius || 58, b.damage, {
          fromEnemy: !b.fromPlayer, coreDamage: b.damage, big: true,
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
          this._spawnParticles(b.x, b.y, '#e2e8f0', 3, 1.6);
          if (b.fromPlayer) this._sfx('ping');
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
          this._damageEagleCore(Math.max(2, Math.round(b.damage * mult)));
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
          // Passa per sobre del sac immediat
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

      if (b.fromPlayer) {
        let consumed = false;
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

    if (b.incendiary && !def.mech) {
      e.burnTimer = 150;
    }

    if (b.type === 'flame') {
      dmg = Math.round(dmg * (def.mech ? 0.4 : 1.5));
      if (!def.mech) e.burnTimer = 90;
    } else if (def.shield && !b.pierceShield) {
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
    if (b.type !== 'flame') this._spawnParticles(b.x, b.y, def.mech ? '#fbbf24' : '#b91c1c', 4, 1.8);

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

    // Habilitat Sèrum Vampíric: curació per baixa!
    for (const op of this.players) {
      if (!op.downed && (op.slot === killerSlot || killerSlot === null) && this.hasAbility(op, 'VAMPIRIC_SERUM')) {
        op.hp = Math.min(op.maxHp, op.hp + 9);
      }
    }

    if (def.mech || e.kind === ENEMY_KIND.WATCHTOWER) {
      this._sfx('explosion', false);
      this._spawnParticles(e.x, e.y, '#f97316', 16, 3.0);
    } else {
      this._spawnParticles(e.x, e.y, '#991b1b', 12, 2.4);
    }

    if (e.kind === ENEMY_KIND.FLAMER) {
      this.pendingExplosions.push({ x: e.x, y: e.y, radius: 56, damage: 50, neutral: true, color: '#f97316' });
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

  _damageOperative(op, amount) {
    if (op.downed || op.hiddenInPropId) return;
    if (op.slot === this.localSlot) this.camera.shake = Math.max(this.camera.shake, 4);
    if (op.armor > 0) {
      const absorbed = Math.min(op.armor, Math.round(amount * 0.7));
      op.armor -= absorbed;
      op.hp -= amount - absorbed;
    } else {
      op.hp -= amount;
    }
    if (op.hp <= 0) {
      op.hp = 0;
      op.downed = true;
      if (this.players.length > 1) this._addFloatingText(op.x, op.y - 20, `${op.name} ABATUT!`, '#ef4444');
    }
  }

  _damageEagleCore(amount) {
    const core = this.level.eagleCore;
    if (!core.alive) return;
    core.hp = Math.max(0, core.hp - amount);
    this._spawnParticles(core.x, core.y, '#facc15', 6, 2.8);
    if (core.hp <= 0) {
      core.alive = false;
      for (const [c, r] of core.tiles) {
        this.level.grid[r][c] = CELL.RUBBLE;
        this.brokenTileHistory.push([r, c, CELL.RUBBLE]);
      }
      this.camera.shake = 16;
      this._sfx('explosion', true);
      this.shockwaves.push({ x: core.x, y: core.y, maxR: 160, color: '#facc15', life: 0, maxLife: 32 });
      this._spawnParticles(core.x, core.y, '#f97316', 50, 5.2);
      this._addFloatingText(core.x, core.y - 30, "NUCLI DE L'ÀGUILA DESTRUÏT!", '#facc15');
    }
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

  // ==================== ALERTES ====================
  _emitSoundPulse(x, y, radius) {
    for (const e of this.enemies) {
      if (e.empTimer > 0 || ENEMY_DEFS[e.kind].stationary) continue;
      if (Math.hypot(e.x - x, e.y - y) > radius) continue;
      if (e.aiState === 'PATROL') {
        e.aiState = 'SUSPICIOUS';
        e.suspicion = Math.max(e.suspicion, 0.55);
      }
      e.investigateX = x;
      e.investigateY = y;
      e.alertMemory = Math.max(e.alertMemory, 240);
    }
  }

  _triggerSectorAlarm(ox, oy, spotted) {
    if (this.alarmTimer <= 0) {
      this.levelAlarms++;
      this.totalAlarms++;
      this._sfx('alarm');
      this._addFloatingText(ox, oy - 22, 'ALARMA ACTIVADA!', '#ef4444');
    }
    this.alarmTimer = 600;
    const target = spotted || this._nearestStandingOperative(ox, oy);
    for (const e of this.enemies) {
      if (e.empTimer > 0 || ENEMY_DEFS[e.kind].stationary) continue;
      if (Math.hypot(e.x - ox, e.y - oy) > 460) continue;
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

  // ==================== IA ENEMIGA + 5 TIPUS DE CÀMERES ====================
  _updateEnemies() {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e) continue;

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
        case ENEMY_KIND.WATCHTOWER:
        case ENEMY_KIND.MG_NEST:
          this._aiStationaryGunner(e);
          break;
        case ENEMY_KIND.DRONE:
          this._aiDrone(e, i);
          break;
        default:
          this._aiSoldier(e);
      }
    }
  }

  _aiCameraVariant(e) {
    // Moviment físic per a Càmeres de Rail Horitzontal (↔️) i Vertical (↕️)
    if (e.kind === ENEMY_KIND.CAM_RAIL_H && typeof e.railMin === 'number') {
      e.x += e.railDir * e.railSpeed;
      if (e.x >= e.railMax) {
        e.x = e.railMax;
        e.railDir = -1;
      } else if (e.x <= e.railMin) {
        e.x = e.railMin;
        e.railDir = 1;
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
      e.facing = e.baseAngle + Math.sin(this.frame * 0.025 + e.phase) * 0.18;
    } else if (e.kind === ENEMY_KIND.CAM_ROT360) {
      // Far rotatori continu 360°
      e.facing = (e.facing + e.rotSpeed) % (Math.PI * 2);
    } else if (e.kind === ENEMY_KIND.CAM_360) {
      // Dom 360° amb pols rítmic (190 frames actiu, 110 frames recarregant sensor)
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
      e.suspicion = Math.min(1, e.suspicion + 0.044 * detMult);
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
          this._addFloatingText(op.x, op.y - 24, 'LÀSER TALLAT!', '#ef4444');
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
          this._fireEnemyProjectile(e, { speed: cfg.speed, damage: cfg.dmg, color: cfg.color, spread: cfg.spread });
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
    const n = this._nearestStandingOperative(e.x, e.y);
    const range = n ? e.viewRange * this._stealthVisibilityMult(n) : 0;
    const close = n && Math.hypot(n.x - e.x, n.y - e.y) <= range && hasDirectLineOfSight(this.level, e.x, e.y, n.x, n.y);
    if (n && (close || this.alarmTimer > 0)) {
      e.aiState = 'ALERT';
      const ta = Math.atan2(n.y - e.y, n.x - e.x);
      const moveA = ta + Math.sin(this.frame * 0.14 + i) * 0.45;
      e.facing = ta;
      const dist = Math.hypot(n.x - e.x, n.y - e.y);
      const spd = dist > 72 ? 2.45 : 1.1;
      this._moveCircleEntity(e, Math.cos(moveA) * spd, Math.sin(moveA) * spd, true);
      if (close) {
        e.fireCooldown--;
        if (e.fireCooldown <= 0) {
          this._fireEnemyProjectile(e, { speed: 7.6, damage: 8, color: '#38bdf8' });
          e.fireCooldown = 32;
        }
      }
    } else {
      e.aiState = 'PATROL';
      this._followWaypoints(e, ENEMY_DEFS.DRONE.speed, true);
    }
    e.visionPoly = [];
  }

  _aiSoldier(e) {
    const def = ENEMY_DEFS[e.kind];
    let seen;
    if (e.kind === ENEMY_KIND.DOG) {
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

    const baseRate = { OFFICER: 0.07, SNIPER: 0.065, DOG: 0.1 }[e.kind] || 0.055;
    if (seen) {
      const detMult = this.hasAbility(seen, 'GHOST_BOOTS') ? 0.75 : 1.0;
      const prev = e.suspicion;
      e.suspicion = Math.min(1, e.suspicion + baseRate * detMult);
      if (prev < 0.25 && e.suspicion >= 0.25) this._sfx(e.kind === ENEMY_KIND.DOG ? 'bark' : 'suspicion');
      e.investigateX = seen.x;
      e.investigateY = seen.y;
      e.alertMemory = 340;
      const threshold = e.kind === ENEMY_KIND.OFFICER ? 0.6 : 1;
      if (e.suspicion >= threshold) {
        if (e.aiState !== 'ALERT') {
          e.aiState = 'ALERT';
          if (e.kind === ENEMY_KIND.DOG) {
            this._sfx('bark');
            this._emitSoundPulse(e.x, e.y, 260);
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
        e.aiState = 'PATROL';
        e.suspicion = 0;
      }
    } else {
      e.suspicion = Math.max(0, e.suspicion - 0.015);
    }

    if (e.aiState === 'ALERT') {
      const ta = Math.atan2(e.investigateY - e.y, e.investigateX - e.x);
      const turn = { SNIPER: 0.07, DOG: 0.3 }[e.kind] || 0.12;
      e.facing += Math.max(-turn, Math.min(turn, angleDiff(e.facing, ta)));
      const dist = Math.hypot(e.investigateX - e.x, e.investigateY - e.y);
      if (seen) {
        this._soldierEngage(e, def, seen, dist, ta);
      } else if (dist > 18 && e.kind !== ENEMY_KIND.SNIPER) {
        this._moveCircleEntity(e, Math.cos(ta) * def.alertSpeed, Math.sin(ta) * def.alertSpeed, false);
      }
    } else if (e.aiState === 'SUSPICIOUS') {
      const ta = Math.atan2(e.investigateY - e.y, e.investigateX - e.x);
      e.facing += Math.max(-0.09, Math.min(0.09, angleDiff(e.facing, toInvOr(ta))));
      if (Math.hypot(e.investigateX - e.x, e.investigateY - e.y) > 20 && e.kind !== ENEMY_KIND.SNIPER) {
        this._moveCircleEntity(e, Math.cos(ta) * def.speed, Math.sin(ta) * def.speed, false);
      }
    } else {
      this._followWaypoints(e, def.speed, false);
    }

    if (e.kind === ENEMY_KIND.DOG) e.visionPoly = [];
    else this._computeCone(e, 16);
  }

  _soldierEngage(e, def, op, dist, toTarget) {
    if (e.kind === ENEMY_KIND.DOG) {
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
      const approach = dist > pref + 30 ? 0.9 : dist < pref - 35 ? -0.6 : 0;
      const strafe = e.kind === ENEMY_KIND.FLAMER ? 0.3 : 0.75;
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
          const tx = op.x + (Math.random() - 0.5) * err * 2;
          const ty = op.y + (Math.random() - 0.5) * err * 2;
          this.thrownGadgets.push({
            kind: 'FRAG', fromEnemy: true, damage: 45 * m,
            x: e.x, y: e.y, startX: e.x, startY: e.y, targetX: tx, targetY: ty,
            travelProgress: 0, fuse: 55, maxFuse: 55,
          });
          e.altCooldown = 170;
        } else if (e.fireCooldown <= 0) {
          this._fireEnemyProjectile(e, { speed: 7.8, damage: 8 * m, color: '#fca5a5' });
          e.fireCooldown = 42;
        }
        break;
      case ENEMY_KIND.DOG:
        if (dist <= e.radius + op.radius + 6 && e.fireCooldown <= 0) {
          this._damageOperative(op, Math.round(12 * m));
          this._spawnParticles(op.x, op.y, '#ef4444', 6, 2.0);
          this._sfx('bark');
          e.fireCooldown = 35;
        }
        break;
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
      fromPlayer: false,
      color: o.color,
      life: o.life || 55,
      maxLife: o.life || 55,
      traveled: 0,
    });
    if (!o.silent) this._sfx('enemyShot');
  }

  _computeCone(e, rays) {
    if (
      Math.abs(e.x - (this.camera.x + VIEW_W / 2)) < VIEW_W * 0.85 &&
      Math.abs(e.y - (this.camera.y + VIEW_H / 2)) < VIEW_H * 0.85
    ) {
      e.visionPoly = computeVisionPolygon(this.level, e.x, e.y, e.facing, e.fov, e.viewRange, rays);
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

  _followWaypoints(e, speed, isDrone) {
    if (!e.waypoints || e.waypoints.length === 0) return;
    const wp = e.waypoints[e.wpIndex % e.waypoints.length];
    const dx = wp.x - e.x;
    const dy = wp.y - e.y;
    if (Math.hypot(dx, dy) < 8) {
      e.wpIndex = (e.wpIndex + 1) % e.waypoints.length;
      return;
    }
    const ta = Math.atan2(dy, dx);
    e.facing += Math.max(-0.08, Math.min(0.08, angleDiff(e.facing, ta)));
    if (!this._moveCircleEntity(e, Math.cos(ta) * speed, Math.sin(ta) * speed, isDrone)) {
      e.wpIndex = (e.wpIndex + 1) % e.waypoints.length;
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
    // Col·lisió amb mobiliari sòlid (taules, escriptoris, lliteres, estàtues) per a unitats terrestres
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

  // ==================== EFECTES ====================
  _spawnParticles(x, y, color, count, maxSpeed) {
    if (this.particles.length > 900) return;
    for (let i = 0; i < count; i++) {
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
    if (this.camera.shake > 0) this.camera.shake = Math.max(0, this.camera.shake * 0.85 - 0.15);
  }

  _updateCamera() {
    const p = this.player;
    if (!p) return;
    const tx = Math.max(0, Math.min(this.level.widthPx - VIEW_W, p.x + Math.cos(p.aimAngle) * 34 - VIEW_W / 2));
    const ty = Math.max(0, Math.min(this.level.heightPx - VIEW_H, p.y + Math.sin(p.aimAngle) * 28 - VIEW_H / 2));
    this.camera.x += (tx - this.camera.x) * 0.14;
    this.camera.y += (ty - this.camera.y) * 0.14;
  }

  getObjective() {
    const locked = this.level.doors.filter((d) => !d.open);
    if (locked.length > 0) {
      const next = locked.reduce((a, b) => (b.y > a.y ? b : a));
      return { type: 'door', x: next.x, y: next.y };
    }
    const core = this.level.eagleCore;
    return core.alive ? { type: 'eagle', x: core.x, y: core.y } : null;
  }

  // ==================== XARXA (HOST -> CLIENTS) ====================
  buildNetworkSnapshot(fullHistory = false) {
    const sfxOut = this.netSfxQueue.splice(0, this.netSfxQueue.length);
    const bt = fullHistory ? this.brokenTileHistory : this.brokenTileHistory.slice(this._btSentIdx);
    this._btSentIdx = this.brokenTileHistory.length;

    const near = (x, y, r) => this.players.some((p) => Math.abs(p.x - x) < r && Math.abs(p.y - y) < r);
    const r1 = (v) => Math.round(v * 10) / 10;

    return {
      st: this.state,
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
      pl: this.players.map((p) => ({
        slot: p.slot, name: p.name, color: p.color,
        x: r1(p.x), y: r1(p.y), aimAngle: Math.round(p.aimAngle * 100) / 100,
        hp: p.hp, maxHp: p.maxHp, armor: p.armor, maxArmor: p.maxArmor,
        stamina: Math.round(p.stamina), maxStamina: p.maxStamina,
        inBush: p.inBush, downed: p.downed, cloaked: p.cloaked,
        hiddenInPropId: p.hiddenInPropId,
        abilities: p.abilities,
        reloadTimer: p.reloadTimer,
        unlockedWeapons: p.unlockedWeapons, currentWeaponIdx: p.currentWeaponIdx,
        ammoInMag: p.ammoInMag, gadgetIdx: p.gadgetIdx, gadgetCharges: p.gadgetCharges,
      })),
      en: this.enemies
        .filter((e) => near(e.x, e.y, 640))
        .map((e) => ({
          id: e.id, kind: e.kind, x: r1(e.x), y: r1(e.y), x2: e.x2, y2: e.y2,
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
          t: b.type === 'flame' ? 'f' : b.type === 'rocket' ? 'r' : 'b',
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

    if (!this.level || this.level.depth !== snap.lv.d || this.level.seed !== snap.lv.s) {
      this.depth = snap.lv.d;
      this.level = generateLevel(snap.lv.d, snap.lv.s);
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

    const local = this.player;
    const localW = local ? local.currentWeaponIdx : 0;
    const localG = local ? local.gadgetIdx : 0;
    this.players = snap.pl.map((sp) => {
      const isLocal = sp.slot === this.localSlot;
      return {
        ...sp,
        radius: 10,
        currentWeaponIdx: isLocal && localW < sp.unlockedWeapons.length ? localW : sp.currentWeaponIdx,
        gadgetIdx: isLocal ? localG : sp.gadgetIdx,
      };
    });

    this.enemies = snap.en.map((se) => ({
      ...se,
      railMin: se.rmn,
      railMax: se.rmx,
      domeActive: se.da !== 0,
      burnTimer: se.bn ? 10 : 0,
      visionPoly: [],
    }));
    this.bullets = snap.bu.map((b) => ({
      type: b.t === 'f' ? 'flame' : b.t === 'r' ? 'rocket' : 'bullet',
      x: b.x, y: b.y, vx: b.x - b.px, vy: b.y - b.py, age: b.a, color: b.c,
    }));
    this.tracers = snap.bu.filter((b) => b.t === 'b').map((b) => ({ x1: b.px, y1: b.py, x2: b.x, y2: b.y, color: b.c, life: 3 }));
    this.thrownGadgets = snap.tg.map((g) => ({ kind: g.kind, fromEnemy: g.fe === 1, x: g.x, y: g.y, travelProgress: g.tp }));
    this.shockwaves = snap.shw;
    this.floatingTexts = snap.ft.map((f) => ({ ...f, life: 10 }));

    if (Array.isArray(snap.sfx)) for (const [name, arg] of snap.sfx) this._invokeSfx(name, arg);
    if (prevState !== this.state) this.ui?.onStateChange(this);
  }
}

function toInvOr(a) {
  return a;
}

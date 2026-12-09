import { sfx } from './infiltration/audio.js';
import {
  ABILITIES,
  ALERT_STATE,
  BIOMES,
  GADGETS,
  VIEW_H,
  VIEW_W,
  WEAPONS,
} from './infiltration/config.js';
import { GAME_STATE, InfiltrationEngine } from './infiltration/engine.js?v=7';
import { NetworkRoomManager } from './infiltration/network.js?v=7';
import { InfiltrationRenderer } from './infiltration/renderer.js?v=7';

const BIOME_ICONS = {
  FOREST: '🌲',
  SNOW: '❄️',
  DESERT: '🏜️',
  JUNGLE: '🌴',
  MOUNTAIN: '⛰️',
  EARTH: '🟤',
  CASTLE: '🏰',
};

const BIOME_SHORT = {
  FOREST: 'Selva Negra',
  SNOW: 'Glacial',
  DESERT: 'Desierto',
  JUNGLE: 'Jungla',
  MOUNTAIN: 'Montaña',
  EARTH: 'Trincheras',
  CASTLE: 'Imperial',
};

const SLOT_KEY_LABELS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];

const canvas = document.getElementById('gameCanvas');
const levelPill = document.getElementById('levelPill');
const alertBadge = document.getElementById('alertBadge');
const roomHudPill = document.getElementById('roomHudPill');
const cntKeys = document.getElementById('cntKeys');
const coreBar = document.getElementById('coreBar');
const hpBar = document.getElementById('hpBar');
const armorBar = document.getElementById('armorBar');
const stamBar = document.getElementById('stamBar');
const abilityStrip = document.getElementById('abilityStrip');
const weaponName = document.getElementById('weaponName');
const weaponAmmo = document.getElementById('weaponAmmo');
const hotbarStrip = document.getElementById('hotbarStrip');
const muteBtn = document.getElementById('muteBtn');

const briefingModal = document.getElementById('briefingModal');
const menuMainView = document.getElementById('menuMainView');
const lobbyView = document.getElementById('lobbyView');
const inputNick = document.getElementById('inputNick');
const inputRoomCode = document.getElementById('inputRoomCode');
const createRoomBtn = document.getElementById('createRoomBtn');
const joinRoomBtn = document.getElementById('joinRoomBtn');
const startSoloBtn = document.getElementById('startSoloBtn');
const netStatusMsg = document.getElementById('netStatusMsg');

const lobbyCodeDisplay = document.getElementById('lobbyCodeDisplay');
const copyCodeBtn = document.getElementById('copyCodeBtn');
const copyLinkBtn = document.getElementById('copyLinkBtn');
const rosterCount = document.getElementById('rosterCount');
const rosterList = document.getElementById('rosterList');
const leaveLobbyBtn = document.getElementById('leaveLobbyBtn');
const hostStartBtn = document.getElementById('hostStartBtn');
const clientWaitMsg = document.getElementById('clientWaitMsg');

const pauseModal = document.getElementById('pauseModal');
const levelClearModal = document.getElementById('levelClearModal');
const clearTitle = document.getElementById('clearTitle');
const clearNextBiome = document.getElementById('clearNextBiome');
const clearStats = document.getElementById('clearStats');
const nextLevelBtn = document.getElementById('nextLevelBtn');

const defeatModal = document.getElementById('defeatModal');
const defeatStats = document.getElementById('defeatStats');
const resumeBtn = document.getElementById('resumeBtn');
const replayLoseBtn = document.getElementById('replayLoseBtn');

const renderer = new InfiltrationRenderer(canvas);
let net = null;
let needFullHistoryBroadcast = false;
let renderedAbilitiesKey = '';

// Construir los 10 botones del cinturón táctico (teclas 1..9 y 0)
const hotbarButtons = [];
for (let i = 0; i < 10; i++) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'hotbar-slot empty-slot';
  btn.dataset.slot = String(i);
  btn.innerHTML = `
    <span class="slot-key">${SLOT_KEY_LABELS[i]}</span>
    <span class="slot-body">
      <span class="slot-label">—</span>
      <span class="slot-count">Vacío</span>
    </span>
  `;
  hotbarStrip.appendChild(btn);
  hotbarButtons.push(btn);
}

function setNetMessage(msg, isError = false) {
  netStatusMsg.textContent = msg;
  netStatusMsg.classList.toggle('error', isError);
}

function renderRosterUI(roster, localSlot) {
  rosterCount.textContent = String(roster.length);
  rosterList.innerHTML = '';
  for (const member of roster) {
    const li = document.createElement('li');
    li.className = 'roster-item';
    const tags = [];
    if (member.isHost) tags.push('HOST');
    if (member.slot === localSlot) tags.push('TÚ');
    const tagStr = tags.length > 0 ? ` (${tags.join(' · ')})` : '';
    li.innerHTML = `
      <span><span class="roster-dot" style="background:${member.color}"></span><strong>${member.name}</strong>${tagStr}</span>
      <span style="color:#94a3b8">Operativo #${member.slot + 1}</span>
    `;
    rosterList.appendChild(li);
  }
}

function updateRoomHudPill() {
  if (net && net.isOnline && net.roomCode) {
    roomHudPill.classList.remove('hidden');
    roomHudPill.textContent = `🌐 ${net.roomCode} (${net.roster.length} OP)`;
  } else {
    roomHudPill.classList.add('hidden');
  }
}

const uiCallbacks = {
  onStateChange(eng) {
    briefingModal.classList.toggle('hidden', eng.state !== GAME_STATE.BRIEFING);
    pauseModal.classList.toggle('hidden', eng.state !== GAME_STATE.PAUSED);
    levelClearModal.classList.toggle('hidden', eng.state !== GAME_STATE.LEVEL_CLEAR);
    defeatModal.classList.toggle('hidden', eng.state !== GAME_STATE.DEFEAT);

    if (eng.state === GAME_STATE.LEVEL_CLEAR) {
      const secs = (eng.levelFrames / 60).toFixed(1);
      const nextSeed = eng.levelSeedFor(eng.depth + 1);
      const nextBiome = BIOMES[((nextSeed % BIOMES.length) + eng.depth) % BIOMES.length];
      clearTitle.innerHTML = `¡INCURSIÓN ${eng.depth} <span>COMPLETADA!</span>`;
      clearNextBiome.textContent = `Siguiente destino: ${BIOME_ICONS[nextBiome.id] || '🏰'} ${nextBiome.name} (${nextBiome.subtitle})`;
      clearStats.innerHTML = `
        <div>⏱️ Tiempo en esta fortaleza: <strong>${secs}s</strong></div>
        <div>⚔️ Amenazas abatidas (Nivel / Total): <strong>${eng.levelKills} / ${eng.totalKills}</strong></div>
        <div>📦 Suministros y secretos: <strong>${eng.levelSecrets}</strong></div>
        <div>🚪 Sectores laberínticos superados: <strong>${eng.level.numSectors}</strong></div>
      `;
      nextLevelBtn.classList.toggle('hidden', Boolean(net && net.isClient));
    } else if (eng.state === GAME_STATE.DEFEAT) {
      const totalSecs = (eng.totalFrames / 60).toFixed(1);
      defeatStats.innerHTML = `
        <div>🏰 Incursión máxima alcanzada: <strong>NIVEL ${eng.depth} (${eng.level.biome?.name || ''})</strong></div>
        <div>⚔️ Total amenazas neutralizadas: <strong>${eng.totalKills}</strong></div>
        <div>📦 Total secretos registrados: <strong>${eng.totalSecrets}</strong></div>
        <div>⏱️ Tiempo total de campaña: <strong>${totalSecs}s</strong></div>
      `;
      replayLoseBtn.classList.toggle('hidden', Boolean(net && net.isClient));
    }
    this.onHudUpdate(eng);
  },

  onHudUpdate(eng) {
    const p = eng.player;
    if (!p) return;
    const core = eng.level.eagleCore;
    const bId = eng.level.biomeId || 'CASTLE';
    levelPill.textContent = `${BIOME_ICONS[bId] || '🏰'} N${eng.depth} · ${BIOME_SHORT[bId] || 'Castillo'}`;
    levelPill.title = eng.level.name;
    cntKeys.textContent = String(eng.keycards ?? 0);

    alertBadge.classList.remove('hidden-state', 'suspicious-state', 'alarm-state');
    if (eng.globalAlert === ALERT_STATE.ALARM) {
      alertBadge.classList.add('alarm-state');
      const secLeft =
        eng.alarmTimer > 0 ? ` (${(eng.alarmTimer / 60).toFixed(1)}s)` : '';
      alertBadge.textContent = `🔴 ¡ALARMA!${secLeft}`;
    } else if (eng.globalAlert === ALERT_STATE.SUSPICIOUS) {
      alertBadge.classList.add('suspicious-state');
      alertBadge.textContent = '🟡 EN SOSPECHA';
    } else {
      alertBadge.classList.add('hidden-state');
      alertBadge.textContent = p.downed
        ? '➕ HERIDO (AYUDA)'
        : p.hiddenInPropId
          ? '🗄️ EN ARMARIO ([E] SALIR)'
          : p.cloaked
            ? '🧥 CAMALEÓN ACTIVO'
            : p.inBush
              ? '🌿 CAMUFLADO'
              : '🟢 OCULTO (SIGILO)';
    }

    coreBar.style.width = `${Math.max(0, (core.hp / core.maxHp) * 100)}%`;
    hpBar.style.width = `${Math.max(0, (p.hp / p.maxHp) * 100)}%`;
    armorBar.style.width = `${Math.max(0, (p.armor / p.maxArmor) * 100)}%`;
    stamBar.style.width = `${Math.max(0, (p.stamina / p.maxStamina) * 100)}%`;

    // Tira de habilidades especiales activas
    const abKey = (p.abilities || []).join(',');
    if (abKey !== renderedAbilitiesKey) {
      renderedAbilitiesKey = abKey;
      abilityStrip.innerHTML = '';
      for (const id of p.abilities || []) {
        const def = ABILITIES[id];
        if (!def) continue;
        const span = document.createElement('span');
        span.className = 'ability-badge';
        span.textContent = def.icon;
        span.title = `${def.name}: ${def.desc}`;
        abilityStrip.appendChild(span);
      }
    }

    // Resumen del slot activo en la barra superior
    const activeItem = eng.getActiveSlotItem(p);
    if (activeItem.kind === 'weapon') {
      const wpn = WEAPONS[activeItem.id] || WEAPONS.PISTOL_S;
      weaponName.textContent = `${wpn.icon} ${wpn.shortName}`;
      weaponAmmo.textContent =
        p.reloadTimer > 0
          ? 'RECARGANDO...'
          : `${p.ammoInMag[wpn.id] ?? 0} / ${wpn.magSize} · [Q]`;
    } else {
      const gad = GADGETS[activeItem.id] || GADGETS.C4;
      const cnt = p.gadgetCharges[gad.id] ?? 0;
      weaponName.textContent = `${gad.icon} ${gad.shortName}`;
      weaponAmmo.textContent = `×${cnt} CARGAS · [Q]`;
    }

    // Actualizar las 10 ranuras del cinturón táctico (1..9, 0)
    const hotbar = p.hotbar || [];
    for (let i = 0; i < 10; i++) {
      const btn = hotbarButtons[i];
      const entry = hotbar[i];
      const labelEl = btn.querySelector('.slot-label');
      const countEl = btn.querySelector('.slot-count');

      btn.classList.remove('active', 'weapon-slot', 'gadget-slot', 'empty-slot', 'depleted');
      if (!entry) {
        btn.classList.add('empty-slot');
        labelEl.textContent = '—';
        countEl.textContent = 'Libre';
        btn.title = `Ranura [${SLOT_KEY_LABELS[i]}] vacía`;
        continue;
      }

      const isActive = p.activeSlot === i;
      if (isActive) btn.classList.add('active');

      if (entry.kind === 'weapon') {
        const w = WEAPONS[entry.id] || WEAPONS.PISTOL_S;
        btn.classList.add('weapon-slot');
        labelEl.textContent = `${w.icon} ${w.shortName}`;
        countEl.textContent =
          isActive && p.reloadTimer > 0
            ? 'REC...'
            : `${p.ammoInMag[w.id] ?? 0}/${w.magSize}`;
        btn.title = `[${SLOT_KEY_LABELS[i]}] ${w.name} (Q para disparar, R para recargar)`;
      } else {
        const g = GADGETS[entry.id] || GADGETS.C4;
        const charges = p.gadgetCharges[g.id] ?? 0;
        btn.classList.add('gadget-slot');
        if (charges <= 0) btn.classList.add('depleted');
        labelEl.textContent = `${g.icon} ${g.shortName}`;
        countEl.textContent = `×${charges}`;
        btn.title = `[${SLOT_KEY_LABELS[i]}] ${g.name} (${charges} disponibles · Q para usar)`;
      }
    }

    if (eng.state === GAME_STATE.LEVEL_CLEAR && (!net || !net.isClient)) {
      const sLeft = Math.ceil(eng.levelClearTimer / 60);
      nextLevelBtn.textContent = `▶ AVANZAR A INCURSIÓN ${eng.depth + 1} (${sLeft}s)`;
    }
  },
};

const engine = new InfiltrationEngine(uiCallbacks);

for (let i = 0; i < hotbarButtons.length; i++) {
  hotbarButtons[i].addEventListener('click', () => {
    hotbarButtons[i].blur();
    engine.selectHotbarSlot(i);
    uiCallbacks.onHudUpdate(engine);
  });
}

// ==================== GESTOR P2P WEBRTC ====================
net = new NetworkRoomManager({
  onStatus(msg) {
    setNetMessage(msg, false);
  },

  onError(errMsg) {
    setNetMessage(errMsg, true);
    menuMainView.classList.remove('hidden');
    lobbyView.classList.add('hidden');
    engine.isClientMode = false;
    engine.localSlot = 0;
    updateRoomHudPill();
  },

  onRoomReady({ role, roomCode, localSlot, roster }) {
    setNetMessage('');
    engine.localSlot = localSlot;
    engine.isClientMode = role === 'client';

    menuMainView.classList.add('hidden');
    lobbyView.classList.remove('hidden');
    lobbyCodeDisplay.textContent = roomCode;
    hostStartBtn.classList.toggle('hidden', role !== 'host');
    clientWaitMsg.classList.toggle('hidden', role !== 'client');

    renderRosterUI(roster, localSlot);
    updateRoomHudPill();
  },

  onRosterChange(roster) {
    renderRosterUI(roster, net.localSlot);
    updateRoomHudPill();
    if (net.isHost && engine.state !== GAME_STATE.BRIEFING) {
      engine.syncRosterOperatives(roster);
      needFullHistoryBroadcast = true;
    }
  },

  onClientJoined() {
    sfx.playC4Beep();
    needFullHistoryBroadcast = true;
  },

  onHostStartMission(msg) {
    engine.localSlot = net.localSlot;
    engine.isClientMode = true;
    engine.startRun(msg.roster || net.roster, msg.seed, true);
    updateRoomHudPill();
  },

  onSnapshot(snap) {
    if (net.isClient) {
      if (engine.state === GAME_STATE.BRIEFING && snap.st !== GAME_STATE.BRIEFING) {
        engine.localSlot = net.localSlot;
        engine.isClientMode = true;
      }
      engine.applyNetworkSnapshot(snap);
    }
  },
});

const params = new URLSearchParams(window.location.search);
const invitedRoom = params.get('room');
if (invitedRoom) {
  inputRoomCode.value = invitedRoom.toUpperCase().slice(0, 8);
  inputNick.value = 'BRAVO';
  setNetMessage(`Invitación detectada para la sala ${inputRoomCode.value}. ¡Pulsa "ENTRAR EN SALA"!`);
}

// Botones del Menú y Lobby
startSoloBtn.addEventListener('click', () => {
  startSoloBtn.blur();
  sfx.ensure();
  net.disconnect();
  engine.isClientMode = false;
  engine.localSlot = 0;
  updateRoomHudPill();
  const nick = inputNick.value.trim() || 'ALFA';
  const seed = Math.floor(Math.random() * 1e9) >>> 0;
  engine.startRun([{ slot: 0, name: nick, color: '#4ade80' }], seed, true);
});

createRoomBtn.addEventListener('click', () => {
  createRoomBtn.blur();
  sfx.ensure();
  net.createRoom(inputNick.value);
});

joinRoomBtn.addEventListener('click', () => {
  joinRoomBtn.blur();
  sfx.ensure();
  net.joinRoom(inputRoomCode.value, inputNick.value);
});

inputRoomCode.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    sfx.ensure();
    net.joinRoom(inputRoomCode.value, inputNick.value);
  }
});

leaveLobbyBtn.addEventListener('click', () => {
  leaveLobbyBtn.blur();
  net.disconnect();
  engine.isClientMode = false;
  engine.localSlot = 0;
  lobbyView.classList.add('hidden');
  menuMainView.classList.remove('hidden');
  setNetMessage('');
  updateRoomHudPill();
});

hostStartBtn.addEventListener('click', () => {
  if (!net.isHost) return;
  hostStartBtn.blur();
  sfx.ensure();
  engine.isClientMode = false;
  engine.localSlot = 0;
  const seed = Math.floor(Math.random() * 1e9) >>> 0;
  engine.startRun(net.roster, seed, true);
  net.broadcastFromHost({ t: 'start_mission', roster: net.roster, seed });
  updateRoomHudPill();
});

copyCodeBtn.addEventListener('click', () => {
  navigator.clipboard?.writeText(net.roomCode);
  copyCodeBtn.textContent = '✓ ¡Copiado!';
  setTimeout(() => (copyCodeBtn.textContent = '📋 Copiar Código'), 1500);
});

copyLinkBtn.addEventListener('click', () => {
  navigator.clipboard?.writeText(net.getInviteUrl());
  copyLinkBtn.textContent = '✓ ¡Enlace Copiado!';
  setTimeout(() => (copyLinkBtn.textContent = '🔗 Copiar Enlace'), 1500);
});

resumeBtn.addEventListener('click', () => {
  resumeBtn.blur();
  engine.state = GAME_STATE.PLAYING;
  uiCallbacks.onStateChange(engine);
});

nextLevelBtn.addEventListener('click', () => {
  nextLevelBtn.blur();
  if (net.isClient) return;
  engine.nextLevel();
  needFullHistoryBroadcast = true;
});

replayLoseBtn.addEventListener('click', () => {
  replayLoseBtn.blur();
  if (net.isClient) return;
  const seed = Math.floor(Math.random() * 1e9) >>> 0;
  if (net.isHost) {
    engine.startRun(net.roster, seed, true);
    net.broadcastFromHost({ t: 'start_mission', roster: net.roster, seed });
  } else {
    const nick = inputNick.value.trim() || 'ALFA';
    engine.startRun([{ slot: 0, name: nick, color: '#4ade80' }], seed, true);
  }
});

function toggleSound() {
  const muted = sfx.toggleMute();
  muteBtn.textContent = muted ? '🔇' : '🔊';
  muteBtn.blur();
}
muteBtn.addEventListener('click', toggleSound);

const PREVENT_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
  'Tab',
]);

window.addEventListener('keydown', (e) => {
  const tag = e.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;

  if (PREVENT_KEYS.has(e.code)) e.preventDefault();
  if (e.code === 'KeyN') {
    toggleSound();
    return;
  }
  engine.onKeyDown(e.code);
});

window.addEventListener('keyup', (e) => {
  engine.onKeyUp(e.code);
});

canvas.addEventListener('mousemove', (e) => {
  const rect = canvas.getBoundingClientRect();
  const scaleX = VIEW_W / rect.width;
  const scaleY = VIEW_H / rect.height;
  engine.onMouseMove((e.clientX - rect.left) * scaleX, (e.clientY - rect.top) * scaleY);
});

canvas.addEventListener('mousedown', (e) => {
  e.preventDefault();
  engine.onMouseDown(e.button);
});

window.addEventListener('mouseup', (e) => {
  engine.onMouseUp(e.button);
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    engine.cycleHotbar(e.deltaY > 0 ? 1 : -1);
  },
  { passive: false }
);

const STEP = 1000 / 60;
let lastTime = performance.now();
let accumulator = 0;
let netTick = 0;

function loop(now) {
  const delta = Math.min(100, now - lastTime);
  lastTime = now;
  accumulator += delta;

  while (accumulator >= STEP) {
    engine.update(net.isHost ? net.remoteInputs : null);
    netTick++;

    if (netTick % 2 === 0 && engine.state !== GAME_STATE.BRIEFING) {
      if (net.isHost && net.clientConns.size > 0) {
        const snap = engine.buildNetworkSnapshot(needFullHistoryBroadcast);
        needFullHistoryBroadcast = false;
        net.broadcastFromHost({ t: 'snap', d: snap });
      } else if (net.isClient) {
        net.sendInputToHost(engine.buildLocalInputState(true));
      }
    }

    accumulator -= STEP;
  }

  renderer.render(engine);
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);

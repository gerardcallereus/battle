import { sfx } from './infiltration/audio.js';
import { ABILITIES, ALERT_STATE, BIOMES, VIEW_H, VIEW_W } from './infiltration/config.js';
import { GAME_STATE, InfiltrationEngine } from './infiltration/engine.js';
import { NetworkRoomManager } from './infiltration/network.js';
import { InfiltrationRenderer } from './infiltration/renderer.js';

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
  FOREST: 'Bosc Negre',
  SNOW: 'Glacial',
  DESERT: 'Desert',
  JUNGLE: 'Selva',
  MOUNTAIN: 'Muntanya',
  EARTH: 'Trinxeres',
  CASTLE: 'Imperial',
};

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

const btnC4 = document.getElementById('btnC4');
const btnEMP = document.getElementById('btnEMP');
const btnFRAG = document.getElementById('btnFRAG');
const btnSMOKE = document.getElementById('btnSMOKE');
const cntC4 = document.getElementById('cntC4');
const cntEMP = document.getElementById('cntEMP');
const cntFRAG = document.getElementById('cntFRAG');
const cntSMOKE = document.getElementById('cntSMOKE');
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
    if (member.slot === localSlot) tags.push('TU');
    const tagStr = tags.length > 0 ? ` (${tags.join(' · ')})` : '';
    li.innerHTML = `
      <span><span class="roster-dot" style="background:${member.color}"></span><strong>${member.name}</strong>${tagStr}</span>
      <span style="color:#94a3b8">Operatiu #${member.slot + 1}</span>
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
      clearTitle.innerHTML = `INCURSIÓ ${eng.depth} <span>COMPLETADA!</span>`;
      clearNextBiome.textContent = `Següent destí: ${BIOME_ICONS[nextBiome.id] || '🏰'} ${nextBiome.name} (${nextBiome.subtitle})`;
      clearStats.innerHTML = `
        <div>⏱️ Temps d'aquesta fortalesa: <strong>${secs}s</strong></div>
        <div>⚔️ Amenaces abatudes (Nivell / Total): <strong>${eng.levelKills} / ${eng.totalKills}</strong></div>
        <div>📦 Subministraments i secrets: <strong>${eng.levelSecrets}</strong></div>
        <div>🚪 Sectors laberíntics superats: <strong>${eng.level.numSectors}</strong></div>
      `;
      nextLevelBtn.classList.toggle('hidden', Boolean(net && net.isClient));
    } else if (eng.state === GAME_STATE.DEFEAT) {
      const totalSecs = (eng.totalFrames / 60).toFixed(1);
      defeatStats.innerHTML = `
        <div>🏰 Incursió màxima assolida: <strong>NIVELL ${eng.depth} (${eng.level.biome?.name || ''})</strong></div>
        <div>⚔️ Total amenaces neutralitzades: <strong>${eng.totalKills}</strong></div>
        <div>📦 Total secrets i mobiliari registrat: <strong>${eng.totalSecrets}</strong></div>
        <div>⏱️ Temps total de campanya: <strong>${totalSecs}s</strong></div>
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
    levelPill.textContent = `${BIOME_ICONS[bId] || '🏰'} N${eng.depth} · ${BIOME_SHORT[bId] || 'Castell'}`;
    levelPill.title = eng.level.name;
    cntKeys.textContent = String(eng.keycards ?? 0);

    alertBadge.classList.remove('hidden-state', 'suspicious-state', 'alarm-state');
    if (eng.globalAlert === ALERT_STATE.ALARM) {
      alertBadge.classList.add('alarm-state');
      const secLeft =
        eng.alarmTimer > 0 ? ` (${(eng.alarmTimer / 60).toFixed(1)}s)` : '';
      alertBadge.textContent = `🔴 ALARMA!${secLeft}`;
    } else if (eng.globalAlert === ALERT_STATE.SUSPICIOUS) {
      alertBadge.classList.add('suspicious-state');
      alertBadge.textContent = '🟡 EN SOSPITA';
    } else {
      alertBadge.classList.add('hidden-state');
      alertBadge.textContent = p.downed
        ? '➕ FERIT (AJUDA)'
        : p.hiddenInPropId
          ? '🗄️ AMAGAT ARMARI'
          : p.cloaked
            ? '🧥 CAMALEÓ ACTIU'
            : p.inBush
              ? '🌿 CAMUFLAT'
              : '🟢 OCULT (SIGIL)';
    }

    coreBar.style.width = `${Math.max(0, (core.hp / core.maxHp) * 100)}%`;
    hpBar.style.width = `${Math.max(0, (p.hp / p.maxHp) * 100)}%`;
    armorBar.style.width = `${Math.max(0, (p.armor / p.maxArmor) * 100)}%`;
    stamBar.style.width = `${Math.max(0, (p.stamina / p.maxStamina) * 100)}%`;

    // Tira d'habilitats especials actives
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

    const wpn = eng.currentWeapon;
    weaponName.textContent = wpn.shortName;
    weaponAmmo.textContent =
      p.reloadTimer > 0
        ? 'RECARREGANT...'
        : `${p.ammoInMag[wpn.id] ?? 0} / ${wpn.magSize}`;

    cntC4.textContent = String(p.gadgetCharges.C4 ?? 0);
    cntEMP.textContent = String(p.gadgetCharges.EMP ?? 0);
    cntFRAG.textContent = String(p.gadgetCharges.FRAG ?? 0);
    cntSMOKE.textContent = String(p.gadgetCharges.SMOKE ?? 0);

    const activeGadget = eng.currentGadget.id;
    btnC4.classList.toggle('active', activeGadget === 'C4');
    btnEMP.classList.toggle('active', activeGadget === 'EMP');
    btnFRAG.classList.toggle('active', activeGadget === 'FRAG');
    btnSMOKE.classList.toggle('active', activeGadget === 'SMOKE');

    if (eng.state === GAME_STATE.LEVEL_CLEAR && (!net || !net.isClient)) {
      const sLeft = Math.ceil(eng.levelClearTimer / 60);
      nextLevelBtn.textContent = `▶ AVANÇAR A INCURSIÓ ${eng.depth + 1} (${sLeft}s)`;
    }
  },
};

const engine = new InfiltrationEngine(uiCallbacks);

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
  setNetMessage(`Invitació detectada per a la sala ${inputRoomCode.value}. Prem "ENTRAR A LA SALA"!`);
}

// Botons del Menú i Lobby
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
  copyCodeBtn.textContent = '✓ Copiat!';
  setTimeout(() => (copyCodeBtn.textContent = '📋 Copiar Codi'), 1500);
});

copyLinkBtn.addEventListener('click', () => {
  navigator.clipboard?.writeText(net.getInviteUrl());
  copyLinkBtn.textContent = '✓ Enllaç Copiat!';
  setTimeout(() => (copyLinkBtn.textContent = '🔗 Copiar Enllaç'), 1500);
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

for (const [btn, key] of [
  [btnC4, 'C4'],
  [btnEMP, 'EMP'],
  [btnFRAG, 'FRAG'],
  [btnSMOKE, 'SMOKE'],
]) {
  btn.addEventListener('click', () => {
    btn.blur();
    engine.selectGadgetByKey(key);
    uiCallbacks.onHudUpdate(engine);
  });
}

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
  'Enter',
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
    engine.cycleWeapon(e.deltaY > 0 ? 1 : -1);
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

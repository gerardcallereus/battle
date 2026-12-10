import { sfx } from './infiltration/audio.js?v=24';
import {
  ABILITIES,
  ALERT_STATE,
  BIOMES,
  DEFAULT_SETTINGS,
  GADGETS,
  GAME_MODE,
  MAX_CAMPAIGN_LEVEL,
  META_MILESTONES,
  OPERATIVE_SKINS,
  RACE_SHOP_ITEMS,
  SKIN_ORDER,
  VIEW_H,
  VIEW_W,
  WEAPON_UPGRADES,
  WEAPONS,
} from './infiltration/config.js?v=24';
import { GAME_STATE, InfiltrationEngine } from './infiltration/engine.js?v=24';
import { NetworkRoomManager } from './infiltration/network.js?v=24';
import { InfiltrationRenderer } from './infiltration/renderer.js?v=24';

const STORAGE_SETTINGS_KEY = 'ironEagleSettings_v1';
const STORAGE_PROFILE_KEY = 'ironEagleProfile_v1';
const STORAGE_META_KEY = 'ironEagleMeta_v1';

function loadMetaProgress() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_META_KEY) || '{}');
    return { maxDepth: raw.maxDepth || 0, campaignsWon: raw.campaignsWon || 0 };
  } catch {
    return { maxDepth: 0, campaignsWon: 0 };
  }
}
function recordMetaProgress(depth, won = false) {
  const cur = loadMetaProgress();
  cur.maxDepth = Math.max(cur.maxDepth, depth);
  if (won) cur.campaignsWon++;
  try { localStorage.setItem(STORAGE_META_KEY, JSON.stringify(cur)); } catch {}
}

const BIOME_ICONS = {
  FOREST: '🌲', SNOW: '❄️', DESERT: '🏜️', JUNGLE: '🌴',
  MOUNTAIN: '⛰️', EARTH: '🟤', CASTLE: '🏰',
};

const BIOME_SHORT = {
  FOREST: 'Selva Negra', SNOW: 'Glacial', DESERT: 'Desierto', JUNGLE: 'Jungla',
  MOUNTAIN: 'Montaña', EARTH: 'Trincheras', CASTLE: 'Imperial',
};

const SLOT_KEY_LABELS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];

const canvas = document.getElementById('gameCanvas');
const levelPill = document.getElementById('levelPill');
const alertBadge = document.getElementById('alertBadge');
const roomHudPill = document.getElementById('roomHudPill');
const keycardPill = document.getElementById('keycardPill');
const cntKeys = document.getElementById('cntKeys');
const coreLabel = document.getElementById('coreLabel');
const coreBar = document.getElementById('coreBar');
const hpBar = document.getElementById('hpBar');
const armorBar = document.getElementById('armorBar');
const stamBar = document.getElementById('stamBar');
const abilityStrip = document.getElementById('abilityStrip');
const weaponName = document.getElementById('weaponName');
const weaponAmmo = document.getElementById('weaponAmmo');
const hotbarStrip = document.getElementById('hotbarStrip');
const controlsBar = document.getElementById('controlsBar');
const muteBtn = document.getElementById('muteBtn');
const pauseHudBtn = document.getElementById('pauseHudBtn');

const briefingModal = document.getElementById('briefingModal');
const tabBtnMission = document.getElementById('tabBtnMission');
const tabBtnOperative = document.getElementById('tabBtnOperative');
const tabBtnSettings = document.getElementById('tabBtnSettings');
const tabMission = document.getElementById('tabMission');
const tabOperative = document.getElementById('tabOperative');
const tabSettings = document.getElementById('tabSettings');

const menuMainView = document.getElementById('menuMainView');
const lobbyView = document.getElementById('lobbyView');
const summaryProfileText = document.getElementById('summaryProfileText');
const quickEditProfileBtn = document.getElementById('quickEditProfileBtn');
const inputNick = document.getElementById('inputNick');
const inputRoomCode = document.getElementById('inputRoomCode');
const createRoomBtn = document.getElementById('createRoomBtn');
const joinRoomBtn = document.getElementById('joinRoomBtn');
const startSoloBtn = document.getElementById('startSoloBtn');
const netStatusMsg = document.getElementById('netStatusMsg');

const skinPreviewCanvas = document.getElementById('skinPreviewCanvas');
const skinPreviewName = document.getElementById('skinPreviewName');
const skinGrid = document.getElementById('skinGrid');

const cfgControlScheme = document.getElementById('cfgControlScheme');
const cfgGore = document.getElementById('cfgGore');
const cfgDifficulty = document.getElementById('cfgDifficulty');
const cfgAimSpeed = document.getElementById('cfgAimSpeed');
const cfgBanter = document.getElementById('cfgBanter');
const cfgVolume = document.getElementById('cfgVolume');
const cfgWeather = document.getElementById('cfgWeather');
const cfgShake = document.getElementById('cfgShake');
const cfgPerfMode = document.getElementById('cfgPerfMode');

const lobbyCodeDisplay = document.getElementById('lobbyCodeDisplay');
const cfgGameMode = document.getElementById('cfgGameMode');
const lobbyModeRow = document.getElementById('lobbyModeRow');
const lobbyGameMode = document.getElementById('lobbyGameMode');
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

// Cargar perfil y configuración persistentes
function loadJsonStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : { ...fallback };
  } catch {
    return { ...fallback };
  }
}

const userProfile = loadJsonStorage(STORAGE_PROFILE_KEY, { name: 'ALFA', skin: 'COMMANDO' });
const userSettings = loadJsonStorage(STORAGE_SETTINGS_KEY, DEFAULT_SETTINGS);

inputNick.value = userProfile.name || 'ALFA';

function saveProfile() {
  try {
    localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(userProfile));
  } catch {}
}

function saveSettings() {
  try {
    localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(userSettings));
  } catch {}
}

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

// Navegación por pestañas del menú principal
function switchMenuTab(tabName) {
  const tabs = [
    ['mission', tabBtnMission, tabMission],
    ['operative', tabBtnOperative, tabOperative],
    ['settings', tabBtnSettings, tabSettings],
  ];
  for (const [key, btn, panel] of tabs) {
    const active = key === tabName;
    btn.classList.toggle('active', active);
    panel.classList.toggle('hidden', !active);
  }
}

tabBtnMission.addEventListener('click', () => { tabBtnMission.blur(); switchMenuTab('mission'); });
tabBtnOperative.addEventListener('click', () => { tabBtnOperative.blur(); switchMenuTab('operative'); });
tabBtnSettings.addEventListener('click', () => { tabBtnSettings.blur(); switchMenuTab('settings'); });
quickEditProfileBtn.addEventListener('click', () => { quickEditProfileBtn.blur(); switchMenuTab('operative'); });

function renderSkinPreview() {
  const skin = OPERATIVE_SKINS[userProfile.skin] || OPERATIVE_SKINS.COMMANDO;
  skinPreviewName.textContent = `${skin.badge} ${skin.name}`;
  const nick = (inputNick.value.trim() || 'ALFA').toUpperCase();
  summaryProfileText.textContent = `${skin.badge} ${nick} · ${skin.name}`;

  const pctx = skinPreviewCanvas.getContext('2d');
  pctx.imageSmoothingEnabled = false;
  pctx.clearRect(0, 0, 76, 76);
  pctx.save();
  pctx.translate(38, 38);
  pctx.scale(2.5, 2.5);
  pctx.rotate(-0.35);

  pctx.fillStyle = skin.trim;
  pctx.fillRect(-7, -8, 14, 16);
  pctx.fillStyle = skin.coat;
  pctx.fillRect(-5, -7, 10, 14);

  pctx.fillStyle = '#1e293b';
  pctx.fillRect(4, 1, 13, 4);
  pctx.fillStyle = '#94a3b8';
  pctx.fillRect(14, 2, 4, 2);

  pctx.fillStyle = skin.visor;
  pctx.fillRect(-4, -4, 8, 8);
  pctx.fillStyle = skin.helmet;
  pctx.fillRect(-5, -5, 7, 9);

  if (skin.id === 'MEDIC_SPEC') {
    pctx.fillStyle = '#ef4444';
    pctx.fillRect(-3, -1, 4, 2);
    pctx.fillRect(-2, -2, 2, 4);
  } else if (skin.id === 'NIGHT_OPS' || skin.id === 'CYBER') {
    pctx.fillStyle = skin.visor;
    pctx.fillRect(1, -3, 2, 2);
    pctx.fillRect(1, 1, 2, 2);
  }
  pctx.restore();
}

const skinButtons = new Map();
for (const sid of SKIN_ORDER) {
  const sk = OPERATIVE_SKINS[sid];
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'skin-option';
  btn.innerHTML = `<span class="skin-swatch" style="background:${sk.coat}"></span><span>${sk.badge} ${sk.name}</span>`;
  btn.addEventListener('click', () => {
    btn.blur();
    userProfile.skin = sid;
    saveProfile();
    updateSkinButtonsUI();
    renderSkinPreview();
    if (net && net.isOnline) net.updateLocalProfile(userProfile.name, userProfile.skin);
  });
  skinGrid.appendChild(btn);
  skinButtons.set(sid, btn);
}

function updateSkinButtonsUI() {
  for (const [sid, btn] of skinButtons.entries()) {
    btn.classList.toggle('active', sid === userProfile.skin);
  }
}

inputNick.addEventListener('input', () => {
  userProfile.name = inputNick.value.trim().slice(0, 12) || 'ALFA';
  saveProfile();
  renderSkinPreview();
  if (net && net.isOnline) net.updateLocalProfile(userProfile.name, userProfile.skin);
});

function updateControlsLegend() {
  if (userSettings.controlScheme === 'wasd_mouse') {
    controlsBar.innerHTML = `
      <span><kbd>WASD</kbd> Mover</span>
      <span><kbd>Ratón</kbd> Mira 360°</span>
      <span><kbd>Clic Izq</kbd>/<kbd>Q</kbd> Disparar / Usar</span>
      <span><kbd>1-9</kbd>,<kbd>0</kbd> Armas y Objetos (10)</span>
      <span><kbd>R</kbd> Recargar</span>
      <span><kbd>E</kbd> Abrir / Armario</span>
      <span><kbd>V</kbd> Cuchillo (Espalda)</span>
      <span><kbd>T</kbd> Orden Aliado</span>
      <span><kbd>Z</kbd> Ping</span>
      <span><kbd>Espacio</kbd> Dash</span>
      <span><kbd>Shift</kbd> Correr</span>
    `;
  } else {
    controlsBar.innerHTML = `
      <span><kbd>↑↓←→</kbd> Mover fluido</span>
      <span><kbd>A</kbd>/<kbd>D</kbd> Girar mira en círculo</span>
      <span><kbd>W</kbd>/<kbd>S</kbd> Radio mira (según arma)</span>
      <span><kbd>Q</kbd> Disparar / Usar slot</span>
      <span><kbd>1-9</kbd>,<kbd>0</kbd> Armas y Objetos (10)</span>
      <span><kbd>R</kbd> Recargar</span>
      <span><kbd>E</kbd> Abrir / Armario</span>
      <span><kbd>V</kbd> Cuchillo (Espalda)</span>
      <span><kbd>T</kbd> Orden Aliado</span>
      <span><kbd>Z</kbd> Ping</span>
      <span><kbd>Espacio</kbd> Dash</span>
      <span><kbd>Shift</kbd> Correr</span>
    `;
  }
}

function setNetMessage(msg, isError = false) {
  netStatusMsg.textContent = msg;
  netStatusMsg.classList.toggle('error', isError);
}

function renderRosterUI(roster, localSlot) {
  rosterCount.textContent = String(roster.length);
  rosterList.innerHTML = '';
  const isTeamVersus = lobbyGameMode && (lobbyGameMode.value === 'RACE_2V2' || lobbyGameMode.value === 'PVP_TDM');
  const isFfa = lobbyGameMode && (lobbyGameMode.value === 'RACE_FFA' || lobbyGameMode.value === 'PVP_DM');
  for (const member of roster) {
    const li = document.createElement('li');
    li.className = 'roster-item';
    const tags = [];
    if (member.isHost) tags.push('HOST');
    if (member.slot === localSlot) tags.push('TÚ');
    const tagStr = tags.length > 0 ? ` (${tags.join(' · ')})` : '';
    const team = member.team || (member.slot % 2 === 0 ? 'A' : 'B');
    const canEditTeam = member.slot === localSlot || (net && net.isHost);
    const teamBadge = isFfa
      ? `<span style="margin-left:6px;padding:1px 6px;border-radius:4px;font-size:11px;font-weight:700;background:rgba(250,204,21,0.2);color:#fde047">⚔️ FFA</span>`
      : isTeamVersus
        ? (canEditTeam
            ? `<button type="button" class="team-toggle-btn" data-slot="${member.slot}" data-next-team="${team === 'A' ? 'B' : 'A'}" title="Cambiar de equipo">${team === 'A' ? '🔵 EQ.A ⇄' : '🔴 EQ.B ⇄'}</button>`
            : `<span style="margin-left:6px;padding:1px 6px;border-radius:4px;font-size:11px;font-weight:700;background:${team === 'A' ? 'rgba(59,130,246,0.22)' : 'rgba(239,68,68,0.22)'};color:${team === 'A' ? '#93c5fd' : '#fca5a5'}">${team === 'A' ? '🔵 EQ.A' : '🔴 EQ.B'}</span>`)
        : '';
    const sk = OPERATIVE_SKINS[member.skin] || OPERATIVE_SKINS.COMMANDO;
    li.innerHTML = `
      <span><span class="roster-dot" style="background:${sk.coat}"></span><strong>${member.name}</strong>${tagStr}${teamBadge}</span>
      <span style="color:#cbd5e1">${sk.badge} ${sk.name}</span>
    `;
    const tBtn = li.querySelector('.team-toggle-btn');
    if (tBtn) {
      tBtn.addEventListener('click', () => {
        const targetSlot = Number(tBtn.dataset.slot);
        if (net && net.isHost && targetSlot !== localSlot) {
          net.setMemberTeam(targetSlot, tBtn.dataset.nextTeam);
        } else {
          net.setLocalTeam(tBtn.dataset.nextTeam);
        }
      });
    }
    rosterList.appendChild(li);
  }
}

if (lobbyGameMode) {
  lobbyGameMode.addEventListener('change', () => {
    if (net && Array.isArray(net.roster)) renderRosterUI(net.roster, net.localSlot);
  });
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
    levelClearModal.classList.toggle('hidden', eng.state !== GAME_STATE.LEVEL_CLEAR && eng.state !== GAME_STATE.RACE_SHOP);
    defeatModal.classList.toggle('hidden', eng.state !== GAME_STATE.DEFEAT);

    if (eng.state === GAME_STATE.RACE_SHOP) {
      document.getElementById('clearLobbyBtn')?.classList.add('hidden');
      const secsLeft = Math.max(0, Math.ceil((eng.raceShopTimer || 0) / 60));
      const pts = eng.racePoints?.[eng.localSlot] || 0;
      clearTitle.innerHTML = `🛒 TIENDA TÁCTICA <span>Bo3</span>`;
      clearNextBiome.textContent = `Rondas: 🔵 Eq.A ${eng.raceRounds?.A || 0} - ${eng.raceRounds?.B || 0} 🔴 Eq.B · Puntos: ${pts} · Siguiente ronda en ${secsLeft}s`;
      const shopBtns = RACE_SHOP_ITEMS.map((it) => `
        <button type="button" class="race-shop-btn" data-shop-id="${it.id}" ${pts < it.cost ? 'disabled' : ''}>
          ${it.label} (${it.cost} pts)
        </button>
      `).join('');
      clearStats.innerHTML = `<div class="race-shop-grid">${shopBtns}</div>`;
      clearStats.querySelectorAll('.race-shop-btn').forEach((btn) => {
        btn.addEventListener('click', () => eng.buyRaceShopItem(eng.localSlot, btn.dataset.shopId));
      });
      nextLevelBtn.textContent = '▶ SIGUIENTE RONDA AHORA';
      nextLevelBtn.classList.toggle('hidden', Boolean(net && net.isClient));
    } else if (eng.state === GAME_STATE.LEVEL_CLEAR) {
      if (eng.gameMode === GAME_MODE.CAMPAIGN) {
        recordMetaProgress(eng.depth, eng.depth >= MAX_CAMPAIGN_LEVEL);
      }
      const secs = (eng.levelFrames / 60).toFixed(1);
      if (eng.gameMode === GAME_MODE.EAGLE_RACE || eng.gameMode === GAME_MODE.DEATHMATCH) {
        const isDm = eng.gameMode === GAME_MODE.DEATHMATCH;
        const w = eng.raceWinner || { name: 'OPERATIVO', team: 'A' };
        const winTeam = w.team || 'A';
        const winTeamLabel = winTeam === 'A' ? 'EQUIPO A (AZUL)' : 'EQUIPO B (ROJO)';
        const teamAPlayers = eng.players.filter((pl) => (pl.team || (pl.slot % 2 === 0 ? 'A' : 'B')) === 'A');
        const teamBPlayers = eng.players.filter((pl) => (pl.team || (pl.slot % 2 === 0 ? 'A' : 'B')) === 'B');
        const winnersList = eng.raceTeamMode === 'ffa'
          ? w.name
          : ((winTeam === 'A' ? teamAPlayers : teamBPlayers).map((pl) => pl.name).join(' & ') || w.name);
        clearTitle.innerHTML =
          eng.raceTeamMode === 'ffa'
            ? `⚔️ ¡<span>${w.name}</span> GANA EL ${isDm ? 'DUELO A MUERTE' : 'TODOS CONTRA TODOS'}!`
            : eng.raceTeamMode === '2v2'
              ? `🏆 ¡${winTeamLabel} GANA${isDm ? ' EL DUELO TDM' : ''}!`
              : `🏆 ¡<span>${w.name}</span> GANA EL DUELO!`;
        clearNextBiome.textContent = `Ganadores: ${winnersList} · Arena: ${eng.level.arenaType || '54×54'} · Tiempo: ${secs}s${isDm ? '' : ` · Horda #${eng.hordeWave}`}`;
        const sortedOps = [...eng.players].sort((a, b) => {
          const sa = a.stats || {};
          const sb = b.stats || {};
          return isDm
            ? ((sb.pvpKills || 0) * 100 - (sb.deaths || 0)) - ((sa.pvpKills || 0) * 100 - (sa.deaths || 0))
            : ((sb.coreDamage || 0) + (sb.pvpKills || 0) * 120) - ((sa.coreDamage || 0) + (sa.pvpKills || 0) * 120);
        });
        const rowsHtml = sortedOps.map((pl) => {
          const t = pl.team || (pl.slot % 2 === 0 ? 'A' : 'B');
          const st = pl.stats || { pvpKills: 0, deaths: 0, coreDamage: 0, aiKills: 0 };
          const isWin = eng.raceTeamMode === 'ffa' ? pl.name === w.name : t === winTeam;
          return `
            <tr class="${isWin ? 'versus-win-row' : ''}">
              <td>${eng.raceTeamMode === 'ffa' ? '⚔️ FFA' : (t === 'A' ? '🔵 A' : '🔴 B')}</td>
              <td><strong>${isWin ? '🏆 ' : ''}${pl.name}</strong></td>
              <td>${st.pvpKills || 0}</td>
              <td>${st.deaths || 0}</td>
              <td>${isDm ? '—' : (st.coreDamage || 0)}</td>
              <td>${st.aiKills || 0}</td>
            </tr>
          `;
        }).join('');
        const teamSummaryHtml = isDm
          ? (eng.raceTeamMode === 'ffa'
              ? `<div>🥇 Campeón FFA (Meta 10 bajas): <strong>${w.name}</strong></div>`
              : `<div>🔵 Eq. A: <strong>${teamAPlayers.reduce((s, p) => s + (p.stats?.pvpKills || 0), 0)}/15 bajas</strong> · 🔴 Eq. B: <strong>${teamBPlayers.reduce((s, p) => s + (p.stats?.pvpKills || 0), 0)}/15 bajas</strong></div>`)
          : `<div>🥇 Golpe final: <strong>${w.name} (${winTeam === 'A' ? '🔵 Eq. A' : '🔴 Eq. B'})</strong></div>
             <div>🔵 Eq. A (${teamAPlayers.map((p) => p.name).join(', ') || '—'}): <strong>${eng.raceDamage?.A ?? 0} daño</strong></div>
             <div>🔴 Eq. B (${teamBPlayers.map((p) => p.name).join(', ') || '—'}): <strong>${eng.raceDamage?.B ?? 0} daño</strong></div>`;
        clearStats.innerHTML = `
          ${teamSummaryHtml}
          <div>⚔️ Bajas IA totales: <strong>${eng.totalKills}</strong></div>
          <div class="versus-table-wrap">
            <table class="versus-table">
              <thead>
                <tr><th>Equipo</th><th>Jugador</th><th>PvP</th><th>Muertes</th><th>Daño Águila</th><th>IA</th></tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        `;
        nextLevelBtn.textContent = '↻ NUEVA ARENA ALEATORIA';
        nextLevelBtn.classList.toggle('hidden', Boolean(net && net.isClient));
        document.getElementById('clearLobbyBtn')?.classList.toggle('hidden', Boolean(net && net.isClient));
      } else if (eng.depth >= MAX_CAMPAIGN_LEVEL) {
        clearTitle.innerHTML = `👑 ¡VICTORIA SUPREMA <span>20/${MAX_CAMPAIGN_LEVEL}</span>!`;
        clearNextBiome.textContent = `¡Has conquistado las ${MAX_CAMPAIGN_LEVEL} fortalezas y derrotado al Mariscal Wolfen-Adler!`;
        clearStats.innerHTML = `
          <div>🏰 Incursiones completadas: <strong>${MAX_CAMPAIGN_LEVEL} / ${MAX_CAMPAIGN_LEVEL}</strong></div>
          <div>⏱️ Tiempo última fortaleza: <strong>${secs}s</strong></div>
          <div>⚔️ Total amenazas abatidas: <strong>${eng.totalKills}</strong></div>
          <div>📦 Secretos totales: <strong>${eng.totalSecrets}</strong></div>
        `;
        nextLevelBtn.textContent = '↻ NUEVA CAMPAÑA DESDE NIVEL 1';
        nextLevelBtn.classList.toggle('hidden', Boolean(net && net.isClient));
      } else {
        const nextSeed = eng.levelSeedFor(eng.depth + 1);
        const nextBiome = BIOMES[((nextSeed % BIOMES.length) + eng.depth) % BIOMES.length];
        const { rank, medals } = eng.computeLevelRank ? eng.computeLevelRank() : { rank: 'A', medals: [] };
        const upgPts = eng.upgradePoints || 0;
        const upgBtns = upgPts > 0
          ? `<div class="race-shop-grid">${WEAPON_UPGRADES.map((u) => {
              const owned = eng.weaponUpgrades?.has(u.id);
              return `<button type="button" class="race-shop-btn" data-upg-id="${u.id}" ${owned || upgPts < u.cost ? 'disabled' : ''}>${owned ? '✓ ' : ''}${u.label}</button>`;
            }).join('')}</div>`
          : '';
        clearTitle.innerHTML = `¡INCURSIÓN ${eng.depth}/${MAX_CAMPAIGN_LEVEL} <span>RANGO ${rank}</span>!`;
        clearNextBiome.textContent = `Siguiente: ${BIOME_ICONS[nextBiome.id] || '🏰'} ${nextBiome.name} · Medallas: ${medals.join(' ') || 'Ninguna'}`;
        clearStats.innerHTML = `
          <div>⏱️ Tiempo en esta fortaleza: <strong>${secs}s</strong></div>
          <div>⚔️ Amenazas abatidas: <strong>${eng.levelKills} / ${eng.totalKills}</strong></div>
          <div>🏅 Rango / Alarmas: <strong>${rank} (${eng.levelAlarms} alarmas)</strong></div>
          <div>🔧 Planos de Mejora: <strong>${upgPts} disp.</strong></div>
          ${upgBtns}
        `;
        clearStats.querySelectorAll('[data-upg-id]').forEach((btn) => {
          btn.addEventListener('click', () => eng.buyWeaponUpgrade(btn.dataset.upgId));
        });
        nextLevelBtn.classList.toggle('hidden', Boolean(net && net.isClient));
      }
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
    if (eng.gameMode === GAME_MODE.DEATHMATCH) {
      levelPill.textContent = `⚔️ ${eng.raceTeamMode === 'ffa' ? 'DUELO FFA' : 'DUELO TDM'} · ${eng.level.arenaType || 'ARENA'}`;
    } else if (eng.gameMode === GAME_MODE.EAGLE_RACE) {
      levelPill.textContent = `🦅 ${eng.raceTeamMode.toUpperCase()} · ${eng.level.arenaType || 'ARENA'} · Horda #${eng.hordeWave}`;
    } else {
      levelPill.textContent = `${BIOME_ICONS[bId] || '🏰'} N${eng.depth}/${MAX_CAMPAIGN_LEVEL} · ${BIOME_SHORT[bId] || 'Castillo'}`;
    }
    levelPill.title = eng.level.name;
    cntKeys.textContent = String(eng.keycards ?? 0);
    if (keycardPill) keycardPill.classList.toggle('hidden', eng.gameMode === GAME_MODE.EAGLE_RACE || eng.gameMode === GAME_MODE.DEATHMATCH);

    alertBadge.classList.remove('hidden-state', 'suspicious-state', 'alarm-state');
    if (eng.gameMode === GAME_MODE.DEATHMATCH) {
      alertBadge.classList.add('suspicious-state');
      const dmK = (pl) => eng.players.length <= 1
        ? ((pl.stats?.pvpKills || 0) + (pl.stats?.aiKills || 0))
        : (pl.stats?.pvpKills || 0);
      if (eng.raceTeamMode === 'ffa') {
        const top = [...eng.players].sort((a, b) => dmK(b) - dmK(a))[0];
        alertBadge.textContent = `⚔️ FFA · ${top?.name || '—'} (${top ? dmK(top) : 0}/10)`;
      } else {
        const killsA = eng.players.filter((pl) => (pl.team || (pl.slot % 2 === 0 ? 'A' : 'B')) === 'A').reduce((s, pl) => s + dmK(pl), 0);
        const killsB = eng.players.filter((pl) => (pl.team || (pl.slot % 2 === 0 ? 'A' : 'B')) === 'B').reduce((s, pl) => s + dmK(pl), 0);
        alertBadge.textContent = `🔵 A ${killsA}/15 ⚔️ 🔴 B ${killsB}/15`;
      }
    } else if (eng.gameMode === GAME_MODE.EAGLE_RACE) {
      if (eng.raceTeamMode === 'ffa') {
        const top = [...eng.players].sort((a, b) => (b.stats?.coreDamage || 0) - (a.stats?.coreDamage || 0))[0];
        alertBadge.classList.add('suspicious-state');
        alertBadge.textContent = `⚔️ FFA (${eng.players.length}P) · Líder: ${top?.name || '—'} (${top?.stats?.coreDamage || 0})`;
      } else {
        const teamANames = eng.players.filter((pl) => (pl.team || (pl.slot % 2 === 0 ? 'A' : 'B')) === 'A').map((pl) => pl.name).join('+') || '—';
        const teamBNames = eng.players.filter((pl) => (pl.team || (pl.slot % 2 === 0 ? 'A' : 'B')) === 'B').map((pl) => pl.name).join('+') || '—';
        alertBadge.classList.add('suspicious-state');
        alertBadge.textContent = `🔵 A [${teamANames}] ${eng.raceDamage?.A ?? 0}  ⚔️  🔴 B [${teamBNames}] ${eng.raceDamage?.B ?? 0}`;
      }
    } else if (eng.globalAlert === ALERT_STATE.ALARM) {
      alertBadge.classList.add('alarm-state');
      const secLeft = eng.alarmTimer > 0 ? ` (${(eng.alarmTimer / 60).toFixed(1)}s)` : '';
      alertBadge.textContent = `🔴 ¡ALARMA!${secLeft}`;
    } else if (eng.globalAlert === ALERT_STATE.SUSPICIOUS) {
      alertBadge.classList.add('suspicious-state');
      alertBadge.textContent = '🟡 EN SOSPECHA';
    } else {
      alertBadge.classList.add('hidden-state');
      alertBadge.textContent = p.downed
        ? (p.respawnTimer > 0 ? `⏳ REAPARECE ${(p.respawnTimer / 60).toFixed(1)}s` : '➕ HERIDO (AYUDA)')
        : p.hiddenInPropId
          ? '🗄️ EN ARMARIO ([E] SALIR)'
          : p.cloaked
            ? '🧥 CAMALEÓN ACTIVO'
            : p.inBush
              ? '🌿 CAMUFLADO'
              : '🟢 OCULTO (SIGILO)';
    }

    const missionProg = eng.getMissionProgress
      ? eng.getMissionProgress()
      : { label: '🦅 NÚCLEO', pct: core.hp / Math.max(1, core.maxHp) };
    if (coreLabel) coreLabel.textContent = missionProg.label;
    coreBar.style.width = `${Math.max(0, Math.min(1, missionProg.pct)) * 100}%`;
    hpBar.style.width = `${Math.max(0, (p.hp / p.maxHp) * 100)}%`;
    armorBar.style.width = `${Math.max(0, (p.armor / p.maxArmor) * 100)}%`;
    stamBar.style.width = `${Math.max(0, (p.stamina / p.maxStamina) * 100)}%`;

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

    const activeItem = eng.getActiveSlotItem(p);
    if (activeItem.kind === 'weapon') {
      const wpn = WEAPONS[activeItem.id] || WEAPONS.PISTOL_S;
      const res = p.reserveAmmo ? (p.reserveAmmo[wpn.id] ?? Infinity) : Infinity;
      const resTxt = res === Infinity ? '∞' : res;
      weaponName.textContent = `${wpn.icon} ${wpn.shortName}`;
      weaponAmmo.textContent =
        p.reloadTimer > 0 ? 'RECARGANDO...' : `${p.ammoInMag[wpn.id] ?? 0}/${wpn.magSize} (${resTxt})`;
    } else {
      const gad = GADGETS[activeItem.id] || GADGETS.C4;
      const cnt = p.gadgetCharges[gad.id] ?? 0;
      weaponName.textContent = `${gad.icon} ${gad.shortName}`;
      weaponAmmo.textContent = `×${cnt} CARGAS`;
    }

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
          isActive && p.reloadTimer > 0 ? 'REC...' : `${p.ammoInMag[w.id] ?? 0}/${w.magSize}`;
        btn.title = `[${SLOT_KEY_LABELS[i]}] ${w.name}`;
      } else {
        const g = GADGETS[entry.id] || GADGETS.C4;
        const charges = p.gadgetCharges[g.id] ?? 0;
        btn.classList.add('gadget-slot');
        if (charges <= 0) btn.classList.add('depleted');
        labelEl.textContent = `${g.icon} ${g.shortName}`;
        countEl.textContent = `×${charges}`;
        btn.title = `[${SLOT_KEY_LABELS[i]}] ${g.name}`;
      }
    }

    if (eng.state === GAME_STATE.LEVEL_CLEAR && (!net || !net.isClient) && eng.gameMode === GAME_MODE.CAMPAIGN && eng.depth < MAX_CAMPAIGN_LEVEL) {
      const sLeft = Math.ceil(eng.levelClearTimer / 60);
      nextLevelBtn.textContent = `▶ AVANZAR A INCURSIÓN ${eng.depth + 1}/${MAX_CAMPAIGN_LEVEL} (${sLeft}s)`;
    }
  },
};

const engine = new InfiltrationEngine(uiCallbacks);

// Sincronizar controles de configuración con el motor
function syncSettingsToUIAndEngine() {
  cfgControlScheme.value = userSettings.controlScheme;
  cfgGore.value = userSettings.goreLevel;
  cfgDifficulty.value = userSettings.difficulty;
  cfgAimSpeed.value = String(userSettings.aimSpeed);
  cfgBanter.value = userSettings.banterFrequency;
  cfgVolume.value = String(userSettings.sfxVolume);
  cfgWeather.checked = Boolean(userSettings.weatherEnabled);
  cfgShake.checked = Boolean(userSettings.screenShake);
  cfgPerfMode.checked = Boolean(userSettings.performanceMode);
  muteBtn.textContent = userSettings.sfxVolume <= 0 ? '🔇' : '🔊';
  engine.applySettings(userSettings);
  updateControlsLegend();
}

for (const el of [cfgControlScheme, cfgGore, cfgDifficulty, cfgAimSpeed, cfgBanter, cfgVolume, cfgWeather, cfgShake, cfgPerfMode]) {
  el.addEventListener('change', () => {
    userSettings.controlScheme = cfgControlScheme.value;
    userSettings.goreLevel = cfgGore.value;
    userSettings.difficulty = cfgDifficulty.value;
    userSettings.aimSpeed = Number(cfgAimSpeed.value) || 1;
    userSettings.banterFrequency = cfgBanter.value;
    userSettings.sfxVolume = Number(cfgVolume.value);
    userSettings.weatherEnabled = cfgWeather.checked;
    userSettings.screenShake = cfgShake.checked;
    userSettings.performanceMode = cfgPerfMode.checked;
    saveSettings();
    syncSettingsToUIAndEngine();
  });
}

updateSkinButtonsUI();
renderSkinPreview();
syncSettingsToUIAndEngine();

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

    switchMenuTab('mission');
    menuMainView.classList.add('hidden');
    lobbyView.classList.remove('hidden');
    lobbyCodeDisplay.textContent = roomCode;
    hostStartBtn.classList.toggle('hidden', role !== 'host');
    lobbyModeRow.classList.toggle('hidden', role !== 'host');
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
    engine.startRun(
      msg.roster || net.roster,
      msg.seed,
      true,
      msg.mode || GAME_MODE.CAMPAIGN,
      msg.teamMode || '1v1',
      { preserveLoadout: Boolean(msg.preserveLoadout), depth: msg.depth || 1 }
    );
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
  if (userProfile.name === 'ALFA') {
    userProfile.name = 'BRAVO';
    inputNick.value = 'BRAVO';
    renderSkinPreview();
  }
  setNetMessage(`Invitación detectada para la sala ${inputRoomCode.value}. ¡Pulsa "ENTRAR EN SALA"!`);
}

function parseSelectedMode(val) {
  if (val === 'RACE_1V1') return { mode: GAME_MODE.EAGLE_RACE, teamMode: '1v1' };
  if (val === 'RACE_2V2') return { mode: GAME_MODE.EAGLE_RACE, teamMode: '2v2' };
  if (val === 'RACE_FFA') return { mode: GAME_MODE.EAGLE_RACE, teamMode: 'ffa' };
  if (val === 'PVP_DM') return { mode: GAME_MODE.DEATHMATCH, teamMode: 'ffa' };
  if (val === 'PVP_TDM') return { mode: GAME_MODE.DEATHMATCH, teamMode: '2v2' };
  return { mode: GAME_MODE.CAMPAIGN, teamMode: '1v1' };
}

cfgGameMode.addEventListener('change', () => {
  lobbyGameMode.value = cfgGameMode.value;
});
lobbyGameMode.addEventListener('change', () => {
  cfgGameMode.value = lobbyGameMode.value;
});

// Botones del Menú y Lobby
startSoloBtn.addEventListener('click', () => {
  startSoloBtn.blur();
  sfx.ensure();
  net.disconnect();
  engine.isClientMode = false;
  engine.localSlot = 0;
  updateRoomHudPill();
  const nick = inputNick.value.trim() || 'ALFA';
  const customSeedRaw = document.getElementById('inputCustomSeed')?.value.trim();
  const seed = customSeedRaw
    ? (Array.from(customSeedRaw).reduce((h, ch) => (Math.imul(31, h) + ch.charCodeAt(0)) | 0, 0) >>> 0)
    : (Math.floor(Math.random() * 1e9) >>> 0);
  const { mode, teamMode } = parseSelectedMode(cfgGameMode.value);
  const meta = loadMetaProgress();
  engine.startRun([{ slot: 0, name: nick, color: '#4ade80', skin: userProfile.skin }], seed, true, mode, teamMode, { metaMaxDepth: meta.maxDepth });
});

createRoomBtn.addEventListener('click', () => {
  createRoomBtn.blur();
  sfx.ensure();
  net.createRoom(inputNick.value, userProfile.skin);
});

joinRoomBtn.addEventListener('click', () => {
  joinRoomBtn.blur();
  sfx.ensure();
  net.joinRoom(inputRoomCode.value, inputNick.value, userProfile.skin);
});

inputRoomCode.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    sfx.ensure();
    net.joinRoom(inputRoomCode.value, inputNick.value, userProfile.skin);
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
  const { mode, teamMode } = parseSelectedMode(lobbyGameMode.value);
  engine.startRun(net.roster, seed, true, mode, teamMode);
  net.broadcastFromHost({ t: 'start_mission', roster: net.roster, seed, mode, teamMode });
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

const pauseSettingsBtn = document.getElementById('pauseSettingsBtn');
const pauseMenuBtn = document.getElementById('pauseMenuBtn');
const backToGameBtn = document.getElementById('backToGameBtn');
let openedSettingsFromPause = false;

resumeBtn.addEventListener('click', () => {
  resumeBtn.blur();
  openedSettingsFromPause = false;
  backToGameBtn?.classList.add('hidden');
  engine.state = GAME_STATE.PLAYING;
  uiCallbacks.onStateChange(engine);
});

pauseSettingsBtn?.addEventListener('click', () => {
  pauseSettingsBtn.blur();
  openedSettingsFromPause = true;
  pauseModal.classList.add('hidden');
  briefingModal.classList.remove('hidden');
  switchMenuTab('settings');
  backToGameBtn?.classList.remove('hidden');
});

backToGameBtn?.addEventListener('click', () => {
  backToGameBtn.blur();
  openedSettingsFromPause = false;
  backToGameBtn.classList.add('hidden');
  briefingModal.classList.add('hidden');
  engine.state = GAME_STATE.PLAYING;
  uiCallbacks.onStateChange(engine);
});

pauseMenuBtn?.addEventListener('click', () => {
  pauseMenuBtn.blur();
  openedSettingsFromPause = false;
  backToGameBtn?.classList.add('hidden');
  net.disconnect();
  engine.isClientMode = false;
  engine.localSlot = 0;
  updateRoomHudPill();
  engine.state = GAME_STATE.BRIEFING;
  lobbyView.classList.add('hidden');
  menuMainView.classList.remove('hidden');
  switchMenuTab('mission');
  uiCallbacks.onStateChange(engine);
});

document.getElementById('clearLobbyBtn')?.addEventListener('click', () => {
  if (net && net.isClient) return;
  engine.state = GAME_STATE.BRIEFING;
  levelClearModal.classList.add('hidden');
  briefingModal.classList.remove('hidden');
  switchMenuTab('mission');
  if (net && net.isOnline) {
    menuMainView.classList.add('hidden');
    lobbyView.classList.remove('hidden');
    renderRosterUI(net.roster, net.localSlot);
  } else {
    lobbyView.classList.add('hidden');
    menuMainView.classList.remove('hidden');
  }
  uiCallbacks.onStateChange(engine);
});

nextLevelBtn.addEventListener('click', () => {
  nextLevelBtn.blur();
  if (net.isClient) return;
  if (engine.state === GAME_STATE.RACE_SHOP) {
    engine.startNextRaceRound();
    needFullHistoryBroadcast = true;
    return;
  }
  if (engine.gameMode === GAME_MODE.EAGLE_RACE || engine.gameMode === GAME_MODE.DEATHMATCH || engine.depth >= MAX_CAMPAIGN_LEVEL) {
    const seed = Math.floor(Math.random() * 1e9) >>> 0;
    const roster = net.isHost ? net.roster : [{ slot: 0, name: inputNick.value.trim() || 'ALFA', color: '#4ade80', skin: userProfile.skin }];
    const mode = engine.gameMode;
    engine.startRun(roster, seed, true, mode, engine.raceTeamMode);
    if (net.isHost) net.broadcastFromHost({ t: 'start_mission', roster: net.roster, seed, mode, teamMode: engine.raceTeamMode });
  } else {
    engine.nextLevel();
  }
  needFullHistoryBroadcast = true;
});

replayLoseBtn.addEventListener('click', () => {
  replayLoseBtn.blur();
  if (net.isClient) return;
  const seed = Math.floor(Math.random() * 1e9) >>> 0;
  const opts = { preserveLoadout: true, depth: engine.depth || 1 };
  if (net.isHost) {
    engine.startRun(net.roster, seed, true, engine.gameMode, engine.raceTeamMode, opts);
    net.broadcastFromHost({
      t: 'start_mission',
      roster: net.roster,
      seed,
      mode: engine.gameMode,
      teamMode: engine.raceTeamMode,
      depth: opts.depth,
      preserveLoadout: true,
    });
  } else {
    const nick = inputNick.value.trim() || 'ALFA';
    engine.startRun(
      [{ slot: 0, name: nick, color: '#4ade80', skin: userProfile.skin }],
      seed,
      true,
      engine.gameMode,
      engine.raceTeamMode,
      opts
    );
  }
  needFullHistoryBroadcast = true;
});

function toggleSound() {
  const muted = sfx.toggleMute();
  muteBtn.textContent = muted ? '🔇' : '🔊';
  muteBtn.blur();
}
muteBtn.addEventListener('click', toggleSound);

pauseHudBtn?.addEventListener('click', () => {
  pauseHudBtn.blur();
  if (engine.state === GAME_STATE.PLAYING) {
    engine.state = GAME_STATE.PAUSED;
    uiCallbacks.onStateChange(engine);
  } else if (engine.state === GAME_STATE.PAUSED) {
    openedSettingsFromPause = false;
    backToGameBtn?.classList.add('hidden');
    briefingModal.classList.add('hidden');
    engine.state = GAME_STATE.PLAYING;
    uiCallbacks.onStateChange(engine);
  } else if (engine.state === GAME_STATE.BRIEFING) {
    switchMenuTab('settings');
  }
});

const PREVENT_KEYS = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab',
]);

window.addEventListener('keydown', (e) => {
  const tag = e.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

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

const cfgMusicEnabled = document.getElementById('cfgMusicEnabled');
const cfgExtractionMode = document.getElementById('cfgExtractionMode');
if (cfgMusicEnabled) {
  cfgMusicEnabled.checked = userSettings.musicEnabled !== false;
  cfgMusicEnabled.addEventListener('change', () => {
    userSettings.musicEnabled = cfgMusicEnabled.checked;
    saveSettings();
    engine.applySettings(userSettings);
  });
}
if (cfgExtractionMode) {
  cfgExtractionMode.checked = userSettings.extractionMode !== false;
  cfgExtractionMode.addEventListener('change', () => {
    userSettings.extractionMode = cfgExtractionMode.checked;
    saveSettings();
    engine.applySettings(userSettings);
  });
}
const cfgGhostMutator = document.getElementById('cfgGhostMutator');
const cfgDarknessMutator = document.getElementById('cfgDarknessMutator');
if (cfgGhostMutator) {
  cfgGhostMutator.checked = Boolean(userSettings.ghostMutator);
  cfgGhostMutator.addEventListener('change', () => {
    userSettings.ghostMutator = cfgGhostMutator.checked;
    saveSettings();
    engine.applySettings(userSettings);
  });
}
if (cfgDarknessMutator) {
  cfgDarknessMutator.checked = Boolean(userSettings.darknessMutator);
  cfgDarknessMutator.addEventListener('change', () => {
    userSettings.darknessMutator = cfgDarknessMutator.checked;
    saveSettings();
    engine.applySettings(userSettings);
  });
}

// Controles táctiles en dispositivos móviles/tablets
const touchControls = document.getElementById('touchControls');
const touchPadMove = document.getElementById('touchPadMove');
const touchBtnShoot = document.getElementById('touchBtnShoot');
const touchBtnInteract = document.getElementById('touchBtnInteract');
const touchBtnMelee = document.getElementById('touchBtnMelee');
const touchBtnDash = document.getElementById('touchBtnDash');
const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
if (touchControls && isTouchDevice) {
  touchControls.classList.remove('hidden');
  engine.touchInput = { mx: 0, my: 0, useHeld: false, useJust: false };
  if (touchPadMove) {
    const updatePad = (ev) => {
      const t = ev.touches[0];
      if (!t) return;
      const rect = touchPadMove.getBoundingClientRect();
      const dx = t.clientX - (rect.left + rect.width / 2);
      const dy = t.clientY - (rect.top + rect.height / 2);
      const len = Math.hypot(dx, dy) || 1;
      const clamped = Math.min(1, len / (rect.width * 0.45));
      engine.touchInput.mx = (dx / len) * clamped;
      engine.touchInput.my = (dy / len) * clamped;
    };
    touchPadMove.addEventListener('touchstart', (e) => { e.preventDefault(); updatePad(e); }, { passive: false });
    touchPadMove.addEventListener('touchmove', (e) => { e.preventDefault(); updatePad(e); }, { passive: false });
    touchPadMove.addEventListener('touchend', () => { engine.touchInput.mx = 0; engine.touchInput.my = 0; });
  }
  touchBtnShoot?.addEventListener('touchstart', (e) => { e.preventDefault(); engine.touchInput.useHeld = true; engine.touchInput.useJust = true; }, { passive: false });
  touchBtnShoot?.addEventListener('touchend', () => { engine.touchInput.useHeld = false; });
  touchBtnInteract?.addEventListener('touchstart', (e) => { e.preventDefault(); engine.justPressed.add('KeyE'); }, { passive: false });
  touchBtnMelee?.addEventListener('touchstart', (e) => { e.preventDefault(); engine.justPressed.add('KeyV'); }, { passive: false });
  touchBtnDash?.addEventListener('touchstart', (e) => { e.preventDefault(); engine.justPressed.add('Space'); }, { passive: false });
}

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

// Configuración central de "OPERACIÓN ÁGUILA DE HIERRO" — Laberintos, 21 Enemigos, 10 Slots y Humor

export const VIEW_W = 640;
export const VIEW_H = 400;
export const TILE_SIZE = 32;
export const MAX_CAMPAIGN_LEVEL = 20;

export const CELL = {
  GRASS: 0,
  STONE_FLOOR: 1,
  CASTLE_FLOOR: 2,
  RED_CARPET: 3,
  BUSH: 4,
  LOW_COVER: 5,
  CRATE: 6,
  BRICK: 7,
  STEEL: 8,
  EAGLE_CORE: 9,
  RUBBLE: 10,
  DOOR: 11,
  DOOR_OPEN: 12,
  BARREL: 13,
  BOOKSHELF: 14,
  LAVA: 15,
  BRIDGE: 16,
  WATER: 17,
};

export const FLOOR_CELLS = new Set([
  CELL.GRASS,
  CELL.STONE_FLOOR,
  CELL.CASTLE_FLOOR,
  CELL.RED_CARPET,
  CELL.RUBBLE,
  CELL.BRIDGE,
]);

export const ALERT_STATE = {
  HIDDEN: 'HIDDEN',
  SUSPICIOUS: 'SUSPICIOUS',
  ALARM: 'ALARM',
};

// ==================== 7 BIOMAS DE INCURSIÓN ====================
export const BIOMES = [
  {
    id: 'FOREST',
    name: 'Castillo del Bosque Negro',
    subtitle: 'Bosque frondoso y piedra musgosa',
    weather: 'leaves',
    weatherColor: 'rgba(74, 222, 128, 0.45)',
    palette: {
      bg: '#0c1410',
      extA: '#1d3524', extB: '#26452f', extDot: '#142619',
      corridorA: '#2b313a', corridorB: '#363d49', mortar: '#20242c',
      roomA: '#282522', roomB: '#332f2a', roomAccent: '#3d3730',
      carpetMain: '#6e1a24', carpetTrim: '#d4a017',
      wallTop: '#3e4856', wallMid: '#515d6e', wallFace: '#232933',
      brickBase: '#7c2d1f', brickLight: '#9e3b28', brickFace: '#4c1b12',
      bushMain: 'rgba(21, 94, 48, 0.84)', bushHi: 'rgba(74, 222, 128, 0.45)',
    },
  },
  {
    id: 'SNOW',
    name: 'Fortaleza Glacial Ártica',
    subtitle: 'Nieve perpetua y búnkeres helados',
    weather: 'snow',
    weatherColor: 'rgba(241, 245, 249, 0.75)',
    palette: {
      bg: '#0d1622',
      extA: '#cbd5e1', extB: '#e2e8f0', extDot: '#94a3b8',
      corridorA: '#334155', corridorB: '#475569', mortar: '#1e293b',
      roomA: '#1e293b', roomB: '#263449', roomAccent: '#334155',
      carpetMain: '#1e3a8a', carpetTrim: '#93c5fd',
      wallTop: '#475569', wallMid: '#64748b', wallFace: '#1e293b',
      brickBase: '#5b6b7c', brickLight: '#76899e', brickFace: '#334155',
      bushMain: 'rgba(56, 118, 108, 0.85)', bushHi: 'rgba(226, 232, 240, 0.78)',
    },
  },
  {
    id: 'DESERT',
    name: 'Alcázar de las Dunas',
    subtitle: 'Desierto árido y muros de arenisca',
    weather: 'sand',
    weatherColor: 'rgba(253, 224, 71, 0.35)',
    palette: {
      bg: '#1c140c',
      extA: '#b48246', extB: '#c89656', extDot: '#926530',
      corridorA: '#6b533b', corridorB: '#7d6247', mortar: '#4e3b29',
      roomA: '#4a3928', roomB: '#594531', roomAccent: '#6e563d',
      carpetMain: '#7c2d12', carpetTrim: '#facc15',
      wallTop: '#856a4b', wallMid: '#9c7e5c', wallFace: '#57442f',
      brickBase: '#9a4a24', brickLight: '#b85d32', brickFace: '#632e15',
      bushMain: 'rgba(101, 128, 42, 0.82)', bushHi: 'rgba(190, 212, 92, 0.5)',
    },
  },
  {
    id: 'JUNGLE',
    name: 'Templo-Búnker de la Jungla',
    subtitle: 'Selva densa y ruinas tropicales',
    weather: 'spores',
    weatherColor: 'rgba(163, 230, 53, 0.5)',
    palette: {
      bg: '#071710',
      extA: '#144428', extB: '#1b5734', extDot: '#0d2e1b',
      corridorA: '#2c3a32', corridorB: '#384a3f', mortar: '#1d2822',
      roomA: '#223029', roomB: '#2b3c33', roomAccent: '#384f43',
      carpetMain: '#065f46', carpetTrim: '#fbbf24',
      wallTop: '#3a4d42', wallMid: '#4c6356', wallFace: '#1f2b24',
      brickBase: '#6b4226', brickLight: '#855331', brickFace: '#422817',
      bushMain: 'rgba(16, 122, 56, 0.88)', bushHi: 'rgba(134, 239, 172, 0.52)',
    },
  },
  {
    id: 'MOUNTAIN',
    name: 'Nido del Águila Alpino',
    subtitle: 'Cumbres de granito y pasarelas de roca',
    weather: 'snow',
    weatherColor: 'rgba(203, 213, 225, 0.5)',
    palette: {
      bg: '#0e1118',
      extA: '#475569', extB: '#526075', extDot: '#334155',
      corridorA: '#272b36', corridorB: '#323745', mortar: '#1b1e26',
      roomA: '#1f232d', roomB: '#282d3a', roomAccent: '#343b4c',
      carpetMain: '#7f1d1d', carpetTrim: '#eab308',
      wallTop: '#384052', wallMid: '#4b556b', wallFace: '#1e222d',
      brickBase: '#7f2f29', brickLight: '#9c3b34', brickFace: '#4d1b17',
      bushMain: 'rgba(30, 82, 62, 0.82)', bushHi: 'rgba(148, 197, 172, 0.45)',
    },
  },
  {
    id: 'EARTH',
    name: 'Ciudadela de Tierra y Trincheras',
    subtitle: 'Barro, ceniza y fortificaciones de campaña',
    weather: 'ash',
    weatherColor: 'rgba(251, 146, 60, 0.45)',
    palette: {
      bg: '#14100d',
      extA: '#4a3728', extB: '#594231', extDot: '#36271c',
      corridorA: '#36302c', corridorB: '#453d38', mortar: '#24201d',
      roomA: '#2b2623', roomB: '#36302c', roomAccent: '#453d37',
      carpetMain: '#7c2d12', carpetTrim: '#d97706',
      wallTop: '#4a4542', wallMid: '#5e5854', wallFace: '#292624',
      brickBase: '#853220', brickLight: '#a33e29', brickFace: '#4f1d12',
      bushMain: 'rgba(77, 94, 42, 0.82)', bushHi: 'rgba(163, 179, 98, 0.42)',
    },
  },
  {
    id: 'CASTLE',
    name: 'Castillo Imperial Wolfen-Adler',
    subtitle: 'Bastión gótico nocturno',
    weather: 'ash',
    weatherColor: 'rgba(148, 163, 184, 0.3)',
    palette: {
      bg: '#090d14',
      extA: '#1d3124', extB: '#253f2e', extDot: '#15251b',
      corridorA: '#2b303a', corridorB: '#363c48', mortar: '#22262e',
      roomA: '#252730', roomB: '#2d303b', roomAccent: '#343846',
      carpetMain: '#691922', carpetTrim: '#d4a017',
      wallTop: '#3f4756', wallMid: '#525c6e', wallFace: '#232832',
      brickBase: '#7c2d1f', brickLight: '#9e3b28', brickFace: '#4c1b12',
      bushMain: 'rgba(20, 83, 45, 0.8)', bushHi: 'rgba(34, 197, 94, 0.42)',
    },
  },
];

// ==================== ARMAS Y OBJETOS EQUIPABLES (HASTA 10 SLOTS: TECLAS 1..9, 0) ====================
export const WEAPONS = {
  PISTOL_S: {
    id: 'PISTOL_S', icon: '🔫', name: 'Luger Silenciada', shortName: 'PISTOLA-S', type: 'bullet',
    magSize: 12, reloadFrames: 34, fireDelay: 11, damage: 26, speed: 10, pellets: 1,
    spread: 0.02, pierceShield: false, pierce: 0, wallDamage: 12, noiseRadius: 45,
    tracerColor: '#fef08a', auto: false,
    aimDist: 92, adjustableAim: false,
  },
  MP40: {
    id: 'MP40', icon: '💥', name: 'Subfusil MP-40', shortName: 'MP-40', type: 'bullet',
    magSize: 32, reloadFrames: 48, fireDelay: 6, damage: 19, speed: 10.5, pellets: 1,
    spread: 0.075, pierceShield: false, pierce: 0, wallDamage: 10, noiseRadius: 190,
    tracerColor: '#fde047', auto: true,
    aimDist: 106, adjustableAim: false,
  },
  SHOTGUN: {
    id: 'SHOTGUN', icon: '🔥', name: 'Escopeta de Trinchera', shortName: 'ESCOPETA', type: 'bullet',
    magSize: 6, reloadFrames: 55, fireDelay: 24, damage: 17, speed: 9.5, pellets: 7,
    spread: 0.24, pierceShield: true, pierce: 0, wallDamage: 20, noiseRadius: 235,
    tracerColor: '#fb923c', auto: false,
    aimDist: 68, adjustableAim: false,
  },
  FG42: {
    id: 'FG42', icon: '🎯', name: 'Rifle Pesado FG-42', shortName: 'FG-42 AP', type: 'bullet',
    magSize: 20, reloadFrames: 52, fireDelay: 9, damage: 42, speed: 13.2, pellets: 1,
    spread: 0.018, pierceShield: true, pierce: 0, wallDamage: 34, noiseRadius: 245,
    tracerColor: '#38bdf8', auto: true,
    aimDist: 130, aimMinDist: 52, aimMaxDist: 175, adjustableAim: true,
  },
  KAR98: {
    id: 'KAR98', icon: '🔭', name: 'Kar98k Francotirador', shortName: 'KAR98K', type: 'bullet',
    magSize: 5, reloadFrames: 65, fireDelay: 36, damage: 118, speed: 17.5, pellets: 1,
    spread: 0.003, pierceShield: true, pierce: 2, wallDamage: 48, noiseRadius: 210,
    tracerColor: '#e0f2fe', auto: false,
    aimDist: 165, aimMinDist: 65, aimMaxDist: 235, adjustableAim: true,
  },
  MG42: {
    id: 'MG42', icon: '⚙️', name: 'Ametralladora MG-42', shortName: 'MG-42', type: 'bullet',
    magSize: 75, reloadFrames: 112, fireDelay: 5, damage: 13, speed: 11.5, pellets: 1,
    spread: 0.11, pierceShield: false, pierce: 0, wallDamage: 12, noiseRadius: 290,
    tracerColor: '#f43f5e', auto: true, movePenalty: 0.82,
    aimDist: 135, aimMinDist: 55, aimMaxDist: 185, adjustableAim: true,
  },
  FLAMER: {
    id: 'FLAMER', icon: '🌋', name: 'Lanzallamas Flammenwerfer', shortName: 'LANZALLAMAS', type: 'flame',
    magSize: 90, reloadFrames: 88, fireDelay: 2, damage: 6, speed: 5.0, pellets: 1,
    spread: 0.21, pierceShield: true, pierce: 0, wallDamage: 6, noiseRadius: 140,
    tracerColor: '#f97316', auto: true, life: 26,
    aimDist: 76, adjustableAim: false,
  },
  PANZER: {
    id: 'PANZER', icon: '🚀', name: 'Bazooka Panzerschreck', shortName: 'BAZOOKA', type: 'rocket',
    magSize: 1, reloadFrames: 86, fireDelay: 28, damage: 170, speed: 6.0, pellets: 1,
    spread: 0.01, pierceShield: true, pierce: 0, wallDamage: 220, noiseRadius: 310,
    tracerColor: '#a3e635', auto: false, blastRadius: 76,
    aimDist: 145, aimMinDist: 55, aimMaxDist: 195, adjustableAim: true,
  },
  TESLA_GUN: {
    id: 'TESLA_GUN', icon: '⚡', name: 'Cañón Tesla Experimental', shortName: 'CAÑÓN TESLA', type: 'tesla',
    magSize: 18, reloadFrames: 55, fireDelay: 12, damage: 34, speed: 14, pellets: 1,
    spread: 0.04, pierceShield: true, pierce: 1, wallDamage: 15, noiseRadius: 130,
    tracerColor: '#38bdf8', auto: true,
    aimDist: 114, adjustableAim: false,
  },
};

export const WEAPON_ORDER = [
  'PISTOL_S', 'MP40', 'SHOTGUN', 'FG42', 'KAR98', 'MG42', 'FLAMER', 'PANZER', 'TESLA_GUN',
];

export const GADGETS = {
  C4: { id: 'C4', name: 'Carga C4', shortName: 'C4', icon: '🧨', fuseFrames: 75, radius: 80, damage: 190, aimDist: 54, adjustableAim: false },
  EMP: { id: 'EMP', name: 'Granada PEM', shortName: 'PEM', icon: '⚡', fuseFrames: 42, radius: 118, empFrames: 420, aimDist: 110, aimMinDist: 36, aimMaxDist: 175, adjustableAim: true },
  FRAG: { id: 'FRAG', name: 'Granada Frag', shortName: 'FRAG', icon: '💣', fuseFrames: 52, radius: 86, damage: 130, aimDist: 115, aimMinDist: 36, aimMaxDist: 175, adjustableAim: true },
  SMOKE: { id: 'SMOKE', name: 'Bote de Humo', shortName: 'HUMO', icon: '💨', fuseFrames: 30, radius: 82, durationFrames: 480, aimDist: 105, aimMinDist: 36, aimMaxDist: 175, adjustableAim: true },
  DECOY: { id: 'DECOY', name: 'Pato Señuelo Parlante', shortName: 'PATO', icon: '🦆', fuseFrames: 190, radius: 95, damage: 150, aimDist: 110, aimMinDist: 36, aimMaxDist: 175, adjustableAim: true },
  MED_PEN: { id: 'MED_PEN', name: 'Inyector Médico (+65 HP)', shortName: 'BOTIQUÍN', icon: '💉', instant: true, aimDist: 36, adjustableAim: false },
  ARMOR_PLATE: { id: 'ARMOR_PLATE', name: 'Placa de Blindaje (+50 Escudo)', shortName: 'PLACA', icon: '🛡️', instant: true, aimDist: 36, adjustableAim: false },
};

export const GADGET_ORDER = ['C4', 'EMP', 'FRAG', 'SMOKE', 'DECOY', 'MED_PEN', 'ARMOR_PLATE'];

// ==================== 10 HABILIDADES ESPECIALES (PERKS) ====================
export const ABILITIES = {
  GHOST_BOOTS: { id: 'GHOST_BOOTS', icon: '🥾', name: 'Botas de Terciopelo', desc: 'Correr no hace ruido y -25% detección visual', color: '#34d399' },
  CHAMELEON_CLOAK: { id: 'CHAMELEON_CLOAK', icon: '🧥', name: 'Capa Camaleón', desc: 'Camuflaje óptico al quedarte quieto 1s', color: '#2dd4bf' },
  VAMPIRIC_SERUM: { id: 'VAMPIRIC_SERUM', icon: '🩸', name: 'Suero Vampírico', desc: '+9 Salud por cada enemigo eliminado', color: '#fb7185' },
  TESLA_DASH: { id: 'TESLA_DASH', icon: '⚡', name: 'Dash Tesla PEM', desc: 'El Dash paraliza cámaras y enemigos cercanos', color: '#38bdf8' },
  KINETIC_SHIELD: { id: 'KINETIC_SHIELD', icon: '🛡️', name: 'Escudo Cinético', desc: 'Regenera automáticamente el blindaje', color: '#60a5fa' },
  INCENDIARY_ROUNDS: { id: 'INCENDIARY_ROUNDS', icon: '🔥', name: 'Munición Incendiaria', desc: 'Tus balas queman a los enemigos', color: '#f97316' },
  PIERCING_OPTICS: { id: 'PIERCING_OPTICS', icon: '🎯', name: 'Visor Perforante', desc: 'Tus balas atraviesan +1 enemigo e ignoran escudos', color: '#e879f9' },
  CHRONO_REFLEX: { id: 'CHRONO_REFLEX', icon: '⏱️', name: 'Reflejos Cronos', desc: '-45% cooldown de Dash y recarga 35% más rápida', color: '#fde047' },
  SCAVENGER_MAGNET: { id: 'SCAVENGER_MAGNET', icon: '🧲', name: 'Imán Táctico', desc: 'Atrae botín a distancia y +1 objeto extra en cofres', color: '#a3e635' },
  SABOTEUR_KIT: { id: 'SABOTEUR_KIT', icon: '🔧', name: 'Kit Saboteador', desc: 'Sabotear radios/cuadros cura +25 y da +1 objeto', color: '#fbbf24' },
};

export const ABILITY_KEYS = Object.keys(ABILITIES);

// ==================== MOBILIARIO Y OBJETOS INTERACTIVOS ====================
export const PROP_TYPES = {
  WARDROBE: { id: 'WARDROBE', prompt: '[E] ESCONDERSE EN ARMARIO', destructible: true, hp: 65, blocksMove: false },
  DESK: { id: 'DESK', prompt: '[E] REGISTRAR ESCRITORIO', destructible: true, hp: 55, blocksMove: true },
  RADIO: { id: 'RADIO', prompt: '[E] SABOTEAR RADIO (APAGA ALARMA)', destructible: true, hp: 50, blocksMove: true },
  BREAKER: { id: 'BREAKER', prompt: '[E] CORTAR LUZ (APAGA CÁMARAS)', destructible: false, hp: 999, blocksMove: false },
  PLANT: { id: 'PLANT', prompt: '[E] BUSCAR EN MACETA', destructible: true, hp: 25, blocksMove: false },
  FERN: { id: 'FERN', prompt: '[E] REGISTRAR HELECHO', destructible: true, hp: 22, blocksMove: false },
  CYPRESS: { id: 'CYPRESS', prompt: '', destructible: true, hp: 35, blocksMove: true },
  FOUNTAIN: { id: 'FOUNTAIN', prompt: '[E] BEBER DE LA FUENTE (+STAMINA)', destructible: false, hp: 999, blocksMove: true },
  CHAIR: { id: 'CHAIR', prompt: '', destructible: true, hp: 20, blocksMove: false },
  TABLE: { id: 'TABLE', prompt: '', destructible: true, hp: 50, blocksMove: true },
  BUNK: { id: 'BUNK', prompt: '[E] REVISAR LITERA', destructible: true, hp: 60, blocksMove: true },
  STATUE: { id: 'STATUE', prompt: '[E] INSPECCIONAR ESTATUA', destructible: true, hp: 110, blocksMove: true },
  ARCHIVE: { id: 'ARCHIVE', prompt: '[E] REGISTRAR ARCHIVADOR', destructible: true, hp: 48, blocksMove: true, dropOnBreak: 'AMMO' },
  CLOCK: { id: 'CLOCK', prompt: '[E] REVISAR RELOJ ANTIGUO', destructible: true, hp: 32, blocksMove: true, dropOnBreak: 'GADGET' },
  ARMOR_RACK: { id: 'ARMOR_RACK', prompt: '[E] EQUIPAR BLINDAJE', destructible: true, hp: 55, blocksMove: true, dropOnBreak: 'ARMOR' },
  COMPUTER: { id: 'COMPUTER', prompt: '[E] HACKEAR TERMINAL', destructible: true, hp: 40, blocksMove: true, dropOnBreak: 'AMMO' },
  AMMO_PALLET: { id: 'AMMO_PALLET', prompt: '[E] RECOGER MUNICIÓN', destructible: true, hp: 35, blocksMove: true, dropOnBreak: 'AMMO' },
  MED_CABINET: { id: 'MED_CABINET', prompt: '[E] ABRIR BOTIQUÍN', destructible: true, hp: 30, blocksMove: false, dropOnBreak: 'HEALTH' },
  TORCH: { id: 'TORCH', prompt: '', destructible: true, hp: 18, blocksMove: false },
  OIL_DRUM: { id: 'OIL_DRUM', prompt: '', destructible: true, hp: 22, blocksMove: true, explosive: true },
};

// ==================== COFRES Y ARMARIOS DE ARMAS ====================
export const LOOT_TYPES = {
  LOCKER_MP40: { kind: 'locker', label: 'ARMARIO: Subfusil MP-40', weapon: 'MP40', color: '#38bdf8', minDepth: 1, weight: 3 },
  LOCKER_SHOTGUN: { kind: 'locker', label: 'ARMARIO: Escopeta Trinchera', weapon: 'SHOTGUN', color: '#fb923c', minDepth: 1, weight: 3 },
  LOCKER_FG42: { kind: 'locker', label: 'ARMARIO: Rifle FG-42 AP', weapon: 'FG42', color: '#a855f7', minDepth: 1, weight: 2.2 },
  LOCKER_KAR98: { kind: 'locker', label: 'ARMARIO: Kar98k Francotirador', weapon: 'KAR98', color: '#e0f2fe', minDepth: 1, weight: 2 },
  LOCKER_FLAMER: { kind: 'locker', label: 'ARMARIO: Lanzallamas', weapon: 'FLAMER', color: '#f97316', minDepth: 1, weight: 1.9 },
  LOCKER_TESLA: { kind: 'locker', label: 'ARMARIO SECRETO: Cañón Tesla', weapon: 'TESLA_GUN', color: '#38bdf8', minDepth: 2, weight: 1.8 },
  LOCKER_MG42: { kind: 'locker', label: 'ARMARIO PESADO: MG-42', weapon: 'MG42', color: '#f43f5e', minDepth: 2, weight: 1.6 },
  LOCKER_PANZER: { kind: 'locker', label: 'ARMARIO PESADO: Bazooka', weapon: 'PANZER', color: '#a3e635', minDepth: 2, weight: 1.6 },
  CHEST_SKILL: { kind: 'relic', label: 'CÁPSULA: ¡Nueva Habilidad!', effect: 'ability', color: '#e879f9', minDepth: 1, weight: 4.5 },
  CHEST_DUCK: { kind: 'chest', label: 'COFRE: +2 Patos Señuelo Explosivos 🦆', effect: 'duck', color: '#fde047', minDepth: 1, weight: 2.6 },
  CHEST_MEDPEN: { kind: 'chest', label: 'COFRE: +2 Inyectores Médicos 💉', effect: 'medpen', color: '#34d399', minDepth: 1, weight: 2.5 },
  CHEST_ARMOR: { kind: 'chest', label: 'COFRE: Blindaje (+60)', effect: 'armor', color: '#60a5fa', minDepth: 1, weight: 2.5 },
  CHEST_ADRENALINE: { kind: 'chest', label: 'COFRE: Adrenalina (+Velocidad)', effect: 'adrenaline', color: '#4ade80', minDepth: 1, weight: 2 },
  CHEST_OVERCHARGE: { kind: 'chest', label: 'COFRE: Munición (+25% Daño)', effect: 'damage', color: '#facc15', minDepth: 1, weight: 2 },
  CHEST_ORDNANCE: { kind: 'chest', label: 'COFRE: Pack Explosivos y Gadgets', effect: 'ordnance', color: '#f87171', minDepth: 1, weight: 2.8 },
  CHEST_VITALITY: { kind: 'chest', label: 'COFRE: Ración Élite (+25 Salud Máx)', effect: 'vitality', color: '#fb7185', minDepth: 1, weight: 1.8 },
};

export const PICKUP_TYPES = {
  HEALTH: { label: '+40 SALUD', color: '#ef4444', glyph: '+' },
  ARMOR: { label: '+40 ESCUDO', color: '#60a5fa', glyph: 'A' },
  AMMO: { label: 'MUNICIÓN LLENA', color: '#facc15', glyph: 'M' },
  GADGET: { label: '+1 OBJETO', color: '#f97316', glyph: 'G' },
  KEYCARD: { label: 'TARJETA DE ACCESO', color: '#22d3ee', glyph: 'K' },
  SKILL: { label: '¡HABILIDAD TÁCTICA!', color: '#e879f9', glyph: '★' },
};

// ==================== 21 TIPOS DE ENEMIGOS Y CÁMARAS ====================
export const ENEMY_KIND = {
  CAMERA: 'CAMERA',
  CAM_360: 'CAM_360',
  CAM_ROT360: 'CAM_ROT360',
  CAM_RAIL_H: 'CAM_RAIL_H',
  CAM_RAIL_V: 'CAM_RAIL_V',
  LASER: 'LASER',
  TURRET: 'TURRET',
  GUARD_TURRET: 'GUARD_TURRET',
  TESLA_TURRET: 'TESLA_TURRET',
  FLAME_TURRET: 'FLAME_TURRET',
  MISSILE_TURRET: 'MISSILE_TURRET',
  WATCHTOWER: 'WATCHTOWER',
  MG_NEST: 'MG_NEST',
  DRONE: 'DRONE',
  FLAME_DRONE: 'FLAME_DRONE',
  TESLA_DRONE: 'TESLA_DRONE',
  KAMIKAZE_DRONE: 'KAMIKAZE_DRONE',
  PATROL: 'PATROL',
  OFFICER: 'OFFICER',
  DOG: 'DOG',
  ARMORED_DOG: 'ARMORED_DOG',
  CYBER_DOG: 'CYBER_DOG',
  BOSS: 'BOSS',
  FLAMER: 'FLAMER',
  BAZOOKA: 'BAZOOKA',
  SNIPER: 'SNIPER',
  GRENADIER: 'GRENADIER',
  ELITE: 'ELITE',
  HEAVY: 'HEAVY',
  // --- 6 NUEVAS CLASES CON ARMAS Y HABILIDADES ÚNICAS ---
  MEDIC: 'MEDIC',           // Cura a soldados heridos cercanos y lanza humo
  CHEMIST: 'CHEMIST',       // Lanza frascos de gas tóxico venenoso
  TESLA_TROOPER: 'TESLA_TROOPER', // Dispara rayos eléctricos que ralentizan y quitan stamina
  MORTAR: 'MORTAR',         // Dispara morteros por encima de muros con diana de aviso
  ASSASSIN: 'ASSASSIN',     // Comando sombra veloz con esquiva dash y ráfaga silenciada
  ENGINEER: 'ENGINEER',     // Despliega mini-drones y repara cámaras/torretas con PEM
};

export const CAMERA_KINDS = new Set([
  ENEMY_KIND.CAMERA,
  ENEMY_KIND.CAM_360,
  ENEMY_KIND.CAM_ROT360,
  ENEMY_KIND.CAM_RAIL_H,
  ENEMY_KIND.CAM_RAIL_V,
]);

const TAU = Math.PI * 2;

export const ENEMY_DEFS = {
  CAMERA: { name: 'Cámara Cono', hp: 45, radius: 8, mech: true, empable: true, stationary: true, fov: 0.72, viewRange: 185, minDepth: 1, weight: 0 },
  CAM_360: { name: 'Cámara Domo 360°', hp: 55, radius: 9, mech: true, empable: true, stationary: true, fov: TAU, viewRange: 112, minDepth: 1, weight: 0 },
  CAM_ROT360: { name: 'Cámara Faro 360°', hp: 50, radius: 9, mech: true, empable: true, stationary: true, fov: 0.62, viewRange: 195, minDepth: 1, weight: 0 },
  CAM_RAIL_H: { name: 'Cámara Raíl H', hp: 55, radius: 8, mech: true, empable: true, stationary: true, fov: 0.68, viewRange: 175, minDepth: 1, weight: 0 },
  CAM_RAIL_V: { name: 'Cámara Raíl V', hp: 55, radius: 8, mech: true, empable: true, stationary: true, fov: 0.68, viewRange: 175, minDepth: 1, weight: 0 },
  LASER: { name: 'Barrera Láser', hp: 35, radius: 7, mech: true, empable: true, stationary: true, fov: 0, viewRange: 0, minDepth: 1, weight: 0 },
  TURRET: { name: 'Torreta Automática', hp: 155, radius: 14, mech: true, empable: true, stationary: true, armored: 0.35, fov: 0.72, viewRange: 195, minDepth: 2, weight: 0.9 },
  GUARD_TURRET: { name: 'Torreta con Guardia', hp: 140, radius: 14, mech: false, empable: false, stationary: true, armored: 0.25, fov: 0.85, viewRange: 210, minDepth: 1, weight: 1.0 },
  TESLA_TURRET: { name: 'Torreta Tesla', hp: 150, radius: 13, mech: true, empable: true, stationary: true, armored: 0.3, fov: 0.78, viewRange: 175, minDepth: 2, weight: 0.8 },
  FLAME_TURRET: { name: 'Torreta Lanzallamas', hp: 165, radius: 14, mech: true, empable: true, stationary: true, armored: 0.35, fov: 0.68, viewRange: 130, minDepth: 2, weight: 0.8 },
  MISSILE_TURRET: { name: 'Torre Misiles Dirigidos', hp: 190, radius: 15, mech: true, empable: true, stationary: true, armored: 0.4, fov: 0.95, viewRange: 250, minDepth: 3, weight: 0.7 },
  WATCHTOWER: { name: 'Torre de Vigilancia', hp: 230, radius: 16, stationary: true, armored: 0.42, fov: 0.55, viewRange: 270, minDepth: 1, weight: 0.8 },
  MG_NEST: { name: 'Nido MG-42', hp: 145, radius: 13, stationary: true, fov: 1.05, viewRange: 220, minDepth: 2, weight: 0.9 },
  DRONE: { name: 'Kugel-Dron', hp: 38, radius: 9, mech: true, empable: true, fov: TAU, viewRange: 135, speed: 1.85, minDepth: 1, weight: 1.1 },
  FLAME_DRONE: { name: 'Dron Pirómano', hp: 46, radius: 9, mech: true, empable: true, fov: TAU, viewRange: 140, speed: 2.0, minDepth: 2, weight: 0.9 },
  TESLA_DRONE: { name: 'Dron Tesla', hp: 50, radius: 9, mech: true, empable: true, fov: TAU, viewRange: 155, speed: 1.75, minDepth: 2, weight: 0.9 },
  KAMIKAZE_DRONE: { name: 'Dron Bomba', hp: 32, radius: 9, mech: true, empable: true, fov: TAU, viewRange: 160, speed: 2.45, minDepth: 3, weight: 0.8 },
  PATROL: { name: 'Fusilero', hp: 60, radius: 10, fov: 0.95, viewRange: 170, speed: 1.15, alertSpeed: 1.55, minDepth: 1, weight: 3.8 },
  OFFICER: { name: 'Oficial', hp: 72, radius: 10, fov: 1.0, viewRange: 180, speed: 1.05, alertSpeed: 1.45, minDepth: 1, weight: 1.2 },
  DOG: { name: 'Perro Guardián', hp: 42, radius: 8, fov: TAU, viewRange: 108, speed: 1.65, alertSpeed: 3.3, minDepth: 1, weight: 1.8 },
  ARMORED_DOG: { name: 'Mastín Blindado', hp: 92, radius: 9, armored: 0.4, fov: TAU, viewRange: 118, speed: 1.4, alertSpeed: 2.75, minDepth: 2, weight: 1.1 },
  CYBER_DOG: { name: 'Sabueso Tesla', hp: 64, radius: 9, mech: true, empable: true, fov: TAU, viewRange: 135, speed: 1.8, alertSpeed: 3.4, minDepth: 3, weight: 1.0 },
  BOSS: { name: 'Comandante del Sanctum', hp: 420, radius: 14, armored: 0.28, fov: 1.25, viewRange: 245, speed: 1.15, alertSpeed: 1.95, minDepth: 1, weight: 0 },
  MEDIC: { name: 'Médico de Campo', hp: 68, radius: 10, fov: 0.95, viewRange: 175, speed: 1.25, alertSpeed: 1.7, minDepth: 1, weight: 1.3 },
  CHEMIST: { name: 'Químico Tóxico', hp: 85, radius: 10, fov: 0.9, viewRange: 175, speed: 1.0, alertSpeed: 1.35, minDepth: 1, weight: 1.3 },
  FLAMER: { name: 'Lanzallamas', hp: 115, radius: 11, fov: 0.9, viewRange: 148, speed: 0.98, alertSpeed: 1.35, minDepth: 1, weight: 1.3 },
  BAZOOKA: { name: 'Soldado Bazooka', hp: 82, radius: 10, fov: 0.9, viewRange: 220, speed: 0.92, alertSpeed: 1.15, minDepth: 2, weight: 1.2 },
  SNIPER: { name: 'Francotirador', hp: 56, radius: 10, fov: 0.38, viewRange: 315, speed: 0.65, alertSpeed: 0.85, minDepth: 1, weight: 1.0 },
  GRENADIER: { name: 'Granadero', hp: 74, radius: 10, fov: 0.95, viewRange: 185, speed: 1.05, alertSpeed: 1.35, minDepth: 2, weight: 1.1 },
  TESLA_TROOPER: { name: 'Soldado Tesla', hp: 105, radius: 11, armored: 0.25, fov: 0.95, viewRange: 175, speed: 1.05, alertSpeed: 1.45, minDepth: 2, weight: 1.2 },
  MORTAR: { name: 'Artillero Mortero', hp: 78, radius: 11, fov: 0.95, viewRange: 250, speed: 0.8, alertSpeed: 0.95, minDepth: 2, weight: 1.0 },
  ASSASSIN: { name: 'Cazador Sombra', hp: 75, radius: 9, fov: 1.15, viewRange: 195, speed: 1.5, alertSpeed: 2.35, minDepth: 2, weight: 1.2 },
  ENGINEER: { name: 'Ingeniero de Drones', hp: 80, radius: 10, fov: 0.95, viewRange: 180, speed: 1.1, alertSpeed: 1.4, minDepth: 2, weight: 1.1 },
  ELITE: { name: 'Tropa de Asalto', hp: 120, radius: 10, armored: 0.35, fov: 1.0, viewRange: 195, speed: 1.25, alertSpeed: 1.85, minDepth: 3, weight: 1.3 },
  HEAVY: { name: 'Escudero Pesado', hp: 145, radius: 11, shield: true, fov: 1.0, viewRange: 180, speed: 0.9, alertSpeed: 1.15, minDepth: 2, weight: 1.1 },
};

export const BOSS_VARIANTS = [
  { id: 'BLITZ', title: 'Kommandant Blitz', weapon: 'smg', move: 'dash', color: '#facc15', phase: 'DASH_BURST', desc: 'Ráfagas MP-40 + Dash táctico' },
  { id: 'PYRO', title: 'Barón Ignis', weapon: 'flame', move: 'advance', color: '#f97316', phase: 'FIRE_RING', desc: 'Lanzallamas pesado + Anillo ígneo' },
  { id: 'ROCKET', title: 'General Panzerfaust', weapon: 'homing', move: 'strafe', color: '#a3e635', phase: 'SHIELD_FRONT', desc: 'Mísiles dirigidos + Escudo frontal' },
  { id: 'TESLA', title: 'Doktor Volt', weapon: 'tesla', move: 'dash', color: '#38bdf8', phase: 'EMP_PULSE', desc: 'Cañón Tesla + Descarga paralizante' },
  { id: 'SNIPER', title: 'Fantasma K98', weapon: 'sniper', move: 'kite', color: '#e2e8f0', phase: 'CLOAK_SNIPE', desc: 'Rifle perforante + Camuflaje' },
  { id: 'CHEMIST', title: 'Alquimista Tóxico', weapon: 'gas', move: 'strafe', color: '#84cc16', phase: 'ACID_BARRAGE', desc: 'Bombas de gas + Bombardeo mortero' },
  { id: 'SUMMONER', title: 'Ingeniero Supremo', weapon: 'drone', move: 'kite', color: '#f59e0b', phase: 'SUMMON_DRONES', desc: 'Despliega drons + Ráfaga pesada' },
  { id: 'SUPREME', title: 'Mariscal Wolfen-Adler', weapon: 'supreme', move: 'dash', color: '#ef4444', phase: 'SUPREME_PHASE', desc: 'Escudo frontal + Drons + Bombardeo' },
];

export const OBJECTIVE_TYPES = {
  RADIO_ANTENNA: { id: 'RADIO_ANTENNA', name: 'Antena de Radio', icon: '📡', hp: 70, bonusText: '+1 Habilidad y +25 Escudo' },
  PRISONER: { id: 'PRISONER', name: 'Prisionero Aliado', icon: '🧑‍✈️', bonusText: '+35 Salud y +Munición' },
  SECRET_DOCS: { id: 'SECRET_DOCS', name: 'Planos Secretos', icon: '🗂️', bonusText: '+2 Gadgets y +1 Tarjeta' },
};

export const RACE_SHOP_ITEMS = [
  { id: 'MP40', kind: 'weapon', label: '💥 MP-40', cost: 120 },
  { id: 'SHOTGUN', kind: 'weapon', label: '🔥 Escopeta', cost: 150 },
  { id: 'FG42', kind: 'weapon', label: '🎯 FG-42', cost: 200 },
  { id: 'PANZER', kind: 'weapon', label: '🚀 Bazooka', cost: 260 },
  { id: 'TESLA_GUN', kind: 'weapon', label: '⚡ Tesla', cost: 240 },
  { id: 'ARMOR_50', kind: 'perk', label: '🛡️ +2 Placas Escudo', cost: 90 },
  { id: 'FRAG_2', kind: 'gadget', label: '💣 +2 Frag', cost: 80 },
  { id: 'MED_1', kind: 'gadget', label: '💉 +1 Botiquín', cost: 85 },
];

export const META_MILESTONES = [
  { depth: 5, id: 'VETERAN_ARMOR', label: 'Nivel 5: +15 Escudo inicial' },
  { depth: 10, id: 'SPEC_OPS_C4', label: 'Nivel 10: +1 C4 y +1 PEM iniciales' },
  { depth: 20, id: 'MARSHAL_SLAYER', label: 'Nivel 20: +15% Daño permanente' },
];

export const WEAPON_UPGRADES = [
  { id: 'SUPPRESS_MP40', label: '🔇 Silenciar MP-40', desc: 'Reduce ruido de MP-40 a 48px', cost: 1 },
  { id: 'EXTENDED_MAG', label: '📦 +35% Cargadores', desc: 'Aumenta tamaño de cargador', cost: 1 },
  { id: 'FAST_RELOAD', label: '⚡ +30% Recarga', desc: 'Recarga más veloz en todas armas', cost: 1 },
  { id: 'AP_ROUNDS', label: '🎯 +20% Daño', desc: 'Aumenta el daño balístico', cost: 1 },
];

export const COMBATANT_KINDS = new Set([
  'PATROL', 'OFFICER', 'DOG', 'ARMORED_DOG', 'CYBER_DOG', 'FLAMER', 'BAZOOKA', 'SNIPER', 'GRENADIER',
  'ELITE', 'HEAVY', 'DRONE', 'FLAME_DRONE', 'TESLA_DRONE', 'KAMIKAZE_DRONE',
  'MEDIC', 'CHEMIST', 'TESLA_TROOPER', 'MORTAR', 'ASSASSIN', 'ENGINEER', 'BOSS',
]);

// ==================== SKINS PERSONALIZADAS DE OPERATIVO ====================
export const OPERATIVE_SKINS = {
  COMMANDO: {
    id: 'COMMANDO', name: 'Boina Verde', badge: '🟢',
    coat: '#4ade80', trim: '#166534', helmet: '#14532d', visor: '#fcd34d',
  },
  WINTER: {
    id: 'WINTER', name: 'Fantasma Ártico', badge: '❄️',
    coat: '#e2e8f0', trim: '#94a3b8', helmet: '#cbd5e1', visor: '#38bdf8',
  },
  DESERT: {
    id: 'DESERT', name: 'Escorpión Arena', badge: '🏜️',
    coat: '#eab308', trim: '#a16207', helmet: '#ca8a04', visor: '#78350f',
  },
  NIGHT_OPS: {
    id: 'NIGHT_OPS', name: 'Sombra Nocturna', badge: '🕶️',
    coat: '#1e293b', trim: '#475569', helmet: '#09090b', visor: '#4ade80',
  },
  MEDIC_SPEC: {
    id: 'MEDIC_SPEC', name: 'Médico Táctico', badge: '➕',
    coat: '#cbd5e1', trim: '#ef4444', helmet: '#f8fafc', visor: '#fcd34d',
  },
  PARATROOPER: {
    id: 'PARATROOPER', name: 'Paracaidista 101', badge: '🪂',
    coat: '#84cc16', trim: '#3f6212', helmet: '#4d7c0f', visor: '#fb923c',
  },
  CRIMSON: {
    id: 'CRIMSON', name: 'Saboteador Carmesí', badge: '🔥',
    coat: '#dc2626', trim: '#facc15', helmet: '#7f1d1d', visor: '#fef08a',
  },
  CYBER: {
    id: 'CYBER', name: 'Agente Tesla', badge: '⚡',
    coat: '#0284c7', trim: '#38bdf8', helmet: '#0f172a', visor: '#67e8f9',
  },
};

export const SKIN_ORDER = Object.keys(OPERATIVE_SKINS);

export const DEFAULT_SETTINGS = {
  controlScheme: 'arrows_wasd_circle', // 'arrows_wasd_circle' | 'wasd_mouse'
  aimSpeed: 1.0,                       // 0.65 .. 1.6
  goreLevel: 'normal',                 // 'off' | 'normal' | 'carnage'
  difficulty: 'soldier',               // 'recruit' | 'soldier' | 'veteran' | 'nightmare'
  weatherEnabled: true,
  screenShake: true,
  banterFrequency: 'normal',           // 'off' | 'normal' | 'chatty'
  sfxVolume: 1.0,                      // 0 | 0.5 | 1.0
  musicEnabled: true,                  // Música táctica adaptativa WebAudio
  extractionMode: true,                // Cuenta atrás de extracción tras destruir el Águila (niveles >= 4)
  ghostMutator: false,                 // Reto: 1 alarma = derrota
  darknessMutator: false,              // Reto: Oscuridad total (solo linterna)
  performanceMode: false,              // Modo ligero/fluido gráfico
};

export const GAME_MODE = {
  CAMPAIGN: 'CAMPAIGN',
  EAGLE_RACE: 'EAGLE_RACE',
  DEATHMATCH: 'DEATHMATCH',
};

export const CAMPAIGN_MISSIONS = {
  DESTROY_EAGLE: { id: 'DESTROY_EAGLE', hudLabel: '🦅 NÚCLEO', title: 'Destruir el Núcleo del Águila' },
  SABOTAGE_GENERATORS: { id: 'SABOTAGE_GENERATORS', hudLabel: '⚡ REACTOR', title: 'Sabotear los 3 Generadores' },
  ASSASSINATE_COMMAND: { id: 'ASSASSINATE_COMMAND', hudLabel: '🎯 MANDOS', title: 'Eliminar al Alto Mando' },
  STEAL_ENIGMA: { id: 'STEAL_ENIGMA', hudLabel: '📟 ENIGMA', title: 'Robar la Máquina Enigma' },
};

export const DIFFICULTY_PROFILES = {
  recruit: { label: 'Recluta', hpMult: 0.75, dmgMult: 0.75, suspMult: 0.78 },
  soldier: { label: 'Soldado', hpMult: 1.0, dmgMult: 1.0, suspMult: 1.0 },
  veteran: { label: 'Veterano', hpMult: 1.32, dmgMult: 1.28, suspMult: 1.22 },
  nightmare: { label: 'Pesadilla Wolfenstein', hpMult: 1.68, dmgMult: 1.6, suspMult: 1.45 },
};

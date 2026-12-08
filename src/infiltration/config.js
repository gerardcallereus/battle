// Configuració central d'"OPERACIÓ ÀGUILA DE FERRO" — Laberints, Biomes, Mobiliari i Habilitats

export const VIEW_W = 640;
export const VIEW_H = 400;
export const TILE_SIZE = 32;

export const CELL = {
  GRASS: 0,       // Sòl exterior del bioma (neu, sorra, jungla, bosc, roca, fang...)
  STONE_FLOOR: 1, // Passadissos empedrats del castell
  CASTLE_FLOOR: 2,// Sòl interior d'habitacions
  RED_CARPET: 3,  // Catifa d'honor / sala principal
  BUSH: 4,        // Vegetació alta del bioma (arbust, falguera, pi nevat, cactus/palmera) -> camufla
  LOW_COVER: 5,   // Sacs terrers / mobiliari baix: bloqueja pas, visió passa, drons volen per sobre
  CRATE: 6,       // Caixa destructible
  BRICK: 7,       // Mur destructible (maó / tova / pedra esquerdada)
  STEEL: 8,       // Mur mestre indestructible del castell
  EAGLE_CORE: 9,  // Nucli de l'Àguila
  RUBBLE: 10,     // Runa transitable
  DOOR: 11,       // Porta blindada de sector (tancada)
  DOOR_OPEN: 12,  // Porta oberta
  BARREL: 13,     // Barril explosiu
  BOOKSHELF: 14,  // Prestatgeria alta (opaca, destructible amb foc intens)
};

export const FLOOR_CELLS = new Set([
  CELL.GRASS,
  CELL.STONE_FLOOR,
  CELL.CASTLE_FLOOR,
  CELL.RED_CARPET,
  CELL.RUBBLE,
]);

export const ALERT_STATE = {
  HIDDEN: 'HIDDEN',
  SUSPICIOUS: 'SUSPICIOUS',
  ALARM: 'ALARM',
};

// ==================== 7 BIOMES D'INCURSIÓ ====================
export const BIOMES = [
  {
    id: 'FOREST',
    name: 'Castell del Bosc Negre',
    subtitle: 'Bosc frondós i pedra molsosa',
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
    name: 'Fortalesa Glacial Àrtica',
    subtitle: 'Neu perpètua i búnquers gelats',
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
    name: 'Alcàsser de les Dunes',
    subtitle: 'Desert àrid i murs de gres',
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
    name: 'Templo-Búnquer de la Selva',
    subtitle: 'Jungla densa i ruïnes tropicals',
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
    name: "Niu de l'Àguila Alpí",
    subtitle: 'Cims de granit i passarel·les de roca',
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
    name: 'Ciutadella de Terra i Trinxeres',
    subtitle: 'Fang, cendra i fortificacions de campanya',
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
    name: 'Castell Imperial Wolfen-Adler',
    subtitle: 'Bastió gòtic nocturn',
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

// ==================== ARMES ====================
export const WEAPONS = {
  PISTOL_S: {
    id: 'PISTOL_S', name: 'Luger Silenciada', shortName: 'PISTOLA-S', type: 'bullet',
    magSize: 12, reloadFrames: 36, fireDelay: 12, damage: 25, speed: 9.8, pellets: 1,
    spread: 0.025, pierceShield: false, pierce: 0, wallDamage: 12, noiseRadius: 46,
    tracerColor: '#fef08a', auto: false,
  },
  MP40: {
    id: 'MP40', name: 'Subfusell MP-40', shortName: 'MP-40', type: 'bullet',
    magSize: 32, reloadFrames: 50, fireDelay: 6, damage: 18, speed: 10.2, pellets: 1,
    spread: 0.08, pierceShield: false, pierce: 0, wallDamage: 10, noiseRadius: 190,
    tracerColor: '#fde047', auto: true,
  },
  SHOTGUN: {
    id: 'SHOTGUN', name: 'Escopeta de Trinxera', shortName: 'ESCOPETA', type: 'bullet',
    magSize: 6, reloadFrames: 58, fireDelay: 25, damage: 16, speed: 9.4, pellets: 7,
    spread: 0.25, pierceShield: true, pierce: 0, wallDamage: 20, noiseRadius: 235,
    tracerColor: '#fb923c', auto: false,
  },
  FG42: {
    id: 'FG42', name: 'Fusell Pesant FG-42', shortName: 'FG-42 AP', type: 'bullet',
    magSize: 20, reloadFrames: 55, fireDelay: 10, damage: 40, speed: 13, pellets: 1,
    spread: 0.02, pierceShield: true, pierce: 0, wallDamage: 34, noiseRadius: 245,
    tracerColor: '#38bdf8', auto: true,
  },
  KAR98: {
    id: 'KAR98', name: 'Kar98k amb Mira', shortName: 'KAR98K', type: 'bullet',
    magSize: 5, reloadFrames: 68, fireDelay: 38, damage: 115, speed: 17, pellets: 1,
    spread: 0.004, pierceShield: true, pierce: 2, wallDamage: 48, noiseRadius: 210,
    tracerColor: '#e0f2fe', auto: false,
  },
  MG42: {
    id: 'MG42', name: 'Metralladora MG-42', shortName: 'MG-42', type: 'bullet',
    magSize: 75, reloadFrames: 110, fireDelay: 4, damage: 19, speed: 11.5, pellets: 1,
    spread: 0.11, pierceShield: false, pierce: 0, wallDamage: 15, noiseRadius: 290,
    tracerColor: '#f43f5e', auto: true,
  },
  FLAMER: {
    id: 'FLAMER', name: 'Llançaflames Flammenwerfer', shortName: 'LLANÇAFLAMES', type: 'flame',
    magSize: 90, reloadFrames: 90, fireDelay: 2, damage: 6, speed: 4.9, pellets: 1,
    spread: 0.22, pierceShield: true, pierce: 0, wallDamage: 6, noiseRadius: 140,
    tracerColor: '#f97316', auto: true, life: 26,
  },
  PANZER: {
    id: 'PANZER', name: 'Bazooka Panzerschreck', shortName: 'BAZOOKA', type: 'rocket',
    magSize: 1, reloadFrames: 90, fireDelay: 30, damage: 165, speed: 5.8, pellets: 1,
    spread: 0.01, pierceShield: true, pierce: 0, wallDamage: 210, noiseRadius: 310,
    tracerColor: '#a3e635', auto: false, blastRadius: 74,
  },
};

export const WEAPON_ORDER = ['PISTOL_S', 'MP40', 'SHOTGUN', 'FG42', 'KAR98', 'MG42', 'FLAMER', 'PANZER'];

export const GADGETS = {
  C4: { id: 'C4', name: 'Càrrega C4', icon: '🧨', fuseFrames: 75, radius: 80, damage: 190 },
  EMP: { id: 'EMP', name: 'Granada PEM', icon: '⚡', fuseFrames: 42, radius: 118, empFrames: 420 },
  FRAG: { id: 'FRAG', name: 'Granada Frag', icon: '💣', fuseFrames: 52, radius: 86, damage: 125 },
  SMOKE: { id: 'SMOKE', name: 'Granada de Fum', icon: '💨', fuseFrames: 30, radius: 80, durationFrames: 480 },
};

export const GADGET_ORDER = ['C4', 'EMP', 'FRAG', 'SMOKE'];

// ==================== 10 HABILITATS ESPECIALS (PERKS) ====================
export const ABILITIES = {
  GHOST_BOOTS: {
    id: 'GHOST_BOOTS',
    icon: '🥾',
    name: 'Botes de Vellut',
    desc: 'Córrer no fa soroll i -25% detecció visual',
    color: '#34d399',
  },
  CHAMELEON_CLOAK: {
    id: 'CHAMELEON_CLOAK',
    icon: '🧥',
    name: 'Capa Camaleó',
    desc: 'Camuflatge òptic en quedar-te quiet 1s',
    color: '#2dd4bf',
  },
  VAMPIRIC_SERUM: {
    id: 'VAMPIRIC_SERUM',
    icon: '🩸',
    name: 'Sèrum Vampíric',
    desc: 'Recuperes +9 Salut per cada enemic abatut',
    color: '#fb7185',
  },
  TESLA_DASH: {
    id: 'TESLA_DASH',
    icon: '⚡',
    name: 'Dash Tesla PEM',
    desc: 'El Dash emet un pols PEM que paralitza càmeres i enemics propers',
    color: '#38bdf8',
  },
  KINETIC_SHIELD: {
    id: 'KINETIC_SHIELD',
    icon: '🛡️',
    name: 'Escut Cinètic',
    desc: 'Regenera automàticament el blindatge amb el temps',
    color: '#60a5fa',
  },
  INCENDIARY_ROUNDS: {
    id: 'INCENDIARY_ROUNDS',
    icon: '🔥',
    name: 'Munició Incendiària',
    desc: 'Els trets cremen els enemics causant dany continu',
    color: '#f97316',
  },
  PIERCING_OPTICS: {
    id: 'PIERCING_OPTICS',
    icon: '🎯',
    name: 'Visor Perforant',
    desc: 'Les bales travessen +1 enemic i ignoren escuts',
    color: '#e879f9',
  },
  CHRONO_REFLEX: {
    id: 'CHRONO_REFLEX',
    icon: '⏱️',
    name: 'Reflexos Cronos',
    desc: '-45% cooldown de Dash i recàrrega 35% més ràpida',
    color: '#fde047',
  },
  SCAVENGER_MAGNET: {
    id: 'SCAVENGER_MAGNET',
    icon: '🧲',
    name: 'Imant Tàctic',
    desc: 'Atreu botí a distància i +1 gadget extra en cofres',
    color: '#a3e635',
  },
  SABOTEUR_KIT: {
    id: 'SABOTEUR_KIT',
    icon: '🔧',
    name: 'Kit Sabotejador',
    desc: 'Hackejar ràdios/quadres et recarrega gadgets i cura +25',
    color: '#fbbf24',
  },
};

export const ABILITY_KEYS = Object.keys(ABILITIES);

// ==================== MOBILIARI I OBJECTES INTERACTIUS ====================
export const PROP_TYPES = {
  WARDROBE: {
    id: 'WARDROBE',
    prompt: '[E] AMAGAR-SE A L\'ARMARI',
    destructible: true,
    hp: 65,
    blocksMove: false,
  },
  DESK: {
    id: 'DESK',
    prompt: '[E] REGISTRAR ESCRIPTORI',
    destructible: true,
    hp: 55,
    blocksMove: true,
  },
  RADIO: {
    id: 'RADIO',
    prompt: '[E] SABOTEJAR RÀDIO (CANCEL·LA ALARMA)',
    destructible: true,
    hp: 50,
    blocksMove: true,
  },
  BREAKER: {
    id: 'BREAKER',
    prompt: '[E] TALLAR LLUM (APAGA CÀMERES SECTOR)',
    destructible: false,
    hp: 999,
    blocksMove: false,
  },
  PLANT: {
    id: 'PLANT',
    prompt: '[E] CERCAR ENTRE LES PLANTES',
    destructible: true,
    hp: 25,
    blocksMove: false,
  },
  TABLE: {
    id: 'TABLE',
    prompt: '',
    destructible: true,
    hp: 50,
    blocksMove: true,
  },
  BUNK: {
    id: 'BUNK',
    prompt: '[E] REVISAR LLITERA',
    destructible: true,
    hp: 60,
    blocksMove: true,
  },
  STATUE: {
    id: 'STATUE',
    prompt: '[E] INSPECCIONAR PEDESTAL',
    destructible: true,
    hp: 120,
    blocksMove: true,
  },
};

// ==================== COFRES, ARMARIS I RELÍQUIES ====================
export const LOOT_TYPES = {
  LOCKER_MP40: { kind: 'locker', label: 'ARMARI: Subfusell MP-40', weapon: 'MP40', color: '#38bdf8', minDepth: 1, weight: 3 },
  LOCKER_SHOTGUN: { kind: 'locker', label: 'ARMARI: Escopeta de Trinxera', weapon: 'SHOTGUN', color: '#fb923c', minDepth: 1, weight: 3 },
  LOCKER_FG42: { kind: 'locker', label: 'ARMARI: Fusell FG-42 perforant', weapon: 'FG42', color: '#a855f7', minDepth: 1, weight: 2.2 },
  LOCKER_KAR98: { kind: 'locker', label: 'ARMARI: Kar98k amb mira', weapon: 'KAR98', color: '#e0f2fe', minDepth: 1, weight: 2 },
  LOCKER_FLAMER: { kind: 'locker', label: 'ARMARI: Llançaflames', weapon: 'FLAMER', color: '#f97316', minDepth: 2, weight: 1.8 },
  LOCKER_MG42: { kind: 'locker', label: 'ARMARI PESANT: Metralladora MG-42', weapon: 'MG42', color: '#f43f5e', minDepth: 2, weight: 1.6 },
  LOCKER_PANZER: { kind: 'locker', label: 'ARMARI PESANT: Bazooka Panzerschreck', weapon: 'PANZER', color: '#a3e635', minDepth: 2, weight: 1.6 },
  CHEST_SKILL: { kind: 'relic', label: 'CÀPSULA TÀCTICA: Nova Habilitat!', effect: 'ability', color: '#e879f9', minDepth: 1, weight: 4.5 },
  CHEST_ARMOR: { kind: 'chest', label: 'COFRE: Plaques blindades (+60)', effect: 'armor', color: '#60a5fa', minDepth: 1, weight: 2.5 },
  CHEST_ADRENALINE: { kind: 'chest', label: 'COFRE: Adrenalina (+velocitat)', effect: 'adrenaline', color: '#4ade80', minDepth: 1, weight: 2 },
  CHEST_OVERCHARGE: { kind: 'chest', label: 'COFRE: Munició (+25% dany equip)', effect: 'damage', color: '#facc15', minDepth: 1, weight: 2 },
  CHEST_ORDNANCE: { kind: 'chest', label: 'COFRE: +2 C4 / PEM / FRAG / FUM', effect: 'ordnance', color: '#f87171', minDepth: 1, weight: 2.8 },
  CHEST_MEDKIT: { kind: 'chest', label: 'COFRE: Farmaciola (salut completa)', effect: 'medkit', color: '#34d399', minDepth: 1, weight: 2.5 },
  CHEST_VITALITY: { kind: 'chest', label: "COFRE: Ració d'elit (+25 salut màx.)", effect: 'vitality', color: '#fb7185', minDepth: 1, weight: 1.8 },
};

export const PICKUP_TYPES = {
  HEALTH: { label: '+40 SALUT', color: '#ef4444', glyph: '+' },
  ARMOR: { label: '+40 BLINDATGE', color: '#60a5fa', glyph: 'A' },
  AMMO: { label: 'MUNICIÓ PLENA', color: '#facc15', glyph: 'M' },
  GADGET: { label: '+1 GADGET', color: '#f97316', glyph: 'G' },
  KEYCARD: { label: "TARGETA D'ACCÉS", color: '#22d3ee', glyph: 'K' },
  SKILL: { label: 'HABILITAT TÀCTICA!', color: '#e879f9', glyph: '★' },
};

// ==================== ENEMICS I 5 TIPUS DE CÀMERES ====================
export const ENEMY_KIND = {
  CAMERA: 'CAMERA',         // 1. Con oscil·lant clàssic
  CAM_360: 'CAM_360',       // 2. Dom 360° omnidireccional pulsant
  CAM_ROT360: 'CAM_ROT360', // 3. Far rotatori continu 360°
  CAM_RAIL_H: 'CAM_RAIL_H', // 4. Càmera mòbil sobre rail horitzontal
  CAM_RAIL_V: 'CAM_RAIL_V', // 5. Càmera mòbil sobre rail vertical
  LASER: 'LASER',
  TURRET: 'TURRET',
  WATCHTOWER: 'WATCHTOWER',
  MG_NEST: 'MG_NEST',
  DRONE: 'DRONE',
  PATROL: 'PATROL',
  OFFICER: 'OFFICER',
  DOG: 'DOG',
  FLAMER: 'FLAMER',
  BAZOOKA: 'BAZOOKA',
  SNIPER: 'SNIPER',
  GRENADIER: 'GRENADIER',
  ELITE: 'ELITE',
  HEAVY: 'HEAVY',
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
  CAMERA: { name: 'Càmera Con', hp: 45, radius: 8, mech: true, empable: true, stationary: true, fov: 0.72, viewRange: 185, minDepth: 1, weight: 0 },
  CAM_360: { name: 'Càmera Dom 360°', hp: 55, radius: 9, mech: true, empable: true, stationary: true, fov: TAU, viewRange: 112, minDepth: 1, weight: 0 },
  CAM_ROT360: { name: 'Càmera Rotatòria 360°', hp: 50, radius: 9, mech: true, empable: true, stationary: true, fov: 0.62, viewRange: 195, minDepth: 1, weight: 0 },
  CAM_RAIL_H: { name: 'Càmera Rail Horitzontal', hp: 55, radius: 8, mech: true, empable: true, stationary: true, fov: 0.68, viewRange: 175, minDepth: 1, weight: 0 },
  CAM_RAIL_V: { name: 'Càmera Rail Vertical', hp: 55, radius: 8, mech: true, empable: true, stationary: true, fov: 0.68, viewRange: 175, minDepth: 1, weight: 0 },
  LASER: { name: 'Barrera làser', hp: 35, radius: 7, mech: true, empable: true, stationary: true, fov: 0, viewRange: 0, minDepth: 1, weight: 0 },
  TURRET: { name: 'Torreta', hp: 155, radius: 14, mech: true, empable: true, stationary: true, armored: 0.35, fov: 0.72, viewRange: 195, minDepth: 2, weight: 1.0 },
  WATCHTOWER: { name: 'Torre de guaita', hp: 230, radius: 16, stationary: true, armored: 0.42, fov: 0.55, viewRange: 275, minDepth: 1, weight: 0.9 },
  MG_NEST: { name: 'Niu MG-42', hp: 145, radius: 13, stationary: true, fov: 1.05, viewRange: 220, minDepth: 2, weight: 1.0 },
  DRONE: { name: 'Kugel-Dron', hp: 38, radius: 9, mech: true, empable: true, fov: TAU, viewRange: 135, speed: 1.85, minDepth: 1, weight: 1.2 },
  PATROL: { name: 'Fuseller', hp: 60, radius: 10, fov: 0.95, viewRange: 170, speed: 1.1, alertSpeed: 1.5, minDepth: 1, weight: 4.5 },
  OFFICER: { name: 'Oficial', hp: 70, radius: 10, fov: 1.0, viewRange: 180, speed: 1.0, alertSpeed: 1.4, minDepth: 1, weight: 1.2 },
  DOG: { name: 'Gos pastor', hp: 40, radius: 8, fov: TAU, viewRange: 105, speed: 1.6, alertSpeed: 3.3, minDepth: 1, weight: 2.0 },
  FLAMER: { name: 'Llançaflames', hp: 115, radius: 11, fov: 0.9, viewRange: 148, speed: 0.95, alertSpeed: 1.3, minDepth: 2, weight: 1.4 },
  BAZOOKA: { name: 'Soldat Bazooka', hp: 80, radius: 10, fov: 0.9, viewRange: 220, speed: 0.9, alertSpeed: 1.1, minDepth: 2, weight: 1.3 },
  SNIPER: { name: 'Franctirador', hp: 55, radius: 10, fov: 0.38, viewRange: 320, speed: 0.6, alertSpeed: 0.8, minDepth: 2, weight: 1.0 },
  GRENADIER: { name: 'Granader', hp: 70, radius: 10, fov: 0.95, viewRange: 185, speed: 1.0, alertSpeed: 1.3, minDepth: 2, weight: 1.2 },
  ELITE: { name: "Tropa d'assalt", hp: 120, radius: 10, armored: 0.35, fov: 1.0, viewRange: 195, speed: 1.2, alertSpeed: 1.85, minDepth: 3, weight: 1.3 },
  HEAVY: { name: 'Escuder pesant', hp: 145, radius: 11, shield: true, fov: 1.0, viewRange: 180, speed: 0.85, alertSpeed: 1.1, minDepth: 2, weight: 1.1 },
};

export const COMBATANT_KINDS = new Set([
  'PATROL', 'OFFICER', 'DOG', 'FLAMER', 'BAZOOKA', 'SNIPER', 'GRENADIER', 'ELITE', 'HEAVY', 'DRONE',
]);

// Configuració central d'"OPERACIÓ ÀGUILA DE FERRO" — Nivells infinits Co-op

export const VIEW_W = 640;
export const VIEW_H = 400;
export const TILE_SIZE = 32;

export const CELL = {
  GRASS: 0,
  STONE_FLOOR: 1,
  CASTLE_FLOOR: 2,
  RED_CARPET: 3,
  BUSH: 4, // Amaga l'operatiu
  LOW_COVER: 5, // Sacs terrers: bloqueja pas, la visió passa, drons volen per sobre
  CRATE: 6, // Caixa de fusta destructible
  BRICK: 7, // Mur de maó destructible amb C4 / foc pesant
  STEEL: 8, // Formigó/acer indestructible
  EAGLE_CORE: 9, // Nucli de l'Àguila
  RUBBLE: 10, // Runa transitable
  DOOR: 11, // Porta blindada tancada (sector no netejat)
  DOOR_OPEN: 12, // Porta oberta
  BARREL: 13, // Barril explosiu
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

// type: 'bullet' | 'flame' | 'rocket'
export const WEAPONS = {
  PISTOL_S: {
    id: 'PISTOL_S', name: 'Luger Silenciada', shortName: 'PISTOLA-S', type: 'bullet',
    magSize: 12, reloadFrames: 38, fireDelay: 13, damage: 24, speed: 9.5, pellets: 1,
    spread: 0.03, pierceShield: false, pierce: 0, wallDamage: 12, noiseRadius: 48,
    tracerColor: '#fef08a', auto: false,
  },
  MP40: {
    id: 'MP40', name: 'Subfusell MP-40', shortName: 'MP-40', type: 'bullet',
    magSize: 32, reloadFrames: 52, fireDelay: 6, damage: 18, speed: 10.2, pellets: 1,
    spread: 0.085, pierceShield: false, pierce: 0, wallDamage: 10, noiseRadius: 195,
    tracerColor: '#fde047', auto: true,
  },
  SHOTGUN: {
    id: 'SHOTGUN', name: 'Escopeta de Trinxera', shortName: 'ESCOPETA', type: 'bullet',
    magSize: 6, reloadFrames: 60, fireDelay: 26, damage: 16, speed: 9.2, pellets: 7,
    spread: 0.26, pierceShield: true, pierce: 0, wallDamage: 18, noiseRadius: 240,
    tracerColor: '#fb923c', auto: false,
  },
  FG42: {
    id: 'FG42', name: 'Fusell Pesant FG-42', shortName: 'FG-42 AP', type: 'bullet',
    magSize: 20, reloadFrames: 58, fireDelay: 10, damage: 40, speed: 13, pellets: 1,
    spread: 0.02, pierceShield: true, pierce: 0, wallDamage: 34, noiseRadius: 250,
    tracerColor: '#38bdf8', auto: true,
  },
  KAR98: {
    id: 'KAR98', name: 'Kar98k amb Mira', shortName: 'KAR98K', type: 'bullet',
    magSize: 5, reloadFrames: 72, fireDelay: 40, damage: 110, speed: 17, pellets: 1,
    spread: 0.004, pierceShield: true, pierce: 2, wallDamage: 45, noiseRadius: 210,
    tracerColor: '#e0f2fe', auto: false,
  },
  MG42: {
    id: 'MG42', name: 'Metralladora MG-42', shortName: 'MG-42', type: 'bullet',
    magSize: 75, reloadFrames: 115, fireDelay: 4, damage: 19, speed: 11.5, pellets: 1,
    spread: 0.12, pierceShield: false, pierce: 0, wallDamage: 15, noiseRadius: 300,
    tracerColor: '#f43f5e', auto: true,
  },
  FLAMER: {
    id: 'FLAMER', name: 'Llançaflames Flammenwerfer', shortName: 'LLANÇAFLAMES', type: 'flame',
    magSize: 90, reloadFrames: 95, fireDelay: 2, damage: 6, speed: 4.8, pellets: 1,
    spread: 0.22, pierceShield: true, pierce: 0, wallDamage: 5, noiseRadius: 140,
    tracerColor: '#f97316', auto: true, life: 26,
  },
  PANZER: {
    id: 'PANZER', name: 'Bazooka Panzerschreck', shortName: 'BAZOOKA', type: 'rocket',
    magSize: 1, reloadFrames: 95, fireDelay: 30, damage: 160, speed: 5.6, pellets: 1,
    spread: 0.01, pierceShield: true, pierce: 0, wallDamage: 200, noiseRadius: 320,
    tracerColor: '#a3e635', auto: false, blastRadius: 74,
  },
};

export const WEAPON_ORDER = ['PISTOL_S', 'MP40', 'SHOTGUN', 'FG42', 'KAR98', 'MG42', 'FLAMER', 'PANZER'];

export const GADGETS = {
  C4: { id: 'C4', name: 'Càrrega C4', icon: '🧨', fuseFrames: 75, radius: 80, damage: 190 },
  EMP: { id: 'EMP', name: 'Granada PEM', icon: '⚡', fuseFrames: 42, radius: 115, empFrames: 420 },
  FRAG: { id: 'FRAG', name: 'Granada Stielhandgranate', icon: '💣', fuseFrames: 52, radius: 86, damage: 125 },
  SMOKE: { id: 'SMOKE', name: 'Granada de Fum', icon: '💨', fuseFrames: 30, radius: 78, durationFrames: 480 },
};

export const GADGET_ORDER = ['C4', 'EMP', 'FRAG', 'SMOKE'];

export const LOOT_TYPES = {
  LOCKER_MP40: { kind: 'locker', label: 'ARMARI: Subfusell MP-40', weapon: 'MP40', color: '#38bdf8', minDepth: 1, weight: 3 },
  LOCKER_SHOTGUN: { kind: 'locker', label: 'ARMARI: Escopeta de Trinxera', weapon: 'SHOTGUN', color: '#fb923c', minDepth: 1, weight: 3 },
  LOCKER_FG42: { kind: 'locker', label: 'ARMARI: Fusell FG-42 perforant', weapon: 'FG42', color: '#a855f7', minDepth: 2, weight: 2 },
  LOCKER_KAR98: { kind: 'locker', label: 'ARMARI: Kar98k amb mira', weapon: 'KAR98', color: '#e0f2fe', minDepth: 2, weight: 2 },
  LOCKER_FLAMER: { kind: 'locker', label: 'ARMARI: Llançaflames', weapon: 'FLAMER', color: '#f97316', minDepth: 2, weight: 1.6 },
  LOCKER_MG42: { kind: 'locker', label: 'ARMARI PESANT: Metralladora MG-42', weapon: 'MG42', color: '#f43f5e', minDepth: 3, weight: 1.5 },
  LOCKER_PANZER: { kind: 'locker', label: 'ARMARI PESANT: Bazooka Panzerschreck', weapon: 'PANZER', color: '#a3e635', minDepth: 3, weight: 1.5 },
  CHEST_ARMOR: { kind: 'chest', label: 'COFRE: Plaques blindades (+60)', effect: 'armor', color: '#60a5fa', minDepth: 1, weight: 3 },
  CHEST_ADRENALINE: { kind: 'chest', label: 'COFRE: Adrenalina (+velocitat)', effect: 'adrenaline', color: '#4ade80', minDepth: 1, weight: 2 },
  CHEST_OVERCHARGE: { kind: 'chest', label: 'COFRE: Munició perforant (+25% dany equip)', effect: 'damage', color: '#facc15', minDepth: 1, weight: 2 },
  CHEST_ORDNANCE: { kind: 'chest', label: 'COFRE: +2 C4 / PEM / FRAG', effect: 'ordnance', color: '#f87171', minDepth: 1, weight: 3 },
  CHEST_MEDKIT: { kind: 'chest', label: 'COFRE: Farmaciola (salut completa)', effect: 'medkit', color: '#34d399', minDepth: 1, weight: 3 },
  CHEST_SMOKE: { kind: 'chest', label: 'COFRE: +3 Granades de fum', effect: 'smoke', color: '#cbd5e1', minDepth: 1, weight: 2 },
  CHEST_VITALITY: { kind: 'chest', label: 'COFRE: Ració d\'elit (+25 salut màx.)', effect: 'vitality', color: '#fb7185', minDepth: 2, weight: 1.5 },
};

export const PICKUP_TYPES = {
  HEALTH: { label: '+40 SALUT', color: '#ef4444', glyph: '+' },
  ARMOR: { label: '+40 BLINDATGE', color: '#60a5fa', glyph: 'A' },
  AMMO: { label: 'MUNICIÓ PLENA', color: '#facc15', glyph: 'M' },
  GADGET: { label: '+1 GADGET', color: '#f97316', glyph: 'G' },
  KEYCARD: { label: "TARGETA D'ACCÉS", color: '#22d3ee', glyph: 'K' },
};

export const ENEMY_KIND = {
  CAMERA: 'CAMERA',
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

const TAU = Math.PI * 2;

// Fitxa de cada tipus d'enemic
export const ENEMY_DEFS = {
  CAMERA: { name: 'Càmera', hp: 45, radius: 8, mech: true, empable: true, stationary: true, fov: 0.7, viewRange: 190, minDepth: 1, weight: 0 },
  LASER: { name: 'Barrera làser', hp: 35, radius: 7, mech: true, empable: true, stationary: true, fov: 0, viewRange: 0, minDepth: 2, weight: 0 },
  TURRET: { name: 'Torreta', hp: 160, radius: 14, mech: true, empable: true, stationary: true, armored: 0.35, fov: 0.72, viewRange: 200, minDepth: 2, weight: 1.1 },
  WATCHTOWER: { name: 'Torre de guaita', hp: 240, radius: 16, stationary: true, armored: 0.45, fov: 0.55, viewRange: 290, minDepth: 2, weight: 0.9 },
  MG_NEST: { name: 'Niu de metralladora', hp: 150, radius: 13, stationary: true, fov: 1.1, viewRange: 230, minDepth: 3, weight: 1 },
  DRONE: { name: 'Kugel-Dron', hp: 38, radius: 9, mech: true, empable: true, fov: TAU, viewRange: 135, speed: 1.85, minDepth: 1, weight: 1.2 },
  PATROL: { name: 'Fuseller', hp: 60, radius: 10, fov: 0.95, viewRange: 175, speed: 1.1, alertSpeed: 1.5, minDepth: 1, weight: 5 },
  OFFICER: { name: 'Oficial', hp: 70, radius: 10, fov: 1.0, viewRange: 185, speed: 1.0, alertSpeed: 1.4, minDepth: 1, weight: 1 },
  DOG: { name: 'Gos pastor', hp: 40, radius: 8, fov: TAU, viewRange: 100, speed: 1.6, alertSpeed: 3.4, minDepth: 1, weight: 2 },
  FLAMER: { name: 'Llançaflames', hp: 115, radius: 11, fov: 0.9, viewRange: 150, speed: 0.95, alertSpeed: 1.3, minDepth: 2, weight: 1.4 },
  BAZOOKA: { name: 'Soldat Bazooka', hp: 80, radius: 10, fov: 0.9, viewRange: 225, speed: 0.9, alertSpeed: 1.1, minDepth: 2, weight: 1.3 },
  SNIPER: { name: 'Franctirador', hp: 55, radius: 10, fov: 0.38, viewRange: 340, speed: 0.6, alertSpeed: 0.8, minDepth: 2, weight: 1 },
  GRENADIER: { name: 'Granader', hp: 70, radius: 10, fov: 0.95, viewRange: 190, speed: 1.0, alertSpeed: 1.3, minDepth: 3, weight: 1.2 },
  ELITE: { name: "Tropa d'assalt", hp: 120, radius: 10, armored: 0.35, fov: 1.0, viewRange: 200, speed: 1.2, alertSpeed: 1.85, minDepth: 4, weight: 1.3 },
  HEAVY: { name: 'Escuder pesant', hp: 145, radius: 11, shield: true, fov: 1.0, viewRange: 185, speed: 0.85, alertSpeed: 1.1, minDepth: 3, weight: 1 },
};

// Enemics que cal neutralitzar per obrir automàticament la porta d'un sector
export const COMBATANT_KINDS = new Set([
  'PATROL', 'OFFICER', 'DOG', 'FLAMER', 'BAZOOKA', 'SNIPER', 'GRENADIER', 'ELITE', 'HEAVY', 'DRONE',
]);

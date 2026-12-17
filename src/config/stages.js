/**
 * Single source of truth for the 8-stage evolution chain, XP progression,
 * hitbox radii, movement speeds, camera framing, and spawn ecology.
 */

export const MAX_STAGE = 8;

export const STAGES = [
  {
    stage: 1,
    slug: 'tadpole',
    name: '蝌蚪',
    length: 1.0,
    hitRadius: 0.34,
    preyXp: 10,
    xpToNext: 40, // 4 same-tier prey
    playerSpeed: 4.8,
    viewShortUnits: 11.0,
    accentColor: '#7be3d2',
  },
  {
    stage: 2,
    slug: 'frog',
    name: '青蛙',
    length: 1.41,
    hitRadius: 0.48,
    preyXp: 18,
    xpToNext: 90, // 5 same-tier prey
    playerSpeed: 6.0,
    viewShortUnits: 14.5,
    accentColor: '#8fe07f',
  },
  {
    stage: 3,
    slug: 'goldfish',
    name: '金鱼',
    length: 2.0,
    hitRadius: 0.68,
    preyXp: 32,
    xpToNext: 192, // 6 same-tier prey
    playerSpeed: 7.8,
    viewShortUnits: 19.5,
    accentColor: '#ff9d5c',
  },
  {
    stage: 4,
    slug: 'shark',
    name: '鲨鱼',
    length: 4.0,
    hitRadius: 1.24,
    preyXp: 60,
    xpToNext: 420, // 7 same-tier prey
    playerSpeed: 13.0,
    viewShortUnits: 34.0,
    accentColor: '#82b6e6',
  },
  {
    stage: 5,
    slug: 'whale',
    name: '鲸鱼',
    length: 5.66,
    hitRadius: 1.75,
    preyXp: 110,
    xpToNext: 880, // 8 same-tier prey
    playerSpeed: 16.8,
    viewShortUnits: 46.0,
    accentColor: '#77c2ff',
  },
  {
    stage: 6,
    slug: 'jiaolong',
    name: '蛟龙',
    length: 8.0,
    hitRadius: 2.35,
    preyXp: 200,
    xpToNext: 1800, // 9 same-tier prey
    playerSpeed: 21.8,
    viewShortUnits: 62.0,
    accentColor: '#67e0c2',
  },
  {
    stage: 7,
    slug: 'kun',
    name: '鲲',
    length: 11.31,
    hitRadius: 3.35,
    preyXp: 360,
    xpToNext: 3600, // 10 same-tier prey
    playerSpeed: 28.8,
    viewShortUnits: 85.0,
    accentColor: '#87dfd6',
  },
  {
    stage: 8,
    slug: 'peng',
    name: '鹏',
    length: 14.7,
    hitRadius: 4.2,
    preyXp: 600,
    xpToNext: null, // Final victory stage
    playerSpeed: 34.5,
    viewShortUnits: 108.0,
    accentColor: '#ffcf80',
  },
];

export const STAGE_BY_NUM = Object.fromEntries(STAGES.map((s) => [s.stage, s]));
export const STAGE_BY_SLUG = Object.fromEntries(STAGES.map((s) => [s.slug, s]));

/**
 * Ecological spawn distribution relative to player's current stage.
 * Guarantees abundant edible prey (~72-78%) alongside fair higher-tier threats (~22-28%).
 */
export const SPAWN_TABLES = {
  1: [
    { stage: 1, weight: 0.74 },
    { stage: 2, weight: 0.20 },
    { stage: 3, weight: 0.06 },
  ],
  2: [
    { stage: 1, weight: 0.28 },
    { stage: 2, weight: 0.44 },
    { stage: 3, weight: 0.22 },
    { stage: 4, weight: 0.06 },
  ],
  3: [
    { stage: 1, weight: 0.12 },
    { stage: 2, weight: 0.26 },
    { stage: 3, weight: 0.36 },
    { stage: 4, weight: 0.20 },
    { stage: 5, weight: 0.06 },
  ],
  4: [
    { stage: 2, weight: 0.12 },
    { stage: 3, weight: 0.26 },
    { stage: 4, weight: 0.36 },
    { stage: 5, weight: 0.20 },
    { stage: 6, weight: 0.06 },
  ],
  5: [
    { stage: 3, weight: 0.12 },
    { stage: 4, weight: 0.26 },
    { stage: 5, weight: 0.36 },
    { stage: 6, weight: 0.20 },
    { stage: 7, weight: 0.06 },
  ],
  6: [
    { stage: 4, weight: 0.12 },
    { stage: 5, weight: 0.26 },
    { stage: 6, weight: 0.36 },
    { stage: 7, weight: 0.20 },
    { stage: 8, weight: 0.06 },
  ],
  7: [
    { stage: 5, weight: 0.14 },
    { stage: 6, weight: 0.26 },
    { stage: 7, weight: 0.38 },
    { stage: 8, weight: 0.22 },
  ],
  8: [
    { stage: 5, weight: 0.18 },
    { stage: 6, weight: 0.26 },
    { stage: 7, weight: 0.34 },
    { stage: 8, weight: 0.22 },
  ],
};

export const JOYSTICK_CONFIG = {
  baseRadiusPx: 66, // 132px diameter visible base
  knobRadiusPx: 24, // 48px diameter thumbstick
  maxTravelPx: 44, // visual knob travel cap
  deadzonePx: 8, // 8px inner deadzone to prevent micro-drift
  fullSpeedPx: 40, // 40px drag reaches 100% speed (proportional gradient from 8px..40px)
};

export const BALANCE = {
  maxLives: 3, // Every run starts with 3 lives; touching a higher-stage creature costs 1 life
  healOnEvolve: false, // Maintain current lives across evolutions for clear arcade tension
  hitInvulnSeconds: 1.8, // 1.8s (~108 frames @ 60fps) post-hit invulnerability to prevent multi-hit bursts
  hitKnockbackSpeedRatio: 1.8, // Initial pushback speed relative to playerSpeed (yields ~1.1-1.6x combined hit radii separation)
  hitKnockbackDecay: 6.5, // Exponential knockback velocity decay rate (1/s)
  hitFlashSeconds: 0.42, // Red vignette flash duration on losing a life
  hitShakeSeconds: 0.28, // Camera impact micro-shake duration on losing a life
  eatRadiusMultiplier: 1.08, // Generous bite radius for edible prey (<= player stage)
  dangerRadiusMultiplier: 0.78, // Forgiving core radius against predators (> player stage)
  startGraceSeconds: 3.5, // Opening safe window so players never die immediately
  evolveInvulnSeconds: 1.6, // Brief post-evolution shimmer shield
  targetCreatureCount: 19,
  maxPredatorsStage1: 3,
  maxPredatorsDefault: 4,
  preySpeedMinRatio: 0.42,
  preySpeedMaxRatio: 0.68,
  predatorCruiseMinRatio: 0.54,
  predatorCruiseMaxRatio: 0.66,
  predatorEntrySpeedRatio: 0.50,
  predatorEntryDuration: 0.9,
  predatorChaseMaxRatio: 0.75,
  warningMarginRatio: 0.58, // Warning distance outside viewport in viewShortUnits
};

export function getStageConfig(stageNum) {
  return STAGE_BY_NUM[Math.max(1, Math.min(MAX_STAGE, stageNum))];
}

/**
 * Returns the stages that can appear on screen when the player is at `playerStage`.
 */
export function getActiveStagesForPlayer(playerStage) {
  const table = SPAWN_TABLES[Math.max(1, Math.min(MAX_STAGE, playerStage))];
  const set = new Set([playerStage]);
  for (const entry of table) set.add(entry.stage);
  return [...set].sort((a, b) => a - b);
}

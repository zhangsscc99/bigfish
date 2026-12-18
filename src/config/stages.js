/**
 * Single source of truth for the 8-stage evolution chain, XP progression,
 * hitbox radii, movement speeds, camera framing, and spawn ecology.
 */

export const MAX_STAGE = 8;

/**
 * Minimum celebration dwell (in ms) after evolving to Stage 8 Shenlong before
 * launching the full-screen dragon ascension ceremony.
 * Keeps a 300ms margin above the 2.5s floor so players can watch and steer the
 * newly evolved Shenlong in the live ocean alongside the "腾海化龙 · 终阶达成" toast.
 */
export const DRAGON_CEREMONY_DELAY_MS = 2800;

/**
 * Uniform display magnification applied across all 8 stages relative to the initial MVP framing
 * (1.75× larger on screen while preserving exact 1.00..19.11 relative lengths & 1.30× Kun->Peng->Shenlong ratios).
 */
export const WORLD_ZOOM_FACTOR = 1.75;

export const STAGES = [
  {
    stage: 1,
    slug: 'tadpole',
    name: '蝌蚪',
    length: 1.0,
    hitRadius: 0.34,
    displayScale: 1.0,
    preyXp: 10,
    xpToNext: 40, // 4 same-tier prey
    playerSpeed: 3.28, // 4.1 * 0.8
    viewShortUnits: 6.29, // 11.0 / 1.75
    accentColor: '#7be3d2',
  },
  {
    stage: 2,
    slug: 'frog',
    name: '青蛙',
    length: 1.41,
    hitRadius: 0.48,
    displayScale: 1.0,
    preyXp: 18,
    xpToNext: 90, // 5 same-tier prey
    playerSpeed: 4.08, // 5.1 * 0.8
    viewShortUnits: 8.29, // 14.5 / 1.75
    accentColor: '#8fe07f',
  },
  {
    stage: 3,
    slug: 'goldfish',
    name: '金鱼',
    length: 2.0,
    hitRadius: 0.68,
    displayScale: 1.0,
    preyXp: 32,
    xpToNext: 192, // 6 same-tier prey
    playerSpeed: 5.28, // 6.6 * 0.8
    viewShortUnits: 11.14, // 19.5 / 1.75
    accentColor: '#ff9d5c',
  },
  {
    stage: 4,
    slug: 'shark',
    name: '鲨鱼',
    length: 4.0,
    hitRadius: 1.24,
    displayScale: 1.0,
    preyXp: 60,
    xpToNext: 420, // 7 same-tier prey
    playerSpeed: 8.8, // 11.0 * 0.8
    viewShortUnits: 19.43, // 34.0 / 1.75
    accentColor: '#82b6e6',
  },
  {
    stage: 5,
    slug: 'whale',
    name: '鲸鱼',
    length: 5.66,
    hitRadius: 1.75,
    displayScale: 1.0,
    preyXp: 110,
    xpToNext: 880, // 8 same-tier prey
    playerSpeed: 11.36, // 14.2 * 0.8
    viewShortUnits: 26.29, // 46.0 / 1.75
    accentColor: '#77c2ff',
  },
  {
    stage: 6,
    slug: 'kun',
    name: '鲲',
    length: 11.31,
    hitRadius: 3.35,
    displayScale: 1.0,
    preyXp: 200,
    xpToNext: 1800, // 9 same-tier prey
    playerSpeed: 19.6, // 24.5 * 0.8
    viewShortUnits: 48.57, // 85.0 / 1.75
    accentColor: '#87dfd6',
  },
  {
    stage: 7,
    slug: 'peng',
    name: '鹏',
    length: 11.76, // 14.70 * 0.8 (display scaled to 0.8x per user feedback)
    hitRadius: 3.36, // 4.20 * 0.8 (keeps exact 0.286 hitRadius/length ratio)
    displayScale: 0.8,
    preyXp: 360,
    xpToNext: 3600, // 10 same-tier prey
    playerSpeed: 23.52, // 29.4 * 0.8
    viewShortUnits: 61.71, // 108.0 / 1.75 (preserved so Peng renders truly 0.8x smaller on screen)
    accentColor: '#ffcf80',
  },
  {
    stage: 8,
    slug: 'shenlong',
    name: '神龙',
    length: 19.11,
    hitRadius: 5.25,
    displayScale: 1.0,
    preyXp: 600,
    xpToNext: null, // Final victory stage
    playerSpeed: 28.0, // 35.0 * 0.8
    viewShortUnits: 77.71, // 136.0 / 1.75
    accentColor: '#ff9a52',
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
  deadzonePx: 9, // 9px inner deadzone (~20.5% travel) prevents micro-jitter & calms small thumb shifts
  fullSpeedPx: 44, // full 44px rim travel reaches 100% speed (extended from 36px for finer control)
  responseExponent: 1.65, // progressive power curve: gentle precision at small-to-mid deflections, full speed at rim
  leashRadiusPx: 52, // dynamic follow-origin cap: prevents overshoot reversal lock when dragging outside the base
  centerAnchorThresholdPx: 20, // touch within 20px of dial center anchors at touchdown; outer-ring tap steers immediately
};

export const BALANCE = {
  maxLives: 3, // Every run starts with 3 lives; touching a higher-stage creature costs 1 life
  healOnEvolve: false, // Maintain current lives across evolutions for clear arcade tension
  hitInvulnSeconds: 1.8, // 1.8s (~108 frames @ 60fps) post-hit invulnerability to prevent multi-hit bursts
  hitKnockbackSpeedRatio: 1.55, // Initial pushback speed relative to playerSpeed (yields ~1.1-1.5x combined hit radii separation)
  hitKnockbackDecay: 5.2, // Scaled 0.8x with playerSpeed to preserve identical world-space separation distance
  hitFlashSeconds: 0.42, // Red vignette flash duration on losing a life
  hitShakeSeconds: 0.28, // Camera impact micro-shake duration on losing a life
  eatRadiusMultiplier: 1.08, // Generous bite radius for edible prey (<= player stage)
  dangerRadiusMultiplier: 0.78, // Forgiving core radius against predators (> player stage)
  startGraceSeconds: 3.5, // Opening safe window so players never die immediately
  evolveInvulnSeconds: 1.6, // Brief post-evolution shimmer shield
  dragonCeremonyDelayMs: DRAGON_CEREMONY_DELAY_MS, // Dwell time after reaching Stage 8 before ceremony overlay starts
  targetCreatureCount: 16,
  maxPredatorsStage1: 2,
  maxPredatorsDefault: 3,
  preySpeedMinRatio: 0.42,
  preySpeedMaxRatio: 0.66,
  predatorCruiseMinRatio: 0.52,
  predatorCruiseMaxRatio: 0.64,
  predatorEntrySpeedRatio: 0.48,
  predatorEntryDuration: 1.0,
  predatorChaseMaxRatio: 0.72,
  predatorChaseTurnRate: 0.6, // Scaled 0.8x with creature speeds to preserve turning radius
  warningMarginRatio: 0.78, // Earlier warning distance outside viewport in viewShortUnits for closer 1.75x framing
  // Steering & braking feel parameters (calmer, less twitchy sensitivity while keeping zero ice-skating & instant stop)
  steerBaseResponse: 14.5, // Smooth, controlled straight/cruise velocity follow (1/s)
  steerTurnBoost: 11.5, // Extra response * (1 - dot) on sharp turns & 180° U-turns (up to 37.5/s)
  steerStartResponse: 15.0, // Controlled acceleration from rest without abrupt lunge (1/s)
  brakeResponse: 24.0, // Crisp braking on release ("松手即停", ~125ms to 5% speed)
  headingTurnResponse: 20.0, // Smooth, fluid 360° visual nose tracking (1/s)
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

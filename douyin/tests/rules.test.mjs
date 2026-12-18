import assert from 'node:assert/strict';
import test from 'node:test';

import { CEREMONY_DURATION_SEC, CEREMONY_MERGE_START_SEC, DyCeremonyPlayer } from '../dy-ceremony.js';
import { computeDetailLayout, formatTime } from '../dy-hud.js';
import { computeJoystickStep } from '../dy-joystick.js';
import {
  BALANCE,
  DRAGON_CEREMONY_DELAY_MS,
  JOYSTICK_CONFIG,
  MAX_STAGE,
  STAGES,
  getStageConfig,
} from '../shared/config/stages.js';
import { GameSimulation } from '../shared/game/simulation.js';

test('8-stage evolution chain config matches web specification', () => {
  assert.equal(MAX_STAGE, 8);
  assert.equal(STAGES.length, 8);
  assert.deepEqual(
    STAGES.map((s) => s.name),
    ['蝌蚪', '青蛙', '金鱼', '鲨鱼', '鲸鱼', '鲲', '鹏', '神龙']
  );

  // Body length progression & Peng 0.8x displayScale
  assert.deepEqual(
    STAGES.map((s) => s.length),
    [1.0, 1.41, 2.0, 4.0, 5.66, 11.31, 11.76, 19.11]
  );
  assert.equal(getStageConfig(7).displayScale, 0.8);
  assert.equal(getStageConfig(8).displayScale, 1.0);

  // Strictly increasing XP thresholds and prey XP values
  const xpToNextList = STAGES.slice(0, 7).map((s) => s.xpToNext);
  assert.deepEqual(xpToNextList, [40, 90, 192, 420, 880, 1800, 3600]);
  assert.equal(STAGES[7].xpToNext, null);

  for (let i = 1; i < STAGES.length; i++) {
    assert.ok(STAGES[i].preyXp > STAGES[i - 1].preyXp, `preyXp must increase at stage ${i + 1}`);
  }
  for (let i = 1; i < xpToNextList.length; i++) {
    assert.ok(xpToNextList[i] > xpToNextList[i - 1], `xpToNext must increase at stage ${i + 1}`);
  }
});

test('eating same/lower-tier prey awards tier-specific XP and evolves without healing lives', () => {
  const sim = new GameSimulation();
  sim.setViewport(390, 844);
  sim.startNewGame(12345);
  sim.clearCreatures();

  // Simulate 1 lost life before evolution to verify healOnEvolve === false
  sim.player.lives = 2;
  assert.equal(BALANCE.healOnEvolve, false);

  // Eat 4 stage-1 tadpoles (4 * 10 = 40 XP -> evolve to stage 2 Frog)
  for (let i = 0; i < 4; i++) {
    sim.spawnTestCreature({ stage: 1, offsetX: 0.1, offsetY: 0 });
    sim.step(1 / 60, { x: 0, y: 0, active: false });
  }
  assert.equal(sim.player.stage, 2);
  assert.equal(sim.player.xp, 0);
  assert.equal(sim.player.lives, 2, 'evolving must NOT restore lost lives');
  assert.ok(sim.player.invulnTimer > 1.0, 'evolving grants brief invulnerability');

  // Eat lower-tier (tadpole: +10) vs same-tier (frog: +18)
  sim.spawnTestCreature({ stage: 1, offsetX: 0.1, offsetY: 0 });
  sim.step(1 / 60, { x: 0, y: 0, active: false });
  assert.equal(sim.player.xp, 10);

  sim.spawnTestCreature({ stage: 2, offsetX: 0.1, offsetY: 0 });
  sim.step(1 / 60, { x: 0, y: 0, active: false });
  assert.equal(sim.player.xp, 28);
});

test('3 lives, 1.8s hit invulnerability, knockback, and game over on 0 lives', () => {
  const sim = new GameSimulation();
  sim.setViewport(390, 844);
  sim.startNewGame(42);
  sim.clearCreatures();
  sim.startGraceTimer = 0;
  sim.player.invulnTimer = 0;
  assert.equal(sim.player.lives, 3);

  // Hit #1 by Stage 2 predator
  sim.spawnTestCreature({ stage: 2, offsetX: 0.2, offsetY: 0 });
  sim.step(1 / 60, { x: 0, y: 0, active: false });
  assert.equal(sim.player.lives, 2);
  assert.equal(sim.player.invulnKind, 'hit');
  assert.ok(Math.abs(sim.player.invulnTimer - BALANCE.hitInvulnSeconds) < 0.05);
  assert.ok(sim.player.knockVx < -1.0, 'player must be knocked away from predator on right');

  // Immediate collision during invuln must NOT deduct a second life
  sim.step(1 / 60, { x: 0, y: 0, active: false });
  assert.equal(sim.player.lives, 2);

  // Hit #2 after invuln expires
  sim.clearCreatures();
  sim.player.invulnTimer = 0;
  sim.spawnTestCreature({ stage: 3, offsetX: 0.2, offsetY: 0 });
  sim.step(1 / 60, { x: 0, y: 0, active: false });
  assert.equal(sim.player.lives, 1);

  // Hit #3 -> dying -> gameover
  sim.clearCreatures();
  sim.player.invulnTimer = 0;
  sim.spawnTestCreature({ stage: 4, offsetX: 0.2, offsetY: 0 });
  sim.step(1 / 60, { x: 0, y: 0, active: false });
  assert.equal(sim.player.lives, 0);
  assert.equal(sim.mode, 'dying');
  assert.equal(sim.stats.killedByName, '鲨鱼');

  for (let i = 0; i < 45; i++) {
    sim.step(1 / 60, { x: 0, y: 0, active: false });
  }
  assert.equal(sim.mode, 'gameover');
});

test('infinite ocean has no world boundaries and warns before off-screen predators enter', () => {
  const sim = new GameSimulation();
  sim.setViewport(390, 844);
  sim.startNewGame(7);
  sim.clearCreatures();

  // Swim far in +X/+Y continuously without hitting any wall
  for (let i = 0; i < 180; i++) {
    sim.step(1 / 60, { x: 0.8, y: 0.6, active: true });
  }
  assert.ok(sim.player.x > 5.0 && sim.player.y > 3.5, 'player moves freely across infinite ocean');

  // Place a higher-stage predator just outside the right viewport edge moving inward
  sim.clearCreatures();
  const { halfW } = sim.getHalfViewUnits();
  const margin = sim.camera.viewShortUnits * 0.25;
  sim.spawnTestCreature({
    stage: sim.player.stage + 1,
    offsetX: halfW + margin,
    offsetY: 0,
    vx: -2.0,
    vy: 0,
  });
  sim.step(1 / 60, { x: 0, y: 0, active: false });
  assert.ok(sim.warnings.length >= 1, 'off-screen approaching predator must emit edge warning');
  assert.equal(sim.warnings[0].edge, 'right');
});

test('non-skippable 5.5s dragon ascension ceremony transitions ceremony -> merging -> result', () => {
  const ceremony = new DyCeremonyPlayer();
  ceremony.start();
  assert.equal(ceremony.phase, 'ceremony');

  // Advance 4.4s -> still strictly in ceremony phase (cannot skip)
  for (let i = 0; i < 88; i++) ceremony.update(0.05);
  assert.equal(ceremony.phase, 'ceremony');

  // Advance past 4.5s -> merging phase with partial progress
  ceremony.update(0.05);
  ceremony.update(0.05);
  ceremony.update(0.05);
  assert.equal(ceremony.phase, 'merging');
  assert.ok(ceremony.elapsed >= CEREMONY_MERGE_START_SEC);
  assert.ok(ceremony.mergeProgress > 0 && ceremony.mergeProgress < 1);

  // Advance past 5.5s -> result phase unlocked
  for (let i = 0; i < 25; i++) ceremony.update(0.05);
  assert.equal(ceremony.phase, 'result');
  assert.equal(ceremony.elapsed, CEREMONY_DURATION_SEC);
  assert.equal(ceremony.mergeProgress, 1);
});

test('evolving from stage 7 Peng to stage 8 Shenlong dwells >= 2.5s before victory and allows free roam', () => {
  assert.ok(DRAGON_CEREMONY_DELAY_MS >= 2500, `DRAGON_CEREMONY_DELAY_MS must be >= 2500, got ${DRAGON_CEREMONY_DELAY_MS}`);
  assert.equal(BALANCE.dragonCeremonyDelayMs, DRAGON_CEREMONY_DELAY_MS);

  const sim = new GameSimulation();
  sim.setViewport(390, 844);
  sim.startNewGame(99);
  sim.clearCreatures();

  sim.player.stage = 7;
  sim.player.xp = 3600 - 360;
  sim.spawnTestCreature({ stage: 7, offsetX: 0.2, offsetY: 0 });
  sim.step(1 / 60, { x: 0, y: 0, active: false });

  // Immediately after evolving: Stage 8 Shenlong is active in live ocean with >= 2.5s ceremony delay
  assert.equal(sim.player.stage, 8);
  assert.equal(sim.mode, 'playing');
  assert.ok(sim.victoryDelayTimer >= 2.5, `Expected victoryDelayTimer >= 2.5s, got ${sim.victoryDelayTimer}`);
  assert.equal(sim.toast?.text, '腾海化龙 · 终阶达成');

  // During the first 2.4s (< 2.5s): still playing, Shenlong can swim, completion clock is locked, invulnerable
  const lockedSurvived = sim.survivedSeconds;
  const startX = sim.player.x;
  const startLives = sim.player.lives;
  sim.player.invulnTimer = 0; // Verify victoryDelayTimer alone still blocks any hit/death
  for (let i = 0; i < 144; i++) {
    sim.step(1 / 60, { x: 1, y: 0, active: true });
  }
  assert.equal(sim.mode, 'playing', 'Must stay in playing mode before 2.5s has elapsed');
  assert.ok(sim.player.x > startX + 20, 'Shenlong must remain controllable during dwell');
  assert.equal(sim.survivedSeconds, lockedSurvived, 'Completion clock must freeze at evolution moment');
  assert.equal(sim.player.lives, startLives, 'Lives must never decrease during dragon dwell');
  assert.equal(sim.player.alive, true);

  // Advance past the remaining dwell delay -> transitions to victory
  const remainingSteps = Math.ceil((sim.victoryDelayTimer + 0.1) * 60);
  for (let i = 0; i < remainingSteps; i++) {
    sim.step(1 / 60, { x: 1, y: 0, active: true });
  }
  assert.equal(sim.mode, 'victory');
  assert.equal(sim.victoryDelayTimer, 0);

  // Victory freezes world until player chooses Continue Free Roam
  const frozenX = sim.player.x;
  sim.step(0.1, { x: 1, y: 0, active: true });
  assert.equal(sim.player.x, frozenX);

  sim.continueFreeRoam();
  assert.equal(sim.mode, 'freeroam');
});

test('virtual joystick deadzone (9px), power curve (raw^1.65), fullSpeed (44px), and leash (52px)', () => {
  const origin = { x: 100, y: 100 };

  // Inside 9px deadzone -> strictly zero movement
  const dz = computeJoystickStep(origin, { x: 108, y: 100 }, JOYSTICK_CONFIG);
  assert.equal(dz.magnitude, 0);
  assert.equal(dz.vx, 0);
  assert.equal(dz.vy, 0);

  // Mid deflection: dist = 26.5px -> raw = (26.5 - 9) / (44 - 9) = 0.5 -> mag = 0.5^1.65
  const mid = computeJoystickStep(origin, { x: 126.5, y: 100 }, JOYSTICK_CONFIG);
  const expectedMid = Math.pow(0.5, 1.65);
  assert.ok(Math.abs(mid.magnitude - expectedMid) < 1e-6);
  assert.ok(Math.abs(mid.vx - expectedMid) < 1e-6);

  // Full rim at 44px -> 100% speed
  const full = computeJoystickStep(origin, { x: 144, y: 100 }, JOYSTICK_CONFIG);
  assert.equal(full.magnitude, 1);
  assert.equal(full.vx, 1);

  // Dragging 80px past origin pulls origin along to keep 52px leash
  const leashed = computeJoystickStep(origin, { x: 180, y: 100 }, JOYSTICK_CONFIG);
  assert.equal(leashed.originX, 128);
  assert.equal(leashed.magnitude, 1);
});

test('Douyin detail HUD & settlement buttons stay within safe box and >= 88x88 hit area', () => {
  const box = { left: 56, top: 196, right: 576, bottom: 1170 };
  const layout = computeDetailLayout(box);

  for (const btn of [layout.muteBtn, layout.goRestartBtn, layout.vicRestartBtn, layout.vicContinueBtn]) {
    assert.ok(btn.w >= 88 && btn.h >= 88, `button must be >= 88x88, got ${btn.w}x${btn.h}`);
    assert.ok(btn.x >= box.left && btn.x + btn.w <= box.right, 'button must fit horizontally in box');
    assert.ok(btn.y >= box.top && btn.y + btn.h <= box.bottom, 'button must fit vertically in box');
  }

  assert.equal(formatTime(0), '00:00');
  assert.equal(formatTime(125), '02:05');
});

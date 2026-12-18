import { createCloudProgress } from './cloud-progress.js';
import { DyAudio } from './dy-audio.js';
import { DyCeremonyPlayer } from './dy-ceremony.js';
import { DySpriteLoader } from './dy-sprites.js';
import { BALANCE, MAX_STAGE, getStageConfig } from './shared/config/stages.js';
import { InputController } from './shared/game/input.js';
import { GameSimulation } from './shared/game/simulation.js';

/**
 * Shared singleton session state across Feed (`scenes/feed.js`) and Detail (`scenes/detail.js`).
 * - Holds the single `GameSimulation` instance, sprite loader, offline MP3 audio,
 *   non-skippable ceremony player, and Douyin cloud archive for fastest victory time + best stage.
 * - Feed single-tap chomps evolve the live preview state and carry seamlessly into Detail!
 */
export function createGameSession(onInvalidate) {
  const sprites = new DySpriteLoader();
  sprites.setOnUpdate(() => onInvalidate?.());

  const audio = new DyAudio();
  const ceremony = new DyCeremonyPlayer();
  const input = new InputController(() => audio.unlock());

  const archiveState = {
    bestVictorySeconds: null, // lower is better (fastest ascension)
    bestStage: 1,
    totalEaten: 0,
  };

  let lastVictoryWasNewBest = false;
  let hurtPulse = 0;
  let hasStartedDetailRun = false;

  const cloud = createCloudProgress(
    () => ({
      bestVictorySeconds: archiveState.bestVictorySeconds,
      bestStage: archiveState.bestStage,
      totalEaten: archiveState.totalEaten,
    }),
    (rec) => {
      if (!rec || typeof rec !== 'object') throw new Error('无效存档');
      if (rec.bestVictorySeconds !== null && rec.bestVictorySeconds !== undefined) {
        if (!Number.isSafeInteger(rec.bestVictorySeconds) || rec.bestVictorySeconds < 0) {
          throw new Error('无效最快纪录');
        }
        if (
          archiveState.bestVictorySeconds === null ||
          rec.bestVictorySeconds < archiveState.bestVictorySeconds
        ) {
          archiveState.bestVictorySeconds = rec.bestVictorySeconds;
        }
      }
      if (Number.isSafeInteger(rec.bestStage) && rec.bestStage >= 1 && rec.bestStage <= MAX_STAGE) {
        archiveState.bestStage = Math.max(archiveState.bestStage, rec.bestStage);
      }
      if (Number.isSafeInteger(rec.totalEaten) && rec.totalEaten >= 0) {
        archiveState.totalEaten = Math.max(archiveState.totalEaten, rec.totalEaten);
      }
      onInvalidate?.();
    }
  );

  function recordVictoryTime(seconds) {
    const sec = Math.max(0, Math.floor(seconds));
    const improved =
      archiveState.bestVictorySeconds === null || sec < archiveState.bestVictorySeconds;
    if (improved) {
      archiveState.bestVictorySeconds = sec;
    }
    archiveState.bestStage = MAX_STAGE;
    lastVictoryWasNewBest = improved;
    cloud.changed();
    return { best: archiveState.bestVictorySeconds, improved };
  }

  let sim = null;
  sim = new GameSimulation({
    onEat: () => {
      audio.playEat();
      archiveState.totalEaten += 1;
    },
    onEvolve: (newStage) => {
      audio.playEvolve(newStage === MAX_STAGE);
      if (newStage > archiveState.bestStage) {
        archiveState.bestStage = newStage;
        cloud.changed();
      }
    },
    onHit: () => {
      audio.playHurt();
      hurtPulse = 1;
      onInvalidate?.();
    },
    onDeath: () => {
      audio.playDeath();
      input.clear();
      onInvalidate?.();
    },
    onStageChange: (stageNum) => {
      void sprites.loadForPlayerStage(stageNum, { prefetchNext: false });
      sprites.pruneUnusedStages(stageNum, sim?.creatures);
      if (stageNum === MAX_STAGE - 1) {
        ceremony.preloadPoster();
      }
    },
    onPrefetchNext: (stageNum) => {
      void sprites.loadForPlayerStage(stageNum, { prefetchNext: true });
      if (stageNum === MAX_STAGE - 1) {
        ceremony.preloadPoster();
      }
    },
    onModeChange: (mode) => {
      if (mode !== 'playing' && mode !== 'freeroam') {
        input.clear();
      }
      if (mode === 'victory') {
        recordVictoryTime(sim.survivedSeconds);
        ceremony.start();
      } else if (ceremony.phase !== 'idle') {
        ceremony.stop();
      }
      audio.syncBgmForMode(mode);
      onInvalidate?.();
    },
  });

  // Preload Stage 1-3 sprites from main package for instant Feed & Detail start
  let mainSpritesReady = false;
  function preloadMainSprites() {
    if (mainSpritesReady) return;
    mainSpritesReady = true;
    void sprites.loadForPlayerStage(1, { prefetchNext: false });
  }

  // Feed single-tap instant chomp: eats a nearby edible creature (or spawns a splash +10 XP)
  // so Feed delivers immediate single-tap gratification without drag/swipe, carrying progress into Detail.
  function feedSingleTapChomp(simViewportW, simViewportH) {
    audio.unlock();
    sim.setViewport(simViewportW, simViewportH);
    const pStage = sim.player.stage;
    const pCfg = getStageConfig(pStage);

    // Pick nearest edible creature on screen, or synthesize a chomp right ahead of player
    let targetIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < sim.creatures.length; i++) {
      const c = sim.creatures[i];
      if (c.stage <= pStage) {
        const d = Math.hypot(c.x - sim.player.x, c.y - sim.player.y);
        if (d < bestDist) {
          bestDist = d;
          targetIdx = i;
        }
      }
    }

    let gain = pCfg.preyXp;
    let fxX = sim.player.x + Math.cos(sim.player.heading) * pCfg.length * 0.9;
    let fxY = sim.player.y + Math.sin(sim.player.heading) * pCfg.length * 0.9;
    let fxColor = pCfg.accentColor;

    if (targetIdx >= 0) {
      const prey = sim.creatures.splice(targetIdx, 1)[0];
      const preyCfg = getStageConfig(prey.stage);
      gain = preyCfg.preyXp;
      fxX = prey.x;
      fxY = prey.y;
      fxColor = preyCfg.accentColor;
      sim.player.heading = Math.atan2(prey.y - sim.player.y, prey.x - sim.player.x);
      sim.player.x += (prey.x - sim.player.x) * 0.35;
      sim.player.y += (prey.y - sim.player.y) * 0.35;
    }

    sim.player.bitePop = 1.0;
    sim.stats.eatenCount += 1;
    sim.stats.totalXp += gain;
    archiveState.totalEaten += 1;
    sim._emitEatEffects(fxX, fxY, gain, fxColor);
    audio.playEat();

    // Feed caps preview evolution at Stage 3 (main-package stages 1..3) so Stage 4-8 remain Detail-exclusive!
    if (sim.player.stage < 3 && pCfg.xpToNext) {
      sim.player.xp += gain;
      if (sim.player.xp >= pCfg.xpToNext) {
        sim.player.xp -= pCfg.xpToNext;
        sim.player.stage += 1;
        const newCfg = getStageConfig(sim.player.stage);
        sim._emitEvolutionEffects(newCfg);
        audio.playEvolve(false);
        if (sim.player.stage > archiveState.bestStage) {
          archiveState.bestStage = sim.player.stage;
          cloud.changed();
        }
      }
    } else if (sim.player.stage === 3 && pCfg.xpToNext) {
      sim.player.xp = Math.min(pCfg.xpToNext - 1, sim.player.xp + gain);
    }

    onInvalidate?.();
    return gain;
  }

  function prepareDetailAssets() {
    sprites.enableDetailAssets();
    if (sim.mode !== 'title') {
      void sprites.loadForPlayerStage(sim.player.stage, { prefetchNext: false });
    }
  }

  /**
   * Starts or resumes a full Detail gameplay run.
   * If the user already chomped fish in Feed before entering Detail, carry that stage/XP/eatenCount over!
   */
  function enterDetailGameplay() {
    audio.unlock();
    sprites.enableDetailAssets();
    if (!hasStartedDetailRun || sim.mode === 'title') {
      const carryStage = sim.player.stage;
      const carryXp = sim.player.xp;
      const carryEaten = sim.stats.eatenCount;
      const carryTotalXp = sim.stats.totalXp;

      hasStartedDetailRun = true;
      sim.startNewGame();

      if (carryEaten > 0) {
        sim.player.stage = Math.min(3, Math.max(1, carryStage));
        sim.player.xp = carryXp;
        sim.stats.eatenCount = carryEaten;
        sim.stats.totalXp = carryTotalXp;
        sim.camera.viewShortUnits = getStageConfig(sim.player.stage).viewShortUnits;
      }
      void sprites.loadForPlayerStage(sim.player.stage, { prefetchNext: false });
      sprites.pruneUnusedStages(sim.player.stage, sim.creatures);
    } else {
      void sprites.loadForPlayerStage(sim.player.stage, { prefetchNext: false });
    }
    audio.syncBgmForMode(sim.mode);
    onInvalidate?.();
  }

  function restartRun() {
    audio.unlock();
    ceremony.stop();
    input.clear();
    hasStartedDetailRun = true;
    lastVictoryWasNewBest = false;
    hurtPulse = 0;
    sim.startNewGame();
    audio.syncBgmForMode(sim.mode);
    sprites.pruneUnusedStages(1, sim.creatures);
    void sprites.loadForPlayerStage(1, { prefetchNext: false });
    onInvalidate?.();
  }

  function continueFreeRoam() {
    audio.unlock();
    ceremony.stop();
    sim.continueFreeRoam();
    audio.syncBgmForMode(sim.mode);
    onInvalidate?.();
  }

  function tickEffects(dt) {
    if (hurtPulse > 0) {
      hurtPulse = Math.max(0, hurtPulse - dt * 2.4);
    }
  }

  return {
    sim,
    sprites,
    audio,
    ceremony,
    input,
    cloud,
    get bestVictorySeconds() {
      return archiveState.bestVictorySeconds;
    },
    get bestStage() {
      return archiveState.bestStage;
    },
    get totalEaten() {
      return archiveState.totalEaten;
    },
    get lastVictoryWasNewBest() {
      return lastVictoryWasNewBest;
    },
    get hurtPulse() {
      return hurtPulse;
    },
    get maxLives() {
      return BALANCE.maxLives;
    },
    preloadMainSprites,
    prepareDetailAssets,
    feedSingleTapChomp,
    enterDetailGameplay,
    restartRun,
    continueFreeRoam,
    tickEffects,
  };
}

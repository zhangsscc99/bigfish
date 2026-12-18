import { createCloudProgress } from './cloud-progress.js';
import { DyAudio } from './dy-audio.js';
import { DyCeremonyPlayer } from './dy-ceremony.js';
import { DySpriteLoader } from './dy-sprites.js';
import { BALANCE, MAX_STAGE } from './shared/config/stages.js';
import { InputController } from './shared/game/input.js';
import { GameSimulation } from './shared/game/simulation.js';

/**
 * Shared singleton session state across Feed (`scenes/feed.js`) and Detail (`scenes/detail.js`).
 * - Holds the single `GameSimulation` instance, sprite loader, offline MP3 audio,
 *   non-skippable ceremony player, and Douyin cloud archive for fastest victory time + best stage.
 * - Feed tap button is click-only with no gameplay side effects; Detail always starts fresh at Stage 1.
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

  // Retained as a no-op stub: Feed button is click-only with no chomp/XP/progress side effects.
  function feedSingleTapChomp() {
    return 0;
  }

  function prepareDetailAssets() {
    sprites.enableDetailAssets();
    if (sim.mode !== 'title') {
      void sprites.loadForPlayerStage(sim.player.stage, { prefetchNext: false });
    }
  }

  /**
   * Starts or resumes a full Detail gameplay run from Stage 1 (eaten 0, xp 0).
   */
  function enterDetailGameplay() {
    audio.unlock();
    sprites.enableDetailAssets();
    if (!hasStartedDetailRun || sim.mode === 'title') {
      hasStartedDetailRun = true;
      sim.startNewGame();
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

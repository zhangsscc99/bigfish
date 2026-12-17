import { SpriteLoader } from '../assets/spriteLoader.js';
import { BALANCE, JOYSTICK_CONFIG, STAGES } from '../config/stages.js';
import { SoundFX } from './audio.js';
import { InputController } from './input.js';
import { GameRenderer } from './renderer.js';
import { GameSimulation } from './simulation.js';

/**
 * Top-level game engine coordinating simulation, Canvas 2D rendering,
 * input, lazy sprite loading, audio, HUD sync, and diagnostics.
 */
export class GameEngine {
  constructor(canvas, hud) {
    this.canvas = canvas;
    this.hud = hud;
    this.spriteLoader = new SpriteLoader();
    this.audio = new SoundFX();
    this.renderer = new GameRenderer(canvas, this.spriteLoader);

    this.sim = new GameSimulation({
      onEat: (preyStage) => this.audio.playEat(preyStage),
      onEvolve: (newStage) => this.audio.playEvolve(newStage === 8),
      onHit: (remainingLives) => {
        this.audio.playHurt(remainingLives);
        this.hud.sync(this.sim.getSnapshot());
        this.hud.triggerLifeLostFeedback();
      },
      onDeath: () => {
        this.audio.playDeath();
        this.hud.resetJoystick();
        this.input.clear();
      },
      onStageChange: (stageNum) => {
        this.spriteLoader.loadForPlayerStage(stageNum, { prefetchNext: false });
      },
      onPrefetchNext: (stageNum) => {
        this.spriteLoader.loadForPlayerStage(stageNum, { prefetchNext: true });
      },
      onModeChange: (mode) => {
        if (mode !== 'playing' && mode !== 'freeroam') {
          this.hud.resetJoystick();
          this.input.clear();
        }
        this.hud.sync(this.sim.getSnapshot());
        if (mode === 'playing') {
          this.audio.unlock();
        }
      },
    });

    this.input = new InputController(() => {
      this.audio.unlock();
    });

    this.hud.bindActions({
      onStart: () => this.startNewGame(),
      onRestart: () => this.startNewGame(),
      onContinue: () => this.sim.continueFreeRoam(),
      onToggleMute: () => this.audio.toggleMute(),
      onJoystickVector: (x, y) => this.input.setJoystickVector(x, y),
    });

    // FPS tracking (rolling window)
    this._rafId = null;
    this._lastTs = 0;
    this._frameTimes = [];
    this._fps = 60;
    this._hudSyncAccum = 0;

    this._onResize = () => this._handleResize();
    window.addEventListener('resize', this._onResize);
    this._handleResize();
    this._exposeDebugApi();
  }

  async init() {
    // Load only Stage 1's active ecosystem (Tadpole, Frog, Goldfish) on startup!
    await this.spriteLoader.loadForPlayerStage(1, { prefetchNext: false });
    this.hud.sync(this.sim.getSnapshot());
    this._lastTs = performance.now();
    const tick = (ts) => {
      this._rafId = requestAnimationFrame(tick);
      const rawDt = Math.max(0, (ts - this._lastTs) / 1000);
      this._lastTs = ts;

      if (rawDt > 0 && rawDt < 0.25) {
        this._frameTimes.push(rawDt);
        if (this._frameTimes.length > 60) this._frameTimes.shift();
        const avgDt =
          this._frameTimes.reduce((acc, v) => acc + v, 0) / this._frameTimes.length;
        this._fps = avgDt > 0 ? Math.round(1 / avgDt) : 60;
      }

      const inputVec = this.input.getVector();
      this.sim.step(rawDt, inputVec);
      this.renderer.render(this.sim);

      this._hudSyncAccum += rawDt;
      if (this._hudSyncAccum >= 0.08) {
        this._hudSyncAccum = 0;
        this.hud.sync(this.sim.getSnapshot());
      }
    };
    this._rafId = requestAnimationFrame(tick);
  }

  startNewGame(seed = null) {
    this.audio.unlock();
    this.input.clear();
    this.hud.resetJoystick();
    this.sim.startNewGame(seed);
    this.hud.sync(this.sim.getSnapshot());
  }

  _handleResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.resize(w, h);
    this.sim.setViewport(w, h);
  }

  _exposeDebugApi() {
    // Read/test API for Playwright E2E verification.
    // Collision and evolution ALWAYS go through real simulation physics!
    window.__BIGFISH_DEBUG__ = {
      getState: () => ({
        ...this.sim.getSnapshot(),
        fps: this._fps,
        loadedSprites: this.spriteLoader.getLoadedSlugs(),
      }),
      getConfig: () => STAGES,
      getBalance: () => BALANCE,
      getJoystickConfig: () => JOYSTICK_CONFIG,
      getInputVector: () => this.input.getVector(),
      startGame: (seed = 42) => {
        this.startNewGame(seed);
      },
      clearCreatures: () => {
        this.sim.clearCreatures();
      },
      setStartGrace: (seconds) => {
        this.sim.startGraceTimer = Math.max(0, seconds);
      },
      setInvuln: (seconds) => {
        this.sim.player.invulnTimer = Math.max(0, seconds);
      },
      spawnCreature: (opts) => {
        const c = this.sim.spawnTestCreature(opts);
        this.spriteLoader.ensureStageLoaded(c.stage, { includeSheets: true });
        return { id: c.id, stage: c.stage, x: c.x, y: c.y };
      },
      stepSeconds: (seconds, dir = { x: 0, y: 0 }) => {
        const dt = 1 / 60;
        const steps = Math.max(1, Math.round(seconds / dt));
        const len = Math.hypot(dir.x, dir.y);
        const vec = len > 1e-4 ? { x: dir.x / len, y: dir.y / len, active: true } : { x: 0, y: 0, active: false };
        for (let i = 0; i < steps; i++) {
          this.sim.step(dt, vec);
        }
        this.renderer.render(this.sim);
        this.hud.sync(this.sim.getSnapshot());
        return this.sim.getSnapshot();
      },
    };
  }

  destroy() {
    if (this._rafId) cancelAnimationFrame(this._rafId);
    window.removeEventListener('resize', this._onResize);
    this.input.destroy();
  }
}

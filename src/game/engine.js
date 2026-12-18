import { SpriteLoader } from '../assets/spriteLoader.js';
import { BALANCE, JOYSTICK_CONFIG, STAGES } from '../config/stages.js';
import { SoundFX } from './audio.js';
import { InputController } from './input.js';
import { GameRenderer, computeCreatureRenderAngle } from './renderer.js';
import { GameSimulation } from './simulation.js';

const PERF_RING_SIZE = 180;

/**
 * Top-level game engine coordinating simulation, Canvas 2D rendering,
 * input, display-matched lazy sprite loading, audio, dirty-checked HUD sync,
 * and lightweight debug performance diagnostics.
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
        this.hud.sync(this.sim.getHudState());
        this.hud.triggerLifeLostFeedback();
      },
      onDeath: () => {
        this.audio.playDeath();
        this.hud.resetJoystick();
        this.input.clear();
      },
      onStageChange: (stageNum) => {
        this.spriteLoader.loadForPlayerStage(stageNum, { prefetchNext: false });
        this.spriteLoader.pruneUnusedStages(stageNum, this.sim.creatures);
      },
      onPrefetchNext: (stageNum) => {
        this.spriteLoader.loadForPlayerStage(stageNum, { prefetchNext: true });
      },
      onModeChange: (mode) => {
        if (mode !== 'playing' && mode !== 'freeroam') {
          this.hud.resetJoystick();
          this.input.clear();
        }
        this.hud.sync(this.sim.getHudState());
        if (mode === 'playing') {
          this.audio.unlock();
        }
        this.audio.syncBgmForMode(mode);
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

    // Zero-allocation rolling frame-time ring buffer (for FPS + debug telemetry)
    this._rafId = null;
    this._lastTs = 0;
    this._frameMsRing = new Float64Array(PERF_RING_SIZE);
    this._frameRingIdx = 0;
    this._frameRingCount = 0;
    this._frameMsSum = 0;
    this._fps = 60;
    this._hudSyncAccum = 0;
    this._pruneAccum = 0;

    // Optional debug-only lightweight FPS badge (disabled by default; enabled via ?fps=1 or debug API)
    this._perfBadgeEl = null;
    this._perfBadgeAccum = 0;

    this._onResize = () => this._handleResize();
    window.addEventListener('resize', this._onResize);
    this._handleResize();
    this._exposeDebugApi();

    if (new URLSearchParams(window.location.search).get('fps') === '1') {
      this.setPerfOverlay(true);
    }
  }

  async init() {
    // Load only Stage 1's active ecosystem (Tadpole, Frog, Goldfish) on startup!
    await this.spriteLoader.loadForPlayerStage(1, { prefetchNext: false });
    this.hud.sync(this.sim.getHudState());
    this._lastTs = performance.now();
    const tick = (ts) => {
      this._rafId = requestAnimationFrame(tick);
      const rawDtMs = Math.max(0, ts - this._lastTs);
      this._lastTs = ts;
      const rawDt = rawDtMs / 1000;

      if (rawDtMs > 0 && rawDtMs < 2000) {
        if (this._frameRingCount === PERF_RING_SIZE) {
          this._frameMsSum -= this._frameMsRing[this._frameRingIdx];
        } else {
          this._frameRingCount++;
        }
        this._frameMsRing[this._frameRingIdx] = rawDtMs;
        this._frameMsSum += rawDtMs;
        this._frameRingIdx = (this._frameRingIdx + 1) % PERF_RING_SIZE;
        const avgMs = this._frameMsSum / this._frameRingCount;
        this._fps = avgMs > 0 ? Math.round(1000 / avgMs) : 60;
      }

      // The full-screen victory scene owns rendering until restart or free roam.
      if (this.sim.mode !== 'victory') {
        this.sim.step(rawDt, this.input.getVector());
        this.renderer.render(this.sim);
      }

      this._hudSyncAccum += rawDt;
      if (this._hudSyncAccum >= 0.08) {
        this._hudSyncAccum = 0;
        this.hud.sync(this.sim.getHudState());
      }

      // Periodically prune GPU textures of lower stages once all old lower-stage fish have despawned
      this._pruneAccum += rawDt;
      if (this._pruneAccum >= 2.0) {
        this._pruneAccum = 0;
        this.spriteLoader.pruneUnusedStages(this.sim.player.stage, this.sim.creatures);
      }

      if (this._perfBadgeEl) {
        this._perfBadgeAccum += rawDt;
        if (this._perfBadgeAccum >= 0.25) {
          this._perfBadgeAccum = 0;
          const st = this.getPerfStats();
          this._perfBadgeEl.textContent = `${st.fps} fps · p95 ${st.p95Ms}ms · ${st.spriteRgbaMB}MB`;
        }
      }
    };
    this._rafId = requestAnimationFrame(tick);
  }

  startNewGame(seed = null) {
    this.audio.unlock();
    this.input.clear();
    this.hud.resetJoystick();
    this.sim.startNewGame(seed);
    this.audio.syncBgmForMode(this.sim.mode);
    this.spriteLoader.pruneUnusedStages(1, this.sim.creatures);
    this.hud.sync(this.sim.getHudState());
  }

  setPerfOverlay(enabled) {
    if (enabled && !this._perfBadgeEl) {
      const el = document.createElement('div');
      el.id = 'debug-fps-badge';
      el.style.cssText =
        'position:fixed;left:10px;bottom:10px;z-index:40;padding:3px 8px;border-radius:8px;' +
        'background:rgba(4,17,32,0.72);border:1px solid rgba(135,223,214,0.28);' +
        'color:#87dfd6;font:600 11px/1.3 ui-monospace,SFMono-Regular,Menlo,monospace;' +
        'pointer-events:none;font-variant-numeric:tabular-nums;';
      document.body.appendChild(el);
      this._perfBadgeEl = el;
    } else if (!enabled && this._perfBadgeEl) {
      this._perfBadgeEl.remove();
      this._perfBadgeEl = null;
    }
  }

  resetPerfStats() {
    this._frameRingIdx = 0;
    this._frameRingCount = 0;
    this._frameMsSum = 0;
  }

  getPerfStats() {
    const n = this._frameRingCount;
    const mem = this.spriteLoader.getMemoryStats();
    if (n === 0) {
      return {
        samples: 0,
        fps: this._fps,
        avgMs: 0,
        p50Ms: 0,
        p95Ms: 0,
        p99Ms: 0,
        maxMs: 0,
        longFrames33: 0,
        longFrames33Pct: 0,
        spriteRgbaMB: mem.totalRgbaMB,
        canvasSize: `${this.canvas.width}x${this.canvas.height}`,
        dpr: this.renderer.dpr,
      };
    }
    const vals = new Array(n);
    let long33 = 0;
    for (let i = 0; i < n; i++) {
      const v = this._frameMsRing[i];
      vals[i] = v;
      if (v > 33.33) long33++;
    }
    vals.sort((a, b) => a - b);
    const pct = (p) => vals[Math.min(n - 1, Math.floor((p / 100) * n))];
    const avgMs = this._frameMsSum / n;
    return {
      samples: n,
      fps: Number((1000 / avgMs).toFixed(1)),
      avgMs: Number(avgMs.toFixed(2)),
      p50Ms: Number(pct(50).toFixed(2)),
      p95Ms: Number(pct(95).toFixed(2)),
      p99Ms: Number(pct(99).toFixed(2)),
      maxMs: Number(vals[n - 1].toFixed(2)),
      longFrames33: long33,
      longFrames33Pct: Number(((long33 / n) * 100).toFixed(2)),
      spriteRgbaMB: mem.totalRgbaMB,
      canvasSize: `${this.canvas.width}x${this.canvas.height}`,
      dpr: this.renderer.dpr,
    };
  }

  _handleResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.resize(w, h);
    this.spriteLoader.setViewportMetrics(w, h, this.renderer.dpr);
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
      getRenderAngle: (slug, heading) => computeCreatureRenderAngle(slug, heading),
      getInputVector: () => this.input.getVector(),
      getPerfStats: () => this.getPerfStats(),
      getAudioState: () => this.audio.getBgmState(),
      getCeremonyStats: () => this.hud.getCeremonyStats(),
      resetPerfStats: () => this.resetPerfStats(),
      getSpriteMemoryStats: () => this.spriteLoader.getMemoryStats(),
      setPerfOverlay: (enabled) => this.setPerfOverlay(Boolean(enabled)),
      startGame: (seed = 42) => {
        this.startNewGame(seed);
      },
      continueFreeRoam: () => {
        this.sim.continueFreeRoam();
        this.hud.sync(this.sim.getHudState());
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
        this.hud.sync(this.sim.getHudState());
        return this.sim.getSnapshot();
      },
    };
  }

  destroy() {
    if (this._rafId) cancelAnimationFrame(this._rafId);
    window.removeEventListener('resize', this._onResize);
    this.setPerfOverlay(false);
    this.audio.destroy();
    this.input.destroy();
  }
}

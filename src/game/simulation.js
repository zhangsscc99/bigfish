import {
  BALANCE,
  MAX_STAGE,
  SPAWN_TABLES,
  STAGES,
  getStageConfig,
} from '../config/stages.js';

function createRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function normalizeAngle(rad) {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class GameSimulation {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.seed = (Date.now() & 0xffffffff) >>> 0;
    this.rng = createRng(this.seed);

    this.mode = 'title'; // 'title' | 'playing' | 'dying' | 'gameover' | 'victory' | 'freeroam'
    this.time = 0;
    this.survivedSeconds = 0;
    this.startGraceTimer = 0;
    this.deathTimer = 0;
    this.hurtFlashTimer = 0;
    this.shakeTimer = 0;

    this.nextCreatureId = 1;
    this.creatures = [];
    this.particles = [];
    this.floatingTexts = [];
    this.shockwaves = [];
    this.warnings = [];

    this.viewportW = 1280;
    this.viewportH = 720;

    this.player = this._createInitialPlayer();
    this.camera = {
      x: 0,
      y: 0,
      viewShortUnits: getStageConfig(1).viewShortUnits,
    };

    this.stats = {
      eatenCount: 0,
      totalXp: 0,
      killedByStage: null,
      killedByName: null,
      eatenByStage: {},
    };

    this.toast = null; // { text, subtext, timer, maxTimer, color }
    this._wakeAccum = 0;

    // Reusable lightweight HUD projection (avoids cloning creatures/warnings every 80ms)
    this._hudState = {
      mode: 'title',
      survivedSeconds: 0,
      player: {
        stage: 1,
        name: '蝌蚪',
        xp: 0,
        xpToNext: 40,
        lives: BALANCE.maxLives,
        maxLives: BALANCE.maxLives,
      },
      stats: {
        eatenCount: 0,
        killedByName: null,
      },
    };

    this._populateBackdrop();
  }

  _createInitialPlayer() {
    return {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      knockVx: 0,
      knockVy: 0,
      knockLockTimer: 0,
      stage: 1,
      xp: 0,
      lives: BALANCE.maxLives,
      maxLives: BALANCE.maxLives,
      heading: 0, // Full 360° top-down facing angle in radians (0 = +X right)
      facing: 1, // Legacy horizontal sign derived from heading
      tilt: 0,
      animFrame: 0,
      bitePop: 0,
      invulnTimer: 0,
      invulnKind: 'none', // 'none' | 'evolve' | 'hit'
      alive: true,
    };
  }

  setSeed(seed) {
    this.seed = (Number(seed) >>> 0) || 1;
    this.rng = createRng(this.seed);
  }

  setViewport(width, height) {
    this.viewportW = Math.max(240, width);
    this.viewportH = Math.max(240, height);
  }

  getPpu() {
    return Math.min(this.viewportW, this.viewportH) / this.camera.viewShortUnits;
  }

  getHalfViewUnits() {
    const ppu = this.getPpu();
    return {
      halfW: this.viewportW / ppu / 2,
      halfH: this.viewportH / ppu / 2,
      ppu,
    };
  }

  _populateBackdrop() {
    this.creatures = [];
    for (let i = 0; i < 14; i++) {
      this._spawnCreature({ initialScatter: true, allowPredators: true });
    }
  }

  startNewGame(seed = null) {
    if (seed !== null) {
      this.setSeed(seed);
    }
    this.mode = 'playing';
    this.survivedSeconds = 0;
    this.startGraceTimer = BALANCE.startGraceSeconds;
    this.deathTimer = 0;
    this.hurtFlashTimer = 0;
    this.shakeTimer = 0;
    this.player = this._createInitialPlayer();
    this.camera.x = 0;
    this.camera.y = 0;
    this.camera.viewShortUnits = getStageConfig(1).viewShortUnits;

    this.creatures = [];
    this.particles = [];
    this.floatingTexts = [];
    this.shockwaves = [];
    this.warnings = [];
    this.toast = null;

    this.stats = {
      eatenCount: 0,
      totalXp: 0,
      killedByStage: null,
      killedByName: null,
      eatenByStage: {},
    };

    // Initial welcoming ecosystem: edible prey nearby, predators kept safely outside view
    for (let i = 0; i < 10; i++) {
      this._spawnCreature({ initialScatter: true, allowPredators: false });
    }
    for (let i = 0; i < 2; i++) {
      this._spawnCreature({ initialScatter: false, forcePredator: true });
    }

    this.callbacks.onStageChange?.(1);
    this.callbacks.onModeChange?.(this.mode);
  }

  continueFreeRoam() {
    if (this.mode !== 'victory') return;
    this.mode = 'freeroam';
    this.player.invulnTimer = 0;
    this.callbacks.onModeChange?.(this.mode);
  }

  _randRange(min, max) {
    return min + this.rng() * (max - min);
  }

  _pickStageForSpawn({ allowPredators = true, forcePredator = false } = {}) {
    const pStage = this.player.stage;
    const table = SPAWN_TABLES[pStage] || SPAWN_TABLES[1];

    const predatorCount = this.creatures.filter((c) => c.stage > pStage).length;
    const maxPred = pStage === 1 ? BALANCE.maxPredatorsStage1 : BALANCE.maxPredatorsDefault;

    let candidates = table;
    if (forcePredator) {
      candidates = table.filter((e) => e.stage > pStage);
      if (candidates.length === 0) candidates = table;
    } else if (!allowPredators || predatorCount >= maxPred || this.startGraceTimer > 0) {
      const edible = table.filter((e) => e.stage <= pStage);
      if (edible.length > 0) candidates = edible;
    }

    let totalW = 0;
    for (const c of candidates) totalW += c.weight;
    let r = this.rng() * totalW;
    for (const c of candidates) {
      r -= c.weight;
      if (r <= 0) return c.stage;
    }
    return candidates[candidates.length - 1].stage;
  }

  _spawnCreature({ initialScatter = false, allowPredators = true, forcePredator = false } = {}) {
    const stageNum = this._pickStageForSpawn({ allowPredators, forcePredator });
    const cCfg = getStageConfig(stageNum);
    const pCfg = getStageConfig(this.player.stage);
    const isPredator = stageNum > this.player.stage;
    const { halfW, halfH } = this.getHalfViewUnits();
    const viewShort = this.camera.viewShortUnits;

    let x = 0;
    let y = 0;
    let dirX = 1;
    let dirY = 0;

    if (initialScatter) {
      // Place gently around the initial viewport, never overlapping the player spawn center
      const angle = this.rng() * Math.PI * 2;
      const minR = Math.max(pCfg.hitRadius + cCfg.hitRadius + pCfg.length * 1.15, viewShort * 0.28);
      const maxR = Math.hypot(halfW, halfH) * 0.92;
      const dist = this._randRange(minR, Math.max(minR + 0.5, maxR));
      x = this.camera.x + Math.cos(angle) * dist;
      y = this.camera.y + Math.sin(angle) * dist;
      const moveAngle = this.rng() * Math.PI * 2;
      dirX = Math.cos(moveAngle);
      dirY = Math.sin(moveAngle);
    } else {
      // Spawn outside current viewport; bias toward player's travel direction for infinite exploration
      const pSpeed = Math.hypot(this.player.vx, this.player.vy);
      let edge;
      if (pSpeed > pCfg.playerSpeed * 0.25 && this.rng() < 0.58) {
        if (Math.abs(this.player.vx) >= Math.abs(this.player.vy)) {
          edge = this.player.vx >= 0 ? 'right' : 'left';
        } else {
          edge = this.player.vy >= 0 ? 'bottom' : 'top';
        }
      } else {
        const edges = ['left', 'right', 'top', 'bottom'];
        edge = edges[Math.floor(this.rng() * edges.length)];
      }

      // Predators spawn further out so the edge warning ALWAYS fires before screen entry
      const padMin = isPredator ? viewShort * 0.64 + cCfg.hitRadius : viewShort * 0.18 + cCfg.hitRadius;
      const padMax = isPredator ? viewShort * 0.98 + cCfg.hitRadius : viewShort * 0.54 + cCfg.hitRadius;
      const pad = this._randRange(padMin, padMax);

      if (edge === 'left') {
        x = this.camera.x - halfW - pad;
        y = this.camera.y + this._randRange(-halfH * 0.9, halfH * 0.9);
      } else if (edge === 'right') {
        x = this.camera.x + halfW + pad;
        y = this.camera.y + this._randRange(-halfH * 0.9, halfH * 0.9);
      } else if (edge === 'top') {
        x = this.camera.x + this._randRange(-halfW * 0.9, halfW * 0.9);
        y = this.camera.y - halfH - pad;
      } else {
        x = this.camera.x + this._randRange(-halfW * 0.9, halfW * 0.9);
        y = this.camera.y + halfH + pad;
      }

      // Aim across the viewport (broad band, never directly sniping player)
      const targetX = this.camera.x + this._randRange(-halfW * 0.65, halfW * 0.65);
      const targetY = this.camera.y + this._randRange(-halfH * 0.65, halfH * 0.65);
      const tx = targetX - x;
      const ty = targetY - y;
      const tLen = Math.hypot(tx, ty) || 1;
      dirX = tx / tLen;
      dirY = ty / tLen;
    }

    const baseSpeed = isPredator
      ? pCfg.playerSpeed * this._randRange(BALANCE.predatorCruiseMinRatio, BALANCE.predatorCruiseMaxRatio)
      : pCfg.playerSpeed * this._randRange(BALANCE.preySpeedMinRatio, BALANCE.preySpeedMaxRatio);

    const creature = {
      id: this.nextCreatureId++,
      stage: stageNum,
      slug: cCfg.slug,
      name: cCfg.name,
      x,
      y,
      vx: dirX * baseSpeed,
      vy: dirY * baseSpeed,
      baseSpeed,
      heading: Math.atan2(dirY, dirX),
      renderHeading: Math.atan2(dirY, dirX),
      facing: dirX < 0 ? -1 : 1,
      tilt: 0,
      animFrame: this.rng() * 36,
      swayPhase: this.rng() * Math.PI * 2,
      swayFreq: this._randRange(1.1, 2.2),
      swayAmp: this._randRange(0.18, 0.42),
      enteredScreen: initialScatter,
      entrySlowTimer: 0,
    };

    this.creatures.push(creature);
    return creature;
  }

  /**
   * Test/debug helper: spawns a real creature at an explicit offset relative to the player.
   * Uses the exact same collision & AI loop — does NOT bypass real collision or physics.
   */
  spawnTestCreature({ stage, offsetX, offsetY, vx = 0, vy = 0 }) {
    const stageNum = clamp(Math.round(stage), 1, MAX_STAGE);
    const cCfg = getStageConfig(stageNum);
    const speed = Math.hypot(vx, vy);
    const creature = {
      id: this.nextCreatureId++,
      stage: stageNum,
      slug: cCfg.slug,
      name: cCfg.name,
      x: this.player.x + offsetX,
      y: this.player.y + offsetY,
      vx,
      vy,
      baseSpeed: speed,
      heading: speed > 1e-4 ? Math.atan2(vy, vx) : 0,
      renderHeading: speed > 1e-4 ? Math.atan2(vy, vx) : 0,
      facing: vx < -1e-4 ? -1 : 1,
      tilt: 0,
      animFrame: 0,
      swayPhase: 0,
      swayFreq: 0,
      swayAmp: 0,
      enteredScreen: false,
      entrySlowTimer: 0,
      manualTest: true,
    };
    this.creatures.push(creature);
    return creature;
  }

  clearCreatures() {
    this.creatures = [];
    this.warnings = [];
  }

  _emitEatEffects(x, y, xpGain, color, count = 10) {
    for (let i = 0; i < count; i++) {
      const ang = this.rng() * Math.PI * 2;
      const spd = this._randRange(0.8, 3.2) * (this.camera.viewShortUnits / 8.5);
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        radius: this._randRange(2.0, 4.6),
        life: 0,
        maxLife: this._randRange(0.35, 0.65),
        color: i % 3 === 0 ? '#ffcf80' : color,
      });
    }
    this.floatingTexts.push({
      x,
      y,
      text: `+${xpGain}`,
      color: '#ffcf80',
      life: 0,
      maxLife: 0.9,
      scale: 1,
    });
  }

  _emitEvolutionEffects(stageCfg) {
    const x = this.player.x;
    const y = this.player.y;
    const scaleFactor = this.camera.viewShortUnits / 8.5;

    this.shockwaves.push({
      x,
      y,
      radius: stageCfg.hitRadius * 0.8,
      maxRadius: this.camera.viewShortUnits * 0.45,
      life: 0,
      maxLife: 0.78,
      color: stageCfg.stage === MAX_STAGE ? '#ffcf80' : '#87dfd6',
    });

    for (let i = 0; i < 26; i++) {
      const ang = (i / 26) * Math.PI * 2 + this._randRange(-0.1, 0.1);
      const spd = this._randRange(1.8, 5.2) * scaleFactor;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        radius: this._randRange(2.4, 5.6),
        life: 0,
        maxLife: this._randRange(0.55, 0.95),
        color: i % 2 === 0 ? '#ffcf80' : '#87dfd6',
      });
    }

    this.toast = {
      text: stageCfg.stage === MAX_STAGE ? '腾海化龙 · 终阶达成' : `进化 · 第 ${stageCfg.stage} 阶 ${stageCfg.name}`,
      subtext:
        stageCfg.stage === MAX_STAGE
          ? '神龙现世 · 纵横沧溟'
          : `体长 ${stageCfg.length.toFixed(2)}× · 可吞噬 ${stageCfg.name} 及以下生物`,
      timer: 0,
      maxTimer: 2.3,
      color: stageCfg.stage === MAX_STAGE ? '#ffcf80' : '#87dfd6',
    };
  }

  _emitHitEffects(x, y, remainingLives) {
    const scaleFactor = this.camera.viewShortUnits / 8.5;
    this.shockwaves.push({
      x,
      y,
      radius: 0.25,
      maxRadius: this.camera.viewShortUnits * 0.28,
      life: 0,
      maxLife: 0.45,
      color: '#ff6b6b',
    });
    for (let i = 0; i < 16; i++) {
      const ang = this.rng() * Math.PI * 2;
      const spd = this._randRange(1.4, 4.2) * scaleFactor;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        radius: this._randRange(2.2, 4.8),
        life: 0,
        maxLife: this._randRange(0.35, 0.62),
        color: i % 2 === 0 ? '#ff6b6b' : '#ffcf80',
      });
    }
    this.floatingTexts.push({
      x,
      y: y - this.camera.viewShortUnits * 0.04,
      text: `-1 命 (余 ${remainingLives})`,
      color: '#ff7a7a',
      life: 0,
      maxLife: 1.05,
      scale: 1.1,
    });
  }

  _emitDeathEffects(x, y) {
    const scaleFactor = this.camera.viewShortUnits / 8.5;
    this.shockwaves.push({
      x,
      y,
      radius: 0.3,
      maxRadius: this.camera.viewShortUnits * 0.32,
      life: 0,
      maxLife: 0.58,
      color: '#ff6464',
    });
    for (let i = 0; i < 20; i++) {
      const ang = this.rng() * Math.PI * 2;
      const spd = this._randRange(1.2, 4.4) * scaleFactor;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        radius: this._randRange(2.5, 5.4),
        life: 0,
        maxLife: this._randRange(0.42, 0.72),
        color: i % 2 === 0 ? '#ff6b6b' : '#ffb88c',
      });
    }
  }

  step(dt, inputVec) {
    const clampedDt = Math.min(0.05, Math.max(0, dt));
    this.time += clampedDt;

    if (this.mode === 'title') {
      this._stepBackdrop(clampedDt);
      return;
    }

    if (this.mode === 'dying') {
      this.deathTimer -= clampedDt;
      if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - clampedDt);
      if (this.hurtFlashTimer > 0) this.hurtFlashTimer = Math.max(0, this.hurtFlashTimer - clampedDt);
      this._stepEffects(clampedDt);
      this._stepCreatures(clampedDt * 0.35);
      if (this.deathTimer <= 0) {
        this.mode = 'gameover';
        this.callbacks.onModeChange?.(this.mode);
      }
      return;
    }

    if (this.mode === 'gameover') {
      this._stepEffects(clampedDt);
      this._stepCreatures(clampedDt * 0.3);
      return;
    }

    if (this.mode === 'victory') {
      // Majestic soaring Shenlong backdrop behind the victory overlay
      this.player.animFrame = (this.player.animFrame + clampedDt * 20) % 36;
      const pCfg = getStageConfig(this.player.stage);
      this.player.vx = pCfg.playerSpeed * 0.22;
      this.player.vy = Math.sin(this.time * 0.9) * pCfg.playerSpeed * 0.08;
      this.player.x += this.player.vx * clampedDt;
      this.player.y += this.player.vy * clampedDt;
      this.player.heading = Math.atan2(this.player.vy, this.player.vx);
      this.player.facing = 1;
      this.camera.x += (this.player.x - this.camera.x) * Math.min(1, clampedDt * 5);
      this.camera.y += (this.player.y - this.camera.y) * Math.min(1, clampedDt * 5);
      this.camera.viewShortUnits += (pCfg.viewShortUnits - this.camera.viewShortUnits) * Math.min(1, clampedDt * 3);
      this._stepCreatures(clampedDt);
      this._stepEffects(clampedDt);
      this._maintainPopulation();
      this.warnings = [];
      return;
    }

    // Active playing or freeroam
    if (this.mode === 'playing') {
      this.survivedSeconds += clampedDt;
    }
    if (this.startGraceTimer > 0) {
      this.startGraceTimer = Math.max(0, this.startGraceTimer - clampedDt);
    }
    if (this.player.invulnTimer > 0) {
      this.player.invulnTimer = Math.max(0, this.player.invulnTimer - clampedDt);
      if (this.player.invulnTimer === 0) {
        this.player.invulnKind = 'none';
      }
    }
    if (this.hurtFlashTimer > 0) {
      this.hurtFlashTimer = Math.max(0, this.hurtFlashTimer - clampedDt);
    }
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - clampedDt);
    }
    if (this.player.bitePop > 0) {
      this.player.bitePop = Math.max(0, this.player.bitePop - clampedDt * 5.5);
    }

    this._stepPlayer(clampedDt, inputVec);
    this._stepCamera(clampedDt);
    this._stepCreatures(clampedDt);
    this._checkCollisions();
    this._maintainPopulation();
    this._computeEdgeWarnings();
    this._stepEffects(clampedDt);
  }

  _stepBackdrop(dt) {
    this.player.animFrame = (this.player.animFrame + dt * 18) % 36;
    this.camera.x += dt * 0.52;
    this.player.x = this.camera.x;
    this.player.y = this.camera.y + Math.sin(this.time * 1.1) * 0.25;
    this._stepCreatures(dt);
    this._maintainPopulation();
  }

  _stepPlayer(dt, inputVec) {
    const pCfg = getStageConfig(this.player.stage);
    const mag = inputVec.active ? clamp(Math.hypot(inputVec.x, inputVec.y), 0, 1) : 0;
    const isMoving = inputVec.active && mag > 1e-4;

    if (this.player.knockLockTimer > 0) {
      this.player.knockLockTimer = Math.max(0, this.player.knockLockTimer - dt);
    }

    const steerScale = this.player.knockLockTimer > 0 ? 0.35 : 1.0;
    const targetVx = isMoving ? inputVec.x * pCfg.playerSpeed * steerScale : 0;
    const targetVy = isMoving ? inputVec.y * pCfg.playerSpeed * steerScale : 0;

    // Direction-aware crisp steering: boost velocity convergence on sharp turns & 180° U-turns
    // so changing direction feels immediate and drift-free, while braking crisply on release.
    let response;
    if (isMoving) {
      const curSpeed = Math.hypot(this.player.vx, this.player.vy);
      if (curSpeed > pCfg.playerSpeed * 0.06) {
        const dot = clamp(
          (this.player.vx / curSpeed) * (inputVec.x / mag) +
            (this.player.vy / curSpeed) * (inputVec.y / mag),
          -1,
          1
        );
        response = BALANCE.steerBaseResponse + (1 - dot) * BALANCE.steerTurnBoost;
      } else {
        response = BALANCE.steerStartResponse;
      }
    } else {
      response = BALANCE.brakeResponse;
    }

    const blend = 1 - Math.exp(-response * dt);
    this.player.vx += (targetVx - this.player.vx) * blend;
    this.player.vy += (targetVy - this.player.vy) * blend;

    if (!isMoving && Math.hypot(this.player.vx, this.player.vy) < pCfg.playerSpeed * 0.025) {
      this.player.vx = 0;
      this.player.vy = 0;
    }

    // Decay knockback impulse smoothly
    const knockDecay = Math.exp(-BALANCE.hitKnockbackDecay * dt);
    this.player.knockVx *= knockDecay;
    this.player.knockVy *= knockDecay;
    if (Math.hypot(this.player.knockVx, this.player.knockVy) < pCfg.playerSpeed * 0.02) {
      this.player.knockVx = 0;
      this.player.knockVy = 0;
    }

    const totalVx = this.player.vx + this.player.knockVx;
    const totalVy = this.player.vy + this.player.knockVy;

    this.player.x += totalVx * dt;
    this.player.y += totalVy * dt;

    // Full 360° top-down heading tracks joystick direction immediately along the shortest arc
    if (isMoving) {
      const targetHeading = Math.atan2(inputVec.y, inputVec.x);
      const diff = normalizeAngle(targetHeading - this.player.heading);
      if (Math.abs(diff) < 0.005) {
        this.player.heading = targetHeading;
      } else {
        const turnBlend = 1 - Math.exp(-BALANCE.headingTurnResponse * dt);
        this.player.heading = normalizeAngle(this.player.heading + diff * turnBlend);
      }
    } else if (Math.hypot(this.player.vx, this.player.vy) > pCfg.playerSpeed * 0.08) {
      const velHeading = Math.atan2(this.player.vy, this.player.vx);
      const diff = normalizeAngle(velHeading - this.player.heading);
      this.player.heading = normalizeAngle(this.player.heading + diff * Math.min(1, dt * 16));
    }

    this.player.facing = Math.cos(this.player.heading) < 0 ? -1 : 1;
    this.player.tilt = 0;

    const speed = Math.hypot(totalVx, totalVy);
    const speedRatio = clamp(speed / pCfg.playerSpeed, 0, 1);

    // Advance 36-frame swim animation (15..24 fps scaling with speed)
    const fps = 15 + speedRatio * 9;
    this.player.animFrame = (this.player.animFrame + dt * fps) % 36;

    // Gentle wake micro-bubbles emerging behind the true 360° tail
    if (speedRatio > 0.22) {
      this._wakeAccum += dt * (4 + speedRatio * 6);
      while (this._wakeAccum >= 1) {
        this._wakeAccum -= 1;
        const tailOffset = pCfg.length * 0.42;
        const tailX = this.player.x - Math.cos(this.player.heading) * tailOffset;
        const tailY = this.player.y - Math.sin(this.player.heading) * tailOffset;
        this.particles.push({
          x: tailX + this._randRange(-0.15, 0.15) * pCfg.length,
          y: tailY + this._randRange(-0.15, 0.15) * pCfg.length,
          vx: -totalVx * 0.14,
          vy: -totalVy * 0.14,
          radius: this._randRange(1.4, 2.8),
          life: 0,
          maxLife: this._randRange(0.35, 0.6),
          color: 'rgba(135, 223, 214, 0.7)',
        });
      }
    }
  }

  _stepCamera(dt) {
    const pCfg = getStageConfig(this.player.stage);
    // Tight centered camera on player; smooth zoom out on evolution
    const follow = 1 - Math.exp(-20 * dt);
    this.camera.x += (this.player.x - this.camera.x) * follow;
    this.camera.y += (this.player.y - this.camera.y) * follow;

    const zoomBlend = 1 - Math.exp(-3.6 * dt);
    this.camera.viewShortUnits += (pCfg.viewShortUnits - this.camera.viewShortUnits) * zoomBlend;
  }

  _stepCreatures(dt) {
    const pCfg = getStageConfig(this.player.stage);
    const { halfW, halfH } = this.getHalfViewUnits();

    for (let i = 0; i < this.creatures.length; i++) {
      const c = this.creatures[i];
      const isPredator = c.stage > this.player.stage;

      if (!c.manualTest) {
        const insideX = Math.abs(c.x - this.camera.x) <= halfW;
        const insideY = Math.abs(c.y - this.camera.y) <= halfH;
        const insideNow = insideX && insideY;

        if (insideNow && !c.enteredScreen) {
          c.enteredScreen = true;
          if (isPredator) {
            c.entrySlowTimer = BALANCE.predatorEntryDuration;
          }
        }
        if (c.entrySlowTimer > 0) {
          c.entrySlowTimer = Math.max(0, c.entrySlowTimer - dt);
        }

        // Gentle organic weave
        c.swayPhase += dt * c.swayFreq;
        let steerAngle = c.heading + Math.sin(c.swayPhase) * c.swayAmp * 0.4;
        let desiredSpeed = c.baseSpeed;

        // Predators maintain fair speed cap & gentle curiosity (never faster than player!)
        if (isPredator) {
          const dx = this.player.x - c.x;
          const dy = this.player.y - c.y;
          const dist = Math.hypot(dx, dy);

          if (c.entrySlowTimer > 0) {
            // Guaranteed gentle entry speed when crossing screen border
            desiredSpeed = Math.min(desiredSpeed, pCfg.playerSpeed * BALANCE.predatorEntrySpeedRatio);
          } else if (
            this.mode === 'playing' &&
            this.startGraceTimer <= 0 &&
            this.player.invulnTimer <= 0 &&
            insideNow &&
            dist < this.camera.viewShortUnits * 0.44
          ) {
            // Mild steering nudge toward nearby player, strictly capped below player speed
            const toPlayer = Math.atan2(dy, dx);
            let diff = toPlayer - c.heading;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            const turnStep = (BALANCE.predatorChaseTurnRate ?? 0.6) * dt;
            c.heading += clamp(diff, -turnStep, turnStep);
            steerAngle = c.heading;
            desiredSpeed = Math.min(
              c.baseSpeed * 1.12,
              pCfg.playerSpeed * BALANCE.predatorChaseMaxRatio
            );
          }
        }

        c.vx = Math.cos(steerAngle) * desiredSpeed;
        c.vy = Math.sin(steerAngle) * desiredSpeed;
      }

      c.x += c.vx * dt;
      c.y += c.vy * dt;

      const speed = Math.hypot(c.vx, c.vy);
      if (speed > 0.05) {
        const targetAng = Math.atan2(c.vy, c.vx);
        const diff = normalizeAngle(targetAng - (c.renderHeading ?? c.heading));
        c.renderHeading = normalizeAngle((c.renderHeading ?? c.heading) + diff * Math.min(1, dt * 12));
        c.facing = Math.cos(c.renderHeading) < 0 ? -1 : 1;
      }
      c.tilt = 0;
      c.animFrame = (c.animFrame + dt * 20) % 36;
    }
  }

  _checkCollisions() {
    if (this.mode !== 'playing' && this.mode !== 'freeroam') return;

    const pCfg = getStageConfig(this.player.stage);

    for (let i = this.creatures.length - 1; i >= 0; i--) {
      const c = this.creatures[i];
      const cCfg = getStageConfig(c.stage);
      const dist = Math.hypot(c.x - this.player.x, c.y - this.player.y);

      if (c.stage <= this.player.stage) {
        // Edible: same stage OR lower stage!
        const eatThreshold = (pCfg.hitRadius + cCfg.hitRadius) * BALANCE.eatRadiusMultiplier;
        if (dist <= eatThreshold) {
          this.creatures.splice(i, 1);
          this._handleEatCreature(c, cCfg);
          if (this.mode === 'victory') break;
        }
      } else if (this.mode === 'playing' && this.player.invulnTimer <= 0) {
        // Predator: higher stage -> deduct 1 life (never eaten by player; only dies when 0 lives remain)
        const dangerThreshold = (pCfg.hitRadius + cCfg.hitRadius) * BALANCE.dangerRadiusMultiplier;
        if (dist <= dangerThreshold) {
          this._handlePlayerHit(c, cCfg, pCfg);
          break;
        }
      }
    }
  }

  _handleEatCreature(creature, cCfg) {
    const xpGain = cCfg.preyXp;
    this.stats.eatenCount += 1;
    this.stats.totalXp += xpGain;
    this.stats.eatenByStage[creature.stage] = (this.stats.eatenByStage[creature.stage] || 0) + 1;
    this.player.bitePop = 1.0;

    this._emitEatEffects(creature.x, creature.y, xpGain, cCfg.accentColor);
    this.callbacks.onEat?.(creature.stage, xpGain);

    if (this.mode === 'freeroam') return;

    const currentCfg = getStageConfig(this.player.stage);
    if (currentCfg.xpToNext === null) return;

    this.player.xp += xpGain;

    // Trigger prefetch once player passes 45% progress toward next stage
    if (this.player.xp >= currentCfg.xpToNext * 0.45) {
      this.callbacks.onPrefetchNext?.(this.player.stage);
    }

    // Handle evolution (supports multi-stage overflow if a huge bonus were ever earned)
    while (this.player.stage < MAX_STAGE) {
      const stCfg = getStageConfig(this.player.stage);
      if (stCfg.xpToNext === null || this.player.xp < stCfg.xpToNext) break;

      this.player.xp -= stCfg.xpToNext;
      this.player.stage += 1;
      if (BALANCE.healOnEvolve) {
        this.player.lives = this.player.maxLives;
      }
      this.player.invulnTimer = Math.max(this.player.invulnTimer, BALANCE.evolveInvulnSeconds);
      this.player.invulnKind = 'evolve';

      const newCfg = getStageConfig(this.player.stage);
      this._emitEvolutionEffects(newCfg);
      this.callbacks.onStageChange?.(this.player.stage);
      this.callbacks.onEvolve?.(this.player.stage);

      if (this.player.stage === MAX_STAGE) {
        this.player.xp = 0;
        this.mode = 'victory';
        this.callbacks.onModeChange?.(this.mode);
        break;
      }
    }
  }

  _handlePlayerHit(predator, predCfg, pCfg) {
    this.player.lives = Math.max(0, this.player.lives - 1);
    this.hurtFlashTimer = BALANCE.hitFlashSeconds;
    this.shakeTimer = BALANCE.hitShakeSeconds;

    if (this.player.lives <= 0) {
      this._handlePlayerDeath(predator, predCfg);
      return;
    }

    // Non-lethal hit: grant invulnerability window + smooth knockback away from predator
    this.player.invulnTimer = BALANCE.hitInvulnSeconds;
    this.player.invulnKind = 'hit';
    this.player.knockLockTimer = 0.14;

    let pushX = this.player.x - predator.x;
    let pushY = this.player.y - predator.y;
    const pushLen = Math.hypot(pushX, pushY);
    if (pushLen > 1e-4) {
      pushX /= pushLen;
      pushY /= pushLen;
    } else {
      // Exact overlap fallback: push away from player's facing direction
      pushX = -this.player.facing || -1;
      pushY = 0;
    }

    const knockSpeed = pCfg.playerSpeed * BALANCE.hitKnockbackSpeedRatio;
    this.player.knockVx = pushX * knockSpeed;
    this.player.knockVy = pushY * knockSpeed;
    // Dampen forward velocity toward predator so separation is immediate
    this.player.vx *= 0.2;
    this.player.vy *= 0.2;

    const midX = (this.player.x + predator.x) * 0.5;
    const midY = (this.player.y + predator.y) * 0.5;
    this._emitHitEffects(midX, midY, this.player.lives);
    this.callbacks.onHit?.(this.player.lives, predator.stage, predCfg.name);
  }

  _handlePlayerDeath(predator, predCfg) {
    this.player.alive = false;
    this.player.lives = 0;
    this.mode = 'dying';
    this.deathTimer = 0.62;
    this.shakeTimer = 0.36;
    this.stats.killedByStage = predator.stage;
    this.stats.killedByName = predCfg.name;
    this._emitDeathEffects(this.player.x, this.player.y);
    this.callbacks.onDeath?.(predator.stage, predCfg.name);
    this.callbacks.onModeChange?.(this.mode);
  }

  _maintainPopulation() {
    const { halfW, halfH } = this.getHalfViewUnits();
    const despawnX = halfW * 2.35 + this.camera.viewShortUnits * 0.4;
    const despawnY = halfH * 2.35 + this.camera.viewShortUnits * 0.4;

    // Recycle creatures that drifted far off-screen
    for (let i = this.creatures.length - 1; i >= 0; i--) {
      const c = this.creatures[i];
      if (c.manualTest) continue;
      const dx = Math.abs(c.x - this.camera.x);
      const dy = Math.abs(c.y - this.camera.y);
      if (dx > despawnX || dy > despawnY) {
        this.creatures.splice(i, 1);
      }
    }

    const target = this.mode === 'title' ? 14 : BALANCE.targetCreatureCount;
    let safety = 0;
    while (this.creatures.length < target && safety < 6) {
      this._spawnCreature({ initialScatter: false, allowPredators: true });
      safety += 1;
    }
  }

  /**
   * Computes viewport-edge dark-current warnings for approaching off-screen predators.
   * Shows ONLY an edge ripple along the viewport border — NO minimap, NO off-screen preview.
   */
  _computeEdgeWarnings() {
    this.warnings = [];
    if (this.mode !== 'playing') return;

    const { halfW, halfH, ppu } = this.getHalfViewUnits();
    const viewShort = this.camera.viewShortUnits;
    const warnRange = viewShort * BALANCE.warningMarginRatio;

    for (let i = 0; i < this.creatures.length; i++) {
      const c = this.creatures[i];
      if (c.stage <= this.player.stage) continue;

      const dx = c.x - this.camera.x;
      const dy = c.y - this.camera.y;

      // Distance outside the visible viewport rectangle (0 if already inside)
      const outX = Math.max(0, Math.abs(dx) - halfW);
      const outY = Math.max(0, Math.abs(dy) - halfH);
      const edgeDist = Math.hypot(outX, outY);

      if (edgeDist <= 0.01 || edgeDist > warnRange) continue;

      // Check relative approach toward the viewport center
      const relVx = c.vx - this.player.vx;
      const relVy = c.vy - this.player.vy;
      const distToCenter = Math.hypot(dx, dy) || 1;
      const closingSpeed = -(dx * relVx + dy * relVy) / distToCenter;

      // Warn if closing in OR very close to crossing the viewport border
      if (closingSpeed <= 0.05 && edgeDist > warnRange * 0.35) continue;

      // Project direction from screen center onto screen edge (inset 22px)
      const inset = 24;
      const maxSx = this.viewportW * 0.5 - inset;
      const maxSy = this.viewportH * 0.5 - inset;
      const px = dx * ppu;
      const py = dy * ppu;

      const scaleX = Math.abs(px) > 1e-4 ? maxSx / Math.abs(px) : Infinity;
      const scaleY = Math.abs(py) > 1e-4 ? maxSy / Math.abs(py) : Infinity;
      const t = Math.min(scaleX, scaleY);

      const screenX = this.viewportW * 0.5 + px * t;
      const screenY = this.viewportH * 0.5 + py * t;
      const edge =
        scaleX < scaleY ? (px > 0 ? 'right' : 'left') : py > 0 ? 'bottom' : 'top';
      const inwardAngle = Math.atan2(-py, -px);
      const intensity = clamp(1 - edgeDist / warnRange, 0.25, 1.0);

      this.warnings.push({
        id: c.id,
        stage: c.stage,
        edge,
        screenX,
        screenY,
        inwardAngle,
        intensity,
        edgeDist,
      });
    }
  }

  _stepEffects(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
      } else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.94;
        p.vy *= 0.94;
      }
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life += dt;
      if (ft.life >= ft.maxLife) {
        this.floatingTexts.splice(i, 1);
      } else {
        ft.y -= (this.camera.viewShortUnits * 0.09) * dt;
      }
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life += dt;
      if (sw.life >= sw.maxLife) {
        this.shockwaves.splice(i, 1);
      } else {
        const t = sw.life / sw.maxLife;
        const ease = 1 - Math.pow(1 - t, 3);
        sw.radius = sw.maxRadius * ease;
      }
    }

    if (this.toast) {
      this.toast.timer += dt;
      if (this.toast.timer >= this.toast.maxTimer) {
        this.toast = null;
      }
    }
  }

  /**
   * Lightweight zero-allocation snapshot for HUD synchronization (no creatures/warnings cloning).
   */
  getHudState() {
    const pCfg = getStageConfig(this.player.stage);
    const out = this._hudState;
    out.mode = this.mode;
    out.survivedSeconds = this.survivedSeconds;
    out.player.stage = this.player.stage;
    out.player.name = pCfg.name;
    out.player.xp = this.player.xp;
    out.player.xpToNext = pCfg.xpToNext;
    out.player.lives = this.player.lives;
    out.player.maxLives = this.player.maxLives;
    out.stats.eatenCount = this.stats.eatenCount;
    out.stats.killedByName = this.stats.killedByName;
    return out;
  }

  getSnapshot() {
    const pCfg = getStageConfig(this.player.stage);
    return {
      mode: this.mode,
      time: this.time,
      survivedSeconds: this.survivedSeconds,
      startGraceTimer: this.startGraceTimer,
      hurtFlashTimer: this.hurtFlashTimer,
      shakeTimer: this.shakeTimer,
      player: {
        x: this.player.x,
        y: this.player.y,
        vx: this.player.vx,
        vy: this.player.vy,
        stage: this.player.stage,
        slug: pCfg.slug,
        name: pCfg.name,
        length: pCfg.length,
        hitRadius: pCfg.hitRadius,
        xp: this.player.xp,
        xpToNext: pCfg.xpToNext,
        lives: this.player.lives,
        maxLives: this.player.maxLives,
        heading: this.player.heading,
        facing: this.player.facing,
        animFrame: this.player.animFrame,
        invulnTimer: this.player.invulnTimer,
        invulnKind: this.player.invulnKind,
        alive: this.player.alive,
      },
      camera: {
        x: this.camera.x,
        y: this.camera.y,
        viewShortUnits: this.camera.viewShortUnits,
        ppu: this.getPpu(),
      },
      stats: { ...this.stats, eatenByStage: { ...this.stats.eatenByStage } },
      creatureCount: this.creatures.length,
      creatures: this.creatures.map((c) => ({
        id: c.id,
        stage: c.stage,
        slug: c.slug,
        x: c.x,
        y: c.y,
        vx: c.vx,
        vy: c.vy,
        enteredScreen: c.enteredScreen,
      })),
      warnings: this.warnings.map((w) => ({ ...w })),
      stagesConfig: STAGES,
    };
  }
}

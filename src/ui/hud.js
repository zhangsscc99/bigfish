import { JOYSTICK_CONFIG, MAX_STAGE, getStageConfig } from '../config/stages.js';

function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const BEST_KEY = 'bigfish.victory.bestSeconds';
const CEREMONY_VIDEO_URL = './fx/dragon-ascension/dragon-ascension-portrait.mp4';
const CEREMONY_PREFETCH_XP_RATIO = 0.3; // Stage 7 (Peng) >= 1,080/3,600 XP (~49s left; avoids S6->S7 evolution frame)
const CEREMONY_PREFETCH_DELAY_MS = 80;
const CEREMONY_START_TIMEOUT_MS = 3200;
const CEREMONY_HARD_TIMEOUT_MS = 6500; // 5.5s video + 1.0s safety margin

function prefersReducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

function saveBest(seconds) {
  try {
    const stored = localStorage.getItem(BEST_KEY);
    const best = Number(stored);
    if (stored !== null && Number.isSafeInteger(best) && best >= 0 && best <= seconds) {
      return { best, improved: false };
    }
    localStorage.setItem(BEST_KEY, String(seconds));
    return { best: seconds, improved: true };
  } catch {
    return null; // Storage can be blocked in an embedded browser.
  }
}

export class HudController {
  constructor() {
    this.elHud = document.getElementById('hud');
    this.elStageNum = document.getElementById('hud-stage-num');
    this.elStageName = document.getElementById('hud-stage-name');
    this.elNextHint = document.getElementById('hud-next-hint');
    this.elLives = document.getElementById('hud-lives');
    this.elLifeIcons = Array.from(this.elLives.querySelectorAll('.life-icon'));
    this.elXpFill = document.getElementById('hud-xp-fill');
    this.elXpText = document.getElementById('hud-xp-text');
    this.elEaten = document.getElementById('hud-eaten');
    this.elTime = document.getElementById('hud-time');
    this.btnMute = document.getElementById('btn-mute');

    this.overlayTitle = document.getElementById('overlay-title');
    this.overlayGameOver = document.getElementById('overlay-gameover');
    this.overlayVictory = document.getElementById('overlay-victory');

    this.elGoKiller = document.getElementById('go-killer');
    this.elGoStage = document.getElementById('go-stage');
    this.elGoTime = document.getElementById('go-time');
    this.elGoEaten = document.getElementById('go-eaten');

    this.vicDragon = document.getElementById('vic-dragon');
    this.vicVideo = document.getElementById('vic-video');
    this.vicBest = document.getElementById('vic-best');
    this.vicNew = document.getElementById('vic-new');
    this.btnVicSkip = document.getElementById('btn-vic-skip');
    this.elVicTime = document.getElementById('vic-time');
    this.elVicEaten = document.getElementById('vic-eaten');

    this.btnStart = document.getElementById('btn-start');
    this.btnRestart = document.getElementById('btn-restart');
    this.btnVicRestart = document.getElementById('btn-vic-restart');
    this.btnVicContinue = document.getElementById('btn-vic-continue');

    this.elJoystick = document.getElementById('virtual-joystick');
    this.elJoystickBase = document.getElementById('joystick-base');
    this.elJoystickKnob = document.getElementById('joystick-knob');
    this.elJoystickArc = document.getElementById('joystick-arc-group');
    this.elJoystickTether = document.getElementById('joystick-tether');

    this._activePointerId = null;
    this._originX = 0;
    this._originY = 0;
    this._onJoystickVector = null;
    this._hurtTimerId = null;

    this._ceremonyPrefetchTimer = null;
    this._ceremonyVideoLoaded = false;
    this._ceremonyStartTimer = null;
    this._ceremonyHardTimer = null;
    this._ceremonyListeners = null;
    this._ceremonyStats = {
      prefetchStartedAt: null,
      prefetchReadyAt: null,
      prefetchDurationMs: null,
      playRequestedAt: null,
      playStartedAt: null,
      startupLatencyMs: null,
      endedReason: null,
    };

    // Dirty-checking cache so unchanged HUD ticks trigger ZERO DOM writes / Layout / Paint
    this._prev = {
      mode: null,
      stage: -1,
      lives: -1,
      maxLives: -1,
      xpInt: -1,
      xpToNext: -1,
      xpWidth: '',
      eaten: -1,
      timeSec: -1,
    };
  }

  bindActions({ onStart, onRestart, onContinue, onToggleMute, onJoystickVector }) {
    this._onJoystickVector = onJoystickVector;

    this.btnStart.addEventListener('click', () => onStart?.());
    this.btnRestart.addEventListener('click', () => onRestart?.());

    // A touch that started on the joystick can produce a click on the newly
    // exposed overlay at release. Only accept fresh presses or keyboard/AT clicks.
    const bindVictoryButton = (button, action) => {
      button.addEventListener('pointerdown', () => { this._pressedVictoryButton = button; });
      button.addEventListener('click', (event) => {
        const activate = event.detail === 0 || this._pressedVictoryButton === button;
        this._pressedVictoryButton = null;
        if (activate) action?.();
      });
    };
    bindVictoryButton(this.btnVicSkip, () => this._finishCeremony({ instant: true, reason: 'skipped' }));
    bindVictoryButton(this.btnVicRestart, onRestart);
    bindVictoryButton(this.btnVicContinue, onContinue);

    this.btnMute.addEventListener('click', () => {
      const muted = onToggleMute?.();
      this.btnMute.textContent = muted ? '🔇' : '🔊';
    });

    this._setupVirtualJoystick();
  }

  _loadDragon() {
    if (!this.vicDragon.src) {
      this.vicDragon.src = './dragon-victory/shenlong.webp';
      this.vicDragon.decode?.().catch(() => {});
    }
  }

  _cancelCeremonyPrefetchTimer() {
    if (this._ceremonyPrefetchTimer !== null) {
      clearTimeout(this._ceremonyPrefetchTimer);
      this._ceremonyPrefetchTimer = null;
    }
  }

  _scheduleCeremonyPrefetch() {
    if (
      this._ceremonyVideoLoaded ||
      this._ceremonyPrefetchTimer !== null ||
      !this.vicVideo ||
      prefersReducedMotion() ||
      navigator.connection?.saveData
    ) {
      return;
    }
    this._ceremonyPrefetchTimer = setTimeout(() => {
      this._ceremonyPrefetchTimer = null;
      this._prefetchCeremonyVideo();
    }, CEREMONY_PREFETCH_DELAY_MS);
  }

  _prefetchCeremonyVideo() {
    if (this._ceremonyVideoLoaded || !this.vicVideo) return;
    const video = this.vicVideo;
    this._ceremonyVideoLoaded = true;
    const startedAt = performance.now();
    this._ceremonyStats.prefetchStartedAt = startedAt;
    const onReady = () => {
      video.removeEventListener('canplaythrough', onReady);
      video.removeEventListener('canplay', onReady);
      if (this._ceremonyStats.prefetchReadyAt === null) {
        const now = performance.now();
        this._ceremonyStats.prefetchReadyAt = now;
        this._ceremonyStats.prefetchDurationMs = Math.round(now - startedAt);
      }
    };
    video.addEventListener('canplaythrough', onReady);
    video.addEventListener('canplay', onReady);
    video.muted = true;
    video.playsInline = true;
    video.autoplay = false;
    video.preload = 'auto';
    video.setAttribute('src', CEREMONY_VIDEO_URL);
    video.load();
  }

  _cleanupCeremonyPlayback({ resetTime = false } = {}) {
    clearTimeout(this._ceremonyStartTimer);
    clearTimeout(this._ceremonyHardTimer);
    this._ceremonyStartTimer = null;
    this._ceremonyHardTimer = null;

    const video = this.vicVideo;
    if (video && this._ceremonyListeners) {
      for (const [evt, fn] of this._ceremonyListeners) {
        video.removeEventListener(evt, fn);
      }
      this._ceremonyListeners = null;
    }
    if (video) {
      video.autoplay = false;
      try {
        video.pause();
      } catch {
        // ignore
      }
      if (resetTime && video.readyState > 0) {
        try {
          video.currentTime = 0;
        } catch {
          // ignore
        }
      }
    }
  }

  getCeremonyStats() {
    const video = this.vicVideo;
    return {
      ...this._ceremonyStats,
      phase: this.overlayVictory.dataset.phase || null,
      videoSrc: video?.getAttribute('src') || null,
      readyState: video?.readyState ?? 0,
      paused: video?.paused ?? true,
      ended: video?.ended ?? false,
      currentTime: Number((video?.currentTime || 0).toFixed(3)),
      duration: Number.isFinite(video?.duration) ? Number(video.duration.toFixed(3)) : null,
      errorCode: video?.error?.code ?? null,
    };
  }

  _showVictory(seconds, eaten) {
    this._pressedVictoryButton = null;
    this._cancelCeremonyPrefetchTimer();
    this._cleanupCeremonyPlayback();
    this._loadDragon();
    this.elVicTime.textContent = formatTime(seconds);
    this.elVicEaten.textContent = eaten;
    const record = saveBest(Math.floor(seconds));
    this.vicBest.parentElement.hidden = !record;
    if (record) {
      this.vicBest.textContent = formatTime(record.best);
      this.vicNew.hidden = !record.improved;
    }

    const video = this.vicVideo;
    if (prefersReducedMotion() || !video) {
      this._ceremonyStats.endedReason = 'reduced-motion';
      this._finishCeremony({ instant: true, reason: 'reduced-motion' });
      return;
    }

    this.overlayVictory.dataset.phase = 'video';
    this.btnVicSkip.focus({ preventScroll: true });

    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    video.loop = false;
    video.controls = false;
    video.preload = 'auto';

    if (!video.getAttribute('src') || video.error) {
      this._ceremonyVideoLoaded = true;
      video.setAttribute('src', CEREMONY_VIDEO_URL);
      video.load();
    } else if (video.readyState > 0) {
      try {
        video.currentTime = 0;
      } catch {
        // ignore seek error before metadata ready
      }
    }

    const requestedAt = performance.now();
    this._ceremonyStats.playRequestedAt = requestedAt;
    this._ceremonyStats.playStartedAt = null;
    this._ceremonyStats.startupLatencyMs = null;
    this._ceremonyStats.endedReason = null;

    let started = false;
    const markStarted = () => {
      if (started) return;
      if (video.currentTime > 0.01 || (!video.paused && video.readyState >= 2)) {
        started = true;
        clearTimeout(this._ceremonyStartTimer);
        this._ceremonyStartTimer = null;
        const now = performance.now();
        this._ceremonyStats.playStartedAt = now;
        this._ceremonyStats.startupLatencyMs = Math.round(now - requestedAt);
      }
    };
    const onEnded = () => this._finishCeremony({ instant: false, reason: 'ended' });
    const onError = () => this._finishCeremony({ instant: false, reason: 'error' });

    this._ceremonyListeners = [
      ['playing', markStarted],
      ['timeupdate', markStarted],
      ['ended', onEnded],
      ['error', onError],
    ];
    for (const [evt, fn] of this._ceremonyListeners) {
      video.addEventListener(evt, fn);
    }

    this._ceremonyStartTimer = setTimeout(() => {
      if (!started && this.overlayVictory.dataset.phase === 'video') {
        this._finishCeremony({ instant: false, reason: 'start-timeout' });
      }
    }, CEREMONY_START_TIMEOUT_MS);

    this._ceremonyHardTimer = setTimeout(() => {
      if (this.overlayVictory.dataset.phase === 'video') {
        this._finishCeremony({ instant: false, reason: 'hard-timeout' });
      }
    }, CEREMONY_HARD_TIMEOUT_MS);

    try {
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          if (this.overlayVictory.dataset.phase === 'video') {
            this._finishCeremony({ instant: false, reason: 'play-rejected' });
          }
        });
      }
    } catch {
      this._finishCeremony({ instant: false, reason: 'play-rejected' });
    }
  }

  _finishCeremony({ instant = false, reason = 'ended' } = {}) {
    if (
      this.overlayVictory.dataset.phase === 'result' ||
      this.overlayVictory.dataset.phase === 'instant'
    ) {
      return;
    }
    this._cleanupCeremonyPlayback();
    this._ceremonyStats.endedReason = reason;
    this.overlayVictory.dataset.phase = instant ? 'instant' : 'result';
    this.btnVicRestart.focus({ preventScroll: true });
  }

  _setupVirtualJoystick() {
    const {
      maxTravelPx,
      deadzonePx,
      fullSpeedPx,
      responseExponent = 1,
      leashRadiusPx,
      centerAnchorThresholdPx,
    } = JOYSTICK_CONFIG;
    const dialCenter = 66;

    const applyVisuals = (knobX, knobY, angleRad, magnitude) => {
      this.elJoystickKnob.style.transform = `translate3d(${knobX.toFixed(1)}px, ${knobY.toFixed(1)}px, 0)`;
      this.elJoystick.dataset.magnitude = magnitude.toFixed(2);

      if (magnitude > 0.01) {
        const deg = (angleRad * 180) / Math.PI;
        this.elJoystickArc.style.transform = `rotate(${deg.toFixed(1)}deg)`;
        this.elJoystickArc.setAttribute('opacity', (0.35 + magnitude * 0.65).toFixed(2));
        this.elJoystickTether.setAttribute('x2', (dialCenter + knobX).toFixed(1));
        this.elJoystickTether.setAttribute('y2', (dialCenter + knobY).toFixed(1));
        this.elJoystickTether.setAttribute('opacity', (0.28 + magnitude * 0.52).toFixed(2));
      } else {
        this.elJoystickArc.setAttribute('opacity', '0');
        this.elJoystickTether.setAttribute('x2', String(dialCenter));
        this.elJoystickTether.setAttribute('y2', String(dialCenter));
        this.elJoystickTether.setAttribute('opacity', '0');
      }
    };

    const updateFromClient = (clientX, clientY) => {
      let dx = clientX - this._originX;
      let dy = clientY - this._originY;
      let dist = Math.hypot(dx, dy);

      // Dynamic follow-origin leash: when dragging beyond leashRadiusPx outside the dial,
      // pull the virtual origin along behind the pointer so reversing direction ALWAYS
      // responds immediately within ~leashRadiusPx instead of dragging back 120px+.
      if (dist > leashRadiusPx) {
        const pull = dist - leashRadiusPx;
        const ux = dx / dist;
        const uy = dy / dist;
        this._originX += ux * pull;
        this._originY += uy * pull;
        dx = ux * leashRadiusPx;
        dy = uy * leashRadiusPx;
        dist = leashRadiusPx;
      }

      if (dist <= deadzonePx) {
        // Subtle tactile follow inside deadzone while keeping movement strictly zero
        const microScale = 0.4;
        applyVisuals(dx * microScale, dy * microScale, 0, 0);
        this._onJoystickVector?.(0, 0);
        return;
      }

      const ux = dx / dist;
      const uy = dy / dist;
      const angle = Math.atan2(dy, dx);

      // Progressive analog speed curve: gentle precision near deadzone -> full 1.0 at fullSpeedPx (44px)
      const effectiveSpan = Math.max(1, fullSpeedPx - deadzonePx);
      const rawNorm = Math.min(1, Math.max(0, (dist - deadzonePx) / effectiveSpan));
      const magnitude = responseExponent > 1 ? Math.pow(rawNorm, responseExponent) : rawNorm;

      const visualDist = Math.min(maxTravelPx, dist);
      applyVisuals(ux * visualDist, uy * visualDist, angle, magnitude);
      this._onJoystickVector?.(ux * magnitude, uy * magnitude);
    };

    const onPointerDown = (e) => {
      if (this.elJoystick.classList.contains('hidden')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (this._activePointerId !== null) return;

      e.preventDefault();
      this._activePointerId = e.pointerId;
      this.elJoystick.classList.add('is-active');
      this.elJoystick.dataset.active = 'true';

      try {
        this.elJoystick.setPointerCapture?.(e.pointerId);
      } catch {
        // Synthetic events without active browser capture still work via window listeners
      }

      // Near center (<= centerAnchorThresholdPx): anchor at real touchdown so resting thumb never jumps.
      // Outer directional ring (> centerAnchorThresholdPx): anchor at dial center and steer immediately on press!
      const rect = this.elJoystickBase.getBoundingClientRect();
      const baseCx = rect.left + rect.width * 0.5;
      const baseCy = rect.top + rect.height * 0.5;
      const centerDist = Math.hypot(e.clientX - baseCx, e.clientY - baseCy);

      if (centerDist <= centerAnchorThresholdPx) {
        this._originX = e.clientX;
        this._originY = e.clientY;
        applyVisuals(0, 0, 0, 0);
        this._onJoystickVector?.(0, 0);
      } else {
        this._originX = baseCx;
        this._originY = baseCy;
        updateFromClient(e.clientX, e.clientY);
      }
    };

    const onPointerMove = (e) => {
      if (this._activePointerId === null || e.pointerId !== this._activePointerId) return;
      e.preventDefault();
      updateFromClient(e.clientX, e.clientY);
    };

    const onPointerRelease = (e) => {
      if (this._activePointerId === null || e.pointerId !== this._activePointerId) return;
      this.resetJoystick();
    };

    this.elJoystick.addEventListener('pointerdown', onPointerDown, { passive: false });
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerRelease);
    window.addEventListener('pointercancel', onPointerRelease);
    window.addEventListener('blur', () => this.resetJoystick());
  }

  resetJoystick() {
    this._activePointerId = null;
    this.elJoystick.classList.remove('is-active');
    this.elJoystick.dataset.active = 'false';
    this.elJoystick.dataset.magnitude = '0';
    this.elJoystickKnob.style.transform = 'translate3d(0px, 0px, 0)';
    this.elJoystickArc.setAttribute('opacity', '0');
    this.elJoystickTether.setAttribute('x2', '66');
    this.elJoystickTether.setAttribute('y2', '66');
    this.elJoystickTether.setAttribute('opacity', '0');
    this._onJoystickVector?.(0, 0);
  }

  triggerLifeLostFeedback() {
    if (this._hurtTimerId) {
      clearTimeout(this._hurtTimerId);
    }
    this.elLives.classList.remove('is-hurt');
    // Force reflow to restart animation on consecutive hits
    void this.elLives.offsetWidth;
    this.elLives.classList.add('is-hurt');
    this._hurtTimerId = setTimeout(() => {
      this.elLives.classList.remove('is-hurt');
      this._hurtTimerId = null;
    }, 420);
  }

  _syncLives(lives, maxLives) {
    if (this._prev.lives === lives && this._prev.maxLives === maxLives) return;
    this._prev.lives = lives;
    this._prev.maxLives = maxLives;

    this.elLives.dataset.lives = String(lives);
    this.elLives.dataset.maxLives = String(maxLives);
    this.elLives.setAttribute('aria-label', `剩余 ${lives} 条命`);

    for (let i = 0; i < this.elLifeIcons.length; i++) {
      const alive = i < lives;
      this.elLifeIcons[i].classList.toggle('is-alive', alive);
      this.elLifeIcons[i].classList.toggle('is-lost', !alive);
    }
  }

  sync(snapshot) {
    const { mode, player, survivedSeconds, stats } = snapshot;
    const prev = this._prev;

    const showHud = mode === 'playing' || mode === 'dying' || mode === 'freeroam';
    const showJoystick = mode === 'playing' || mode === 'freeroam';

    if (prev.mode !== mode) {
      if (prev.mode === 'victory') {
        this._cleanupCeremonyPlayback({ resetTime: true });
        delete this.overlayVictory.dataset.phase;
      }
      if (mode !== 'playing') {
        this._cancelCeremonyPrefetchTimer();
      }
      prev.mode = mode;
      this.elHud.classList.toggle('hidden', !showHud);
      this.elJoystick.classList.toggle('hidden', !showJoystick);
      this.overlayTitle.classList.toggle('hidden', mode !== 'title');
      this.overlayGameOver.classList.toggle('hidden', mode !== 'gameover');
      this.overlayVictory.classList.toggle('hidden', mode !== 'victory');

      if (mode === 'gameover') {
        const killer = stats.killedByName || '高阶生物';
        this.elGoKiller.textContent = `被【${killer}】吞噬`;
        this.elGoStage.textContent = `第 ${player.stage} 阶 · ${player.name}`;
        this.elGoTime.textContent = formatTime(survivedSeconds);
        this.elGoEaten.textContent = `${stats.eatenCount} 只`;
      } else if (mode === 'victory') {
        this._showVictory(survivedSeconds, stats.eatenCount);
      }
    }

    if (showHud) {
      if (prev.stage !== player.stage) {
        prev.stage = player.stage;
        this.elStageNum.textContent = `第 ${player.stage} 阶`;
        this.elStageName.textContent = player.name;
        if (player.stage < MAX_STAGE && player.xpToNext) {
          const nextCfg = getStageConfig(player.stage + 1);
          this.elNextHint.textContent = `→ ${nextCfg.name}`;
        } else {
          this.elNextHint.textContent = '终阶';
        }
      }

      this._syncLives(player.lives, player.maxLives);

      const xpInt = Math.floor(player.xp);
      const xpToNext = player.xpToNext ?? -1;
      if (prev.xpInt !== xpInt || prev.xpToNext !== xpToNext) {
        prev.xpInt = xpInt;
        prev.xpToNext = xpToNext;
        if (player.stage < MAX_STAGE && player.xpToNext) {
          const pct = Math.min(100, Math.max(0, (player.xp / player.xpToNext) * 100));
          // Stage 7 (Peng) >= 30% XP (1,080/3,600): schedule background MP4 prefetch well after S6->S7 evolution.
          if (
            mode === 'playing' &&
            player.stage === MAX_STAGE - 1 &&
            player.xp >= player.xpToNext * CEREMONY_PREFETCH_XP_RATIO
          ) {
            this._scheduleCeremonyPrefetch();
          } else if (player.stage < MAX_STAGE - 1) {
            this._cancelCeremonyPrefetchTimer();
          }
          // Give the transparent portrait a head start when one Peng can finish the run.
          if (player.stage === MAX_STAGE - 1 && player.xpToNext - player.xp <= getStageConfig(player.stage).preyXp) {
            this._loadDragon();
          }
          const widthStr = `${pct.toFixed(1)}%`;
          if (prev.xpWidth !== widthStr) {
            prev.xpWidth = widthStr;
            this.elXpFill.style.width = widthStr;
          }
          this.elXpText.textContent = `${xpInt} / ${player.xpToNext}`;
        } else {
          if (prev.xpWidth !== '100%') {
            prev.xpWidth = '100%';
            this.elXpFill.style.width = '100%';
          }
          this.elXpText.textContent = '神龙腾海 · 自由遨游';
        }
      }

      if (prev.eaten !== stats.eatenCount) {
        prev.eaten = stats.eatenCount;
        this.elEaten.textContent = `吞 ${stats.eatenCount}`;
      }

      const timeSec = Math.max(0, Math.floor(survivedSeconds));
      if (prev.timeSec !== timeSec) {
        prev.timeSec = timeSec;
        this.elTime.textContent = formatTime(timeSec);
      }
    }
  }
}

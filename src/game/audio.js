const BGM_SRC = './audio/bgm.mp3';
const BGM_TARGET_VOLUME = 0.38;
const BGM_VICTORY_VOLUME = 0.28;
const BGM_FADE_IN_MS = 320;
const BGM_FADE_OUT_MS = 280;

/**
 * Lightweight procedural Web Audio synthesizer for water pops, evolution chimes, and death rumble,
 * paired with a lazy-loaded looping MP3 background music track (`./audio/bgm.mp3`).
 * Degrades silently when muted, blocked by autoplay policy, or unsupported.
 */
export class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this._bgm = null;
    this._bgmDesired = false;
    this._bgmTargetVolume = BGM_TARGET_VOLUME;
    this._bgmFadeTimer = null;
    this._pageHidden = typeof document !== 'undefined' ? Boolean(document.hidden) : false;
    this._bgmFailed = false;

    this._onVisibilityChange = () => {
      this._pageHidden = typeof document !== 'undefined' ? Boolean(document.hidden) : false;
      if (this._pageHidden) {
        this._pauseBgmImmediate();
      } else if (this._bgmDesired && !this.muted) {
        this._playBgmWithFade(this._bgmTargetVolume, BGM_FADE_IN_MS);
      }
    };
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', this._onVisibilityChange);
    }
  }

  _ensureBgm() {
    if (this._bgm || this._bgmFailed) return this._bgm;
    try {
      if (typeof Audio !== 'function') return null;
      const el = new Audio(BGM_SRC);
      el.loop = true;
      el.preload = 'auto';
      el.volume = 0;
      el.muted = this.muted;
      el.addEventListener('error', () => {
        this._bgmFailed = true;
      });
      this._bgm = el;
      return el;
    } catch {
      this._bgmFailed = true;
      return null;
    }
  }

  _clearBgmFade() {
    if (this._bgmFadeTimer !== null) {
      clearInterval(this._bgmFadeTimer);
      this._bgmFadeTimer = null;
    }
  }

  _fadeBgmVolume(targetVol, durationMs, onDone) {
    this._clearBgmFade();
    const el = this._bgm;
    if (!el) {
      onDone?.();
      return;
    }
    const clampedTarget = Math.max(0, Math.min(1, targetVol));
    if (durationMs <= 0) {
      try {
        el.volume = clampedTarget;
      } catch {
        // ignore
      }
      onDone?.();
      return;
    }
    const startVol = Number.isFinite(el.volume) ? el.volume : 0;
    const steps = Math.max(1, Math.round(durationMs / 25));
    let step = 0;
    this._bgmFadeTimer = setInterval(() => {
      step += 1;
      const t = Math.min(1, step / steps);
      try {
        el.volume = startVol + (clampedTarget - startVol) * t;
      } catch {
        // ignore
      }
      if (t >= 1) {
        this._clearBgmFade();
        onDone?.();
      }
    }, 25);
  }

  _playBgmWithFade(targetVol, fadeMs = BGM_FADE_IN_MS) {
    const el = this._ensureBgm();
    if (!el || this._bgmFailed) return;
    try {
      el.muted = this.muted;
      if (this.muted || this._pageHidden) return;
      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // Silently degrade if browser blocks autoplay or resource fails
        });
      }
      this._fadeBgmVolume(targetVol, fadeMs);
    } catch {
      // ignore
    }
  }

  _pauseBgmImmediate() {
    this._clearBgmFade();
    if (!this._bgm) return;
    try {
      this._bgm.pause();
    } catch {
      // ignore
    }
  }

  /**
   * Starts or resumes looping BGM. Only call from a user gesture or active gameplay state
   * so the title screen makes zero BGM network requests and never autoplays.
   */
  startBgm(targetVol = BGM_TARGET_VOLUME) {
    this._bgmDesired = true;
    this._bgmTargetVolume = targetVol;
    if (this.muted || this._pageHidden) {
      // Ensure element exists only if already created; keep zero requests when muted on cold start?
      // Actually still safe to keep lazy until unmuted if never created.
      return;
    }
    this._playBgmWithFade(targetVol, BGM_FADE_IN_MS);
  }

  setBgmVolume(targetVol = BGM_TARGET_VOLUME) {
    this._bgmTargetVolume = targetVol;
    if (!this._bgm || !this._bgmDesired || this.muted || this._pageHidden) return;
    this._fadeBgmVolume(targetVol, BGM_FADE_IN_MS);
  }

  stopBgm({ fade = true } = {}) {
    this._bgmDesired = false;
    if (!this._bgm) return;
    if (!fade || this.muted || this._pageHidden) {
      this._pauseBgmImmediate();
      try {
        this._bgm.volume = 0;
      } catch {
        // ignore
      }
      return;
    }
    this._fadeBgmVolume(0, BGM_FADE_OUT_MS, () => {
      if (!this._bgmDesired) {
        this._pauseBgmImmediate();
      }
    });
  }

  syncBgmForMode(mode) {
    if (mode === 'title') {
      this.stopBgm({ fade: false });
    } else if (mode === 'gameover') {
      this.stopBgm({ fade: true });
    } else if (mode === 'victory') {
      this.startBgm(BGM_VICTORY_VOLUME);
    } else if (mode === 'playing' || mode === 'dying' || mode === 'freeroam') {
      this.startBgm(BGM_TARGET_VOLUME);
    }
  }

  getBgmState() {
    const el = this._bgm;
    return {
      src: el ? BGM_SRC : null,
      created: Boolean(el),
      desired: this._bgmDesired,
      muted: this.muted,
      paused: el ? el.paused : true,
      loop: el ? el.loop : false,
      volume: el ? Number(el.volume.toFixed(3)) : 0,
      targetVolume: this._bgmTargetVolume,
      currentTime: el ? Number(el.currentTime.toFixed(3)) : 0,
      duration: el && Number.isFinite(el.duration) ? Number(el.duration.toFixed(3)) : 0,
      readyState: el ? el.readyState : 0,
      pageHidden: this._pageHidden,
      failed: this._bgmFailed,
    };
  }

  unlock() {
    if (this.muted) return;
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    } catch {
      // Ignore audio errors in restricted/headless environments
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this._bgm) {
      try {
        this._bgm.muted = this.muted;
      } catch {
        // ignore
      }
    }
    if (this.muted) {
      this._pauseBgmImmediate();
    } else if (this._bgmDesired && !this._pageHidden) {
      this.unlock();
      this._playBgmWithFade(this._bgmTargetVolume, BGM_FADE_IN_MS);
    }
    return this.muted;
  }

  destroy() {
    this._clearBgmFade();
    this._pauseBgmImmediate();
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', this._onVisibilityChange);
    }
  }

  playEat(preyStage) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const baseFreq = 260 + preyStage * 38;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.65, now + 0.085);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.12);
    } catch {
      // ignore
    }
  }

  playEvolve(isVictory = false) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    try {
      const now = this.ctx.currentTime;
      const notes = isVictory ? [392, 493.88, 587.33, 783.99, 987.77] : [330, 440, 554.37, 659.25];
      // Land the final ascent on a sustained G chord as the dragon appears.
      if (isVictory) {
        [98, 196, 293.66, 392, 493.88].forEach((freq, idx) => {
          const tone = this.ctx.createOscillator();
          const level = this.ctx.createGain();
          const strike = now + .36 + idx * .045;
          tone.frequency.value = freq;
          level.gain.setValueAtTime(.001, strike);
          level.gain.exponentialRampToValueAtTime(.13 - idx * .02, strike + .06);
          level.gain.exponentialRampToValueAtTime(.001, strike + 1.4);
          tone.connect(level).connect(this.ctx.destination);
          tone.start(strike);
          tone.stop(strike + 1.42);
        });
      }
      notes.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const t = now + idx * 0.075;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.11, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + 0.38);
      });
    } catch {
      // ignore
    }
  }

  playHurt(remainingLives = 1) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const startFreq = remainingLives === 1 ? 210 : 250;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(86, now + 0.18);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.16, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.22);
    } catch {
      // ignore
    }
  }

  playDeath() {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.32);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.14, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.36);
    } catch {
      // ignore
    }
  }
}

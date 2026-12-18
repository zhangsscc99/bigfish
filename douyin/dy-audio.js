/**
 * Douyin-compliant offline MP3 sound player.
 * - Zero runtime Web Audio synthesis (no createOscillator / PCM generation).
 * - Uses pre-rendered 44.1 kHz mono MP3 files under `assets/audio/`.
 * - Never writes `.currentTime = ...` (uses `.stop()` / `.seek(0)` on InnerAudioContext).
 * - Only plays after the first user pointer gesture; pauses cleanly on background `hide`.
 */

const TRACKS = {
  eat: { src: 'assets/audio/eat.mp3', pool: 3, volume: 0.55 },
  evolve: { src: 'assets/audio/evolve.mp3', pool: 1, volume: 0.72 },
  victory: { src: 'assets/audio/victory.mp3', pool: 1, volume: 0.78 },
  hurt: { src: 'assets/audio/hurt.mp3', pool: 2, volume: 0.7 },
  death: { src: 'assets/audio/death.mp3', pool: 1, volume: 0.75 },
};

const BGM_SRC = 'detail/assets/audio/bgm.mp3';
const BGM_TARGET_VOLUME = 0.38;
const BGM_VICTORY_VOLUME = 0.28;

function createBgmPlayer(src, volume) {
  if (typeof dy !== 'undefined' && typeof dy.createInnerAudioContext === 'function') {
    const ctx = dy.createInnerAudioContext();
    ctx.src = src;
    ctx.volume = volume;
    ctx.autoplay = false;
    ctx.loop = true;
    return {
      play() {
        try {
          ctx.play();
        } catch {
          // Ignore playback restrictions before user gesture
        }
      },
      pause() {
        try {
          if (typeof ctx.pause === 'function') ctx.pause();
        } catch {
          // ignore
        }
      },
      stop() {
        try {
          if (typeof ctx.stop === 'function') ctx.stop();
          else if (typeof ctx.pause === 'function') ctx.pause();
        } catch {
          // ignore
        }
      },
      setVolume(v) {
        try {
          ctx.volume = v;
        } catch {
          // ignore
        }
      },
      setMuted(m) {
        try {
          if ('muted' in ctx) ctx.muted = m;
        } catch {
          // ignore
        }
      },
      get raw() {
        return ctx;
      },
    };
  }
  const el = new Audio(src);
  el.preload = 'auto';
  el.volume = volume;
  el.loop = true;
  return {
    play() {
      try {
        const p = el.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch {
        // ignore
      }
    },
    pause() {
      try {
        el.pause();
      } catch {
        // ignore
      }
    },
    stop() {
      try {
        el.pause();
        if (typeof el.fastSeek === 'function') el.fastSeek(0);
      } catch {
        // ignore
      }
    },
    setVolume(v) {
      try {
        el.volume = v;
      } catch {
        // ignore
      }
    },
    setMuted(m) {
      try {
        el.muted = m;
      } catch {
        // ignore
      }
    },
    get raw() {
      return el;
    },
  };
}

function createPlayer(src, volume) {
  if (typeof dy !== 'undefined' && typeof dy.createInnerAudioContext === 'function') {
    const ctx = dy.createInnerAudioContext();
    ctx.src = src;
    ctx.volume = volume;
    ctx.autoplay = false;
    ctx.loop = false;
    return {
      play() {
        try {
          if (typeof ctx.stop === 'function') ctx.stop();
          if (typeof ctx.seek === 'function') ctx.seek(0);
          ctx.play();
        } catch {
          // Ignore playback restrictions before user gesture
        }
      },
      pause() {
        try {
          if (typeof ctx.pause === 'function') ctx.pause();
        } catch {
          // ignore
        }
      },
    };
  }
  const el = new Audio(src);
  el.preload = 'auto';
  el.volume = volume;
  return {
    play() {
      try {
        el.pause();
        if (typeof el.fastSeek === 'function') el.fastSeek(0);
        const p = el.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch {
        // ignore
      }
    },
    pause() {
      try {
        el.pause();
      } catch {
        // ignore
      }
    },
  };
}

export class DyAudio {
  constructor() {
    this.muted = false;
    this.unlocked = false;
    this._pools = null;
    this._cursor = {};
    this._lastEatAt = 0;
    this._bgm = null;
    this._bgmDesired = false;
    this._bgmPlaying = false;
    this._bgmTargetVolume = BGM_TARGET_VOLUME;
  }

  _ensureBgm() {
    if (this._bgm) return this._bgm;
    try {
      this._bgm = createBgmPlayer(BGM_SRC, this._bgmTargetVolume);
    } catch {
      this._bgm = null;
    }
    return this._bgm;
  }

  _ensurePools() {
    if (this._pools) return;
    this._pools = {};
    for (const [key, cfg] of Object.entries(TRACKS)) {
      const list = [];
      for (let i = 0; i < cfg.pool; i++) {
        list.push(createPlayer(cfg.src, cfg.volume));
      }
      this._pools[key] = list;
      this._cursor[key] = 0;
    }
  }

  unlock() {
    if (this.unlocked) return;
    this.unlocked = true;
    this._ensurePools();
  }

  startBgm(targetVol = BGM_TARGET_VOLUME) {
    this._bgmDesired = true;
    this._bgmTargetVolume = targetVol;
    if (this.muted) {
      this._bgmPlaying = false;
      return;
    }
    const bgm = this._ensureBgm();
    if (!bgm) return;
    bgm.setMuted(false);
    bgm.setVolume(targetVol);
    bgm.play();
    this._bgmPlaying = true;
  }

  pauseBgm() {
    if (this._bgm) {
      this._bgm.pause();
    }
    this._bgmPlaying = false;
  }

  stopBgm() {
    this._bgmDesired = false;
    this._bgmPlaying = false;
    if (this._bgm) {
      this._bgm.stop();
    }
  }

  resumeBgm() {
    if (!this._bgmDesired || this.muted) return;
    const bgm = this._ensureBgm();
    if (!bgm) return;
    bgm.setMuted(false);
    bgm.setVolume(this._bgmTargetVolume);
    bgm.play();
    this._bgmPlaying = true;
  }

  syncBgmForMode(mode) {
    if (mode === 'title' || mode === 'gameover') {
      this.stopBgm();
    } else if (mode === 'victory') {
      this.startBgm(BGM_VICTORY_VOLUME);
    } else if (mode === 'playing' || mode === 'dying' || mode === 'freeroam') {
      this.startBgm(BGM_TARGET_VOLUME);
    }
  }

  getBgmState() {
    return {
      src: this._bgm ? BGM_SRC : null,
      created: Boolean(this._bgm),
      desired: this._bgmDesired,
      playing: this._bgmPlaying,
      muted: this.muted,
      loop: true,
      volume: this._bgmTargetVolume,
    };
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this._bgm) this._bgm.setMuted(this.muted);
    if (this.muted) {
      this.pauseAll();
    } else if (this._bgmDesired) {
      this.resumeBgm();
    }
    return this.muted;
  }

  pauseAll() {
    if (this._pools) {
      for (const list of Object.values(this._pools)) {
        for (let i = 0; i < list.length; i++) {
          list[i].pause();
        }
      }
    }
    this.pauseBgm();
  }

  _play(key) {
    if (this.muted || !this.unlocked) return;
    this._ensurePools();
    const list = this._pools[key];
    if (!list || list.length === 0) return;
    const idx = this._cursor[key] % list.length;
    this._cursor[key] = idx + 1;
    list[idx].play();
  }

  playEat() {
    const now = performance.now();
    if (now - this._lastEatAt < 55) return;
    this._lastEatAt = now;
    this._play('eat');
  }

  playEvolve(isVictory = false) {
    this._play(isVictory ? 'victory' : 'evolve');
  }

  playHurt() {
    this._play('hurt');
  }

  playDeath() {
    this._play('death');
  }
}

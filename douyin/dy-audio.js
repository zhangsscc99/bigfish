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

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) this.pauseAll();
    return this.muted;
  }

  pauseAll() {
    if (!this._pools) return;
    for (const list of Object.values(this._pools)) {
      for (let i = 0; i < list.length; i++) {
        list[i].pause();
      }
    }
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

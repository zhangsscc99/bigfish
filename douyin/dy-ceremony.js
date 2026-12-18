/**
 * Non-skippable 5.5s Shenlong Ascension Ceremony player for Douyin Canvas 2D.
 *
 * Strictly follows Douyin OffscreenVideo container rules:
 *  1. Uses `dy.createOffscreenVideo()` with `detail/assets/fx/dragon-ascension.mp4`.
 *  2. Transfers frames via an initialized offscreen <canvas> (`getContext('2d')` called first),
 *     calling `video.paintTo(offCanvas, ...)` then `ctx.drawImage(offCanvas, ...)` onto main canvas.
 *  3. Starts `video.play()` on `onCanplay` and after setting `src` (never deadlocks inside `onCandraw`).
 *  4. Never writes `video.currentTime = ...` (only reads `video.currentTime` and uses `video.seek(0)`).
 *  5. Smoothly reveals the 「化龙」 settlement card during 4.5s..5.5s (non-skippable until 5.5s complete).
 *  6. Gracefully falls back to animated high-res dragon poster if video decode lags or fails.
 */

export const CEREMONY_DURATION_SEC = 5.5;
export const CEREMONY_MERGE_START_SEC = 4.5;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function easeOutCubic(t) {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

export class DyCeremonyPlayer {
  constructor() {
    this.phase = 'idle'; // 'idle' | 'ceremony' | 'merging' | 'result'
    this.elapsed = 0;
    this.mergeProgress = 0;
    this.paused = false;

    this._poster = null;
    this._posterLoading = false;

    this._video = null;
    this._videoReady = false;
    this._videoEnded = false;
    this._videoFailed = false;

    // Dedicated offscreen canvas (never attached to document.body; 2D surface initialized upfront)
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      this._offCanvas = document.createElement('canvas');
      this._offCanvas.width = 540;
      this._offCanvas.height = 960;
      this._offCtx = this._offCanvas.getContext('2d');
    } else {
      this._offCanvas = null;
      this._offCtx = null;
    }
  }

  preloadPoster() {
    if (this._poster || this._posterLoading || typeof Image === 'undefined') return;
    this._posterLoading = true;
    const img = new Image();
    img.onload = () => {
      this._poster = img;
      this._posterLoading = false;
    };
    img.onerror = () => {
      this._posterLoading = false;
    };
    img.src = 'detail/assets/victory/shenlong.jpg';
  }

  start() {
    this.stop();
    this.preloadPoster();
    this.phase = 'ceremony';
    this.elapsed = 0;
    this.mergeProgress = 0;
    this.paused = false;
    this._videoReady = false;
    this._videoEnded = false;
    this._videoFailed = false;

    if (typeof dy !== 'undefined' && typeof dy.createOffscreenVideo === 'function') {
      try {
        const video = dy.createOffscreenVideo();
        this._video = video;
        video.muted = true;
        video.loop = false;
        video.autoplay = false;
        if (typeof video.onCanplay === 'function') {
          video.onCanplay(() => {
            if (this._video === video && !this.paused && this.phase !== 'result') {
              try {
                video.play();
              } catch {
                // ignore
              }
            }
          });
        }
        if (typeof video.onCandraw === 'function') {
          video.onCandraw(() => {
            if (this._video === video) {
              this._videoReady = true;
            }
          });
        }
        if (typeof video.onEnded === 'function') {
          video.onEnded(() => {
            if (this._video === video) {
              this._videoEnded = true;
            }
          });
        }
        if (typeof video.onError === 'function') {
          video.onError((err) => {
            console.warn('[ceremony] offscreen video error:', err);
            if (this._video === video) {
              this._videoFailed = true;
            }
          });
        }
        video.src = 'detail/assets/fx/dragon-ascension.mp4';
        if (typeof video.seek === 'function') {
          try {
            video.seek(0);
          } catch {
            // ignore before metadata
          }
        }
        video.play();
      } catch (err) {
        console.warn('[ceremony] failed to initialize offscreen video:', err);
        this._videoFailed = true;
      }
    } else {
      this._videoFailed = true;
    }
  }

  setPaused(isPaused) {
    this.paused = Boolean(isPaused);
    if (!this._video) return;
    try {
      if (this.paused) {
        this._video.pause();
      } else if (this.phase === 'ceremony' || this.phase === 'merging') {
        this._video.play();
      }
    } catch {
      // ignore
    }
  }

  stop() {
    this.phase = 'idle';
    this.elapsed = 0;
    this.mergeProgress = 0;
    this._videoReady = false;
    this._videoEnded = false;
    this._videoFailed = false;
    if (this._video) {
      try {
        this._video.stop?.();
        this._video.destroy?.();
      } catch {
        // ignore
      }
      this._video = null;
    }
  }

  /**
   * Advances non-skippable 5.5s ceremony timeline.
   * Returns true while actively animating.
   */
  update(dt) {
    if (this.phase === 'idle' || this.phase === 'result' || this.paused) {
      return false;
    }

    const clampedDt = Math.min(0.05, Math.max(0, dt));
    this.elapsed += clampedDt;

    // Synchronize timeline with read-only video.currentTime when ahead and valid
    if (this._video && this._videoReady && !this._videoFailed) {
      const vt = this._video.currentTime;
      if (Number.isFinite(vt) && vt > this.elapsed && vt <= CEREMONY_DURATION_SEC + 0.1) {
        this.elapsed = vt;
      }
    }

    if (this.elapsed >= CEREMONY_MERGE_START_SEC) {
      this.phase = 'merging';
      this.mergeProgress = clamp(
        (this.elapsed - CEREMONY_MERGE_START_SEC) /
          Math.max(0.001, CEREMONY_DURATION_SEC - CEREMONY_MERGE_START_SEC),
        0,
        1
      );
    }

    if (this.elapsed >= CEREMONY_DURATION_SEC || (this._videoEnded && this.elapsed >= CEREMONY_MERGE_START_SEC + 0.4)) {
      this.elapsed = CEREMONY_DURATION_SEC;
      this.mergeProgress = 1;
      this.phase = 'result';
      if (this._video) {
        try {
          this._video.pause?.();
        } catch {
          // ignore
        }
      }
      return false;
    }

    return true;
  }

  /**
   * Renders the ceremony video or held final dragon poster full-bleed onto the main canvas.
   */
  render(ctx, canvasWidth, canvasHeight) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0c0612';
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);

    const drawCover = (src, sw, sh, zoom = 1, alpha = 1) => {
      if (!src || sw <= 0 || sh <= 0) return;
      const scale = Math.max(canvasWidth / sw, canvasHeight / sh) * zoom;
      const dw = sw * scale;
      const dh = sh * scale;
      const dx = (canvasWidth - dw) * 0.5;
      const dy = (canvasHeight - dh) * 0.5;
      ctx.globalAlpha = alpha;
      ctx.drawImage(src, 0, 0, sw, sh, dx, dy, dw, dh);
      ctx.globalAlpha = 1;
    };

    const canDrawVideo =
      this.phase !== 'result' &&
      this._video &&
      this._videoReady &&
      !this._videoFailed &&
      this._video.videoWidth > 0 &&
      this._video.videoHeight > 0;

    if (canDrawVideo) {
      const vw = this._video.videoWidth;
      const vh = this._video.videoHeight;
      if (this._offCanvas.width !== vw || this._offCanvas.height !== vh) {
        this._offCanvas.width = vw;
        this._offCanvas.height = vh;
        this._offCtx = this._offCanvas.getContext('2d');
      }
      if (this._offCtx) {
        this._video.paintTo(this._offCanvas, 0, 0, 0, 0, vw, vh);
        drawCover(this._offCanvas, vw, vh, 1, 1);
      }
      // Cross-fade into high-res held poster during the last 0.6s of merge so result view is crystal-sharp
      if (this.phase === 'merging' && this._poster && this.mergeProgress > 0.4) {
        const blend = clamp((this.mergeProgress - 0.4) / 0.6, 0, 1);
        drawCover(this._poster, this._poster.width, this._poster.height, 1, blend);
      }
      return;
    }

    // Held final dragon poster (in 'result' phase, or graceful fallback if video unavailable)
    if (this._poster && this._poster.width > 0) {
      const t = clamp(this.elapsed / CEREMONY_DURATION_SEC, 0, 1);
      const zoom = this.phase === 'result' ? 1.0 : 1.18 - easeOutCubic(t) * 0.18;
      drawCover(this._poster, this._poster.width, this._poster.height, zoom, 1);
    } else {
      // Pure canvas vermilion-gold sun burst fallback while poster decodes
      const cx = canvasWidth * 0.5;
      const cy = canvasHeight * 0.44;
      const r = Math.min(canvasWidth, canvasHeight) * 0.34;
      ctx.fillStyle = '#1c0c14';
      ctx.fillRect(0, 0, canvasWidth, canvasHeight);
      ctx.fillStyle = 'rgba(206, 54, 42, 0.35)';
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 207, 128, 0.25)';
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.82, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle dramatic flash & rising golden sparks during fallback ceremony phase
    if (this.phase === 'ceremony') {
      const t = clamp(this.elapsed / CEREMONY_MERGE_START_SEC, 0, 1);
      if (t > 0.2 && t < 0.45) {
        const flash = Math.sin(((t - 0.2) / 0.25) * Math.PI) * 0.38;
        ctx.fillStyle = 'rgba(255, 214, 138, ' + flash.toFixed(3) + ')';
        ctx.fillRect(0, 0, canvasWidth, canvasHeight);
      }
      ctx.fillStyle = 'rgba(255, 214, 138, 0.72)';
      ctx.beginPath();
      for (let i = 0; i < 18; i++) {
        const seed = i * 1.618;
        const px = ((Math.sin(seed * 19.3) * 0.5 + 0.5) * 0.8 + 0.1) * canvasWidth;
        const py = canvasHeight * (1 - ((t * 1.3 + (i % 7) * 0.15) % 1));
        const pr = 2 + (i % 3) * 1.5;
        ctx.moveTo(px + pr, py);
        ctx.arc(px, py, pr, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  }
}

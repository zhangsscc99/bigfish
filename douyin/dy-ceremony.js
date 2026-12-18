/**
 * Non-skippable 5.5s Shenlong Ascension Ceremony player for Douyin Canvas 2D.
 *
 * Strictly follows Douyin OffscreenVideo container rules:
 *  1. Uses `dy.createOffscreenVideo()` with `detail/assets/fx/dragon-ascension.mp4`.
 *  2. Transfers frames via an initialized offscreen <canvas> (`getContext('2d')` called first),
 *     calling `video.paintTo(offCanvas, ...)` then `ctx.drawImage(offCanvas, ...)` onto main canvas.
 *  3. Starts `video.play()` on `onCanplay` and after setting `src` (never deadlocks inside `onCandraw`).
 *  4. Never writes `video.currentTime = ...` (only reads `video.currentTime` and uses `video.seek(0)`).
 *  5. Matches web `ceremonyPlayer.js` + `victory.css` framing choreography:
 *     - Pulls back smoothly during 2.5s..4.5s (`scale 1 -> 0.74`, anchored top-center)
 *     - Feathers bottom edge into crimson-plum sky so 「化龙」 results reveal seamlessly during 4.5s..5.5s.
 *  6. Gracefully falls back to animated high-res dragon poster if video decode lags or fails.
 */

export const CEREMONY_DURATION_SEC = 5.5;
export const CEREMONY_MERGE_START_SEC = 4.5;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function easeInOutCubic(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

let nightSkyCanvas = null;
let crimsonSkyCanvas = null;
let bottomFeatherCanvas = null;

function getNightSky() {
  if (nightSkyCanvas || typeof document === 'undefined') return nightSkyCanvas;
  const c = document.createElement('canvas');
  c.width = 240;
  c.height = 520;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(120, 220, 20, 120, 240, 280);
  grad.addColorStop(0, '#193958');
  grad.addColorStop(1, '#060c18');
  g.fillStyle = grad;
  g.fillRect(0, 0, 240, 520);
  nightSkyCanvas = c;
  return nightSkyCanvas;
}

function getCrimsonSky() {
  if (crimsonSkyCanvas || typeof document === 'undefined') return crimsonSkyCanvas;
  const c = document.createElement('canvas');
  c.width = 240;
  c.height = 520;
  const g = c.getContext('2d');
  // 网页版 victory.css 竖屏 .vic-sky：radial-gradient(ellipse at 50% 29%, #d6601a, #65131b 37%, #240917 76%)
  const grad = g.createRadialGradient(120, 151, 8, 120, 151, 240);
  grad.addColorStop(0, '#d6601a');
  grad.addColorStop(0.37, '#65131b');
  grad.addColorStop(0.76, '#240917');
  grad.addColorStop(1, '#1c0613');
  g.fillStyle = grad;
  g.fillRect(0, 0, 240, 520);
  crimsonSkyCanvas = c;
  return crimsonSkyCanvas;
}

function getBottomFeather() {
  if (bottomFeatherCanvas || typeof document === 'undefined') return bottomFeatherCanvas;
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, 'rgba(36, 9, 23, 0)');
  grad.addColorStop(0.55, 'rgba(36, 9, 23, 0.72)');
  grad.addColorStop(1, '#1c0613');
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 256);
  bottomFeatherCanvas = c;
  return bottomFeatherCanvas;
}

function bakeFeatheredPoster(img) {
  if (!img || !img.width || !img.height || typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  // 对齐 victory.css line 291: 左右 13%/87% 柔羽化 + 底部 69%..81% 柔羽化，彻底消除拉远后的竖边接缝
  g.globalCompositeOperation = 'destination-in';
  const hMask = g.createLinearGradient(0, 0, c.width, 0);
  hMask.addColorStop(0, 'rgba(0,0,0,0)');
  hMask.addColorStop(0.14, 'rgba(0,0,0,1)');
  hMask.addColorStop(0.86, 'rgba(0,0,0,1)');
  hMask.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = hMask;
  g.fillRect(0, 0, c.width, c.height);

  const vMask = g.createLinearGradient(0, 0, 0, c.height);
  vMask.addColorStop(0, 'rgba(0,0,0,1)');
  vMask.addColorStop(0.68, 'rgba(0,0,0,1)');
  vMask.addColorStop(0.84, 'rgba(0,0,0,0)');
  vMask.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = vMask;
  g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'source-over';
  return c;
}

export class DyCeremonyPlayer {
  constructor() {
    this.phase = 'idle'; // 'idle' | 'ceremony' | 'merging' | 'result'
    this.elapsed = 0;
    this.mergeProgress = 0;
    this.paused = false;

    this._poster = null;
    this._featheredPoster = null;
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
      this._featheredPoster = bakeFeatheredPoster(img);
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

  _getFraming() {
    if (this.phase === 'merging' || this.phase === 'result') return 1;
    const remaining = CEREMONY_MERGE_START_SEC - this.elapsed;
    if (remaining <= 0) return 1;
    if (remaining >= 2) return 0;
    return easeInOutCubic(1 - remaining / 2);
  }

  /**
   * Renders the ceremony video or held final dragon poster with web-matched pullback & crimson backdrop.
   */
  render(ctx, canvasWidth, canvasHeight) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    // 1. 网页版 .vic-sky 背景（前 1.38s 冷海夜色，之后转朱红霞光底）
    const isCrimson = this.phase !== 'ceremony' || this.elapsed >= 1.375;
    const sky = isCrimson ? getCrimsonSky() : getNightSky();
    if (sky) {
      ctx.drawImage(sky, 0, 0, canvasWidth, canvasHeight);
    } else {
      ctx.fillStyle = isCrimson ? '#240917' : '#060c18';
      ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    }

    // 2. 网页版 portrait 构图拉远（2.5s..4.5s scale 1 -> 0.74，顶边居中锚定，为下半区「化龙」排版让出完整神龙）
    const framing = this._getFraming();
    const pullbackScale = 1 - 0.24 * framing;

    const drawStageFrame = (src, sw, sh, alpha = 1) => {
      if (!src || sw <= 0 || sh <= 0) return;
      const baseScale = Math.max(canvasWidth / sw, canvasHeight / sh);
      const scale = baseScale * pullbackScale;
      const dw = sw * scale;
      const dh = sh * scale;
      const dx = (canvasWidth - dw) * 0.5;
      const dy = 0; // 顶边居中锚定（与 victory.css transform-origin: top center 一致）
      ctx.globalAlpha = alpha;
      ctx.drawImage(src, 0, 0, sw, sh, dx, dy, dw, dh);
      ctx.globalAlpha = 1;
      return dy + dh;
    };

    const drawBottomFeather = (bottomY) => {
      const feather = getBottomFeather();
      if (!feather || !bottomY) return;
      const fh = Math.round(canvasHeight * (0.14 + 0.14 * framing));
      const fy = Math.max(0, bottomY - fh);
      ctx.drawImage(feather, 0, fy, canvasWidth, fh + 2);
      if (bottomY < canvasHeight) {
        ctx.fillStyle = '#1c0613';
        ctx.fillRect(0, bottomY - 1, canvasWidth, canvasHeight - bottomY + 2);
      }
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
      let frameBottom = canvasHeight;
      if (this._offCtx) {
        this._video.paintTo(this._offCanvas, 0, 0, 0, 0, vw, vh);
        frameBottom = drawStageFrame(this._offCanvas, vw, vh, 1);
      }
      // Cross-fade into high-res held poster during the last 0.6s of merge so result view is crystal-sharp
      const posterSrc = this._featheredPoster || this._poster;
      if (this.phase === 'merging' && posterSrc && this.mergeProgress > 0.4) {
        const blend = clamp((this.mergeProgress - 0.4) / 0.6, 0, 1);
        frameBottom = drawStageFrame(posterSrc, posterSrc.width, posterSrc.height, blend);
      }
      drawBottomFeather(frameBottom);
      return;
    }

    // Held final dragon poster (in 'result' phase, or graceful fallback if video unavailable)
    const posterSrc = this._featheredPoster || this._poster;
    if (posterSrc && posterSrc.width > 0) {
      drawStageFrame(posterSrc, posterSrc.width, posterSrc.height, 1);
    } else {
      const cx = canvasWidth * 0.5;
      const cy = canvasHeight * 0.34;
      const r = Math.min(canvasWidth, canvasHeight) * 0.3;
      ctx.fillStyle = 'rgba(206, 54, 42, 0.35)';
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 207, 128, 0.25)';
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.82, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle rising golden sparks during fallback ceremony phase
    if (this.phase === 'ceremony') {
      const t = clamp(this.elapsed / CEREMONY_MERGE_START_SEC, 0, 1);
      if (t > 0.2 && t < 0.45) {
        const flash = Math.sin(((t - 0.2) / 0.25) * Math.PI) * 0.32;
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

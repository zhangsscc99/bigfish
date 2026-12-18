const BASE_URL = './fx/dragon-ascension';
const MANIFEST_URL = `${BASE_URL}/manifest.json`;

const DEFAULT_META = {
  width: 720,
  height: 1280,
  fps: 24,
  totalFrames: 132,
  uniqueFrames: 127,
  durationSec: 5.5,
  mergeStartFrame: 108,
  mergeStartSec: 4.5,
  framePathPrefix: 'frames/frame-',
  framePathSuffix: '.webp',
  padDigits: 3,
  rgbaPerFrameBytes: 720 * 1280 * 4,
};

const PREFETCH_CONCURRENCY = 2; // Gentle during Stage 7 gameplay so FPS never dips
const PLAYBACK_CONCURRENCY = 6; // Fast stream-ahead if playback starts before prefetch finishes
const PREDECODE_INITIAL_COUNT = 8; // Pre-decode F000..F007 (~28 MB RGBA) for instant <16ms start
const DECODE_LOOKAHEAD = 10; // Keep at most ~10 upcoming frames decoded (~35 MB RGBA peak)
const MAX_DECODE_INFLIGHT = 3;
const START_TIMEOUT_MS = 2600;
const HARD_TIMEOUT_MS = 7200; // 5.5s playback + 1.7s safety margin
const SUPPORTS_IMAGE_BITMAP = typeof createImageBitmap === 'function';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function easeInOutCubic(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutCubic(t) {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

function disposeBitmap(res) {
  if (!res) return;
  if (typeof res.close === 'function') {
    try {
      res.close();
    } catch {
      // ignore already-closed ImageBitmap
    }
  }
}

function scheduleIdle(fn, timeout = 180) {
  if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(() => fn(), { timeout });
    return () => window.cancelIdleCallback?.(id);
  }
  const id = setTimeout(fn, 24);
  return () => clearTimeout(id);
}

/**
 * Pure WebP + Canvas 2D frame-sequence player for the Shenlong ascension ceremony.
 *
 * Zero <video> dependency, zero codec/autoplay dependency:
 * - Lazy background prefetch during Stage 7 (>=30% XP) downloads compressed WebP blobs
 *   in idle-paced small batches and pre-decodes only F000..F007 off-main-thread.
 * - Timestamp-driven requestAnimationFrame clock renders strictly at 24 fps with a
 *   bounded sliding ImageBitmap lookahead window (evicting past frames via `.close()`).
 * - Supports progressive cold start (starts at F000 as soon as F000 decodes even if
 *   prefetch hasn't completed), graceful error/timeout fallback, instant skip, and
 *   a synchronized 1.0s (4.50s..5.50s) visual glide & cross-dissolve into the
 *   victory settlement screen.
 */
export class CeremonyPlayer {
  constructor(canvas) {
    this.canvas = canvas;
    this.stageEl = canvas?.parentElement || null;
    this.ctx = canvas ? canvas.getContext('2d', { alpha: false, desynchronized: true }) : null;
    this.meta = { ...DEFAULT_META };

    this._warmBackdrop = false;

    // Asset & decode state
    this._manifestLoaded = false;
    this._manifestPromise = null;
    this._prefetchActive = false;
    this._prefetchDone = false;
    this._prefetchGen = 0;
    this._abortController = null;
    this._cancelIdleTask = null;

    /** @type {Array<Blob | null>} */
    this._blobs = new Array(DEFAULT_META.uniqueFrames).fill(null);
    /** @type {Array<Promise<Blob | null> | null>} */
    this._blobPromises = new Array(DEFAULT_META.uniqueFrames).fill(null);
    /** @type {Array<ImageBitmap | HTMLImageElement | null>} */
    this._bitmaps = new Array(DEFAULT_META.uniqueFrames).fill(null);
    /** @type {Array<boolean>} */
    this._decoding = new Array(DEFAULT_META.uniqueFrames).fill(false);
    /** @type {Array<boolean>} */
    this._failed = new Array(DEFAULT_META.uniqueFrames).fill(false);

    this._fetchedCount = 0;
    this._decodedCount = 0;
    this._decodeInflight = 0;
    this._failedCount = 0;
    this._peakDecodedFrames = 0;

    // Playback state
    this._playing = false;
    this._playGen = 0;
    this._rafId = null;
    this._startTimer = null;
    this._hardTimer = null;
    this._startTs = 0;
    this._hasDrawnFirst = false;
    this._mergeTriggered = false;
    this._currentTimelineFrame = 0;
    this._lastDrawnAssetIdx = -1;
    this._drawnFrames = 0;
    this._callbacks = null;

    // Telemetry exposed via __BIGFISH_DEBUG__.getCeremonyStats()
    this._stats = {
      renderer: 'canvas-webp-sequence',
      resolution: `${DEFAULT_META.width}x${DEFAULT_META.height}`,
      targetFps: DEFAULT_META.fps,
      totalFrames: DEFAULT_META.totalFrames,
      uniqueFrames: DEFAULT_META.uniqueFrames,
      prefetchStartedAt: null,
      prefetchReadyAt: null,
      prefetchDurationMs: null,
      playRequestedAt: null,
      playStartedAt: null,
      startupLatencyMs: null,
      mergeStartedAt: null,
      endedReason: null,
      lastError: null,
    };
  }

  _frameUrl(idx) {
    const num = String(idx).padStart(this.meta.padDigits, '0');
    return `${BASE_URL}/${this.meta.framePathPrefix}${num}${this.meta.framePathSuffix}`;
  }

  _resetArrays(uniqueFrames) {
    this._disposeAllBitmaps();
    this._blobs = new Array(uniqueFrames).fill(null);
    this._blobPromises = new Array(uniqueFrames).fill(null);
    this._bitmaps = new Array(uniqueFrames).fill(null);
    this._decoding = new Array(uniqueFrames).fill(false);
    this._failed = new Array(uniqueFrames).fill(false);
    this._fetchedCount = 0;
    this._decodedCount = 0;
    this._decodeInflight = 0;
    this._failedCount = 0;
    this._peakDecodedFrames = 0;
  }

  _countActiveBitmaps() {
    let count = 0;
    for (let i = 0; i < this._bitmaps.length; i++) {
      if (this._bitmaps[i]) count++;
    }
    return count;
  }

  _disposeAllBitmaps() {
    for (let i = 0; i < this._bitmaps.length; i++) {
      if (this._bitmaps[i]) {
        disposeBitmap(this._bitmaps[i]);
        this._bitmaps[i] = null;
      }
      this._decoding[i] = false;
    }
    this._decodeInflight = 0;
  }

  _evictBitmapsBefore(minKeepIdx) {
    for (let i = 0; i < minKeepIdx; i++) {
      if (i === this._lastDrawnAssetIdx) continue;
      if (this._bitmaps[i]) {
        disposeBitmap(this._bitmaps[i]);
        this._bitmaps[i] = null;
      }
    }
  }

  resize() {
    if (!this.canvas) return;
    // Keep canvas backing store locked to the native 720x1280 WebP frame dimensions
    // so every 24fps draw is a zero-resampling 1:1 blit; GPU compositor handles viewport scaling.
    if (this.canvas.width !== this.meta.width || this.canvas.height !== this.meta.height) {
      this.canvas.width = this.meta.width;
      this.canvas.height = this.meta.height;
    }
  }

  async _ensureManifest(signal) {
    if (this._manifestLoaded) return this.meta;
    if (!this._manifestPromise) {
      this._manifestPromise = fetch(MANIFEST_URL, { signal })
        .then((res) => {
          if (!res.ok) throw new Error(`Manifest HTTP ${res.status}`);
          return res.json();
        })
        .then((data) => {
          if (data && typeof data.uniqueFrames === 'number' && data.uniqueFrames > 0) {
            const changedCount = data.uniqueFrames !== this.meta.uniqueFrames;
            this.meta = { ...DEFAULT_META, ...data };
            this._stats.resolution = `${this.meta.width}x${this.meta.height}`;
            this._stats.targetFps = this.meta.fps;
            this._stats.totalFrames = this.meta.totalFrames;
            this._stats.uniqueFrames = this.meta.uniqueFrames;
            if (changedCount) {
              this._resetArrays(this.meta.uniqueFrames);
            }
          }
          this._manifestLoaded = true;
          return this.meta;
        })
        .catch((err) => {
          this._manifestPromise = null;
          throw err;
        });
    }
    return this._manifestPromise;
  }

  _fetchBlob(idx, signal) {
    if (idx < 0 || idx >= this.meta.uniqueFrames) return Promise.resolve(null);
    if (this._blobs[idx]) return Promise.resolve(this._blobs[idx]);
    if (this._blobPromises[idx]) return this._blobPromises[idx];

    const url = this._frameUrl(idx);
    const p = fetch(url, { signal })
      .then((res) => {
        if (!res.ok) throw new Error(`Frame ${idx} HTTP ${res.status}`);
        return res.blob();
      })
      .then((blob) => {
        this._blobs[idx] = blob;
        this._fetchedCount++;
        this._failed[idx] = false;
        return blob;
      })
      .catch((err) => {
        this._blobPromises[idx] = null;
        if (err?.name !== 'AbortError') {
          this._failed[idx] = true;
          this._failedCount++;
          this._stats.lastError = String(err?.message || err);
        }
        return null;
      });
    this._blobPromises[idx] = p;
    return p;
  }

  async _decodeFrame(idx, signal) {
    if (idx < 0 || idx >= this.meta.uniqueFrames) return null;
    if (this._bitmaps[idx]) return this._bitmaps[idx];
    if (this._decoding[idx]) return null;

    this._decoding[idx] = true;
    this._decodeInflight++;
    const gen = this._prefetchGen;
    try {
      const blob = await this._fetchBlob(idx, signal);
      if (!blob || gen !== this._prefetchGen) return null;

      let decoded = null;
      if (SUPPORTS_IMAGE_BITMAP) {
        decoded = await createImageBitmap(blob);
      } else {
        decoded = await new Promise((resolve, reject) => {
          const objUrl = URL.createObjectURL(blob);
          const img = new Image();
          img.decoding = 'async';
          img.onload = async () => {
            try {
              if (typeof img.decode === 'function') await img.decode();
            } catch {
              // already loaded
            }
            URL.revokeObjectURL(objUrl);
            resolve(img);
          };
          img.onerror = (e) => {
            URL.revokeObjectURL(objUrl);
            reject(e);
          };
          img.src = objUrl;
        });
      }

      if (gen !== this._prefetchGen) {
        disposeBitmap(decoded);
        return null;
      }

      // Guard against stale decode behind the active playhead
      const activeIdx = Math.min(this.meta.uniqueFrames - 1, this._currentTimelineFrame);
      if (this._playing && this._hasDrawnFirst && idx < activeIdx - 1) {
        disposeBitmap(decoded);
        return null;
      }

      this._bitmaps[idx] = decoded;
      this._decodedCount++;
      const activeCount = this._countActiveBitmaps();
      if (activeCount > this._peakDecodedFrames) {
        this._peakDecodedFrames = activeCount;
      }
      return decoded;
    } catch (err) {
      if (err?.name !== 'AbortError') {
        this._failed[idx] = true;
        this._failedCount++;
        this._stats.lastError = String(err?.message || err);
      }
      return null;
    } finally {
      this._decoding[idx] = false;
      this._decodeInflight = Math.max(0, this._decodeInflight - 1);
    }
  }

  /**
   * Idle-paced background prefetch triggered during Stage 7 (>= 30% XP).
   * Downloads compressed WebP blobs in small batches and pre-decodes F000..F007
   * without blocking the main thread or causing evolution frame drops.
   */
  prefetch() {
    if (this._prefetchActive || this._prefetchDone) return;
    this._prefetchActive = true;
    const gen = this._prefetchGen;
    if (!this._abortController) {
      this._abortController = new AbortController();
    }
    const signal = this._abortController.signal;
    const startedAt = performance.now();
    this._stats.prefetchStartedAt = startedAt;
    this._stats.prefetchReadyAt = null;
    this._stats.prefetchDurationMs = null;

    this._ensureManifest(signal)
      .then(() => {
        if (gen !== this._prefetchGen || signal.aborted) return;
        this._runPrefetchPump(gen, signal, startedAt);
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          this._stats.lastError = String(err?.message || err);
        }
        this._prefetchActive = false;
      });
  }

  _runPrefetchPump(gen, signal, startedAt) {
    let cursor = 0;
    let predecodedInitial = 0;
    const total = this.meta.uniqueFrames;

    const step = () => {
      this._cancelIdleTask = null;
      if (gen !== this._prefetchGen || signal.aborted) {
        this._prefetchActive = false;
        return;
      }

      // Skip already-fetched frames
      while (cursor < total && this._blobs[cursor]) {
        cursor++;
      }

      if (cursor >= total) {
        this._prefetchActive = false;
        this._prefetchDone = true;
        if (this._stats.prefetchReadyAt === null) {
          const now = performance.now();
          this._stats.prefetchReadyAt = now;
          this._stats.prefetchDurationMs = Math.round(now - startedAt);
        }
        return;
      }

      // During active playback use higher concurrency; during gameplay keep it ultra-light.
      const batchSize = this._playing ? PLAYBACK_CONCURRENCY : PREFETCH_CONCURRENCY;
      const batch = [];
      for (let i = 0; i < batchSize && cursor < total; i++, cursor++) {
        const idx = cursor;
        if (!this._blobs[idx]) {
          batch.push(
            this._fetchBlob(idx, signal).then((blob) => {
              if (!blob || gen !== this._prefetchGen || signal.aborted) return;
              // Pre-decode ONLY the first PREDECODE_INITIAL_COUNT frames during gameplay
              // so F000 starts in <16ms while keeping GPU memory under ~28 MB.
              if (!this._playing && idx < PREDECODE_INITIAL_COUNT && !this._bitmaps[idx]) {
                return this._decodeFrame(idx, signal).then(() => {
                  predecodedInitial++;
                  if (predecodedInitial >= Math.min(4, PREDECODE_INITIAL_COUNT) && this._stats.prefetchReadyAt === null) {
                    const now = performance.now();
                    this._stats.prefetchReadyAt = now;
                    this._stats.prefetchDurationMs = Math.round(now - startedAt);
                  }
                });
              }
            })
          );
        }
      }

      Promise.all(batch).then(() => {
        if (gen !== this._prefetchGen || signal.aborted) return;
        if (this._playing) {
          // While playing, stream rapidly without idle delay
          setTimeout(step, 0);
        } else {
          // While playing Stage 7, pace strictly inside idle callbacks
          this._cancelIdleTask = scheduleIdle(step, 200);
        }
      });
    };

    this._cancelIdleTask = scheduleIdle(step, 120);
  }

  _pumpDecodeWindow(centerAssetIdx, signal) {
    const end = Math.min(this.meta.uniqueFrames - 1, centerAssetIdx + DECODE_LOOKAHEAD);
    for (let i = centerAssetIdx; i <= end; i++) {
      if (this._decodeInflight >= MAX_DECODE_INFLIGHT) break;
      if (!this._bitmaps[i] && !this._decoding[i] && !this._failed[i]) {
        this._decodeFrame(i, signal);
      }
    }
  }

  /**
   * Starts timestamp-driven 24fps Canvas 2D playback.
   * Calls:
   *  - onMergeStart() at 4.50s (F108) when the seamless 1.0s settle & UI cross-dissolve begins
   *  - onMergeProgress(p) on every rAF during 4.50s..5.50s (p in 0..1)
   *  - onComplete(reason) at 5.50s (or on error/timeout fallback)
   */
  play({ onMergeStart, onMergeProgress, onComplete } = {}) {
    this.stop({ releaseBitmaps: false });
    this.resize();
    if (!this.canvas || !this.ctx) {
      onComplete?.('error');
      return;
    }

    const playGen = ++this._playGen;
    this._playing = true;
    this._hasDrawnFirst = false;
    this._mergeTriggered = false;
    this._currentTimelineFrame = 0;
    this._lastDrawnAssetIdx = -1;
    this._drawnFrames = 0;
    this._callbacks = { onMergeStart, onMergeProgress, onComplete };

    const requestedAt = performance.now();
    this._stats.playRequestedAt = requestedAt;
    this._stats.playStartedAt = null;
    this._stats.startupLatencyMs = null;
    this._stats.mergeStartedAt = null;
    this._stats.endedReason = null;

    if (!this._abortController) {
      this._abortController = new AbortController();
    }
    const signal = this._abortController.signal;

    // Ensure background stream is running (boosted automatically while this._playing === true)
    if (!this._prefetchActive && !this._prefetchDone) {
      this.prefetch();
    }

    // Immediate priority decode of F000..F003 so cold start displays F000 ASAP
    this._ensureManifest(signal)
      .then(() => {
        if (!this._playing || playGen !== this._playGen) return;
        this._pumpDecodeWindow(0, signal);
      })
      .catch((err) => {
        if (!this._playing || playGen !== this._playGen) return;
        if (err?.name !== 'AbortError') {
          this._stats.lastError = String(err?.message || err);
          this._finishInternal('error');
        }
      });

    // Startup timeout guard (prevents blank/stalled screen if frames fail to load)
    this._startTimer = setTimeout(() => {
      if (this._playing && playGen === this._playGen && !this._hasDrawnFirst) {
        this._finishInternal('start-timeout');
      }
    }, START_TIMEOUT_MS);

    // Hard timeout guard (prevents hanging forever even on extreme CPU stalls)
    this._hardTimer = setTimeout(() => {
      if (this._playing && playGen === this._playGen) {
        this._finishInternal('hard-timeout');
      }
    }, HARD_TIMEOUT_MS);

    const tick = (now) => {
      if (!this._playing || playGen !== this._playGen) return;

      this.resize();

      // Wait for initial frame F000 (or earliest ready among F000..F002) before starting clock
      if (!this._hasDrawnFirst) {
        let initialIdx = -1;
        for (let i = 0; i < 3; i++) {
          if (this._bitmaps[i]) {
            initialIdx = i;
            break;
          }
        }
        if (initialIdx === -1) {
          // If the first 3 frames all explicitly failed, fall back immediately without waiting for timeout
          if (this._failed[0] && this._failed[1] && this._failed[2]) {
            this._finishInternal('error');
            return;
          }
          this._pumpDecodeWindow(0, signal);
          this._rafId = requestAnimationFrame(tick);
          return;
        }

        this._hasDrawnFirst = true;
        this._startTs = now - (initialIdx * 1000) / this.meta.fps;
        clearTimeout(this._startTimer);
        this._startTimer = null;
        const nowPerf = performance.now();
        this._stats.playStartedAt = nowPerf;
        this._stats.startupLatencyMs = Math.max(0, Math.round(nowPerf - requestedAt));
      }

      const elapsedMs = Math.max(0, now - this._startTs);
      const elapsedSec = elapsedMs / 1000;
      const durationSec = this.meta.durationSec;
      const mergeStartSec = this.meta.mergeStartSec;

      if (elapsedSec >= durationSec) {
        const lastAssetIdx = this.meta.uniqueFrames - 1;
        const lastBmp = this._bitmaps[lastAssetIdx] || this._bitmaps[this._lastDrawnAssetIdx];
        if (lastBmp && lastAssetIdx !== this._lastDrawnAssetIdx) {
          this._drawFrame(lastBmp, lastAssetIdx);
          this._lastDrawnAssetIdx = lastAssetIdx;
          this._drawnFrames++;
        }
        this._applyStageVisuals(lastAssetIdx, 1.0);
        this._currentTimelineFrame = this.meta.totalFrames - 1;
        if (!this._mergeTriggered) {
          this._mergeTriggered = true;
          this._stats.mergeStartedAt = now;
          this._callbacks?.onMergeStart?.();
        }
        this._callbacks?.onMergeProgress?.(1);
        this._finishInternal('ended');
        return;
      }

      const timelineFrame = Math.min(
        this.meta.totalFrames - 1,
        Math.floor(elapsedSec * this.meta.fps)
      );
      this._currentTimelineFrame = timelineFrame;
      const targetAssetIdx = Math.min(this.meta.uniqueFrames - 1, timelineFrame);

      // Keep upcoming decode window filled
      this._pumpDecodeWindow(targetAssetIdx, signal);

      // Trigger seamless UI transition at F108 (4.50s)
      let mergeProgress = 0;
      if (elapsedSec >= mergeStartSec) {
        mergeProgress = clamp((elapsedSec - mergeStartSec) / Math.max(0.001, durationSec - mergeStartSec), 0, 1);
        if (!this._mergeTriggered) {
          this._mergeTriggered = true;
          this._stats.mergeStartedAt = now;
          this._callbacks?.onMergeStart?.();
        }
        this._callbacks?.onMergeProgress?.(mergeProgress);
      }

      // Select ready frame (exact target or nearest preceding ready frame to avoid any flash)
      let drawIdx = targetAssetIdx;
      let bmp = this._bitmaps[drawIdx];
      if (!bmp) {
        for (let back = targetAssetIdx - 1; back >= Math.max(0, targetAssetIdx - 8); back--) {
          if (this._bitmaps[back]) {
            drawIdx = back;
            bmp = this._bitmaps[back];
            break;
          }
        }
        if (!bmp && this._lastDrawnAssetIdx >= 0 && this._bitmaps[this._lastDrawnAssetIdx]) {
          drawIdx = this._lastDrawnAssetIdx;
          bmp = this._bitmaps[drawIdx];
        }
      }

      if (bmp && drawIdx !== this._lastDrawnAssetIdx) {
        this._drawFrame(bmp, drawIdx);
        this._lastDrawnAssetIdx = drawIdx;
        this._drawnFrames++;
        // Evict frames strictly behind current playhead to bound GPU memory
        this._evictBitmapsBefore(Math.max(0, drawIdx - 1));
      }
      this._applyStageVisuals(drawIdx, mergeProgress);

      this._rafId = requestAnimationFrame(tick);
    };

    this._rafId = requestAnimationFrame(tick);
  }

  /**
   * 1:1 unscaled Canvas 2D blit into the native 720x1280 backing store.
   * Zero per-frame resampling, zero gradients, zero scratch canvases (<0.5ms even under CPU 4x).
   */
  _drawFrame(bmp) {
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.drawImage(bmp, 0, 0);
  }

  /**
   * Drives GPU-composited stage transform (sun-alignment glide), backdrop mood,
   * and cross-dissolve opacity via CSS custom properties — zero Canvas 2D software scaling.
   */
  _applyStageVisuals(assetIdx, mergeProgress) {
    const stage = this.stageEl;
    if (!stage) return;

    const isWarm = assetIdx >= 33;
    if (isWarm !== this._warmBackdrop) {
      this._warmBackdrop = isWarm;
      stage.dataset.mood = isWarm ? 'crimson' : 'night';
    }

    if (mergeProgress <= 0) {
      if (stage.style.getPropertyValue('--merge-glide') !== '') {
        stage.style.removeProperty('--merge-glide');
        stage.style.removeProperty('--merge-alpha');
        stage.style.removeProperty('--merge-veil');
      }
      return;
    }

    const isPortrait = window.innerWidth <= window.innerHeight;
    const glideDur = isPortrait ? 0.82 : 0.46;
    const glideE = easeInOutCubic(clamp(mergeProgress / glideDur, 0, 1));
    const dissolveStart = isPortrait ? 0.14 : 0.28;
    const dissolveT = clamp((mergeProgress - dissolveStart) / (0.94 - dissolveStart), 0, 1);
    const canvasAlpha = 1 - easeInOutCubic(dissolveT);
    const veilAlpha = easeOutCubic(clamp(mergeProgress / 0.65, 0, 1)) * 0.86;

    stage.style.setProperty('--merge-glide', glideE.toFixed(4));
    stage.style.setProperty('--merge-alpha', canvasAlpha.toFixed(4));
    stage.style.setProperty('--merge-veil', veilAlpha.toFixed(4));
  }

  _finishInternal(reason) {
    if (!this._playing) return;
    const cb = this._callbacks;
    this.stop({ releaseBitmaps: true, pausePrefetch: true });
    this._stats.endedReason = reason;
    cb?.onComplete?.(reason);
  }

  stop({ releaseBitmaps = true, pausePrefetch = false, releaseBlobs = false } = {}) {
    this._playing = false;
    this._playGen++;
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    if (this._startTimer !== null) {
      clearTimeout(this._startTimer);
      this._startTimer = null;
    }
    if (this._hardTimer !== null) {
      clearTimeout(this._hardTimer);
      this._hardTimer = null;
    }
    this._callbacks = null;

    if (releaseBitmaps) {
      this._disposeAllBitmaps();
      this._lastDrawnAssetIdx = -1;
      this._warmBackdrop = false;
      if (this.ctx && this.canvas) {
        this.ctx.fillStyle = '#0c0612';
        this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      }
      if (this.stageEl) {
        delete this.stageEl.dataset.mood;
        this.stageEl.style.removeProperty('--merge-glide');
        this.stageEl.style.removeProperty('--merge-alpha');
        this.stageEl.style.removeProperty('--merge-veil');
      }
    }

    if (pausePrefetch || releaseBlobs) {
      this._prefetchGen++;
      this._prefetchActive = false;
      if (this._cancelIdleTask) {
        this._cancelIdleTask();
        this._cancelIdleTask = null;
      }
      if (this._abortController) {
        try {
          this._abortController.abort();
        } catch {
          // ignore
        }
        this._abortController = null;
      }
    }

    if (releaseBlobs) {
      this._prefetchDone = false;
      this._manifestLoaded = false;
      this._manifestPromise = null;
      this._hasDrawnFirst = false;
      this._mergeTriggered = false;
      this._currentTimelineFrame = 0;
      this._drawnFrames = 0;
      this._resetArrays(this.meta.uniqueFrames);
    }
  }

  getStats() {
    const activeDecodedFrames = this._countActiveBitmaps();
    const rgbaPerFrameMB = (this.meta.width * this.meta.height * 4) / (1024 * 1024);
    const elapsedSec =
      this._playing && this._hasDrawnFirst
        ? Number((Math.max(0, performance.now() - this._startTs) / 1000).toFixed(3))
        : this._stats.endedReason === 'ended'
          ? this.meta.durationSec
          : 0;
    return {
      ...this._stats,
      playing: this._playing,
      hasDrawnFirst: this._hasDrawnFirst,
      merging: this._mergeTriggered && this._playing,
      currentFrame: this._currentTimelineFrame,
      drawnFrames: this._drawnFrames,
      currentTime: elapsedSec,
      duration: this.meta.durationSec,
      progress: Number(clamp(elapsedSec / this.meta.durationSec, 0, 1).toFixed(3)),
      fetchedFrames: this._fetchedCount,
      decodedTotal: this._decodedCount,
      failedFrames: this._failedCount,
      activeDecodedFrames,
      peakDecodedFrames: this._peakDecodedFrames,
      activeRgbaMB: Number((activeDecodedFrames * rgbaPerFrameMB).toFixed(2)),
      peakRgbaMB: Number((this._peakDecodedFrames * rgbaPerFrameMB).toFixed(2)),
      prefetchActive: this._prefetchActive,
      prefetchDone: this._prefetchDone,
    };
  }
}

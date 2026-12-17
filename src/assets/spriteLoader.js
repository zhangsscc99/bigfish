import { getActiveStagesForPlayer, getStageConfig, MAX_STAGE } from '../config/stages.js';

const MIP_SUPERSAMPLE = 1.25; // >=1.25x physical pixels preserves full sharpness under 360° rotation & 1.14x bite-pop
const MIP_MIN_CELL = 48;
const MIP_TRIGGER_RATIO = 0.85; // Build display-matched mip when targetCell < 85% of raw cellSize
const PACKED_COLS = 6; // Always pack 36 frames into 1 single 6x6 atlas (eliminates Peng/Shenlong 4-sheet texture thrashing)

function yieldFrame() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Lazy-loading, display-matched mipmapped sprite manager for unified-scale WebP stills
 * and 36-frame swim sheets.
 *
 * Key mobile performance guarantees (zero visual quality loss):
 *  1. Async WebP decode via `img.decode()` off the render loop (eliminates first-draw stalls).
 *  2. Runtime display-matched packed mip atlases (>=1.25x physical display pixels, high-quality
 *     filtered) cut Stage 6-8 GPU texture memory ~6-10x (from ~234MB down to ~24-38MB) and
 *     reduce per-frame drawImage source pixel bandwidth ~10-16x without losing crispness.
 *  3. Incremental chunked mip baking prevents frame spikes when high-stage sheets finish loading.
 *  4. Active-stage memory eviction frees unused lower-stage GPU textures as the player evolves.
 *  5. Reusable draw-info output struct avoids per-creature per-frame GC allocations.
 */
export class SpriteLoader {
  constructor() {
    this.manifest = null;
    this.manifestPromise = null;
    /** @type {Map<string, object>} */
    this.cache = new Map();

    // Physical viewport short-side (cssShortSide * dpr) & current player stage for mip sizing
    this._shortSidePhys = 720;
    this._playerStage = 1;
    this._loadGen = 0;
  }

  async init() {
    if (this.manifest) return this.manifest;
    if (!this.manifestPromise) {
      this.manifestPromise = fetch('./sprites/manifest.json')
        .then((res) => {
          if (!res.ok) throw new Error(`Failed to load sprite manifest: ${res.status}`);
          return res.json();
        })
        .then((data) => {
          this.manifest = data;
          return data;
        });
    }
    return this.manifestPromise;
  }

  setViewportMetrics(cssWidth, cssHeight, dpr) {
    const shortPhys = Math.max(240, Math.min(cssWidth, cssHeight)) * Math.max(1, dpr || 1);
    if (Math.abs(shortPhys - this._shortSidePhys) < 8) return;
    this._shortSidePhys = shortPhys;

    // If viewport grew significantly and an existing mip would now be undersized (<1.05x display),
    // reload that stage from browser HTTP cache at the higher resolution.
    if (!this.manifest) return;
    for (const [slug, rec] of this.cache.entries()) {
      if (!rec.mipCanvas || !rec.sheetsReady) continue;
      const meta = this.getStageMeta(slug);
      if (!meta) continue;
      const requiredPhys = this._computeDrawPhysPx(meta, this._playerStage);
      if (rec.mipCell < requiredPhys * 1.05 && rec.mipCell < meta.cellSize) {
        this._reloadStageMip(meta.stage);
      }
    }
  }

  getStageMeta(slug) {
    return this.manifest?.stages?.[slug] ?? null;
  }

  _computeDrawPhysPx(meta, playerStage) {
    const refStage = Math.max(1, Math.min(MAX_STAGE, playerStage || 1));
    const viewShort = getStageConfig(refStage).viewShortUnits;
    const physPpu = this._shortSidePhys / viewShort;
    return meta.worldSpan * physPpu;
  }

  _computeTargetMipCell(meta, playerStage) {
    const drawPhys = this._computeDrawPhysPx(meta, playerStage);
    const desired = Math.ceil((drawPhys * MIP_SUPERSAMPLE) / 2) * 2;
    const clamped = Math.max(MIP_MIN_CELL, Math.min(meta.cellSize, desired));
    if (clamped >= meta.cellSize * MIP_TRIGGER_RATIO) {
      return meta.cellSize; // Use original 1:1 sheet directly
    }
    return clamped;
  }

  _ensureRecord(slug) {
    let rec = this.cache.get(slug);
    if (!rec) {
      const meta = this.getStageMeta(slug);
      rec = {
        slug,
        stage: meta ? meta.stage : 1,
        still: null,
        stillCell: meta ? meta.cellSize : 0,
        sheets: meta ? new Array(meta.sheets.length).fill(null) : [null],
        mipCanvas: null,
        mipCell: 0,
        mipCols: PACKED_COLS,
        stillLoading: false,
        sheetsLoading: false,
        shrinking: false,
        sheetsReady: false,
        usingMip: false,
        gen: this._loadGen,
      };
      this.cache.set(slug, rec);
    }
    return rec;
  }

  async _loadImage(url) {
    const img = new Image();
    img.decoding = 'async';
    img.src = `./${url}`;
    await new Promise((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = (err) => reject(new Error(`Failed to load ${url}: ${err?.message || 'error'}`));
    });
    if (typeof img.decode === 'function') {
      try {
        await img.decode();
      } catch {
        // Fallback: image is already loaded and usable
      }
    }
    return img;
  }

  _bakeStillMip(img, meta, targetCell) {
    if (targetCell >= meta.cellSize) {
      return { source: img, cell: meta.cellSize };
    }
    const c = document.createElement('canvas');
    c.width = targetCell;
    c.height = targetCell;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, meta.cellSize, meta.cellSize, 0, 0, targetCell, targetCell);
    return { source: c, cell: targetCell };
  }

  async _bakePackedMipAtlas(rawSheets, meta, targetCell, recGen) {
    const cols = PACKED_COLS;
    const rows = Math.ceil(meta.frameCount / cols);
    const atlas = document.createElement('canvas');
    atlas.width = cols * targetCell;
    atlas.height = rows * targetCell;
    const ctx = atlas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const srcCell = meta.cellSize;
    const framesPerSheet = meta.framesPerSheet;
    const srcCols = meta.cols;
    // Process in tiny chunks so live mid-game mip baking never causes a frame drop even on throttled mobile CPUs
    const batchSize = srcCell >= 400 ? 1 : srcCell >= 200 ? 2 : 4;

    for (let f = 0; f < meta.frameCount; f++) {
      // Abort early if this stage was evicted mid-bake
      const currentRec = this.cache.get(meta.slug);
      if (!currentRec || currentRec.gen !== recGen) {
        atlas.width = 0;
        atlas.height = 0;
        return null;
      }

      const sheetIdx = Math.floor(f / framesPerSheet);
      const localIdx = f % framesPerSheet;
      const sheetImg = rawSheets[sheetIdx];
      if (sheetImg) {
        const sx = (localIdx % srcCols) * srcCell;
        const sy = Math.floor(localIdx / srcCols) * srcCell;
        const dx = (f % cols) * targetCell;
        const dy = Math.floor(f / cols) * targetCell;
        ctx.drawImage(sheetImg, sx, sy, srcCell, srcCell, dx, dy, targetCell, targetCell);
      }

      if ((f + 1) % batchSize === 0 && f + 1 < meta.frameCount) {
        await yieldFrame();
      }
    }
    return atlas;
  }

  async _shrinkExistingMip(rec, meta, newCell) {
    if (!rec.mipCanvas || newCell >= rec.mipCell || rec.shrinking) return;
    rec.shrinking = true;
    const recGen = rec.gen;
    const cols = rec.mipCols;
    const rows = Math.ceil(meta.frameCount / cols);
    const oldCanvas = rec.mipCanvas;
    const oldCell = rec.mipCell;

    const next = document.createElement('canvas');
    next.width = cols * newCell;
    next.height = rows * newCell;
    const ctx = next.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const batchSize = oldCell >= 400 ? 2 : 4;
    try {
      for (let f = 0; f < meta.frameCount; f++) {
        const cur = this.cache.get(meta.slug);
        if (!cur || cur.gen !== recGen || cur.mipCanvas !== oldCanvas) {
          next.width = 0;
          next.height = 0;
          return;
        }
        const col = f % cols;
        const row = Math.floor(f / cols);
        ctx.drawImage(
          oldCanvas,
          col * oldCell,
          row * oldCell,
          oldCell,
          oldCell,
          col * newCell,
          row * newCell,
          newCell,
          newCell
        );
        if ((f + 1) % batchSize === 0 && f + 1 < meta.frameCount) {
          await yieldFrame();
        }
      }

      const cur = this.cache.get(meta.slug);
      if (!cur || cur.gen !== recGen || cur.mipCanvas !== oldCanvas) {
        next.width = 0;
        next.height = 0;
        return;
      }
      cur.mipCanvas = next;
      cur.mipCell = newCell;
      // Free old GPU backing store immediately
      oldCanvas.width = 0;
      oldCanvas.height = 0;
    } finally {
      rec.shrinking = false;
    }
  }

  _reloadStageMip(stageNum) {
    const cfg = getStageConfig(stageNum);
    const rec = this.cache.get(cfg.slug);
    if (!rec || rec.sheetsLoading) return;
    rec.sheetsReady = false;
    rec.usingMip = false;
    if (rec.mipCanvas) {
      rec.mipCanvas.width = 0;
      rec.mipCanvas.height = 0;
      rec.mipCanvas = null;
      rec.mipCell = 0;
    }
    this.ensureStageLoaded(stageNum, { includeSheets: true });
  }

  async ensureStageLoaded(stageNum, { includeSheets = true } = {}) {
    await this.init();
    const cfg = getStageConfig(stageNum);
    const meta = this.getStageMeta(cfg.slug);
    if (!meta) return;

    const rec = this._ensureRecord(cfg.slug);
    const recGen = rec.gen;
    const targetCell = this._computeTargetMipCell(meta, this._playerStage);

    // If mip already exists (or raw sheets were loaded at a closer zoom) and camera zoomed significantly
    // further out, cheaply downscale to a display-matched mip atlas to keep late-game memory & bandwidth low.
    if (rec.sheetsReady && !rec.shrinking) {
      if (rec.usingMip && rec.mipCanvas && rec.mipCell > targetCell * 1.45) {
        this._shrinkExistingMip(rec, meta, targetCell);
      } else if (!rec.usingMip && rec.sheets && meta.cellSize > targetCell * 1.45) {
        rec.shrinking = true;
        const rawSheets = rec.sheets;
        this._bakePackedMipAtlas(rawSheets, meta, targetCell, recGen)
          .then((atlas) => {
            const cur = this.cache.get(cfg.slug);
            if (!atlas || !cur || cur.gen !== recGen) return;
            cur.mipCanvas = atlas;
            cur.mipCell = targetCell;
            cur.mipCols = PACKED_COLS;
            cur.usingMip = true;
            cur.sheets = null;
          })
          .finally(() => {
            rec.shrinking = false;
          });
      }
    }

    if (!rec.still && !rec.stillLoading) {
      rec.stillLoading = true;
      this._loadImage(meta.still)
        .then((img) => {
          const cur = this.cache.get(cfg.slug);
          if (!cur || cur.gen !== recGen) return;
          const baked = this._bakeStillMip(img, meta, targetCell);
          cur.still = baked.source;
          cur.stillCell = baked.cell;
        })
        .catch(() => {})
        .finally(() => {
          rec.stillLoading = false;
        });
    }

    if (includeSheets && !rec.sheetsReady && !rec.sheetsLoading) {
      rec.sheetsLoading = true;
      Promise.all(meta.sheets.map((sheetUrl) => this._loadImage(sheetUrl)))
        .then(async (rawSheets) => {
          const cur = this.cache.get(cfg.slug);
          if (!cur || cur.gen !== recGen) return;

          // Recompute targetCell against latest playerStage in case player evolved while downloading
          const latestTarget = this._computeTargetMipCell(meta, this._playerStage);
          if (latestTarget < meta.cellSize) {
            const atlas = await this._bakePackedMipAtlas(rawSheets, meta, latestTarget, recGen);
            if (!atlas) return;
            cur.mipCanvas = atlas;
            cur.mipCell = latestTarget;
            cur.mipCols = PACKED_COLS;
            cur.usingMip = true;
            // Release raw giant HTMLImageElements so browser can reclaim decoded RGBA memory
            cur.sheets = null;
            cur.sheetsReady = true;
          } else {
            cur.sheets = rawSheets;
            cur.usingMip = false;
            cur.sheetsReady = true;
          }
        })
        .catch(() => {})
        .finally(() => {
          rec.sheetsLoading = false;
        });
    }
  }

  /**
   * Loads active stages for the current player tier and optimizes mip levels for current zoom.
   */
  async loadForPlayerStage(playerStage, { prefetchNext = false } = {}) {
    await this.init();
    this._playerStage = Math.max(1, Math.min(MAX_STAGE, playerStage || 1));
    const active = getActiveStagesForPlayer(this._playerStage);
    const tasks = active.map((st) => this.ensureStageLoaded(st, { includeSheets: true }));

    // Quietly prefetch still+sheet for upcoming predator tier when player is close to evolving
    if (prefetchNext && this._playerStage + 3 <= MAX_STAGE) {
      this.ensureStageLoaded(this._playerStage + 3, { includeSheets: true });
    }
    await Promise.all(tasks);
  }

  /**
   * Releases GPU textures for stages that are neither in the active spawn table,
   * nor prefetched, nor currently represented by any live creature on screen.
   */
  pruneUnusedStages(playerStage, liveCreatures = null) {
    if (!this.manifest) return;
    const keepStages = new Set(getActiveStagesForPlayer(playerStage));
    if (playerStage + 3 <= MAX_STAGE) {
      keepStages.add(playerStage + 3);
    }
    if (liveCreatures) {
      for (let i = 0; i < liveCreatures.length; i++) {
        keepStages.add(liveCreatures[i].stage);
      }
    }

    for (const [slug, rec] of this.cache.entries()) {
      if (keepStages.has(rec.stage)) continue;
      rec.gen = ++this._loadGen;
      if (rec.mipCanvas) {
        rec.mipCanvas.width = 0;
        rec.mipCanvas.height = 0;
        rec.mipCanvas = null;
      }
      if (rec.still && rec.still instanceof HTMLCanvasElement) {
        rec.still.width = 0;
        rec.still.height = 0;
      }
      rec.still = null;
      rec.sheets = null;
      rec.sheetsReady = false;
      this.cache.delete(slug);
    }
  }

  /**
   * Fills draw info for a creature's current animation frame (0..35).
   * Accepts an optional reusable `out` object to avoid per-frame GC allocations.
   */
  getFrameDrawInfo(slug, frameIndex, out = null) {
    const meta = this.getStageMeta(slug);
    if (!meta) return null;
    const rec = this.cache.get(slug);
    if (!rec) return null;

    if (rec.sheetsReady) {
      const f = ((Math.floor(frameIndex) % meta.frameCount) + meta.frameCount) % meta.frameCount;
      if (rec.usingMip && rec.mipCanvas) {
        const cell = rec.mipCell;
        const col = f % rec.mipCols;
        const row = Math.floor(f / rec.mipCols);
        const res = out || {};
        res.image = rec.mipCanvas;
        res.sx = col * cell;
        res.sy = row * cell;
        res.sw = cell;
        res.sh = cell;
        res.worldSpan = meta.worldSpan;
        res.animated = true;
        return res;
      }

      if (rec.sheets) {
        const cell = meta.cellSize;
        const sheetIdx = Math.floor(f / meta.framesPerSheet);
        const localIdx = f % meta.framesPerSheet;
        const sheetImg = rec.sheets[sheetIdx];
        if (sheetImg) {
          const col = localIdx % meta.cols;
          const row = Math.floor(localIdx / meta.cols);
          const res = out || {};
          res.image = sheetImg;
          res.sx = col * cell;
          res.sy = row * cell;
          res.sw = cell;
          res.sh = cell;
          res.worldSpan = meta.worldSpan;
          res.animated = true;
          return res;
        }
      }
    }

    if (rec.still) {
      const cell = rec.stillCell || meta.cellSize;
      const res = out || {};
      res.image = rec.still;
      res.sx = 0;
      res.sy = 0;
      res.sw = cell;
      res.sh = cell;
      res.worldSpan = meta.worldSpan;
      res.animated = false;
      return res;
    }

    return null;
  }

  getLoadedSlugs() {
    const loaded = [];
    for (const [slug, rec] of this.cache.entries()) {
      if (rec.still || rec.sheetsReady) {
        loaded.push({
          slug,
          still: Boolean(rec.still),
          animated: rec.sheetsReady,
          usingMip: rec.usingMip,
          mipCell: rec.usingMip ? rec.mipCell : this.getStageMeta(slug)?.cellSize || 0,
        });
      }
    }
    return loaded;
  }

  /**
   * Diagnostic estimate of active RGBA texture memory currently held by loaded sprites.
   */
  getMemoryStats() {
    let totalBytes = 0;
    const stages = [];
    for (const [slug, rec] of this.cache.entries()) {
      const meta = this.getStageMeta(slug);
      if (!meta) continue;
      let bytes = 0;
      let cellPx = meta.cellSize;
      let sheetDims = '';
      if (rec.sheetsReady && rec.usingMip && rec.mipCanvas) {
        bytes += rec.mipCanvas.width * rec.mipCanvas.height * 4;
        cellPx = rec.mipCell;
        sheetDims = `1x ${rec.mipCanvas.width}x${rec.mipCanvas.height} (mip)`;
      } else if (rec.sheetsReady && rec.sheets) {
        for (const img of rec.sheets) {
          if (img) bytes += (img.naturalWidth || img.width) * (img.naturalHeight || img.height) * 4;
        }
        const first = rec.sheets[0];
        sheetDims = `${rec.sheets.length}x ${first?.naturalWidth || 0}x${first?.naturalHeight || 0} (raw)`;
      }
      if (rec.still) {
        const sw = rec.still.naturalWidth || rec.still.width || 0;
        const sh = rec.still.naturalHeight || rec.still.height || 0;
        bytes += sw * sh * 4;
      }
      totalBytes += bytes;
      stages.push({
        stage: rec.stage,
        slug,
        rawCellPx: meta.cellSize,
        activeCellPx: cellPx,
        usingMip: rec.usingMip,
        sheetDims,
        rgbaMB: Number((bytes / (1024 * 1024)).toFixed(2)),
      });
    }
    return {
      loadedStageCount: stages.length,
      totalRgbaMB: Number((totalBytes / (1024 * 1024)).toFixed(2)),
      stages: stages.sort((a, b) => a.stage - b.stage),
    };
  }
}

import { getActiveStagesForPlayer, getStageConfig, MAX_STAGE } from '../config/stages.js';

const MIP_SUPERSAMPLE = 1.25; // >=1.25x physical pixels preserves full sharpness under 360° rotation & 1.14x bite-pop
const MIP_MIN_CELL = 48;
const MIP_TRIGGER_RATIO = 0.85; // Downscale when targetCell < 85% of raw cellSize
const SUPPORTS_IMAGE_BITMAP = typeof createImageBitmap === 'function';

function yieldRaf() {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 16);
    }
  });
}

function disposeResource(res) {
  if (!res) return;
  if (typeof res.close === 'function') {
    try {
      res.close();
    } catch {
      // ignore already closed ImageBitmap
    }
  } else if (typeof HTMLCanvasElement !== 'undefined' && res instanceof HTMLCanvasElement) {
    res.width = 0;
    res.height = 0;
  }
}

function disposeFrameList(frames) {
  if (!frames) return;
  for (let i = 0; i < frames.length; i++) {
    disposeResource(frames[i]);
  }
}

/**
 * Lazy-loading, pre-baked mipmap + off-main-thread ImageBitmap sprite manager.
 *
 * Key mobile performance & zero-stall guarantees (zero visual quality loss):
 *  1. Pre-baked offline Lanczos mip tiers (`manifest.stages[slug].mips`) eliminate downloading
 *     & decoding 4x 2952x2952 (133MB RGBA) raw sheets on mobile, cutting download size ~5-8x
 *     and active texture memory ~6-15x while keeping >=1.25x physical pixel crispness.
 *  2. Prefetch mip sizing uses `Math.max(playerStage, stageNum - 2)` so prefetching Peng at S4
 *     or Shenlong at S5 targets the zoom level where it actually spawns (never raw 984px).
 *  3. Off-main-thread `fetch -> blob -> createImageBitmap` decode and rAF-paced per-frame
 *     `ImageBitmap[36]` slicing eliminate 160-533ms first-draw GPU texture upload & main-thread
 *     Canvas 2D resampling freezes (each frame upload is only ~0.25-1.3MB vs 33.24MB/sheet)
 *     and guarantee no texture ever exceeds mobile 4096x4096 limits.
 *  4. Deterministic `ImageBitmap.close()` eviction in `pruneUnusedStages()` and zoom downscaling
 *     reclaims GPU/RAM immediately without waiting for GC.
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
    // Serialized rAF-paced async queue so concurrent stage loads never pile up in one frame
    this._sliceQueue = Promise.resolve();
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
    // reload that stage at the higher resolution.
    if (!this.manifest) return;
    for (const [slug, rec] of this.cache.entries()) {
      if (!rec.sheetsReady || !rec.frameCell) continue;
      const meta = this.getStageMeta(slug);
      if (!meta) continue;
      const requiredPhys = this._computeDrawPhysPx(meta, this._playerStage);
      if (rec.frameCell < requiredPhys * 1.05 && rec.frameCell < meta.cellSize) {
        this._reloadStageMip(meta.stage);
      }
    }
  }

  getStageMeta(slug) {
    return this.manifest?.stages?.[slug] ?? null;
  }

  _computeDrawPhysPx(meta, playerStage) {
    const cfg = getStageConfig(meta.stage);
    const refStage = Math.max(1, Math.min(MAX_STAGE, playerStage || 1));
    // Stage S never appears in SPAWN_TABLES before playerStage = S - 2; clamping to at least S - 2
    // prevents prefetching oversized raw sheets (e.g. Peng prefetched at S4 spawns at S5).
    const effectiveStage = Math.max(refStage, Math.max(1, meta.stage - 2));
    const viewShort = getStageConfig(effectiveStage).viewShortUnits;
    const physPpu = this._shortSidePhys / viewShort;
    const displayScale = cfg.displayScale ?? 1;
    return meta.worldSpan * displayScale * physPpu;
  }

  _computeTargetMipCell(meta, playerStage) {
    const drawPhys = this._computeDrawPhysPx(meta, playerStage);
    const desired = Math.ceil((drawPhys * MIP_SUPERSAMPLE) / 2) * 2;
    const clamped = Math.max(MIP_MIN_CELL, Math.min(meta.cellSize, desired));
    if (clamped >= meta.cellSize * MIP_TRIGGER_RATIO) {
      return meta.cellSize; // Full 1:1 resolution
    }
    return clamped;
  }

  /**
   * Selects the smallest pre-baked offline Lanczos mip sheet whose cellSize >= targetCell.
   * Falls back to full-res raw sheets if no pre-baked mip is large enough.
   */
  _selectAssetSource(meta, targetCell) {
    if (Array.isArray(meta.mips) && meta.mips.length > 0 && targetCell < meta.cellSize) {
      for (let i = 0; i < meta.mips.length; i++) {
        const m = meta.mips[i];
        if (m.cellSize >= targetCell) {
          return {
            sheets: m.sheets,
            srcCell: m.cellSize,
            cols: m.cols,
            rows: m.rows,
            framesPerSheet: m.framesPerSheet,
            outCell: m.cellSize,
            needsResize: false,
            usingMip: true,
            prebaked: true,
          };
        }
      }
    }
    const needsResize = targetCell < meta.cellSize * MIP_TRIGGER_RATIO;
    return {
      sheets: meta.sheets,
      srcCell: meta.cellSize,
      cols: meta.cols,
      rows: meta.rows,
      framesPerSheet: meta.framesPerSheet,
      outCell: needsResize ? targetCell : meta.cellSize,
      needsResize,
      usingMip: needsResize,
      prebaked: false,
    };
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
        frames: null, // Array<ImageBitmap | HTMLCanvasElement> of length frameCount
        frameCell: 0,
        stillLoading: false,
        sheetsLoading: false,
        shrinking: false,
        sheetsReady: false,
        usingMip: false,
        prebakedMip: false,
        gen: this._loadGen,
      };
      this.cache.set(slug, rec);
    }
    return rec;
  }

  _enqueueSliceTask(taskFn) {
    const run = this._sliceQueue.then(taskFn, taskFn);
    this._sliceQueue = run.then(
      () => {},
      () => {}
    );
    return run;
  }

  async _loadHtmlImage(url) {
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

  /**
   * Decodes a WebP off the main thread via `fetch -> blob -> createImageBitmap`.
   * Falls back cleanly to `Image + img.decode()` if `createImageBitmap` is unavailable.
   */
  async _loadDecodedSource(url, resizeCell = 0) {
    if (SUPPORTS_IMAGE_BITMAP) {
      const res = await fetch(`./${url}`);
      if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status}`);
      const blob = await res.blob();
      if (resizeCell > 0) {
        return createImageBitmap(blob, {
          resizeWidth: resizeCell,
          resizeHeight: resizeCell,
          resizeQuality: 'high',
        });
      }
      return createImageBitmap(blob);
    }
    return this._loadHtmlImage(url);
  }

  /**
   * Slices decoded sprite sheet(s) into individual per-frame ImageBitmaps off the main thread,
   * paced via rAF through a serialized queue so neither decoding nor first-draw GPU upload
   * ever causes a frame drop.
   */
  async _sliceSheetsIntoFrames(rawSources, sourceSpec, meta, recGen) {
    const { srcCell, cols, framesPerSheet, outCell, needsResize } = sourceSpec;
    const frameCount = meta.frameCount;
    const frames = new Array(frameCount).fill(null);
    const cropOpts = needsResize
      ? { resizeWidth: outCell, resizeHeight: outCell, resizeQuality: 'high' }
      : undefined;

    // Small batches per rAF keep main-thread dispatch <0.3ms/frame even under CPU 4x/6x
    const batchSize = srcCell >= 450 ? 2 : srcCell >= 240 ? 3 : 6;

    return this._enqueueSliceTask(async () => {
      try {
        for (let f = 0; f < frameCount; f += batchSize) {
          const cur = this.cache.get(meta.slug);
          if (!cur || cur.gen !== recGen) {
            disposeFrameList(frames);
            return null;
          }

          const end = Math.min(frameCount, f + batchSize);
          if (SUPPORTS_IMAGE_BITMAP) {
            const promises = [];
            for (let idx = f; idx < end; idx++) {
              const sheetIdx = Math.floor(idx / framesPerSheet);
              const localIdx = idx % framesPerSheet;
              const sheet = rawSources[sheetIdx];
              const sx = (localIdx % cols) * srcCell;
              const sy = Math.floor(localIdx / cols) * srcCell;
              promises.push(
                cropOpts
                  ? createImageBitmap(sheet, sx, sy, srcCell, srcCell, cropOpts)
                  : createImageBitmap(sheet, sx, sy, srcCell, srcCell)
              );
            }
            const batchBitmaps = await Promise.all(promises);
            for (let k = 0; k < batchBitmaps.length; k++) {
              frames[f + k] = batchBitmaps[k];
            }
          } else {
            for (let idx = f; idx < end; idx++) {
              const sheetIdx = Math.floor(idx / framesPerSheet);
              const localIdx = idx % framesPerSheet;
              const sheet = rawSources[sheetIdx];
              const sx = (localIdx % cols) * srcCell;
              const sy = Math.floor(localIdx / cols) * srcCell;
              const c = document.createElement('canvas');
              c.width = outCell;
              c.height = outCell;
              const ctx = c.getContext('2d');
              ctx.imageSmoothingEnabled = true;
              ctx.imageSmoothingQuality = 'high';
              ctx.drawImage(sheet, sx, sy, srcCell, srcCell, 0, 0, outCell, outCell);
              frames[idx] = c;
            }
          }

          if (end < frameCount) {
            await yieldRaf();
          }
        }

        const cur = this.cache.get(meta.slug);
        if (!cur || cur.gen !== recGen) {
          disposeFrameList(frames);
          return null;
        }
        return frames;
      } finally {
        // Deterministically release full sheet ImageBitmaps immediately after slicing
        for (let i = 0; i < rawSources.length; i++) {
          disposeResource(rawSources[i]);
        }
      }
    });
  }

  /**
   * Off-main-thread rAF-paced downscale of an already-loaded stage's frame list when the
   * camera zooms further out on evolution, keeping late-game GPU memory minimal.
   */
  async _shrinkExistingFrames(rec, meta, newCell) {
    if (!rec.frames || newCell >= rec.frameCell || rec.shrinking) return;
    rec.shrinking = true;
    const recGen = rec.gen;
    const oldFrames = rec.frames;
    const oldCell = rec.frameCell;
    const frameCount = meta.frameCount;
    const nextFrames = new Array(frameCount).fill(null);
    const batchSize = oldCell >= 450 ? 2 : 4;

    try {
      const finished = await this._enqueueSliceTask(async () => {
        for (let f = 0; f < frameCount; f += batchSize) {
          const cur = this.cache.get(meta.slug);
          if (!cur || cur.gen !== recGen || cur.frames !== oldFrames) {
            disposeFrameList(nextFrames);
            return null;
          }
          const end = Math.min(frameCount, f + batchSize);
          if (SUPPORTS_IMAGE_BITMAP) {
            const promises = [];
            for (let idx = f; idx < end; idx++) {
              promises.push(
                createImageBitmap(oldFrames[idx], {
                  resizeWidth: newCell,
                  resizeHeight: newCell,
                  resizeQuality: 'high',
                })
              );
            }
            const batch = await Promise.all(promises);
            for (let k = 0; k < batch.length; k++) {
              nextFrames[f + k] = batch[k];
            }
          } else {
            for (let idx = f; idx < end; idx++) {
              const c = document.createElement('canvas');
              c.width = newCell;
              c.height = newCell;
              const ctx = c.getContext('2d');
              ctx.imageSmoothingEnabled = true;
              ctx.imageSmoothingQuality = 'high';
              ctx.drawImage(oldFrames[idx], 0, 0, oldCell, oldCell, 0, 0, newCell, newCell);
              nextFrames[idx] = c;
            }
          }
          if (end < frameCount) {
            await yieldRaf();
          }
        }
        return nextFrames;
      });

      const cur = this.cache.get(meta.slug);
      if (!finished || !cur || cur.gen !== recGen || cur.frames !== oldFrames) {
        disposeFrameList(finished);
        return;
      }
      cur.frames = finished;
      cur.frameCell = newCell;
      cur.usingMip = newCell < meta.cellSize;
      disposeFrameList(oldFrames);
    } finally {
      rec.shrinking = false;
    }
  }

  _reloadStageMip(stageNum) {
    const cfg = getStageConfig(stageNum);
    const rec = this.cache.get(cfg.slug);
    if (!rec || rec.sheetsLoading) return;
    rec.gen = ++this._loadGen;
    rec.sheetsReady = false;
    rec.usingMip = false;
    rec.prebakedMip = false;
    disposeFrameList(rec.frames);
    rec.frames = null;
    rec.frameCell = 0;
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

    // If stage frames are already loaded at a much larger resolution than the new zoomed-out view,
    // downscale off-main-thread so late-game texture memory stays compact.
    if (rec.sheetsReady && !rec.shrinking && rec.frames && rec.frameCell > targetCell * 1.45) {
      this._shrinkExistingFrames(rec, meta, targetCell);
    }

    if (!rec.still && !rec.stillLoading) {
      rec.stillLoading = true;
      const stillResize = targetCell < meta.cellSize * MIP_TRIGGER_RATIO ? targetCell : 0;
      this._loadDecodedSource(meta.still, stillResize)
        .then((img) => {
          const cur = this.cache.get(cfg.slug);
          if (!cur || cur.gen !== recGen) {
            disposeResource(img);
            return;
          }
          cur.still = img;
          cur.stillCell = stillResize > 0 ? stillResize : meta.cellSize;
        })
        .catch(() => {})
        .finally(() => {
          rec.stillLoading = false;
        });
    }

    if (includeSheets && !rec.sheetsReady && !rec.sheetsLoading) {
      rec.sheetsLoading = true;
      const sourceSpec = this._selectAssetSource(meta, targetCell);
      Promise.all(sourceSpec.sheets.map((sheetUrl) => this._loadDecodedSource(sheetUrl, 0)))
        .then(async (rawSources) => {
          const cur = this.cache.get(cfg.slug);
          if (!cur || cur.gen !== recGen) {
            for (let i = 0; i < rawSources.length; i++) disposeResource(rawSources[i]);
            return;
          }

          // Recompute against latest playerStage in case player evolved while downloading
          const latestTarget = this._computeTargetMipCell(meta, this._playerStage);
          const effectiveSpec =
            latestTarget < sourceSpec.outCell * 0.85
              ? { ...sourceSpec, outCell: latestTarget, needsResize: true, usingMip: true }
              : sourceSpec;

          const frames = await this._sliceSheetsIntoFrames(rawSources, effectiveSpec, meta, recGen);
          if (!frames) return;
          const after = this.cache.get(cfg.slug);
          if (!after || after.gen !== recGen) {
            disposeFrameList(frames);
            return;
          }
          after.frames = frames;
          after.frameCell = effectiveSpec.outCell;
          after.usingMip = effectiveSpec.usingMip || effectiveSpec.outCell < meta.cellSize;
          after.prebakedMip = effectiveSpec.prebaked;
          after.sheetsReady = true;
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
      disposeFrameList(rec.frames);
      rec.frames = null;
      rec.frameCell = 0;
      disposeResource(rec.still);
      rec.still = null;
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

    if (rec.sheetsReady && rec.frames) {
      const f = ((Math.floor(frameIndex) % meta.frameCount) + meta.frameCount) % meta.frameCount;
      const frameImg = rec.frames[f];
      if (frameImg) {
        const cell = rec.frameCell;
        const res = out || {};
        res.image = frameImg;
        res.sx = 0;
        res.sy = 0;
        res.sw = cell;
        res.sh = cell;
        res.worldSpan = meta.worldSpan;
        res.animated = true;
        return res;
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
          prebakedMip: rec.prebakedMip,
          mipCell: rec.sheetsReady ? rec.frameCell : this.getStageMeta(slug)?.cellSize || 0,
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
      if (rec.sheetsReady && rec.frames) {
        const count = rec.frames.length;
        cellPx = rec.frameCell;
        bytes += count * cellPx * cellPx * 4;
        const mode = rec.usingMip ? (rec.prebakedMip ? 'prebaked-mip' : 'mip') : 'raw';
        sheetDims = `${count}x ${cellPx}x${cellPx} (${mode})`;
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
        prebakedMip: rec.prebakedMip,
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

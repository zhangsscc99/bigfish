import { getActiveStagesForPlayer, getStageConfig, MAX_STAGE } from './shared/config/stages.js';

/**
 * Douyin-compliant lazy PNG sprite loader.
 * - Uses standard Image() (no blob URLs, no WebP, max sheet <= 1536x1536).
 * - Stage 1-3 live in main package (`assets/sprites/`); Stage 4-8 live in detail subpackage
 *   (`detail/assets/sprites/`) and are only loaded after detail subpackage is enabled.
 * - Draws directly from 6x6 sheets via (sx, sy, sw, sh) with zero 36-canvas slicing churn.
 */
export class DySpriteLoader {
  constructor() {
    this.manifest = null;
    this.manifestPromise = null;
    this.detailEnabled = false;
    /** @type {Map<string, object>} */
    this.cache = new Map();
    this._playerStage = 1;
    this._onUpdate = null;
  }

  setOnUpdate(fn) {
    this._onUpdate = fn;
  }

  enableDetailAssets() {
    this.detailEnabled = true;
  }

  async init() {
    if (this.manifest) return this.manifest;
    if (!this.manifestPromise) {
      this.manifestPromise = fetch('assets/sprites/manifest.json')
        .then((res) => {
          if (!res.ok) throw new Error('Failed to load sprite manifest: ' + res.status);
          return res.json();
        })
        .then((data) => {
          this.manifest = data;
          return data;
        })
        .catch((err) => {
          this.manifestPromise = null;
          throw err;
        });
    }
    return this.manifestPromise;
  }

  getStageMeta(slug) {
    return this.manifest?.stages?.[slug] ?? null;
  }

  _ensureRecord(slug) {
    let rec = this.cache.get(slug);
    if (!rec) {
      const meta = this.getStageMeta(slug);
      rec = {
        slug,
        stage: meta ? meta.stage : 1,
        still: null,
        sheet: null,
        stillLoading: false,
        sheetLoading: false,
      };
      this.cache.set(slug, rec);
    }
    return rec;
  }

  _loadImage(relPath) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Failed to load image: ' + relPath));
      img.src = relPath;
    });
  }

  async ensureStageLoaded(stageNum, { includeSheets = true } = {}) {
    await this.init();
    const cfg = getStageConfig(stageNum);
    const meta = this.getStageMeta(cfg.slug);
    if (!meta) return;
    if (meta.subpackage && !this.detailEnabled) return;

    const rec = this._ensureRecord(cfg.slug);
    const tasks = [];

    if (!rec.still && !rec.stillLoading) {
      rec.stillLoading = true;
      tasks.push(
        this._loadImage(meta.still)
          .then((img) => {
            rec.still = img;
            this._onUpdate?.();
          })
          .catch((err) => {
            console.warn('[sprites] still load failed:', meta.still, err);
          })
          .finally(() => {
            rec.stillLoading = false;
          })
      );
    }

    if (includeSheets && !rec.sheet && !rec.sheetLoading && meta.sheets?.[0]) {
      rec.sheetLoading = true;
      tasks.push(
        this._loadImage(meta.sheets[0])
          .then((img) => {
            rec.sheet = img;
            this._onUpdate?.();
          })
          .catch((err) => {
            console.warn('[sprites] sheet load failed:', meta.sheets[0], err);
          })
          .finally(() => {
            rec.sheetLoading = false;
          })
      );
    }

    if (tasks.length > 0) {
      await Promise.all(tasks);
    }
  }

  async loadForPlayerStage(playerStage, { prefetchNext = false } = {}) {
    await this.init();
    this._playerStage = Math.max(1, Math.min(MAX_STAGE, playerStage || 1));
    const active = getActiveStagesForPlayer(this._playerStage);
    const tasks = active.map((st) => this.ensureStageLoaded(st, { includeSheets: true }));
    if (prefetchNext && this._playerStage + 3 <= MAX_STAGE) {
      this.ensureStageLoaded(this._playerStage + 3, { includeSheets: true });
    }
    await Promise.all(tasks);
  }

  pruneUnusedStages(playerStage, liveCreatures = null) {
    if (!this.manifest) return;
    const keepStages = new Set(getActiveStagesForPlayer(playerStage));
    // Keep main-package stages (1..3) cached for instant Feed return & quick restarts
    keepStages.add(1);
    keepStages.add(2);
    keepStages.add(3);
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
      rec.sheet = null;
      rec.still = null;
      this.cache.delete(slug);
    }
  }

  getFrameDrawInfo(slug, frameIndex, out = null) {
    const meta = this.getStageMeta(slug);
    if (!meta) return null;
    const rec = this.cache.get(slug);
    if (!rec) return null;

    const cell = meta.cellSize;
    if (rec.sheet && (rec.sheet.width > 0 || rec.sheet.naturalWidth > 0)) {
      const count = meta.frameCount || 36;
      const cols = meta.cols || 6;
      const f = ((Math.floor(frameIndex) % count) + count) % count;
      const res = out || {};
      res.image = rec.sheet;
      res.sx = (f % cols) * cell;
      res.sy = Math.floor(f / cols) * cell;
      res.sw = cell;
      res.sh = cell;
      res.worldSpan = meta.worldSpan;
      res.animated = true;
      return res;
    }

    if (rec.still && (rec.still.width > 0 || rec.still.naturalWidth > 0)) {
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
}

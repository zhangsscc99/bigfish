import { getActiveStagesForPlayer, getStageConfig, MAX_STAGE } from '../config/stages.js';

/**
 * Lazy-loading sprite manager for unified-scale WebP stills and 36-frame swim sheets.
 * Only downloads stages currently needed around the player (plus gentle prefetch for the next tier),
 * keeping initial network transfer very small while ensuring smooth 20 fps animations.
 */
export class SpriteLoader {
  constructor() {
    this.manifest = null;
    this.manifestPromise = null;
    /** @type {Map<string, { still: HTMLImageElement|null, sheets: (HTMLImageElement|null)[], stillLoading: boolean, sheetsLoading: boolean, sheetsReady: boolean }>} */
    this.cache = new Map();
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

  getStageMeta(slug) {
    return this.manifest?.stages?.[slug] ?? null;
  }

  _ensureRecord(slug) {
    let rec = this.cache.get(slug);
    if (!rec) {
      const meta = this.getStageMeta(slug);
      rec = {
        still: null,
        sheets: new Array(meta ? meta.sheets.length : 1).fill(null),
        stillLoading: false,
        sheetsLoading: false,
        sheetsReady: false,
      };
      this.cache.set(slug, rec);
    }
    return rec;
  }

  _loadImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = (err) => reject(new Error(`Failed to load ${url}: ${err?.message || 'error'}`));
      img.src = `./${url}`;
    });
  }

  async ensureStageLoaded(stageNum, { includeSheets = true } = {}) {
    await this.init();
    const cfg = getStageConfig(stageNum);
    const meta = this.getStageMeta(cfg.slug);
    if (!meta) return;

    const rec = this._ensureRecord(cfg.slug);

    if (!rec.still && !rec.stillLoading) {
      rec.stillLoading = true;
      this._loadImage(meta.still)
        .then((img) => {
          rec.still = img;
        })
        .catch(() => {})
        .finally(() => {
          rec.stillLoading = false;
        });
    }

    if (includeSheets && !rec.sheetsReady && !rec.sheetsLoading) {
      rec.sheetsLoading = true;
      Promise.all(
        meta.sheets.map((sheetUrl, idx) =>
          this._loadImage(sheetUrl).then((img) => {
            rec.sheets[idx] = img;
          })
        )
      )
        .then(() => {
          rec.sheetsReady = true;
        })
        .catch(() => {})
        .finally(() => {
          rec.sheetsLoading = false;
        });
    }
  }

  /**
   * Loads active stages for the current player tier.
   * Waits for the player's own still + active stage stills to settle so first paint is crisp.
   */
  async loadForPlayerStage(playerStage, { prefetchNext = false } = {}) {
    await this.init();
    const active = getActiveStagesForPlayer(playerStage);
    const tasks = active.map((st) => this.ensureStageLoaded(st, { includeSheets: true }));

    // Quietly prefetch still+sheet for upcoming predator tier when player is close to evolving
    if (prefetchNext && playerStage + 3 <= MAX_STAGE) {
      this.ensureStageLoaded(playerStage + 3, { includeSheets: true });
    }
    await Promise.all(tasks);
  }

  /**
   * Returns draw info for a creature's current animation frame (0..35).
   * Falls back seamlessly to the centered still frame while sheet is still downloading.
   */
  getFrameDrawInfo(slug, frameIndex) {
    const meta = this.getStageMeta(slug);
    if (!meta) return null;
    const rec = this.cache.get(slug);
    if (!rec) return null;

    const cell = meta.cellSize;
    if (rec.sheetsReady) {
      const f = ((Math.floor(frameIndex) % meta.frameCount) + meta.frameCount) % meta.frameCount;
      const sheetIdx = Math.floor(f / meta.framesPerSheet);
      const localIdx = f % meta.framesPerSheet;
      const sheetImg = rec.sheets[sheetIdx];
      if (sheetImg) {
        const col = localIdx % meta.cols;
        const row = Math.floor(localIdx / meta.cols);
        return {
          image: sheetImg,
          sx: col * cell,
          sy: row * cell,
          sw: cell,
          sh: cell,
          worldSpan: meta.worldSpan,
          animated: true,
        };
      }
    }

    if (rec.still) {
      return {
        image: rec.still,
        sx: 0,
        sy: 0,
        sw: cell,
        sh: cell,
        worldSpan: meta.worldSpan,
        animated: false,
      };
    }

    return null;
  }

  getLoadedSlugs() {
    const loaded = [];
    for (const [slug, rec] of this.cache.entries()) {
      if (rec.still || rec.sheetsReady) {
        loaded.push({ slug, still: Boolean(rec.still), animated: rec.sheetsReady });
      }
    }
    return loaded;
  }
}

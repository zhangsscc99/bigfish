/**
 * Infinite deep-sea background renderer — v2 neon "deep-sea ray-traced" tile.
 *
 * World-space seamless tiling of the 1536² baked Cycles ocean tile
 * (docs/OCEAN-BG-NEON.md) with the original parallax plankton / current lines kept
 * on top for motion cues while swimming.
 *
 * Mobile-friendly (software-canvas safe):
 * - Tile decoded once (no `img.decoding` — Douyin's SDK Image forbids writing it),
 *   then blitted 1:1 from a device-resolution tile source
 *   (no per-frame resampling).
 * - Background is cached in a screen-sized double buffer: each frame the previous
 *   frame is copied shifted by the camera delta (1 opaque copy) and only the thin
 *   newly-exposed strips are re-tiled — so the per-frame cost is ~2 screen blits,
 *   on par with the old pre-baked gradient, even under CPU 4× throttling.
 * - Screen resize / zoom jumps / tile wrap jumps fall back to a full re-tile.
 * - Current contour lines batched into 1 path stroke; three parallax mote layers
 *   batched into 3 fill() calls per layer (9 fills total).
 * - Fallback: flat deep-blue fill before decode / on failure (no flash, no crash).
 * - Lazy: web builds only request the tile once gameplay starts
 *   (`active = sim.mode !== 'title'`), keeping the title screen's 17-req /
 *   600 KiB budget untouched. Douyin detail page requests it immediately.
 */

function posMod(n, m) {
  return ((n % m) + m) % m;
}

const LAYER_CONFIG = [
  { parallax: 0.35, tile: 360, scale: 0.8 },
  { parallax: 0.65, tile: 320, scale: 1.0 },
  { parallax: 1.0, tile: 280, scale: 1.15 },
];

const MOTE_TINTS = ['#ffcf80', '#87dfd6', '#b7e8f5'];
const TWO_PI = Math.PI * 2;
const FALLBACK_FILL = '#173a56';

// Deterministic pseudo-random table for plankton / light motes, pre-grouped by [layer][tintIdx]
const MOTE_COUNT = 54;
const MOTES_BY_LAYER_TINT = [
  [[], [], []],
  [[], [], []],
  [[], [], []],
];
for (let i = 0; i < MOTE_COUNT; i++) {
  const s1 = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  const s2 = Math.sin(i * 269.5 + 183.3) * 43758.5453;
  const s3 = Math.sin(i * 419.2 + 97.1) * 43758.5453;
  const fx = s1 - Math.floor(s1);
  const fy = s2 - Math.floor(s2);
  const fz = s3 - Math.floor(s3);
  const layer = i % 3;
  const tintIdx = i % 5 === 0 ? 0 : i % 2 === 0 ? 1 : 2;
  MOTES_BY_LAYER_TINT[layer][tintIdx].push({
    fx,
    fy,
    size: 1.1 + fz * 2.4,
    phase: fz * TWO_PI,
  });
}

function isDouyinHost() {
  return typeof dy !== 'undefined' && typeof dy.createOffscreenVideo === 'function';
}

export function oceanTileUrl() {
  // Web build serves public/assets at the site root (vite base './').
  // Douyin detail subpackage places its runtime assets under detail/assets/.
  // Douyin CLI build rewrites .webp assets to .png without touching JS references,
  // so the detail subpackage ships a JPEG tile (jpeg is kept as-is by the pipeline).
  return isDouyinHost()
    ? 'detail/assets/ocean/ocean-bg.jpg'
    : 'assets/ocean/ocean-bg.webp';
}

export class OceanBackground {
  constructor() {
    this._tile = null;
    this._tileRequested = false;

    // Device-resolution tile source (Image at native 1536² or a downscaled canvas).
    this._src = null;
    this._srcDev = 0;

    // Screen-sized double buffer (device pixels).
    this._bufA = null;
    this._bufB = null;
    this._bufW = 0;
    this._bufH = 0;
    this._bufKey = '';
    this._prevOx = null;
    this._prevOy = 0;

    // Douyin detail page has no title cover to protect — start decoding right away.
    if (isDouyinHost()) this._ensureTile();
  }

  _ensureTile() {
    if (this._tileRequested || this._tile) return;
    this._tileRequested = true;
    const img = new Image();
    img.onload = () => {
      this._tile = img;
      this._src = null;
    };
    img.onerror = () => {
      this._tileRequested = false; // keep the flat fallback; retry next activate
    };
    img.src = oceanTileUrl();
  }

  _ensureSource(devTile) {
    const img = this._tile;
    if (!img) return null;
    const native = img.naturalWidth || img.width || 1536;
    if (devTile >= native) {
      this._src = img;
      this._srcDev = native;
      return img;
    }
    if (this._src && this._srcDev === devTile) return this._src;
    const c = this._src && this._src.tagName === 'CANVAS' ? this._src : document.createElement('canvas');
    c.width = devTile;
    c.height = devTile;
    const sctx = c.getContext('2d');
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = 'high';
    sctx.drawImage(img, 0, 0, devTile, devTile);
    this._src = c;
    this._srcDev = devTile;
    return c;
  }

  // Paint the tiled ocean into a device-pixel context over a region (1:1 pixel copies).
  _paintRegion(bctx, rx0, ry0, rw, rh, ox, oy, tileDev, src) {
    const x1 = rx0 + rw;
    const y1 = ry0 + rh;
    for (let tx = -ox; tx < x1; tx += tileDev) {
      const ix0 = Math.max(rx0, tx);
      const ix1 = Math.min(x1, tx + tileDev);
      if (ix1 <= ix0) continue;
      for (let ty = -oy; ty < y1; ty += tileDev) {
        const iy0 = Math.max(ry0, ty);
        const iy1 = Math.min(y1, ty + tileDev);
        if (iy1 <= iy0) continue;
        bctx.drawImage(
          src,
          ix0 - tx, iy0 - ty, ix1 - ix0, iy1 - iy0,
          ix0, iy0, ix1 - ix0, iy1 - iy0
        );
      }
    }
  }

  _renderTileToBuf(width, height, camX, camY, ppu, dpr) {
    const devW = Math.max(1, Math.round(width * dpr));
    const devH = Math.max(1, Math.round(height * dpr));
    const native = this._tile.naturalWidth || this._tile.width || 1536;
    const tileDev = Math.max(128, Math.min(native, Math.round(Math.max(width, height) * dpr)));
    const src = this._ensureSource(tileDev);
    if (!src) return null;

    const ox = posMod(Math.round(camX * ppu * dpr), tileDev);
    const oy = posMod(Math.round(camY * ppu * dpr), tileDev);

    if (!this._bufA || this._bufW !== devW || this._bufH !== devH) {
      this._bufA = document.createElement('canvas');
      this._bufB = document.createElement('canvas');
      this._bufA.width = this._bufB.width = devW;
      this._bufA.height = this._bufB.height = devH;
      this._bufW = devW;
      this._bufH = devH;
      this._bufKey = '';
    }

    const key = devW + '|' + devH;
    let dx = 0;
    let dy = 0;
    let full = key !== this._bufKey || this._prevOx === null;
    if (!full) {
      dx = this._prevOx - ox;
      dy = this._prevOy - oy;
      // Wrap jump or big camera/zoom jump → full re-tile.
      if (Math.abs(dx) > tileDev * 0.5) dx = dx > 0 ? dx - tileDev : dx + tileDev;
      if (Math.abs(dy) > tileDev * 0.5) dy = dy > 0 ? dy - tileDev : dy + tileDev;
      if (Math.abs(dx) >= devW || Math.abs(dy) >= devH) full = true;
    }

    const prev = this._bufA;
    const dst = this._bufB;
    const dctx = dst.getContext('2d');
    dctx.imageSmoothingEnabled = false;

    if (full) {
      this._paintRegion(dctx, 0, 0, devW, devH, ox, oy, tileDev, src);
    } else {
      // Shift previous frame by camera delta (1 opaque copy), then re-tile exposed strips.
      dctx.drawImage(prev, dx, dy);
      if (dx > 0) this._paintRegion(dctx, 0, 0, dx, devH, ox, oy, tileDev, src);
      else if (dx < 0) this._paintRegion(dctx, devW + dx, 0, -dx, devH, ox, oy, tileDev, src);
      if (dy > 0) this._paintRegion(dctx, 0, 0, devW, dy, ox, oy, tileDev, src);
      else if (dy < 0) this._paintRegion(dctx, 0, devH + dy, devW, -dy, ox, oy, tileDev, src);
    }

    this._bufA = dst;
    this._bufB = prev;
    this._bufKey = key;
    this._prevOx = ox;
    this._prevOy = oy;
    return dst;
  }

  render(ctx, width, height, camX, camY, ppu, time, stageProgress, dpr = 1, active = true) {
    if (active) this._ensureTile();

    // 1. Deep-sea tile: world-space seamless tiling from the screen-sized cache.
    if (this._tile) {
      const buf = this._renderTileToBuf(width, height, camX, camY, ppu, dpr);
      if (buf) {
        ctx.drawImage(buf, 0, 0, width, height);
      } else {
        ctx.fillStyle = FALLBACK_FILL;
        ctx.fillRect(0, 0, width, height);
      }
    } else {
      // Fallback before decode / on error: flat mid deep-sea tone matching the tile palette.
      ctx.fillStyle = FALLBACK_FILL;
      ctx.fillRect(0, 0, width, height);
    }

    // 2. Subtle underwater current contour lines (batched into 1 single path stroke)
    const waveTile = 320;
    const wOffX = posMod(camX * ppu * 0.55, waveTile);
    const wOffY = posMod(camY * ppu * 0.55, waveTile);
    ctx.strokeStyle = 'rgba(135, 223, 214, 0.05)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    for (let gy = -waveTile; gy <= height + waveTile; gy += waveTile) {
      const baseY = gy - wOffY;
      if (baseY < -20 || baseY > height + 20) continue;
      for (let x = -40; x <= width + 40; x += 40) {
        const worldSample = (x + wOffX) * 0.0196;
        const y = baseY + Math.sin(worldSample + time * 0.8) * 14;
        if (x === -40) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    }
    ctx.stroke();

    // 3. Three parallax layers of drifting plankton & micro-bubbles (batched by layer & tint: 9 fills total)
    for (let l = 0; l < 3; l++) {
      const { parallax, tile, scale } = LAYER_CONFIG[l];
      const ox = posMod(camX * ppu * parallax, tile);
      const oy = posMod(camY * ppu * parallax, tile);
      const groups = MOTES_BY_LAYER_TINT[l];
      const layerAlpha = (0.2 + l * 0.04) * (0.78 + 0.22 * Math.sin(time * 1.5 + l * 2.1));
      ctx.globalAlpha = layerAlpha;

      for (let t = 0; t < 3; t++) {
        const list = groups[t];
        if (list.length === 0) continue;
        ctx.fillStyle = MOTE_TINTS[t];
        ctx.beginPath();
        for (let i = 0; i < list.length; i++) {
          const m = list[i];
          const driftX = Math.sin(time * 0.6 + m.phase) * 7;
          const driftY = Math.cos(time * 0.5 + m.phase) * 5;
          const localX = posMod(m.fx * tile - ox + driftX, tile);
          const localY = posMod(m.fy * tile - oy + driftY, tile);
          const r = m.size * scale;
          for (let px = localX; px < width + 10; px += tile) {
            for (let py = localY; py < height + 10; py += tile) {
              ctx.moveTo(px + r, py);
              ctx.arc(px, py, r, 0, TWO_PI);
            }
          }
        }
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    void stageProgress;
  }
}

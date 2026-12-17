/**
 * Procedural infinite deep-sea background renderer.
 * Uses world-space modular tiling so swimming indefinitely in any direction
 * provides crisp parallax motion cues with zero world boundaries.
 *
 * Lossless mobile optimization:
 * - Static deep-sea base radial gradient + peripheral vignette are baked into
 *   a single full-DPR opaque offscreen canvas (rebuilt only on resize or deep-stage
 *   tonal shift), eliminating 2 full-screen per-pixel radial gradients every frame.
 * - Caustic ribbons use a single pre-baked radial bloom sprite, viewport-culled.
 * - Wave contour lines are batched into 1 single path stroke.
 * - Three parallax plankton/mote layers are batched into 3 tint paths per layer
 *   (9 fill() calls total instead of ~200 individual draw calls, with zero transparent
 *   tile overdraw).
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

function createCausticSprite() {
  const size = 160;
  const half = size * 0.5;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  // Unit-normalized caustic bloom (scaled via ctx.globalAlpha = 0.042 + pulse * 0.020 at draw time)
  const g = ctx.createRadialGradient(half, half, 3, half, half, half);
  g.addColorStop(0, 'rgba(135, 223, 214, 1)');
  g.addColorStop(0.6, 'rgba(52, 134, 178, 0.42)');
  g.addColorStop(1, 'rgba(8, 33, 60, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return c;
}

export class OceanBackground {
  constructor() {
    this._causticSprite = createCausticSprite();

    this._baseCanvas = document.createElement('canvas');
    this._baseDeepCanvas = document.createElement('canvas');
    this._cachedW = 0;
    this._cachedH = 0;
    this._cachedDpr = 0;
  }

  _bakeBaseGradient(canvas, width, height, dpr, deepShift) {
    const pw = Math.max(1, Math.floor(width * dpr));
    const ph = Math.max(1, Math.floor(height * dpr));
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    const bctx = canvas.getContext('2d', { alpha: false });
    bctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const grad = bctx.createRadialGradient(
      width * 0.5,
      height * 0.42,
      Math.min(width, height) * 0.08,
      width * 0.5,
      height * 0.5,
      Math.hypot(width, height) * 0.68
    );
    grad.addColorStop(0, deepShift ? '#0c2e4f' : '#0b2a4a');
    grad.addColorStop(0.55, '#08203a');
    grad.addColorStop(1, '#041120');
    bctx.fillStyle = grad;
    bctx.fillRect(0, 0, width, height);

    const vig = bctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.36,
      width * 0.5,
      height * 0.5,
      Math.hypot(width, height) * 0.58
    );
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, 'rgba(2, 9, 18, 0.42)');
    bctx.fillStyle = vig;
    bctx.fillRect(0, 0, width, height);
  }

  _ensureStaticCaches(width, height, dpr) {
    if (width === this._cachedW && height === this._cachedH && dpr === this._cachedDpr) {
      return;
    }

    // Bake both normal & deep-stage base gradients once on resize so S5->S6 evolution pays 0ms rebuild
    this._bakeBaseGradient(this._baseCanvas, width, height, dpr, false);
    this._bakeBaseGradient(this._baseDeepCanvas, width, height, dpr, true);

    this._cachedW = width;
    this._cachedH = height;
    this._cachedDpr = dpr;
  }

  render(ctx, width, height, camX, camY, ppu, time, stageProgress, dpr = 1) {
    const deepShift = stageProgress > 0.65;
    this._ensureStaticCaches(width, height, dpr);

    // 1. Cached deep-sea base gradient + peripheral vignette (single fast opaque blit)
    ctx.drawImage(deepShift ? this._baseDeepCanvas : this._baseCanvas, 0, 0, width, height);

    // 2. Soft drifting ocean caustic ribbons (pre-baked radial bloom sprite, viewport-culled)
    const causticTile = 440;
    const causticScale = 0.28;
    const cOffX = posMod(camX * ppu * causticScale + time * 14, causticTile);
    const cOffY = posMod(camY * ppu * causticScale + time * 9, causticTile);

    for (let gx = -causticTile; gx <= width + causticTile; gx += causticTile) {
      const cx = gx - cOffX + 180;
      if (cx + 165 < 0 || cx - 165 > width) continue;
      for (let gy = -causticTile; gy <= height + causticTile; gy += causticTile) {
        const cy = gy - cOffY + 160;
        if (cy + 165 < 0 || cy - 165 > height) continue;
        const pulse = 0.5 + 0.5 * Math.sin(time * 0.75 + (gx + gy) * 0.01);
        const r = 130 + pulse * 35;
        ctx.globalAlpha = 0.042 + pulse * 0.02;
        ctx.drawImage(this._causticSprite, cx - r, cy - r, r * 2, r * 2);
      }
    }
    ctx.globalAlpha = 1;

    // 3. Subtle underwater current contour lines (batched into 1 single path stroke)
    const waveTile = 320;
    const wOffX = posMod(camX * ppu * 0.55, waveTile);
    const wOffY = posMod(camY * ppu * 0.55, waveTile);
    ctx.strokeStyle = 'rgba(135, 223, 214, 0.045)';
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

    // 4. Three parallax layers of drifting plankton & micro-bubbles (batched by layer & tint: 9 fills total)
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
  }
}

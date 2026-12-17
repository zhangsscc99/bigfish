import { MAX_STAGE, getStageConfig } from '../config/stages.js';
import { OceanBackground } from './oceanBg.js';

/**
 * Rotation strategy for Stage 8 Shenlong (环日盘龙):
 * Unlike Stages 1-7 (elongated dorsal swimmers facing +X), the rebuilt Shenlong is a circular
 * coiled-dragon-around-crimson-sun emblem with an upright head and horizontal clouds.
 * Rotating it 360° flips the head/sun upside-down when swimming left and feels dizzy on quick weaves.
 * Instead, Shenlong stays upright with smooth C∞ heading-coupled banking (±6.9°) + gentle living sway (±2.0°),
 * paired with a full-360° golden directional prow arc on the player halo so 360° steering remains crystal-clear.
 */
export const SHENLONG_ROTATION_POLICY = Object.freeze({
  mode: 'upright-bank',
  maxBankRad: 0.12,
  swayAmpRad: 0.035,
  swayFreqRadPerSec: 1.4,
});

export function computeCreatureRenderAngle(slug, heading, time) {
  if (slug === 'shenlong') {
    return (
      Math.cos(heading) * SHENLONG_ROTATION_POLICY.maxBankRad +
      Math.sin(time * SHENLONG_ROTATION_POLICY.swayFreqRadPerSec) *
        SHENLONG_ROTATION_POLICY.swayAmpRad
    );
  }
  return heading;
}

function createRadialGlowSprite(stops) {
  const size = 128;
  const half = size * 0.5;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(half, half, half * 0.14, half, half, half);
  for (let i = 0; i < stops.length; i++) {
    g.addColorStop(stops[i][0], stops[i][1]);
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return c;
}

/**
 * Canvas 2D renderer for the infinite ocean, unified-scale animated creatures,
 * diegetic edge danger ripples, and evolution/consumption effects.
 *
 * Lossless mobile optimization:
 * - Pre-baked radial glow sprites replace per-frame createRadialGradient allocations
 *   for player halos, predator halos, edge warnings, and crimson hurt vignette.
 * - Reuses scratch draw list + frame info struct (zero per-frame array/object GC churn).
 * - Avoids redundant ctx.save()/ctx.restore() inside particle and shockwave loops.
 */
export class GameRenderer {
  constructor(canvas, spriteLoader) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.spriteLoader = spriteLoader;
    this.bg = new OceanBackground();
    this.dpr = 1;
    this.width = 1280;
    this.height = 720;

    // Pre-baked radial glow sprites (unit alpha, scaled via ctx.globalAlpha)
    this._glowPlayerNormal = createRadialGlowSprite([
      [0, 'rgba(135, 223, 214, 0.16)'],
      [0.75, 'rgba(135, 223, 214, 0.06)'],
      [1, 'rgba(135, 223, 214, 0)'],
    ]);
    this._glowPlayerEvolve = createRadialGlowSprite([
      [0, 'rgba(255, 207, 128, 1)'],
      [0.7, 'rgba(135, 223, 214, 0.34)'],
      [1, 'rgba(135, 223, 214, 0)'],
    ]);
    this._glowPlayerHit = createRadialGlowSprite([
      [0, 'rgba(255, 118, 108, 1)'],
      [0.7, 'rgba(255, 207, 128, 0.36)'],
      [1, 'rgba(255, 118, 108, 0)'],
    ]);
    this._glowPredator = createRadialGlowSprite([
      [0, 'rgba(255, 86, 86, 1)'],
      [1, 'rgba(255, 86, 86, 0)'],
    ]);
    this._glowWarning = createRadialGlowSprite([
      [0, 'rgba(255, 92, 74, 0.65)'],
      [0.55, 'rgba(255, 132, 74, 0.24)'],
      [1, 'rgba(255, 92, 74, 0)'],
    ]);

    // Lazily cached hurt-flash radial vignette canvas
    this._hurtCanvas = document.createElement('canvas');
    this._hurtCachedW = 0;
    this._hurtCachedH = 0;

    // Reusable buffers to avoid per-frame allocations
    this._drawList = [];
    this._frameOut = {
      image: null,
      sx: 0,
      sy: 0,
      sw: 0,
      sh: 0,
      worldSpan: 0,
      animated: false,
    };
  }

  resize(cssWidth, cssHeight) {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.width = Math.max(240, Math.floor(cssWidth));
    this.height = Math.max(240, Math.floor(cssHeight));
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
  }

  _ensureHurtCache(width, height) {
    if (this._hurtCachedW === width && this._hurtCachedH === height) return;
    const hw = Math.max(1, Math.ceil(width * 0.5));
    const hh = Math.max(1, Math.ceil(height * 0.5));
    this._hurtCanvas.width = hw;
    this._hurtCanvas.height = hh;
    const hctx = this._hurtCanvas.getContext('2d');
    hctx.setTransform(hw / width, 0, 0, hh / height, 0, 0);
    hctx.clearRect(0, 0, width, height);
    const rg = hctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.22,
      width * 0.5,
      height * 0.5,
      Math.hypot(width, height) * 0.55
    );
    rg.addColorStop(0, 'rgba(255, 72, 72, 0)');
    rg.addColorStop(0.65, 'rgba(235, 56, 56, 0.24)');
    rg.addColorStop(1, 'rgba(210, 36, 36, 0.52)');
    hctx.fillStyle = rg;
    hctx.fillRect(0, 0, width, height);
    this._hurtCachedW = width;
    this._hurtCachedH = height;
  }

  render(sim) {
    const ctx = this.ctx;
    const width = this.width;
    const height = this.height;
    const halfW = width * 0.5;
    const halfH = height * 0.5;
    const camX = sim.camera.x;
    const camY = sim.camera.y;
    const ppu = sim.getPpu();

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Subtle camera micro-shake on losing a life or dying
    if (sim.shakeTimer > 0) {
      const shakePower = Math.min(1, sim.shakeTimer / 0.28) * 9;
      const sx = Math.sin(sim.time * 95) * shakePower;
      const sy = Math.cos(sim.time * 113) * shakePower * 0.85;
      ctx.translate(sx, sy);
    }

    // 1. Infinite deep-sea background
    const stageProgress = (sim.player.stage - 1) / (MAX_STAGE - 1);
    this.bg.render(ctx, width, height, camX, camY, ppu, sim.time, stageProgress, this.dpr);

    // 2. Shockwaves (evolution / death) — zero per-item save/restore
    const shockwaves = sim.shockwaves;
    if (shockwaves.length > 0) {
      for (let i = 0; i < shockwaves.length; i++) {
        const sw = shockwaves[i];
        const t = sw.life / sw.maxLife;
        const sx = halfW + (sw.x - camX) * ppu;
        const sy = halfH + (sw.y - camY) * ppu;
        ctx.strokeStyle = sw.color;
        ctx.globalAlpha = (1 - t) * 0.8;
        ctx.lineWidth = Math.max(2, (1 - t) * 7);
        ctx.beginPath();
        ctx.arc(sx, sy, sw.radius * ppu, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // 3. Particles (wake bubbles, chomp sparkles, evolution bursts) — zero per-item save/restore
    const particles = sim.particles;
    if (particles.length > 0) {
      let lastColor = '';
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const sx = halfW + (p.x - camX) * ppu;
        const sy = halfH + (p.y - camY) * ppu;
        if (sx < -20 || sx > width + 20 || sy < -20 || sy > height + 20) continue;
        const t = p.life / p.maxLife;
        ctx.globalAlpha = (1 - t) * 0.85;
        if (p.color !== lastColor) {
          ctx.fillStyle = p.color;
          lastColor = p.color;
        }
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(0.8, p.radius * (1 - t * 0.4)), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // 4. Sort and render NPC creatures (smaller underneath larger so giants loom over tiny fish)
    // Reuse scratch array + insertion sort (zero GC allocations for ~16 items)
    const creatures = sim.creatures;
    const drawList = this._drawList;
    const cLen = creatures.length;
    drawList.length = cLen;
    for (let i = 0; i < cLen; i++) {
      const item = creatures[i];
      let j = i - 1;
      while (j >= 0 && drawList[j].stage > item.stage) {
        drawList[j + 1] = drawList[j];
        j--;
      }
      drawList[j + 1] = item;
    }

    const playerStage = sim.player.stage;
    const isPlayingMode = sim.mode === 'playing';
    const simTime = sim.time;

    for (let i = 0; i < cLen; i++) {
      const c = drawList[i];
      const sx = halfW + (c.x - camX) * ppu;
      const sy = halfH + (c.y - camY) * ppu;
      const cCfg = getStageConfig(c.stage);
      const cullMargin = cCfg.length * ppu * 1.1 + 48;
      if (
        sx < -cullMargin ||
        sx > width + cullMargin ||
        sy < -cullMargin ||
        sy > height + cullMargin
      ) {
        continue;
      }

      const isPredator = c.stage > playerStage && isPlayingMode;
      this._drawCreature(
        ctx,
        c.slug,
        c.stage,
        sx,
        sy,
        c.renderHeading ?? c.heading ?? 0,
        c.animFrame,
        ppu,
        1,
        false,
        isPredator,
        false,
        'none',
        simTime
      );
    }

    // 5. Render Player (when alive)
    if (sim.player.alive && sim.mode !== 'gameover') {
      const pCfg = getStageConfig(playerStage);
      const px = halfW + (sim.player.x - camX) * ppu;
      const py = halfH + (sim.player.y - camY) * ppu;
      const scalePop = 1 + Math.sin(sim.player.bitePop * Math.PI) * 0.14;
      this._drawCreature(
        ctx,
        pCfg.slug,
        playerStage,
        px,
        py,
        sim.player.heading ?? 0,
        sim.player.animFrame,
        ppu,
        scalePop,
        true,
        false,
        sim.player.invulnTimer > 0,
        sim.player.invulnKind || 'none',
        simTime
      );
    }

    // 6. Floating XP texts
    const floatingTexts = sim.floatingTexts;
    if (floatingTexts.length > 0) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 15px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      for (let i = 0; i < floatingTexts.length; i++) {
        const ft = floatingTexts[i];
        const t = ft.life / ft.maxLife;
        const sx = halfW + (ft.x - camX) * ppu;
        const sy = halfH + (ft.y - camY) * ppu;
        ctx.globalAlpha = Math.max(0, 1 - t * t);
        ctx.fillStyle = 'rgba(4, 17, 32, 0.72)';
        ctx.fillText(ft.text, sx + 1, sy + 1);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, sx, sy);
      }
      ctx.globalAlpha = 1;
    }

    // 7. Viewport-edge dark-current predator warnings (no minimap, no off-screen preview!)
    if (sim.warnings.length > 0 && isPlayingMode) {
      this._drawEdgeWarnings(ctx, sim.warnings, simTime);
    }

    // 8. Crimson hurt flash vignette (losing 1 life) or dying transition
    if (sim.mode === 'dying') {
      const alpha = Math.min(0.45, (sim.deathTimer / 0.62) * 0.45);
      ctx.fillStyle = `rgba(215, 48, 48, ${alpha})`;
      ctx.fillRect(0, 0, width, height);
    } else if (sim.hurtFlashTimer > 0) {
      this._ensureHurtCache(width, height);
      ctx.globalAlpha = Math.min(1, sim.hurtFlashTimer / 0.42);
      ctx.drawImage(this._hurtCanvas, 0, 0, width, height);
      ctx.globalAlpha = 1;
    }

    // 9. Evolution toast banner inside canvas
    if (sim.toast && (isPlayingMode || sim.mode === 'victory')) {
      this._drawToast(ctx, sim.toast, width, height);
    }

    ctx.restore();
  }

  _drawCreature(
    ctx,
    slug,
    stage,
    sx,
    sy,
    heading,
    animFrame,
    ppu,
    scalePop,
    isPlayer,
    isPredator,
    invuln,
    invulnKind,
    time
  ) {
    const cfg = getStageConfig(stage);
    const frameInfo = this.spriteLoader.getFrameDrawInfo(slug, animFrame, this._frameOut);

    ctx.save();
    ctx.translate(sx, sy);

    // Subtle ground/depth halo for player or looming predator (pre-baked radial glow sprites)
    if (isPlayer) {
      const haloR = Math.max(16, cfg.hitRadius * ppu * 1.48);
      const pulse = 0.5 + 0.5 * Math.sin(time * 3.5);
      if (invuln && invulnKind === 'hit') {
        ctx.globalAlpha = 0.3 + pulse * 0.18;
        ctx.drawImage(this._glowPlayerHit, -haloR, -haloR, haloR * 2, haloR * 2);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = `rgba(255, 134, 118, ${0.58 + pulse * 0.36})`;
        ctx.lineWidth = 2.4;
      } else if (invuln) {
        ctx.globalAlpha = 0.28 + pulse * 0.18;
        ctx.drawImage(this._glowPlayerEvolve, -haloR, -haloR, haloR * 2, haloR * 2);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = `rgba(255, 207, 128, ${0.55 + pulse * 0.35})`;
        ctx.lineWidth = 2.2;
      } else {
        ctx.drawImage(this._glowPlayerNormal, -haloR, -haloR, haloR * 2, haloR * 2);
        ctx.strokeStyle = 'rgba(135, 223, 214, 0.28)';
        ctx.lineWidth = 1.25;
      }
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(12, cfg.hitRadius * ppu * 1.22), 0, Math.PI * 2);
      ctx.stroke();

      if (slug === 'shenlong') {
        const arcR = Math.max(haloR, cfg.length * ppu * 0.57);
        ctx.save();
        ctx.rotate(heading);
        ctx.strokeStyle =
          invuln && invulnKind === 'hit'
            ? `rgba(255, 134, 118, ${0.55 + pulse * 0.3})`
            : `rgba(255, 207, 128, ${0.42 + pulse * 0.22})`;
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, arcR, -0.42, 0.42);
        ctx.stroke();
        ctx.fillStyle =
          invuln && invulnKind === 'hit'
            ? 'rgba(255, 150, 136, 0.85)'
            : 'rgba(255, 224, 154, 0.78)';
        ctx.beginPath();
        ctx.moveTo(arcR + 6.5, 0);
        ctx.lineTo(arcR - 1.5, -4.5);
        ctx.lineTo(arcR - 1.5, 4.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    } else if (isPredator) {
      // Subtle crimson abyssal glow under predators for instant visual readability
      const threatR = Math.max(20, cfg.hitRadius * ppu * 1.32);
      const pulse = 0.5 + 0.5 * Math.sin(time * 4.2);
      ctx.globalAlpha = 0.14 + pulse * 0.08;
      ctx.drawImage(this._glowPredator, -threatR, -threatR, threatR * 2, threatR * 2);
      ctx.globalAlpha = 1;
    }

    // Stages 1-7: pure 360° top-down dorsal rotation (source art faces +X).
    // Stage 8 (环日盘龙): stays upright with smooth heading-coupled banking + gentle float sway.
    if (invuln) {
      ctx.globalAlpha =
        invulnKind === 'hit'
          ? 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(time * 28))
          : 0.72 + 0.28 * Math.sin(time * 18);
    }

    const renderAngle = computeCreatureRenderAngle(slug, heading, time);
    ctx.rotate(renderAngle);
    if (scalePop !== 1) {
      ctx.scale(scalePop, scalePop);
    }

    if (frameInfo) {
      // Exact unified world scale: worldSpan = cellSize / 50.0, NEVER multiplied by stage length!
      const drawSize = frameInfo.worldSpan * ppu;
      const half = drawSize * 0.5;
      ctx.drawImage(
        frameInfo.image,
        frameInfo.sx,
        frameInfo.sy,
        frameInfo.sw,
        frameInfo.sh,
        -half,
        -half,
        drawSize,
        drawSize
      );
    } else {
      // Clean temporary silhouette fallback ONLY for the brief millisecond before WebP decodes
      const rx = Math.max(8, cfg.length * ppu * 0.45);
      const ry = Math.max(5, cfg.hitRadius * ppu * 0.75);
      ctx.fillStyle = cfg.accentColor;
      ctx.globalAlpha = 0.8;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  _drawEdgeWarnings(ctx, warnings, time) {
    ctx.save();
    ctx.font = '800 13px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < warnings.length; i++) {
      const w = warnings[i];
      const pulse = 0.5 + 0.5 * Math.sin(time * 9 + i * 1.3);
      const alpha = Math.min(0.95, w.intensity * (0.65 + pulse * 0.35));

      ctx.save();
      ctx.translate(w.screenX, w.screenY);

      // Soft crimson edge ripple glow (pre-baked radial sprite)
      const glowR = 30 + w.intensity * 18;
      ctx.globalAlpha = alpha;
      ctx.drawImage(this._glowWarning, -glowR, -glowR, glowR * 2, glowR * 2);
      ctx.globalAlpha = 1;

      // Layered water-current crescent arcs facing inward
      ctx.save();
      ctx.rotate(w.inwardAngle);
      for (let ring = 0; ring < 2; ring++) {
        const rr = 13 + ring * 8 + ((time * 18 + ring * 7) % 10);
        ctx.strokeStyle = `rgba(255, 118, 92, ${alpha * (0.85 - ring * 0.35)})`;
        ctx.lineWidth = 2.4 - ring * 0.6;
        ctx.beginPath();
        ctx.arc(-8, 0, rr, -0.78, 0.78);
        ctx.stroke();
      }
      ctx.restore();

      // Compact danger pulse badge on edge
      ctx.fillStyle = `rgba(255, 90, 74, ${alpha})`;
      ctx.beginPath();
      ctx.arc(0, 0, 10.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fff5d9';
      ctx.fillText('!', 0, 0.5);

      ctx.restore();
    }
    ctx.restore();
  }

  _drawToast(ctx, toast, width, height) {
    const t = toast.timer / toast.maxTimer;
    let alpha = 1;
    if (t < 0.14) alpha = t / 0.14;
    else if (t > 0.78) alpha = (1 - t) / 0.22;

    const y = Math.min(132, height * 0.19) - (1 - Math.min(1, t * 5)) * 12;

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Pill backdrop
    const pillW = Math.min(width - 40, 320);
    const pillH = 56;
    const x0 = (width - pillW) * 0.5;
    const y0 = y - pillH * 0.5;

    ctx.fillStyle = 'rgba(6, 22, 40, 0.82)';
    ctx.strokeStyle = toast.color;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(x0, y0, pillW, pillH, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = toast.color;
    ctx.font = '700 18px "Songti SC", "PingFang SC", serif';
    ctx.fillText(toast.text, width * 0.5, y - 9);

    ctx.fillStyle = 'rgba(255, 245, 217, 0.85)';
    ctx.font = '500 12px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText(toast.subtext, width * 0.5, y + 12);

    ctx.restore();
  }
}

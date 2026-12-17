import { MAX_STAGE, getStageConfig } from '../config/stages.js';
import { OceanBackground } from './oceanBg.js';

/**
 * Canvas 2D renderer for the infinite ocean, unified-scale animated creatures,
 * diegetic edge danger ripples, and evolution/consumption effects.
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
  }

  resize(cssWidth, cssHeight) {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.width = Math.max(240, Math.floor(cssWidth));
    this.height = Math.max(240, Math.floor(cssHeight));
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
  }

  render(sim) {
    const ctx = this.ctx;
    const width = this.width;
    const height = this.height;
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
    this.bg.render(ctx, width, height, camX, camY, ppu, sim.time, stageProgress);

    const toScreenX = (wx) => width * 0.5 + (wx - camX) * ppu;
    const toScreenY = (wy) => height * 0.5 + (wy - camY) * ppu;

    // 2. Shockwaves (evolution / death)
    for (let i = 0; i < sim.shockwaves.length; i++) {
      const sw = sim.shockwaves[i];
      const t = sw.life / sw.maxLife;
      const sx = toScreenX(sw.x);
      const sy = toScreenY(sw.y);
      ctx.save();
      ctx.strokeStyle = sw.color;
      ctx.globalAlpha = (1 - t) * 0.8;
      ctx.lineWidth = Math.max(2, (1 - t) * 7);
      ctx.beginPath();
      ctx.arc(sx, sy, sw.radius * ppu, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Particles (wake bubbles, chomp sparkles, evolution bursts)
    for (let i = 0; i < sim.particles.length; i++) {
      const p = sim.particles[i];
      const t = p.life / p.maxLife;
      const sx = toScreenX(p.x);
      const sy = toScreenY(p.y);
      if (sx < -20 || sx > width + 20 || sy < -20 || sy > height + 20) continue;
      ctx.save();
      ctx.globalAlpha = (1 - t) * 0.85;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(0.8, p.radius * (1 - t * 0.4)), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 4. Sort and render NPC creatures (smaller underneath larger so giants loom over tiny fish)
    const drawList = sim.creatures
      .slice()
      .sort((a, b) => a.stage - b.stage);

    for (let i = 0; i < drawList.length; i++) {
      const c = drawList[i];
      const sx = toScreenX(c.x);
      const sy = toScreenY(c.y);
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

      const isPredator = c.stage > sim.player.stage && sim.mode === 'playing';
      this._drawCreature(ctx, {
        slug: c.slug,
        stage: c.stage,
        sx,
        sy,
        facing: c.facing,
        tilt: c.tilt,
        animFrame: c.animFrame,
        ppu,
        scalePop: 1,
        isPlayer: false,
        isPredator,
        invuln: false,
        time: sim.time,
      });
    }

    // 5. Render Player (when alive)
    if (sim.player.alive && sim.mode !== 'gameover') {
      const pCfg = getStageConfig(sim.player.stage);
      const px = toScreenX(sim.player.x);
      const py = toScreenY(sim.player.y);
      const scalePop = 1 + Math.sin(sim.player.bitePop * Math.PI) * 0.14;
      this._drawCreature(ctx, {
        slug: pCfg.slug,
        stage: sim.player.stage,
        sx: px,
        sy: py,
        facing: sim.player.facing,
        tilt: sim.player.tilt,
        animFrame: sim.player.animFrame,
        ppu,
        scalePop,
        isPlayer: true,
        isPredator: false,
        invuln: sim.player.invulnTimer > 0,
        invulnKind: sim.player.invulnKind || 'none',
        time: sim.time,
      });
    }

    // 6. Floating XP texts
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 15px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    for (let i = 0; i < sim.floatingTexts.length; i++) {
      const ft = sim.floatingTexts[i];
      const t = ft.life / ft.maxLife;
      const sx = toScreenX(ft.x);
      const sy = toScreenY(ft.y);
      ctx.globalAlpha = Math.max(0, 1 - t * t);
      ctx.fillStyle = 'rgba(4, 17, 32, 0.72)';
      ctx.fillText(ft.text, sx + 1, sy + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, sx, sy);
    }
    ctx.restore();

    // 7. Viewport-edge dark-current predator warnings (no minimap, no off-screen preview!)
    if (sim.warnings.length > 0 && sim.mode === 'playing') {
      this._drawEdgeWarnings(ctx, sim.warnings, sim.time);
    }

    // 8. Crimson hurt flash vignette (losing 1 life) or dying transition
    if (sim.mode === 'dying') {
      const alpha = Math.min(0.45, (sim.deathTimer / 0.62) * 0.45);
      ctx.fillStyle = `rgba(215, 48, 48, ${alpha})`;
      ctx.fillRect(0, 0, width, height);
    } else if (sim.hurtFlashTimer > 0) {
      const norm = Math.min(1, sim.hurtFlashTimer / 0.42);
      const rg = ctx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        Math.min(width, height) * 0.22,
        width * 0.5,
        height * 0.5,
        Math.hypot(width, height) * 0.55
      );
      rg.addColorStop(0, 'rgba(255, 72, 72, 0)');
      rg.addColorStop(0.65, `rgba(235, 56, 56, ${(norm * 0.24).toFixed(3)})`);
      rg.addColorStop(1, `rgba(210, 36, 36, ${(norm * 0.52).toFixed(3)})`);
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, width, height);
    }

    // 9. Evolution toast banner inside canvas
    if (sim.toast && (sim.mode === 'playing' || sim.mode === 'victory')) {
      this._drawToast(ctx, sim.toast, width, height);
    }

    ctx.restore();
  }

  _drawCreature(
    ctx,
    { slug, stage, sx, sy, facing, tilt, animFrame, ppu, scalePop, isPlayer, isPredator, invuln, invulnKind = 'none', time }
  ) {
    const cfg = getStageConfig(stage);
    const frameInfo = this.spriteLoader.getFrameDrawInfo(slug, animFrame);

    ctx.save();
    ctx.translate(sx, sy);

    // Subtle ground/depth halo for player or looming predator
    if (isPlayer) {
      const haloR = Math.max(16, cfg.hitRadius * ppu * 1.48);
      const pulse = 0.5 + 0.5 * Math.sin(time * 3.5);
      const rg = ctx.createRadialGradient(0, 0, haloR * 0.15, 0, 0, haloR);
      if (invuln && invulnKind === 'hit') {
        rg.addColorStop(0, `rgba(255, 118, 108, ${0.30 + pulse * 0.18})`);
        rg.addColorStop(0.7, 'rgba(255, 207, 128, 0.14)');
        rg.addColorStop(1, 'rgba(255, 118, 108, 0)');
      } else if (invuln) {
        rg.addColorStop(0, `rgba(255, 207, 128, ${0.28 + pulse * 0.18})`);
        rg.addColorStop(0.7, 'rgba(135, 223, 214, 0.12)');
        rg.addColorStop(1, 'rgba(135, 223, 214, 0)');
      } else {
        rg.addColorStop(0, 'rgba(135, 223, 214, 0.16)');
        rg.addColorStop(0.75, 'rgba(135, 223, 214, 0.06)');
        rg.addColorStop(1, 'rgba(135, 223, 214, 0)');
      }
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(0, 0, haloR, 0, Math.PI * 2);
      ctx.fill();

      // Delicate ring around player so you always track yourself instantly
      if (invuln && invulnKind === 'hit') {
        ctx.strokeStyle = `rgba(255, 134, 118, ${0.58 + pulse * 0.36})`;
        ctx.lineWidth = 2.4;
      } else if (invuln) {
        ctx.strokeStyle = `rgba(255, 207, 128, ${0.55 + pulse * 0.35})`;
        ctx.lineWidth = 2.2;
      } else {
        ctx.strokeStyle = 'rgba(135, 223, 214, 0.28)';
        ctx.lineWidth = 1.25;
      }
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(12, cfg.hitRadius * ppu * 1.22), 0, Math.PI * 2);
      ctx.stroke();
    } else if (isPredator) {
      // Subtle crimson abyssal glow under predators for instant visual readability
      const threatR = Math.max(20, cfg.hitRadius * ppu * 1.32);
      const pulse = 0.5 + 0.5 * Math.sin(time * 4.2);
      const rg = ctx.createRadialGradient(0, 0, threatR * 0.2, 0, 0, threatR);
      rg.addColorStop(0, `rgba(255, 86, 86, ${0.14 + pulse * 0.08})`);
      rg.addColorStop(1, 'rgba(255, 86, 86, 0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(0, 0, threatR, 0, Math.PI * 2);
      ctx.fill();
    }

    // Apply unified orientation: source art faces +X (right); left flip uses scaleX(-1)
    if (invuln) {
      ctx.globalAlpha = invulnKind === 'hit'
        ? 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(time * 28))
        : 0.72 + 0.28 * Math.sin(time * 18);
    }

    ctx.scale(facing * scalePop, scalePop);
    ctx.rotate(facing === 1 ? tilt : -tilt);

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
    for (let i = 0; i < warnings.length; i++) {
      const w = warnings[i];
      const pulse = 0.5 + 0.5 * Math.sin(time * 9 + i * 1.3);
      const alpha = Math.min(0.95, w.intensity * (0.65 + pulse * 0.35));

      ctx.save();
      ctx.translate(w.screenX, w.screenY);

      // Soft crimson edge ripple glow
      const glowR = 30 + w.intensity * 18;
      const rg = ctx.createRadialGradient(0, 0, 4, 0, 0, glowR);
      rg.addColorStop(0, `rgba(255, 92, 74, ${alpha * 0.65})`);
      rg.addColorStop(0.55, `rgba(255, 132, 74, ${alpha * 0.24})`);
      rg.addColorStop(1, 'rgba(255, 92, 74, 0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(0, 0, glowR, 0, Math.PI * 2);
      ctx.fill();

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
      ctx.font = '800 13px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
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

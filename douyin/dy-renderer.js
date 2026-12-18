import { GameRenderer } from './shared/game/renderer.js';

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/**
 * Thin Douyin adapter subclass over the byte-for-byte shared `GameRenderer`.
 * - Ensures bundled Noto Sans SC font (`fontFamily`) is used for floating text & evolution toast
 *   so Chinese glyphs never render as tofu boxes on mobile hosts.
 * - Positions the evolution toast below the active safe-area HUD bar (`safeTopCss`).
 * - Resets canvas transform to identity before rendering so design-space transforms never leak.
 */
export class DyGameRenderer extends GameRenderer {
  constructor(canvas, spriteLoader) {
    super(canvas, spriteLoader);
    this.fontFamily = 'sans-serif';
    this.safeTopCss = 128;
  }

  setFont(fontFamily) {
    if (fontFamily && this.fontFamily !== fontFamily) {
      this.fontFamily = fontFamily;
      this._toastKey = '';
    }
  }

  setSafeTopCss(topCss) {
    this.safeTopCss = Math.max(88, topCss || 128);
  }

  syncSize(canvasWidth, canvasHeight, dpr) {
    this.dpr = Math.min(2, Math.max(1, dpr || 1));
    this.width = Math.max(240, canvasWidth / this.dpr);
    this.height = Math.max(240, canvasHeight / this.dpr);
  }

  render(sim) {
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    super.render(sim);
  }

  _ensureToastCache(toast, width) {
    const pillW = Math.min(width - 36, 320);
    const pillH = 58;
    const pad = 4;
    const key = `${pillW}|${this.dpr}|${this.fontFamily}|${toast.color}|${toast.text}|${toast.subtext}`;
    if (this._toastKey === key) return;

    const cssW = pillW + pad * 2;
    const cssH = pillH + pad * 2;
    this._toastCanvas.width = Math.max(1, Math.ceil(cssW * this.dpr));
    this._toastCanvas.height = Math.max(1, Math.ceil(cssH * this.dpr));
    this._toastW = cssW;
    this._toastH = cssH;

    const tctx = this._toastCanvas.getContext('2d');
    tctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    tctx.clearRect(0, 0, cssW, cssH);
    tctx.textAlign = 'center';
    tctx.textBaseline = 'middle';

    // 对齐网页版 GameRenderer 升阶提示条样式（深海半透明底 + 阶色边框 + 圆角 14）
    tctx.fillStyle = 'rgba(6, 22, 40, 0.82)';
    tctx.strokeStyle = toast.color;
    tctx.lineWidth = 1.4;
    roundRectPath(tctx, pad, pad, pillW, pillH, 14);
    tctx.fill();
    tctx.stroke();

    const cx = cssW * 0.5;
    const cy = cssH * 0.5;
    tctx.fillStyle = toast.color;
    tctx.font = '700 18px ' + this.fontFamily;
    tctx.fillText(toast.text, cx, cy - 9, pillW - 20);

    tctx.fillStyle = 'rgba(255, 245, 217, 0.85)';
    tctx.font = '500 12px ' + this.fontFamily;
    tctx.fillText(toast.subtext, cx, cy + 12, pillW - 20);

    this._toastKey = key;
  }

  _drawToast(ctx, toast, width, height) {
    const t = toast.timer / toast.maxTimer;
    let alpha = 1;
    if (t < 0.14) alpha = t / 0.14;
    else if (t > 0.78) alpha = (1 - t) / 0.22;

    const y = Math.min(height * 0.34, this.safeTopCss + 42) - (1 - Math.min(1, t * 5)) * 10;
    this._ensureToastCache(toast, width);

    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.drawImage(
      this._toastCanvas,
      (width - this._toastW) * 0.5,
      y - this._toastH * 0.5,
      this._toastW,
      this._toastH
    );
    ctx.globalAlpha = 1;
  }
}

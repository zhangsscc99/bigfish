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

function makeSeededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function pointInRoundRect(px, py, x, y, w, h, r) {
  if (px < x || px > x + w || py < y || py > y + h) return false;
  const cx = px < x + r ? x + r : px > x + w - r ? x + w - r : px;
  const cy = py < y + r ? y + r : py > y + h - r ? y + h - r : py;
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy <= r * r;
}

// 解析 #rrggbb 颜色为 rgba（失败则回退暖金）
function hexToRgba(hex, alpha) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return `rgba(244, 202, 118, ${alpha})`;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// 将阶色稍微提亮向象牙白靠拢，保证暗墨玉底上的标题通透醒目
function brightenHex(hex, amount = 0.28) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return '#ffe9b2';
  const n = parseInt(m[1], 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) + (255 - ((n >> 16) & 255)) * amount));
  const g = Math.min(255, Math.round(((n >> 8) & 255) + (250 - ((n >> 8) & 255)) * amount));
  const b = Math.min(255, Math.round((n & 255) + (232 - (n & 255)) * amount));
  return `rgb(${r}, ${g}, ${b})`;
}

// 绘制四隅精致金线云纹/菱纹角饰（不溢出圆角矩形）
function drawToastCornerFlourish(ctx, x, y, w, h, strokeColor, dotColor) {
  const inset = 6.5;
  const arm = 7.5;
  const x0 = x + inset;
  const y0 = y + inset;
  const x1 = x + w - inset;
  const y1 = y + h - inset;

  ctx.save();
  ctx.strokeStyle = strokeColor;
  ctx.fillStyle = dotColor;
  ctx.lineWidth = 1.05;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const corners = [
    [x0, y0, 1, 1],
    [x1, y0, -1, 1],
    [x0, y1, 1, -1],
    [x1, y1, -1, -1],
  ];
  for (let i = 0; i < corners.length; i++) {
    const [cx, cy, sx, sy] = corners[i];
    // 小型折角金线
    ctx.beginPath();
    ctx.moveTo(cx + sx * arm, cy);
    ctx.lineTo(cx + sx * 2.2, cy);
    ctx.quadraticCurveTo(cx, cy, cx, cy + sy * 2.2);
    ctx.lineTo(cx, cy + sy * arm);
    ctx.stroke();

    // 内侧一枚微菱点缀
    const dx = cx + sx * 3.4;
    const dy = cy + sy * 3.4;
    ctx.beginPath();
    ctx.moveTo(dx, dy - 1.3);
    ctx.lineTo(dx + 1.3, dy);
    ctx.lineTo(dx, dy + 1.3);
    ctx.lineTo(dx - 1.3, dy);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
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
    // 增大离屏透明羽化留白以容纳柔化投影；绘制时仍以 (width/2, y) 居中，视觉尺寸与位置零变化
    const pad = 12;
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

    const r = 14;

    // 1. 多层柔和羽化投影（无 shadowBlur，高级浮层质感；save/restore 隔离半透明状态）
    tctx.save();
    const shadows = [
      [0, 5, 11, 'rgba(1, 6, 12, 0.16)'],
      [0, 3.5, 7, 'rgba(1, 6, 12, 0.20)'],
      [0, 2, 3.5, 'rgba(1, 6, 12, 0.26)'],
      [0, 1, 1.5, 'rgba(0, 4, 8, 0.30)'],
    ];
    for (let i = 0; i < shadows.length; i++) {
      const [ox, oy, exp, col] = shadows[i];
      roundRectPath(tctx, pad + ox - exp * 0.5, pad + oy - exp * 0.35, pillW + exp, pillH + exp * 0.7, r + exp * 0.45);
      tctx.fillStyle = col;
      tctx.fill();
    }
    tctx.restore();

    // 2. 半透明深墨青玉石底板（提升不透明度避免背景小鱼干扰副题阅读）
    roundRectPath(tctx, pad, pad, pillW, pillH, r);
    const bg = tctx.createLinearGradient(pad, pad, pad, pad + pillH);
    bg.addColorStop(0, 'rgba(13, 34, 45, 0.91)');
    bg.addColorStop(0.5, 'rgba(7, 19, 28, 0.93)');
    bg.addColorStop(1, 'rgba(4, 12, 19, 0.95)');
    tctx.fillStyle = bg;
    tctx.fill();

    // 3. 阶色柔和内光晕（顶部中央微弱晕开，增强升阶仪式感）
    const aura = tctx.createRadialGradient(cssW * 0.5, pad + 6, 4, cssW * 0.5, pad + pillH * 0.4, pillW * 0.48);
    aura.addColorStop(0, hexToRgba(toast.color, 0.20));
    aura.addColorStop(0.55, hexToRgba(toast.color, 0.06));
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    tctx.fillStyle = aura;
    tctx.fill();

    // 4. 极细矿物玉石噪点
    const rand = makeSeededRand(pillW * 41 + pillH * 19 + 808);
    for (let i = 0; i < 95; i++) {
      const px = pad + 4 + rand() * (pillW - 8);
      const py = pad + 4 + rand() * (pillH - 8);
      if (!pointInRoundRect(px, py, pad + 3, pad + 3, pillW - 6, pillH - 6, r - 3)) continue;
      tctx.fillStyle = rand() < 0.5
        ? 'rgba(230, 245, 240, 0.028)'
        : 'rgba(0, 6, 10, 0.042)';
      tctx.fillRect(px, py, 1, 1);
    }

    // 5. 顶边高光与底边内暗线
    const topHi = tctx.createLinearGradient(pad + r, pad, pad + pillW - r, pad);
    topHi.addColorStop(0, 'rgba(255, 245, 215, 0)');
    topHi.addColorStop(0.3, 'rgba(255, 245, 215, 0.26)');
    topHi.addColorStop(0.5, 'rgba(255, 250, 232, 0.42)');
    topHi.addColorStop(0.7, 'rgba(255, 245, 215, 0.26)');
    topHi.addColorStop(1, 'rgba(255, 245, 215, 0)');
    tctx.beginPath();
    tctx.moveTo(pad + r, pad + 1.4);
    tctx.lineTo(pad + pillW - r, pad + 1.4);
    tctx.lineWidth = 1;
    tctx.strokeStyle = topHi;
    tctx.stroke();

    // 6. 双层细边框：外层金/阶色融合描边 + 内层子口细金线
    roundRectPath(tctx, pad + 0.65, pad + 0.65, pillW - 1.3, pillH - 1.3, r - 0.65);
    const outerRim = tctx.createLinearGradient(pad, pad, pad, pad + pillH);
    outerRim.addColorStop(0, 'rgba(255, 228, 162, 0.78)');
    outerRim.addColorStop(0.45, hexToRgba(toast.color, 0.76));
    outerRim.addColorStop(1, 'rgba(196, 146, 68, 0.52)');
    tctx.lineWidth = 1.45;
    tctx.strokeStyle = outerRim;
    tctx.stroke();

    roundRectPath(tctx, pad + 3.6, pad + 3.6, pillW - 7.2, pillH - 7.2, r - 3.6);
    tctx.lineWidth = 0.75;
    tctx.strokeStyle = 'rgba(255, 230, 172, 0.26)';
    tctx.stroke();

    // 7. 四隅精致金线角饰 + 顶底正中小金菱钉
    drawToastCornerFlourish(
      tctx,
      pad,
      pad,
      pillW,
      pillH,
      'rgba(255, 224, 152, 0.58)',
      'rgba(255, 232, 176, 0.72)'
    );
    const cx = cssW * 0.5;
    const cy = cssH * 0.5;
    const drawPin = (py) => {
      tctx.fillStyle = 'rgba(255, 228, 158, 0.88)';
      tctx.beginPath();
      tctx.moveTo(cx - 4.0, py);
      tctx.lineTo(cx, py - 2.2);
      tctx.lineTo(cx + 4.0, py);
      tctx.lineTo(cx, py + 2.2);
      tctx.closePath();
      tctx.fill();
    };
    drawPin(pad + 1.1);
    drawPin(pad + pillH - 1.1);

    // 8. 主标题与副题间极淡渐隐金线分隔
    const ruleY = cy + 2.5;
    const ruleW = Math.min(200, pillW * 0.62);
    const ruleGrad = tctx.createLinearGradient(cx - ruleW * 0.5, ruleY, cx + ruleW * 0.5, ruleY);
    ruleGrad.addColorStop(0, 'rgba(244, 202, 118, 0)');
    ruleGrad.addColorStop(0.5, 'rgba(244, 202, 118, 0.26)');
    ruleGrad.addColorStop(1, 'rgba(244, 202, 118, 0)');
    tctx.fillStyle = ruleGrad;
    tctx.fillRect(cx - ruleW * 0.5, ruleY, ruleW, 0.8);

    // 9. 主标题：微弱阶色光晕层 + 锐利暗色微投影 + 亮面渐变 + 极细光学描边（位置保持 cy - 9）
    tctx.font = '700 18px ' + this.fontFamily;
    tctx.save();
    tctx.fillStyle = hexToRgba(toast.color, 0.22);
    tctx.fillText(toast.text, cx, cy - 9.6, pillW - 26);
    tctx.fillStyle = 'rgba(2, 6, 12, 0.86)';
    tctx.fillText(toast.text, cx, cy - 7.8, pillW - 26);
    tctx.restore();

    const titleGrad = tctx.createLinearGradient(cx, cy - 19, cx, cy + 1);
    titleGrad.addColorStop(0, brightenHex(toast.color, 0.52));
    titleGrad.addColorStop(0.55, brightenHex(toast.color, 0.18));
    titleGrad.addColorStop(1, toast.color || '#ffe49e');
    tctx.strokeStyle = titleGrad;
    tctx.lineWidth = 0.18;
    tctx.lineJoin = 'round';
    tctx.strokeText(toast.text, cx, cy - 9, pillW - 26);
    tctx.fillStyle = titleGrad;
    tctx.fillText(toast.text, cx, cy - 9, pillW - 26);

    // 10. 副题：锐利暗色投影 + 高对比温润象牙白（位置保持 cy + 12）
    tctx.font = '500 12px ' + this.fontFamily;
    tctx.fillStyle = 'rgba(2, 6, 12, 0.86)';
    tctx.fillText(toast.subtext, cx, cy + 13.0, pillW - 26);
    tctx.fillStyle = 'rgba(255, 245, 222, 0.93)';
    tctx.fillText(toast.subtext, cx, cy + 12, pillW - 26);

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

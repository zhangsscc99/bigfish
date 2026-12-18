// 展示层设计系统：信息卡 / HUD / 结算卡 / 进度条 / 细金线 / 提示条。
// 只画「显示东西的框」与文字层级，不画按钮（按钮在 dy-buttons.js，保持原样）。
//
// 主题「墨玉谍」：深墨青玉底 + 细金线框 + 顶钉金菱。
// 设计令牌（设计单位：720 × 1560 画板）：
//   ink #070d12 · inkTop #0e1e26   面板底：上端深海墨青 → 下端近黑，玉的厚度
//   gold #f3c973 · goldHi #ffe6a6   主信息（当前阶名 / 关键数值 / 选中节点）
//   cream #fff5df · creamDim       正文与次信息
//   caption #c9c2b2                说明性小字（已吞 / 经验 / 下一阶 / 计时）
//   teal #8fe0d4                   正向状态（下一阶名 / 新纪录）
//   danger #ff9483                 警示（命数耗尽 / 高阶预警）
//   字体：Noto Sans SC 子集，700 主 / 600 数值 / 500 说明
//   形状：圆角 26（卡）/ 32（结算卡）；细金线 1.6、内收细线 1、顶钉菱 3
//   进度条：10–12 高圆头轨，金釉实色 + 顶部高光线

export const UI = {
  gold: '#f3c973',
  goldHi: '#ffe6a6',
  cream: '#fff5df',
  creamDim: 'rgba(255, 245, 223, 0.74)',
  caption: '#c9c2b2',
  teal: '#8fe0d4',
  danger: '#ff9483',
  ink: '#070d12',
  inkTop: '#122630',
  panelLine: 'rgba(243, 201, 115, 0.34)',
  hairline: 'rgba(243, 201, 115, 0.24)',
  size: { display: 84, title: 34, body: 28, label: 26, caption: 23 },
  pillH: 94,
  iconD: 84,
  panelR: 26,
};

export function estimateTextWidth(text, size) {
  let em = 0;
  for (const ch of String(text)) {
    const c = ch.codePointAt(0);
    if (c >= 0x2e80) em += 1;
    else if (ch === ' ') em += 0.3;
    else if (ch === '·') em += 0.62;
    else if (ch === '/' || ch === ':' || ch === '.') em += 0.4;
    else if (ch >= '0' && ch <= '9') em += 0.58;
    else em += 0.64;
  }
  return em * size;
}

export function fitSize(text, size, maxW, min = 18) {
  const w = estimateTextWidth(text, size);
  if (w <= maxW) return size;
  return Math.max(min, Math.floor((size * maxW) / w));
}

const fitCache = new Map();
export function setFitFont(ctx, text, weight, size, maxW, font, min = 18) {
  const key = text + '|' + weight + '|' + size + '|' + Math.round(maxW) + '|' + font;
  let s = fitCache.get(key);
  if (s === undefined) {
    ctx.font = weight + ' ' + size + 'px ' + font;
    const w = ctx.measureText(text).width;
    s = w <= maxW ? size : Math.max(min, Math.floor((size * maxW) / w));
    if (fitCache.size > 160) fitCache.clear();
    fitCache.set(key, s);
  }
  ctx.font = weight + ' ' + s + 'px ' + font;
  return s;
}

export function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function minHit(designPerCss) {
  return Math.ceil(88 * designPerCss);
}

export function insideRect(p, r) {
  return Boolean(p && r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);
}

export function rectsIntersect(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

export function rectInBox(r, box, eps = 1e-6) {
  return r.x >= box.left - eps && r.y >= box.top - eps &&
    r.x + r.w <= box.right + eps && r.y + r.h <= box.bottom + eps;
}

// 按钮视觉面几何（与 dy-buttons.js 的 drawButton 完全一致；只用于布局估宽/测试）。
export function buttonFace(rect, label) {
  const badge = !label;
  const round = badge || rect._round === true;
  const h = Math.min(rect.h, badge ? 88 : round ? 94 : 104);
  const w = badge ? h : rect.w;
  return { x: rect.x + (rect.w - w) / 2, y: rect.y + (rect.h - h) / 2, w, h };
}

// ---------------- 面板（墨玉谍） ----------------
const panelCache = new Map();
const SUPER = 2;

const PANEL_INK = {
  card: { top: 'rgba(18, 38, 48, 0.88)', bottom: 'rgba(7, 13, 18, 0.9)', line: 'rgba(243, 201, 115, 0.36)' },
  hud: { top: 'rgba(18, 38, 48, 0.86)', bottom: 'rgba(7, 13, 18, 0.88)', line: 'rgba(243, 201, 115, 0.36)' },
  go: { top: 'rgba(22, 16, 20, 0.92)', bottom: 'rgba(8, 7, 10, 0.94)', line: 'rgba(255, 148, 131, 0.42)' },
  vic: { top: 'rgba(20, 16, 20, 0.86)', bottom: 'rgba(8, 7, 12, 0.9)', line: 'rgba(243, 201, 115, 0.46)' },
  toast: { top: 'rgba(18, 38, 48, 0.9)', bottom: 'rgba(7, 13, 18, 0.92)', line: 'rgba(243, 201, 115, 0.5)' },
};

function panelCanvas(w, h, r, kind) {
  const key = kind + '|' + w + '|' + h + '|' + r;
  const hit = panelCache.get(key);
  if (hit) return hit;
  if (panelCache.size > 24) panelCache.clear();
  const tone = PANEL_INK[kind] || PANEL_INK.card;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * SUPER);
  canvas.height = Math.ceil(h * SUPER);
  const ctx = canvas.getContext('2d');
  ctx.scale(SUPER, SUPER);

  // 玉胎：上端墨青 → 下端近黑
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, tone.top);
  g.addColorStop(1, tone.bottom);
  roundRectPath(ctx, 0, 0, w, h, r);
  ctx.fillStyle = g;
  ctx.fill();

  // 外缘细金线
  roundRectPath(ctx, 0.8, 0.8, w - 1.6, h - 1.6, r - 0.8);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = tone.line;
  ctx.stroke();

  // 内收细线（玉框的「子口」）
  if (r >= 16) {
    roundRectPath(ctx, 6, 6, w - 12, h - 12, Math.max(4, r - 6));
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(243, 201, 115, 0.13)';
    ctx.stroke();
  }

  // 顶边一道柔光，底部一道压暗：玉的厚度
  ctx.beginPath();
  ctx.moveTo(r, 3);
  ctx.lineTo(w - r, 3);
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(255, 246, 224, 0.1)';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(r, h - 3);
  ctx.lineTo(w - r, h - 3);
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.stroke();

  // 顶钉金菱：牌匾正中一枚小钉
  const cx = w / 2;
  ctx.fillStyle = 'rgba(243, 201, 115, 0.85)';
  ctx.beginPath();
  ctx.moveTo(cx - 5, 1);
  ctx.lineTo(cx, -2.5);
  ctx.lineTo(cx + 5, 1);
  ctx.lineTo(cx, 4.5);
  ctx.closePath();
  ctx.fill();

  panelCache.set(key, canvas);
  return canvas;
}

export function drawPanel(ctx, x, y, w, h, r = UI.panelR, kind = 'card') {
  const iw = Math.round(w);
  const ih = Math.round(h);
  const ir = Math.round(r);
  const c = panelCanvas(iw, ih, ir, kind);
  ctx.drawImage(c, x, y, iw, ih);
}

// 柔光圆斑（当前阶 / 当前节点的背光）
const glowCache = new Map();
const GLOW_COLORS = {
  gold: ['rgba(243, 201, 115, 0.34)', 'rgba(243, 201, 115, 0)'],
  red: ['rgba(236, 86, 54, 0.4)', 'rgba(236, 86, 54, 0)'],
};
export function drawGlow(ctx, cx, cy, r, tone = 'gold') {
  const colors = GLOW_COLORS[tone] || GLOW_COLORS.gold;
  const key = tone + '|' + Math.round(r);
  let c = glowCache.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = c.height = 128;
    const gc = c.getContext('2d');
    const g = gc.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, colors[0]);
    g.addColorStop(0.55, colors[0].replace(/[\d.]+\)$/, '0.12)'));
    g.addColorStop(1, colors[1]);
    gc.fillStyle = g;
    gc.fillRect(0, 0, 128, 128);
    if (glowCache.size > 16) glowCache.clear();
    glowCache.set(key, c);
  }
  ctx.drawImage(c, cx - r, cy - r, r * 2, r * 2);
}

// ---------------- 进度条 ----------------
const BAR_TONES = {
  gold: { fill: '#eeb04e', hi: 'rgba(255, 242, 200, 0.62)' },
  jade: { fill: '#5ccabb', hi: 'rgba(220, 255, 246, 0.6)' },
};
export function drawProgress(ctx, x, y, w, h, frac, tone = 'gold') {
  const r = h / 2;
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.stroke();
  const f = Math.max(0, Math.min(1, frac || 0));
  if (f <= 0.001) return;
  const fw = Math.max(h, w * f);
  const t = BAR_TONES[tone] || BAR_TONES.gold;
  roundRectPath(ctx, x, y, fw, h, r);
  ctx.fillStyle = t.fill;
  ctx.fill();
  if (fw > h * 1.6) {
    ctx.beginPath();
    ctx.moveTo(x + r, y + h * 0.32);
    ctx.lineTo(x + fw - r, y + h * 0.32);
    ctx.lineWidth = Math.max(1, h * 0.2);
    ctx.lineCap = 'round';
    ctx.strokeStyle = t.hi;
    ctx.stroke();
  }
}

// ---------------- 细金线（渐隐线 + 端头小菱） ----------------
let ruleCanvas = null;
function ruleStrip() {
  if (ruleCanvas) return ruleCanvas;
  ruleCanvas = document.createElement('canvas');
  ruleCanvas.width = 128;
  ruleCanvas.height = 4;
  const rc = ruleCanvas.getContext('2d');
  const g = rc.createLinearGradient(0, 0, 128, 0);
  g.addColorStop(0, 'rgba(243, 201, 115, 0.9)');
  g.addColorStop(1, 'rgba(243, 201, 115, 0)');
  rc.fillStyle = g;
  rc.fillRect(0, 1, 128, 2);
  return ruleCanvas;
}

export function drawHairRule(ctx, cx, y, gapHalf, len) {
  const strip = ruleStrip();
  for (const side of [-1, 1]) {
    const x0 = cx + side * gapHalf;
    ctx.save();
    ctx.translate(x0 + side * 8, y);
    ctx.scale(side, 1);
    ctx.drawImage(strip, 0, -2, len, 4);
    ctx.restore();
    ctx.fillStyle = '#f3c973';
    ctx.beginPath();
    ctx.moveTo(x0 - side * 2, y);
    ctx.lineTo(x0 + side * 3, y - 4);
    ctx.lineTo(x0 + side * 8, y);
    ctx.lineTo(x0 + side * 3, y + 4);
    ctx.closePath();
    ctx.fill();
  }
}

// ---------------- 竖向暗场（Feed 底部压暗） ----------------
const scrims = new Map();
export function scrimStrip(alpha) {
  let c = scrims.get(alpha);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const sc = c.getContext('2d');
  const g = sc.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(6, 4, 8, 0)');
  g.addColorStop(0.55, 'rgba(6, 4, 8, ' + (alpha * 0.7).toFixed(3) + ')');
  g.addColorStop(1, 'rgba(6, 4, 8, ' + alpha + ')');
  sc.fillStyle = g;
  sc.fillRect(0, 0, 4, 256);
  scrims.set(alpha, c);
  return c;
}

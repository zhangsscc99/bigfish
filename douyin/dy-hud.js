// 详情页游戏内 HUD、失败页与化龙结算页（全部对齐网页版 index.html + src/style.css + src/ui/victory.css）
// - 全部渐变与复杂底板均离屏烘焙一次并缓存（零每帧渐变创建、零 shadowBlur）
// - 所有可交互按钮热区 >= 88x88 CSS px 且严格落在安全区 app.box 内

import {
  estimateTextWidth,
  fitSize,
  minHit,
  roundRectPath,
  setFitFont,
} from './dy-panels.js';
import { MAX_STAGE } from './shared/config/stages.js';

export { roundRectPath };

export const WEB_PALETTE = {
  jade: '#87dfd6',
  gold: '#ffcf80',
  gilt: '#ffd47f',
  ivory: '#fff5d9',
  danger: '#ff6b6b',
  hudBg: 'rgba(5, 19, 36, 0.74)',
  hudBorder: 'rgba(135, 223, 214, 0.28)',
  cardBg: 'rgba(6, 22, 42, 0.84)',
  cardDangerBorder: 'rgba(255, 107, 107, 0.46)',
};

export function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0');
}

// ---------------- 结算装饰贴图懒加载（详情分包） ----------------
let vicTitleImg = null;
let vicCloudsImg = null;
let vicAssetsStarted = false;

export function ensureVictoryUiAssets(onLoad) {
  if (vicAssetsStarted || typeof Image === 'undefined') return;
  vicAssetsStarted = true;

  const title = new Image();
  title.onload = () => {
    vicTitleImg = title;
    onLoad?.();
  };
  title.src = 'detail/assets/victory/hualong-title.png';

  const clouds = new Image();
  clouds.onload = () => {
    vicCloudsImg = clouds;
    onLoad?.();
  };
  clouds.src = 'detail/assets/victory/clouds.png';
}

// ---------------- 离屏烘焙缓存（零每帧渐变、零每帧 shadowBlur、零 ctx.clip()） ----------------
// 墨玉 + 金线样式令牌（仅影响 HUD 视觉质感，不改变 computeDetailLayout() 的任何坐标与尺寸）
export const HUD_STYLE = {
  cardShadowPad: 14,
  inkTop: 'rgba(17, 40, 50, 0.91)',
  inkMid: 'rgba(10, 26, 36, 0.92)',
  inkBottom: 'rgba(5, 14, 21, 0.95)',
  giltBright: '#ffe5a3',
  gilt: '#f4ca76',
  giltMid: '#cfa052',
  giltDeep: '#9c7130',
  ivoryBright: '#fff9ec',
  ivory: '#fff2d8',
  ivoryMuted: 'rgba(228, 220, 202, 0.72)',
  labelGold: 'rgba(232, 206, 154, 0.84)',
  textShadow: 'rgba(2, 8, 14, 0.84)',
};

let xpStripCanvas = null;
let hudCardCache = new Map();
let hudPillCache = new Map();
let hudTrackCache = new Map();
let hudFillCache = new Map();
let hudHeartCache = new Map();
let hudMuteCache = new Map();
let goDimCanvas = null;
let goPillCache = new Map();
let vicBtnCache = new Map();
let vicBandCanvas = null;
let vicRuleCanvas = null;
let vicStarCanvas = null;
let vicCloudScrim = null;

// 确定性伪随机噪声（避免每次启动颗粒位置抖动）
function makeSeededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// 点是否在圆角矩形内（无需 ctx.clip() 即可让细噪点严格落在墨玉卡片内）
function pointInRoundRect(px, py, x, y, w, h, r) {
  if (px < x || px > x + w || py < y || py > y + h) return false;
  const cx = px < x + r ? x + r : px > x + w - r ? x + w - r : px;
  const cy = py < y + r ? y + r : py > y + h - r ? y + h - r : py;
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy <= r * r;
}

// 墨玉 + 双层细金线 HUD 顶部卡片底板（2× 超采样离屏烘焙 + 柔化投影）
function getHudCardPlate(w, h, r) {
  if (typeof document === 'undefined') return null;
  const iw = Math.max(24, Math.round(w));
  const ih = Math.max(24, Math.round(h));
  const ir = Math.max(8, Math.min(Math.round(r), Math.floor(ih * 0.5)));
  const key = iw + 'x' + ih + 'r' + ir;
  const hit = hudCardCache.get(key);
  if (hit) return hit;
  if (hudCardCache.size > 12) hudCardCache.clear();

  const pad = HUD_STYLE.cardShadowPad;
  const superS = 2;
  const cw = iw + pad * 2;
  const ch = ih + pad * 2;
  const c = document.createElement('canvas');
  c.width = cw * superS;
  c.height = ch * superS;
  const g = c.getContext('2d');
  g.scale(superS, superS);

  // 1. 分层柔和投影（替代每帧 shadowBlur）
  g.save();
  const shadows = [
    [0, 6, 12, 'rgba(1, 6, 12, 0.22)'],
    [0, 4, 7, 'rgba(1, 6, 12, 0.24)'],
    [0, 2, 3.5, 'rgba(1, 6, 12, 0.26)'],
    [0, 1, 1.5, 'rgba(0, 4, 8, 0.28)'],
  ];
  for (let i = 0; i < shadows.length; i++) {
    const [ox, oy, expand, col] = shadows[i];
    roundRectPath(g, pad + ox - expand * 0.5, pad + oy - expand * 0.35, iw + expand, ih + expand * 0.7, ir + expand * 0.5);
    g.fillStyle = col;
    g.fill();
  }
  g.restore();

  // 2. 深墨青玉石主体渐变
  roundRectPath(g, pad, pad, iw, ih, ir);
  const bg = g.createLinearGradient(pad, pad, pad, pad + ih);
  bg.addColorStop(0, HUD_STYLE.inkTop);
  bg.addColorStop(0.45, HUD_STYLE.inkMid);
  bg.addColorStop(1, HUD_STYLE.inkBottom);
  g.fillStyle = bg;
  g.fill();

  // 3. 左上柔和丝光斜掠（温润玉面光泽）
  const sheen = g.createLinearGradient(pad, pad, pad + iw * 0.65, pad + ih);
  sheen.addColorStop(0, 'rgba(165, 224, 218, 0.085)');
  sheen.addColorStop(0.35, 'rgba(244, 202, 118, 0.035)');
  sheen.addColorStop(1, 'rgba(10, 26, 36, 0)');
  g.fillStyle = sheen;
  g.fill();

  // 4. 极细玉石矿物噪点纹理（严格约束在圆角矩形内部）
  g.save();
  const rand = makeSeededRand(iw * 97 + ih * 31 + 2026);
  const speckCount = Math.min(240, Math.round((iw * ih) / 310));
  for (let i = 0; i < speckCount; i++) {
    const px = pad + 4 + rand() * (iw - 8);
    const py = pad + 4 + rand() * (ih - 8);
    if (!pointInRoundRect(px, py, pad + 3, pad + 3, iw - 6, ih - 6, ir - 3)) continue;
    const sz = rand() < 0.72 ? 1.1 : 1.7;
    if (rand() < 0.48) {
      g.fillStyle = 'rgba(220, 242, 236, ' + (0.018 + rand() * 0.022).toFixed(3) + ')';
    } else {
      g.fillStyle = 'rgba(0, 6, 12, ' + (0.03 + rand() * 0.035).toFixed(3) + ')';
    }
    g.fillRect(px, py, sz, sz);
  }
  g.restore();

  // 5. 内阴影轮廓（雕刻玉槽厚度感）
  roundRectPath(g, pad + 2, pad + 2, iw - 4, ih - 4, Math.max(4, ir - 2));
  g.lineWidth = 2.6;
  const innerShade = g.createLinearGradient(pad, pad, pad, pad + ih);
  innerShade.addColorStop(0, 'rgba(255, 246, 218, 0.12)');
  innerShade.addColorStop(0.28, 'rgba(0, 0, 0, 0)');
  innerShade.addColorStop(1, 'rgba(0, 4, 8, 0.42)');
  g.strokeStyle = innerShade;
  g.stroke();

  // 6. 顶边柔和微高光 & 底边压暗线
  const topHi = g.createLinearGradient(pad + ir, pad, pad + iw - ir, pad);
  topHi.addColorStop(0, 'rgba(255, 245, 215, 0)');
  topHi.addColorStop(0.25, 'rgba(255, 245, 215, 0.24)');
  topHi.addColorStop(0.5, 'rgba(255, 248, 224, 0.34)');
  topHi.addColorStop(0.75, 'rgba(255, 245, 215, 0.24)');
  topHi.addColorStop(1, 'rgba(255, 245, 215, 0)');
  g.beginPath();
  g.moveTo(pad + ir, pad + 1.8);
  g.lineTo(pad + iw - ir, pad + 1.8);
  g.lineWidth = 1.1;
  g.strokeStyle = topHi;
  g.stroke();

  const botLo = g.createLinearGradient(pad + ir, pad + ih, pad + iw - ir, pad + ih);
  botLo.addColorStop(0, 'rgba(0, 0, 0, 0)');
  botLo.addColorStop(0.5, 'rgba(0, 4, 8, 0.46)');
  botLo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  g.beginPath();
  g.moveTo(pad + ir, pad + ih - 2);
  g.lineTo(pad + iw - ir, pad + ih - 2);
  g.lineWidth = 1.2;
  g.strokeStyle = botLo;
  g.stroke();

  // 7. 第一、二行之间极淡渐隐金线分隔
  const divY = pad + ih * 0.565;
  const divGrad = g.createLinearGradient(pad + 18, divY, pad + iw - 18, divY);
  divGrad.addColorStop(0, 'rgba(244, 202, 118, 0)');
  divGrad.addColorStop(0.18, 'rgba(244, 202, 118, 0.08)');
  divGrad.addColorStop(0.5, 'rgba(244, 202, 118, 0.13)');
  divGrad.addColorStop(0.82, 'rgba(244, 202, 118, 0.08)');
  divGrad.addColorStop(1, 'rgba(244, 202, 118, 0)');
  g.fillStyle = divGrad;
  g.fillRect(pad + 18, divY, iw - 36, 0.9);

  // 8. 双层细金线：外描边（渐变金）+ 内 hairline（子口细金线）
  roundRectPath(g, pad + 0.75, pad + 0.75, iw - 1.5, ih - 1.5, ir - 0.75);
  const outerGold = g.createLinearGradient(pad, pad, pad, pad + ih);
  outerGold.addColorStop(0, 'rgba(255, 228, 160, 0.68)');
  outerGold.addColorStop(0.45, 'rgba(218, 170, 88, 0.48)');
  outerGold.addColorStop(1, 'rgba(164, 120, 52, 0.36)');
  g.lineWidth = 1.5;
  g.strokeStyle = outerGold;
  g.stroke();

  const inset = 4.6;
  roundRectPath(g, pad + inset, pad + inset, iw - inset * 2, ih - inset * 2, Math.max(4, ir - inset));
  const innerGold = g.createLinearGradient(pad, pad + inset, pad, pad + ih - inset);
  innerGold.addColorStop(0, 'rgba(255, 232, 176, 0.24)');
  innerGold.addColorStop(0.6, 'rgba(218, 170, 88, 0.12)');
  innerGold.addColorStop(1, 'rgba(244, 202, 118, 0.16)');
  g.lineWidth = 0.85;
  g.strokeStyle = innerGold;
  g.stroke();

  // 9. 顶边正中一枚极精致小金菱钉（不越出卡片范围）
  const dcx = pad + iw * 0.5;
  const dcy = pad + 2.8;
  g.fillStyle = 'rgba(255, 226, 152, 0.82)';
  g.beginPath();
  g.moveTo(dcx - 4.2, dcy);
  g.lineTo(dcx, dcy - 2.3);
  g.lineTo(dcx + 4.2, dcy);
  g.lineTo(dcx, dcy + 2.3);
  g.closePath();
  g.fill();

  hudCardCache.set(key, c);
  return c;
}

// 生命值心形胶囊槽位（内凹暗玉 + 细金/珊瑚描边）
function getHeartsPillPlate(w, h, hurt) {
  if (typeof document === 'undefined') return null;
  const iw = Math.max(20, Math.round(w));
  const ih = Math.max(16, Math.round(h));
  const key = iw + 'x' + ih + '|' + (hurt ? 1 : 0);
  const hit = hudPillCache.get(key);
  if (hit) return hit;
  if (hudPillCache.size > 8) hudPillCache.clear();

  const superS = 2;
  const c = document.createElement('canvas');
  c.width = iw * superS;
  c.height = ih * superS;
  const g = c.getContext('2d');
  g.scale(superS, superS);

  const r = ih * 0.5;
  roundRectPath(g, 0.8, 0.8, iw - 1.6, ih - 1.6, r - 0.8);
  const bg = g.createLinearGradient(0, 0, 0, ih);
  if (hurt) {
    bg.addColorStop(0, 'rgba(92, 20, 26, 0.62)');
    bg.addColorStop(1, 'rgba(46, 10, 14, 0.56)');
  } else {
    bg.addColorStop(0, 'rgba(4, 10, 15, 0.62)');
    bg.addColorStop(0.55, 'rgba(18, 12, 16, 0.48)');
    bg.addColorStop(1, 'rgba(30, 16, 20, 0.42)');
  }
  g.fillStyle = bg;
  g.fill();

  // 上缘微弱内阴影
  g.beginPath();
  g.moveTo(r, 2.2);
  g.lineTo(iw - r, 2.2);
  g.lineWidth = 1.2;
  g.strokeStyle = 'rgba(0, 0, 0, 0.42)';
  g.stroke();

  // 外缘细金/玫瑰描边
  roundRectPath(g, 0.8, 0.8, iw - 1.6, ih - 1.6, r - 0.8);
  const rim = g.createLinearGradient(0, 0, 0, ih);
  if (hurt) {
    rim.addColorStop(0, 'rgba(255, 148, 126, 0.92)');
    rim.addColorStop(1, 'rgba(232, 82, 78, 0.72)');
  } else {
    rim.addColorStop(0, 'rgba(244, 202, 138, 0.34)');
    rim.addColorStop(1, 'rgba(218, 130, 120, 0.24)');
  }
  g.lineWidth = 1.25;
  g.strokeStyle = rim;
  g.stroke();

  hudPillCache.set(key, c);
  return c;
}

// 经验条深凹槽底（内凹墨玉 + 细金描边）
function getXpTrackPlate(w, h) {
  if (typeof document === 'undefined') return null;
  const iw = Math.max(20, Math.round(w));
  const ih = Math.max(8, Math.round(h));
  const key = iw + 'x' + ih;
  const hit = hudTrackCache.get(key);
  if (hit) return hit;
  if (hudTrackCache.size > 12) hudTrackCache.clear();

  const superS = 2;
  const c = document.createElement('canvas');
  c.width = iw * superS;
  c.height = ih * superS;
  const g = c.getContext('2d');
  g.scale(superS, superS);
  const r = ih * 0.5;

  roundRectPath(g, 0.6, 0.6, iw - 1.2, ih - 1.2, r - 0.6);
  const bg = g.createLinearGradient(0, 0, 0, ih);
  bg.addColorStop(0, 'rgba(2, 8, 14, 0.88)');
  bg.addColorStop(0.55, 'rgba(8, 22, 32, 0.76)');
  bg.addColorStop(1, 'rgba(18, 38, 48, 0.64)');
  g.fillStyle = bg;
  g.fill();

  // 内凹上沿暗影
  g.beginPath();
  g.moveTo(r, 2);
  g.lineTo(iw - r, 2);
  g.lineWidth = 1.6;
  g.strokeStyle = 'rgba(0, 2, 6, 0.62)';
  g.stroke();

  // 槽底细金描边
  roundRectPath(g, 0.6, 0.6, iw - 1.2, ih - 1.2, r - 0.6);
  const rim = g.createLinearGradient(0, 0, 0, ih);
  rim.addColorStop(0, 'rgba(226, 184, 104, 0.42)');
  rim.addColorStop(1, 'rgba(244, 210, 134, 0.28)');
  g.lineWidth = 1.15;
  g.strokeStyle = rim;
  g.stroke();

  hudTrackCache.set(key, c);
  return c;
}

// 经验条填充（按真实进度百分比烘焙无缝圆头渐变 + 顶部高光 + 流光端头，消除旧版橙色右帽接缝）
function getXpFillCanvas(fw, h, barW) {
  if (typeof document === 'undefined') return null;
  const ifw = Math.max(Math.round(h), Math.round(fw));
  const ih = Math.max(8, Math.round(h));
  const ibw = Math.max(ifw, Math.round(barW));
  const key = ifw + '|' + ih + '|' + ibw;
  const hit = hudFillCache.get(key);
  if (hit) return hit;
  if (hudFillCache.size > 24) hudFillCache.clear();

  const superS = 2;
  const c = document.createElement('canvas');
  c.width = ifw * superS;
  c.height = ih * superS;
  const g = c.getContext('2d');
  g.scale(superS, superS);

  const r = ih * 0.5;
  const inset = 1.1;
  const fh = ih - inset * 2;
  const fr = fh * 0.5;

  // 主体渐变映射在完整轨道宽度 ibw 上，确保任何百分比下色相过渡都连续自然
  roundRectPath(g, inset, inset, ifw - inset * 2, fh, fr);
  const grad = g.createLinearGradient(inset, 0, ibw - inset, 0);
  grad.addColorStop(0, '#3caea6');
  grad.addColorStop(0.32, '#86e2d7');
  grad.addColorStop(0.68, '#f0c66c');
  grad.addColorStop(1, '#ffe49c');
  g.fillStyle = grad;
  g.fill();

  // 圆柱体立体明暗叠加（上亮下深）
  const shade = g.createLinearGradient(0, inset, 0, inset + fh);
  shade.addColorStop(0, 'rgba(255, 253, 240, 0.34)');
  shade.addColorStop(0.38, 'rgba(255, 253, 240, 0.06)');
  shade.addColorStop(0.75, 'rgba(12, 24, 28, 0.14)');
  shade.addColorStop(1, 'rgba(8, 16, 18, 0.30)');
  g.fillStyle = shade;
  g.fill();

  // 顶部细高光丝带（静态质感流光）
  if (ifw > ih * 1.4) {
    const hiGrad = g.createLinearGradient(fr + inset, 0, ifw - fr - inset, 0);
    hiGrad.addColorStop(0, 'rgba(255, 255, 245, 0.22)');
    hiGrad.addColorStop(0.65, 'rgba(255, 252, 232, 0.62)');
    hiGrad.addColorStop(1, 'rgba(255, 255, 245, 0.85)');
    g.beginPath();
    g.moveTo(fr + inset, inset + fh * 0.28);
    g.lineTo(ifw - fr - inset, inset + fh * 0.28);
    g.lineWidth = Math.max(1.2, fh * 0.18);
    g.lineCap = 'round';
    g.strokeStyle = hiGrad;
    g.stroke();
  }

  // 右端微弱流光珠点（柔和高光提示当前进度端头）
  const tipX = ifw - inset - fr;
  const tipY = inset + fr;
  const tipGlow = g.createRadialGradient(tipX, tipY, 0, tipX, tipY, fr * 1.35);
  tipGlow.addColorStop(0, 'rgba(255, 252, 232, 0.56)');
  tipGlow.addColorStop(0.5, 'rgba(255, 240, 192, 0.18)');
  tipGlow.addColorStop(1, 'rgba(255, 240, 192, 0)');
  g.fillStyle = tipGlow;
  g.beginPath();
  g.arc(tipX, tipY, fr, 0, Math.PI * 2);
  g.fill();

  hudFillCache.set(key, c);
  return c;
}

function getXpStrip() {
  if (xpStripCanvas || typeof document === 'undefined') return xpStripCanvas;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 16;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, '#3caea6');
  grad.addColorStop(0.35, '#86e2d7');
  grad.addColorStop(0.7, '#f0c66c');
  grad.addColorStop(1, '#ffe49c');
  roundRectPath(g, 0, 0, 256, 16, 8);
  g.fillStyle = grad;
  g.fill();
  xpStripCanvas = c;
  return xpStripCanvas;
}

function getGoDimCanvas() {
  if (goDimCanvas || typeof document === 'undefined') return goDimCanvas;
  const c = document.createElement('canvas');
  c.width = 240;
  c.height = 520;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(120, 260, 30, 120, 260, 280);
  grad.addColorStop(0, 'rgba(4, 17, 32, 0.36)');
  grad.addColorStop(1, 'rgba(2, 9, 18, 0.72)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 240, 520);
  goDimCanvas = c;
  return goDimCanvas;
}

function getGoPillPlate(w, h) {
  const iw = Math.max(16, Math.round(w));
  const ih = Math.max(16, Math.round(h));
  const key = iw + 'x' + ih;
  const hit = goPillCache.get(key);
  if (hit) return hit;
  if (goPillCache.size > 8) goPillCache.clear();
  const c = document.createElement('canvas');
  c.width = iw * 2;
  c.height = ih * 2;
  const g = c.getContext('2d');
  g.scale(2, 2);
  // 网页版 .btn-primary：linear-gradient(135deg, #98ebe2 0%, #ffcf80 100%)
  const grad = g.createLinearGradient(0, 0, iw, ih);
  grad.addColorStop(0, '#98ebe2');
  grad.addColorStop(1, '#ffcf80');
  roundRectPath(g, 0, 0, iw, ih, ih * 0.5);
  g.fillStyle = grad;
  g.fill();
  goPillCache.set(key, c);
  return c;
}

function octagonalPath(ctx, x, y, w, h, cutX, cutY) {
  ctx.beginPath();
  ctx.moveTo(x, y + cutY);
  ctx.lineTo(x + cutX, y);
  ctx.lineTo(x + w - cutX, y);
  ctx.lineTo(x + w, y + cutY);
  ctx.lineTo(x + w, y + h - cutY);
  ctx.lineTo(x + w - cutX, y + h);
  ctx.lineTo(x + cutX, y + h);
  ctx.lineTo(x, y + h - cutY);
  ctx.closePath();
}

// 网页版 .vic-actions button：八角切角按钮（金色再来一局 / 深绛继续遨游）
function getVicBtnPlate(variant, w, h) {
  const iw = Math.max(24, Math.round(w));
  const ih = Math.max(24, Math.round(h));
  const key = variant + '|' + iw + 'x' + ih;
  const cached = vicBtnCache.get(key);
  if (cached) return cached;
  if (vicBtnCache.size > 16) vicBtnCache.clear();
  const c = document.createElement('canvas');
  c.width = iw * 2;
  c.height = ih * 2;
  const g = c.getContext('2d');
  g.scale(2, 2);

  const cutX = Math.max(10, iw * 0.07);
  const cutY = Math.max(12, ih * 0.22);
  octagonalPath(g, 1, 1, iw - 2, ih - 2, cutX, cutY);

  if (variant === 'gold') {
    const grad = g.createLinearGradient(0, 0, 0, ih);
    grad.addColorStop(0, '#fff2b2');
    grad.addColorStop(0.68, '#fbbe54');
    grad.addColorStop(1, '#cf7622');
    g.fillStyle = grad;
    g.fill();
  } else {
    g.fillStyle = '#4e1017';
    g.fill();
    // 网页版 box-shadow: inset 0 0 1em #a93618
    const inner = g.createRadialGradient(iw * 0.5, ih * 0.5, Math.min(iw, ih) * 0.1, iw * 0.5, ih * 0.5, iw * 0.58);
    inner.addColorStop(0, 'rgba(78, 16, 23, 0)');
    inner.addColorStop(0.7, 'rgba(169, 54, 24, 0.22)');
    inner.addColorStop(1, 'rgba(169, 54, 24, 0.65)');
    g.fillStyle = inner;
    g.fill();
  }

  g.lineWidth = 2;
  g.strokeStyle = '#ffdc8b';
  g.stroke();

  // 内框细线（.vic-actions button::before）
  roundRectPath(g, 7, 7, iw - 14, ih - 14, 14);
  g.lineWidth = 1.4;
  g.strokeStyle = variant === 'gold' ? 'rgba(99, 30, 9, 0.46)' : 'rgba(255, 212, 127, 0.48)';
  g.stroke();

  vicBtnCache.set(key, c);
  return c;
}

function getVicBandCanvas() {
  if (vicBandCanvas || typeof document === 'undefined') return vicBandCanvas;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d');
  // 网页版 .vic-stats 渐隐底带 + 上下渐隐金线
  const bg = g.createLinearGradient(0, 0, 512, 0);
  bg.addColorStop(0, 'rgba(56, 7, 17, 0)');
  bg.addColorStop(0.5, 'rgba(56, 7, 17, 0.44)');
  bg.addColorStop(1, 'rgba(56, 7, 17, 0)');
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 128);

  const line = g.createLinearGradient(0, 0, 512, 0);
  line.addColorStop(0, 'rgba(225, 151, 72, 0)');
  line.addColorStop(0.5, '#e19748');
  line.addColorStop(1, 'rgba(225, 151, 72, 0)');
  g.fillStyle = line;
  g.fillRect(0, 0, 512, 2);
  g.fillRect(0, 126, 512, 2);
  vicBandCanvas = c;
  return vicBandCanvas;
}

function getVicRuleCanvas() {
  if (vicRuleCanvas || typeof document === 'undefined') return vicRuleCanvas;
  const c = document.createElement('canvas');
  c.width = 180;
  c.height = 24;
  const g = c.getContext('2d');
  // 网页版 .vic-rank::before 双菱箭羽渐隐线
  const grad = g.createLinearGradient(0, 12, 180, 12);
  grad.addColorStop(0, 'rgba(255, 212, 127, 0)');
  grad.addColorStop(1, '#ffd47f');
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(0, 10.2);
  g.lineTo(135, 10.2);
  g.lineTo(146, 1);
  g.lineTo(157, 10.2);
  g.lineTo(166, 10.2);
  g.lineTo(173, 5);
  g.lineTo(180, 12);
  g.lineTo(173, 19);
  g.lineTo(166, 13.8);
  g.lineTo(157, 13.8);
  g.lineTo(146, 23);
  g.lineTo(135, 13.8);
  g.lineTo(0, 13.8);
  g.closePath();
  g.fill();
  vicRuleCanvas = c;
  return vicRuleCanvas;
}

function getVicStarCanvas() {
  if (vicStarCanvas || typeof document === 'undefined') return vicStarCanvas;
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 96;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(48, 48, 0, 48, 48, 46);
  grad.addColorStop(0, '#fffacf');
  grad.addColorStop(0.2, 'rgba(255, 190, 63, 0.85)');
  grad.addColorStop(1, 'rgba(255, 122, 21, 0)');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(48, 48, 46, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#fffad5';
  g.beginPath();
  g.moveTo(48, 6);
  g.quadraticCurveTo(49, 46, 78, 48);
  g.quadraticCurveTo(49, 50, 48, 90);
  g.quadraticCurveTo(47, 50, 18, 48);
  g.quadraticCurveTo(47, 46, 48, 6);
  g.closePath();
  g.fill();
  vicStarCanvas = c;
  return vicStarCanvas;
}

function getVicCloudScrim() {
  if (vicCloudScrim || typeof document === 'undefined') return vicCloudScrim;
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, 'rgba(28, 6, 19, 0)');
  grad.addColorStop(0.32, 'rgba(28, 6, 19, 0.72)');
  grad.addColorStop(0.7, 'rgba(28, 6, 19, 0.92)');
  grad.addColorStop(1, 'rgba(28, 6, 19, 0.96)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 256);
  vicCloudScrim = c;
  return vicCloudScrim;
}

// ---------------- 图标绘制（心形、静音、秒表、小鱼、奖杯） ----------------
// 3× 超采样离屏烘焙立体朱红心形 / 清晰空心槽心形
function getHeartSprite(alive) {
  if (typeof document === 'undefined') return null;
  const key = alive ? 'alive' : 'lost';
  const hit = hudHeartCache.get(key);
  if (hit) return hit;

  const size = 96;
  const mid = size * 0.5;
  const s = 34;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');

  const heartPath = (ox, oy, sc) => {
    const hs = s * sc;
    g.beginPath();
    g.moveTo(ox, oy + hs * 0.86);
    g.bezierCurveTo(ox - hs * 1.14, oy + hs * 0.16, ox - hs * 1.14, oy - hs * 0.82, ox - hs * 0.44, oy - hs * 0.82);
    g.bezierCurveTo(ox - hs * 0.14, oy - hs * 0.82, ox, oy - hs * 0.50, ox, oy - hs * 0.38);
    g.bezierCurveTo(ox, oy - hs * 0.50, ox + hs * 0.14, oy - hs * 0.82, ox + hs * 0.44, oy - hs * 0.82);
    g.bezierCurveTo(ox + hs * 1.14, oy - hs * 0.82, ox + hs * 1.14, oy + hs * 0.16, ox, oy + hs * 0.86);
    g.closePath();
  };

  if (alive) {
    // 1. 轻微接地投影（立体浮起感；隔离半透明填充避免原生宿主梯度透明继承）
    g.save();
    heartPath(mid, mid + 3.6, 1.01);
    g.fillStyle = 'rgba(0, 0, 0, 0.44)';
    g.fill();
    g.restore();

    // 2. 朱红 → 深红宝石立体径向渐变
    heartPath(mid, mid, 1);
    const body = g.createRadialGradient(mid - s * 0.30, mid - s * 0.34, s * 0.08, mid + s * 0.06, mid + s * 0.16, s * 1.28);
    body.addColorStop(0, '#ff9c80');
    body.addColorStop(0.28, '#f04a45');
    body.addColorStop(0.68, '#b91a28');
    body.addColorStop(1, '#780e1c');
    g.fillStyle = body;
    g.fill();

    // 3. 底部微弱内反光（釉面圆润感）
    const bounce = g.createLinearGradient(mid, mid, mid, mid + s * 0.86);
    bounce.addColorStop(0, 'rgba(255, 160, 130, 0)');
    bounce.addColorStop(0.82, 'rgba(255, 148, 120, 0.16)');
    bounce.addColorStop(1, 'rgba(255, 200, 150, 0.24)');
    g.fillStyle = bounce;
    g.fill();

    // 4. 暗金至浅金描边
    const rim = g.createLinearGradient(mid, mid - s * 0.82, mid, mid + s * 0.86);
    rim.addColorStop(0, '#ffe2ad');
    rim.addColorStop(0.45, '#e2b068');
    rim.addColorStop(1, '#9e6232');
    g.strokeStyle = rim;
    g.lineWidth = 4.2;
    g.lineJoin = 'round';
    g.stroke();

    // 5. 左叶弧形釉面高光 + 圆点高光
    g.beginPath();
    g.moveTo(mid - s * 0.56, mid - s * 0.34);
    g.quadraticCurveTo(mid - s * 0.68, mid - s * 0.14, mid - s * 0.54, mid + s * 0.10);
    g.strokeStyle = 'rgba(255, 248, 232, 0.88)';
    g.lineWidth = 4.6;
    g.lineCap = 'round';
    g.stroke();

    g.fillStyle = 'rgba(255, 252, 242, 0.90)';
    g.beginPath();
    g.arc(mid - s * 0.38, mid - s * 0.44, 2.9, 0, Math.PI * 2);
    g.fill();

    // 右叶极淡副高光
    g.beginPath();
    g.moveTo(mid + s * 0.40, mid - s * 0.44);
    g.quadraticCurveTo(mid + s * 0.58, mid - s * 0.32, mid + s * 0.56, mid - s * 0.12);
    g.strokeStyle = 'rgba(255, 224, 184, 0.42)';
    g.lineWidth = 2.6;
    g.lineCap = 'round';
    g.stroke();
  } else {
    // 失去的生命：清晰凹陷空心槽，一目了然
    heartPath(mid, mid + 1.5, 0.92);
    g.fillStyle = 'rgba(3, 9, 14, 0.56)';
    g.fill();

    heartPath(mid, mid, 0.90);
    g.strokeStyle = 'rgba(220, 188, 142, 0.56)';
    g.lineWidth = 4.2;
    g.lineJoin = 'round';
    g.stroke();

    // 凹槽内弱高光提示空心边缘
    heartPath(mid, mid, 0.78);
    g.strokeStyle = 'rgba(255, 242, 214, 0.12)';
    g.lineWidth = 2;
    g.stroke();
  }

  hudHeartCache.set(key, c);
  return c;
}

function drawWebHeart(ctx, cx, cy, size, alive) {
  const sprite = getHeartSprite(alive);
  if (sprite) {
    const box = size * (96 / 74);
    ctx.drawImage(sprite, cx - box * 0.5, cy - box * 0.5, box, box);
    return;
  }
  const s = size * 0.5;
  ctx.save();
  ctx.translate(cx, cy);
  if (!alive) {
    ctx.globalAlpha *= 0.6;
    ctx.scale(0.9, 0.9);
  }
  ctx.beginPath();
  ctx.moveTo(0, s * 0.84);
  ctx.bezierCurveTo(-s * 1.12, s * 0.16, -s * 1.12, -s * 0.82, -s * 0.44, -s * 0.82);
  ctx.bezierCurveTo(-s * 0.14, -s * 0.82, 0, -s * 0.52, 0, -s * 0.4);
  ctx.bezierCurveTo(0, -s * 0.52, s * 0.14, -s * 0.82, s * 0.44, -s * 0.82);
  ctx.bezierCurveTo(s * 1.12, -s * 0.82, s * 1.12, s * 0.16, 0, s * 0.84);
  ctx.closePath();
  ctx.fillStyle = alive ? '#e8413e' : 'rgba(3, 9, 14, 0.56)';
  ctx.fill();
  ctx.strokeStyle = alive ? '#e8b66c' : 'rgba(220, 188, 142, 0.56)';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.restore();
}

// 墨玉金边圆形喇叭按钮（2× 超采样离屏烘焙）
function getMuteSprite(r, muted, state) {
  if (typeof document === 'undefined') return null;
  const ir = Math.max(16, Math.round(r));
  const st = state === 'pressed' ? 'p' : state === 'hover' ? 'h' : 'n';
  const key = ir + '|' + (muted ? 1 : 0) + '|' + st;
  const hit = hudMuteCache.get(key);
  if (hit) return hit;
  if (hudMuteCache.size > 24) hudMuteCache.clear();

  const pad = 6;
  const superS = 2;
  const size = (ir + pad) * 2;
  const mid = size * 0.5;
  const c = document.createElement('canvas');
  c.width = size * superS;
  c.height = size * superS;
  const g = c.getContext('2d');
  g.scale(superS, superS);

  const down = st === 'p';
  const hover = st === 'h';

  // 1. 轻微投影（隔离半透明填充避免原生宿主梯度透明继承）
  g.save();
  g.beginPath();
  g.arc(mid, mid + (down ? 0.8 : 2), ir + 0.5, 0, Math.PI * 2);
  g.fillStyle = down ? 'rgba(0, 4, 8, 0.34)' : 'rgba(0, 4, 8, 0.46)';
  g.fill();
  g.restore();

  // 2. 墨玉凸面圆底（静音转为深绛玉）
  g.beginPath();
  g.arc(mid, mid, ir, 0, Math.PI * 2);
  const face = g.createRadialGradient(mid - ir * 0.22, mid - ir * 0.32, ir * 0.1, mid, mid + ir * 0.1, ir * 1.15);
  if (muted) {
    face.addColorStop(0, down ? '#3b161c' : hover ? '#522229' : '#431b22');
    face.addColorStop(0.58, down ? '#220c10' : '#260e13');
    face.addColorStop(1, '#120609');
  } else {
    face.addColorStop(0, down ? '#1a3846' : hover ? '#2a5666' : '#204554');
    face.addColorStop(0.58, down ? '#0c202a' : '#0f2733');
    face.addColorStop(1, '#061118');
  }
  g.fillStyle = face;
  g.fill();

  // 3. 上缘月牙玻璃高光
  g.beginPath();
  g.arc(mid, mid - ir * 0.14, ir * 0.68, Math.PI * 1.15, Math.PI * 1.85);
  g.strokeStyle = down ? 'rgba(255, 245, 220, 0.12)' : muted ? 'rgba(255, 210, 200, 0.20)' : 'rgba(220, 250, 245, 0.22)';
  g.lineWidth = Math.max(1.4, ir * 0.11);
  g.lineCap = 'round';
  g.stroke();

  // 4. 双层金属金线边（静音为玫瑰金边）
  g.beginPath();
  g.arc(mid, mid, ir - 0.8, 0, Math.PI * 2);
  const outerRim = g.createLinearGradient(mid, mid - ir, mid, mid + ir);
  if (muted) {
    outerRim.addColorStop(0, '#f4a396');
    outerRim.addColorStop(0.5, '#c45b52');
    outerRim.addColorStop(1, '#7e302e');
  } else {
    outerRim.addColorStop(0, '#fae09c');
    outerRim.addColorStop(0.48, '#cc9848');
    outerRim.addColorStop(1, '#845a24');
  }
  g.lineWidth = 1.65;
  g.strokeStyle = outerRim;
  g.stroke();

  g.beginPath();
  g.arc(mid, mid, ir - 3.2, 0, Math.PI * 2);
  g.lineWidth = 0.8;
  g.strokeStyle = muted ? 'rgba(255, 190, 180, 0.20)' : 'rgba(255, 232, 174, 0.22)';
  g.stroke();

  // 5. 精致喇叭图标（带细微深色托底阴影，清晰锐利）
  const s = ir / 26;
  const drawIcon = (oy, fillCol, strokeCol, waveAlpha) => {
    g.save();
    g.translate(mid, mid + oy);
    g.scale(s, s);
    g.fillStyle = fillCol;
    g.strokeStyle = strokeCol;
    g.lineJoin = 'round';
    g.lineCap = 'round';

    // 喇叭本体（圆润梯形箱体+音腔）
    g.beginPath();
    g.moveTo(-12.2, -4.4);
    g.lineTo(-6.6, -4.4);
    g.lineTo(-0.4, -10.2);
    g.quadraticCurveTo(0.8, -11.0, 0.8, -9.2);
    g.lineTo(0.8, 9.2);
    g.quadraticCurveTo(0.8, 11.0, -0.4, 10.2);
    g.lineTo(-6.6, 4.4);
    g.lineTo(-12.2, 4.4);
    g.quadraticCurveTo(-13.4, 4.4, -13.4, 3.0);
    g.lineTo(-13.4, -3.0);
    g.quadraticCurveTo(-13.4, -4.4, -12.2, -4.4);
    g.closePath();
    g.fill();

    if (muted) {
      g.lineWidth = 2.6;
      g.beginPath();
      g.moveTo(5.6, -4.8);
      g.lineTo(13.0, 4.8);
      g.moveTo(5.6, 4.8);
      g.lineTo(13.0, -4.8);
      g.stroke();
    } else {
      g.lineWidth = 2.45;
      g.beginPath();
      g.moveTo(1.2 + 6.8 * Math.cos(0.72), -6.8 * Math.sin(0.72));
      g.arc(1.2, 0, 6.8, -0.72, 0.72);
      g.stroke();

      g.globalAlpha *= waveAlpha;
      g.lineWidth = 2.25;
      g.beginPath();
      g.moveTo(1.2 + 11.8 * Math.cos(0.70), -11.8 * Math.sin(0.70));
      g.arc(1.2, 0, 11.8, -0.70, 0.70);
      g.stroke();
    }
    g.restore();
  };

  drawIcon(1.1, 'rgba(0, 4, 10, 0.68)', 'rgba(0, 4, 10, 0.68)', 0.75);
  if (muted) {
    drawIcon(0, '#ffa49c', '#ffb2aa', 1);
  } else {
    drawIcon(0, '#fff4da', '#ffe4a8', 0.80);
  }

  hudMuteCache.set(key, c);
  return c;
}

function drawGlassMuteIcon(ctx, cx, cy, r, muted, state) {
  const down = state === 'pressed';
  const disabled = state === 'disabled';
  const sprite = getMuteSprite(r, muted, state);

  ctx.save();
  ctx.translate(cx, cy + (down ? 1.5 : 0));
  if (down) ctx.scale(0.93, 0.93);
  if (disabled) ctx.globalAlpha *= 0.5;

  if (sprite) {
    const pad = 6;
    const size = (Math.max(16, Math.round(r)) + pad) * 2;
    ctx.drawImage(sprite, -size * 0.5, -size * 0.5, size, size);
    ctx.restore();
    return;
  }

  // 兜底（无 document 的测试环境）
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = muted ? 'rgba(67, 27, 34, 0.9)' : 'rgba(20, 48, 60, 0.9)';
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = muted ? '#c45b52' : '#d2a052';
  ctx.stroke();
  ctx.restore();
}

// 锐利文字辅助：零模糊深色微投影 + 可选超细光学描边（强化静态单一字重下的层次）
function drawCrispText(ctx, text, x, y, fill, optStrokeW = 0, shadowOffsetY = 1.2) {
  ctx.fillStyle = HUD_STYLE.textShadow;
  ctx.fillText(text, x, y + shadowOffsetY);
  if (optStrokeW > 0) {
    ctx.strokeStyle = fill;
    ctx.lineWidth = optStrokeW;
    ctx.lineJoin = 'round';
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

// 等宽数字右对齐绘制（确保 00:00、吞 N、10 / 40 在任何字体下都不跳动）
function drawTabularRightText(ctx, text, rightX, y, digitW, fill, optStrokeW = 0) {
  const prevAlign = ctx.textAlign;
  ctx.textAlign = 'center';
  let cursor = rightX;
  for (let i = text.length - 1; i >= 0; i--) {
    const ch = text[i];
    const isDigit = ch >= '0' && ch <= '9';
    const w = isDigit ? digitW : ctx.measureText(ch).width;
    const cx = cursor - w * 0.5;
    drawCrispText(ctx, ch, cx, y, fill, optStrokeW, 1.1);
    cursor -= w;
  }
  ctx.textAlign = prevAlign;
  return rightX - cursor;
}

function drawStopwatchIcon(ctx, cx, cy, size) {
  const s = size / 24;
  ctx.save();
  ctx.translate(cx - size * 0.5, cy - size * 0.5);
  ctx.scale(s, s);
  ctx.strokeStyle = WEB_PALETTE.gilt;
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.arc(12, 13, 8.2, 0, Math.PI * 2);
  ctx.moveTo(10, 1.5);
  ctx.lineTo(14, 1.5);
  ctx.moveTo(12, 1.5);
  ctx.lineTo(12, 4.5);
  ctx.moveTo(18, 6);
  ctx.lineTo(20, 4);
  ctx.moveTo(12, 9);
  ctx.lineTo(12, 13.5);
  ctx.lineTo(15, 15.5);
  ctx.stroke();
  ctx.restore();
}

function drawFishStatIcon(ctx, cx, cy, size) {
  const s = size / 24;
  ctx.save();
  ctx.translate(cx - size * 0.5, cy - size * 0.5);
  ctx.scale(s, s);
  ctx.strokeStyle = WEB_PALETTE.gilt;
  ctx.fillStyle = WEB_PALETTE.gilt;
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(2, 12);
  ctx.quadraticCurveTo(9, 2, 17.5, 11);
  ctx.lineTo(22, 7);
  ctx.lineTo(22, 17);
  ctx.lineTo(17.5, 13);
  ctx.quadraticCurveTo(9, 22, 2, 12);
  ctx.closePath();
  ctx.moveTo(10, 7.5);
  ctx.quadraticCurveTo(13.5, 12, 10, 16.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(7, 11.5, 1.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawTrophyIcon(ctx, cx, cy, size) {
  const s = size / 24;
  ctx.save();
  ctx.translate(cx - size * 0.5, cy - size * 0.5);
  ctx.scale(s, s);
  ctx.strokeStyle = WEB_PALETTE.gilt;
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(6, 3);
  ctx.lineTo(18, 3);
  ctx.bezierCurveTo(18, 12.5, 15, 15, 12, 15);
  ctx.bezierCurveTo(9, 15, 6, 12.5, 6, 3);
  ctx.moveTo(6, 5);
  ctx.lineTo(2.5, 5);
  ctx.quadraticCurveTo(2.5, 11.5, 8, 11.5);
  ctx.moveTo(18, 5);
  ctx.lineTo(21.5, 5);
  ctx.quadraticCurveTo(21.5, 11.5, 16, 11.5);
  ctx.moveTo(12, 15);
  ctx.lineTo(12, 20);
  ctx.moveTo(8, 21);
  ctx.lineTo(16, 21);
  ctx.stroke();
  ctx.restore();
}

// 每个文字位最长的可能文案；布局按它们估宽定字号，测试据此断言不溢出。
export const HUD_WORST = {
  stageNum: '第 8 阶',
  stageName: '神龙',
  stage: '第 8 阶 神龙',
  stats: '吞 999  99:59',
  xp: '3600 / 3600',
  roam: '神龙腾海 · 自由遨游',
  goCaption: '三条命耗尽 · 止步深海',
  goTitle: '被【高阶生物】吞噬',
  goStat: '第 8 阶 · 神龙',
  goHint: '点击按钮开启新一局深海蜕变',
  vicCaption: '第 8 阶 · 神龙',
  vicSub: '始于一尾蝌蚪，今已龙腾九天',
  vicRecord: '本机最快 99:59 新纪录',
  vicValue: '99:59',
};

export function computeDetailLayout(box, designPerCss = 1) {
  const hit = minHit(designPerCss);
  const w = box.right - box.left;
  const h = box.bottom - box.top;
  const cx = (box.left + box.right) * 0.5;
  const css = (px) => Math.ceil(px * designPerCss);

  // ---- 顶部 HUD（对齐网页版移动端 2 行紧凑深海毛玻璃栏） ----
  // 视觉栏宽 = 整个安全区宽，圆静音按钮画在第一行最右侧；触摸热区 muteBtn >= 88x88 CSS px 贴右上安全区
  const hudH = Math.max(122, Math.min(144, css(66)));
  const hudRect = { x: box.left, y: box.top, w, h: hudH };
  const muteBtn = { x: box.right - hit, y: box.top, w: hit, h: hit };
  const hudPad = w >= 540 ? 20 : 14;
  const innerW = hudRect.w - hudPad * 2;

  const muteR = Math.max(22, Math.min(28, css(14)));
  const row1Y = hudRect.y + hudRect.h * 0.34;
  const row2Y = hudRect.y + hudRect.h * 0.77;
  const muteIcon = {
    cx: hudRect.x + hudRect.w - hudPad - muteR,
    cy: row1Y,
    r: muteR,
  };

  // 第 1 行：第N阶 + 阶名 | 3心胶囊 | 吞N 00:00 | 静音图标
  const heartSize = Math.max(22, Math.min(26, Math.round(innerW * 0.047)));
  const heartStep = heartSize + 5;
  const pillPadX = 11;
  const heartsPillW = heartStep * 2 + heartSize + pillPadX * 2;
  const heartsPillH = heartSize + 14;

  const stageNumSize = Math.max(19, Math.min(23, css(11)));
  const stageNameSize = Math.max(26, Math.min(31, css(15)));
  const statSize = Math.max(19, Math.min(23, css(11)));

  // 计算第 1 行最坏总宽，超出时按比例收紧字号保证零重叠
  const stageGap = 7;
  const statGap = 10;
  const muteGap = 10;
  const rawLeftW = estimateTextWidth(HUD_WORST.stageNum, stageNumSize) + stageGap + estimateTextWidth(HUD_WORST.stageName, stageNameSize);
  const rawRightW = estimateTextWidth('吞 999', statSize) + statGap + estimateTextWidth('99:59', statSize) + muteGap + muteR * 2;
  const row1Budget = innerW - heartsPillW - 20;
  const row1Scale = rawLeftW + rawRightW > row1Budget ? row1Budget / (rawLeftW + rawRightW) : 1;

  const hud = {
    pad: hudPad,
    innerW,
    row1Y,
    row2Y,
    muteIcon,
    stageNumSize: Math.max(17, Math.floor(stageNumSize * row1Scale)),
    stageNameSize: Math.max(22, Math.floor(stageNameSize * row1Scale)),
    stageGap: Math.max(4, Math.floor(stageGap * row1Scale)),
    statSize: Math.max(17, Math.floor(statSize * row1Scale)),
    statGap: Math.max(6, Math.floor(statGap * row1Scale)),
    muteGap,
    heartSize,
    heartStep,
    heartsPillW,
    heartsPillH,
    pillPadX,
    barH: 14,
    barY: row2Y - 7,
    xpSize: fitSize(HUD_WORST.xp, Math.max(20, css(10.5)), innerW * 0.28, 17),
    roamSize: fitSize(HUD_WORST.roam, Math.max(20, css(10.5)), innerW * 0.44, 17),
  };
  hud.xpW = Math.ceil(estimateTextWidth(HUD_WORST.xp, hud.xpSize));
  hud.barW = innerW - hud.xpW - 14;
  hud.roamW = Math.ceil(estimateTextWidth(HUD_WORST.roam, hud.roamSize));
  hud.roamBarW = innerW - hud.roamW - 14;

  // ---- 失败结算卡（对齐网页版 #overlay-gameover .card.card-danger） ----
  const goCardW = Math.min(580, w - 20);
  const goBtnW = Math.max(hit, Math.min(360, goCardW - 72));
  const goPillW = Math.min(goBtnW, 340);
  const goPillH = Math.min(hit, 94);
  const goHintSize = fitSize(HUD_WORST.goHint, Math.max(21, css(11)), goCardW - 56, 17);
  const goNaturalH = 316 + hit + 48;
  const goCardH = Math.min(goNaturalH, h - 24);
  const goCard = { x: cx - goCardW * 0.5, y: box.top + (h - goCardH) * 0.46, w: goCardW, h: goCardH };
  const goHintY = goCard.y + goCard.h - 34;
  const goRestartBtn = {
    x: cx - goBtnW * 0.5,
    y: Math.min(goCard.y + goCard.h - hit - 10, goHintY - 14 - hit),
    w: goBtnW,
    h: hit,
  };
  const goPillFace = {
    x: cx - goPillW * 0.5,
    y: goRestartBtn.y + (goRestartBtn.h - goPillH) * 0.5,
    w: goPillW,
    h: goPillH,
  };
  const goContentScale = Math.min(1, (goRestartBtn.y - goCard.y - 6) / 308);
  const goStatW = (goCardW - 56 - 2 * 14) / 3;
  const go = {
    contentScale: goContentScale,
    statW: goStatW,
    captionSize: fitSize(HUD_WORST.goCaption, 24, goCardW - 56, 18),
    titleSize: fitSize(HUD_WORST.goTitle, 44, goCardW - 56, 26),
    statLabelSize: fitSize('存活时间', Math.max(21, css(11)), goStatW - 16, 16),
    statValueSize: fitSize(HUD_WORST.goStat, 26, goStatW - 16, 17),
    hintSize: goHintSize,
    hintY: goHintY,
    pillFace: goPillFace,
  };

  // ---- 化龙结算（对齐网页版 #overlay-victory 无方框开放式排版 + 底部双八角按钮） ----
  const gap = 18;
  const total = Math.min(580, w - 16);
  const stacked = total < hit * 2 + gap;
  const btnW = stacked ? Math.min(w, Math.max(hit, 340)) : (total - gap) / 2;
  const btnFaceH = Math.min(hit, 96);
  const btnY = box.bottom - hit - 6;
  const vicRestartBtn = {
    x: stacked ? cx - btnW * 0.5 : cx - total * 0.5,
    y: stacked ? btnY - hit - gap : btnY,
    w: btnW,
    h: hit,
  };
  const vicContinueBtn = {
    x: stacked ? cx - btnW * 0.5 : cx + gap * 0.5,
    y: btnY,
    w: btnW,
    h: hit,
  };
  const vicW = Math.min(580, w - 16);
  const vicNaturalH = 446;
  const vicBottom = Math.min(vicRestartBtn.y, vicContinueBtn.y) - 6;
  // 尽量让神龙上半身留出 ≥ 42% 画面高度
  const maxVicH = Math.max(260, vicBottom - (box.top + h * 0.42));
  const vicScale = Math.min(1, maxVicH / vicNaturalH);
  const vicH = vicNaturalH * vicScale;
  const vicCard = { x: cx - vicW * 0.5, y: vicBottom - vicH, w: vicW, h: vicH };
  const vic = {
    scale: vicScale,
    btnFaceH,
    captionSize: fitSize(HUD_WORST.vicCaption, Math.max(26, css(13)), vicW - 220, 18),
    subSize: fitSize(HUD_WORST.vicSub, 27, vicW - 40, 18),
    labelSize: Math.max(23, css(12)),
    valueSize: fitSize(HUD_WORST.vicValue, 52, vicW * 0.5 - 36, 28),
    recordSize: fitSize(HUD_WORST.vicRecord, Math.max(24, css(12)), vicW - 60, 18),
  };

  return {
    cx,
    w,
    h,
    hit,
    hudRect,
    hud,
    muteBtn,
    goCard,
    go,
    goRestartBtn,
    vicCard,
    vic,
    vicRestartBtn,
    vicContinueBtn,
  };
}

/**
 * 顶部 HUD（原位置原尺寸不变；精修为墨玉石质感 + 双层细金线 + 立体朱红心 + 无缝渐变进度条）
 */
export function drawPlayHud(ctx, font, layout, hudState, muted, hurtPulse, muteState) {
  const { hudRect, hud } = layout;
  const { player, stats, survivedSeconds, mode } = hudState;

  ctx.save();

  // 1. 深墨青玉石底板 + 双层细金线 + 柔和投影（位置与尺寸严格等于 hudRect）
  const plate = getHudCardPlate(hudRect.w, hudRect.h, 28);
  if (plate) {
    const pad = HUD_STYLE.cardShadowPad;
    ctx.drawImage(plate, hudRect.x - pad, hudRect.y - pad, Math.round(hudRect.w) + pad * 2, Math.round(hudRect.h) + pad * 2);
  } else {
    roundRectPath(ctx, hudRect.x, hudRect.y, hudRect.w, hudRect.h, 28);
    ctx.fillStyle = WEB_PALETTE.hudBg;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(244, 202, 118, 0.5)';
    ctx.stroke();
  }

  const left = hudRect.x + hud.pad;
  const right = hudRect.x + hudRect.w - hud.pad;
  ctx.textBaseline = 'middle';

  // 2. 第一行左侧：「第 N 阶」(鎏金小标) + 「阶名」(明亮象牙白加光学字重)
  ctx.textAlign = 'left';
  const stageNumText = '第 ' + player.stage + ' 阶';
  ctx.font = '500 ' + hud.stageNumSize + 'px ' + font;
  drawCrispText(ctx, stageNumText, left, hud.row1Y + 1, HUD_STYLE.gilt, 0, 1.1);
  const numW = ctx.measureText(stageNumText).width;

  ctx.font = '700 ' + hud.stageNameSize + 'px ' + font;
  const nameX = left + numW + hud.stageGap;
  drawCrispText(ctx, player.name, nameX, hud.row1Y, HUD_STYLE.ivoryBright, 0.24, 1.3);
  const nameW = ctx.measureText(player.name).width;

  // 3. 第一行中左：生命心形胶囊（内凹暗玉槽 + 立体朱红宝石心/清晰空心槽）
  const shakeX = hurtPulse > 0 ? Math.sin(hurtPulse * Math.PI * 5) * 6 : 0;
  const heartScale = hurtPulse > 0 ? 1 + Math.sin(hurtPulse * Math.PI * 3) * 0.1 : 1;
  const pillX = nameX + nameW + 12 + shakeX;
  const pillY = hud.row1Y - hud.heartsPillH * 0.5;
  const pillPlate = getHeartsPillPlate(hud.heartsPillW, hud.heartsPillH, hurtPulse > 0);
  if (pillPlate) {
    ctx.drawImage(pillPlate, pillX, pillY, hud.heartsPillW, hud.heartsPillH);
  } else {
    roundRectPath(ctx, pillX, pillY, hud.heartsPillW, hud.heartsPillH, hud.heartsPillH * 0.5);
    ctx.fillStyle = hurtPulse > 0 ? 'rgba(255, 107, 107, 0.24)' : 'rgba(6, 12, 18, 0.52)';
    ctx.fill();
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = hurtPulse > 0 ? 'rgba(255, 107, 107, 0.85)' : 'rgba(244, 202, 138, 0.34)';
    ctx.stroke();
  }

  const firstHeartX = pillX + hud.pillPadX + hud.heartSize * 0.5;
  for (let i = 0; i < player.maxLives; i++) {
    drawWebHeart(ctx, firstHeartX + i * hud.heartStep, hud.row1Y, hud.heartSize * heartScale, i < player.lives);
  }

  // 4. 第一行右侧：「吞 N」 + 「00:00」（等宽数字 + 标签/数值层次） + 墨玉金边喇叭按钮
  drawGlassMuteIcon(ctx, hud.muteIcon.cx, hud.muteIcon.cy, hud.muteIcon.r, muted, muteState);

  ctx.textAlign = 'right';
  ctx.font = '600 ' + hud.statSize + 'px ' + font;
  const statDigitW = Math.max(ctx.measureText('0').width, ctx.measureText('8').width);
  const timeRight = hud.muteIcon.cx - hud.muteIcon.r - hud.muteGap;
  const timeText = formatTime(survivedSeconds);
  const timeW = drawTabularRightText(ctx, timeText, timeRight, hud.row1Y + 1, statDigitW, HUD_STYLE.ivory, 0.12);

  const eatenNumStr = String(stats.eatenCount);
  const eatenRight = timeRight - timeW - hud.statGap;
  const eatenNumW = drawTabularRightText(ctx, eatenNumStr, eatenRight, hud.row1Y + 1, statDigitW, HUD_STYLE.ivoryBright, 0.14);
  ctx.textAlign = 'right';
  drawCrispText(ctx, '吞 ', eatenRight - eatenNumW, hud.row1Y + 1, HUD_STYLE.labelGold, 0, 1.1);

  // 5. 第二行：深凹墨玉金边经验槽 + 无缝玉青→鎏金圆头渐变填充 + 等宽数值
  const finalStage = mode === 'freeroam' || player.stage >= MAX_STAGE;
  const pct = !finalStage && player.xpToNext ? Math.max(0, Math.min(1, player.xp / player.xpToNext)) : 1;
  const barW = finalStage ? hud.roamBarW : hud.barW;
  const trackR = hud.barH * 0.5;

  const trackPlate = getXpTrackPlate(barW, hud.barH);
  if (trackPlate) {
    ctx.drawImage(trackPlate, left, hud.barY, barW, hud.barH);
  } else {
    roundRectPath(ctx, left, hud.barY, barW, hud.barH, trackR);
    ctx.fillStyle = 'rgba(4, 12, 20, 0.82)';
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(226, 184, 104, 0.42)';
    ctx.stroke();
  }

  if (pct > 0.002) {
    const fw = Math.max(hud.barH, barW * pct);
    const fillCanvas = getXpFillCanvas(fw, hud.barH, barW);
    if (fillCanvas) {
      ctx.drawImage(fillCanvas, left, hud.barY, Math.max(hud.barH, Math.round(fw)), hud.barH);
    } else {
      const strip = getXpStrip();
      if (strip) {
        const capDst = Math.min(trackR, fw * 0.5);
        const capSrc = 8;
        const midDst = Math.max(0, fw - capDst * 2);
        const fracEnd = Math.max(capSrc + 1, Math.min(256 - capSrc, Math.round(pct * 256)));
        ctx.drawImage(strip, 0, 0, capSrc, 16, left, hud.barY, capDst, hud.barH);
        if (midDst > 0.5) {
          ctx.drawImage(strip, capSrc, 0, Math.max(1, fracEnd - capSrc), 16, left + capDst, hud.barY, midDst, hud.barH);
        }
        ctx.drawImage(strip, Math.max(capSrc, fracEnd - capSrc), 0, capSrc, 16, left + fw - capDst, hud.barY, capDst, hud.barH);
      } else {
        roundRectPath(ctx, left, hud.barY, fw, hud.barH, trackR);
        ctx.fillStyle = WEB_PALETTE.jade;
        ctx.fill();
      }
    }
  }

  ctx.textAlign = 'right';
  if (finalStage) {
    ctx.font = '600 ' + hud.roamSize + 'px ' + font;
    drawCrispText(ctx, '神龙腾海 · 自由遨游', right, hud.row2Y, HUD_STYLE.giltBright, 0.14, 1.1);
  } else {
    ctx.font = '500 ' + hud.xpSize + 'px ' + font;
    const xpDigitW = Math.max(ctx.measureText('0').width, ctx.measureText('8').width);
    const totalStr = String(player.xpToNext);
    const curStr = String(Math.floor(player.xp));
    const totalW = drawTabularRightText(ctx, totalStr, right, hud.row2Y, xpDigitW, HUD_STYLE.ivoryMuted, 0);
    const slashRight = right - totalW;
    const slashText = ' / ';
    const slashW = ctx.measureText(slashText).width;
    ctx.textAlign = 'right';
    drawCrispText(ctx, slashText, slashRight, hud.row2Y, 'rgba(226, 196, 134, 0.56)', 0, 1);
    drawTabularRightText(ctx, curStr, slashRight - slashW, hud.row2Y, xpDigitW, HUD_STYLE.giltBright, 0.12);
  }

  ctx.restore();
}

/**
 * 三条命耗尽结算卡（对齐网页版 #overlay-gameover .card.card-danger）
 */
export function drawGameOverOverlay(ctx, font, layout, hudState, restartState) {
  const { cx, goCard, go } = layout;
  const { player, stats, survivedSeconds } = hudState;

  ctx.save();

  // 全屏微暗径向遮罩
  const dim = getGoDimCanvas();
  if (dim) {
    ctx.drawImage(dim, -360, -240, 1440, 2040);
  }

  // 深海半透明卡片 + 珊瑚红细边框
  roundRectPath(ctx, goCard.x, goCard.y, goCard.w, goCard.h, 40);
  ctx.fillStyle = WEB_PALETTE.cardBg;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = WEB_PALETTE.cardDangerBorder;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.save();
  ctx.translate(cx, goCard.y);
  ctx.scale(go.contentScale, go.contentScale);
  ctx.translate(-cx, -goCard.y);

  // 1. 顶部副标：三条命耗尽 · 止步深海
  ctx.fillStyle = WEB_PALETTE.danger;
  ctx.font = '600 ' + go.captionSize + 'px ' + font;
  ctx.fillText('三条命耗尽 · 止步深海', cx, goCard.y + 56);

  // 2. 主标题：被【X】吞噬
  const killer = stats.killedByName || '高阶生物';
  const titleText = '被【' + killer + '】吞噬';
  setFitFont(ctx, titleText, '700', go.titleSize, goCard.w - 48, font, 24);
  ctx.fillStyle = WEB_PALETTE.ivory;
  ctx.fillText(titleText, cx, goCard.y + 118);

  // 3. 三格数据（.stats-grid）
  const statGap = 14;
  const statH = 114;
  const statY = goCard.y + 178;
  const items = [
    ['达到阶段', '第 ' + player.stage + ' 阶 · ' + player.name],
    ['存活时间', formatTime(survivedSeconds)],
    ['吞噬数量', stats.eatenCount + ' 只'],
  ];
  for (let i = 0; i < items.length; i++) {
    const sx = goCard.x + 28 + i * (go.statW + statGap);
    roundRectPath(ctx, sx, statY, go.statW, statH, 22);
    ctx.fillStyle = 'rgba(255, 245, 217, 0.06)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(135, 223, 214, 0.16)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 245, 217, 0.62)';
    ctx.font = '500 ' + go.statLabelSize + 'px ' + font;
    ctx.fillText(items[i][0], sx + go.statW * 0.5, statY + statH * 0.32);

    setFitFont(ctx, items[i][1], '700', go.statValueSize, go.statW - 14, font, 16);
    ctx.fillStyle = WEB_PALETTE.ivory;
    ctx.fillText(items[i][1], sx + go.statW * 0.5, statY + statH * 0.68);
  }
  ctx.restore();

  // 4. 网页版 .btn-primary 青金渐变胶囊按钮「重新开始」
  const pf = go.pillFace;
  const down = restartState === 'pressed';
  const hover = restartState === 'hover';
  ctx.save();
  ctx.translate(pf.x + pf.w * 0.5, pf.y + pf.h * 0.5 + (down ? 2 : 0));
  if (down) ctx.scale(0.97, 0.97);
  const pill = getGoPillPlate(pf.w, pf.h);
  if (pill) {
    ctx.drawImage(pill, -pf.w * 0.5, -pf.h * 0.5, pf.w, pf.h);
  }
  if (hover || down) {
    roundRectPath(ctx, -pf.w * 0.5, -pf.h * 0.5, pf.w, pf.h, pf.h * 0.5);
    ctx.fillStyle = down ? 'rgba(255, 255, 255, 0.16)' : 'rgba(255, 255, 255, 0.1)';
    ctx.fill();
  }
  ctx.font = '700 32px ' + font;
  ctx.fillStyle = '#05182c';
  ctx.fillText('重新开始', 0, 1);
  ctx.restore();

  // 5. 底部小字提示（.key-hint）
  ctx.fillStyle = 'rgba(255, 245, 217, 0.52)';
  ctx.font = '500 ' + go.hintSize + 'px ' + font;
  ctx.fillText('点击按钮开启新一局深海蜕变', cx, go.hintY);

  ctx.restore();
}

function drawVictoryButton(ctx, font, rect, faceH, label, variant, state) {
  const down = state === 'pressed';
  const hover = state === 'hover';
  const w = rect.w;
  const h = faceH;

  ctx.save();
  ctx.translate(rect.x + rect.w * 0.5, rect.y + rect.h * 0.5 + (down ? 2 : 0));
  if (down) ctx.scale(0.97, 0.97);

  const plate = getVicBtnPlate(variant, w, h);
  if (plate) {
    ctx.drawImage(plate, -w * 0.5, -h * 0.5, w, h);
  }
  if (hover || down) {
    const cutX = Math.max(10, w * 0.07);
    const cutY = Math.max(12, h * 0.22);
    octagonalPath(ctx, 1 - w * 0.5, 1 - h * 0.5, w - 2, h - 2, cutX, cutY);
    ctx.fillStyle = down ? 'rgba(255, 245, 217, 0.16)' : 'rgba(255, 245, 217, 0.1)';
    ctx.fill();
  }

  const fontSize = Math.min(34, Math.max(24, Math.floor((w - 36) / (label.length + 0.6))));
  ctx.font = '700 ' + fontSize + 'px ' + font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = variant === 'gold' ? '#631e09' : WEB_PALETTE.gilt;
  ctx.fillText(label, 0, 1);
  ctx.restore();
}

/**
 * 「化龙」结算页（对齐网页版 #overlay-victory + src/ui/victory.css）：
 * 无黑框面板，祥云托底 + 「第 8 阶 · 神龙」双菱金线 + 书法「化龙」+ 朱红「神龙通关」印章 +
 * 渐隐双栏数据（秒表/小鱼）+ 奖杯最佳纪录与红底「新纪录」徽章 + 金/绛双八角按钮。
 * 演出 4.5–5.5s 合帧阶段淡入内容（按钮隐藏不可点），result 阶段亮出双按钮。
 */
export function drawVictoryOverlay(
  ctx,
  font,
  layout,
  { phase, mergeProgress, seconds, eaten, bestSeconds, isNewRecord, restartState, continueState }
) {
  if (phase !== 'merging' && phase !== 'result') return;
  const alpha = phase === 'result' ? 1 : Math.max(0, Math.min(1, mergeProgress));
  if (alpha <= 0.01) return;

  const { cx, vicCard: area, vic, vicRestartBtn, vicContinueBtn } = layout;
  const rollT = phase === 'result' ? 1 : Math.max(0, Math.min(1, (mergeProgress - 0.26) / 0.58));
  const rolledEaten = rollT >= 1 ? eaten : Math.round(eaten * (1 - Math.pow(1 - rollT, 3)));

  ctx.save();
  ctx.globalAlpha = alpha;

  // 1. 底部绛紫云海压暗与祥云贴图（.vic-clouds）
  const cloudTop = area.y - 104;
  const scrim = getVicCloudScrim();
  if (scrim) {
    ctx.drawImage(scrim, -360, cloudTop, 1440, 1960 - cloudTop);
  }
  if (vicCloudsImg && vicCloudsImg.width > 0) {
    const cloudW = 920;
    const cloudH = Math.round(cloudW * (288 / 720));
    ctx.save();
    ctx.globalAlpha = alpha * 0.88;
    ctx.drawImage(vicCloudsImg, cx - cloudW * 0.5, cloudTop + 16, cloudW, cloudH);
    ctx.restore();
  }

  // 2. 上半区柔和四角星芒（.vic-sparks，避开下半区文字）
  const star = getVicStarCanvas();
  if (star) {
    const stars = [
      [cx - 260, area.y - 260, 74, 0.85],
      [cx + 280, area.y - 170, 56, 0.72],
      [cx - 210, area.y - 450, 38, 0.6],
      [cx + 230, area.y - 490, 44, 0.65],
    ];
    for (let i = 0; i < stars.length; i++) {
      const [sx, sy, sz, sa] = stars[i];
      ctx.save();
      ctx.globalAlpha = alpha * sa;
      ctx.drawImage(star, sx - sz * 0.5, sy - sz * 0.5, sz, sz);
      ctx.restore();
    }
  }

  // 3. 开放式排版结果内容（.vic-results）
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.save();
  ctx.translate(cx, area.y);
  ctx.scale(vic.scale, vic.scale);
  ctx.translate(-cx, -area.y);
  const y = area.y;

  // 3a. 第 8 阶 · 神龙 + 双菱渐隐金线
  const rankText = '第 8 阶 · 神龙';
  ctx.font = '700 ' + vic.captionSize + 'px ' + font;
  ctx.fillStyle = WEB_PALETTE.gilt;
  ctx.fillText(rankText, cx, y + 26);
  const rankHalf = ctx.measureText(rankText).width * 0.5 + 16;
  const rule = getVicRuleCanvas();
  if (rule) {
    const rLen = Math.max(60, Math.min(130, (area.w - rankHalf * 2) * 0.5 - 6));
    const rH = 16;
    ctx.drawImage(rule, cx - rankHalf - rLen, y + 26 - rH * 0.5, rLen, rH);
    ctx.save();
    ctx.translate(cx + rankHalf + rLen, y + 26);
    ctx.scale(-1, 1);
    ctx.drawImage(rule, 0, -rH * 0.5, rLen, rH);
    ctx.restore();
  }

  // 3b. 书法「化龙」+ 右上倾斜朱红印章「神龙通关」
  const titleW = Math.min(350, area.w * 0.62);
  const titleH = titleW * (204 / 414);
  const titleY = y + 48;
  if (vicTitleImg && vicTitleImg.width > 0) {
    ctx.drawImage(vicTitleImg, cx - titleW * 0.5, titleY, titleW, titleH);
  } else {
    ctx.font = '700 96px ' + font;
    ctx.lineJoin = 'round';
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(145, 53, 17, 0.92)';
    ctx.strokeText('化龙', cx, titleY + titleH * 0.54);
    ctx.fillStyle = '#ffe9b0';
    ctx.fillText('化龙', cx, titleY + titleH * 0.5);
  }

  // 朱红印章「神龙通关」（倾斜 7°，双细金边）
  const sealS = Math.round(titleH * 0.39);
  const sealCx = cx + titleW * 0.5 + sealS * 0.14;
  const sealCy = titleY + sealS * 0.62;
  ctx.save();
  ctx.translate(sealCx, sealCy);
  ctx.rotate((7 * Math.PI) / 180);
  roundRectPath(ctx, -sealS * 0.5, -sealS * 0.5, sealS, sealS, 8);
  ctx.fillStyle = '#ab1719';
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = '#ffb970';
  ctx.stroke();
  roundRectPath(ctx, -sealS * 0.5 + 4, -sealS * 0.5 + 4, sealS - 8, sealS - 8, 5);
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = '#ffb970';
  ctx.stroke();
  const sFont = Math.max(14, Math.round(sealS * 0.34));
  ctx.font = '700 ' + sFont + 'px ' + font;
  ctx.fillStyle = '#ffe4a4';
  ctx.fillText('神龙', 0, -sFont * 0.52);
  ctx.fillText('通关', 0, sFont * 0.56);
  ctx.restore();

  // 3c. 题词：始于一尾蝌蚪，今已龙腾九天
  const subY = titleY + titleH + 22;
  ctx.fillStyle = '#fff0ca';
  ctx.font = '500 ' + vic.subSize + 'px ' + font;
  ctx.fillText('始于一尾蝌蚪，今已龙腾九天', cx, subY);

  // 3d. 双栏数据带（.vic-stats：无框，渐隐暗底 + 上下金线 + 中竖分割）
  const bandY = subY + 34;
  const bandH = 128;
  const band = getVicBandCanvas();
  if (band) {
    ctx.drawImage(band, area.x, bandY, area.w, bandH);
  }
  ctx.beginPath();
  ctx.moveTo(cx, bandY + 18);
  ctx.lineTo(cx, bandY + bandH - 18);
  ctx.strokeStyle = 'rgba(255, 195, 104, 0.36)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  const colW = area.w * 0.5;
  const iconSz = 26;
  const dtY = bandY + 36;
  const ddY = bandY + 86;

  ctx.font = '500 ' + vic.labelSize + 'px ' + font;
  ctx.fillStyle = WEB_PALETTE.gilt;

  const leftCx = area.x + colW * 0.5;
  const timeLabelW = ctx.measureText('通关用时').width;
  drawStopwatchIcon(ctx, leftCx - timeLabelW * 0.5 - iconSz * 0.45, dtY, iconSz);
  ctx.fillText('通关用时', leftCx + iconSz * 0.42, dtY + 1);

  const rightCx = area.x + colW * 1.5;
  const eatLabelW = ctx.measureText('吞噬数量').width;
  drawFishStatIcon(ctx, rightCx - eatLabelW * 0.5 - iconSz * 0.45, dtY, iconSz);
  ctx.fillText('吞噬数量', rightCx + iconSz * 0.42, dtY + 1);

  ctx.fillStyle = '#fff2d2';
  ctx.font = '700 ' + vic.valueSize + 'px ' + font;
  ctx.fillText(formatTime(seconds), leftCx, ddY);
  ctx.fillText(String(rolledEaten), rightCx, ddY);

  // 3e. 最佳纪录行（.vic-record：奖杯 + 最快纪录 + 红底「新纪录」徽章）
  const recY = bandY + bandH + 34;
  const recTimeStr = formatTime(bestSeconds !== null && bestSeconds >= 0 ? bestSeconds : seconds);
  const recPrefix = '最快纪录 ' + recTimeStr;
  ctx.font = '600 ' + vic.recordSize + 'px ' + font;
  const recPrefixW = ctx.measureText(recPrefix).width;
  const badgeFont = Math.max(17, Math.round(vic.recordSize * 0.82));
  const badgeW = isNewRecord ? Math.ceil(estimateTextWidth('新纪录', badgeFont)) + 22 : 0;
  const badgeH = badgeFont + 10;
  const badgeGap = isNewRecord ? 12 : 0;
  const totalRecW = iconSz + 8 + recPrefixW + badgeGap + badgeW;
  const recStartX = cx - totalRecW * 0.5;

  drawTrophyIcon(ctx, recStartX + iconSz * 0.5, recY, iconSz);
  ctx.textAlign = 'left';
  ctx.fillStyle = WEB_PALETTE.gilt;
  ctx.fillText(recPrefix, recStartX + iconSz + 8, recY + 1);

  if (isNewRecord) {
    const bx = recStartX + iconSz + 8 + recPrefixW + badgeGap;
    const by = recY - badgeH * 0.5;
    roundRectPath(ctx, bx, by, badgeW, badgeH, 6);
    ctx.fillStyle = '#b31e18';
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = '#ec8f45';
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.font = '700 ' + badgeFont + 'px ' + font;
    ctx.fillStyle = '#ffebaa';
    ctx.fillText('新纪录', bx + badgeW * 0.5, recY + 1);
  }
  ctx.restore();

  // 4. 仅在 result 阶段显示并启用双八角按钮（合帧阶段隐藏，对齐网页版 victory.css）
  if (phase === 'result') {
    drawVictoryButton(ctx, font, vicRestartBtn, vic.btnFaceH, '再来一局', 'gold', restartState);
    drawVictoryButton(ctx, font, vicContinueBtn, vic.btnFaceH, '继续遨游', 'crimson', continueState);
  }

  ctx.restore();
}

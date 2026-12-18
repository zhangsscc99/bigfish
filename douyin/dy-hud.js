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

// ---------------- 离屏烘焙缓存（零每帧渐变） ----------------
let xpStripCanvas = null;
let goDimCanvas = null;
let goPillCache = new Map();
let vicBtnCache = new Map();
let vicBandCanvas = null;
let vicRuleCanvas = null;
let vicStarCanvas = null;
let vicCloudScrim = null;

function getXpStrip() {
  if (xpStripCanvas || typeof document === 'undefined') return xpStripCanvas;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 16;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, '#87dfd6');
  grad.addColorStop(1, '#ffcf80');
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
function drawWebHeart(ctx, cx, cy, size, alive) {
  const s = size * 0.5;
  ctx.save();
  ctx.translate(cx, cy);
  if (!alive) {
    ctx.globalAlpha *= 0.34;
    ctx.scale(0.84, 0.84);
  }
  ctx.beginPath();
  ctx.moveTo(0, s * 0.84);
  ctx.bezierCurveTo(-s * 1.12, s * 0.16, -s * 1.12, -s * 0.82, -s * 0.44, -s * 0.82);
  ctx.bezierCurveTo(-s * 0.14, -s * 0.82, 0, -s * 0.52, 0, -s * 0.4);
  ctx.bezierCurveTo(0, -s * 0.52, s * 0.14, -s * 0.82, s * 0.44, -s * 0.82);
  ctx.bezierCurveTo(s * 1.12, -s * 0.82, s * 1.12, s * 0.16, 0, s * 0.84);
  ctx.closePath();

  if (alive) {
    ctx.fillStyle = '#ff7373';
    ctx.fill();
    ctx.strokeStyle = '#ffd2b8';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    // 网页版 .life-glint 左侧弧光高光
    ctx.beginPath();
    ctx.moveTo(-s * 0.46, -s * 0.38);
    ctx.quadraticCurveTo(-s * 0.62, -s * 0.25, -s * 0.58, -s * 0.04);
    ctx.strokeStyle = 'rgba(255, 245, 217, 0.85)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255, 245, 217, 0.08)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 245, 217, 0.55)';
    ctx.lineWidth = 1.8;
    if (typeof ctx.setLineDash === 'function') ctx.setLineDash([4, 3]);
    ctx.stroke();
    if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);
  }
  ctx.restore();
}

function drawGlassMuteIcon(ctx, cx, cy, r, muted, state) {
  const down = state === 'pressed';
  const hover = state === 'hover';
  const disabled = state === 'disabled';

  ctx.save();
  ctx.translate(cx, cy + (down ? 1.5 : 0));
  if (down) ctx.scale(0.92, 0.92);
  if (disabled) ctx.globalAlpha *= 0.5;

  // 网页版 .icon-btn：通透玻璃圆圈
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = down
    ? 'rgba(135, 223, 214, 0.24)'
    : hover
      ? 'rgba(135, 223, 214, 0.16)'
      : muted
        ? 'rgba(255, 107, 107, 0.14)'
        : 'rgba(255, 255, 255, 0.07)';
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = muted ? 'rgba(255, 132, 132, 0.5)' : 'rgba(135, 223, 214, 0.34)';
  ctx.stroke();

  // 喇叭矢量图标
  const s = r / 26;
  ctx.scale(s, s);
  ctx.fillStyle = muted ? '#ff9a9a' : '#fff5d9';
  ctx.strokeStyle = muted ? '#ff9a9a' : '#fff5d9';
  ctx.lineWidth = 2.6;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-12, -4.5);
  ctx.lineTo(-6.5, -4.5);
  ctx.lineTo(0, -10.5);
  ctx.lineTo(0, 10.5);
  ctx.lineTo(-6.5, 4.5);
  ctx.lineTo(-12, 4.5);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  if (muted) {
    ctx.moveTo(5, -5);
    ctx.lineTo(13, 5);
    ctx.moveTo(5, 5);
    ctx.lineTo(13, -5);
  } else {
    for (const rr of [7, 12]) {
      ctx.moveTo(1 + rr * Math.cos(0.68), -rr * Math.sin(0.68));
      ctx.arc(1, 0, rr, -0.68, 0.68);
    }
  }
  ctx.stroke();
  ctx.restore();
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
 * 顶部 HUD（对齐网页版 index.html + src/style.css 移动端双行深海毛玻璃栏）
 */
export function drawPlayHud(ctx, font, layout, hudState, muted, hurtPulse, muteState) {
  const { hudRect, hud } = layout;
  const { player, stats, survivedSeconds, mode } = hudState;

  ctx.save();

  // 1. 网页版 .hud 深海半透明圆角底栏
  roundRectPath(ctx, hudRect.x, hudRect.y, hudRect.w, hudRect.h, 28);
  ctx.fillStyle = WEB_PALETTE.hudBg;
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = WEB_PALETTE.hudBorder;
  ctx.stroke();

  const left = hudRect.x + hud.pad;
  const right = hudRect.x + hudRect.w - hud.pad;
  ctx.textBaseline = 'middle';

  // 2. 第一行左侧：「第 N 阶」(青碧) + 「阶名」(象牙白粗体)
  ctx.textAlign = 'left';
  const stageNumText = '第 ' + player.stage + ' 阶';
  ctx.font = '500 ' + hud.stageNumSize + 'px ' + font;
  ctx.fillStyle = WEB_PALETTE.jade;
  ctx.fillText(stageNumText, left, hud.row1Y + 1);
  const numW = ctx.measureText(stageNumText).width;

  ctx.font = '700 ' + hud.stageNameSize + 'px ' + font;
  ctx.fillStyle = WEB_PALETTE.ivory;
  const nameX = left + numW + hud.stageGap;
  ctx.fillText(player.name, nameX, hud.row1Y);
  const nameW = ctx.measureText(player.name).width;

  // 3. 第一行中左：生命心形胶囊（.hud-lives），受击时抖动+亮红边框
  const shakeX = hurtPulse > 0 ? Math.sin(hurtPulse * Math.PI * 5) * 6 : 0;
  const heartScale = hurtPulse > 0 ? 1 + Math.sin(hurtPulse * Math.PI * 3) * 0.1 : 1;
  const pillX = nameX + nameW + 12 + shakeX;
  const pillY = hud.row1Y - hud.heartsPillH * 0.5;
  roundRectPath(ctx, pillX, pillY, hud.heartsPillW, hud.heartsPillH, hud.heartsPillH * 0.5);
  ctx.fillStyle = hurtPulse > 0 ? 'rgba(255, 107, 107, 0.24)' : 'rgba(255, 107, 107, 0.09)';
  ctx.fill();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = hurtPulse > 0 ? 'rgba(255, 107, 107, 0.75)' : 'rgba(255, 132, 132, 0.28)';
  ctx.stroke();

  const firstHeartX = pillX + hud.pillPadX + hud.heartSize * 0.5;
  for (let i = 0; i < player.maxLives; i++) {
    drawWebHeart(ctx, firstHeartX + i * hud.heartStep, hud.row1Y, hud.heartSize * heartScale, i < player.lives);
  }

  // 4. 第一行右侧：「吞 N」 + 「00:00」 + 圆形玻璃静音按钮
  drawGlassMuteIcon(ctx, hud.muteIcon.cx, hud.muteIcon.cy, hud.muteIcon.r, muted, muteState);

  ctx.textAlign = 'right';
  ctx.font = '500 ' + hud.statSize + 'px ' + font;
  ctx.fillStyle = 'rgba(255, 245, 217, 0.78)';
  const timeRight = hud.muteIcon.cx - hud.muteIcon.r - hud.muteGap;
  const timeText = formatTime(survivedSeconds);
  ctx.fillText(timeText, timeRight, hud.row1Y + 1);
  const timeW = ctx.measureText(timeText).width;
  ctx.fillText('吞 ' + stats.eatenCount, timeRight - timeW - hud.statGap, hud.row1Y + 1);

  // 5. 第二行：玉青→暖金经验进度条 + 数值（或终阶「神龙腾海 · 自由遨游」）
  const finalStage = mode === 'freeroam' || player.stage >= MAX_STAGE;
  const pct = !finalStage && player.xpToNext ? Math.max(0, Math.min(1, player.xp / player.xpToNext)) : 1;
  const barW = finalStage ? hud.roamBarW : hud.barW;
  const trackR = hud.barH * 0.5;

  roundRectPath(ctx, left, hud.barY, barW, hud.barH, trackR);
  ctx.fillStyle = 'rgba(255, 245, 217, 0.12)';
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(135, 223, 214, 0.22)';
  ctx.stroke();

  if (pct > 0.002) {
    const fw = Math.max(hud.barH, barW * pct);
    const strip = getXpStrip();
    if (strip) {
      // 无 ctx.clip() 的三段式圆头渐变填充：左圆帽 + 中段按比例取色 + 右圆帽
      const capDst = Math.min(trackR, fw * 0.5);
      const capSrc = 8;
      const midDst = Math.max(0, fw - capDst * 2);
      const fracEnd = Math.max(capSrc + 1, Math.min(256 - capSrc, Math.round(pct * 256)));
      ctx.drawImage(strip, 0, 0, capSrc, 16, left, hud.barY, capDst, hud.barH);
      if (midDst > 0.5) {
        ctx.drawImage(strip, capSrc, 0, Math.max(1, fracEnd - capSrc), 16, left + capDst, hud.barY, midDst, hud.barH);
      }
      ctx.drawImage(strip, 256 - capSrc, 0, capSrc, 16, left + fw - capDst, hud.barY, capDst, hud.barH);
    } else {
      roundRectPath(ctx, left, hud.barY, fw, hud.barH, trackR);
      ctx.fillStyle = WEB_PALETTE.jade;
      ctx.fill();
    }
  }

  ctx.textAlign = 'right';
  if (finalStage) {
    ctx.font = '600 ' + hud.roamSize + 'px ' + font;
    ctx.fillStyle = 'rgba(255, 245, 217, 0.86)';
    ctx.fillText('神龙腾海 · 自由遨游', right, hud.row2Y);
  } else {
    ctx.font = '500 ' + hud.xpSize + 'px ' + font;
    ctx.fillStyle = 'rgba(255, 245, 217, 0.8)';
    ctx.fillText(Math.floor(player.xp) + ' / ' + player.xpToNext, right, hud.row2Y);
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

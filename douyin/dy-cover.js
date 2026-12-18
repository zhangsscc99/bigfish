// 封面/标题页公共渲染模块（Feed 场景与详情页首屏共用），对齐网页版 index.html + src/ui/cover.css 竖屏构图：
// 顶部红金主标题「神龙：吞噬进化」+ 副题「一尾蝌蚪 · 八阶化龙」
// 中部化龙主视觉（深红霞光底 + 祥云 + 星轨环 + 羽化神龙日轮 + 上升金芒）
// 底部八阶进化链（蝌蚪→…→神龙）+ 主操作按钮（Feed 朱红「点击“进入详情”吞噬试玩」/ 详情金色「开始游戏」）+ 提示文案

import { estimateTextWidth, fitSize, minHit, roundRectPath, setFitFont } from './dy-panels.js';

export const COVER_SUBTITLE = '一尾蝌蚪 · 八阶化龙';
export const COVER_START_CTA = '开始游戏';
export const COVER_HINT = '拖动虚拟摇杆 · 吞噬同阶或低阶生物';
export const COVER_STAGE_LABELS = ['蝌蚪', '青蛙', '金鱼', '鲨鱼', '鲸鱼', '鲲', '鹏', '神龙'];
// 与网页版 cover.css 一致的八阶标签列宽权重（对齐 evolution.png 图标中心）
const CHAIN_WEIGHTS = [116, 138, 144, 152, 162, 178, 186, 204];
const CHAIN_WEIGHT_SUM = 1280;

let coverImg = null;
let maskedDragonCanvas = null;
let titleImg = null;
let chainImg = null;
let cloudsImg = null;
let orbitImg = null;
let startBtnImg = null;
let skyCanvas = null;
let assetsStarted = false;

function bakeSkyCanvas() {
  if (skyCanvas || typeof document === 'undefined') return skyCanvas;
  const c = document.createElement('canvas');
  c.width = 360;
  c.height = 780;
  const g = c.getContext('2d');

  // 网页版 cover.css 背景：深绛紫红底 + 顶部朱红晕 + 中央琥珀烈焰光晕
  const base = g.createLinearGradient(0, 0, 0, 780);
  base.addColorStop(0, '#230913');
  base.addColorStop(0.68, '#310c15');
  base.addColorStop(1, '#180814');
  g.fillStyle = base;
  g.fillRect(0, 0, 360, 780);

  g.save();
  g.translate(180, 70);
  g.scale(1.0, 0.98);
  const topGlow = g.createRadialGradient(0, 0, 0, 0, 0, 216);
  topGlow.addColorStop(0, '#81161d');
  topGlow.addColorStop(1, 'rgba(129, 22, 29, 0)');
  g.fillStyle = topGlow;
  g.fillRect(-240, -240, 480, 480);
  g.restore();

  g.save();
  g.translate(180, 390);
  g.scale(1.0, 1.04);
  const midGlow = g.createRadialGradient(0, 0, 0, 0, 0, 250);
  midGlow.addColorStop(0, '#f58e2d');
  midGlow.addColorStop(0.58, '#8f2112');
  midGlow.addColorStop(1, 'rgba(143, 33, 18, 0)');
  g.fillStyle = midGlow;
  g.fillRect(-280, -280, 560, 560);
  g.restore();

  skyCanvas = c;
  return skyCanvas;
}

function bakeMaskedDragon(img) {
  if (!img || !img.width || !img.height || typeof document === 'undefined') return null;
  // 截取顶部 1500/1920 区域（完整神龙 + 日轮），按 cover.css 水平+椭圆双层柔和羽化
  const srcW = img.width;
  const srcH = Math.round(img.height * (1500 / 1920));
  const c = document.createElement('canvas');
  c.width = srcW;
  c.height = srcH;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0, srcW, srcH, 0, 0, srcW, srcH);

  // 水平左右渐隐
  g.globalCompositeOperation = 'destination-in';
  const hMask = g.createLinearGradient(0, 0, srcW, 0);
  hMask.addColorStop(0, 'rgba(0,0,0,0)');
  hMask.addColorStop(0.16, 'rgba(0,0,0,1)');
  hMask.addColorStop(0.84, 'rgba(0,0,0,1)');
  hMask.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = hMask;
  g.fillRect(0, 0, srcW, srcH);

  // 上下边缘柔和椭圆羽化，完美融入深绛红底色
  g.save();
  g.translate(srcW * 0.5, srcH * 0.48);
  g.scale(1.0, 1.24);
  const rMask = g.createRadialGradient(0, 0, srcW * 0.34, 0, 0, srcW * 0.54);
  rMask.addColorStop(0, 'rgba(0,0,0,1)');
  rMask.addColorStop(0.76, 'rgba(0,0,0,0.96)');
  rMask.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = rMask;
  g.fillRect(-srcW, -srcH, srcW * 2, srcH * 2);
  g.restore();

  g.globalCompositeOperation = 'source-over';
  return c;
}

export function ensureDetailCoverAssets(onLoad) {
  if (assetsStarted || typeof Image === 'undefined') return;
  assetsStarted = true;
  bakeSkyCanvas();

  const load = (src, assign) => {
    const img = new Image();
    img.onload = () => {
      assign(img);
      onLoad?.();
    };
    img.src = src;
  };

  load('assets/cover/ascension.jpg', (img) => {
    coverImg = img;
    maskedDragonCanvas = bakeMaskedDragon(img);
  });
  load('assets/cover/title.png', (img) => {
    titleImg = img;
  });
  load('assets/cover/evolution.png', (img) => {
    chainImg = img;
  });
  load('assets/cover/clouds.png', (img) => {
    cloudsImg = img;
    cloudsCanvas = bakeFadedClouds(img);
  });
  load('assets/cover/orbit.png', (img) => {
    orbitImg = img;
  });
  load('detail/assets/cover/start-btn.png', (img) => {
    startBtnImg = img;
  });
}

let cloudsCanvas = null;

function bakeFadedClouds(img) {
  if (!img || !img.width || !img.height || typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  // 对齐 cover.css line 28: mask-image: linear-gradient(black, transparent 79%)
  g.globalCompositeOperation = 'destination-in';
  const m = g.createLinearGradient(0, 0, 0, c.height);
  m.addColorStop(0, 'rgba(0,0,0,1)');
  m.addColorStop(0.28, 'rgba(0,0,0,0.92)');
  m.addColorStop(0.79, 'rgba(0,0,0,0)');
  m.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = m;
  g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'source-over';
  return c;
}

let wingCanvas = null;

function getWingCanvas() {
  if (wingCanvas || typeof document === 'undefined') return wingCanvas;
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 24;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 12, 160, 12);
  grad.addColorStop(0, 'rgba(255, 226, 152, 0)');
  grad.addColorStop(1, '#ffe298');
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(0, 10.2);
  g.lineTo(134, 8.6);
  g.lineTo(147, 1);
  g.lineTo(160, 12);
  g.lineTo(147, 23);
  g.lineTo(134, 15.4);
  g.lineTo(0, 13.8);
  g.closePath();
  g.fill();
  wingCanvas = c;
  return wingCanvas;
}

// 网页版副题两侧金色尖菱渐隐横饰（cover.css span::before/after，离屏烘焙零每帧渐变）
function drawSubtitleWings(ctx, cx, y, gapHalf, len) {
  const sprite = getWingCanvas();
  if (!sprite) return;
  const h = 14;
  // 左侧：外端透明 → 内端金菱指向文字
  ctx.drawImage(sprite, cx - gapHalf - len, y - h * 0.5, len, h);
  // 右侧：水平镜像
  ctx.save();
  ctx.translate(cx + gapHalf + len, y);
  ctx.scale(-1, 1);
  ctx.drawImage(sprite, 0, -h * 0.5, len, h);
  ctx.restore();
}

export function computeCoverLayout(box, designPerCss = 1) {
  const w = box.right - box.left;
  const h = box.bottom - box.top;
  const cx = (box.left + box.right) * 0.5;
  const hit = minHit(designPerCss);
  const css = (px) => Math.ceil(px * designPerCss);

  // 1. 底部操作提示文案
  const hintSize = fitSize(COVER_HINT, Math.max(25, css(12.5)), w - 20, 18);
  const hintH = Math.max(30, Math.round(hintSize * 1.35));
  const hintRect = {
    x: box.left + 8,
    y: box.bottom - hintH - 6,
    w: w - 16,
    h: hintH,
  };
  const hintY = hintRect.y + hintRect.h * 0.5;

  // 2. 金色「开始游戏」按钮（热区 >= 88x88 CSS px，视觉面严格按 4.2:1 居中）
  const btnW = Math.max(hit, Math.min(500, w - 24));
  const btnFaceW = Math.min(btnW, 496);
  const btnFaceH = Math.min(hit, Math.max(92, Math.round(btnFaceW / 4.2)));
  const startBtn = {
    x: cx - btnW * 0.5,
    y: hintRect.y - 4 - hit,
    w: btnW,
    h: hit,
  };
  const startFace = {
    x: cx - btnFaceW * 0.5,
    y: startBtn.y + (startBtn.h - btnFaceH) * 0.5,
    w: btnFaceW,
    h: btnFaceH,
  };

  // 3. 八阶进化链条 + 标签（无黑底卡片，与网页版 cover-evolution 一致）
  const chainW = Math.min(590, w - 10);
  const chainImgH = Math.round(chainW / 10);
  const minColW = chainW * (CHAIN_WEIGHTS[0] / CHAIN_WEIGHT_SUM);
  const chainLabelSize = Math.max(19, Math.min(Math.max(24, css(11.5)), Math.floor((minColW - 2) / 2)));
  const chainGap = 6;
  const chainH = chainImgH + chainGap + chainLabelSize;
  const chainRect = {
    x: cx - chainW * 0.5,
    y: startBtn.y - chainH - 2,
    w: chainW,
    h: chainH,
  };

  // 4. 顶部主标题字标（4:1）+ 副题「一尾蝌蚪 · 八阶化龙」
  const titleTop = box.top + 6;
  const titleW = Math.max(260, Math.min(w - 12, 600));
  const titleH = titleW / 4;
  const titleRect = {
    x: cx - titleW * 0.5,
    y: titleTop,
    w: titleW,
    h: titleH,
  };

  const subSize = fitSize(COVER_SUBTITLE, Math.max(27, css(13)), w - 140, 19);
  const subH = Math.max(36, Math.round(subSize * 1.4));
  const subRect = {
    x: box.left + 8,
    y: titleRect.y + titleRect.h + 6,
    w: w - 16,
    h: subH,
  };
  const subY = subRect.y + subRect.h * 0.5;

  // 5. 中部化龙主视觉区域（1080/1500 = 0.72 比例，完整展现神龙与日轮）
  const midTop = subRect.y + subRect.h - 10;
  const midBottom = chainRect.y + 8;
  const midH = Math.max(200, midBottom - midTop);
  const dragonH = Math.min(midH * 1.06, 720 * 1.28);
  const dragonW = dragonH * (1080 / 1500);
  const dragonRect = {
    x: cx - dragonW * 0.5,
    y: midTop + (midH - dragonH) * 0.48,
    w: dragonW,
    h: dragonH,
  };

  return {
    cx,
    w,
    h,
    hit,
    titleRect,
    subRect,
    subY,
    subSize,
    dragonRect,
    chainRect,
    chainImgH,
    chainLabelSize,
    startBtn,
    startFace,
    hintRect,
    hintY,
    hintSize,
  };
}

function drawStartButton(ctx, font, face, state) {
  const down = state === 'pressed';
  const hover = state === 'hover';
  const zoom = down ? 0.97 : 1;

  ctx.save();
  ctx.translate(face.x + face.w * 0.5, face.y + face.h * 0.5 + (down ? 3 : 0));
  ctx.scale(zoom, zoom);

  if (startBtnImg && startBtnImg.width > 0) {
    ctx.drawImage(startBtnImg, -face.w * 0.5, -face.h * 0.5, face.w, face.h);
  } else {
    // 贴图解码前兜底金色圆角胶囊
    roundRectPath(ctx, -face.w * 0.5, -face.h * 0.5, face.w, face.h, face.h * 0.45);
    ctx.fillStyle = '#ffcf6b';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#fff0a4';
    ctx.stroke();
  }

  if (hover || down) {
    ctx.globalAlpha = down ? 0.22 : 0.14;
    roundRectPath(ctx, -face.w * 0.44, -face.h * 0.42, face.w * 0.88, face.h * 0.84, face.h * 0.35);
    ctx.fillStyle = '#fff8cf';
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // 文字：对齐 cover.css #btn-start（#681805 粗体 + 底部 #fff6bb 浅金高光）
  const textSize = Math.round(Math.min(46, Math.max(30, face.h * 0.43)));
  ctx.font = '700 ' + textSize + 'px ' + font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const textY = -face.h * 0.025;
  ctx.fillStyle = '#fff6bb';
  ctx.fillText(COVER_START_CTA, 0, textY + 2);
  ctx.fillStyle = '#681805';
  ctx.fillText(COVER_START_CTA, 0, textY);
  ctx.restore();
}

export function drawCoverBackdrop(ctx, app, coverLayout, time) {
  const cw = app.canvas.width;
  const ch = app.canvas.height;
  const font = app.font;
  const L = coverLayout;

  // 1. 全画布深绛霞光背景（网页版 cover.css 同款，绝不留黑边）
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const sky = bakeSkyCanvas();
  if (sky) {
    ctx.drawImage(sky, 0, 0, cw, ch);
  } else {
    ctx.fillStyle = '#230913';
    ctx.fillRect(0, 0, cw, ch);
  }

  // 2. 祥云装饰（左右对称贴边，底部柔和渐隐，匹配 cover.css ::before / ::after）
  const cloudSrc = cloudsCanvas || cloudsImg;
  if (cloudSrc && cloudSrc.width > 0) {
    const cloudW = Math.min(cw * 0.53, ch * 0.3);
    const cloudH = cloudW * (420 / 400);
    ctx.save();
    ctx.globalAlpha = 0.8;
    ctx.drawImage(cloudSrc, 0, ch * 0.57, cloudW, cloudH);
    ctx.translate(cw, ch * 0.54);
    ctx.scale(-1, 1);
    ctx.drawImage(cloudSrc, 0, 0, cloudW, cloudH);
    ctx.restore();
  }

  // 切换到 720×1560 设计空间绘制星轨、神龙主视觉、标题与安全区内 UI
  app.applyDesignTransform(ctx);

  // 3. 星轨光环（cover-scene::before，柔和呼吸透明度）
  const dr = L.dragonRect;
  const sunCy = dr.y + dr.h * 0.45;
  if (orbitImg && orbitImg.width > 0) {
    const orbitSize = dr.w * 1.44;
    const aura = 0.66 + 0.3 * (0.5 + 0.5 * Math.sin(time * 1.25));
    ctx.save();
    ctx.globalAlpha = aura;
    ctx.drawImage(orbitImg, L.cx - orbitSize * 0.5, sunCy - orbitSize * 0.5, orbitSize, orbitSize);
    ctx.restore();
  }

  // 4. 化龙主视觉（柔和上下呼吸起伏 + 羽化边缘）
  const riseOffset = Math.sin(time * 1.3) * (dr.h * 0.0065);
  if (maskedDragonCanvas) {
    ctx.drawImage(maskedDragonCanvas, dr.x, dr.y + riseOffset, dr.w, dr.h);
  } else if (coverImg && coverImg.width > 0) {
    const srcH = Math.round(coverImg.height * (1500 / 1920));
    ctx.drawImage(coverImg, 0, 0, coverImg.width, srcH, dr.x, dr.y + riseOffset, dr.w, dr.h);
  }

  // 5. 飘浮金色火星（单次 batch fill，零每帧渐变）
  ctx.fillStyle = 'rgba(255, 219, 119, 0.55)';
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const px = 40 + ((Math.sin(i * 19.7 + 1.3) * 0.5 + 0.5) * 640);
    const py = 260 + ((1 - ((time * 0.06 + i * 0.063) % 1)) * 960);
    const pr = 2.2 + (i % 3) * 1.2;
    ctx.moveTo(px + pr, py);
    ctx.arc(px, py, pr, 0, Math.PI * 2);
  }
  ctx.fill();

  // 6. 顶部主标题「神龙：吞噬进化」与副题「一尾蝌蚪 · 八阶化龙」
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const tr = L.titleRect;
  if (titleImg && titleImg.width > 0) {
    ctx.drawImage(titleImg, tr.x, tr.y, tr.w, tr.h);
  } else {
    ctx.font = '700 ' + Math.floor(tr.w / 8.5) + 'px ' + font;
    ctx.fillStyle = '#53080a';
    ctx.fillText(app.title, L.cx + 2, tr.y + tr.h * 0.5 + 4, tr.w);
    ctx.fillStyle = '#ffdc8c';
    ctx.fillText(app.title, L.cx, tr.y + tr.h * 0.5, tr.w);
  }

  setFitFont(ctx, COVER_SUBTITLE, '700', L.subSize, L.subRect.w - 110, font, 18);
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(83, 8, 10, 0.9)';
  ctx.strokeText(COVER_SUBTITLE, L.cx, L.subY);
  ctx.fillStyle = '#ffdc8c';
  ctx.fillText(COVER_SUBTITLE, L.cx, L.subY);
  const subHalf = ctx.measureText(COVER_SUBTITLE).width * 0.5 + 16;
  const wingLen = Math.max(36, Math.min(82, (L.subRect.w - subHalf * 2) * 0.5 - 6));
  drawSubtitleWings(ctx, L.cx, L.subY, subHalf, wingLen);

  // 7. 八阶进化链条 + 名称（完全对齐网页版 cover-evolution + cover-labels）
  const cr = L.chainRect;
  if (chainImg && chainImg.width > 0) {
    ctx.drawImage(chainImg, cr.x, cr.y, cr.w, L.chainImgH);
  }
  const labelY = cr.y + cr.h - L.chainLabelSize * 0.5;
  let accum = 0;
  for (let i = 0; i < 8; i++) {
    const colW = cr.w * (CHAIN_WEIGHTS[i] / CHAIN_WEIGHT_SUM);
    const colCx = cr.x + accum + colW * 0.5;
    accum += colW;
    const isDragon = i === 7;
    ctx.font = (isDragon ? '700 ' : '500 ') + L.chainLabelSize + 'px ' + font;
    ctx.fillStyle = isDragon ? '#fff1a0' : '#ffd69e';
    ctx.fillText(COVER_STAGE_LABELS[i], colCx, labelY);
  }

  // 8. 底部操作提示
  setFitFont(ctx, COVER_HINT, '500', L.hintSize, L.hintRect.w, font, 18);
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(51, 4, 18, 0.85)';
  ctx.strokeText(COVER_HINT, L.cx, L.hintY);
  ctx.fillStyle = '#ffebbd';
  ctx.fillText(COVER_HINT, L.cx, L.hintY);
}

export function drawDetailCover(ctx, app, coverLayout, time, startBtnState) {
  drawCoverBackdrop(ctx, app, coverLayout, time);
  drawStartButton(ctx, app.font, coverLayout.startFace, startBtnState);
}

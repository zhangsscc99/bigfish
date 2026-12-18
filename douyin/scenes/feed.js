// Feed 场景（独立文件，严格遵循 container.md Feed 规范）：
// - 竖屏全画布铺满：神龙化龙封面视觉 + 实时游动海洋生物，首帧即满画面无黑屏占位
// - 仅支持独立单击：禁止拖动、滑动、长按、双击/连击计数；可点区 >= 88x88
// - 无业务弹窗、无 Toast、无二级面板、无自绘「进入详情」按钮（由平台主按钮进详情）
// - Feed 内单点吞噬获得的阶数与吞噬数通过共享 dy-session.js 无缝衔接至详情页
//
// 版式（自上而下，全部在 app.box 内）：字标 → 副题细金线 → 神龙主视觉留白 →
// 「墨玉谍·进化卡」（当前阶 + 已吞 / 经验条 / 细分隔线 / 八阶进化链航道）→ 试玩胶囊按钮 → 平台主按钮。
// 展示框统一走 dy-panels.js（墨玉谍）；按钮走 dy-buttons.js（保持原样）。

import {
  UI,
  drawPanel,
  drawProgress,
  drawGlow,
  drawHairRule,
  estimateTextWidth as estimateWidth,
  fitSize,
  insideRect,
  roundRectPath,
  scrimStrip,
  setFitFont,
} from '../dy-panels.js';
import { drawButton, minHit } from '../dy-buttons.js';
import { getStageConfig } from '../shared/config/stages.js';

const TAP_SLOP = 22;
const TAP_TIME = 750;
const MAX_RIPPLES = 8;
export const STAGE_LABELS = ['蝌蚪', '青蛙', '金鱼', '鲨鱼', '鲸鱼', '鲲', '鹏', '神龙'];
export const FEED_SUBTITLE = '一尾蝌蚪 · 八阶化龙';
export const FEED_CTA = '轻点吞噬试玩';
// evolution.png（960 × 96）里每只生物的不含箭头的源矩形
const CHAIN_SRC = [[5, 66], [103, 71], [207, 75], [316, 80], [429, 88], [551, 100], [686, 103], [824, 133]];
const CHAIN_SRC_Y = 8;
const CHAIN_SRC_H = 80;

let coverImg = null;
let chainImg = null;
let titleImg = null;
let assetsStarted = false;

function ensureFeedImages(onLoad) {
  if (assetsStarted) return;
  assetsStarted = true;

  const c = new Image();
  c.onload = () => {
    coverImg = c;
    onLoad?.();
  };
  c.src = 'assets/cover/ascension.jpg';

  const title = new Image();
  title.onload = () => {
    titleImg = title;
    onLoad?.();
  };
  title.src = 'assets/cover/title.png';

  const e = new Image();
  e.onload = () => {
    chainImg = e;
    onLoad?.();
  };
  e.src = 'assets/cover/evolution.png';
}

// 状态行最长的可能文案，用来定字号（Node 与浏览器一致）。
export const STATUS_WORST = { stage: '第8阶 神龙', eaten: '已吞 999', xp: '经验 3600/3600' };

export function computeFeedLayout(box, designPerCss) {
  const w = box.right - box.left;
  const h = box.bottom - box.top;
  const cx = (box.left + box.right) / 2;
  const k = Math.min(1, w / 600);
  const hit = minHit(designPerCss);
  const margin = 16;
  // 字号同时满足设计稿基准与最小 CSS 像素（窄屏 Feed 画布更矮，设计单位折算更小）
  const css = px => Math.ceil(px * designPerCss);

  // 试玩按钮：热区贴近安全区底边，视觉胶囊在热区内居中。
  const btnW = Math.max(hit, Math.min(440, w - margin * 2));
  const tapBtn = { x: cx - btnW / 2, y: box.bottom - hit - 4, w: btnW, h: hit };

  // 墨玉谍·进化卡
  const cardW = Math.min(600, w - margin * 2);
  const pad = cardW >= 480 ? 24 : 18;
  const innerW = cardW - pad * 2;
  const nodeW = innerW / 8;
  const iconH = Math.round(Math.min(58, nodeW * 0.8));
  const labelSize = Math.max(19, Math.min(Math.max(24, css(11)), Math.floor((nodeW - 6) / 2)));
  const headH = 68; // 两行叠排：小字「第N阶」+ 大字阶名
  const barH = 12;
  const gapHeadBar = 12;
  const gapSection = 28; // 状态区与进化链之间（中间画细金线）
  const labelGap = 8;
  const padTop = 20;
  const padBottom = 20;
  const cardH = padTop + headH + gapHeadBar + barH + gapSection + iconH + labelGap + labelSize + padBottom;
  const card = { x: cx - cardW / 2, y: tapBtn.y - 14 - cardH, w: cardW, h: cardH };

  const iconD = 46; // 当前阶小头像圆
  const eatenSize = Math.min(38, fitSize('999', Math.max(UI.size.title, css(15)), innerW * 0.2, 22));
  const eatenLabelSize = Math.max(UI.size.caption, css(11.5));
  const eatenW = Math.ceil(Math.max(
    estimateWidth(STATUS_WORST.eaten, eatenSize),
    estimateWidth('已吞', eatenLabelSize) + estimateWidth('999', eatenSize) + 6
  ));
  const stageMaxW = innerW - iconD - 14 - eatenW - 16;
  const stageSize = Math.min(40, fitSize(STATUS_WORST.stage, Math.max(UI.size.title, css(15)), stageMaxW, 22));
  const capStageSize = Math.max(21, css(11));
  const xpSize = fitSize(STATUS_WORST.xp, Math.max(UI.size.caption, css(11.5)), innerW * 0.36, 18);
  const xpW = Math.ceil(estimateWidth(STATUS_WORST.xp, xpSize));

  const statusRect = { x: card.x + pad, y: card.y + padTop, w: innerW, h: headH + gapHeadBar + barH };
  const headCy = statusRect.y + headH / 2;
  const barRect = { x: statusRect.x, y: statusRect.y + headH + gapHeadBar, w: innerW - xpW - 14, h: barH };
  const dividerY = statusRect.y + statusRect.h + gapSection / 2;
  const chainRect = {
    x: card.x + pad,
    y: statusRect.y + statusRect.h + gapSection,
    w: innerW,
    h: iconH + labelGap + labelSize,
  };

  // 字标 + 副题：放在卡片上方留白的上部，给中央神龙留出呼吸空间。
  const titleTop = box.top + 8;
  const subH = 44;
  const room = card.y - titleTop - 120; // 至少给主视觉留 120 设计单位
  const titleW = Math.max(240, Math.min(w - 24, 620, (room - subH - 14) * 4));
  const titleH = titleW / 4;
  const titleY = titleTop + titleH / 2;
  const subY = titleTop + titleH + 10 + subH / 2;
  const subSize = fitSize(FEED_SUBTITLE, Math.max(UI.size.label, css(12)), w - 160, 20);
  const subW = Math.min(w - 24, Math.ceil(estimateWidth(FEED_SUBTITLE, subSize)) + 64);
  const subRect = { x: cx - subW / 2, y: subY - subH / 2, w: subW, h: subH };

  return {
    w, h, cx, k, hit,
    titleY, titleW, titleH,
    titleRect: { x: cx - titleW / 2, y: titleY - titleH / 2, w: titleW, h: titleH },
    subY, subRect, subSize,
    card, pad, statusRect, headCy, iconD, stageSize, stageMaxW, capStageSize, eatenSize, eatenLabelSize, eatenW, barRect, xpSize, xpW,
    dividerY, chainRect, nodeW, iconH, labelSize,
    statusY: headCy,
    tapBtn,
  };
}

export function createScene() {
  let app = null;
  let press = null;
  let ripples = [];
  let lastGain = 0;
  let hovered = false;
  let time = 0;
  let cachedBox = null;
  let cachedLayout = null;

  function computeLayout() {
    if (cachedBox !== app.box) {
      cachedBox = app.box;
      cachedLayout = computeFeedLayout(app.box, app.designPerCss);
    }
    return cachedLayout;
  }

  function pushRipple(x, y) {
    if (ripples.length >= MAX_RIPPLES) ripples.shift();
    ripples.push({ x, y, t: 0 });
  }

  return {
    mount(hostApp) {
      app = hostApp;
      press = null;
      ripples.length = 0;
      lastGain = 0;
      hovered = false;
      cachedBox = null;
      cachedLayout = null;
      ensureFeedImages(() => app?.invalidate());
      app.session.preloadMainSprites();
    },

    unmount() {
      press = null;
      ripples.length = 0;
      lastGain = 0;
      hovered = false;
      cachedBox = null;
      cachedLayout = null;
      app = null;
    },

    onLayout() {
      ripples.length = 0;
      hovered = false;
      press = null;
      cachedBox = null;
      cachedLayout = null;
    },

    cancelPress() {
      ripples.length = 0;
      hovered = false;
      press = null;
    },

    update(dt) {
      time += dt;
      if (press && performance.now() - press.started > TAP_TIME) press.moved = true;
      for (let i = ripples.length - 1; i >= 0; i--) {
        ripples[i].t += dt;
        if (ripples[i].t >= 0.55) ripples.splice(i, 1);
      }
      // Gently animate live Stage 1-3 creatures only while in title preview mode
      if (app && app.session.sim.mode === 'title') {
        app.session.sim.step(dt, { x: 0, y: 0, active: false });
      }
      return true;
    },

    // Feed 严格只认独立单击：滑动/拖拽/长按立即取消，不抢占宿主上下翻页手势
    onPointer(type, p, e) {
      if (!app || !app.box) return;
      const layout = computeLayout();
      hovered = type === 'pointermove' && !press && insideRect(p, layout.tapBtn);
      if (type === 'pointerdown') {
        if (!press || e.timeStamp - press.time > TAP_TIME) {
          if (insideRect(p, layout.tapBtn)) {
            press = {
              id: e.pointerId,
              x: e.clientX,
              y: e.clientY,
              time: e.timeStamp,
              started: performance.now(),
              moved: false,
              rect: layout.tapBtn,
            };
            app.invalidate();
          }
        }
        return;
      }
      if (!press || e.pointerId !== press.id) return;

      if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) > TAP_SLOP) {
        press.moved = true;
        app.invalidate();
      }

      if (
        type === 'pointerup' &&
        !press.moved &&
        e.timeStamp - press.time <= TAP_TIME &&
        insideRect(p, press.rect)
      ) {
        lastGain = app.session.feedSingleTapChomp(app.cssW, app.cssH);
        pushRipple(press.rect.x + press.rect.w * 0.5, press.rect.y + press.rect.h * 0.5);
        app.vibrate();
      }

      if (type === 'pointerup' || type === 'pointercancel') {
        press = null;
        app.invalidate();
      }
    },

    render(ctx) {
      if (!app) return;
      const cw = app.canvas.width;
      const ch = app.canvas.height;
      const sim = app.session.sim;

      // 1. 全画布铺满：优先渲染高清竖版神龙化龙主视觉；未解码前先渲染深海实时画布（绝不黑屏）
      if (coverImg && coverImg.width > 0 && coverImg.height > 0) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        const scale = Math.max(cw / coverImg.width, ch / coverImg.height);
        const dw = coverImg.width * scale;
        const dh = coverImg.height * scale;
        ctx.drawImage(coverImg, (cw - dw) * 0.5, (ch - dh) * 0.5, dw, dh);

        // 柔和飘动金色星火（轻量化批量单次 fill，不建每帧渐变）
        ctx.fillStyle = 'rgba(255, 207, 128, 0.32)';
        ctx.beginPath();
        for (let i = 0; i < 12; i++) {
          const px = ((Math.sin(i * 19.7 + 1.3) * 0.5 + 0.5) * 0.88 + 0.06) * cw;
          const py = ((1 - ((time * 0.065 + i * 0.077) % 1)) * 0.92 + 0.04) * ch;
          const pr = (1.6 + (i % 3) * 1.0) * app.dpr;
          ctx.moveTo(px + pr, py);
          ctx.arc(px, py, pr, 0, Math.PI * 2);
        }
        ctx.fill();
      } else {
        app.renderer.render(sim);
      }

      if (!app.box) return;
      const L = computeLayout();
      const { cx, card, pad, chainRect, tapBtn } = L;
      const font = app.font;
      const stage = sim.player.stage;
      const pCfg = getStageConfig(stage);

      app.applyDesignTransform(ctx);

      // 2. 底部暗场：从进化卡上方 220 单位起渐暗到底，让卡片、按钮与平台入口落在安静的底色上
      const y0 = card.y - 220;
      const strip = scrimStrip(0.74);
      ctx.drawImage(strip, -400, y0, 1600, card.y + card.h * 0.6 - y0);
      ctx.fillStyle = 'rgba(6, 4, 8, 0.74)';
      ctx.fillRect(-400, card.y + card.h * 0.6 - 1, 1600, 2400);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // 3. 字标与副题（副题：居中小字 + 两侧渐隐细金线与端头小菱，不再用胶囊底框）
      if (titleImg) {
        ctx.drawImage(titleImg, cx - L.titleW / 2, L.titleY - L.titleH / 2, L.titleW, L.titleH);
      } else {
        ctx.font = '700 ' + Math.floor(L.titleW / 8.5) + 'px ' + font;
        ctx.fillStyle = '#3e130c';
        ctx.fillText(app.title, cx + 2, L.titleY + 4, L.titleW);
        ctx.fillStyle = '#ffebae';
        ctx.fillText(app.title, cx, L.titleY, L.titleW);
      }
      setFitFont(ctx, FEED_SUBTITLE, '600', L.subSize, L.subRect.w - 120, font, 18);
      ctx.lineJoin = 'round';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(10, 6, 8, 0.72)';
      ctx.strokeText(FEED_SUBTITLE, cx, L.subY);
      ctx.fillStyle = UI.goldHi;
      ctx.fillText(FEED_SUBTITLE, cx, L.subY);
      const subHalf = ctx.measureText(FEED_SUBTITLE).width / 2 + 18;
      drawHairRule(ctx, cx, L.subY, subHalf, Math.max(28, Math.min(64, (L.subRect.w - subHalf * 2) / 2 - 8)));

      // 4. 墨玉谍·进化卡
      drawPanel(ctx, card.x, card.y, card.w, card.h, UI.panelR, 'card');

      // 4a. 当前阶：圆形头像（背光）+ 叠排「第N阶」小字 / 阶名大字；右侧「已吞」小字 / 数值
      const sx = L.statusRect.x;
      const cy = L.headCy;
      const r = L.iconD / 2;
      drawGlow(ctx, sx + r, cy, r * 2.1, 'gold');
      ctx.beginPath();
      ctx.arc(sx + r, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(9, 20, 26, 0.88)';
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = 'rgba(243, 201, 115, 0.78)';
      ctx.stroke();
      const drawInfo = app.session.sprites.getFrameDrawInfo(pCfg.slug, sim.player.animFrame);
      if (drawInfo && drawInfo.image) {
        const s = L.iconD * 0.84;
        ctx.drawImage(drawInfo.image, drawInfo.sx, drawInfo.sy, drawInfo.sw, drawInfo.sh, sx + r - s / 2, cy - s / 2, s, s);
      } else if (chainImg) {
        const [srcX, srcW] = CHAIN_SRC[stage - 1];
        const s = L.iconD * 0.78;
        const dh = s * (CHAIN_SRC_H / srcW);
        ctx.drawImage(chainImg, srcX, CHAIN_SRC_Y, srcW, CHAIN_SRC_H, sx + r - s / 2, cy - dh / 2, s, dh);
      }

      const textX = sx + L.iconD + 14;
      ctx.textAlign = 'left';
      ctx.font = '500 ' + L.capStageSize + 'px ' + font;
      ctx.fillStyle = UI.caption;
      const capStage = '第' + stage + '阶';
      ctx.fillText(capStage, textX, cy - L.stageSize * 0.52);
      setFitFont(ctx, capStage + ' ' + pCfg.name, '700', L.stageSize, L.stageMaxW, font, 20);
      ctx.fillStyle = UI.gold;
      ctx.fillText(pCfg.name, textX, cy + L.stageSize * 0.34);

      ctx.textAlign = 'right';
      const right = sx + L.statusRect.w;
      const eatenNum = String(sim.stats.eatenCount);
      ctx.font = '700 ' + L.eatenSize + 'px ' + font;
      ctx.fillStyle = UI.cream;
      ctx.fillText(eatenNum, right, cy + L.eatenSize * 0.34);
      ctx.font = '500 ' + L.eatenLabelSize + 'px ' + font;
      ctx.fillStyle = UI.caption;
      ctx.fillText('已吞', right, cy - L.eatenSize * 0.5);

      // 4b. 经验条 + 数值
      const xpNeed = pCfg.xpToNext || 1;
      const xp = Math.floor(sim.player.xp);
      const b = L.barRect;
      drawProgress(ctx, b.x, b.y, b.w, b.h, pCfg.xpToNext ? xp / xpNeed : 1, 'gold');
      ctx.textAlign = 'right';
      ctx.font = '600 ' + L.xpSize + 'px ' + font;
      const xpText = pCfg.xpToNext ? xp + '/' + xpNeed : '圆满';
      ctx.fillStyle = UI.cream;
      ctx.fillText(xpText, right, b.y + b.h / 2 + 1);
      ctx.fillStyle = UI.caption;
      ctx.fillText('经验 ', right - ctx.measureText(xpText).width, b.y + b.h / 2 + 1);

      // 4c. 分隔细金线（正中一枚小菱）
      ctx.beginPath();
      ctx.moveTo(sx, L.dividerY);
      ctx.lineTo(cx - 10, L.dividerY);
      ctx.moveTo(cx + 10, L.dividerY);
      ctx.lineTo(right, L.dividerY);
      ctx.lineWidth = 1;
      ctx.strokeStyle = UI.hairline;
      ctx.stroke();
      ctx.fillStyle = 'rgba(243, 201, 115, 0.7)';
      ctx.beginPath();
      ctx.moveTo(cx - 5, L.dividerY);
      ctx.lineTo(cx, L.dividerY - 4);
      ctx.lineTo(cx + 5, L.dividerY);
      ctx.lineTo(cx, L.dividerY + 4);
      ctx.closePath();
      ctx.fill();

      // 4d. 八阶进化链：一条「航道」细金线贯穿图标，已走过的一段点亮；当前阶带柔光与菱标
      const nodeW = L.nodeW;
      const iconH = L.iconH;
      const lineY = chainRect.y + iconH * 0.56;
      const x0 = chainRect.x + nodeW * 0.5;
      const x1 = chainRect.x + nodeW * 7.5;
      const curX = x0 + nodeW * (stage - 1);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x0, lineY);
      ctx.lineTo(x1, lineY);
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(243, 201, 115, 0.2)';
      ctx.stroke();
      if (stage > 1) {
        ctx.beginPath();
        ctx.moveTo(x0, lineY);
        ctx.lineTo(curX, lineY);
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = 'rgba(238, 176, 78, 0.85)';
        ctx.stroke();
      }
      drawGlow(ctx, curX, lineY - iconH * 0.06, Math.max(30, nodeW * 0.62), 'gold');
      if (chainImg && chainImg.width > 0) {
        for (let i = 0; i < 8; i++) {
          const [srcX, srcW] = CHAIN_SRC[i];
          const maxW = nodeW - 4;
          const scale = Math.min(maxW / srcW, iconH / CHAIN_SRC_H);
          const dw = srcW * scale;
          const dh = CHAIN_SRC_H * scale;
          const nx = chainRect.x + nodeW * (i + 0.5);
          ctx.globalAlpha = i + 1 <= stage ? 1 : 0.42;
          ctx.drawImage(chainImg, srcX, CHAIN_SRC_Y, srcW, CHAIN_SRC_H, nx - dw / 2, chainRect.y + (iconH - dh) / 2, dw, dh);
        }
        ctx.globalAlpha = 1;
      }
      ctx.font = '600 ' + L.labelSize + 'px ' + font;
      const labelY = chainRect.y + chainRect.h - L.labelSize / 2;
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i + 1 === stage ? UI.gold : i + 1 < stage ? UI.cream : 'rgba(255, 245, 223, 0.5)';
        ctx.fillText(STAGE_LABELS[i], chainRect.x + nodeW * (i + 0.5), labelY);
      }
      // 当前阶名下方的小菱标
      ctx.fillStyle = UI.gold;
      ctx.beginPath();
      const dy = labelY + L.labelSize * 0.62;
      ctx.moveTo(curX - 5, dy);
      ctx.lineTo(curX, dy - 4);
      ctx.lineTo(curX + 5, dy);
      ctx.lineTo(curX, dy + 4);
      ctx.closePath();
      ctx.fill();

      // 5. 单击波纹反馈（围绕胶囊视觉面）
      for (let i = 0; i < ripples.length; i++) {
        const rp = ripples[i];
        const progress = Math.min(1, rp.t / 0.55);
        const fw = Math.min(tapBtn.w, 460);
        ctx.strokeStyle = 'rgba(255, 220, 150, ' + (0.7 * (1 - progress)).toFixed(2) + ')';
        ctx.lineWidth = 3 * (1 - progress) + 1;
        roundRectPath(ctx, rp.x - fw / 2 - progress * 14, rp.y - 48 - progress * 14, fw + progress * 28, 96 + progress * 28, 48 + progress * 14);
        ctx.stroke();
      }

      // 6. 只有平台主按钮负责进详情；这枚胶囊按钮原地喂鱼。
      // 部分宿主在同一帧送达按下和抬起，保留一个短暂的按下回显。
      const recent = ripples[ripples.length - 1];
      const down = (press && !press.moved) || (recent && recent.t < 0.15);
      const state = down ? 'pressed' : hovered ? 'hover' : 'normal';
      drawButton(ctx, font, tapBtn, FEED_CTA, 'fish', 'vermilion', state);

      if (recent) {
        ctx.globalAlpha = Math.min(1, (0.55 - recent.t) * 6);
        const text = '+' + lastGain + ' 经验';
        const y = card.y - 34 - recent.t * 56;
        ctx.font = '700 32px ' + font;
        ctx.lineWidth = 5;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(40, 14, 6, 0.85)';
        ctx.strokeText(text, cx, y);
        ctx.fillStyle = UI.goldHi;
        ctx.fillText(text, cx, y);
        ctx.globalAlpha = 1;
      }
      void pad;
    },
  };
}

import {
  UI,
  drawHairRule,
  drawPanel,
  drawProgress,
  drawGlow,
  estimateTextWidth,
  fitSize,
  minHit,
  roundRectPath,
  setFitFont,
} from './dy-panels.js';
import { drawButton } from './dy-buttons.js';
import { MAX_STAGE, getStageConfig } from './shared/config/stages.js';

export { roundRectPath };

export function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0');
}

function drawHeart(ctx, cx, cy, size, alive) {
  const s = size * 0.5;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  ctx.moveTo(0, s * 0.82);
  ctx.bezierCurveTo(-s * 1.15, s * 0.15, -s * 1.12, -s * 0.82, -s * 0.44, -s * 0.82);
  ctx.bezierCurveTo(-s * 0.14, -s * 0.82, 0, -s * 0.54, 0, -s * 0.42);
  ctx.bezierCurveTo(0, -s * 0.54, s * 0.14, -s * 0.82, s * 0.44, -s * 0.82);
  ctx.bezierCurveTo(s * 1.12, -s * 0.82, s * 1.15, s * 0.15, 0, s * 0.82);
  ctx.closePath();
  if (alive) {
    ctx.fillStyle = '#ff6a5c';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 226, 214, 0.75)';
  } else {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 150, 140, 0.4)';
  }
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
}

// 每个文字位最长的可能文案；布局按它们估宽定字号，测试据此断言不溢出。
export const HUD_WORST = {
  stage: '第8阶 神龙',
  next: '下一阶 神龙',
  stats: '吞 999 · 99:59',
  xp: '3600/3600',
  roam: '神龙腾海 · 自由遨游',
  goCaption: '三条命耗尽 · 止步深海',
  goTitle: '被神龙吞噬',
  goStat: '第8阶 神龙',
  vicCaption: '第 8 阶 · 神龙',
  vicSub: '始于一尾蝌蚪，今已龙腾九天',
  vicRecord: '最快纪录 99:59 · 新纪录',
  vicValue: '999 只',
};

export function computeDetailLayout(box, designPerCss = 1) {
  const hit = minHit(designPerCss);
  const w = box.right - box.left;
  const h = box.bottom - box.top;
  const cx = (box.left + box.right) * 0.5;
  const css = px => Math.ceil(px * designPerCss);
  const caption = Math.max(UI.size.caption, css(11.5));

  // ---- 顶部 HUD：左侧信息面板与右侧静音键同高同顶，三行：当前阶+命数 / 经验条 / 下一阶+吞噬计时
  const muteBtn = { x: box.right - hit, y: box.top, w: hit, h: hit };
  const hudRect = { x: box.left, y: box.top, w: Math.max(200, muteBtn.x - 12 - box.left), h: hit };
  const hudPad = 20;
  const innerW = hudRect.w - hudPad * 2;
  const heartSize = 28;
  const heartStep = 36;
  const heartsW = heartStep * 2 + heartSize;
  const hud = {
    pad: hudPad,
    innerW,
    heartSize,
    heartStep,
    heartsW,
    row1: hudRect.y + hudRect.h * 0.27,
    barY: hudRect.y + hudRect.h * 0.54 - 6,
    barH: 12,
    row3: hudRect.y + hudRect.h * 0.8,
    stageSize: fitSize(HUD_WORST.stage, Math.max(32, css(15)), innerW - heartsW - 14, 22),
    captionSize: Math.min(
      fitSize(HUD_WORST.next, caption, innerW * 0.44, 17),
      fitSize(HUD_WORST.stats, caption, innerW * 0.54, 17)
    ),
  };
  hud.xpSize = fitSize(HUD_WORST.xp, Math.max(22, css(11)), innerW * 0.34, 17);
  hud.xpW = Math.ceil(estimateTextWidth(HUD_WORST.xp, hud.xpSize));
  hud.barW = innerW - hud.xpW - 12;
  hud.roamSize = fitSize(HUD_WORST.roam, caption, innerW * 0.5, 16);

  // ---- 失败结算卡（按钮在卡内底部）
  const goCardW = Math.min(560, w - 32);
  const goBtnW = Math.max(hit, Math.min(380, goCardW - 64));
  const goNaturalH = 318 + hit + 20;
  const goCardH = Math.min(goNaturalH, h - 24);
  const goCard = { x: cx - goCardW * 0.5, y: box.top + (h - goCardH) * 0.45, w: goCardW, h: goCardH };
  const goRestartBtn = { x: cx - goBtnW / 2, y: goCard.y + goCard.h - hit - 20, w: goBtnW, h: hit };
  const goContentScale = Math.min(1, (goRestartBtn.y - goCard.y - 8) / 310);
  const goStatW = (goCardW - 56 - 2 * 12) / 3;
  const go = {
    contentScale: goContentScale,
    statW: goStatW,
    captionSize: fitSize(HUD_WORST.goCaption, 26, goCardW - 64, 18),
    titleSize: fitSize(HUD_WORST.goTitle, 46, goCardW - 64, 28),
    statLabelSize: fitSize('存活时间', Math.max(22, css(11)), goStatW - 20, 16),
    statValueSize: fitSize(HUD_WORST.goStat, 30, goStatW - 20, 18),
  };

  // ---- 化龙结算：底部一张结算卡 + 两枚按钮，神龙头部与日轮留在画面上半部不被遮挡
  const gap = 20;
  const total = Math.min(540, w - 24);
  const stacked = total < hit * 2 + gap;
  const btnW = stacked ? Math.min(w, Math.max(hit, 340)) : (total - gap) / 2;
  const btnY = box.bottom - hit - 6;
  const vicRestartBtn = {
    x: stacked ? cx - btnW / 2 : cx - total / 2,
    y: stacked ? btnY - hit - gap : btnY,
    w: btnW,
    h: hit,
  };
  const vicContinueBtn = { x: stacked ? cx - btnW / 2 : cx + gap / 2, y: btnY, w: btnW, h: hit };
  const vicW = Math.min(560, w - 24);
  const vicNaturalH = 396;
  const vicBottom = vicRestartBtn.y - 8;
  const vicScale = Math.min(1, (vicBottom - box.top - 8) / vicNaturalH);
  const vicH = vicNaturalH * vicScale;
  const vicCard = { x: cx - vicW / 2, y: vicBottom - vicH, w: vicW, h: vicH };
  const vic = {
    scale: vicScale,
    captionSize: fitSize(HUD_WORST.vicCaption, Math.max(24, css(11.5)), vicW - 200, 18),
    subSize: fitSize(HUD_WORST.vicSub, 27, vicW - 56, 18),
    valueSize: fitSize(HUD_WORST.vicValue, 46, vicW / 2 - 40, 26),
    recordSize: fitSize(HUD_WORST.vicRecord, Math.max(25, css(12)), vicW - 56, 18),
    labelSize: Math.max(UI.size.caption, css(11.5)),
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
 * 顶部 HUD（墨玉谍）：第一行「第N阶 名称」+ 三命；第二行经验条 + 数值；第三行「下一阶 X」+「吞 N · 计时」。
 */
export function drawPlayHud(ctx, font, layout, hudState, muted, hurtPulse, muteState) {
  const { hudRect, muteBtn, hud } = layout;
  const { player, stats, survivedSeconds, mode } = hudState;

  ctx.save();
  drawPanel(ctx, hudRect.x, hudRect.y, hudRect.w, hudRect.h, UI.panelR, 'hud');
  const left = hudRect.x + hud.pad;
  const right = hudRect.x + hudRect.w - hud.pad;
  ctx.textBaseline = 'middle';

  // 行 1：当前阶（主信息，金色）
  ctx.textAlign = 'left';
  const stageNo = '第' + player.stage + '阶 ';
  setFitFont(ctx, stageNo + player.name, '700', hud.stageSize, hud.innerW - hud.heartsW - 14, font, 20);
  ctx.fillStyle = UI.creamDim;
  ctx.fillText(stageNo, left, hud.row1);
  ctx.fillStyle = UI.gold;
  ctx.fillText(player.name, left + ctx.measureText(stageNo).width, hud.row1);

  const heartScale = hurtPulse > 0 ? 1 + Math.sin(hurtPulse * Math.PI * 3) * 0.16 : 1;
  const heartX0 = right - hud.heartSize / 2 - hud.heartStep * (player.maxLives - 1);
  for (let i = 0; i < player.maxLives; i++) {
    drawHeart(ctx, heartX0 + i * hud.heartStep, hud.row1, hud.heartSize * heartScale, i < player.lives);
  }

  // 行 2：经验条
  const finalStage = mode === 'freeroam' || player.stage >= MAX_STAGE;
  const pct = !finalStage && player.xpToNext ? player.xp / player.xpToNext : 1;
  if (finalStage) {
    drawProgress(ctx, left, hud.barY, hud.innerW, hud.barH, 1, 'gold');
  } else {
    drawProgress(ctx, left, hud.barY, hud.barW, hud.barH, pct, 'gold');
    ctx.textAlign = 'right';
    ctx.font = '600 ' + hud.xpSize + 'px ' + font;
    ctx.fillStyle = UI.cream;
    ctx.fillText(Math.floor(player.xp) + '/' + player.xpToNext, right, hud.barY + hud.barH / 2 + 1);
  }

  // 行 3：下一阶（左）与吞噬 · 计时（右），次要信息用浅灰
  ctx.font = '500 ' + hud.captionSize + 'px ' + font;
  ctx.textAlign = 'left';
  if (finalStage) {
    ctx.fillStyle = UI.gold;
    ctx.font = '600 ' + hud.roamSize + 'px ' + font;
    ctx.fillText('神龙腾海 · 自由遨游', left, hud.row3);
    ctx.font = '500 ' + hud.captionSize + 'px ' + font;
  } else {
    ctx.fillStyle = UI.caption;
    ctx.fillText('下一阶 ', left, hud.row3);
    const lw = ctx.measureText('下一阶 ').width;
    ctx.fillStyle = UI.teal;
    ctx.fillText(getStageConfig(player.stage + 1).name, left + lw, hud.row3);
  }
  ctx.textAlign = 'right';
  ctx.fillStyle = UI.caption;
  ctx.fillText('吞 ' + stats.eatenCount + ' · ' + formatTime(survivedSeconds), right, hud.row3);

  drawButton(ctx, font, muteBtn, '', muted ? 'muted' : 'sound', muted ? 'vermilion' : 'jade', muteState);
  ctx.restore();
}

/**
 * 三条命耗尽结算卡：红色细说明 → 大标题 → 三格数据 → 卡内主按钮。
 */
export function drawGameOverOverlay(ctx, font, layout, hudState, restartState) {
  const { cx, goCard, goRestartBtn, go } = layout;
  const { player, stats, survivedSeconds } = hudState;

  ctx.save();
  drawPanel(ctx, goCard.x, goCard.y, goCard.w, goCard.h, 32, 'go');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.save();
  ctx.translate(cx, goCard.y);
  ctx.scale(go.contentScale, go.contentScale);
  ctx.translate(-cx, -goCard.y);
  ctx.fillStyle = UI.danger;
  ctx.font = '600 ' + go.captionSize + 'px ' + font;
  ctx.fillText('三条命耗尽 · 止步深海', cx, goCard.y + 58);

  ctx.fillStyle = UI.cream;
  ctx.font = '700 ' + go.titleSize + 'px ' + font;
  ctx.fillText('被' + (stats.killedByName || '高阶生物') + '吞噬', cx, goCard.y + 122, goCard.w - 64);

  const statGap = 12;
  const statH = 118;
  const statY = goCard.y + 178;
  const items = [
    ['达到阶段', '第' + player.stage + '阶 ' + player.name],
    ['存活时间', formatTime(survivedSeconds)],
    ['吞噬数量', stats.eatenCount + ' 只'],
  ];
  for (let i = 0; i < items.length; i++) {
    const sx = goCard.x + 28 + i * (go.statW + statGap);
    roundRectPath(ctx, sx, statY, go.statW, statH, 14);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.fill();
    ctx.strokeStyle = UI.hairline;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = UI.caption;
    ctx.font = '500 ' + go.statLabelSize + 'px ' + font;
    ctx.fillText(items[i][0], sx + go.statW / 2, statY + statH * 0.32);
    setFitFont(ctx, items[i][1], '700', go.statValueSize, go.statW - 20, font, 16);
    ctx.fillStyle = UI.cream;
    ctx.fillText(items[i][1], sx + go.statW / 2, statY + statH * 0.68);
  }
  ctx.restore();

  drawButton(ctx, font, goRestartBtn, '重新开始', 'restart', 'vermilion', restartState);
  ctx.restore();
}

/**
 * 「化龙」结算：底部单张结算卡（阶名 → 化龙 → 题词 → 用时/吞噬 → 纪录）+ 主/次两枚按钮。
 * 演出 4.5–5.5s 合帧阶段淡入，只有 result 阶段按钮可点。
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

  const { cx, vicCard: card, vic, vicRestartBtn, vicContinueBtn } = layout;
  const rollT = phase === 'result' ? 1 : Math.max(0, Math.min(1, (mergeProgress - 0.26) / 0.58));
  const rolledEaten = rollT >= 1 ? eaten : Math.round(eaten * (1 - Math.pow(1 - rollT, 3)));

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  drawPanel(ctx, card.x, card.y, card.w, card.h, 32, 'vic');
  ctx.save();
  ctx.translate(cx, card.y);
  ctx.scale(vic.scale, vic.scale);
  ctx.translate(-cx, -card.y);
  const y = card.y;

  drawGlow(ctx, cx, y + 112, 150, 'red');
  ctx.fillStyle = UI.gold;
  ctx.font = '600 ' + vic.captionSize + 'px ' + font;
  ctx.fillText('第 8 阶 · 神龙', cx, y + 42);
  const capHalf = estimateTextWidth('第 8 阶 · 神龙', vic.captionSize) / 2 + 18;
  drawHairRule(ctx, cx, y + 42, capHalf, 64);

  ctx.font = '700 84px ' + font;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(90, 20, 8, 0.9)';
  ctx.strokeText('化龙', cx, y + 114);
  ctx.fillStyle = '#ffe9b0';
  ctx.fillText('化龙', cx, y + 112);

  ctx.fillStyle = UI.creamDim;
  ctx.font = '500 ' + vic.subSize + 'px ' + font;
  ctx.fillText('始于一尾蝌蚪，今已龙腾九天', cx, y + 178);

  ctx.beginPath();
  ctx.moveTo(card.x + 28, y + 214);
  ctx.lineTo(card.x + card.w - 28, y + 214);
  ctx.moveTo(cx, y + 236);
  ctx.lineTo(cx, y + 324);
  ctx.strokeStyle = UI.hairline;
  ctx.lineWidth = 1;
  ctx.stroke();

  const colW = card.w / 2;
  ctx.fillStyle = UI.caption;
  ctx.font = '500 ' + vic.labelSize + 'px ' + font;
  ctx.fillText('通关用时', card.x + colW * 0.5, y + 252);
  ctx.fillText('吞噬数量', card.x + colW * 1.5, y + 252);
  ctx.fillStyle = UI.cream;
  ctx.font = '700 ' + vic.valueSize + 'px ' + font;
  ctx.fillText(formatTime(seconds), card.x + colW * 0.5, y + 302);
  ctx.fillText(String(rolledEaten) + ' 只', card.x + colW * 1.5, y + 302);

  const recStr =
    bestSeconds !== null && bestSeconds >= 0
      ? '最快纪录 ' + formatTime(bestSeconds) + (isNewRecord ? ' · 新纪录' : '')
      : '本局纪录 ' + formatTime(seconds);
  ctx.fillStyle = isNewRecord ? UI.gold : UI.teal;
  ctx.font = '600 ' + vic.recordSize + 'px ' + font;
  ctx.fillText(recStr, cx, y + 360);
  ctx.restore();

  const enabled = phase === 'result';
  drawButton(ctx, font, vicRestartBtn, '再来一局', 'restart', 'vermilion', enabled ? restartState : 'disabled');
  drawButton(ctx, font, vicContinueBtn, '继续遨游', 'wave', 'sea', enabled ? continueState : 'disabled');
  ctx.restore();
}

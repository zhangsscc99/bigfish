import { drawButton, minHit } from './dy-buttons.js';
import { MAX_STAGE, getStageConfig } from './shared/config/stages.js';

export function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0');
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
    ctx.fillStyle = '#ff6b6b';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 232, 224, 0.72)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 130, 130, 0.36)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }
  ctx.restore();
}

export function computeDetailLayout(box, designPerCss = 1) {
  const hit = minHit(designPerCss);
  const w = box.right - box.left;
  const h = box.bottom - box.top;
  const cx = (box.left + box.right) * 0.5;

  const muteBtn = { x: box.right - hit, y: box.top, w: hit, h: hit };
  const hudRect = {
    x: box.left,
    y: box.top + Math.max(0, (hit - 136) / 2),
    w: w - hit,
    h: 136,
  };

  const goCardW = Math.min(580, w - 24);
  const goCardH = Math.min(580, h - 12);
  const goCard = {
    x: cx - goCardW * 0.5,
    y: box.top + (h - goCardH) * 0.48,
    w: goCardW,
    h: goCardH,
  };
  const goBtnW = Math.max(hit, Math.min(380, goCardW - 54));
  const goRestartBtn = {
    x: cx - goBtnW / 2,
    y: goCard.y + goCard.h - hit - 12,
    w: goBtnW,
    h: hit,
  };

  // Stack the two actions only if side by side would shrink either target below 88 CSS px.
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
  const vicContinueBtn = {
    x: stacked ? cx - btnW / 2 : cx + gap / 2,
    y: btnY,
    w: btnW,
    h: hit,
  };

  return {
    cx,
    w,
    h,
    hudRect,
    muteBtn,
    goCard,
    goRestartBtn,
    vicRestartBtn,
    vicContinueBtn,
  };
}

/**
 * Draws the in-game top HUD bar (stage, next target, 3 lives, XP bar, eaten count, timer, mute).
 */
export function drawPlayHud(ctx, font, layout, hudState, muted, hurtPulse, muteState) {
  const { hudRect, muteBtn } = layout;
  const { player, stats, survivedSeconds, mode } = hudState;

  ctx.save();
  // Frosted abyssal backing bar
  roundRectPath(ctx, hudRect.x, hudRect.y, hudRect.w, hudRect.h, 24);
  ctx.fillStyle = 'rgba(5, 20, 38, 0.78)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(135, 223, 214, 0.34)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const row1Y = hudRect.y + 40;
  const row2Y = hudRect.y + 96;

  // Stage pill (left)
  const stageText = '第' + player.stage + '阶 ' + player.name;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffcf80';
  ctx.font = '700 32px ' + font;
  ctx.fillText(stageText, hudRect.x + 14, row1Y, hudRect.w * 0.36);

  const nextLabel =
    player.stage < MAX_STAGE && player.xpToNext
      ? '→' + getStageConfig(player.stage + 1).name
      : '终阶';
  ctx.fillStyle = 'rgba(135, 223, 214, 0.88)';
  ctx.font = '600 28px ' + font;
  ctx.fillText(nextLabel, hudRect.x + 22 + hudRect.w * 0.36, row1Y, hudRect.w * 0.22);

  // 3 Lives (vector hearts)
  const heartStep = Math.min(36, hudRect.w * 0.10);
  const heartStartX = muteBtn.x - heartStep * 3;
  const heartScale = hurtPulse > 0 ? 1 + Math.sin(hurtPulse * Math.PI * 3) * 0.16 : 1;
  for (let i = 0; i < player.maxLives; i++) {
    drawHeart(ctx, heartStartX + i * heartStep, row1Y, heartStep * 0.78 * heartScale, i < player.lives);
  }

  drawButton(ctx, font, muteBtn, '', muted ? 'muted' : 'sound', muted ? 'vermilion' : 'jade', muteState);

  const barX = hudRect.x + 14;
  const barW = hudRect.w * 0.45;
  const barH = 26;
  const barY = row2Y - barH * 0.5;
  const pct =
    player.stage < MAX_STAGE && player.xpToNext
      ? Math.max(0, Math.min(1, player.xp / player.xpToNext))
      : 1;

  roundRectPath(ctx, barX, barY, barW, barH, 13);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.fill();

  if (pct > 0.01) {
    const fillW = Math.max(20, barW * pct);
    roundRectPath(ctx, barX, barY, fillW, barH, 13);
    ctx.fillStyle = player.stage >= MAX_STAGE ? '#ffcf80' : '#58cfc4';
    ctx.fill();
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = player.stage === MAX_STAGE ? '#42260d' : '#ffffff';
  ctx.font = '700 22px ' + font;
  const xpLabel =
    mode === 'freeroam' || player.stage >= MAX_STAGE
      ? '神龙腾海 · 自由遨游'
      : Math.floor(player.xp) + ' / ' + player.xpToNext;
  ctx.fillText(xpLabel, barX + barW * 0.5, row2Y + 1, barW - 12);

  // Eaten count & timer
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255, 245, 217, 0.92)';
  ctx.font = '600 28px ' + font;
  ctx.fillText('吞 ' + stats.eatenCount + '   ' + formatTime(survivedSeconds), hudRect.x + hudRect.w - 14, row2Y + 1, hudRect.w - barW - 44);

  ctx.restore();
}

/**
 * Draws the Game Over card purely in Canvas 2D inside `app.box`.
 */
export function drawGameOverOverlay(ctx, font, layout, hudState, restartState) {
  const { cx, goCard, goRestartBtn } = layout;
  const { player, stats, survivedSeconds } = hudState;

  ctx.save();
  roundRectPath(ctx, goCard.x, goCard.y, goCard.w, goCard.h, 32);
  ctx.fillStyle = 'rgba(8, 18, 34, 0.90)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 118, 108, 0.55)';
  ctx.lineWidth = 2.6;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Keep the text and stats above the expanded restart target on short screens.
  const contentScale = Math.min(1, (goRestartBtn.y - goCard.y - 12) / 348);
  ctx.save();
  ctx.translate(cx, goCard.y);
  ctx.scale(contentScale, contentScale);
  ctx.translate(-cx, -goCard.y);
  ctx.fillStyle = '#ff8a80';
  ctx.font = '600 28px ' + font;
  ctx.fillText('三条命耗尽 · 止步深海', cx, goCard.y + 72, goCard.w - 48);

  const killer = stats.killedByName || '高阶生物';
  ctx.fillStyle = '#fff5d9';
  ctx.font = '700 46px ' + font;
  ctx.fillText('被' + killer + '吞噬', cx, goCard.y + 146, goCard.w - 48);

  // 3 stat boxes
  const statGap = 14;
  const statW = (goCard.w - 64 - statGap * 2) / 3;
  const statH = 128;
  const statY = goCard.y + 220;
  const items = [
    ['达到阶段', '第' + player.stage + '阶 ' + player.name],
    ['存活时间', formatTime(survivedSeconds)],
    ['吞噬数量', stats.eatenCount + ' 只'],
  ];

  for (let i = 0; i < items.length; i++) {
    const sx = goCard.x + 32 + i * (statW + statGap);
    roundRectPath(ctx, sx, statY, statW, statH, 18);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(135, 223, 214, 0.24)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = 'rgba(135, 223, 214, 0.82)';
    ctx.font = '500 24px ' + font;
    ctx.fillText(items[i][0], sx + statW * 0.5, statY + statH * 0.33, statW - 14);

    ctx.fillStyle = '#fff5d9';
    ctx.font = '700 30px ' + font;
    ctx.fillText(items[i][1], sx + statW * 0.5, statY + statH * 0.7, statW - 14);
  }

  ctx.restore();
  drawButton(ctx, font, goRestartBtn, '重新开始', 'restart', 'vermilion', restartState);
  ctx.restore();
}

/**
 * Draws the 「化龙」 Victory Settlement UI over the held Shenlong poster
 * (smoothly fades in during 4.5s..5.5s merge, buttons only interactive in 'result' phase).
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

  const { cx, w, vicRestartBtn, vicContinueBtn } = layout;
  const boxTop = layout.hudRect.y;
  const panelW = Math.min(540, w - 24);
  const panelH = 224;
  const panelX = cx - panelW / 2;
  const panelY = vicRestartBtn.y - panelH - 22;

  // Ease-out eaten count roll-up during merge (matching web hud.js)
  const rollT = phase === 'result' ? 1 : Math.max(0, Math.min(1, (mergeProgress - 0.26) / 0.58));
  const rolledEaten = rollT >= 1 ? eaten : Math.round(eaten * (1 - Math.pow(1 - rollT, 3)));

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Top header block (keeps middle dragon unobstructed)
  const headerScale = Math.min(1, (panelY - boxTop - 12) / 220, w / 304);
  ctx.save();
  ctx.translate(cx, boxTop);
  ctx.scale(headerScale, headerScale);
  ctx.translate(-cx, -boxTop);
  roundRectPath(ctx, cx - 150, boxTop + 14, 300, 50, 25);
  ctx.fillStyle = 'rgba(18, 8, 16, 0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 207, 128, 0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#ffcf80';
  ctx.font = '700 28px ' + font;
  ctx.fillText('第 8 阶 · 神龙', cx, boxTop + 40);

  ctx.fillStyle = '#fff5d9';
  ctx.font = '700 78px ' + font;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#601c0c';
  ctx.lineWidth = 9;
  ctx.strokeText('化龙', cx, boxTop + 130);
  ctx.fillText('化龙', cx, boxTop + 128);

  const subtitleW = Math.min(452, w - 24);
  roundRectPath(ctx, cx - subtitleW / 2, boxTop + 170, subtitleW, 50, 25);
  ctx.fillStyle = 'rgba(48, 10, 8, 0.78)';
  ctx.fill();
  ctx.fillStyle = '#ffe3a0';
  ctx.font = '600 29px ' + font;
  ctx.fillText('始于一尾蝌蚪，今已龙腾九天', cx, boxTop + 195, subtitleW - 28);

  ctx.restore();

  // Bottom settlement panel above the 2 action buttons
  roundRectPath(ctx, panelX, panelY, panelW, panelH, 28);
  ctx.fillStyle = 'rgba(14, 10, 22, 0.84)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 207, 128, 0.48)';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // 2 main stats: 通关用时 & 吞噬数量
  const colW = panelW * 0.5;
  ctx.fillStyle = 'rgba(255, 207, 128, 0.8)';
  ctx.font = '500 26px ' + font;
  ctx.fillText('通关用时', panelX + colW * 0.5, panelY + 48);
  ctx.fillText('吞噬数量', panelX + colW * 1.5, panelY + 48);

  ctx.fillStyle = '#fff9ea';
  ctx.font = '700 44px ' + font;
  ctx.fillText(formatTime(seconds), panelX + colW * 0.5, panelY + 104);
  ctx.fillText(String(rolledEaten) + ' 只', panelX + colW * 1.5, panelY + 104);

  // Best record row
  const recStr =
    bestSeconds !== null && bestSeconds >= 0
      ? '最快纪录 ' + formatTime(bestSeconds) + (isNewRecord ? ' · 新纪录' : '')
      : '本局纪录 ' + formatTime(seconds);
  ctx.fillStyle = isNewRecord ? '#ffcf80' : 'rgba(135, 223, 214, 0.9)';
  ctx.font = '700 28px ' + font;
  ctx.fillText(recStr, cx, panelY + 178, panelW - 36);

  const enabled = phase === 'result';
  drawButton(ctx, font, vicRestartBtn, '再来一局', 'restart', 'vermilion', enabled ? restartState : 'disabled');
  drawButton(ctx, font, vicContinueBtn, '继续遨游', 'wave', 'sea', enabled ? continueState : 'disabled');

  ctx.restore();
}

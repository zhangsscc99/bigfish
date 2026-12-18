import { MAX_STAGE, getStageConfig } from './shared/config/stages.js';

export function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0');
}

export function insideRect(p, r) {
  return Boolean(p && r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);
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

export function drawPillButton(ctx, font, label, rect, { primary = true, pressed = false, disabled = false } = {}) {
  const pad = pressed ? 4 : 0;
  const x = rect.x + pad;
  const y = rect.y + pad;
  const w = rect.w - pad * 2;
  const h = rect.h - pad * 2;
  ctx.save();
  if (disabled) ctx.globalAlpha = 0.42;
  roundRectPath(ctx, x, y, w, h, h * 0.5);
  if (primary) {
    ctx.fillStyle = pressed ? '#d45a33' : '#e06c3e';
    ctx.fill();
    ctx.strokeStyle = '#ffcf80';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.fillStyle = '#fff9ea';
  } else {
    ctx.fillStyle = pressed ? 'rgba(135, 223, 214, 0.24)' : 'rgba(8, 28, 52, 0.84)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(135, 223, 214, 0.65)';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.fillStyle = '#d8f6f2';
  }
  ctx.font = '700 36px ' + font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w * 0.5, y + h * 0.5 + 1, w - 32);
  ctx.restore();
}

/**
 * Computes HUD and modal button layout rects strictly inside `app.box` (720x1560 design coordinates).
 */
export function computeDetailLayout(box) {
  const w = box.right - box.left;
  const h = box.bottom - box.top;
  const cx = (box.left + box.right) * 0.5;

  const hudPad = Math.min(16, w * 0.025);
  const hudRect = {
    x: box.left + hudPad,
    y: box.top + 8,
    w: w - hudPad * 2,
    h: 128,
  };

  // Mute button on top-right of HUD with >= 88x88 hit area
  const muteBtn = {
    x: hudRect.x + hudRect.w - 88,
    y: hudRect.y - 4,
    w: 88,
    h: 88,
  };

  // Game Over card & primary restart button (>= 88x88, bottom >= 44px above box.bottom)
  const goCardW = Math.min(580, w - 24);
  const goCardH = Math.min(620, h - 140);
  const goCard = {
    x: cx - goCardW * 0.5,
    y: box.top + (h - goCardH) * 0.48,
    w: goCardW,
    h: goCardH,
  };
  const goBtnW = Math.min(360, goCardW - 64);
  const goRestartBtn = {
    x: cx - goBtnW * 0.5,
    y: Math.min(goCard.y + goCard.h - 148, box.bottom - 150),
    w: goBtnW,
    h: 98,
  };

  // Victory 「化龙」 settlement layout (lower half keeps Shenlong clearly visible above!)
  const vicBtnGap = 20;
  const vicBtnH = 96;
  const vicBtnTotalW = Math.min(540, w - 24);
  const vicBtnW = Math.max(180, (vicBtnTotalW - vicBtnGap) * 0.5);
  const vicBtnY = box.bottom - vicBtnH - 44;

  const vicRestartBtn = {
    x: cx - vicBtnGap * 0.5 - vicBtnW,
    y: vicBtnY,
    w: vicBtnW,
    h: vicBtnH,
  };
  const vicContinueBtn = {
    x: cx + vicBtnGap * 0.5,
    y: vicBtnY,
    w: vicBtnW,
    h: vicBtnH,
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
export function drawPlayHud(ctx, font, layout, hudState, muted, hurtPulse) {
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

  const row1Y = hudRect.y + 38;
  const row2Y = hudRect.y + 92;

  // Stage pill (left)
  const stageText = '第' + player.stage + '阶 ' + player.name;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffcf80';
  ctx.font = '700 32px ' + font;
  ctx.fillText(stageText, hudRect.x + 20, row1Y, hudRect.w * 0.38);

  const nextLabel =
    player.stage < MAX_STAGE && player.xpToNext
      ? '→' + getStageConfig(player.stage + 1).name
      : '终阶';
  ctx.fillStyle = 'rgba(135, 223, 214, 0.88)';
  ctx.font = '600 28px ' + font;
  ctx.fillText(nextLabel, hudRect.x + Math.min(226, hudRect.w * 0.36), row1Y, 120);

  // 3 Lives (vector hearts)
  const heartStartX = muteBtn.x - 118;
  const heartScale = hurtPulse > 0 ? 1 + Math.sin(hurtPulse * Math.PI * 3) * 0.16 : 1;
  for (let i = 0; i < player.maxLives; i++) {
    drawHeart(ctx, heartStartX + i * 38, row1Y, 28 * heartScale, i < player.lives);
  }

  // Mute toggle badge (visual pill inside >=88x88 hit rect)
  const mvX = muteBtn.x + 12;
  const mvY = hudRect.y + 12;
  const mvW = 64;
  const mvH = 52;
  roundRectPath(ctx, mvX, mvY, mvW, mvH, 16);
  ctx.fillStyle = muted ? 'rgba(255, 110, 100, 0.22)' : 'rgba(135, 223, 214, 0.16)';
  ctx.fill();
  ctx.strokeStyle = muted ? 'rgba(255, 130, 120, 0.5)' : 'rgba(135, 223, 214, 0.42)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = muted ? '#ff9d9d' : '#d9f7f4';
  ctx.font = '700 26px ' + font;
  ctx.fillText(muted ? '静音' : '音效', mvX + mvW * 0.5, mvY + mvH * 0.5 + 1);

  // Row 2: XP bar (left 62%) + stats (right 35%)
  const barX = hudRect.x + 20;
  const barW = Math.max(180, hudRect.w * 0.54);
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
  ctx.fillStyle = '#ffffff';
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
  ctx.fillText('吞 ' + stats.eatenCount + '   ' + formatTime(survivedSeconds), hudRect.x + hudRect.w - 18, row2Y + 1);

  ctx.restore();
}

/**
 * Draws the Game Over card purely in Canvas 2D inside `app.box`.
 */
export function drawGameOverOverlay(ctx, font, layout, hudState, pressedRestart) {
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

  ctx.fillStyle = '#ff8a80';
  ctx.font = '600 28px ' + font;
  ctx.fillText('三条命耗尽 · 止步深海', cx, goCard.y + 72, goCard.w - 48);

  const killer = stats.killedByName || '高阶生物';
  ctx.fillStyle = '#fff5d9';
  ctx.font = '700 46px ' + font;
  ctx.fillText('被【' + killer + '】吞噬', cx, goCard.y + 146, goCard.w - 48);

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
    ctx.fillText(items[i][0], sx + statW * 0.5, statY + 42, statW - 14);

    ctx.fillStyle = '#fff5d9';
    ctx.font = '700 30px ' + font;
    ctx.fillText(items[i][1], sx + statW * 0.5, statY + 90, statW - 14);
  }

  drawPillButton(ctx, font, '重新开始', goRestartBtn, { primary: true, pressed: pressedRestart });

  ctx.fillStyle = 'rgba(255, 245, 217, 0.65)';
  ctx.font = '500 26px ' + font;
  ctx.fillText('点击按钮开启新一局深海蜕变', cx, goRestartBtn.y + goRestartBtn.h + 36, goCard.w - 40);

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
  { phase, mergeProgress, seconds, eaten, bestSeconds, isNewRecord, pressedBtn }
) {
  if (phase !== 'merging' && phase !== 'result') return;
  const alpha = phase === 'result' ? 1 : Math.max(0, Math.min(1, mergeProgress));
  if (alpha <= 0.01) return;

  const { cx, w, vicRestartBtn, vicContinueBtn } = layout;
  const boxTop = layout.hudRect.y;

  // Ease-out eaten count roll-up during merge (matching web hud.js)
  const rollT = phase === 'result' ? 1 : Math.max(0, Math.min(1, (mergeProgress - 0.26) / 0.58));
  const rolledEaten = rollT >= 1 ? eaten : Math.round(eaten * (1 - Math.pow(1 - rollT, 3)));

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Top header block (keeps middle dragon unobstructed)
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
  ctx.fillText('化龙', cx, boxTop + 128);

  ctx.fillStyle = '#ffcf80';
  ctx.font = '600 30px ' + font;
  ctx.fillText('始于一尾蝌蚪，今已龙腾九天', cx, boxTop + 190, w - 32);

  // Bottom settlement panel above the 2 action buttons
  const panelW = Math.min(540, w - 24);
  const panelH = 224;
  const panelX = cx - panelW * 0.5;
  const panelY = vicRestartBtn.y - panelH - 22;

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

  const disabled = phase !== 'result';
  drawPillButton(ctx, font, '再来一局', vicRestartBtn, {
    primary: true,
    pressed: pressedBtn === 'restart',
    disabled,
  });
  drawPillButton(ctx, font, '继续遨游', vicContinueBtn, {
    primary: false,
    pressed: pressedBtn === 'continue',
    disabled,
  });

  ctx.restore();
}

// Feed 场景（独立文件，严格遵循 container.md Feed 规范）：
// - 竖屏全画布铺满：神龙化龙封面视觉 + 实时游动海洋生物，首帧即满画面无黑屏占位
// - 仅支持独立单击：禁止拖动、滑动、长按、双击/连击计数；可点区 >= 88x88
// - 无业务弹窗、无 Toast、无二级面板、无自绘「进入详情」按钮（由平台主按钮进详情）
// - Feed 内单点吞噬获得的阶数与吞噬数通过共享 dy-session.js 无缝衔接至详情页

import { insideRect, roundRectPath } from '../dy-hud.js';
import { getStageConfig } from '../shared/config/stages.js';

const TAP_SLOP = 22;
const TAP_TIME = 750;
const MAX_RIPPLES = 8;
const STAGE_LABELS = ['蝌蚪', '青蛙', '金鱼', '鲨鱼', '鲸鱼', '鲲', '鹏', '神龙'];

let coverImg = null;
let chainImg = null;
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

  const e = new Image();
  e.onload = () => {
    chainImg = e;
    onLoad?.();
  };
  e.src = 'assets/cover/evolution.png';
}

export function createScene() {
  let app = null;
  let press = null;
  let ripples = [];
  let floats = [];
  let pulse = 0;
  let time = 0;
  let cachedBox = null;
  let cachedLayout = null;

  function computeLayout() {
    const box = app.box;
    if (cachedBox === box && cachedLayout) return cachedLayout;
    const w = box.right - box.left;
    const h = box.bottom - box.top;
    const cx = (box.left + box.right) * 0.5;
    const k = Math.min(1, w / 460, h / 760);

    // Secondary interactive pill inside box (well above platform main button & >= 88x88)
    const btnW = Math.max(260, Math.min(410, w - 36));
    const btnH = Math.max(96, Math.round(104 * k));
    const btnY = Math.min(box.bottom - btnH - 28, box.top + h * 0.80);

    const chainW = Math.min(w - 16, 560);
    const chainH = Math.round(chainW * (96 / 960));
    const chainY = btnY - chainH - 54;

    cachedBox = box;
    cachedLayout = {
      box,
      w,
      h,
      cx,
      k,
      titleY: box.top + Math.max(54, h * 0.08),
      subY: box.top + Math.max(110, h * 0.145),
      statusY: chainY - 46,
      chainRect: { x: cx - chainW * 0.5, y: chainY, w: chainW, h: chainH },
      tapBtn: { x: cx - btnW * 0.5, y: btnY, w: btnW, h: btnH },
    };
    return cachedLayout;
  }

  function pushRipple(x, y) {
    if (ripples.length >= MAX_RIPPLES) ripples.shift();
    ripples.push({ x, y, t: 0 });
  }

  function pushFloat(x, y, text) {
    if (floats.length >= 6) floats.shift();
    floats.push({ x, y, text, t: 0 });
  }

  return {
    mount(hostApp) {
      app = hostApp;
      press = null;
      ripples.length = 0;
      floats.length = 0;
      pulse = 0;
      cachedBox = null;
      cachedLayout = null;
      ensureFeedImages(() => app?.invalidate());
      app.session.preloadMainSprites();
    },

    unmount() {
      press = null;
      ripples.length = 0;
      floats.length = 0;
      pulse = 0;
      cachedBox = null;
      cachedLayout = null;
      app = null;
    },

    onLayout(sizeChanged) {
      if (sizeChanged) press = null;
      cachedBox = null;
      cachedLayout = null;
    },

    cancelPress() {
      press = null;
    },

    update(dt) {
      time += dt;
      if (pulse > 0) pulse = Math.max(0, pulse - dt * 4.0);
      for (let i = ripples.length - 1; i >= 0; i--) {
        ripples[i].t += dt;
        if (ripples[i].t >= 0.55) ripples.splice(i, 1);
      }
      for (let i = floats.length - 1; i >= 0; i--) {
        floats[i].t += dt;
        floats[i].y -= dt * 90;
        if (floats[i].t >= 0.8) floats.splice(i, 1);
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
      if (type === 'pointerdown') {
        if (!press || e.timeStamp - press.time > TAP_TIME) {
          if (insideRect(p, layout.tapBtn)) {
            press = {
              id: e.pointerId,
              x: e.clientX,
              y: e.clientY,
              time: e.timeStamp,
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
        const gain = app.session.feedSingleTapChomp(app.cssW, app.cssH);
        pulse = 1;
        pushRipple(press.rect.x + press.rect.w * 0.5, press.rect.y + press.rect.h * 0.5);
        pushFloat(
          press.rect.x + press.rect.w * 0.5,
          press.rect.y - 16,
          '+' + gain + ' 经验'
        );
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
        ctx.fillStyle = 'rgba(255, 207, 128, 0.36)';
        ctx.beginPath();
        for (let i = 0; i < 14; i++) {
          const px = ((Math.sin(i * 19.7 + 1.3) * 0.5 + 0.5) * 0.88 + 0.06) * cw;
          const py = ((1 - ((time * 0.065 + i * 0.077) % 1)) * 0.92 + 0.04) * ch;
          const pr = (1.8 + (i % 3) * 1.1) * app.dpr;
          ctx.moveTo(px + pr, py);
          ctx.arc(px, py, pr, 0, Math.PI * 2);
        }
        ctx.fill();
      } else {
        app.renderer.render(sim);
      }

      if (!app.box) return;
      const layout = computeLayout();
      const { cx, w, k, titleY, subY, statusY, chainRect, tapBtn } = layout;
      const font = app.font;
      const pCfg = getStageConfig(sim.player.stage);

      app.applyDesignTransform(ctx);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // 2. 顶部主标题与副标题（位于安全区上部，避免遮挡中央神龙主体）
      ctx.fillStyle = 'rgba(12, 6, 16, 0.58)';
      ctx.font = '700 ' + Math.round(62 * k) + 'px ' + font;
      ctx.fillText(app.title, cx + 2, titleY + 3, w - 16);
      ctx.fillStyle = '#fff5d9';
      ctx.fillText(app.title, cx, titleY, w - 16);

      ctx.fillStyle = '#ffcf80';
      ctx.font = '600 ' + Math.round(30 * k) + 'px ' + font;
      ctx.fillText('扶摇出海 · 八阶吞噬化龙', cx, subY, w - 20);

      // 3. 当前试玩状态 + 进度条（安全区下中部，与中央神龙错开）
      const statusW = Math.min(w - 24, 480);
      const statusX = cx - statusW * 0.5;
      roundRectPath(ctx, statusX, statusY - 30, statusW, 64, 28);
      ctx.fillStyle = 'rgba(6, 20, 38, 0.80)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(135, 223, 214, 0.48)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Subtle XP bar inside status pill so every single tap shows clear progress
      const xpNeed = pCfg.xpToNext || 1;
      const xpFrac = Math.max(0, Math.min(1, sim.player.xp / xpNeed));
      const barPad = 24;
      const barW = statusW - barPad * 2;
      roundRectPath(ctx, statusX + barPad, statusY + 20, barW, 8, 4);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.fill();
      if (xpFrac > 0.01) {
        roundRectPath(ctx, statusX + barPad, statusY + 20, Math.max(12, barW * xpFrac), 8, 4);
        ctx.fillStyle = '#ffcf80';
        ctx.fill();
      }

      // Draw live miniature sprite of current player stage beside status text
      const drawInfo = app.session.sprites.getFrameDrawInfo(pCfg.slug, sim.player.animFrame);
      if (drawInfo && drawInfo.image) {
        const iconSize = 42;
        ctx.drawImage(
          drawInfo.image,
          drawInfo.sx,
          drawInfo.sy,
          drawInfo.sw,
          drawInfo.sh,
          statusX + 14,
          statusY - 24,
          iconSize,
          iconSize
        );
      }

      ctx.fillStyle = '#d9f7f4';
      ctx.font = '700 ' + Math.round(28 * k) + 'px ' + font;
      const statusLabel =
        '第' +
        sim.player.stage +
        '阶 ' +
        pCfg.name +
        ' · 已吞 ' +
        sim.stats.eatenCount +
        ' · 经验 ' +
        Math.floor(sim.player.xp) +
        '/' +
        xpNeed;
      ctx.fillText(statusLabel, cx + 18, statusY - 4, statusW - 76);

      // 4. 八阶进化链预览条
      if (chainImg && chainImg.width > 0) {
        roundRectPath(ctx, chainRect.x - 8, chainRect.y - 8, chainRect.w + 16, chainRect.h + 44, 18);
        ctx.fillStyle = 'rgba(6, 16, 30, 0.68)';
        ctx.fill();
        ctx.drawImage(chainImg, chainRect.x, chainRect.y, chainRect.w, chainRect.h);
        const stepW = chainRect.w / 8;
        ctx.font = '600 ' + Math.max(20, Math.round(22 * k)) + 'px ' + font;
        for (let i = 0; i < 8; i++) {
          ctx.fillStyle = i + 1 === sim.player.stage ? '#ffcf80' : 'rgba(255, 245, 217, 0.78)';
          ctx.fillText(STAGE_LABELS[i], chainRect.x + stepW * (i + 0.5), chainRect.y + chainRect.h + 18, stepW);
        }
      }

      // 5. 单击波纹反馈
      for (let i = 0; i < ripples.length; i++) {
        const rp = ripples[i];
        const progress = Math.min(1, rp.t / 0.55);
        ctx.strokeStyle = 'rgba(135, 223, 214, ' + (0.85 * (1 - progress)).toFixed(2) + ')';
        ctx.lineWidth = 4 * (1 - progress) + 1;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, 44 + progress * 90, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 6. Feed 局内次级单击互动按钮（青碧半透明胶囊，视觉层级明显次于平台主按钮）
      const pressed = Boolean(press && !press.moved);
      const scaleInset = pressed ? 4 : -Math.round(pulse * 3);
      const bx = tapBtn.x + scaleInset;
      const by = tapBtn.y + scaleInset;
      const bw = tapBtn.w - scaleInset * 2;
      const bh = tapBtn.h - scaleInset * 2;

      roundRectPath(ctx, bx, by, bw, bh, bh * 0.5);
      ctx.fillStyle = pressed ? 'rgba(42, 130, 138, 0.78)' : 'rgba(8, 32, 54, 0.80)';
      ctx.fill();
      ctx.strokeStyle = pressed ? '#ffcf80' : '#87dfd6';
      ctx.lineWidth = pressed ? 3.5 : 2.6;
      ctx.stroke();

      ctx.fillStyle = '#fff9ea';
      ctx.font = '700 ' + Math.round(36 * k) + 'px ' + font;
      ctx.fillText('轻点吞噬试玩', bx + bw * 0.5, by + bh * 0.5 + 1, bw - 32);

      // 7. 浮动经验提示
      for (let i = 0; i < floats.length; i++) {
        const fl = floats[i];
        const alpha = Math.max(0, 1 - fl.t / 0.8);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#ffcf80';
        ctx.font = '700 34px ' + font;
        ctx.fillText(fl.text, fl.x, fl.y);
      }
      ctx.globalAlpha = 1;
    },
  };
}

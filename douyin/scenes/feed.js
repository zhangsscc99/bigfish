// Feed 场景（独立文件，严格遵循 container.md Feed 规范）：
// - 竖屏视觉完全对齐网页版封面（复用 dy-cover.js 公共渲染与素材，与详情页首屏一眼同款）：
//   深绛霞光底 + 祥云 + 星轨环 + 羽化红日盘龙 + 红金书法标题「神龙：吞噬进化」+
//   副题「一尾蝌蚪 · 八阶化龙」+ 八阶进化链（无黑框）+ 提示「拖动虚拟摇杆 · 吞噬同阶或低阶生物」
// - 去掉旧版中间「墨玉谍 HUD 卡」与压到标题/顶栏的大图背景
// - 保留平台必需交互外壳：朱红釉「轻点吞噬试玩」胶囊按钮（热区 >= 88x88 CSS px，仅支持独立单击）
// - 无业务弹窗、无 Toast、无二级面板、无自绘「进入详情」按钮（由平台主按钮进详情）
// - Feed 内单点吞噬获得的阶数与吞噬数通过共享 dy-session.js 无缝衔接至详情页

import {
  COVER_HINT,
  COVER_STAGE_LABELS,
  COVER_SUBTITLE,
  computeCoverLayout,
  drawCoverBackdrop,
  ensureDetailCoverAssets,
} from '../dy-cover.js';
import { drawButton } from '../dy-buttons.js';
import { UI, insideRect, roundRectPath } from '../dy-panels.js';

const TAP_SLOP = 22;
const TAP_TIME = 750;
const MAX_RIPPLES = 8;

export const STAGE_LABELS = COVER_STAGE_LABELS;
export const FEED_SUBTITLE = COVER_SUBTITLE;
export const FEED_HINT = COVER_HINT;
export const FEED_CTA = '轻点吞噬试玩';

export function computeFeedLayout(box, designPerCss) {
  const cover = computeCoverLayout(box, designPerCss);
  // 复用网页封面同款纵向排版，主按钮热区映射为 Feed 朱红「轻点吞噬试玩」
  return {
    ...cover,
    tapBtn: cover.startBtn,
    labelSize: cover.chainLabelSize,
    nodeW: cover.chainRect.w / 8,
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
      ensureDetailCoverAssets(() => app?.invalidate());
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
      if (!app || !app.box) return;
      const L = computeLayout();
      const { cx, tapBtn } = L;
      const font = app.font;

      // 1. 网页版同款封面背景、红日盘龙、标题、副题、八阶进化链与底部提示
      drawCoverBackdrop(ctx, app, L, time);

      // 2. 单击波纹反馈（围绕朱红胶囊视觉面）
      for (let i = 0; i < ripples.length; i++) {
        const rp = ripples[i];
        const progress = Math.min(1, rp.t / 0.55);
        const fw = Math.min(tapBtn.w, 460);
        ctx.strokeStyle = 'rgba(255, 220, 150, ' + (0.7 * (1 - progress)).toFixed(2) + ')';
        ctx.lineWidth = 3 * (1 - progress) + 1;
        roundRectPath(
          ctx,
          rp.x - fw / 2 - progress * 14,
          rp.y - 47 - progress * 14,
          fw + progress * 28,
          94 + progress * 28,
          47 + progress * 14
        );
        ctx.stroke();
      }

      // 3. 朱红釉「轻点吞噬试玩」按钮（平台保留交互外壳；仅平台主按钮负责进详情）
      // 部分宿主在同一帧送达按下和抬起，保留一个短暂的按下回显。
      const recent = ripples[ripples.length - 1];
      const down = (press && !press.moved) || (recent && recent.t < 0.15);
      const state = down ? 'pressed' : hovered ? 'hover' : 'normal';
      drawButton(ctx, font, tapBtn, FEED_CTA, 'fish', 'vermilion', state);

      // 4. 点击后瞬态飘字「+N 经验」（静置态无 HUD 卡）
      if (recent) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, (0.55 - recent.t) * 6);
        const text = '+' + lastGain + ' 经验';
        const y = tapBtn.y + tapBtn.h * 0.5 - 64 - recent.t * 48;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '700 32px ' + font;
        ctx.lineWidth = 5;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(40, 14, 6, 0.85)';
        ctx.strokeText(text, cx, y);
        ctx.fillStyle = UI.goldHi;
        ctx.fillText(text, cx, y);
        ctx.restore();
      }
    },
  };
}

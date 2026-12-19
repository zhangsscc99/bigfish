// Feed 场景（独立文件，严格遵循 container.md Feed 规范）：
// - 竖屏视觉完全对齐网页版封面（复用 dy-cover.js 公共渲染与素材，与详情页首屏一眼同款）：
//   深绛霞光底 + 祥云 + 星轨环 + 羽化红日盘龙 + 红金书法标题「神龙：吞噬进化」+
//   副题「一尾蝌蚪 · 八阶化龙」+ 八阶进化链（无黑框）+ 提示「拖动虚拟摇杆 · 吞噬同阶或低阶生物」
// - 去掉旧版中间「墨玉谍 HUD 卡」与压到标题/顶栏的大图背景
// - 保留平台必需交互外壳：朱红釉「点击“进入详情”吞噬试玩」胶囊按钮（热区 >= 88x88 CSS px，仅支持独立单击）
// - 无业务弹窗、无 Toast、无二级面板、无自绘「进入详情」按钮（由平台主按钮进详情）
// - 「点击“进入详情”吞噬试玩」按钮仅保留可点击与按下/波纹/振动反馈，不触发吞噬仿真、不加经验、不改写共享进度

import {
  COVER_HINT,
  COVER_STAGE_LABELS,
  COVER_SUBTITLE,
  computeCoverLayout,
  drawCoverBackdrop,
  ensureDetailCoverAssets,
} from '../dy-cover.js';
import { drawButton } from '../dy-buttons.js';
import { insideRect, roundRectPath } from '../dy-panels.js';

const TAP_SLOP = 22;
const TAP_TIME = 750;
const MAX_RIPPLES = 8;

export const STAGE_LABELS = COVER_STAGE_LABELS;
export const FEED_SUBTITLE = COVER_SUBTITLE;
export const FEED_HINT = COVER_HINT;
export const FEED_CTA = '点击“进入详情”吞噬试玩';
export const FEED_DESIGN_W = 720;
export const FEED_DESIGN_H = 1560;
// Feed 底部最大可用比例（designY <= 1560 * 0.80 = 1248）：
// 真机（如 Android 581×1280，原生半透明「进入详情」胶囊浮在安全区上方约 17–59 CSS px 处、未计入 avoidAreas）
// 与可能全高延伸的宿主上，预留底部 20% 区域，保证提示文案、朱红 CTA 视觉面与 88×88 热区均不被压住，
// 也不影响已留足底部空间的模拟器（如 360×740 safe.bottom 仅 1225）及详情页/游戏内 HUD。
export const FEED_BOTTOM_MAX_RATIO = 0.8;
export const FEED_FALLBACK_BOX = {
  left: 108,
  top: 196,
  right: FEED_DESIGN_W - 108,
  bottom: Math.round(FEED_DESIGN_H * FEED_BOTTOM_MAX_RATIO),
};

// Feed 专属对称居中安全区（不影响 detail/HUD 的全局 layoutBox）：
// 1. 扣除 safeArea 与 avoidAreas（右侧互动栏等），底部再不超过 screenH * FEED_BOTTOM_MAX_RATIO；
// 2. 以整屏中心 screenW / 2 为对称轴，左右取最紧一侧同时缩进，使内容严格居中且不压右栏图标。
export function computeFeedBox(snapshot, designRectFn, screenW = FEED_DESIGN_W, screenH = FEED_DESIGN_H) {
  const bottomCap = Math.round(screenH * FEED_BOTTOM_MAX_RATIO);
  if (!snapshot || !snapshot.safeArea) {
    return {
      left: FEED_FALLBACK_BOX.left,
      top: FEED_FALLBACK_BOX.top,
      right: Math.min(screenW - FEED_FALLBACK_BOX.left, FEED_FALLBACK_BOX.right),
      bottom: Math.min(bottomCap, FEED_FALLBACK_BOX.bottom),
    };
  }
  const safe = designRectFn(snapshot.safeArea);
  let left = Math.max(0, safe.left);
  let top = Math.max(0, safe.top);
  let right = Math.min(screenW, safe.right);
  let bottom = Math.min(screenH, safe.bottom, bottomCap);

  const centerX = screenW * 0.5;
  const avoids = Array.isArray(snapshot.avoidAreas) ? snapshot.avoidAreas : [];
  for (let i = 0; i < avoids.length; i++) {
    const avoid = designRectFn(avoids[i]);
    const il = Math.max(left, avoid.left);
    const it = Math.max(top, avoid.top);
    const ir = Math.min(right, avoid.right);
    const ib = Math.min(bottom, avoid.bottom);
    if (il >= ir || it >= ib) continue;
    const midY = (top + bottom) * 0.5;
    if (avoid.left >= centerX) {
      right = Math.min(right, avoid.left);
    } else if (avoid.right <= centerX) {
      left = Math.max(left, avoid.right);
    } else if (avoid.bottom <= midY) {
      top = Math.max(top, avoid.bottom);
    } else if (avoid.top >= midY) {
      bottom = Math.min(bottom, avoid.top);
    }
  }

  const half = Math.max(0, Math.min(centerX - left, right - centerX));
  if (half < 100 || bottom - top < 200) {
    return {
      left: FEED_FALLBACK_BOX.left,
      top: FEED_FALLBACK_BOX.top,
      right: Math.min(screenW - FEED_FALLBACK_BOX.left, FEED_FALLBACK_BOX.right),
      bottom: Math.min(bottomCap, FEED_FALLBACK_BOX.bottom),
    };
  }
  return {
    left: centerX - half,
    top,
    right: centerX + half,
    bottom,
  };
}

export function computeFeedLayout(box, designPerCss) {
  const cover = computeCoverLayout(box, designPerCss);
  // 复用网页封面同款纵向排版；为容纳较长的 CTA 文案并避开两侧金菱卷草，
  // 仅在对称安全区内将 Feed 按钮略微加宽（500 → 最多 580 设计单位，严格在 box 内且中心不变）
  const safeW = box.right - box.left;
  const tapW = Math.max(cover.startBtn.w, Math.min(580, safeW - 12));
  const tapBtn = {
    x: cover.cx - tapW * 0.5,
    y: cover.startBtn.y,
    w: tapW,
    h: cover.startBtn.h,
  };
  return {
    ...cover,
    tapBtn,
    labelSize: cover.chainLabelSize,
    nodeW: cover.chainRect.w / 8,
  };
}

export function createScene() {
  let app = null;
  let press = null;
  let ripples = [];
  let hovered = false;
  let time = 0;
  let cachedBox = null;
  let cachedLayout = null;

  function computeLayout() {
    const activeBox = app.feedBox ?? app.box;
    if (cachedBox !== activeBox) {
      cachedBox = activeBox;
      cachedLayout = computeFeedLayout(activeBox, app.designPerCss);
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
      hovered = false;
      cachedBox = null;
      cachedLayout = null;
      ensureDetailCoverAssets(() => app?.invalidate());
      app.session.preloadMainSprites();
    },

    unmount() {
      press = null;
      ripples.length = 0;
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
      const { tapBtn } = L;
      const font = app.font;

      // 1. 网页版同款封面背景、红日盘龙、标题、副题、八阶进化链与底部提示
      drawCoverBackdrop(ctx, app, L, time);

      // 2. 单击波纹反馈（围绕朱红胶囊视觉面）
      for (let i = 0; i < ripples.length; i++) {
        const rp = ripples[i];
        const progress = Math.min(1, rp.t / 0.55);
        const fw = tapBtn.w;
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

      // 3. 朱红釉「点击“进入详情”吞噬试玩」按钮（平台保留交互外壳；仅平台主按钮负责进详情）
      // 部分宿主在同一帧送达按下和抬起，保留一个短暂的按下回显。
      const recent = ripples[ripples.length - 1];
      const down = (press && !press.moved) || (recent && recent.t < 0.15);
      const state = down ? 'pressed' : hovered ? 'hover' : 'normal';
      drawButton(ctx, font, tapBtn, FEED_CTA, 'fish', 'vermilion', state);
    },
  };
}

/// <reference path="./.dy/dy.d.ts" />
// 神龙：吞噬进化 · 抖音小站入口（Canvas 2D 双场景架构）：
// - Feed（scenes/feed.js）与详情页（scenes/detail.js）拆成两个独立文件，共享 dy-session.js
// - 同步初始化取 dy.deferFeedReady()，首屏出画且点按可用后调用 ready()
// - 生命周期仅注册 dy.onLifecycleChange(fn)
// - 布局严格遵循 dy.getSafeArea() / dy.onSafeAreaChange()（无快照时使用保守留边）
// - 坐标统一通过模板 pointer-coordinates.js（clientX/Y + getBoundingClientRect）换算

import { drawButton, insideRect, minHit, retryRect } from './dy-buttons.js';
import { DyRendererBridge } from './dy-renderer-bridge.js';
import { createGameSession } from './dy-session.js';
import { pointerToCanvasUV } from './pointer-coordinates.js';
import { computeFeedBox, createScene as createFeedScene } from './scenes/feed.js';

const ready = dy.deferFeedReady();

const TITLE = '神龙：吞噬进化';
const W = 720;
const H = 1560;
const FALLBACK = { left: 56, top: 196, right: W * 0.8, bottom: H * 0.75 };

// ---------------- 画布与坐标 ----------------
const canvas = document.createElement('canvas');
document.body.appendChild(canvas);
const view = { dpr: 1, scale: 1, ox: 0, oy: 0, cssW: 390, cssH: 844 };

function applyCanvasSize() {
  const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssW = Math.max(240, window.innerWidth || 390);
  const cssH = Math.max(240, window.innerHeight || 844);
  const nextW = Math.max(1, Math.round(cssW * nextDpr));
  const nextH = Math.max(1, Math.round(cssH * nextDpr));
  if (view.dpr === nextDpr && canvas.width === nextW && canvas.height === nextH) return false;
  view.dpr = nextDpr;
  view.cssW = cssW;
  view.cssH = cssH;
  if (canvas.width !== nextW) canvas.width = nextW;
  if (canvas.height !== nextH) canvas.height = nextH;
  view.scale = Math.min(canvas.width / W, canvas.height / H);
  view.ox = (canvas.width - W * view.scale) / 2;
  view.oy = (canvas.height - H * view.scale) / 2;
  return true;
}

applyCanvasSize();
const ctx = canvas.getContext('2d', { alpha: false });
let snapshot = dy.getSafeArea();
let box = layoutBox();
let feedBox = computeFeedBox(snapshot, designRect, W, H);
let font = 'sans-serif';

function toDesign(x, y) {
  return { x: (x * view.dpr - view.ox) / view.scale, y: (y * view.dpr - view.oy) / view.scale };
}

function pointerToDesign(e) {
  const point = pointerToCanvasUV(e, canvas);
  if (!point) return null;
  return { x: (point.x * canvas.width - view.ox) / view.scale, y: (point.y * canvas.height - view.oy) / view.scale };
}

function designRect(rect) {
  const a = toDesign(rect.left, rect.top);
  const b = toDesign(rect.right, rect.bottom);
  return { left: a.x, top: a.y, right: b.x, bottom: b.y };
}

function usable(rect) {
  const hit = minHit(view.dpr / view.scale);
  return rect.right - rect.left >= hit && rect.bottom - rect.top >= hit * 3;
}

function layoutBox() {
  if (!snapshot) return FALLBACK;
  const safe = designRect(snapshot.safeArea);
  let candidates = [
    {
      left: Math.max(0, safe.left),
      top: Math.max(0, safe.top),
      right: Math.min(W, safe.right),
      bottom: Math.min(H, safe.bottom),
    },
  ].filter(usable);
  snapshot.avoidAreas.forEach(function (raw) {
    const avoid = designRect(raw);
    candidates = candidates
      .flatMap(function (r) {
        const left = Math.max(r.left, avoid.left);
        const top = Math.max(r.top, avoid.top);
        const right = Math.min(r.right, avoid.right);
        const bottom = Math.min(r.bottom, avoid.bottom);
        if (left >= right || top >= bottom) return [r];
        return [
          { left: r.left, top: r.top, right: left, bottom: r.bottom },
          { left: right, top: r.top, right: r.right, bottom: r.bottom },
          { left: r.left, top: r.top, right: r.right, bottom: top },
          { left: r.left, top: bottom, right: r.right, bottom: r.bottom },
        ];
      })
      .filter(usable);
  });
  return candidates.reduce(function (best, r) {
    return !best || (r.right - r.left) * (r.bottom - r.top) > (best.right - best.left) * (best.bottom - best.top)
      ? r
      : best;
  }, null);
}

// ---------------- 共享会话与渲染器 ----------------
let paused = true;
let last = 0;
let frameId = null;

function invalidate() {
  if (paused || frameId !== null) return;
  last = performance.now();
  frameId = requestAnimationFrame(frame);
}

const session = createGameSession(invalidate);
const renderer = new DyRendererBridge(canvas, session.sprites);
renderer.syncSize(canvas.width, canvas.height, view.dpr);
session.sim.setViewport(view.cssW, view.cssH);

let lastVibrateAt = 0;

const app = {
  title: TITLE,
  W,
  H,
  canvas,
  session,
  renderer,
  get dpr() {
    return view.dpr || 1;
  },
  get cssW() {
    return view.cssW;
  },
  get cssH() {
    return view.cssH;
  },
  get designPerCss() {
    return view.dpr / (view.scale || 1);
  },
  get font() {
    return font;
  },
  get box() {
    return box;
  },
  get feedBox() {
    return feedBox;
  },
  invalidate,
  applyDesignTransform(target) {
    target.setTransform(view.scale, 0, 0, view.scale, view.ox, view.oy);
  },
  designToCssY(designY) {
    return (designY * view.scale + view.oy) / (view.dpr || 1);
  },
  vibrate() {
    if (typeof dy.vibrateShort !== 'function') return;
    const now = performance.now();
    if (now - lastVibrateAt < 70) return;
    lastVibrateAt = now;
    dy.vibrateShort({});
  },
};

// ---------------- 场景按需加载和切换 ----------------
function loadDetailModule() {
  return import('./scenes/detail.js');
}

const loaded = { feed: createFeedScene };
let active = null;
let activeName = '';
let wanted = '';
let switching = null;
let loadFailed = false;
let retryPress = null;
let retryState = 'normal';
let readyCalled = false;
let detailPreloaded = false;

function prefetchDetailIfFeed() {
  if (detailPreloaded || paused || activeName !== 'feed' || wanted !== 'feed') return;
  detailPreloaded = true;
  loadDetailModule().catch(function (err) {
    detailPreloaded = false;
    console.warn('[scene] 详情分包预加载失败', err);
  });
}

function render() {
  if (paused) return;
  if (active) {
    active.render(ctx);
  } else {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#041120';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  if (wanted !== 'detail' || activeName === wanted || !box) return;
  app.applyDesignTransform(ctx);
  const rect = retryRect(box, app.designPerCss);
  drawButton(ctx, font, rect, loadFailed ? '详情加载失败，点此重试' : '正在加载详情…',
    'restart', 'sea', loadFailed ? retryState : 'disabled');
}

function markReady() {
  if (readyCalled || paused || !active || activeName !== wanted || !box) return;
  readyCalled = true;
  ready();
  setTimeout(function () {
    session.preloadMainSprites();
    void session.cloud.start();
    prefetchDetailIfFeed();
    loadFont().catch(function (err) {
      console.warn('[font] 中文字体加载失败', err);
    });
  }, 0);
}

function switchScene(name) {
  if (name !== wanted) {
    active?.cancelPress?.();
    loadFailed = false;
    retryPress = null;
    retryState = 'normal';
    if (name === 'feed') {
      session.audio.pauseBgm();
    }
    invalidate();
  }
  wanted = name;
  if (switching || name === activeName || loadFailed) return;
  if (loaded[name]) {
    if (active) active.unmount();
    active = loaded[name]();
    activeName = name;
    active.mount(app);
    render();
    markReady();
    invalidate();
    return;
  }
  switching = loadDetailModule()
    .then(async function (mod) {
      if (mod.prepareScene) await mod.prepareScene(app);
      return mod.createScene;
    })
    .then(function (createScene) {
      loaded[name] = createScene;
    })
    .catch(function (err) {
      console.warn('[scene] 加载失败', name, err);
      if (wanted === name) {
        loadFailed = true;
        invalidate();
      }
    })
    .then(function () {
      switching = null;
      switchScene(wanted);
    });
}

function relayout(sizeChanged) {
  if (sizeChanged) {
    renderer.syncSize(canvas.width, canvas.height, view.dpr);
    session.sim.setViewport(view.cssW, view.cssH);
  }
  const nextBox = layoutBox();
  const nextFeedBox = computeFeedBox(snapshot, designRect, W, H);
  const sameRect = (a, b) =>
    a === b ||
    (a && b && a.left === b.left && a.top === b.top && a.right === b.right && a.bottom === b.bottom);
  if (!sizeChanged && sameRect(nextBox, box) && sameRect(nextFeedBox, feedBox)) return;
  retryPress = null;
  retryState = 'normal';
  box = nextBox;
  feedBox = nextFeedBox;
  if (box) {
    renderer.setSafeTopCss(app.designToCssY(box.top + 136));
  }
  if (active && typeof active.onLayout === 'function') active.onLayout(sizeChanged);
  render();
  markReady();
}

function resize() {
  const sizeChanged = applyCanvasSize();
  snapshot = dy.getSafeArea();
  relayout(sizeChanged);
}

// ---------------- 输入：统一经 pointer-coordinates.js 换算 ----------------
['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach(function (type) {
  canvas.addEventListener(type, function (e) {
    const point = pointerToDesign(e);
    if (paused || !point) return;
    if (loadFailed && wanted === 'detail' && box) {
      const hit = insideRect(point, retryRect(box, app.designPerCss));
      if (type === 'pointerdown' && hit) retryPress = e.pointerId;
      if (type === 'pointerup' || type === 'pointercancel') {
        if (retryPress === e.pointerId && type === 'pointerup' && hit) {
          loadFailed = false;
          switchScene(wanted);
        }
        retryPress = null;
        retryState = 'normal';
      } else {
        retryState = hit ? (retryPress === e.pointerId ? 'pressed' : 'hover') : 'normal';
      }
      invalidate();
    } else if (active && activeName === wanted) {
      active.onPointer(type, point, e);
      if (type !== 'pointermove') invalidate();
    }
  });
});

window.addEventListener('resize', resize);
dy.onSafeAreaChange(function (next) {
  snapshot = next;
  relayout(applyCanvasSize());
});

function frame(now) {
  frameId = null;
  if (paused) return;
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  const animating = active?.update && active.update(dt) !== false;
  render();
  markReady();
  if (animating && frameId === null) frameId = requestAnimationFrame(frame);
}

async function loadFont() {
  const path = 'fonts/NotoSansSC-Subset.otf';
  let family = dy.loadFont?.(path);
  if (!family && typeof FontFace === 'function' && document.fonts) {
    const face = await new FontFace('GameFont', 'url(' + path + ')').load();
    document.fonts.add(face);
    family = face.family;
  }
  if (family) {
    font = JSON.stringify(family) + ', sans-serif';
    renderer.setFont(font);
    invalidate();
  }
}

// ---------------- 启动（仅注册 dy.onLifecycleChange） ----------------
if (typeof dy.setPreferredFramesPerSecond === 'function') dy.setPreferredFramesPerSecond(60);
dy.onLifecycleChange(function (state) {
  paused = !state.visible;
  if (paused) {
    active?.cancelPress?.();
    retryPress = null;
    retryState = 'normal';
    session.audio.pauseAll();
    session.ceremony.setPaused(true);
    if (frameId !== null) cancelAnimationFrame(frameId);
    frameId = null;
    return;
  }
  session.ceremony.setPaused(false);
  if (state.type === 'show') void session.cloud.start();
  switchScene(state.scene ?? 'feed');
  if ((state.scene ?? 'feed') === 'detail' && session.sim.mode !== 'title' && session.sim.mode !== 'gameover') {
    session.audio.resumeBgm();
  }
  if (readyCalled && state.type === 'show') setTimeout(prefetchDetailIfFeed, 0);
  if (frameId === null) {
    last = performance.now();
    frameId = requestAnimationFrame(frame);
  }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { HUD_STYLE, computeDetailLayout, drawPlayHud } from '../dy-hud.js';
import { DyGameRenderer } from '../dy-renderer.js';

// 基线 220cce3 的 390×844 / 360×740 布局坐标，用于锁死「不挪布局」
const BASELINE_390 = {
  box: {
    left: 55.02369668246441,
    top: 199.62085308056874,
    right: 639.0995260663507,
    bottom: 1523.0331753554503,
  },
  designPerCss: 1.8483,
  hudRect: { x: 55.02369668246441, y: 199.62085308056874, w: 584.0758293838862, h: 122 },
  muteBtn: { x: 476.0995260663507, y: 199.62085308056874, w: 163, h: 163 },
  muteIcon: { cx: 593.0995260663507, cy: 241.10085308056875, r: 26 },
  bar: { y: 286.56085308056873, h: 14, w: 417.07582938388623, xpW: 113 },
};

const BASELINE_360 = {
  box: {
    left: 43.7837837837838,
    top: 227.67567567567568,
    right: 646.7027027027027,
    bottom: 1517.837837837838,
  },
  designPerCss: 2.1081,
  hudRect: { x: 43.7837837837838, y: 227.67567567567568, w: 602.918918918919, h: 140 },
  muteBtn: { x: 460.7027027027027, y: 227.67567567567568, w: 186, h: 186 },
  muteIcon: { cx: 598.7027027027027, cy: 275.2756756756757, r: 28 },
  bar: { y: 328.4756756756757, h: 14, w: 418.91891891891896, xpW: 130 },
};

test('computeDetailLayout matches baseline coordinates exactly on 390x844 and 360x740 (no layout shift)', () => {
  for (const base of [BASELINE_390, BASELINE_360]) {
    const D = computeDetailLayout(base.box, base.designPerCss);
    assert.deepEqual(D.hudRect, base.hudRect);
    assert.deepEqual(D.muteBtn, base.muteBtn);
    assert.deepEqual(D.hud.muteIcon, base.muteIcon);
    assert.equal(D.hud.barY, base.bar.y);
    assert.equal(D.hud.barH, base.bar.h);
    assert.equal(D.hud.barW, base.bar.w);
    assert.equal(D.hud.xpW, base.bar.xpW);
    assert.ok(D.muteBtn.w / base.designPerCss >= 88 && D.muteBtn.h / base.designPerCss >= 88);
  }
});

test('drawPlayHud uses zero shadowBlur, stays within safe Canvas 2D allowlist, and renders refined gold/ivory text hierarchy', () => {
  const fills = [];
  const unexpectedMembers = [];
  let shadowBlurSet = 0;
  const baseCtx = {
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: 'miter',
    lineCap: 'butt',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
    save() {},
    restore() {},
    translate() {},
    scale() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    arcTo() {},
    bezierCurveTo() {},
    quadraticCurveTo() {},
    fill() {},
    stroke() {},
    drawImage() {},
    set shadowBlur(v) { if (v > 0) shadowBlurSet += 1; },
    measureText(t) { return { width: String(t).length * 10 }; },
    fillText(t) { fills.push({ text: String(t), fill: this.fillStyle }); },
    strokeText() {},
  };
  const ctx = new Proxy(baseCtx, {
    get(target, prop, receiver) {
      if (typeof prop === 'string' && !(prop in target)) {
        unexpectedMembers.push(prop);
        return () => {};
      }
      return Reflect.get(target, prop, receiver);
    },
  });

  const layout = computeDetailLayout(BASELINE_390.box, BASELINE_390.designPerCss);
  drawPlayHud(
    ctx,
    'sans-serif',
    layout,
    {
      player: { stage: 1, name: '蝌蚪', lives: 2, maxLives: 3, xp: 10, xpToNext: 40 },
      stats: { eatenCount: 1 },
      survivedSeconds: 2,
      mode: 'playing',
    },
    false,
    0,
    'normal'
  );

  assert.deepEqual(unexpectedMembers, [], 'HUD draw path must only use allowlisted safe Canvas 2D members');
  assert.equal(shadowBlurSet, 0, 'HUD draw path must not use shadowBlur');
  assert.ok(fills.some((f) => f.text === '第 1 阶' && f.fill === HUD_STYLE.gilt), 'stage eyebrow uses gilt');
  assert.ok(fills.some((f) => f.text === '蝌蚪' && f.fill === HUD_STYLE.ivoryBright), 'stage name uses bright ivory');
  assert.ok(fills.some((f) => f.text === '吞 ' && f.fill === HUD_STYLE.labelGold), 'eaten label uses muted gold');
});

test('DyGameRenderer evolution toast preserves exact pill center & dimensions while adding shadow margin', () => {
  const gradStub = { addColorStop() {} };
  const makeCtx = () => ({
    setTransform() {},
    clearRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arcTo() {},
    quadraticCurveTo() {},
    fill() {},
    stroke() {},
    fillRect() {},
    fillText() {},
    strokeText() {},
    save() {},
    restore() {},
    drawImage(...args) { this.lastDraw = args; },
    createLinearGradient: () => gradStub,
    createRadialGradient: () => gradStub,
    textAlign: 'left',
    textBaseline: 'top',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
  });

  const mainCtx = makeCtx();
  const fakeCanvas = { width: 780, height: 1688, getContext: () => mainCtx };
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement: () => ({ width: 0, height: 0, getContext: () => makeCtx() }),
  };
  let r;
  try {
    r = new DyGameRenderer(fakeCanvas, {});
    r.syncSize(780, 1688, 2);
    r.setSafeTopCss(179.42);

    const toast = {
      text: '进化 · 第 2 阶 青蛙',
      subtext: '体长 1.41× · 可吞噬 青蛙 及以下生物',
      color: '#8de2d8',
      timer: 0.8,
      maxTimer: 2.0,
    };
    r._drawToast(mainCtx, toast, 390, 844);
  } finally {
    globalThis.document = prevDoc;
  }
  assert.equal(r._toastW, 320 + 24);
  assert.equal(r._toastH, 58 + 24);
  const [, dx, dy, dw, dh] = mainCtx.lastDraw;
  // 视觉中心必须严格等于 (width / 2, Math.min(height * 0.34, safeTopCss + 42))
  assert.equal(dx + dw * 0.5, 390 * 0.5);
  assert.ok(Math.abs(dy + dh * 0.5 - Math.min(844 * 0.34, 179.42 + 42)) < 1e-9);
});

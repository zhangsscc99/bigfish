import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { retryRect } from '../dy-buttons.js';
import {
  COVER_HINT,
  COVER_STAGE_LABELS,
  COVER_START_CTA,
  COVER_SUBTITLE,
  computeCoverLayout,
} from '../dy-cover.js';
import { buttonFace, estimateTextWidth, insideRect, rectInBox, rectsIntersect } from '../dy-panels.js';
import { HUD_WORST, computeDetailLayout } from '../dy-hud.js';
import { DyVirtualJoystick } from '../dy-joystick.js';
import { createScene as createDetail } from '../scenes/detail.js';
import { createScene as createFeed, FEED_CTA, FEED_HINT, FEED_SUBTITLE, STAGE_LABELS, computeFeedLayout } from '../scenes/feed.js';

const center = r => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

function checkHit(rect, box, scale) {
  assert.ok(rect.w / scale >= 88 && rect.h / scale >= 88, JSON.stringify(rect));
  assert.ok(rect.x >= box.left && rect.x + rect.w <= box.right + 1e-8);
  assert.ok(rect.y >= box.top && rect.y + rect.h <= box.bottom + 1e-8);
  assert.ok(insideRect({ x: rect.x + 1, y: rect.y + 1 }, rect));
  assert.ok(!insideRect({ x: rect.x - 1, y: rect.y + 1 }, rect));
}

// 与模拟器一致的设计空间换算（720 × 1560，按短边等比缩放并居中）
function hostBox(cssW, cssH, safe, avoid) {
  const s = Math.min(cssW / 720, cssH / 1560);
  const ox = (cssW - 720 * s) / 2;
  const oy = (cssH - 1560 * s) / 2;
  const tx = x => (x - ox) / s;
  const ty = y => (y - oy) / s;
  let box = { left: Math.max(0, tx(safe.left)), top: Math.max(0, ty(safe.top)), right: Math.min(720, tx(safe.right)), bottom: Math.min(1560, ty(safe.bottom)) };
  if (avoid) {
    // 与 main.js 一致：取扣掉避让区后面积最大的矩形（此处避让区在右侧整列）
    const left = { ...box, right: Math.min(box.right, tx(avoid.left)) };
    const top = { ...box, bottom: Math.min(box.bottom, ty(avoid.top)) };
    const area = r => (r.right - r.left) * (r.bottom - r.top);
    box = area(left) >= area(top) ? left : top;
  }
  return { box, designPerCss: 1 / s };
}

// 官方模拟器实测快照（390×844）与同留边规则推出的 360×740、412×915 Feed / 详情安全区
const FEED_HOSTS = {
  '390x844': hostBox(390, 761, { left: 12, top: 116, right: 378, bottom: 620 }, { left: 329, top: 356 }),
  '360x740': hostBox(360, 657, { left: 12, top: 116, right: 348, bottom: 516 }, { left: 299, top: 252 }),
  '412x915': hostBox(412, 832, { left: 12, top: 116, right: 400, bottom: 691 }, { left: 351, top: 427 }),
};
const DETAIL_HOSTS = {
  '390x844': hostBox(390, 844, { left: 30, top: 108, right: 346, bottom: 824 }),
  '360x740': hostBox(360, 740, { left: 30, top: 108, right: 316, bottom: 720 }),
  '412x915': hostBox(412, 915, { left: 30, top: 108, right: 368, bottom: 895 }),
};

function checkFeedLayout(name, box, dpc) {
  const L = computeFeedLayout(box, dpc);
  const msg = name + ' ' + JSON.stringify(box);
  checkHit(L.tapBtn, box, dpc);
  // 已去掉旧「墨玉谍 HUD 卡」，Feed 与网页版封面同构：字标 → 副题 → 神龙主视觉 → 八阶链 → 朱红试玩按钮 → 底部提示
  assert.equal(L.card, undefined, 'old Feed HUD card removed ' + msg);
  assert.equal(L.statusRect, undefined, 'old Feed status strip removed ' + msg);
  for (const r of [L.titleRect, L.subRect, L.chainRect, L.tapBtn, L.hintRect]) {
    assert.ok(rectInBox(r, box), 'in box ' + msg);
  }
  assert.ok(L.titleRect.y + L.titleRect.h <= L.subRect.y, 'title above subtitle ' + msg);
  assert.ok(L.subRect.y + L.subRect.h + 160 <= L.chainRect.y, 'dragon breathing room ' + msg);
  assert.ok(L.chainRect.y + L.chainRect.h <= L.tapBtn.y, 'chain above tapBtn ' + msg);
  assert.ok(L.tapBtn.y + L.tapBtn.h <= L.hintRect.y, 'tapBtn above hint ' + msg);
  // 关键文字宽度 ≤ 容器宽度
  assert.ok(estimateTextWidth(FEED_SUBTITLE, L.subSize) <= L.subRect.w - 40, 'subtitle ' + msg);
  assert.ok(estimateTextWidth(FEED_HINT, L.hintSize) <= L.hintRect.w + 1e-6, 'hint ' + msg);
  for (const label of STAGE_LABELS) {
    assert.ok(estimateTextWidth(label, L.chainLabelSize) <= (L.chainRect.w * 116) / 1280, 'chain label ' + label + ' ' + msg);
  }
  assert.ok(L.chainLabelSize >= 19, 'legible chain size ' + msg);
  const face = buttonFace(L.tapBtn, FEED_CTA);
  assert.ok(estimateTextWidth(FEED_CTA, 30) + 1.25 * 30 <= face.w - face.h, 'cta ' + msg);
  // 实测 NotoSansSC-Subset.otf 全角字宽（含中文弯引号“”），验证 drawButton 的字号与图标+文字总宽严格落在两侧金菱卷草以内
  const innerW = face.w - (face.w >= 315 ? 148 : 64);
  const drawSize = Math.min(36, innerW / (FEED_CTA.length + 1.35));
  const drawnGroupW = (38 + 14 + FEED_CTA.length * 36) * (drawSize / 36);
  assert.ok(drawnGroupW <= face.w - 126 + 1e-6, 'cta fits inside gilt swirls ' + drawnGroupW + ' ' + msg);
  return L;
}

function checkDetailCoverLayout(name, box, dpc) {
  const C = computeCoverLayout(box, dpc);
  const msg = 'cover ' + name + ' ' + JSON.stringify(box);
  checkHit(C.startBtn, box, dpc);
  for (const r of [C.titleRect, C.subRect, C.chainRect, C.startBtn, C.startFace, C.hintRect]) {
    assert.ok(rectInBox(r, box), 'cover in box ' + msg);
  }
  assert.ok(C.titleRect.y + C.titleRect.h <= C.subRect.y, 'title above sub ' + msg);
  assert.ok(C.subRect.y + C.subRect.h + 160 <= C.chainRect.y, 'dragon room ' + msg);
  assert.ok(C.chainRect.y + C.chainRect.h <= C.startBtn.y, 'chain above startBtn ' + msg);
  assert.ok(C.startBtn.y + C.startBtn.h <= C.hintRect.y, 'startBtn above hint ' + msg);
  assert.ok(estimateTextWidth(COVER_SUBTITLE, C.subSize) <= C.subRect.w - 40, 'cover sub ' + msg);
  assert.ok(estimateTextWidth(COVER_HINT, C.hintSize) <= C.hintRect.w + 1e-6, 'cover hint ' + msg);
  assert.ok(estimateTextWidth(COVER_START_CTA, 34) <= C.startFace.w - 80, 'cover start cta ' + msg);
  for (const label of COVER_STAGE_LABELS) {
    assert.ok(estimateTextWidth(label, C.chainLabelSize) <= (C.chainRect.w * 116) / 1280, 'cover chain ' + label + ' ' + msg);
  }
  return C;
}

test('神龙：吞噬进化 uses the same full-width colon in metadata, page and scene title', () => {
  const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  const title = '神龙：吞噬进化';
  const manifest = name => JSON.parse(read(name + '.json'));
  assert.equal(manifest('openplay').title, title);
  assert.equal(read('index.html').match(/<title>(.*?)<\/title>/)[1], title);
  assert.equal(read('main.js').match(/const TITLE = ['"](.+?)['"]/)[1], title);
});

test('Feed matches web cover without the old HUD card and all text fits on 390/360/412 hosts', () => {
  const png = readFileSync(new URL('../assets/cover/title.png', import.meta.url));
  const aspect = png.readUInt32BE(16) / png.readUInt32BE(20);
  for (const [name, { box, designPerCss }] of Object.entries(FEED_HOSTS)) {
    const L = checkFeedLayout(name, box, designPerCss);
    assert.equal(L.titleRect.w / L.titleRect.h, aspect);
    // 副题、进化链标签与底部提示在 Feed 上保持可读，按钮使用朱红釉且文案一致
    assert.ok(L.subSize >= 22 && L.hintSize >= 20, name + ' subtitle/hint size');
    assert.equal(FEED_CTA, '点击“进入详情”吞噬试玩');
    assert.equal(FEED_SUBTITLE, COVER_SUBTITLE);
    assert.equal(FEED_HINT, COVER_HINT);
    assert.deepEqual(STAGE_LABELS, COVER_STAGE_LABELS);
  }
  const feedSrc = readFileSync(new URL('../scenes/feed.js', import.meta.url), 'utf8');
  assert.ok(feedSrc.includes("'vermilion'"), 'Feed CTA keeps vermilion enamel style');
  assert.ok(!feedSrc.includes('轻点吞噬试玩'), 'No old Feed CTA residue in feed.js');
  assert.ok(!/大鱼吞噬进化|扶摇出海|小鱼吞噬进化神龙/.test(feedSrc), 'No old title residue in Feed');
  // 390×844 实测快照：试玩热区 181 设计单位 = 88.3 CSS px
  assert.equal(computeFeedLayout(FEED_HOSTS['390x844'].box, FEED_HOSTS['390x844'].designPerCss).tapBtn.h, 181);
});

test('Feed, detail cover and detail gameplay layouts hold across 7 screen sizes × DPR 1/2 with the fallback safe box', () => {
  for (const [width, height] of [[320, 568], [360, 740], [360, 780], [375, 812], [390, 844], [412, 915], [430, 932]]) {
    for (const dpr of [1, 2]) {
      const scale = dpr / Math.min(width * dpr / 720, height * dpr / 1560);
      const box = { left: 56, top: 196, right: 576, bottom: 1170 };
      checkFeedLayout(width + 'x' + height + '@' + dpr, box, scale);
      checkDetailCoverLayout(width + 'x' + height + '@' + dpr, box, scale);
      const D = computeDetailLayout(box, scale);
      for (const r of [D.muteBtn, D.goRestartBtn, D.vicRestartBtn, D.vicContinueBtn, retryRect(box, scale)]) checkHit(r, box, scale);
      assert.ok(rectInBox(D.hudRect, box));
      assert.ok(insideRect({ x: D.hud.muteIcon.cx, y: D.hud.muteIcon.cy }, D.muteBtn));
      assert.ok(rectInBox(D.vicCard, box) && rectInBox(D.goCard, box));
      assert.ok(!rectsIntersect(D.vicCard, D.vicRestartBtn) && !rectsIntersect(D.vicCard, D.vicContinueBtn));
      assert.ok(!rectsIntersect(D.vicRestartBtn, D.vicContinueBtn));
      const joystick = new DyVirtualJoystick();
      joystick.layout(box, scale);
      assert.ok(D.muteBtn.y + D.muteBtn.h < joystick.centerDesign.y - joystick.getHitRadiusDesign());
    }
  }
});

test('detail cover, HUD, joystick, game-over and 化龙 layouts fit without overlap or clipped text on 390/360/412 hosts', () => {
  const png = readFileSync(new URL('../assets/cover/title.png', import.meta.url));
  const aspect = png.readUInt32BE(16) / png.readUInt32BE(20);
  for (const [name, { box, designPerCss }] of Object.entries(DETAIL_HOSTS)) {
    const C = checkDetailCoverLayout(name, box, designPerCss);
    assert.equal(C.titleRect.w / C.titleRect.h, aspect);

    const D = computeDetailLayout(box, designPerCss);
    const msg = name + ' ' + JSON.stringify(box);
    for (const r of [D.muteBtn, D.goRestartBtn, D.vicRestartBtn, D.vicContinueBtn, retryRect(box, designPerCss)]) checkHit(r, box, designPerCss);
    // 网页版样式 HUD：铺满安全区宽，静音视觉圆标落在右上热区 muteBtn 内
    assert.ok(rectInBox(D.hudRect, box), 'hud ' + msg);
    assert.equal(D.hudRect.y, D.muteBtn.y);
    assert.ok(insideRect({ x: D.hud.muteIcon.cx, y: D.hud.muteIcon.cy }, D.muteBtn), 'mute icon inside hit ' + msg);
    const { hud } = D;
    const row1Total =
      estimateTextWidth(HUD_WORST.stageNum, hud.stageNumSize) +
      hud.stageGap +
      estimateTextWidth(HUD_WORST.stageName, hud.stageNameSize) +
      12 +
      hud.heartsPillW +
      8 +
      estimateTextWidth('吞 999', hud.statSize) +
      hud.statGap +
      estimateTextWidth('99:59', hud.statSize) +
      hud.muteGap +
      hud.muteIcon.r * 2;
    assert.ok(row1Total <= hud.innerW + 1e-6, 'hud row1 fits ' + row1Total + ' > ' + hud.innerW + ' ' + msg);
    assert.ok(estimateTextWidth(HUD_WORST.xp, hud.xpSize) <= hud.xpW && hud.barW + 14 + hud.xpW <= hud.innerW + 1e-6, 'hud xp ' + msg);
    assert.ok(estimateTextWidth(HUD_WORST.roam, hud.roamSize) <= hud.roamW && hud.roamBarW + 14 + hud.roamW <= hud.innerW + 1e-6, 'hud roam ' + msg);
    assert.ok(hud.stageNameSize >= 22 && hud.statSize >= 17, 'hud legible ' + msg);
    // 摇杆热区在右下，与 HUD、静音键不相交
    const joystick = new DyVirtualJoystick();
    joystick.layout(box, designPerCss);
    const jr = joystick.getHitRadiusDesign();
    const jRect = { x: joystick.centerDesign.x - jr, y: joystick.centerDesign.y - jr, w: jr * 2, h: jr * 2 };
    assert.ok(!rectsIntersect(jRect, D.hudRect) && !rectsIntersect(jRect, D.muteBtn), 'joystick ' + msg);
    assert.ok(joystick.centerDesign.x > (box.left + box.right) / 2, 'joystick right ' + msg);
    // 失败卡：按钮与底部提示在卡内，文字不超卡宽
    assert.ok(D.goRestartBtn.y >= D.goCard.y && D.goRestartBtn.y + D.goRestartBtn.h <= D.goCard.y + D.goCard.h, 'go btn ' + msg);
    assert.ok(estimateTextWidth(HUD_WORST.goCaption, D.go.captionSize) <= D.goCard.w - 56, 'go caption ' + msg);
    assert.ok(estimateTextWidth(HUD_WORST.goStat, D.go.statValueSize) <= D.go.statW - 14, 'go stat ' + msg);
    assert.ok(estimateTextWidth(HUD_WORST.goHint, D.go.hintSize) <= D.goCard.w - 56, 'go hint ' + msg);
    // 化龙结算内容在按钮上方，不与按钮相交；神龙头部留空 >= 40%
    assert.ok(rectInBox(D.vicCard, box) && D.vicCard.y + D.vicCard.h <= Math.min(D.vicRestartBtn.y, D.vicContinueBtn.y), 'vic card ' + msg);
    assert.ok(D.vicCard.y > box.top + (box.bottom - box.top) * 0.4, 'dragon head stays clear ' + msg);
    assert.ok(estimateTextWidth(HUD_WORST.vicSub, D.vic.subSize) <= D.vicCard.w - 40, 'vic sub ' + msg);
    assert.ok(estimateTextWidth(HUD_WORST.vicRecord, D.vic.recordSize) <= D.vicCard.w - 56, 'vic record ' + msg);
    assert.ok(estimateTextWidth(HUD_WORST.vicValue, D.vic.valueSize) <= D.vicCard.w / 2 - 36, 'vic value ' + msg);
    for (const [rect, label] of [[D.vicRestartBtn, '再来一局'], [D.vicContinueBtn, '继续遨游'], [D.goRestartBtn, '重新开始']]) {
      assert.ok(estimateTextWidth(label, 28) <= rect.w - 32, 'btn label ' + label + ' ' + msg);
    }
  }
});

test('detail starts on title cover, enters gameplay only on valid startBtn release, and guards all button phases', () => {
  const box = { left: 56, top: 196, right: 576, bottom: 1170 };
  const designPerCss = 1560 / 844;
  const cover = computeCoverLayout(box, designPerCss);
  const layout = computeDetailLayout(box, designPerCss);
  const actions = [];
  const session = {
    sim: { mode: 'title' }, ceremony: { phase: 'idle' },
    audio: { unlock() {}, toggleMute() { actions.push('mute'); } },
    prepareDetailAssets() { actions.push('prepare'); },
    enterDetailGameplay() { actions.push('start'); session.sim.mode = 'playing'; },
    restartRun() { actions.push('restart'); },
    continueFreeRoam() { actions.push('roam'); },
  };
  const scene = createDetail();
  scene.mount({ box, designPerCss, session, renderer: { setSafeTopCss() {} },
    designToCssY: y => y / designPerCss, invalidate() {}, vibrate() {} });
  const send = (type, rect, pointerId = 1) => scene.onPointer(type, center(rect), { pointerId });
  const { muteBtn, goRestartBtn, vicRestartBtn, vicContinueBtn } = layout;

  // 首屏为标题页：不自动开局；点静音位无效；按住开始移出/取消无效；正常点击开始游戏才进入 playing
  assert.equal(session.sim.mode, 'title');
  assert.deepEqual(actions, ['prepare']);
  send('pointerdown', muteBtn);
  send('pointerup', muteBtn);
  send('pointerdown', cover.startBtn);
  send('pointerup', muteBtn);
  send('pointerdown', cover.startBtn);
  send('pointercancel', cover.startBtn);
  assert.deepEqual(actions, ['prepare']);
  send('pointerdown', cover.startBtn);
  send('pointerup', cover.startBtn);
  assert.equal(session.sim.mode, 'playing');
  assert.deepEqual(actions, ['prepare', 'start']);

  // 游戏内、失败页、化龙合帧与结算阶段防误触
  send('pointerdown', muteBtn);
  send('pointerup', muteBtn, 2);
  send('pointercancel', muteBtn);
  send('pointerup', muteBtn);
  send('pointerdown', muteBtn);
  scene.onLayout();
  send('pointerup', muteBtn);
  assert.deepEqual(actions, ['prepare', 'start']);
  send('pointerdown', muteBtn);
  send('pointerup', muteBtn);
  session.sim.mode = 'gameover';
  send('pointerdown', goRestartBtn);
  send('pointerup', goRestartBtn);
  session.sim.mode = 'victory';
  session.ceremony.phase = 'merging';
  send('pointerdown', vicContinueBtn);
  session.ceremony.phase = 'result';
  send('pointerup', vicContinueBtn);
  send('pointerdown', vicRestartBtn);
  send('pointerup', vicContinueBtn);
  assert.deepEqual(actions, ['prepare', 'start', 'mute', 'restart']);
  send('pointerdown', vicRestartBtn);
  send('pointerup', vicRestartBtn);
  send('pointerdown', vicContinueBtn);
  send('pointerup', vicContinueBtn);
  assert.deepEqual(actions, ['prepare', 'start', 'mute', 'restart', 'restart', 'roam']);
});

test('Feed tap button is click-only: no chomp, no XP, no floating gain text, and Detail starts fresh at stage 1', () => {
  const { box, designPerCss } = FEED_HOSTS['390x844'];
  const L = computeFeedLayout(box, designPerCss);
  let chompCalls = 0;
  let vibrated = 0;
  const session = {
    sim: {
      mode: 'title',
      player: { stage: 1, xp: 0 },
      stats: { eatenCount: 0, totalXp: 0 },
      step() {},
    },
    preloadMainSprites() {},
    feedSingleTapChomp() {
      chompCalls += 1;
      return 10;
    },
  };
  const scene = createFeed();
  scene.mount({
    box,
    designPerCss,
    cssW: 390,
    cssH: 844,
    session,
    invalidate() {},
    vibrate() {
      vibrated += 1;
    },
  });
  const pt = center(L.tapBtn);
  scene.onPointer('pointerdown', pt, { pointerId: 1, clientX: pt.x, clientY: pt.y, timeStamp: 100 });
  scene.onPointer('pointerup', pt, { pointerId: 1, clientX: pt.x, clientY: pt.y, timeStamp: 150 });
  assert.equal(vibrated, 1, 'tap still gives click feedback');
  assert.equal(chompCalls, 0, 'tap must not call feedSingleTapChomp');
  assert.equal(session.sim.player.stage, 1);
  assert.equal(session.sim.player.xp, 0);
  assert.equal(session.sim.stats.eatenCount, 0);
  assert.equal(session.sim.stats.totalXp, 0);
  scene.unmount();

  const feedSrc = readFileSync(new URL('../scenes/feed.js', import.meta.url), 'utf8');
  assert.ok(!feedSrc.includes('feedSingleTapChomp'), 'feed.js must not reference feedSingleTapChomp');
  assert.ok(!feedSrc.includes('lastGain'), 'feed.js must not keep lastGain state');
  assert.ok(!/['"] 经验['"]|\+.*经验|strokeText\(/.test(feedSrc), 'feed.js must not render +N 经验 floating text');

  const sessionSrc = readFileSync(new URL('../dy-session.js', import.meta.url), 'utf8');
  assert.ok(!sessionSrc.includes('carryEaten'), 'dy-session.js must not carry Feed progress into Detail');
  assert.ok(!sessionSrc.includes('carryStage'), 'dy-session.js must not carry Feed stage into Detail');
});

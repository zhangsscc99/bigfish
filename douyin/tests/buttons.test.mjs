import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { insideRect, retryRect } from '../dy-buttons.js';
import { computeDetailLayout } from '../dy-hud.js';
import { DyVirtualJoystick } from '../dy-joystick.js';
import { createScene as createDetail } from '../scenes/detail.js';
import { computeFeedLayout } from '../scenes/feed.js';

const center = r => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

function checkHit(rect, box, scale) {
  assert.ok(rect.w / scale >= 88 && rect.h / scale >= 88, JSON.stringify(rect));
  assert.ok(rect.x >= box.left && rect.x + rect.w <= box.right + 1e-8);
  assert.ok(rect.y >= box.top && rect.y + rect.h <= box.bottom + 1e-8);
  assert.ok(insideRect({ x: rect.x + 1, y: rect.y + 1 }, rect));
  assert.ok(!insideRect({ x: rect.x - 1, y: rect.y + 1 }, rect));
}

test('神龙：吞噬进化 uses the same full-width colon in metadata, page and scene title', () => {
  const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  const title = '神龙：吞噬进化';
  const manifest = name => JSON.parse(read(name + '.json'));
  assert.equal(manifest('openplay').title, title);
  assert.equal(read('index.html').match(/<title>(.*?)<\/title>/)[1], title);
  assert.equal(read('main.js').match(/const TITLE = ['"](.+?)['"]/)[1], title);
});

test('Feed wordmark, subtitle and tap target clear the host entry on both phone layouts', () => {
  const png = readFileSync(new URL('../assets/cover/title.png', import.meta.url));
  const aspect = png.readUInt32BE(16) / png.readUInt32BE(20);
  // Host navigation takes 83 CSS px, with a further 141 px below the safe area.
  for (const [width, height] of [[390, 844], [360, 740]]) {
    const scale = 1560 / (height - 83);
    const box = { left: 0, top: 116 * scale, right: 360 + (width / 2 - 61) * scale, bottom: (height - 224) * scale };
    const feed = computeFeedLayout(box, scale);
    const { cx, titleW, titleH, titleY, subY, statusY, tapBtn } = feed;
    assert.equal(titleW / titleH, aspect);
    assert.ok(cx - titleW / 2 >= box.left && cx + titleW / 2 <= box.right);
    assert.ok(titleY - titleH / 2 >= box.top && titleY + titleH / 2 < subY - 24);
    assert.ok(subY + 24 < statusY - 30);
    checkHit(tapBtn, box, scale);
    assert.ok(tapBtn.y + tapBtn.h < box.bottom);
  }
});

test('all six touch targets fit the safe box in CSS pixels across screen sizes and DPRs', () => {
  for (const [width, height] of [[320, 568], [360, 740], [360, 780], [375, 812], [390, 844], [414, 896], [430, 932]]) {
    for (const dpr of [1, 2]) {
      const scale = dpr / Math.min(width * dpr / 720, height * dpr / 1560);
      const box = { left: 56, top: 196, right: 576, bottom: 1170 };
      const feed = computeFeedLayout(box, scale);
      const { muteBtn, goRestartBtn, vicRestartBtn, vicContinueBtn, hudRect } = computeDetailLayout(box, scale);
      for (const r of [feed.tapBtn, muteBtn, goRestartBtn, vicRestartBtn, vicContinueBtn, retryRect(box, scale)]) {
        checkHit(r, box, scale);
      }
      assert.ok(feed.titleW <= box.right - box.left);
      assert.ok(feed.chainRect.y + feed.chainRect.h + 36 < feed.tapBtn.y);
      assert.ok(hudRect.x + hudRect.w <= muteBtn.x);
      const joystick = new DyVirtualJoystick();
      joystick.layout(box, scale);
      assert.ok(muteBtn.y + muteBtn.h < joystick.centerDesign.y - joystick.getHitRadiusDesign());
      assert.ok(vicRestartBtn.x + vicRestartBtn.w < vicContinueBtn.x ||
        vicRestartBtn.y + vicRestartBtn.h < vicContinueBtn.y);
    }
  }
});

test('390×844 simulator uses a shorter Feed canvas and a separate detail safe area', () => {
  const feedScale = 1560 / 761;
  const feedBox = { left: 0, top: 116 * feedScale, right: 360 + (329 - 195) * feedScale, bottom: 620 * feedScale };
  const feed = computeFeedLayout(feedBox, feedScale);
  checkHit(feed.tapBtn, feedBox, feedScale);
  assert.equal(feed.tapBtn.h, 181);
  const scale = 1560 / 844;
  const box = { left: 360 - 165 * scale, top: 108 * scale, right: 360 + 151 * scale, bottom: 824 * scale };
  const detail = computeDetailLayout(box, scale);
  for (const r of [detail.muteBtn, detail.goRestartBtn, detail.vicRestartBtn, detail.vicContinueBtn, retryRect(box, scale)]) {
    checkHit(r, box, scale);
    assert.equal(r.h, 163);
  }
});

test('release must match the live button, pointer and phase, including after cancellation', () => {
  const box = { left: 56, top: 196, right: 576, bottom: 1170 };
  const designPerCss = 1560 / 844;
  const layout = computeDetailLayout(box, designPerCss);
  const actions = [];
  const session = {
    sim: { mode: 'playing' }, ceremony: { phase: 'idle' },
    audio: { unlock() {}, toggleMute() { actions.push('mute'); } },
    enterDetailGameplay() {}, restartRun() { actions.push('restart'); },
    continueFreeRoam() { actions.push('roam'); },
  };
  const scene = createDetail();
  scene.mount({ box, designPerCss, session, renderer: { setSafeTopCss() {} },
    designToCssY: y => y / designPerCss, invalidate() {}, vibrate() {} });
  const send = (type, rect, pointerId = 1) => scene.onPointer(type, center(rect), { pointerId });
  const { muteBtn, goRestartBtn, vicRestartBtn, vicContinueBtn } = layout;
  send('pointerdown', muteBtn);
  send('pointerup', muteBtn, 2);
  send('pointercancel', muteBtn);
  send('pointerup', muteBtn);
  send('pointerdown', muteBtn);
  scene.onLayout();
  send('pointerup', muteBtn);
  assert.deepEqual(actions, []);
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
  assert.deepEqual(actions, ['mute', 'restart']);
  send('pointerdown', vicRestartBtn);
  send('pointerup', vicRestartBtn);
  send('pointerdown', vicContinueBtn);
  send('pointerup', vicContinueBtn);
  assert.deepEqual(actions, ['mute', 'restart', 'restart', 'roam']);
});
